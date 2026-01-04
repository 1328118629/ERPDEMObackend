package com.nexus.erpbackend.domain.common;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public abstract class AggregateRoot {
    private final List<DomainEvent> domainEvents = new ArrayList<>();

    protected void addEvent(DomainEvent event) {
        if (event != null) domainEvents.add(event);
    }

    public List<DomainEvent> pullEvents() {
        if (domainEvents.isEmpty()) return Collections.emptyList();
        List<DomainEvent> out = new ArrayList<>(domainEvents);
        domainEvents.clear();
        return out;
    }
}
