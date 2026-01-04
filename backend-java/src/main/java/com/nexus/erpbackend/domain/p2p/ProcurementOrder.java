package com.nexus.erpbackend.domain.p2p;

import com.nexus.erpbackend.domain.common.AggregateRoot;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

public class ProcurementOrder extends AggregateRoot {
    private static final String DOMAIN_ID = "PROCUREMENT";
    private final ProcurementMaster master;
    private final ProcurementBusinessContext business;
    private final ProcurementExtension extension;
    private final List<ProcurementStateEvent> stateEvents;
    private final List<ProcurementLine> lines;

    public ProcurementOrder(
            ProcurementMaster master,
            ProcurementBusinessContext business,
            ProcurementExtension extension,
            List<ProcurementLine> lines
    ) {
        this.master = master;
        this.business = business;
        this.extension = extension;
        this.lines = lines == null ? new ArrayList<>() : lines;
        this.stateEvents = new ArrayList<>();
    }

    public String getId() { return master.getId(); }
    public ProcurementMaster getMaster() { return master; }
    public ProcurementBusinessContext getBusiness() { return business; }
    public ProcurementExtension getExtension() { return extension; }
    public List<ProcurementLine> getLines() { return lines; }
    public List<ProcurementStateEvent> getStateEvents() { return stateEvents; }

    public void approve(String traceToken, String actor) {
        master.setStatus(OrderStatus.APPROVED);
        List<Map<String, Object>> items = lines.stream()
                .map(l -> {
                    Map<String, Object> item = new HashMap<>();
                    item.put("lineId", l.getId());
                    item.put("skuId", l.getSkuId());
                    item.put("orderedQty", l.getOrderedQty());
                    item.put("unitPrice", l.getUnitPrice());
                    item.put("amount", l.getOrderedQty() * l.getUnitPrice());
                    return item;
                })
                .collect(Collectors.toList());
        emit("OrderApproved@v1", traceToken, Map.of(
                "orderId", master.getId(),
                "supplierId", master.getSupplierId(),
                "amount", master.getTotalAmount(),
                "currency", master.getCurrency(),
                "actor", actor,
                "items", items
        ));
    }

    public void receiveGoods(String lineId, double qty, String traceToken) {
        ProcurementLine line = lines.stream().filter(l -> l.getId().equals(lineId)).findFirst().orElse(null);
        if (line == null) return;
        line.receive(qty);
        boolean allClosed = lines.stream().noneMatch(ProcurementLine::isOpen);
        master.setStatus(allClosed ? OrderStatus.COMPLETED : OrderStatus.PARTIAL_RECEIPT);
        double amount = qty * line.getUnitPrice();
        double receivedTotal = line.getReceivedQty();
        double remainingQty = Math.max(0, line.getOrderedQty() - receivedTotal);
        double overQty = Math.max(0, receivedTotal - line.getOrderedQty());
        emit("GoodsReceipt@v1", traceToken, Map.of(
                "orderId", master.getId(),
                "lineId", lineId,
                "receivedQty", qty,
                "receivedQtyTotal", receivedTotal,
                "orderedQty", line.getOrderedQty(),
                "remainingQty", remainingQty,
                "overQty", overQty,
                "unitPrice", line.getUnitPrice(),
                "amount", amount
        ));
    }

    public void receiveInvoice(String invoiceNo, double amount, String traceToken) {
        emit("InvoiceReceived@v1", traceToken, Map.of(
                "orderId", master.getId(),
                "invoiceNo", invoiceNo,
                "amount", amount
        ));
    }

    public void releasePayment(double amount, String traceToken, String method) {
        master.setPaymentStatus(PaymentStatus.PAID);
        master.setStatus(OrderStatus.PAID);
        emit("ProcurementPaymentReleased@v1", traceToken, Map.of(
                "orderId", master.getId(),
                "amount", amount,
                "method", method
        ));
    }

    private void emit(String eventType, String traceToken, Map<String, Object> payload) {
        ProcurementStateEvent evt = new ProcurementStateEvent(
                eventType,
                Instant.now(),
                DOMAIN_ID,
                traceToken,
                master.getId(),
                payload
        );
        stateEvents.add(evt);
        addEvent(evt);
    }
}
