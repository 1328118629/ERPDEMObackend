package com.nexus.erpbackend.application.p2p;

import com.nexus.erpbackend.application.common.DomainEventPublisher;
import com.nexus.erpbackend.domain.p2p.ProcurementOrder;
import com.nexus.erpbackend.domain.p2p.ProcurementOrderRepository;

public class ReceiveInvoiceUseCase {
    private final ProcurementOrderRepository repository;
    private final DomainEventPublisher publisher;

    public ReceiveInvoiceUseCase(ProcurementOrderRepository repository, DomainEventPublisher publisher) {
        this.repository = repository;
        this.publisher = publisher;
    }

    public void execute(String orderId, String invoiceNo, double amount, String traceToken) {
        ProcurementOrder order = repository.findById(orderId).orElseThrow();
        order.receiveInvoice(invoiceNo, amount, traceToken);
        repository.save(order);
        publisher.publishAll(order.pullEvents());
    }
}
