package com.nexus.erpbackend.application.p2p;

import com.nexus.erpbackend.application.common.DomainEventPublisher;
import com.nexus.erpbackend.domain.p2p.ProcurementOrder;
import com.nexus.erpbackend.domain.p2p.ProcurementOrderRepository;

public class PostGoodsReceiptUseCase {
    private final ProcurementOrderRepository repository;
    private final DomainEventPublisher publisher;

    public PostGoodsReceiptUseCase(ProcurementOrderRepository repository, DomainEventPublisher publisher) {
        this.repository = repository;
        this.publisher = publisher;
    }

    public void execute(String orderId, String lineId, double qty, String traceToken) {
        ProcurementOrder order = repository.findById(orderId).orElseThrow();
        order.receiveGoods(lineId, qty, traceToken);
        repository.save(order);
        publisher.publishAll(order.pullEvents());
    }
}
