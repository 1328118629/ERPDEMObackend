package com.nexus.erpbackend.presentation.statelog;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public class StateLogRequest {
    @NotBlank
    private String id;

    @NotBlank
    private String eventType;

    @NotBlank
    private String domainId;

    @NotBlank
    private String traceToken;

    @NotBlank
    private String subjectId;

    private String causalParent;
    private String triggerEventId;
    private String gateTraceId;

    private String idempotencyKey;

    @NotNull
    private JsonNode decisionOutput;

    @NotNull
    private Double confidence;

    /**
     * ISO-8601 timestamp string from frontend.
     */
    @NotBlank
    private String occurredOn;

    @NotBlank
    @Pattern(
            regexp = "SUGGESTED|PENDING|COMMITTED|REJECTED|EXCEPTION",
            message = "status must be one of: SUGGESTED, PENDING, COMMITTED, REJECTED, EXCEPTION"
    )
    private String status;

    private String policyVersion;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }

    public String getDomainId() { return domainId; }
    public void setDomainId(String domainId) { this.domainId = domainId; }

    public String getTraceToken() { return traceToken; }
    public void setTraceToken(String traceToken) { this.traceToken = traceToken; }

    public String getSubjectId() { return subjectId; }
    public void setSubjectId(String subjectId) { this.subjectId = subjectId; }

    public String getCausalParent() { return causalParent; }
    public void setCausalParent(String causalParent) { this.causalParent = causalParent; }

    public String getTriggerEventId() { return triggerEventId; }
    public void setTriggerEventId(String triggerEventId) { this.triggerEventId = triggerEventId; }

    public String getGateTraceId() { return gateTraceId; }
    public void setGateTraceId(String gateTraceId) { this.gateTraceId = gateTraceId; }

    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }

    public JsonNode getDecisionOutput() { return decisionOutput; }
    public void setDecisionOutput(JsonNode decisionOutput) { this.decisionOutput = decisionOutput; }

    public Double getConfidence() { return confidence; }
    public void setConfidence(Double confidence) { this.confidence = confidence; }

    public String getOccurredOn() { return occurredOn; }
    public void setOccurredOn(String occurredOn) { this.occurredOn = occurredOn; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getPolicyVersion() { return policyVersion; }
    public void setPolicyVersion(String policyVersion) { this.policyVersion = policyVersion; }
}





