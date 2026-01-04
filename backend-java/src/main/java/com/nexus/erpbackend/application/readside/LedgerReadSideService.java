package com.nexus.erpbackend.application.readside;

import com.nexus.erpbackend.presentation.readside.ledger.LedgerEntryResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletableFuture;

@Service
public class LedgerReadSideService {
    private final JdbcTemplate jdbc;
    private final ReadSideAsyncExecutor async;
    private static final Duration READ_TIMEOUT = Duration.ofMillis(650);

    public LedgerReadSideService(JdbcTemplate jdbc, ReadSideAsyncExecutor async) {
        this.jdbc = jdbc;
        this.async = async;
    }

    public List<LedgerEntryResponse> listByTraceToken(String traceTokenRaw, int limitRaw) {
        String traceToken = ReadSideUtil.normalize(traceTokenRaw);
        int limit = Math.max(1, Math.min(500, limitRaw));
        if (traceToken.isEmpty()) return List.of();
        CompletableFuture<List<LedgerEntryResponse>> future = async.supply(
                () -> queryEntries(traceToken, limit),
                List.of(),
                READ_TIMEOUT
        );
        return future.join();
    }

    public LedgerEntryResponse getEntryById(String entryIdRaw) {
        String entryId = ReadSideUtil.normalize(entryIdRaw);
        if (entryId.isEmpty()) return null;
        CompletableFuture<LedgerEntryResponse> future = async.supply(
                () -> queryEntryById(entryId),
                null,
                READ_TIMEOUT
        );
        return future.join();
    }

    private List<LedgerEntryResponse> queryEntries(String traceToken, int limit) {
        String sql = """
            select
              id,
              entry_date,
              trace_token,
              trigger_event_id,
              rule_version_id,
              context_snapshot_id,
              account,
              direction,
              amount,
              description,
              status
            from ledger_entries
            where trace_token = ?
            order by entry_date asc, id asc
            limit ?
            """;
        return jdbc.query(sql, (rs, rowNum) -> mapLedgerEntry(rs), traceToken, limit);
    }

    private LedgerEntryResponse queryEntryById(String entryId) {
        String sql = """
            select
              id,
              entry_date,
              trace_token,
              trigger_event_id,
              rule_version_id,
              context_snapshot_id,
              account,
              direction,
              amount,
              description,
              status
            from ledger_entries
            where id = ?
            limit 1
            """;
        List<LedgerEntryResponse> rows = jdbc.query(sql, (rs, rowNum) -> mapLedgerEntry(rs), entryId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private LedgerEntryResponse mapLedgerEntry(java.sql.ResultSet rs) throws java.sql.SQLException {
        LedgerEntryResponse out = new LedgerEntryResponse();
        out.setId(rs.getString("id"));
        Timestamp entryDate = rs.getTimestamp("entry_date");
        Instant iso = entryDate == null ? Instant.now() : entryDate.toInstant();
        out.setEntryDate(iso.toString());
        out.setTraceToken(rs.getString("trace_token"));
        out.setTriggerEventId(rs.getString("trigger_event_id"));
        out.setRuleVersionId(rs.getString("rule_version_id"));
        out.setContextSnapshotId(rs.getString("context_snapshot_id"));
        out.setAccount(rs.getString("account"));
        out.setDirection(rs.getString("direction"));
        out.setAmount(rs.getDouble("amount"));
        out.setDescription(rs.getString("description"));
        out.setStatus(rs.getString("status"));
        return out;
    }
}
