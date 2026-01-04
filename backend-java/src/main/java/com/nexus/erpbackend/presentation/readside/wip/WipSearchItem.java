package com.nexus.erpbackend.presentation.readside.wip;

public class WipSearchItem {
    private String moId;
    private String traceToken;
    private String lastOccurredOn;
    private Double amountCny;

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

    public String getLastOccurredOn() {
        return lastOccurredOn;
    }

    public void setLastOccurredOn(String lastOccurredOn) {
        this.lastOccurredOn = lastOccurredOn;
    }

    /**
     * A lightweight amount signal for suggestions (derived from MaterialsIssuedToMo decision_output.issuedValue).
     */
    public Double getAmountCny() {
        return amountCny;
    }

    public void setAmountCny(Double amountCny) {
        this.amountCny = amountCny;
    }
}






















