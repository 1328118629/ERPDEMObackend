package com.nexus.erpbackend.application.readside;

import com.nexus.erpbackend.presentation.readside.wip.WipSearchItem;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;

@Service
public class WipReadSideSearchService {
    private final JdbcTemplate jdbc;

    public WipReadSideSearchService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<WipSearchItem> search(String queryRaw, int limitRaw) {
        String q = queryRaw == null ? "" : queryRaw.trim();
        int limit = Math.max(1, Math.min(30, limitRaw));
        if (q.isEmpty()) return List.of();

        String like = "%" + q + "%";

        String sql = """
            select
              subject_id as mo_id,
              trace_token,
              max(occurred_on) as last_occurred_on,
              max(
                case
                  when event_type = 'MaterialsIssuedToMo@v1'
                    and (decision_output->>'issuedValue') ~ '^[0-9]+(\\.[0-9]+)?$'
                  then (decision_output->>'issuedValue')::numeric
                  else null
                end
              ) as amount_cny
            from state_logs
            where trace_token like 'TRC-PROD-%'
              and (
                subject_id ilike ?
                or trace_token ilike ?
                or (decision_output->>'issuedValue') ilike ?
              )
            group by subject_id, trace_token
            order by last_occurred_on desc
            limit ?
            """;

        List<WipSearchItem> out = new ArrayList<>();
        jdbc.query(
                sql,
                ps -> {
                    ps.setString(1, like);
                    ps.setString(2, like);
                    ps.setString(3, like);
                    ps.setInt(4, limit);
                },
                rs -> {
                    WipSearchItem it = new WipSearchItem();
                    it.setMoId(rs.getString("mo_id"));
                    it.setTraceToken(rs.getString("trace_token"));
                    Timestamp ts = rs.getTimestamp("last_occurred_on");
                    it.setLastOccurredOn(ts == null ? null : ts.toInstant().toString());
                    it.setAmountCny(rs.getObject("amount_cny") == null ? null : rs.getDouble("amount_cny"));
                    out.add(it);
                }
        );
        return out;
    }
}









