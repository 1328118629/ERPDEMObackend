package com.nexus.erpbackend.infrastructure.causal;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.erpbackend.application.common.CausalEdgeWriter;
import com.nexus.erpbackend.presentation.statelog.StateLogRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

@Service
public class JdbcCausalEdgeWriter implements CausalEdgeWriter {
    private static final double DEFAULT_THRESHOLD = 0.35;
    private static final String GATE_VERSION = "GATE-V1";

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public JdbcCausalEdgeWriter(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    @Override
    public void writeEdges(StateLogRequest req) {
        if (req == null) return;
        if (!"COMMITTED".equalsIgnoreCase(String.valueOf(req.getStatus()))) return;

        String toId = safeText(req.getId(), "");
        if (toId.isEmpty()) return;

        String traceToken = safeText(req.getTraceToken(), "TRACE-UNKNOWN");
        String eventType = safeText(req.getEventType(), "UNKNOWN");
        String domainId = safeText(req.getDomainId(), "UNKNOWN");
        String causalParent = safeText(req.getCausalParent(), "");
        String triggerEventId = safeText(req.getTriggerEventId(), "");
        String gateTraceId = safeText(req.getGateTraceId(), "");

        Instant occurred = parseInstant(req.getOccurredOn());
        Map<String, Object> payload = toMap(req);

        GateDecision gate = computeGateDecision(eventType, req.getConfidence(), payload);

        if (!causalParent.isEmpty()) {
            insertEdge(traceToken, causalParent, toId, "PRECEDES", occurred, eventType, domainId, payload, gate, true);
        }
        if (!triggerEventId.isEmpty()) {
            String relation = gate.allow ? "CAUSES" : "GATED_OUT";
            insertEdge(traceToken, triggerEventId, toId, relation, occurred, eventType, domainId, payload, gate, false);
        }
        if (!gateTraceId.isEmpty()) {
            insertEdge(traceToken, gateTraceId, toId, "GATED_BY", occurred, eventType, domainId, payload, gate, true);
        }
    }

    private void insertEdge(
            String traceToken,
            String fromId,
            String toId,
            String relationType,
            Instant occurredOn,
            String eventType,
            String domainId,
            Map<String, Object> payload,
            GateDecision gate,
            boolean forceAllow
    ) {
        String gateDecision = forceAllow ? "ALLOW" : gate.decision;
        Double gateScore = forceAllow ? 1.0 : gate.score;
        String gateReason = forceAllow ? "structural" : gate.reason;

        String id = buildEdgeId(traceToken, fromId, toId, relationType);
        Map<String, Object> metadata = new HashMap<>();
        metadata.put("eventType", eventType);
        metadata.put("domainId", domainId);
        metadata.put("gateScore", gateScore);
        metadata.put("gateDecision", gateDecision);
        metadata.put("gateReason", gateReason);
        metadata.put("gateVersion", GATE_VERSION);
        metadata.put("payloadKeys", payload == null ? null : payload.keySet());

        String sql = """
            insert into causal_edges(
              id, trace_token, from_event_id, to_event_id, relation_type,
              gate_score, gate_decision, gate_reason, gate_version,
              occurred_on, metadata
            )
            values (
              ?, ?, ?, ?, ?,
              ?, ?, ?, ?,
              ?, (?::jsonb)
            )
            on conflict (id) do nothing
            """;

        jdbc.update(
                sql,
                id,
                traceToken,
                fromId,
                toId,
                relationType,
                gateScore,
                gateDecision,
                gateReason,
                GATE_VERSION,
                Timestamp.from(occurredOn),
                safeJson(metadata)
        );
    }

    private GateDecision computeGateDecision(String eventType, Double confidence, Map<String, Object> payload) {
        double score = 0.6;
        Double amount = readAmount(payload);
        if (amount != null && amount > 0) {
            score = amount / (amount + 50000.0);
        }
        if (confidence != null && confidence >= 0 && confidence <= 1) {
            score = score * confidence;
        }
        if (eventType.toLowerCase().contains("blocked")) {
            score = Math.min(score, 0.05);
        }
        String decision = score >= DEFAULT_THRESHOLD ? "ALLOW" : "BLOCK";
        String reason = decision.equals("ALLOW") ? "score>=threshold" : "score<threshold";
        return new GateDecision(score, decision, reason, decision.equals("ALLOW"));
    }

    private Double readAmount(Map<String, Object> payload) {
        if (payload == null) return null;
        Object raw = payload.get("amount");
        if (raw == null) raw = payload.get("totalAmount");
        if (raw == null) raw = payload.get("receivedAmount");
        if (raw == null) raw = payload.get("cogsFromWms");
        if (raw == null) raw = payload.get("estimatedCogs");
        if (raw instanceof Number) return ((Number) raw).doubleValue();
        try {
            return raw == null ? null : Double.parseDouble(raw.toString());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private Map<String, Object> toMap(StateLogRequest req) {
        try {
            return objectMapper.convertValue(
                    req.getDecisionOutput(),
                    new TypeReference<Map<String, Object>>() {}
            );
        } catch (IllegalArgumentException e) {
            return new HashMap<>();
        }
    }

    private String buildEdgeId(String traceToken, String fromId, String toId, String relationType) {
        String base = traceToken + ":" + fromId + ":" + toId + ":" + relationType;
        return "EDGE-" + Math.abs(base.hashCode());
    }

    private Instant parseInstant(String iso) {
        try {
            if (iso == null || iso.trim().isEmpty()) return Instant.now();
            return Instant.parse(iso.trim());
        } catch (Exception e) {
            return Instant.now();
        }
    }

    private String safeText(String value, String fallback) {
        if (value == null) return fallback;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? fallback : trimmed;
    }

    private String safeJson(Map<String, Object> payload) {
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (Exception e) {
            return "{}";
        }
    }

    private static final class GateDecision {
        private final double score;
        private final String decision;
        private final String reason;
        private final boolean allow;

        private GateDecision(double score, String decision, String reason, boolean allow) {
            this.score = score;
            this.decision = decision;
            this.reason = reason;
            this.allow = allow;
        }
    }
}
