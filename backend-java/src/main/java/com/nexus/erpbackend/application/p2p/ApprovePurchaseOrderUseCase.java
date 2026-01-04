package com.nexus.erpbackend.application.p2p;

import com.nexus.erpbackend.application.common.DomainEventPublisher;
import com.nexus.erpbackend.domain.p2p.ProcurementOrder;
import com.nexus.erpbackend.domain.p2p.ProcurementOrderRepository;

public class ApprovePurchaseOrderUseCase {
    private final ProcurementOrderRepository repository;
    private final DomainEventPublisher publisher;

    public ApprovePurchaseOrderUseCase(ProcurementOrderRepository repository, DomainEventPublisher publisher) {
        this.repository = repository;
        this.publisher = publisher;
    }

    public void execute(String orderId, String traceToken, String actor) {
        ProcurementOrder order = repository.findById(orderId).orElseThrow();
        order.approve(traceToken, actor);
        repository.save(order);
        publisher.publishAll(order.pullEvents());
    }
}
