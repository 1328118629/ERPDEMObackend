package com.nexus.erpbackend.presentation.readside.p2p;

import java.util.ArrayList;
import java.util.List;

public class P2PDetailResponse {
    private String poId;
    private String traceToken;
    private String supplierId;
    private String supplierName;
    private String currency;
    private String status;
    private Double totalAmount;
    private Double orderedQty;
    private String expectedDeliveryDateIso;
    private List<LineItem> items = new ArrayList<>();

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

    public String getSupplierId() {
        return supplierId;
    }

    public void setSupplierId(String supplierId) {
        this.supplierId = supplierId;
    }

    public String getSupplierName() {
        return supplierName;
    }

    public void setSupplierName(String supplierName) {
        this.supplierName = supplierName;
    }

    public String getCurrency() {
        return currency;
    }

    public void setCurrency(String currency) {
        this.currency = currency;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Double getTotalAmount() {
        return totalAmount;
    }

    public void setTotalAmount(Double totalAmount) {
        this.totalAmount = totalAmount;
    }

    public Double getOrderedQty() {
        return orderedQty;
    }

    public void setOrderedQty(Double orderedQty) {
        this.orderedQty = orderedQty;
    }

    public String getExpectedDeliveryDateIso() {
        return expectedDeliveryDateIso;
    }

    public void setExpectedDeliveryDateIso(String expectedDeliveryDateIso) {
        this.expectedDeliveryDateIso = expectedDeliveryDateIso;
    }

    public List<LineItem> getItems() {
        return items;
    }

    public void setItems(List<LineItem> items) {
        this.items = items == null ? new ArrayList<>() : items;
    }

    public static class LineItem {
        private String lineId;
        private String skuId;
        private String skuName;
        private Double orderedQty;
        private Double unitPrice;
        private Double amount;

        public String getLineId() {
            return lineId;
        }

        public void setLineId(String lineId) {
            this.lineId = lineId;
        }

        public String getSkuId() {
            return skuId;
        }

        public void setSkuId(String skuId) {
            this.skuId = skuId;
        }

        public String getSkuName() {
            return skuName;
        }

        public void setSkuName(String skuName) {
            this.skuName = skuName;
        }

        public Double getOrderedQty() {
            return orderedQty;
        }

        public void setOrderedQty(Double orderedQty) {
            this.orderedQty = orderedQty;
        }

        public Double getUnitPrice() {
            return unitPrice;
        }

        public void setUnitPrice(Double unitPrice) {
            this.unitPrice = unitPrice;
        }

        public Double getAmount() {
            return amount;
        }

        public void setAmount(Double amount) {
            this.amount = amount;
        }
    }
}
