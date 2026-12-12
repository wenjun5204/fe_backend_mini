package com.example.backend.entity;

import com.example.backend.dto.CardDtos.CardKind;
import com.example.backend.dto.CardDtos.CardStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.LocalDateTime;

/** 卡片定稿存档;payload 为按 kind 异构的定稿内容 JSON 字符串;totalHearts 不落库(访客端实时聚合)。 */
@Entity
@Table(name = "made_card", indexes = @Index(name = "idx_card_user", columnList = "user_id"))
public class MadeCardEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    /**
     * 显式按 VARCHAR 存储:当前框架在 MySQL 方言下会把枚举列建成数据库 ENUM 类型,
     * 新增卡片类型后老库的 ENUM 取值不会随代码扩展(自动建表不改已有列),落库即 50000。
     */
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private CardKind templateKind;

    /**
     * 显式 LONGTEXT,不用 MySQL 方言 JSON 列。
     * 不能用 @Lob String:当前框架(Hibernate 7)下它在 MySQL 方言会建成 tinytext(最多 255 字节),H2 方言却是 clob,
     * 本地与集成测试(H2)发现不了,线上信件内容超过 255 字节即落库 50000(MadeCardSchemaMappingTest 守住此列类型)。
     * 老库不会自动扩列,需按 docs/deploy/selfdeploy-deployment.md §3.5 手工执行一次 ALTER。
     */
    @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String payload;

    /** 仅 DAYS_CARD:关联 DayRecord(kind=TOGETHER);独立输入起始日为 NULL */
    @Column
    private Long sourceDayId;

    /** 仅 CAPSULE:引用 TimeCapsule(引用非包含) */
    @Column
    private Long capsuleId;

    /** 首次分享签发的 8 位 base62 场景码,全库唯一;NULL=未分享;软删后保留(访客端按状态过滤) */
    @Column(name = "share_scene", unique = true, length = 12)
    private String shareScene;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 8)
    private CardStatus status;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public CardKind getTemplateKind() { return templateKind; }
    public void setTemplateKind(CardKind templateKind) { this.templateKind = templateKind; }
    public String getPayload() { return payload; }
    public void setPayload(String payload) { this.payload = payload; }
    public Long getSourceDayId() { return sourceDayId; }
    public void setSourceDayId(Long sourceDayId) { this.sourceDayId = sourceDayId; }
    public Long getCapsuleId() { return capsuleId; }
    public void setCapsuleId(Long capsuleId) { this.capsuleId = capsuleId; }
    public String getShareScene() { return shareScene; }
    public void setShareScene(String shareScene) { this.shareScene = shareScene; }
    public CardStatus getStatus() { return status; }
    public void setStatus(CardStatus status) { this.status = status; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
