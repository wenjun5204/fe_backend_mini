package com.example.backend.service;

import com.example.backend.dto.CardDtos.LetterGenerateResponse;
import com.example.backend.dto.CardDtos.LetterSegment;
import com.example.backend.dto.CardDtos.LetterSegmentRole;
import com.example.backend.dto.CardDtos.LetterSource;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * 「给爸爸的一句硬话」本地文案库(降级路径;AI 不可用/异常时用户无感)。
 * 口径:把爸爸没说出口的话替他说出来——全部段落为爸爸的第一人称,落款为服务端常量。
 * ⚠️ 合规红线:全量文案类加载期过 DayTextLib.FORBIDDEN_WORDS 断言(命中即启动失败)。
 */
public final class DadTextLib {

    private DadTextLib() {
    }

    /** 服务端固定收信人与落款(卡片防伪造:请求值必须等于落款常量) */
    public static final String RECIPIENT = "爸爸";
    public static final String SIGN_TEXT = "—— 爸爸";

    /** 每句写法 ≤60 字(与感恩信单段长度一致) */
    public static final int MAX_SENTENCE_LENGTH = 60;

    private static final List<String> OPENINGS = List.of(
            "孩子，爸嘴笨，有些话一直没说出口。",
            "孩子，这些话爸在心里记了很久。");

    /** 每个「爸爸的样子」≥2 写法;键=契约 DadStoryKey 枚举 5 个固定素材键 */
    private static final Map<String, List<String>> STORY_SENTENCES = Map.of(
            "他总说家里都好不用惦记", List.of(
                    "爸总跟你们说家里都好，其实是怕你们分心。",
                    "电话里那句「都好」，是爸不想让你们担心。"),
            "送我上车他一句话不说", List.of(
                    "每次送你们上车，爸不说话，是怕一开口就想留人。",
                    "爸站在车窗外不说话，回去的路要走很久。"),
            "好东西他从来舍不得用", List.of(
                    "你们买回来的东西，爸都收着，想你们的时候拿出来看看。",
                    "不是爸不爱用，是觉得你们挣钱不容易。"),
            "我打电话他只问钱够不够", List.of(
                    "爸只会问钱够不够，别的话翻来覆去想，也没说出口。",
                    "问钱，是爸唯一学会的关心人的办法。"),
            "他偷偷学会用手机看我的动态", List.of(
                    "爸学着用手机，就为了看看你们最近过得怎么样。",
                    "你们发的每一条，爸都看过，只是从来不点赞。"));

    /** 收尾按语气各 2 写法 */
    private static final Map<String, List<String>> CLOSINGS = Map.of(
            "TEAR", List.of(
                    "爸不说想你们，可每次你们回家，爸都高兴得睡不着。",
                    "往后的日子，爸不催你们，只盼你们平平安安。"),
            "FUN", List.of(
                    "行了，就说这么多，电话费挺贵的，回家吃饭。",
                    "爸的关心就到这儿，下次回来给你们做拿手菜。"),
            "CALM", List.of(
                    "爸没什么要求，你们把自己的日子过好就行。",
                    "家里有爸在，你们在外照顾好自己。"));

    public static final class StoryKeys {
        public static final List<String> ALL = List.of(
                "他总说家里都好不用惦记",
                "送我上车他一句话不说",
                "好东西他从来舍不得用",
                "我打电话他只问钱够不够",
                "他偷偷学会用手机看我的动态");

        private StoryKeys() {
        }
    }

    public static List<String> openingVariants() {
        return OPENINGS;
    }

    public static List<String> storyVariants(String storyKey) {
        return STORY_SENTENCES.get(storyKey);
    }

    public static List<String> closingVariants(String tone) {
        return CLOSINGS.getOrDefault(tone, CLOSINGS.get("CALM"));
    }

    /** 组装降级结果(开头 1 + 每个样子 1 + 收尾 1),结构与感恩信一致 */
    public static LetterGenerateResponse assemble(List<String> stories, String tone) {
        List<LetterSegment> segments = new ArrayList<>();
        int index = 0;
        segments.add(segment(index++, LetterSegmentRole.OPENING, OPENINGS));
        for (String story : stories) {
            segments.add(segment(index++, LetterSegmentRole.STORY, storyVariants(story)));
        }
        segments.add(segment(index, LetterSegmentRole.CLOSING, closingVariants(tone)));
        LetterGenerateResponse response = new LetterGenerateResponse();
        response.setSource(LetterSource.FALLBACK);
        response.setParagraphs(segments);
        response.setSignText(SIGN_TEXT);
        return response;
    }

    private static LetterSegment segment(int index, LetterSegmentRole role, List<String> variants) {
        LetterSegment segment = new LetterSegment();
        segment.setIndex(index);
        segment.setRole(role);
        segment.setVariants(variants);
        segment.setSelected(variants.get(0));
        return segment;
    }

    static {
        // 启动期合规断言:枚举与文案库键一致、每条写法非空且 ≤60 字、过违禁词表
        if (STORY_SENTENCES.size() != StoryKeys.ALL.size()) {
            throw new IllegalStateException("爸爸的样子文案条数与素材键数量不一致");
        }
        List<List<String>> groups = new ArrayList<>();
        groups.add(OPENINGS);
        groups.addAll(STORY_SENTENCES.values());
        groups.addAll(CLOSINGS.values());
        for (List<String> group : groups) {
            if (group.size() < 2) {
                throw new IllegalStateException("爸爸的话每段至少 2 条写法");
            }
            for (String text : group) {
                assertClean(text);
                if (text.length() > MAX_SENTENCE_LENGTH) {
                    throw new IllegalStateException("爸爸的话单句超长: " + text);
                }
            }
        }
        for (String key : StoryKeys.ALL) {
            assertClean(key);
            if (STORY_SENTENCES.get(key) == null) {
                throw new IllegalStateException("爸爸的样子缺少文案: " + key);
            }
        }
        assertClean(SIGN_TEXT);
        assertClean(RECIPIENT);
        assert Arrays.asList("TEAR", "FUN", "CALM").stream().allMatch(CLOSINGS::containsKey);
    }

    private static void assertClean(String text) {
        if (text == null || text.isBlank()) {
            throw new IllegalStateException("爸爸的话文案为空");
        }
        for (String word : DayTextLib.FORBIDDEN_WORDS) {
            if (text.contains(word)) {
                throw new IllegalStateException("爸爸的话含违禁词「" + word + "」: " + text);
            }
        }
    }
}
