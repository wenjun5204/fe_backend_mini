package com.example.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 微信无限小程序码客户端(POST /wxa/getwxacodeunlimit):
 * 与 WeChatCode2SessionClient 同构,使用 JDK 21 内置 HttpClient,零第三方 SDK。
 * - token 通过稳定版接口 POST /cgi-bin/stable_token 获取并内存缓存(提前 300s 刷新);
 * - 图片字节做有界 LRU 内存缓存(上限 256 张,约 6MB),同一海报重复打开零外呼;
 * - 安全红线:appid/secret/access_token 绝不落日志;
 * - 未配置 appid/secret 或上游异常一律返回 Optional.empty(),由调用方返回 503 供海报静默降级。
 */
@Component
public class WeChatWxaCodeClient {

    private static final Logger log = LoggerFactory.getLogger(WeChatWxaCodeClient.class);

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(6);
    private static final String VISITOR_PAGE = "pages/visitor/visitor";
    private static final int CODE_WIDTH = 280;
    private static final int IMAGE_CACHE_MAX = 256;
    private static final Set<String> ALLOWED_ENV_VERSIONS = Set.of("release", "trial", "develop");
    private static final Set<Integer> TOKEN_EXPIRED_CODES = Set.of(40001, 40014, 42001);

    private static final HttpClient CLIENT = HttpClient.newBuilder()
            .connectTimeout(CONNECT_TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    public record WxaCodeImage(byte[] bytes, String contentType) {
    }

    private final ObjectMapper mapper;
    private final Object tokenLock = new Object();
    private volatile String cachedToken;
    private volatile long tokenExpiresAtMillis;

    private final Map<String, WxaCodeImage> imageCache = new LinkedHashMap<>(64, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, WxaCodeImage> eldest) {
            return size() > IMAGE_CACHE_MAX;
        }
    };

    @Value("${wx.appid:}")
    private String appid;

    @Value("${wx.secret:}")
    private String secret;

    @Value("${wx.api-base-url:https://api.weixin.qq.com}")
    private String apiBaseUrl;

    @Value("${wx.wxacode.env-version:release}")
    private String envVersion;

    public WeChatWxaCodeClient(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    /** 单测注入配置并清空缓存 */
    void setConfig(String appid, String secret, String apiBaseUrl, String envVersion) {
        this.appid = appid;
        this.secret = secret;
        this.apiBaseUrl = apiBaseUrl;
        this.envVersion = envVersion;
        clearCaches();
    }

    void clearCaches() {
        synchronized (tokenLock) {
            this.cachedToken = null;
            this.tokenExpiresAtMillis = 0L;
        }
        synchronized (imageCache) {
            imageCache.clear();
        }
    }

    public boolean isConfigured() {
        return appid != null && !appid.isBlank() && secret != null && !secret.isBlank();
    }

    /** 获取直达访客落地页的小程序码;未配置或微信异常时返回 Optional.empty() */
    public Optional<WxaCodeImage> fetchCardWxaCode(String scene) {
        if (!isConfigured() || scene == null || scene.isBlank()) {
            return Optional.empty();
        }
        String resolvedEnv = normalizeEnvVersion(envVersion);
        String cacheKey = resolvedEnv + ":" + scene;
        synchronized (imageCache) {
            WxaCodeImage hit = imageCache.get(cacheKey);
            if (hit != null) {
                return Optional.of(hit);
            }
        }
        try {
            Optional<WxaCodeImage> fetched = requestWxaCodeWithRetry(scene, resolvedEnv, false);
            fetched.ifPresent(img -> {
                synchronized (imageCache) {
                    imageCache.put(cacheKey, img);
                }
            });
            return fetched;
        } catch (Exception e) {
            log.warn("获取小程序码异常: {}", e.getClass().getSimpleName());
            return Optional.empty();
        }
    }

    private Optional<WxaCodeImage> requestWxaCodeWithRetry(String scene, String resolvedEnv, boolean retried)
            throws Exception {
        String token = getAccessToken(retried);
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("scene", scene);
        body.put("page", VISITOR_PAGE);
        body.put("width", CODE_WIDTH);
        body.put("check_path", false);
        body.put("env_version", resolvedEnv);
        body.put("auto_color", false);
        body.put("is_hyaline", false);

        String url = trimUrl(apiBaseUrl) + "/wxa/getwxacodeunlimit?access_token=" + token;
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(REQUEST_TIMEOUT)
                .header("Content-Type", "application/json; charset=UTF-8")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body), StandardCharsets.UTF_8))
                .build();
        HttpResponse<byte[]> response = CLIENT.send(request, HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() != 200) {
            log.warn("getwxacodeunlimit HTTP 异常: status={}", response.statusCode());
            return Optional.empty();
        }
        byte[] raw = response.body();
        String mime = sniffImageMime(raw);
        if (mime != null) {
            return Optional.of(new WxaCodeImage(raw, mime));
        }
        // 非图片头:按微信 JSON 错误解析(只记 errcode/errmsg,绝不记 token/secret)
        JsonNode err = tryParseJson(raw);
        int errcode = err == null ? -1 : err.path("errcode").asInt(-1);
        String errmsg = err == null ? "non-image response" : err.path("errmsg").asText("");
        if (!retried && TOKEN_EXPIRED_CODES.contains(errcode)) {
            invalidateToken();
            return requestWxaCodeWithRetry(scene, resolvedEnv, true);
        }
        log.warn("getwxacodeunlimit 失败: errcode={}, errmsg={}", errcode, errmsg);
        return Optional.empty();
    }

    private String getAccessToken(boolean forceRefresh) throws Exception {
        long now = System.currentTimeMillis();
        if (!forceRefresh && cachedToken != null && now < tokenExpiresAtMillis) {
            return cachedToken;
        }
        synchronized (tokenLock) {
            now = System.currentTimeMillis();
            if (!forceRefresh && cachedToken != null && now < tokenExpiresAtMillis) {
                return cachedToken;
            }
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("grant_type", "client_credential");
            body.put("appid", appid);
            body.put("secret", secret);
            body.put("force_refresh", forceRefresh);
            String url = trimUrl(apiBaseUrl) + "/cgi-bin/stable_token";
            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(REQUEST_TIMEOUT)
                    .header("Content-Type", "application/json; charset=UTF-8")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body), StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> response = CLIENT.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                log.warn("stable_token HTTP 异常: status={}", response.statusCode());
                return null;
            }
            JsonNode root = mapper.readTree(response.body());
            if (root.has("errcode") && root.get("errcode").asInt() != 0) {
                log.warn("stable_token 失败: errcode={}, errmsg={}",
                        root.path("errcode").asInt(), root.path("errmsg").asText());
                return null;
            }
            String token = root.path("access_token").asText("");
            if (token.isBlank()) {
                log.warn("stable_token 响应缺少 access_token");
                return null;
            }
            long expiresInSec = root.path("expires_in").asLong(7200L);
            long safeTtlSec = Math.max(30L, expiresInSec - 300L);
            this.cachedToken = token;
            this.tokenExpiresAtMillis = System.currentTimeMillis() + safeTtlSec * 1000L;
            return token;
        }
    }

    private void invalidateToken() {
        synchronized (tokenLock) {
            this.cachedToken = null;
            this.tokenExpiresAtMillis = 0L;
        }
    }

    private JsonNode tryParseJson(byte[] raw) {
        if (raw == null || raw.length == 0) {
            return null;
        }
        try {
            return mapper.readTree(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private static String sniffImageMime(byte[] data) {
        if (data == null || data.length < 8) {
            return null;
        }
        if ((data[0] & 0xFF) == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47) {
            return "image/png";
        }
        if ((data[0] & 0xFF) == 0xFF && (data[1] & 0xFF) == 0xD8 && (data[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        return null;
    }

    private static String normalizeEnvVersion(String value) {
        if (value == null) {
            return "release";
        }
        String trimmed = value.trim().toLowerCase();
        return ALLOWED_ENV_VERSIONS.contains(trimmed) ? trimmed : "release";
    }

    private static String trimUrl(String url) {
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }
}
