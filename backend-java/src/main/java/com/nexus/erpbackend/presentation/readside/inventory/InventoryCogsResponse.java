package com.nexus.erpbackend.presentation.readside.inventory;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class InventoryCogsResponse {
    private String orderId;
    private String traceToken;
    private double totalQty;
    private double totalCogs;
    private Map<String, Double> bySku = new HashMap<>();
    private List<Line> lines = new ArrayList<>();

    public String getOrderId() {
        return orderId;
    }

    public void setOrderId(String orderId) {
        this.orderId = orderId;
    }

    public String getTraceToken() {
        return traceToken;
    }

    public void setTraceToken(String traceToken) {
        this.traceToken = traceToken;
    }

    public double getTotalQty() {
        return totalQty;
    }

    public void setTotalQty(double totalQty) {
        this.totalQty = totalQty;
    }

    public double getTotalCogs() {
        return totalCogs;
    }

    public void setTotalCogs(double totalCogs) {
        this.totalCogs = totalCogs;
    }

    public Map<String, Double> getBySku() {
        return bySku;
    }

    public void setBySku(Map<String, Double> bySku) {
        this.bySku = bySku;
    }

    public List<Line> getLines() {
        return lines;
    }

    public void setLines(List<Line> lines) {
        this.lines = lines;
    }

    public static class Line {
        private String skuId;
        private double qty;
        private double amount;

        public String getSkuId() {
            return skuId;
        }

        public void setSkuId(String skuId) {
            this.skuId = skuId;
        }

        public double getQty() {
            return qty;
        }

        public void setQty(double qty) {
            this.qty = qty;
        }

        public double getAmount() {
            return amount;
        }

        public void setAmount(double amount) {
            this.amount = amount;
        }
    }
}
