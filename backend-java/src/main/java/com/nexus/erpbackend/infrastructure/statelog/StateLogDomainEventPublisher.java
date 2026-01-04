package com.nexus.erpbackend.infrastructure.statelog;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.erpbackend.application.common.DomainEventPublisher;
import com.nexus.erpbackend.application.common.LedgerEntryWriter;
import com.nexus.erpbackend.application.statelog.StateLogStore;
import com.nexus.erpbackend.domain.common.DomainEvent;
import com.nexus.erpbackend.presentation.statelog.StateLogRequest;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;

@Service
public class StateLogDomainEventPublisher implements DomainEventPublisher {
    private final StateLogStore store;
    private final ObjectMapper objectMapper;
    private final LedgerEntryWriter ledgerEntryWriter;

    public StateLogDomainEventPublisher(
            StateLogStore store,
            ObjectMapper objectMapper,
            LedgerEntryWriter ledgerEntryWriter
    ) {
        this.store = store;
        this.objectMapper = objectMapper;
        this.ledgerEntryWriter = ledgerEntryWriter;
    }

    @Override
    public void publishAll(List<DomainEvent> events) {
        if (events == null || events.isEmpty()) return;
        for (DomainEvent e : events) {
            String eventId = buildId(e);
            StateLogRequest req = new StateLogRequest();
            req.setId(eventId);
            req.setEventType(e.getEventType());
            req.setDomainId(normalizeDomainId(e.getDomainId()));
            req.setTraceToken(e.getTraceToken());
            req.setSubjectId(e.getSubjectId());
            req.setDecisionOutput(objectMapper.valueToTree(e.getPayload()));
            req.setConfidence(1.0);
            req.setOccurredOn((e.getOccurredOn() == null ? Instant.now() : e.getOccurredOn()).toString());
            req.setStatus("COMMITTED");
            store.insert(req);
            ledgerEntryWriter.writeEntries(e, eventId);
        }
    }

    private String buildId(DomainEvent e) {
        String base = String.valueOf(e.getEventType()) + ":" + String.valueOf(e.getSubjectId());
        return "EVT-" + Math.abs(base.hashCode()) + "-" + System.currentTimeMillis();
    }

    private String normalizeDomainId(String domainId) {
        if (domainId == null) return "UNKNOWN";
        String trimmed = domainId.trim();
        return trimmed.isEmpty() ? "UNKNOWN" : trimmed;
    }
}
