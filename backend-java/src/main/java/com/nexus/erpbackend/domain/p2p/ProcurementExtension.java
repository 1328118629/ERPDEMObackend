package com.nexus.erpbackend.domain.p2p;

import java.util.Map;

public class ProcurementExtension {
    private final Map<String, Object> notes;

    public ProcurementExtension(Map<String, Object> notes) {
        this.notes = notes;
    }

    public Map<String, Object> getNotes() { return notes; }
}
