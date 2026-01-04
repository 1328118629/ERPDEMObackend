package com.nexus.erpbackend.domain.p2p;

import java.time.Instant;

public class ProcurementMaster {
    private final String id;
    private final String supplierId;
    private final String supplierName;
    private final String currency;
    private final double totalAmount;
    private final Instant orderDate;
    private Instant expectedDeliveryDate;
    private OrderStatus status;
    private PaymentStatus paymentStatus;

    public ProcurementMaster(
            String id,
            String supplierId,
            String supplierName,
            String currency,
            double totalAmount,
            Instant orderDate,
            Instant expectedDeliveryDate
    ) {
        this.id = id;
        this.supplierId = supplierId;
        this.supplierName = supplierName;
        this.currency = currency;
        this.totalAmount = totalAmount;
        this.orderDate = orderDate;
        this.expectedDeliveryDate = expectedDeliveryDate;
        this.status = OrderStatus.DRAFT;
        this.paymentStatus = PaymentStatus.UNPAID;
    }

    public String getId() { return id; }
    public String getSupplierId() { return supplierId; }
    public String getSupplierName() { return supplierName; }
    public String getCurrency() { return currency; }
    public double getTotalAmount() { return totalAmount; }
    public Instant getOrderDate() { return orderDate; }
    public Instant getExpectedDeliveryDate() { return expectedDeliveryDate; }
    public OrderStatus getStatus() { return status; }
    public PaymentStatus getPaymentStatus() { return paymentStatus; }

    public void setExpectedDeliveryDate(Instant expectedDeliveryDate) {
        this.expectedDeliveryDate = expectedDeliveryDate;
    }

    public void setStatus(OrderStatus status) {
        this.status = status;
    }

    public void setPaymentStatus(PaymentStatus paymentStatus) {
        this.paymentStatus = paymentStatus;
    }
}
