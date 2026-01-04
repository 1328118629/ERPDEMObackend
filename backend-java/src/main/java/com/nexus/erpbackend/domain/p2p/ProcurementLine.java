package com.nexus.erpbackend.domain.p2p;

public class ProcurementLine {
    private final String id;
    private final String skuId;
    private final String productName;
    private final double orderedQty;
    private double receivedQty;
    private final double unitPrice;

    public ProcurementLine(String id, String skuId, String productName, double orderedQty, double unitPrice) {
        this.id = id;
        this.skuId = skuId;
        this.productName = productName;
        this.orderedQty = orderedQty;
        this.unitPrice = unitPrice;
        this.receivedQty = 0;
    }

    public String getId() { return id; }
    public String getSkuId() { return skuId; }
    public String getProductName() { return productName; }
    public double getOrderedQty() { return orderedQty; }
    public double getReceivedQty() { return receivedQty; }
    public double getUnitPrice() { return unitPrice; }

    public boolean isOpen() { return receivedQty < orderedQty; }

    public void receive(double qty) {
        this.receivedQty += qty;
    }
}
