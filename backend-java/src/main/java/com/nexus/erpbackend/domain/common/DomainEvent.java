package com.nexus.erpbackend.domain.common;

import java.time.Instant;
import java.util.Map;

public interface DomainEvent {
    String getEventType();
    Instant getOccurredOn();
    String getDomainId();
    String getTraceToken();
    String getSubjectId();
    Map<String, Object> getPayload();
}
