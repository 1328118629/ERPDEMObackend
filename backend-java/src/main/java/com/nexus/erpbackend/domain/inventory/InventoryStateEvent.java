package com.nexus.erpbackend.domain.inventory;

import com.nexus.erpbackend.domain.common.DomainEvent;

import java.time.Instant;
import java.util.Map;

public class InventoryStateEvent implements DomainEvent {
    private final String eventType;
    private final Instant occurredOn;
    private final String domainId;
    private final String traceToken;
    private final String subjectId;
    private final Map<String, Object> payload;

    public InventoryStateEvent(
            String eventType,
            Instant occurredOn,
            String domainId,
            String traceToken,
            String subjectId,
            Map<String, Object> payload
    ) {
        this.eventType = eventType;
        this.occurredOn = occurredOn;
        this.domainId = domainId;
        this.traceToken = traceToken;
        this.subjectId = subjectId;
        this.payload = payload;
    }

    @Override
    public String getEventType() { return eventType; }

    @Override
    public Instant getOccurredOn() { return occurredOn; }

    @Override
    public String getDomainId() { return domainId; }

    @Override
    public String getTraceToken() { return traceToken; }

    @Override
    public String getSubjectId() { return subjectId; }

    @Override
    public Map<String, Object> getPayload() { return payload; }
}
