package com.example.backend.service;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * WeChatWxaCodeClient 单测:JDK 内置 HttpServer 起本地桩,验证 stable_token 缓存、
 * getwxacodeunlimit 成功出 PNG + LRU 缓存、40001 token 失效自动重刷以及未配置静默降级。
 */
class WeChatWxaCodeClientTest {

    private static final byte[] FAKE_PNG = new byte[] {
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x01, 0x02
    };

    private HttpServer server;
    private String stubUrl;
    private WeChatWxaCodeClient client;
    private final ObjectMapper mapper = new ObjectMapper();
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private final AtomicInteger tokenCalls = new AtomicInteger();
    private final AtomicInteger codeCalls = new AtomicInteger();
    private volatile boolean failFirstCodeWithExpiredToken = false;
    private volatile boolean failCodeWithInvalidPage = false;
    private volatile String lastCodeRequestBody = "";

    @BeforeEach
    void setUp() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        stubUrl = "http://127.0.0.1:" + server.getAddress().getPort();

        server.createContext("/cgi-bin/stable_token", exchange -> {
            int n = tokenCalls.incrementAndGet();
            byte[] body = ("{\"access_token\":\"tok-" + n + "\",\"expires_in\":7200}")
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });

        server.createContext("/wxa/getwxacodeunlimit", exchange -> {
            int n = codeCalls.incrementAndGet();
            lastCodeRequestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            if (failFirstCodeWithExpiredToken && n == 1) {
                byte[] err = "{\"errcode\":40001,\"errmsg\":\"invalid credential\"}"
                        .getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, err.length);
                exchange.getResponseBody().write(err);
                exchange.close();
                return;
            }
            if (failCodeWithInvalidPage) {
                byte[] err = "{\"errcode\":41030,\"errmsg\":\"invalid page\"}"
                        .getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, err.length);
                exchange.getResponseBody().write(err);
                exchange.close();
                return;
            }
            exchange.getResponseHeaders().set("Content-Type", "image/png");
            exchange.sendResponseHeaders(200, FAKE_PNG.length);
            exchange.getResponseBody().write(FAKE_PNG);
            exchange.close();
        });

        server.setExecutor(executor);
        server.start();

        client = new WeChatWxaCodeClient(mapper);
        client.setConfig("wx-test-id", "wx-test-secret", stubUrl, "trial");
    }

    @AfterEach
    void tearDown() {
        if (server != null) {
            server.stop(0);
        }
        executor.shutdownNow();
    }

    @Test
    void unconfiguredReturnsEmptyWithoutNetworkCall() {
        client.setConfig("", "", stubUrl, "release");
        Optional<WeChatWxaCodeClient.WxaCodeImage> res = client.fetchCardWxaCode("AbCd1234");
        assertTrue(res.isEmpty());
        assertEquals(0, tokenCalls.get());
        assertEquals(0, codeCalls.get());
    }

    @Test
    void fetchesPngAndCachesByScene() throws Exception {
        Optional<WeChatWxaCodeClient.WxaCodeImage> first = client.fetchCardWxaCode("AbCd1234");
        Optional<WeChatWxaCodeClient.WxaCodeImage> second = client.fetchCardWxaCode("AbCd1234");

        assertTrue(first.isPresent());
        assertEquals("image/png", first.get().contentType());
        assertArrayEquals(FAKE_PNG, first.get().bytes());
        assertTrue(second.isPresent());
        assertEquals(1, tokenCalls.get(), "token 应复用缓存");
        assertEquals(1, codeCalls.get(), "同 scene 小程序码应命中 LRU 缓存");

        JsonNode req = mapper.readTree(lastCodeRequestBody);
        assertEquals("AbCd1234", req.get("scene").asText());
        assertEquals("pages/visitor/visitor", req.get("page").asText());
        assertEquals("trial", req.get("env_version").asText());
        assertEquals(false, req.get("check_path").asBoolean());
    }

    @Test
    void expiredTokenTriggersSingleForceRefreshRetry() {
        failFirstCodeWithExpiredToken = true;
        Optional<WeChatWxaCodeClient.WxaCodeImage> res = client.fetchCardWxaCode("Retry1234");

        assertTrue(res.isPresent());
        assertArrayEquals(FAKE_PNG, res.get().bytes());
        assertEquals(2, tokenCalls.get(), "40001 后应强刷一次 token");
        assertEquals(2, codeCalls.get(), "应重试一次 getwxacodeunlimit");
    }

    @Test
    void jsonErrorResponseReturnsEmptyNeverFakeImage() {
        failCodeWithInvalidPage = true;
        Optional<WeChatWxaCodeClient.WxaCodeImage> res = client.fetchCardWxaCode("BadPage12");
        assertTrue(res.isEmpty());
    }
}
