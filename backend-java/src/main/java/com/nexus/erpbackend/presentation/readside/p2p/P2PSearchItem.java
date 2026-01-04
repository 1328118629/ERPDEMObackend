package com.nexus.erpbackend.presentation.readside.p2p;

public class P2PSearchItem {
    private String poId;
    private String traceToken;
    private String lastOccurredOn;
    private Double amountCny;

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

    public String getLastOccurredOn() {
        return lastOccurredOn;
    }

    public void setLastOccurredOn(String lastOccurredOn) {
        this.lastOccurredOn = lastOccurredOn;
    }

    public Double getAmountCny() {
        return amountCny;
    }

    public void setAmountCny(Double amountCny) {
        this.amountCny = amountCny;
    }
}



