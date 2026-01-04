package com.nexus.erpbackend.presentation.finance;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/finance")
public class FinanceCommandController {
    private final JdbcTemplate jdbc;

    public FinanceCommandController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping("/posting")
    public ResponseEntity<Map<String, Object>> postRule(@RequestBody FinancePostingRequest req) {
        String ruleCode = safeText(req.ruleCode, "");
        if (ruleCode.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ruleCode is required");
        }
        PostingRule rule = PostingRule.forRuleCode(ruleCode);
        if (rule == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "unknown ruleCode");
        }

        BigDecimal amount = parseAmount(req.amount);
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "amount must be > 0");
        }

        String traceToken = safeText(req.traceToken, "TRACE-UNKNOWN");
        String triggerEventId = safeText(req.triggerEventId, "FIN-POST-" + System.currentTimeMillis());
        String sourceId = safeText(req.sourceId, "");
        String contextSnapshotId = sourceId.isEmpty() ? null : "SNAP-" + sourceId;
        String description = safeText(req.description, rule.description);
        String status = safeText(req.entryStatus, "COMMITTED");

        Integer existing = jdbc.queryForObject(
                "select count(*) from ledger_entries where trigger_event_id = ? and rule_version_id = ?",
                Integer.class,
                triggerEventId,
                rule.ruleVersionId
        );
        if (existing != null && existing > 0) {
            return ResponseEntity.ok(Map.of(
                    "ok", true,
                    "created", false,
                    "ruleVersionId", rule.ruleVersionId
            ));
        }

        Instant now = Instant.now();
        insertEntry(triggerEventId, now, traceToken, rule, contextSnapshotId, amount, description, status, rule.debitAccount, "DEBIT");
        insertEntry(triggerEventId, now, traceToken, rule, contextSnapshotId, amount, description, status, rule.creditAccount, "CREDIT");

        return ResponseEntity.ok(Map.of(
                "ok", true,
                "created", true,
                "ruleVersionId", rule.ruleVersionId
        ));
    }

    private void insertEntry(
            String triggerEventId,
            Instant occurredOn,
            String traceToken,
            PostingRule rule,
            String contextSnapshotId,
            BigDecimal amount,
            String description,
            String status,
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
                status,
                Timestamp.from(Instant.now())
        );
    }

    private String buildEntryId(String triggerEventId, String ruleVersionId, String account, String direction) {
        String base = triggerEventId + ":" + ruleVersionId + ":" + account + ":" + direction;
        return "LED-" + Math.abs(base.hashCode());
    }

    private BigDecimal parseAmount(Double raw) {
        if (raw == null) return null;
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

    private static final class PostingRule {
        private final String ruleCode;
        private final String ruleVersionId;
        private final String debitAccount;
        private final String creditAccount;
        private final String description;

        private PostingRule(
                String ruleCode,
                String ruleVersionId,
                String debitAccount,
                String creditAccount,
                String description
        ) {
            this.ruleCode = ruleCode;
            this.ruleVersionId = ruleVersionId;
            this.debitAccount = debitAccount;
            this.creditAccount = creditAccount;
            this.description = description;
        }

        private static PostingRule forRuleCode(String ruleCode) {
            if (ruleCode == null) return null;
            return switch (ruleCode) {
                case "O2C_REVENUE" -> new PostingRule(
                        ruleCode,
                        "O2C-REVENUE@v1",
                        "ACCOUNTS_RECEIVABLE",
                        "SALES_REVENUE",
                        "Manual revenue posting"
                );
                case "O2C_FULFILL" -> new PostingRule(
                        ruleCode,
                        "O2C-COGS@v1",
                        "COST_OF_GOODS_SOLD",
                        "INVENTORY_FINISHED",
                        "Manual COGS posting"
                );
                case "O2C_PAYMENT" -> new PostingRule(
                        ruleCode,
                        "O2C-PAYMENT@v1",
                        "CASH_AT_BANK",
                        "ACCOUNTS_RECEIVABLE",
                        "Manual payment posting"
                );
                case "P2P_GR" -> new PostingRule(
                        ruleCode,
                        "P2P-GR@v1",
                        "INVENTORY_RAW",
                        "PO_ACCRUAL_PENDING",
                        "Manual GR posting"
                );
                case "P2P_INVOICE" -> new PostingRule(
                        ruleCode,
                        "P2P-INVOICE@v1",
                        "ACCOUNTS_PAYABLE_GRNI",
                        "ACCOUNTS_PAYABLE_TRADE",
                        "Manual invoice posting"
                );
                case "P2P_PAYMENT" -> new PostingRule(
                        ruleCode,
                        "P2P-PAYMENT@v1",
                        "ACCOUNTS_PAYABLE_TRADE",
                        "CASH_AT_BANK",
                        "Manual payment posting"
                );
                default -> null;
            };
        }
    }

    private static final class FinancePostingRequest {
        public String ruleCode;
        public Double amount;
        public String traceToken;
        public String triggerEventId;
        public String sourceId;
        public String description;
        public String entryStatus;
    }
}
