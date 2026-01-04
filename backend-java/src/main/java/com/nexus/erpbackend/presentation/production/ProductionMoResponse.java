package com.nexus.erpbackend.presentation.production;

public class ProductionMoResponse {
    private String moId;
    private String orderId;
    private String skuId;
    private String status;
    private Double plannedQty;
    private Double completedQty;
    private String traceToken;
    private String createdAt;
    private String dueDateIso;

    public String getMoId() {
        return moId;
    }

    public void setMoId(String moId) {
        this.moId = moId;
    }

    public String getSkuId() {
        return skuId;
    }

    public void setSkuId(String skuId) {
        this.skuId = skuId;
    }

    public String getOrderId() {
        return orderId;
    }

    public void setOrderId(String orderId) {
        this.orderId = orderId;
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

    public Double getCompletedQty() {
        return completedQty;
    }

    public void setCompletedQty(Double completedQty) {
        this.completedQty = completedQty;
    }

    public String getTraceToken() {
        return traceToken;
    }

    public void setTraceToken(String traceToken) {
        this.traceToken = traceToken;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }

    public String getDueDateIso() {
        return dueDateIso;
    }

    public void setDueDateIso(String dueDateIso) {
        this.dueDateIso = dueDateIso;
    }
}
