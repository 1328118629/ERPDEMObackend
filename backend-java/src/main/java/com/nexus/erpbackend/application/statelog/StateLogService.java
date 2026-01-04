package com.nexus.erpbackend.application.statelog;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.erpbackend.application.common.CausalEdgeWriter;
import com.nexus.erpbackend.application.common.LedgerEntryWriter;
import com.nexus.erpbackend.domain.common.DomainEvent;
import com.nexus.erpbackend.presentation.statelog.StateLogRequest;
import com.nexus.erpbackend.presentation.statelog.StateLogResponse;

@Service
public class StateLogService {

    private final StateLogStore store;
    private final ObjectMapper objectMapper;
    private final LedgerEntryWriter ledgerEntryWriter;
    private final CausalEdgeWriter causalEdgeWriter;

    public StateLogService(StateLogStore store, ObjectMapper objectMapper, LedgerEntryWriter ledgerEntryWriter, CausalEdgeWriter causalEdgeWriter) {
        this.store = store;
        this.objectMapper = objectMapper;
        this.ledgerEntryWriter = ledgerEntryWriter;
        this.causalEdgeWriter = causalEdgeWriter;
    }

    public List<StateLogResponse> list(String traceToken, String subjectId, Integer limit) {
        int safeLimit = limit == null ? 200 : Math.max(1, Math.min(2000, limit));
        return store.list(traceToken, subjectId, safeLimit);
    }

    /**
     * Returns true if a new row was inserted, false if it was deduplicated.
     */
    public boolean append(StateLogRequest req) {
        if (req.getIdempotencyKey() != null && !req.getIdempotencyKey().trim().isEmpty()) {
            Optional<StateLogResponse> existing = store.findByIdempotencyKey(req.getIdempotencyKey().trim());
            if (existing.isPresent()) return false;
        }
        store.insert(req);
        if ("COMMITTED".equalsIgnoreCase(String.valueOf(req.getStatus()))) {
            ledgerEntryWriter.writeEntries(toDomainEvent(req), req.getId());
            causalEdgeWriter.writeEdges(req);
        }
        return true;
    }

    public int backfillLedger(String traceToken, String subjectId, Integer limit) {
        int safeLimit = limit == null ? 2000 : Math.max(1, Math.min(10000, limit));
        List<StateLogResponse> logs = store.list(traceToken, subjectId, safeLimit);
        int posted = 0;
        for (StateLogResponse log : logs) {
            if (!"COMMITTED".equalsIgnoreCase(String.valueOf(log.getStatus()))) continue;
            ledgerEntryWriter.writeEntries(toDomainEvent(log), log.getId());
            posted++;
        }
        return posted;
    }

    private DomainEvent toDomainEvent(StateLogRequest req) {
        final Map<String, Object> payload = objectMapper.convertValue(
                req.getDecisionOutput(),
                new TypeReference<Map<String, Object>>() {}
        );
        final Instant occurred = parseInstant(req.getOccurredOn());
        return new DomainEvent() {
            @Override public String getEventType() { return req.getEventType(); }
            @Override public Instant getOccurredOn() { return occurred; }
            @Override public String getDomainId() { return req.getDomainId(); }
            @Override public String getTraceToken() { return req.getTraceToken(); }
            @Override public String getSubjectId() { return req.getSubjectId(); }
            @Override public Map<String, Object> getPayload() { return payload; }
        };
    }

    private DomainEvent toDomainEvent(StateLogResponse res) {
        final Map<String, Object> payload = objectMapper.convertValue(
                res.getDecisionOutput(),
                new TypeReference<Map<String, Object>>() {}
        );
        final Instant occurred = parseInstant(res.getOccurredOn());
        return new DomainEvent() {
            @Override public String getEventType() { return res.getEventType(); }
            @Override public Instant getOccurredOn() { return occurred; }
            @Override public String getDomainId() { return res.getDomainId(); }
            @Override public String getTraceToken() { return res.getTraceToken(); }
            @Override public String getSubjectId() { return res.getSubjectId(); }
            @Override public Map<String, Object> getPayload() { return payload; }
        };
    }

    private Instant parseInstant(String iso) {
        try {
            if (iso == null || iso.trim().isEmpty()) return Instant.now();
            return Instant.parse(iso.trim());
        } catch (Exception e) {
            return Instant.now();
        }
    }
}











