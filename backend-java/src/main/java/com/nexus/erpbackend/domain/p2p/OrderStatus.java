package com.nexus.erpbackend.domain.p2p;

public enum OrderStatus {
    DRAFT,
    SUBMITTED,
    APPROVED,
    REJECTED,
    WAITING_PAYMENT,
    PAID,
    SHIPPING,
    PARTIAL_RECEIPT,
    COMPLETED,
    CANCELLED,
    EXCEPTION
}
