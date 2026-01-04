package com.nexus.erpbackend.presentation.readside.wip;

import java.util.List;
import java.util.Map;

public class WipSummaryResponse {
    private String moId;
    private String traceToken;
    private String stage;
    private Map<String, Object> steps;
    private List<String> issues;

    public String getMoId() {
        return moId;
    }

    public void setMoId(String moId) {
        this.moId = moId;
    }

    public String getTraceToken() {
        return traceToken;
    }

    public void setTraceToken(String traceToken) {
        this.traceToken = traceToken;
    }

    /**
     * Stage is a stable, UI-friendly code:
     * - MATERIAL_PENDING
     * - PROCESS_PENDING
     * - PUTAWAY_PENDING
     * - CLOSED
     */
    public String getStage() {
        return stage;
    }

    public void setStage(String stage) {
        this.stage = stage;
    }

    public Map<String, Object> getSteps() {
        return steps;
    }

    public void setSteps(Map<String, Object> steps) {
        this.steps = steps;
    }

    public List<String> getIssues() {
        return issues;
    }

    public void setIssues(List<String> issues) {
        this.issues = issues;
    }
}






















