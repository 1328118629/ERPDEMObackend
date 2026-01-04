package com.nexus.erpbackend.presentation.readside.p2p;

import java.util.List;
import java.util.Map;

public class P2PGateResponse {
    private String poId;
    private String traceToken;
    private boolean ok;
    private List<String> reasons;
    private List<String> issues;
    private List<String> missingSteps;
    private Map<String, Object> steps;

    public String getPoId() {
        return poId;
    }

    public void setPoId(String poId) {
        this.poId = poId;
    }

    public String getTraceToken() {
        return traceToken;
    }

    public void setTraceToken(String traceToken) {
        this.traceToken = traceToken;
    }

    public boolean isOk() {
        return ok;
    }

    public void setOk(boolean ok) {
        this.ok = ok;
    }

    public List<String> getReasons() {
        return reasons;
    }

    public void setReasons(List<String> reasons) {
        this.reasons = reasons;
    }

    public List<String> getIssues() {
        return issues;
    }

    public void setIssues(List<String> issues) {
        this.issues = issues;
    }

    public List<String> getMissingSteps() {
        return missingSteps;
    }

    public void setMissingSteps(List<String> missingSteps) {
        this.missingSteps = missingSteps;
    }

    public Map<String, Object> getSteps() {
        return steps;
    }

    public void setSteps(Map<String, Object> steps) {
        this.steps = steps;
    }
}
