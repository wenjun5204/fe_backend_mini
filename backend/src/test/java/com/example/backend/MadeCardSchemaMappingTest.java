package com.example.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import com.example.backend.entity.MadeCardEntity;
import org.hibernate.boot.Metadata;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.model.naming.Identifier;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.hibernate.mapping.Column;
import org.hibernate.mapping.Table;
import org.junit.jupiter.api.Test;

/**
 * made_card.payload 必须是长文本。Hibernate 7 下 {@code @Lob String} 在 MySQL 方言会建成 tinytext(最多 255 字节),
 * 而 H2 方言下是 clob——本地与集成测试(H2)发现不了,线上信件超过 255 字节即落库 50000。
 * 本测试不连库,直接断言两种方言为该列生成的类型。
 */
class MadeCardSchemaMappingTest {

    @Test
    void payload列_MySQL方言为longtext_H2方言为长文本() {
        assertColumnType("org.hibernate.dialect.MySQLDialect", "longtext");
        assertColumnType("org.hibernate.dialect.H2Dialect", null);
    }

    /** expectedType 为 null 表示只要求不是定长/255 字节的短类型 */
    private void assertColumnType(String dialect, String expectedType) {
        var registry = new StandardServiceRegistryBuilder()
                .applySetting("hibernate.dialect", dialect)
                .applySetting("hibernate.temp.use_jdbc_metadata_defaults", "false")
                .build();
        try {
            Metadata metadata = new MetadataSources(registry)
                    .addAnnotatedClass(MadeCardEntity.class).buildMetadata();
            String sqlType = null;
            for (var namespace : metadata.getDatabase().getNamespaces()) {
                for (Table table : namespace.getTables()) {
                    if (!"made_card".equalsIgnoreCase(table.getName())) {
                        continue;
                    }
                    Column column = table.getColumn(Identifier.toIdentifier("payload"));
                    sqlType = column.getSqlType(metadata);
                }
            }
            assertNotNull(sqlType, dialect + " 下未找到 made_card.payload 列");
            if (expectedType != null) {
                assertEquals(expectedType, sqlType.toLowerCase(), dialect + " 下 made_card.payload 的列类型");
            } else {
                String lower = sqlType.toLowerCase();
                assertFalse(lower.startsWith("tinytext") || lower.startsWith("varchar"),
                        dialect + " 下 made_card.payload 不应是短类型: " + sqlType);
            }
        } finally {
            StandardServiceRegistryBuilder.destroy(registry);
        }
    }
}
