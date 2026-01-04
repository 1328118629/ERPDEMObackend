package com.nexus.erpbackend.application.common;

import com.nexus.erpbackend.domain.common.DomainEvent;

import java.util.List;

public interface DomainEventPublisher {
    void publishAll(List<DomainEvent> events);
}
