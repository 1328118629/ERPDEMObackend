package com.nexus.erpbackend.application.common;

import com.nexus.erpbackend.domain.common.DomainEvent;

public interface LedgerEntryWriter {
    void writeEntries(DomainEvent event, String triggerEventId);
}
