package com.nexus.erpbackend.domain.p2p;

import java.util.Map;

public class ProcurementBusinessContext {
    private final Map<String, Object> attributes;

    public ProcurementBusinessContext(Map<String, Object> attributes) {
        this.attributes = attributes;
    }

    public Map<String, Object> getAttributes() { return attributes; }
}
