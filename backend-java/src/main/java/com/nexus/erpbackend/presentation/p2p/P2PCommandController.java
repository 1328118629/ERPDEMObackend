package com.nexus.erpbackend.presentation.p2p;

import com.nexus.erpbackend.application.common.DomainEventPublisher;
import com.nexus.erpbackend.application.readside.P2PReadSideService;
import com.nexus.erpbackend.domain.common.DomainEvent;
import com.nexus.erpbackend.domain.p2p.ProcurementStateEvent;
import com.nexus.erpbackend.presentation.readside.p2p.P2PGateResponse;
import com.nexus.erpbackend.presentation.readside.p2p.P2PSummaryResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/p2p")
public class P2PCommandController {
    private final DomainEventPublisher publisher;
    private final P2PReadSideService readSideService;

    public P2PCommandController(DomainEventPublisher publisher, P2PReadSideService readSideService) {
        this.publisher = publisher;
        this.readSideService = readSideService;
    }

    @PostMapping("/gr")
    public Map<String, Object> postGoodsReceipt(@Valid @RequestBody GoodsReceiptRequest req) {
        String poId = req.poId.trim();
        ensureStep(poId, "PO_APPROVED", "PO must be approved before GR posting.");
        String traceToken = normalizeTraceToken(req.traceToken, poId);
        double qty = req.qty;
        double unitPrice = req.unitPrice == null ? 0.0 : req.unitPrice;
        double amount = resolveAmount(req.amount, qty, unitPrice);

        Map<String, Object> payload = new HashMap<>();
        payload.put("orderId", poId);
        payload.put("poId", poId);
        if (req.lineId != null && !req.lineId.trim().isEmpty()) payload.put("lineId", req.lineId.trim());
        payload.put("receivedQty", qty);
        payload.put("unitPrice", unitPrice);
        payload.put("amount", amount);
        payload.put("currency", normalizeCurrency(req.currency));
        payload.put("receivedAtIso", req.receivedAtIso == null ? Instant.now().toString() : req.receivedAtIso.trim());

        DomainEvent event = new ProcurementStateEvent(
                "GoodsReceipt@v1",
                Instant.now(),
                "PROCUREMENT",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken);
    }

    @PostMapping("/approve")
    public Map<String, Object> approvePurchaseOrder(@Valid @RequestBody ApproveRequest req) {
        String poId = req.poId.trim();
        String traceToken = normalizeTraceToken(req.traceToken, poId);
        if (req.items == null || req.items.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "items is required");
        }

        List<Map<String, Object>> items = req.items.stream().map(it -> {
            Map<String, Object> item = new HashMap<>();
            if (it.lineId != null && !it.lineId.trim().isEmpty()) item.put("lineId", it.lineId.trim());
            if (it.skuId != null && !it.skuId.trim().isEmpty()) item.put("skuId", it.skuId.trim());
            double qty = it.orderedQty;
            double unitPrice = it.unitPrice == null ? 0.0 : it.unitPrice;
            double amount = it.amount == null ? 0.0 : it.amount;
            if (amount <= 0 && unitPrice > 0 && qty > 0) amount = qty * unitPrice;
            item.put("orderedQty", qty);
            if (unitPrice > 0) item.put("unitPrice", unitPrice);
            if (amount > 0) item.put("amount", amount);
            return item;
        }).toList();

        double amount = req.amount == null ? 0.0 : req.amount;
        if (amount <= 0) {
            amount = items.stream()
                    .mapToDouble(it -> {
                        Object raw = it.get("amount");
                        return raw instanceof Number ? ((Number) raw).doubleValue() : 0.0;
                    })
                    .sum();
        }

        Map<String, Object> payload = new HashMap<>();
        payload.put("orderId", poId);
        payload.put("poId", poId);
        payload.put("supplierId", req.supplierId == null ? "" : req.supplierId.trim());
        payload.put("amount", amount);
        payload.put("currency", normalizeCurrency(req.currency));
        payload.put("items", items);
        if (req.remark != null && !req.remark.trim().isEmpty()) payload.put("auditRemark", req.remark.trim());

        DomainEvent event = new ProcurementStateEvent(
                "OrderApproved@v1",
                Instant.now(),
                "PROCUREMENT",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken);
    }

    @PostMapping("/submit")
    public Map<String, Object> submitPurchaseOrder(@Valid @RequestBody SubmitRequest req) {
        String poId = req.poId.trim();
        String traceToken = normalizeTraceToken(req.traceToken, poId);
        if (req.items == null || req.items.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "items is required");
        }

        List<Map<String, Object>> items = req.items.stream().map(it -> {
            Map<String, Object> item = new HashMap<>();
            if (it.lineId != null && !it.lineId.trim().isEmpty()) item.put("lineId", it.lineId.trim());
            if (it.skuId != null && !it.skuId.trim().isEmpty()) item.put("skuId", it.skuId.trim());
            if (it.skuName != null && !it.skuName.trim().isEmpty()) item.put("skuName", it.skuName.trim());
            double qty = it.orderedQty;
            double unitPrice = it.unitPrice == null ? 0.0 : it.unitPrice;
            double amount = it.amount == null ? 0.0 : it.amount;
            if (amount <= 0 && unitPrice > 0 && qty > 0) amount = qty * unitPrice;
            item.put("orderedQty", qty);
            if (unitPrice > 0) item.put("unitPrice", unitPrice);
            if (amount > 0) item.put("amount", amount);
            return item;
        }).toList();

        double amount = req.amount == null ? 0.0 : req.amount;
        if (amount <= 0) {
            amount = items.stream()
                    .mapToDouble(it -> {
                        Object raw = it.get("amount");
                        return raw instanceof Number ? ((Number) raw).doubleValue() : 0.0;
                    })
                    .sum();
        }

        Map<String, Object> payload = new HashMap<>();
        payload.put("orderId", poId);
        payload.put("poId", poId);
        payload.put("supplierId", req.supplierId == null ? "" : req.supplierId.trim());
        if (req.supplierName != null && !req.supplierName.trim().isEmpty()) payload.put("supplierName", req.supplierName.trim());
        payload.put("amount", amount);
        payload.put("currency", normalizeCurrency(req.currency));
        payload.put("items", items);
        if (req.note != null && !req.note.trim().isEmpty()) payload.put("note", req.note.trim());
        if (req.etaIso != null && !req.etaIso.trim().isEmpty()) payload.put("etaIso", req.etaIso.trim());

        DomainEvent event = new ProcurementStateEvent(
                "PurchaseOrderSubmitted@v1",
                Instant.now(),
                "PROCUREMENT",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken);
    }

    @PostMapping("/reject")
    public Map<String, Object> rejectPurchaseOrder(@Valid @RequestBody RejectRequest req) {
        String poId = req.poId.trim();
        String traceToken = normalizeTraceToken(req.traceToken, poId);
        Map<String, Object> payload = new HashMap<>();
        payload.put("orderId", poId);
        payload.put("poId", poId);
        payload.put("reason", req.reason == null ? "" : req.reason.trim());

        DomainEvent event = new ProcurementStateEvent(
                "PurchaseOrderRejected@v1",
                Instant.now(),
                "PROCUREMENT",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken);
    }

    @PostMapping("/invoice")
    public Map<String, Object> receiveInvoice(@Valid @RequestBody InvoiceRequest req) {
        String poId = req.poId.trim();
        ensureStep(poId, "PO_APPROVED", "PO must be approved before invoice posting.");
        ensureStep(poId, "GOODS_RECEIPT", "GR must be posted before invoice.");
        String traceToken = normalizeTraceToken(req.traceToken, poId);
        String invoiceNo = req.invoiceNo == null || req.invoiceNo.trim().isEmpty()
                ? ("IV-" + System.currentTimeMillis())
                : req.invoiceNo.trim();

        Map<String, Object> payload = new HashMap<>();
        payload.put("orderId", poId);
        payload.put("poId", poId);
        payload.put("invoiceNo", invoiceNo);
        payload.put("amount", req.amount);
        if (req.taxAmount != null) payload.put("taxAmount", req.taxAmount);
        if (req.vendorId != null && !req.vendorId.trim().isEmpty()) payload.put("vendorId", req.vendorId.trim());
        payload.put("currency", normalizeCurrency(req.currency));
        payload.put("receivedAtIso", req.receivedAtIso == null ? Instant.now().toString() : req.receivedAtIso.trim());

        DomainEvent event = new ProcurementStateEvent(
                "InvoiceReceived@v1",
                Instant.now(),
                "FINANCE",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken, "invoiceNo", invoiceNo);
    }

    @PostMapping("/payment")
    public Map<String, Object> releasePayment(@Valid @RequestBody PaymentRequest req) {
        String poId = req.poId.trim();
        String traceToken = normalizeTraceToken(req.traceToken, poId);

        P2PGateResponse gate = readSideService.buildGate(poId);
        if (!gate.isOk()) {
            String reason = gate.getReasons() == null || gate.getReasons().isEmpty()
                    ? "P2P gate blocked"
                    : String.join(" | ", gate.getReasons());
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Payment blocked: " + reason);
        }

        Map<String, Object> payload = new HashMap<>();
        payload.put("orderId", poId);
        payload.put("poId", poId);
        payload.put("amount", req.amount);
        payload.put("method", req.method == null || req.method.trim().isEmpty() ? "BANK_TRANSFER" : req.method.trim());
        if (req.note != null && !req.note.trim().isEmpty()) payload.put("note", req.note.trim());
        payload.put("currency", normalizeCurrency(req.currency));
        payload.put("paidAtIso", Instant.now().toString());

        DomainEvent event = new ProcurementStateEvent(
                "ProcurementPaymentReleased@v1",
                Instant.now(),
                "FINANCE",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken);
    }

    @PostMapping("/close")
    public Map<String, Object> closeP2P(@Valid @RequestBody CloseRequest req) {
        String poId = req.poId.trim();
        String traceToken = normalizeTraceToken(req.traceToken, poId);
        P2PGateResponse gate = readSideService.buildGate(poId);
        if (!gate.isOk()) {
            String reason = gate.getReasons() == null || gate.getReasons().isEmpty()
                    ? "P2P gate blocked"
                    : String.join(" | ", gate.getReasons());
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Close blocked: " + reason);
        }

        Map<String, Object> payload = new HashMap<>();
        payload.put("poId", poId);
        payload.put("closedAtIso", Instant.now().toString());
        if (req.note != null && !req.note.trim().isEmpty()) payload.put("note", req.note.trim());

        DomainEvent event = new ProcurementStateEvent(
                "P2PClosed@v1",
                Instant.now(),
                "FINANCE",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken);
    }

    @PostMapping("/freeze")
    public Map<String, Object> freezeP2P(@Valid @RequestBody FreezeRequest req) {
        String poId = req.poId.trim();
        String traceToken = normalizeTraceToken(req.traceToken, poId);
        String scope = req.scope == null || req.scope.trim().isEmpty() ? "ATTEMPT_CLOSE" : req.scope.trim();
        String actor = req.actor == null || req.actor.trim().isEmpty() ? "USER" : req.actor.trim();

        Map<String, Object> payload = new HashMap<>();
        payload.put("poId", poId);
        payload.put("scope", scope);
        payload.put("actor", actor);
        if (req.note != null && !req.note.trim().isEmpty()) payload.put("note", req.note.trim());

        DomainEvent event = new ProcurementStateEvent(
                "VoucherPackFrozen@v1",
                Instant.now(),
                "FINANCE",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken);
    }

    @PostMapping("/rollback")
    public Map<String, Object> rollback(@Valid @RequestBody RollbackRequest req) {
        String poId = req.poId.trim();
        String traceToken = normalizeTraceToken(req.traceToken, poId);
        String actor = req.actor == null || req.actor.trim().isEmpty() ? "USER" : req.actor.trim();
        double rollbackQty = req.qty == null ? 0.0 : req.qty;
        double rollbackAmount = req.amount == null ? 0.0 : req.amount;
        String originalEventType = req.originalEventType == null ? "" : req.originalEventType.trim();

        Map<String, Object> payload = new HashMap<>();
        payload.put("orderId", poId);
        payload.put("poId", poId);
        payload.put("triggerEventId", req.triggerEventId.trim());
        payload.put("reason", req.reason.trim());
        payload.put("actor", actor);
        payload.put("rollbackQty", rollbackQty);
        payload.put("rollbackAmount", rollbackAmount);
        if (!originalEventType.isEmpty()) payload.put("originalEventType", originalEventType);
        if (req.referenceId != null && !req.referenceId.trim().isEmpty()) payload.put("referenceId", req.referenceId.trim());

        DomainEvent event = new ProcurementStateEvent(
                "RollbackApplied@v1",
                Instant.now(),
                "FINANCE",
                traceToken,
                poId,
                payload
        );
        publisher.publishAll(List.of(event));
        return Map.of("ok", true, "traceToken", traceToken);
    }

    private String normalizeTraceToken(String traceToken, String poId) {
        String raw = traceToken == null ? "" : traceToken.trim();
        return raw.isEmpty() ? "TRC-PO-" + poId : raw;
    }

    private String normalizeCurrency(String currency) {
        String cur = currency == null ? "" : currency.trim();
        return cur.isEmpty() ? "CNY" : cur;
    }

    private double resolveAmount(Double amount, double qty, double unitPrice) {
        if (amount != null && Double.isFinite(amount) && amount > 0) return amount;
        if (unitPrice > 0 && qty > 0) return qty * unitPrice;
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "amount or unitPrice is required");
    }

    private void ensureStep(String poId, String stepKey, String message) {
        P2PSummaryResponse summary = readSideService.buildSummary(poId);
        Map<String, Object> steps = summary.getSteps();
        if (steps == null || stepKey == null) throw new ResponseStatusException(HttpStatus.CONFLICT, message);
        Object raw = steps.get(stepKey);
        if (!(raw instanceof Map<?, ?> map)) throw new ResponseStatusException(HttpStatus.CONFLICT, message);
        Object present = map.get("present");
        boolean ok = present instanceof Boolean ? (Boolean) present : "true".equalsIgnoreCase(String.valueOf(present));
        if (!ok) throw new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    public static class GoodsReceiptRequest {
        @NotBlank
        public String poId;
        public String lineId;
        @Positive
        public double qty;
        public Double unitPrice;
        public Double amount;
        public String currency;
        public String traceToken;
        public String receivedAtIso;
    }

    public static class ApproveRequest {
        @NotBlank
        public String poId;
        @NotBlank
        public String supplierId;
        public Double amount;
        public String currency;
        public String traceToken;
        public String remark;
        public List<ApproveLineItem> items;
    }

    public static class ApproveLineItem {
        public String lineId;
        public String skuId;
        @Positive
        public double orderedQty;
        public Double unitPrice;
        public Double amount;
    }

    public static class InvoiceRequest {
        @NotBlank
        public String poId;
        public String invoiceNo;
        @Positive
        public double amount;
        public Double taxAmount;
        public String vendorId;
        public String currency;
        public String traceToken;
        public String receivedAtIso;
    }

    public static class PaymentRequest {
        @NotBlank
        public String poId;
        @Positive
        public double amount;
        public String method;
        public String note;
        public String currency;
        public String traceToken;
    }

    public static class CloseRequest {
        @NotBlank
        public String poId;
        public String traceToken;
        public String note;
    }

    public static class FreezeRequest {
        @NotBlank
        public String poId;
        public String traceToken;
        public String scope;
        public String actor;
        public String note;
    }

    public static class RollbackRequest {
        @NotBlank
        public String poId;
        @NotBlank
        public String triggerEventId;
        @NotBlank
        public String reason;
        public String actor;
        public Double qty;
        public Double amount;
        public String traceToken;
        public String referenceId;
        public String originalEventType;
    }

    public static class SubmitRequest {
        @NotBlank
        public String poId;
        @NotBlank
        public String supplierId;
        public String supplierName;
        public Double amount;
        public String currency;
        public String traceToken;
        public String note;
        public String etaIso;
        public List<SubmitLineItem> items;
    }

    public static class SubmitLineItem {
        public String lineId;
        public String skuId;
        public String skuName;
        @Positive
        public double orderedQty;
        public Double unitPrice;
        public Double amount;
    }

    public static class RejectRequest {
        @NotBlank
        public String poId;
        public String traceToken;
        @NotBlank
        public String reason;
    }
}
