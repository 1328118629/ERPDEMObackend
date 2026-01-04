package com.nexus.erpbackend.application.readside;

import com.fasterxml.jackson.databind.JsonNode;
import com.nexus.erpbackend.presentation.statelog.StateLogResponse;

import java.util.HashMap;
import java.util.Map;

final class ReadSideUtil {
    private ReadSideUtil() {}

    static String normalize(String s) {
        if (s == null) return "";
        return s.trim();
    }

    static String text(JsonNode node, String field) {
        if (node == null || field == null) return "";
        JsonNode v = node.get(field);
        if (v == null || v.isNull()) return "";
        return v.asText("");
    }

    static boolean contains(JsonNode node, String field, String needle) {
        String v = text(node, field);
        if (v.isEmpty() || needle == null) return false;
        return v.contains(needle);
    }

    static Map<String, Object> step(boolean present, StateLogResponse log) {
        Map<String, Object> m = new HashMap<>();
        m.put("present", present);
        m.put("eventId", log == null ? null : log.getId());
        m.put("occurredOn", log == null ? null : log.getOccurredOn());
        m.put("eventType", log == null ? null : log.getEventType());
        return m;
    }
}









