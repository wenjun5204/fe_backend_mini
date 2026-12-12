package com.example.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.backend.entity.MadeCardEntity;
import java.util.HashMap;
import java.util.Map;
import org.hibernate.boot.Metadata;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.model.naming.Identifier;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.hibernate.mapping.Column;
import org.hibernate.mapping.Table;
import org.junit.jupiter.api.Test;

/**
 * made_card 两列的 MySQL 类型守卫(不连库,直接取方言生成的列类型)。本地与集成测试用 H2,发现不了 MySQL 下的差异:
 * ① payload 必须是长文本——{@code @Lob String} 在 MySQL 方言会建成 tinytext(最多 255 字节),线上信件超过 255 字节即落库 50000;
 * ② template_kind 必须是普通字符串列——枚举列在 MySQL 方言会建成数据库 ENUM 类型,新增卡片类型后老库取值不随代码扩展,落库即 50000。
 */
class MadeCardSchemaMappingTest {

    @Test
    void payload列_MySQL方言为longtext_H2方言为长文本() {
        String mysql = columnTypes("org.hibernate.dialect.MySQLDialect").get("payload");
        String h2 = columnTypes("org.hibernate.dialect.H2Dialect").get("payload");
        assertEquals("longtext", mysql.toLowerCase(), "MySQL 下 made_card.payload 的列类型");
        String lower = h2.toLowerCase();
        assertFalse(lower.startsWith("tinytext") || lower.startsWith("varchar"),
                "H2 下 made_card.payload 不应是短类型: " + h2);
    }

    @Test
    void 卡片类型列_MySQL方言为普通字符串而非数据库枚举() {
        Map<String, String> columns = columnTypes("org.hibernate.dialect.MySQLDialect");
        String templateKind = columns.get("templatekind");
        assertTrue(templateKind.toLowerCase().startsWith("varchar"),
                "MySQL 下 made_card.template_kind 应为 VARCHAR(新增卡片类型不应依赖改库): " + templateKind);
        assertTrue(templateKind.contains("16"), "卡片类型列长度须容纳最长枚举值: " + templateKind);
    }

    private Map<String, String> columnTypes(String dialect) {
        var registry = new StandardServiceRegistryBuilder()
                .applySetting("hibernate.dialect", dialect)
                .applySetting("hibernate.temp.use_jdbc_metadata_defaults", "false")
                .build();
        try {
            Metadata metadata = new MetadataSources(registry)
                    .addAnnotatedClass(MadeCardEntity.class).buildMetadata();
            Map<String, String> types = new HashMap<>();
            for (var namespace : metadata.getDatabase().getNamespaces()) {
                for (Table table : namespace.getTables()) {
                    if (!"made_card".equalsIgnoreCase(table.getName())) {
                        continue;
                    }
                    for (Column column : table.getColumns()) {
                        types.put(column.getName().toLowerCase(), String.valueOf(column.getSqlType(metadata)));
                    }
                }
            }
            return types;
        } finally {
            StandardServiceRegistryBuilder.destroy(registry);
        }
    }
}
