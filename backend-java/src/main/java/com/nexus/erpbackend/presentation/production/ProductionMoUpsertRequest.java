package com.nexus.erpbackend.presentation.production;

public class ProductionMoUpsertRequest {
    private String moId;
    private String orderId;
    private String skuId;
    private String status;
    private Double plannedQty;
    private String dueDateIso;
    private String traceToken;

    public String getMoId() {
        return moId;
    }

    public void setMoId(String moId) {
        this.moId = moId;
    }

    public String getOrderId() {
        return orderId;
    }

    public void setOrderId(String orderId) {
        this.orderId = orderId;
    }

    public String getSkuId() {
        return skuId;
    }

    public void setSkuId(String skuId) {
        this.skuId = skuId;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Double getPlannedQty() {
        return plannedQty;
    }

    public void setPlannedQty(Double plannedQty) {
        this.plannedQty = plannedQty;
    }

    public String getDueDateIso() {
        return dueDateIso;
    }

    public void setDueDateIso(String dueDateIso) {
        this.dueDateIso = dueDateIso;
    }

    public String getTraceToken() {
        return traceToken;
    }

    public void setTraceToken(String traceToken) {
        this.traceToken = traceToken;
    }
}

