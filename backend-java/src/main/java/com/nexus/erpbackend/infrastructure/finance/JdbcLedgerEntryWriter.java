package com.nexus.erpbackend.infrastructure.finance;

import com.nexus.erpbackend.application.common.LedgerEntryWriter;
import com.nexus.erpbackend.domain.common.DomainEvent;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Map;

@Service
public class JdbcLedgerEntryWriter implements LedgerEntryWriter {
    private final JdbcTemplate jdbc;

    public JdbcLedgerEntryWriter(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void writeEntries(DomainEvent event, String triggerEventId) {
        if (event == null) return;
        String eventType = event.getEventType();
        if ("RollbackApplied@v1".equals(eventType)) {
            writeRollbackEntries(event, triggerEventId);
            return;
        }

        List<PostingRule> rules = PostingRule.rulesForEvent(eventType);
        if (rules.isEmpty()) return;

        Instant occurred = event.getOccurredOn() == null ? Instant.now() : event.getOccurredOn();
        String traceToken = safeText(event.getTraceToken(), "TRACE-UNKNOWN");
        String subjectId = safeText(event.getSubjectId(), "UNKNOWN");
        String contextSnapshotId = "SNAP-" + subjectId;
        String eventId = safeText(triggerEventId, "EVT-UNKNOWN");

        for (PostingRule rule : rules) {
            BigDecimal amount = readAmount(event.getPayload(), rule.amountKey);
            if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) continue;
            String description = rule.description + " order=" + subjectId;
            insertEntry(eventId, occurred, traceToken, rule, contextSnapshotId, amount, description, rule.debitAccount, "DEBIT");
            insertEntry(eventId, occurred, traceToken, rule, contextSnapshotId, amount, description, rule.creditAccount, "CREDIT");
        }
    }

    private void writeRollbackEntries(DomainEvent event, String triggerEventId) {
        if (event == null) return;
        Object originalRaw = event.getPayload() == null ? null : event.getPayload().get("originalEventType");
        String originalEventType = originalRaw == null ? "" : originalRaw.toString().trim();
        if (originalEventType.isEmpty()) return;

        List<PostingRule> baseRules = PostingRule.rulesForEvent(originalEventType);
        if (baseRules.isEmpty()) return;

        Instant occurred = event.getOccurredOn() == null ? Instant.now() : event.getOccurredOn();
        String traceToken = safeText(event.getTraceToken(), "TRACE-UNKNOWN");
        String subjectId = safeText(event.getSubjectId(), "UNKNOWN");
        String contextSnapshotId = "SNAP-" + subjectId;
        String eventId = safeText(triggerEventId, "EVT-UNKNOWN");

        for (PostingRule base : baseRules) {
            BigDecimal amount = readRollbackAmount(event.getPayload(), base.amountKey);
            if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) continue;
            String description = "Rollback for " + base.eventType + " order=" + subjectId;
            PostingRule rollbackRule = PostingRule.rollbackOf(base);
            insertEntry(eventId, occurred, traceToken, rollbackRule, contextSnapshotId, amount, description, base.creditAccount, "DEBIT");
            insertEntry(eventId, occurred, traceToken, rollbackRule, contextSnapshotId, amount, description, base.debitAccount, "CREDIT");
        }
    }

    private void insertEntry(
            String triggerEventId,
            Instant occurredOn,
            String traceToken,
            PostingRule rule,
            String contextSnapshotId,
            BigDecimal amount,
            String description,
            String account,
            String direction
    ) {
        String sql = """
            insert into ledger_entries(
              id, entry_date, trace_token, trigger_event_id, rule_version_id,
              context_snapshot_id, account, direction, amount, description, status, created_at
            )
            values (
              ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?, ?
            )
            on conflict (id) do nothing
            """;

        String id = buildEntryId(triggerEventId, rule.ruleVersionId, account, direction);
        jdbc.update(
                sql,
                id,
                Timestamp.from(occurredOn),
                traceToken,
                triggerEventId,
                rule.ruleVersionId,
                contextSnapshotId,
                account,
                direction,
                amount,
                description,
                "COMMITTED",
                Timestamp.from(Instant.now())
        );
    }

    private BigDecimal readAmount(Map<String, Object> payload, String amountKey) {
        if (payload == null) return null;
        Object raw = null;
        if (amountKey != null && !amountKey.trim().isEmpty()) {
            raw = payload.get(amountKey);
            if (raw == null && "cogsFromWms".equals(amountKey)) {
                raw = payload.get("estimatedCogs");
            }
        }
        if (raw == null) {
            raw = payload.get("amount");
        }
        if (raw == null) return null;
        if (raw instanceof BigDecimal) {
            return ((BigDecimal) raw).setScale(2, RoundingMode.HALF_UP);
        }
        if (raw instanceof Number) {
            return new BigDecimal(raw.toString()).setScale(2, RoundingMode.HALF_UP);
        }
        try {
            return new BigDecimal(raw.toString()).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private BigDecimal readRollbackAmount(Map<String, Object> payload, String amountKey) {
        if (payload == null) return null;
        Object raw = payload.get("rollbackAmount");
        if (raw == null && amountKey != null && !amountKey.trim().isEmpty()) {
            raw = payload.get(amountKey);
        }
        if (raw == null) raw = payload.get("amount");
        if (raw == null) return null;
        if (raw instanceof BigDecimal) {
            return ((BigDecimal) raw).setScale(2, RoundingMode.HALF_UP);
        }
        if (raw instanceof Number) {
            return new BigDecimal(raw.toString()).setScale(2, RoundingMode.HALF_UP);
        }
        try {
            return new BigDecimal(raw.toString()).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String safeText(String value, String fallback) {
        if (value == null) return fallback;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? fallback : trimmed;
    }

    private String buildEntryId(String triggerEventId, String ruleVersionId, String account, String direction) {
        String base = triggerEventId + ":" + ruleVersionId + ":" + account + ":" + direction;
        return "LED-" + Math.abs(base.hashCode());
    }

    private static final class PostingRule {
        private final String eventType;
        private final String ruleVersionId;
        private final String debitAccount;
        private final String creditAccount;
        private final String description;
        private final String amountKey;

        private PostingRule(
                String eventType,
                String ruleVersionId,
                String debitAccount,
                String creditAccount,
                String description,
                String amountKey
        ) {
            this.eventType = eventType;
            this.ruleVersionId = ruleVersionId;
            this.debitAccount = debitAccount;
            this.creditAccount = creditAccount;
            this.description = description;
            this.amountKey = amountKey;
        }

        private static List<PostingRule> rulesForEvent(String eventType) {
            if (eventType == null) return Collections.emptyList();
            return switch (eventType) {
                case "OrderApproved@v1" -> List.of(new PostingRule(
                        eventType,
                        "P2P-PO-APPROVAL@v1",
                        "PO_ACCRUAL_PENDING",
                        "ACCOUNTS_PAYABLE_GRNI",
                        "Auto posting for PO approval",
                        "amount"
                ));
                case "GoodsReceipt@v1" -> List.of(new PostingRule(
                        eventType,
                        "P2P-GR@v1",
                        "INVENTORY_RAW",
                        "PO_ACCRUAL_PENDING",
                        "Auto posting for goods receipt",
                        "amount"
                ));
                case "InvoiceReceived@v1" -> List.of(new PostingRule(
                        eventType,
                        "P2P-INVOICE@v1",
                        "ACCOUNTS_PAYABLE_GRNI",
                        "ACCOUNTS_PAYABLE_TRADE",
                        "Auto posting for invoice receipt",
                        "amount"
                ));
                case "ProcurementPaymentReleased@v1" -> List.of(new PostingRule(
                        eventType,
                        "P2P-PAYMENT@v1",
                        "ACCOUNTS_PAYABLE_TRADE",
                        "CASH_AT_BANK",
                        "Auto posting for payment release",
                        "amount"
                ));
                case "ShipmentDelivered@v1" -> List.of(
                        new PostingRule(
                                eventType,
                                "O2C-REVENUE@v1",
                                "ACCOUNTS_RECEIVABLE",
                                "SALES_REVENUE",
                                "Auto posting for shipment revenue",
                                "totalAmount"
                        ),
                        new PostingRule(
                                eventType,
                                "O2C-COGS@v1",
                                "COST_OF_GOODS_SOLD",
                                "INVENTORY_FINISHED",
                                "Auto posting for shipment COGS",
                                "cogsFromWms"
                        )
                );
                case "OrderPaymentReceived@v1" -> List.of(new PostingRule(
                        eventType,
                        "O2C-PAYMENT@v1",
                        "CASH_AT_BANK",
                        "ACCOUNTS_RECEIVABLE",
                        "Auto posting for payment receipt",
                        "receivedAmount"
                ));
                default -> Collections.emptyList();
            };
        }

        private static PostingRule rollbackOf(PostingRule base) {
            return new PostingRule(
                    "RollbackApplied@v1",
                    "ROLLBACK-" + base.ruleVersionId,
                    base.debitAccount,
                    base.creditAccount,
                    "Rollback for " + base.eventType,
                    base.amountKey
            );
        }
    }
}
