package com.nexus.erpbackend.infrastructure.statelog;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.erpbackend.presentation.statelog.StateLogRequest;
import com.nexus.erpbackend.presentation.statelog.StateLogResponse;
import com.nexus.erpbackend.application.statelog.StateLogStore;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcStateLogStore implements StateLogStore {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public JdbcStateLogStore(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @Override
    public void insert(StateLogRequest req) {
        String decisionJson = safeJson(req.getDecisionOutput());
        OffsetDateTime occurred = parseOffsetDateTime(req.getOccurredOn());
        double confidence = req.getConfidence() == null ? 1.0 : req.getConfidence();
        String idempotencyKey = normalize(req.getIdempotencyKey());

        String sql = """
            insert into state_logs(
              id, event_type, domain_id, trace_token, subject_id,
              causal_parent, trigger_event_id, gate_trace_id,
              idempotency_key,
              decision_output, confidence, occurred_on, status, policy_version
            )
            values (
              ?, ?, ?, ?, ?,
              ?, ?, ?,
              ?,
              (?::jsonb), ?, ?, ?, ?
            )
            on conflict (id) do nothing
            """;

        jdbc.update(
                sql,
                req.getId(),
                req.getEventType(),
                req.getDomainId(),
                req.getTraceToken(),
                req.getSubjectId(),
                normalize(req.getCausalParent()),
                normalize(req.getTriggerEventId()),
                normalize(req.getGateTraceId()),
                idempotencyKey,
                decisionJson,
                confidence,
                Timestamp.from(occurred.toInstant()),
                req.getStatus(),
                normalize(req.getPolicyVersion())
        );
    }

    @Override
    public List<StateLogResponse> list(String traceToken, String subjectId, int limit) {
        StringBuilder sql = new StringBuilder("""
            select
              id, event_type, domain_id, trace_token, subject_id,
              causal_parent, trigger_event_id, gate_trace_id,
              idempotency_key,
              decision_output::text as decision_output_text,
              confidence, occurred_on, status, policy_version
            from state_logs
            where 1=1
            """);

        List<Object> args = new ArrayList<>();
        if (traceToken != null && !traceToken.trim().isEmpty()) {
            sql.append(" and trace_token = ? ");
            args.add(traceToken.trim());
        }
        if (subjectId != null && !subjectId.trim().isEmpty()) {
            sql.append(" and subject_id = ? ");
            args.add(subjectId.trim());
        }
        sql.append(" order by occurred_on asc ");
        sql.append(" limit ? ");
        args.add(limit);

        return jdbc.query(sql.toString(), mapper(), args.toArray());
    }

    @Override
    public Optional<StateLogResponse> findByIdempotencyKey(String idempotencyKey) {
        String key = normalize(idempotencyKey);
        if (key == null) return Optional.empty();

        String sql = """
            select
              id, event_type, domain_id, trace_token, subject_id,
              causal_parent, trigger_event_id, gate_trace_id,
              idempotency_key,
              decision_output::text as decision_output_text,
              confidence, occurred_on, status, policy_version
            from state_logs
            where idempotency_key = ?
            order by occurred_on asc
            limit 1
            """;

        List<StateLogResponse> rows = jdbc.query(sql, mapper(), key);
        if (rows.isEmpty()) return Optional.empty();
        return Optional.of(rows.get(0));
    }

    private RowMapper<StateLogResponse> mapper() {
        return (ResultSet rs, int rowNum) -> {
            StateLogResponse out = new StateLogResponse();
            out.setId(rs.getString("id"));
            out.setEventType(rs.getString("event_type"));
            out.setDomainId(rs.getString("domain_id"));
            out.setTraceToken(rs.getString("trace_token"));
            out.setSubjectId(rs.getString("subject_id"));
            out.setCausalParent(rs.getString("causal_parent"));
            out.setTriggerEventId(rs.getString("trigger_event_id"));
            out.setGateTraceId(rs.getString("gate_trace_id"));
            out.setIdempotencyKey(rs.getString("idempotency_key"));
            out.setConfidence(rs.getDouble("confidence"));
            Timestamp occurred = rs.getTimestamp("occurred_on");
            out.setOccurredOn(occurred == null ? null : occurred.toInstant().toString());
            out.setStatus(rs.getString("status"));
            out.setPolicyVersion(rs.getString("policy_version"));

            String decisionText = rs.getString("decision_output_text");
            out.setDecisionOutput(parseJson(decisionText));
            return out;
        };
    }

    private String normalize(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    private OffsetDateTime parseOffsetDateTime(String iso) {
        try {
            return OffsetDateTime.parse(iso);
        } catch (Exception e) {
            return OffsetDateTime.now();
        }
    }

    private String safeJson(JsonNode node) {
        try {
            if (node == null) return "{}";
            return objectMapper.writeValueAsString(node);
        } catch (Exception e) {
            return "{}";
        }
    }

    private JsonNode parseJson(String text) {
        try {
            if (text == null || text.trim().isEmpty()) return objectMapper.readTree("{}");
            return objectMapper.readTree(text);
        } catch (Exception e) {
            try {
                return objectMapper.readTree("{}");
            } catch (Exception ignored) {
                return null;
            }
        }
    }
}
























