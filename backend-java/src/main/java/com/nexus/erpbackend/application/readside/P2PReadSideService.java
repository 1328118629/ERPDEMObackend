package com.nexus.erpbackend.application.readside;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexus.erpbackend.presentation.readside.p2p.P2PGateResponse;
import com.nexus.erpbackend.presentation.readside.p2p.P2PDetailResponse;
import com.nexus.erpbackend.presentation.readside.p2p.P2PSummaryResponse;
import com.nexus.erpbackend.presentation.statelog.StateLogResponse;
import com.nexus.erpbackend.application.statelog.StateLogStore;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static com.nexus.erpbackend.application.readside.ReadSideUtil.contains;
import static com.nexus.erpbackend.application.readside.ReadSideUtil.normalize;
import static com.nexus.erpbackend.application.readside.ReadSideUtil.step;
import static com.nexus.erpbackend.application.readside.ReadSideUtil.text;

@Service
public class P2PReadSideService {
    private final StateLogStore store;
    private final JdbcTemplate jdbc;
    private final ReadSideAsyncExecutor async;
    private static final Duration LOG_TIMEOUT = Duration.ofMillis(650);
    private static final Duration LEDGER_TIMEOUT = Duration.ofMillis(650);
    private static final long SUMMARY_TIMEOUT_MS = 1400;
    private static final ObjectMapper MAPPER = new ObjectMapper();

    public P2PReadSideService(StateLogStore store, JdbcTemplate jdbc, ReadSideAsyncExecutor async) {
        this.store = store;
        this.jdbc = jdbc;
        this.async = async;
    }

    public P2PSummaryResponse buildSummary(String poIdRaw) {
        String poId = normalize(poIdRaw);
        String defaultTraceToken = "TRC-PO-" + poId;

        CompletableFuture<List<StateLogResponse>> byTraceFuture =
                async.supply(() -> store.list(defaultTraceToken, null, 2000), List.<StateLogResponse>of(), LOG_TIMEOUT);
        CompletableFuture<List<StateLogResponse>> bySubjectFuture =
                async.supply(() -> store.list(null, poId, 2000), List.<StateLogResponse>of(), LOG_TIMEOUT);

        List<StateLogResponse> logs = byTraceFuture.join();
        List<StateLogResponse> bySubject = bySubjectFuture.join();
        String resolvedTraceToken = defaultTraceToken;
        if (logs.isEmpty() && !bySubject.isEmpty()) {
            String bestTrace = pickLatestTraceToken(bySubject);
            if (!bestTrace.isEmpty()) {
                List<StateLogResponse> byTrace = async
                        .supply(() -> store.list(bestTrace, null, 2000), List.<StateLogResponse>of(), LOG_TIMEOUT)
                        .join();
                if (!byTrace.isEmpty()) {
                    logs = byTrace;
                    resolvedTraceToken = bestTrace;
                } else {
                    logs = bySubject;
                    resolvedTraceToken = bestTrace;
                }
            } else {
                logs = bySubject;
            }
        }
        boolean found = logs != null && !logs.isEmpty();
        int eventCount = logs == null ? 0 : logs.size();

        StateLogResponse approved = null;
        StateLogResponse invoice = null;
        StateLogResponse payment = null;
        StateLogResponse gr = null;
        String supplierId = "";
        String currency = "";
        double approvedAmount = 0.0;
        double orderedQty = 0.0;
        double orderedAmount = 0.0;
        double receivedAmount = 0.0;
        double receivedQty = 0.0;
        double receivedAmountFromStock = 0.0;
        double receivedQtyFromStock = 0.0;
        double invoiceAmount = 0.0;
        double paymentAmount = 0.0;
        double rollbackAmount = 0.0;
        double rollbackQty = 0.0;
        boolean hasGoodsReceipt = false;

        for (StateLogResponse l : logs) {
            if (l == null) continue;
            String et = normalize(l.getEventType());
            if (et.equals("OrderApproved@v1") && matchesPoId(l, poId)) {
                approved = l;
                approvedAmount = Math.max(approvedAmount, number(l, "amount"));
                String sid = text(l.getDecisionOutput(), "supplierId");
                if (!sid.isEmpty()) supplierId = sid;
                String cur = text(l.getDecisionOutput(), "currency");
                if (!cur.isEmpty()) currency = cur;
                ItemSummary summary = readItemSummary(l.getDecisionOutput());
                if (summary.qty > orderedQty) orderedQty = summary.qty;
                if (summary.amount > orderedAmount) orderedAmount = summary.amount;
            }
            if (et.equals("PurchaseOrderSubmitted@v1") && matchesPoId(l, poId)) {
                if (supplierId.isEmpty()) {
                    String sid = text(l.getDecisionOutput(), "supplierId");
                    if (!sid.isEmpty()) supplierId = sid;
                }
                if (currency.isEmpty()) {
                    String cur = text(l.getDecisionOutput(), "currency");
                    if (!cur.isEmpty()) currency = cur;
                }
                ItemSummary summary = readItemSummary(l.getDecisionOutput());
                if (orderedQty <= 0.0001 && summary.qty > orderedQty) orderedQty = summary.qty;
                if (orderedAmount <= 0.0001 && summary.amount > orderedAmount) orderedAmount = summary.amount;
            }
            if (et.equals("InvoiceReceived@v1") && matchesPoId(l, poId)) {
                invoice = l;
                invoiceAmount += number(l, "amount");
            }
            if (et.equals("ProcurementPaymentReleased@v1") && matchesPoId(l, poId)) {
                payment = l;
                paymentAmount += number(l, "amount");
            }

            if (et.equals("GoodsReceipt@v1") && matchesPoId(l, poId)) {
                gr = l;
                hasGoodsReceipt = true;
                receivedAmount += number(l, "amount");
                receivedQty += number(l, "receivedQty");
            }

            if (et.equals("PhysicalStockAdjusted@v1")) {
                String ref = text(l.getDecisionOutput(), "referenceId");
                if (!ref.isEmpty() && !ref.equals(poId)) continue;
                if (contains(l.getDecisionOutput(), "reason", "Inbound")) {
                    gr = l;
                    receivedAmountFromStock += number(l, "currentValue");
                    receivedQtyFromStock += number(l, "qtyChange");
                }
            }

            if (et.equals("RollbackApplied@v1")) {
                String originalEventType = text(l.getDecisionOutput(), "originalEventType");
                if (!originalEventType.equals("PhysicalStockAdjusted@v1") && !originalEventType.equals("GoodsReceipt@v1")) continue;
                String ref = text(l.getDecisionOutput(), "referenceId");
                if (!ref.isEmpty() && !ref.equals(poId)) continue;
                rollbackAmount += number(l, "rollbackAmount");
                rollbackQty += number(l, "rollbackQty");
            }
        }

        if (!hasGoodsReceipt) {
            if (receivedAmount <= 0.0001) receivedAmount = receivedAmountFromStock;
            if (receivedQty <= 0.0001) receivedQty = receivedQtyFromStock;
        }
        if (rollbackAmount > 0.0001) receivedAmount = Math.max(0.0, receivedAmount - rollbackAmount);
        if (rollbackQty > 0.0001) receivedQty = Math.max(0.0, receivedQty - rollbackQty);

        String ledgerTraceToken = resolvedTraceToken;
        CompletableFuture<List<LedgerEntryRow>> ledgerFuture =
                async.supply(() -> loadLedgerEntries(ledgerTraceToken), List.<LedgerEntryRow>of(), LEDGER_TIMEOUT);
        List<LedgerEntryRow> ledgerEntries = ledgerFuture.join();
        double postedAccrual = sumLedger(ledgerEntries, "P2P-PO-APPROVAL@v1", "PO_ACCRUAL_PENDING", "DEBIT");
        double postedGr = sumLedger(ledgerEntries, "P2P-GR@v1", "INVENTORY_RAW", "DEBIT");
        double postedMatch = sumLedger(ledgerEntries, "P2P-INVOICE@v1", "ACCOUNTS_PAYABLE_GRNI", "DEBIT");
        double postedPayment = sumLedger(ledgerEntries, "P2P-PAYMENT@v1", "ACCOUNTS_PAYABLE_TRADE", "DEBIT");

        if (ledgerEntries.isEmpty()) {
            postedAccrual = approvedAmount;
            postedGr = receivedAmount;
            postedMatch = invoiceAmount;
            postedPayment = paymentAmount;
        }

        double poAmount = orderedAmount > 0.0001 ? orderedAmount : approvedAmount;
        double balPoAccrualPending = netBalance(ledgerEntries, "PO_ACCRUAL_PENDING");
        double balApGrni = netBalance(ledgerEntries, "ACCOUNTS_PAYABLE_GRNI");
        double balApTrade = netBalance(ledgerEntries, "ACCOUNTS_PAYABLE_TRADE");

        double diffAmount = invoiceAmount - poAmount;
        int matchStatusCode =
                receivedAmount <= 0.0001
                        ? 0
                        : invoiceAmount <= 0.0001
                        ? 1
                        : Math.abs(receivedAmount - invoiceAmount) > 1.0
                        ? 2
                        : 3;

        List<String> issues = new ArrayList<>();
        if (approved == null && postedAccrual <= 0.0001) issues.add("MISSING_PO_APPROVAL_OR_ACCRUAL");
        if (receivedAmount <= 0.0001 && gr == null) issues.add("MISSING_GR");
        if (receivedAmount > 0.0001 && postedGr <= 0.0001) issues.add("MISSING_GR_POSTING");
        if (invoiceAmount <= 0.0001 && invoice == null) issues.add("MISSING_INVOICE");
        if (invoiceAmount > 0.0001 && matchStatusCode != 3) issues.add("NOT_MATCHED:" + matchStatusCode);
        if (matchStatusCode == 3 && postedMatch <= 0.0001) issues.add("MISSING_MATCH_POSTING");
        if (paymentAmount > 0.0001 && postedPayment <= 0.0001) issues.add("MISSING_PAYMENT_POSTING");
        if (Math.abs(diffAmount) > 0.01) issues.add("INVOICE_VS_PO_DIFF");
        if (orderedQty > 0.0001 && receivedQty - orderedQty > 0.0001) issues.add("OVER_RECEIPT_QTY");
        if (poAmount > 0.0001 && receivedAmount - poAmount > 0.01) issues.add("OVER_RECEIPT_AMOUNT");
        if (Math.abs(balPoAccrualPending) > 0.01) issues.add("BAL_PO_ACCRUAL_PENDING_NOT_ZERO");
        if (Math.abs(balApGrni) > 0.01) issues.add("BAL_AP_GRNI_NOT_ZERO");
        if (Math.abs(balApTrade) > 0.01) issues.add("BAL_AP_TRADE_NOT_ZERO");

        boolean hasOverReceipt = issues.stream().anyMatch(i -> i.equals("OVER_RECEIPT_QTY") || i.equals("OVER_RECEIPT_AMOUNT"));
        if (hasOverReceipt) {
            issues.removeIf(i -> i.equals("MISSING_GR"));
        }

        Map<String, Object> steps = new HashMap<>();
        steps.put("PO_APPROVED", step(approved != null, approved));
        steps.put("GOODS_RECEIPT", step(gr != null, gr));
        steps.put("INVOICE", step(invoice != null, invoice));
        steps.put("PAYMENT", step(payment != null, payment));

        P2PSummaryResponse out = new P2PSummaryResponse();
        out.setPoId(poId);
        out.setTraceToken(resolvedTraceToken);
        if (!supplierId.isEmpty()) out.setSupplierId(supplierId);
        if (!currency.isEmpty()) out.setCurrency(currency);
        out.setFound(found);
        out.setEventCount(eventCount);
        out.setSteps(steps);
        out.setIssues(issues);
        Map<String, Double> amounts = new HashMap<>();
        amounts.put("poAmount", poAmount);
        amounts.put("grAmount", receivedAmount);
        amounts.put("invoiceAmount", invoiceAmount);
        amounts.put("paymentAmount", paymentAmount);
        out.setAmounts(amounts);
        Map<String, Double> quantities = new HashMap<>();
        quantities.put("orderedQty", orderedQty);
        quantities.put("receivedQty", receivedQty);
        out.setQuantities(quantities);
        out.setMismatchDetails(buildMismatchDetails(poAmount, receivedAmount, invoiceAmount, paymentAmount, orderedQty, receivedQty));
        upsertSnapshot(out, receivedAmount, invoiceAmount, paymentAmount);
        return out;
    }

    public P2PDetailResponse buildDetail(String poIdRaw) {
        String poId = normalize(poIdRaw);
        P2PSummaryResponse summary = buildSummary(poId);
        return buildDetail(poIdRaw, summary);
    }

    public P2PDetailResponse buildDetail(String poIdRaw, P2PSummaryResponse summary) {
        String poId = normalize(poIdRaw);
        String traceToken = summary == null ? "" : normalize(summary.getTraceToken());

        List<StateLogResponse> logs = traceToken.isEmpty() ? List.of() : store.list(traceToken, null, 2000);
        if (logs == null || logs.isEmpty()) {
            logs = store.list(null, poId, 2000);
        }
        if (logs == null) logs = List.of();

        StateLogResponse approved = null;
        StateLogResponse submitted = null;

        for (StateLogResponse l : logs) {
            if (l == null) continue;
            String et = normalize(l.getEventType());
            if (et.equals("OrderApproved@v1") && matchesPoId(l, poId)) approved = l;
            if (et.equals("PurchaseOrderSubmitted@v1") && matchesPoId(l, poId)) submitted = l;
        }

        StateLogResponse header = approved != null ? approved : submitted;
        String supplierId = header == null ? "" : text(header.getDecisionOutput(), "supplierId");
        String supplierName = header == null ? "" : text(header.getDecisionOutput(), "supplierName");
        String currency = header == null ? "" : text(header.getDecisionOutput(), "currency");
        String etaIso = header == null ? "" : text(header.getDecisionOutput(), "eta");
        if (etaIso.isEmpty()) etaIso = header == null ? "" : text(header.getDecisionOutput(), "etaIso");
        if (etaIso.isEmpty()) etaIso = header == null ? "" : text(header.getDecisionOutput(), "expectedDeliveryDateIso");

        List<P2PDetailResponse.LineItem> items = header == null ? List.of() : readDetailItems(header.getDecisionOutput());
        double itemsQty = items.stream().mapToDouble(i -> i.getOrderedQty() == null ? 0.0 : i.getOrderedQty()).sum();
        double itemsAmount = items.stream().mapToDouble(i -> i.getAmount() == null ? 0.0 : i.getAmount()).sum();

        double totalAmount = itemsAmount > 0.0001
                ? itemsAmount
                : (summary.getAmounts() == null ? 0.0 : summary.getAmounts().getOrDefault("poAmount", 0.0));
        double orderedQty = itemsQty > 0.0001
                ? itemsQty
                : (summary.getQuantities() == null ? 0.0 : summary.getQuantities().getOrDefault("orderedQty", 0.0));

        String status = "DRAFT";
        if (stepPresent(summary.getSteps(), "PO_APPROVED")) status = "APPROVED";
        else if (submitted != null) status = "SUBMITTED";

        P2PDetailResponse out = new P2PDetailResponse();
        out.setPoId(summary == null ? poId : summary.getPoId());
        out.setTraceToken(summary == null ? traceToken : summary.getTraceToken());
        if (!supplierId.isEmpty()) out.setSupplierId(supplierId);
        if (!supplierName.isEmpty()) out.setSupplierName(supplierName);
        if (!currency.isEmpty()) out.setCurrency(currency);
        out.setStatus(status);
        out.setTotalAmount(totalAmount);
        out.setOrderedQty(orderedQty);
        if (!etaIso.isEmpty()) out.setExpectedDeliveryDateIso(etaIso);
        out.setItems(items);
        return out;
    }

    public P2PGateResponse buildGate(String poIdRaw) {
        P2PSummaryResponse summary = buildSummary(poIdRaw);
        List<String> reasons = new ArrayList<>();
        List<String> missingSteps = new ArrayList<>();
        Map<String, Object> steps = summary.getSteps();

        if (!summary.isFound()) {
            reasons.add("NOT_FOUND");
        }

        if (!stepPresent(steps, "PO_APPROVED")) missingSteps.add("PO_APPROVED");
        if (!stepPresent(steps, "GOODS_RECEIPT")) missingSteps.add("GOODS_RECEIPT");
        if (!stepPresent(steps, "INVOICE")) missingSteps.add("INVOICE");

        if (!missingSteps.isEmpty()) {
            reasons.add("MISSING_STEPS:" + String.join(",", missingSteps));
        }

        List<String> issues = summary.getIssues() == null ? List.of() : summary.getIssues();
        for (String issue : issues) {
            if (issue == null || issue.trim().isEmpty()) continue;
            reasons.add("ISSUE:" + issue.trim());
        }

        P2PGateResponse out = new P2PGateResponse();
        out.setPoId(summary.getPoId());
        out.setTraceToken(summary.getTraceToken());
        out.setOk(reasons.isEmpty());
        out.setReasons(reasons);
        out.setIssues(issues);
        out.setMissingSteps(missingSteps);
        out.setSteps(summary.getSteps());
        return out;
    }

    public List<P2PSummaryResponse> listRecent(int limitRaw) {
        int limit = Math.max(1, Math.min(30, limitRaw));
        String sql = """
            select
              coalesce(
                nullif(decision_output->>'orderId', ''),
                nullif(decision_output->>'poId', ''),
                nullif(decision_output->>'referenceId', ''),
                subject_id
              ) as po_id,
              max(occurred_on) as last_occurred_on
            from state_logs
            where trace_token like 'TRC-PO-%'
              and event_type in (
                'OrderApproved@v1',
                'PurchaseOrderSubmitted@v1',
                'GoodsReceipt@v1',
                'PhysicalStockAdjusted@v1',
                'InvoiceReceived@v1',
                'ProcurementPaymentReleased@v1'
              )
            group by po_id
            order by last_occurred_on desc
            limit ?
            """;

        LinkedHashSet<String> ids = new LinkedHashSet<>();
        jdbc.query(
                sql,
                ps -> ps.setInt(1, limit),
                rs -> {
                    String poId = normalize(rs.getString("po_id"));
                    if (!poId.isEmpty()) ids.add(poId);
                }
        );

        List<CompletableFuture<P2PSummaryResponse>> tasks = new ArrayList<>();
        for (String poId : ids) {
            tasks.add(CompletableFuture
                    .supplyAsync(() -> buildSummary(poId), async.executor())
                    .orTimeout(SUMMARY_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                    .exceptionally(ex -> fallbackSummary(poId)));
        }
        List<P2PSummaryResponse> out = new ArrayList<>();
        for (CompletableFuture<P2PSummaryResponse> task : tasks) {
            out.add(task.join());
        }
        return out;
    }

    private P2PSummaryResponse fallbackSummary(String poId) {
        P2PSummaryResponse out = new P2PSummaryResponse();
        out.setPoId(poId);
        out.setTraceToken("TRC-PO-" + poId);
        out.setFound(false);
        out.setEventCount(0);
        out.setSteps(new HashMap<>());
        out.setIssues(List.of("READSIDE_DEGRADED"));
        return out;
    }

    private void upsertSnapshot(P2PSummaryResponse summary, double grAmount, double invoiceAmount, double paymentAmount) {
        if (summary == null) return;
        String poId = normalize(summary.getPoId());
        if (poId.isEmpty()) return;

        String traceToken = normalize(summary.getTraceToken());
        String supplierId = normalize(summary.getSupplierId());
        String currency = normalize(summary.getCurrency());
        Map<String, Double> amounts = summary.getAmounts() == null ? Map.of() : summary.getAmounts();
        Map<String, Double> quantities = summary.getQuantities() == null ? Map.of() : summary.getQuantities();
        double totalAmount = amounts.getOrDefault("poAmount", 0.0);
        double orderedQty = quantities.getOrDefault("orderedQty", 0.0);
        double receivedQty = quantities.getOrDefault("receivedQty", 0.0);
        List<String> issues = summary.getIssues() == null ? List.of() : summary.getIssues();

        String status = "OPEN";
        if (!summary.isFound()) status = "NOT_FOUND";
        else if (issues.isEmpty()) status = "CLOSED";

        String issuesJson = "[]";
        String mismatchJson = "[]";
        try {
            issuesJson = MAPPER.writeValueAsString(issues);
            mismatchJson = MAPPER.writeValueAsString(summary.getMismatchDetails() == null ? List.of() : summary.getMismatchDetails());
        } catch (Exception ignored) {
            // Keep defaults.
        }

        String sql = """
            insert into p2p_snapshot (
              po_id, trace_token, supplier_id, currency, status,
              total_amount, ordered_qty, received_qty, received_amount,
              invoice_amount, payment_amount, issues, mismatch_details, last_event_count, updated_at
            ) values (
              ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?, now()
            )
            on conflict (po_id) do update set
              trace_token = excluded.trace_token,
              supplier_id = excluded.supplier_id,
              currency = excluded.currency,
              status = excluded.status,
              total_amount = excluded.total_amount,
              ordered_qty = excluded.ordered_qty,
              received_qty = excluded.received_qty,
              received_amount = excluded.received_amount,
              invoice_amount = excluded.invoice_amount,
              payment_amount = excluded.payment_amount,
              issues = excluded.issues,
              mismatch_details = excluded.mismatch_details,
              last_event_count = excluded.last_event_count,
              updated_at = now()
            """;
        try {
            jdbc.update(
                    sql,
                    poId,
                    traceToken,
                    supplierId.isEmpty() ? null : supplierId,
                    currency.isEmpty() ? null : currency,
                    status,
                    totalAmount,
                    orderedQty,
                    receivedQty,
                    grAmount,
                    invoiceAmount,
                    paymentAmount,
                    issuesJson,
                    mismatchJson,
                    summary.getEventCount()
            );
        } catch (Exception ignored) {
            // Snapshot is best-effort; do not fail read-side responses.
        }
    }

    private boolean matchesPoId(StateLogResponse log, String poId) {
        if (log == null || poId == null || poId.isEmpty()) return false;
        String subjectId = normalize(log.getSubjectId());
        if (!subjectId.isEmpty() && subjectId.equals(poId)) return true;
        String oid = text(log.getDecisionOutput(), "orderId");
        if (!oid.isEmpty() && oid.equals(poId)) return true;
        String po = text(log.getDecisionOutput(), "poId");
        if (!po.isEmpty() && po.equals(poId)) return true;
        String ref = text(log.getDecisionOutput(), "referenceId");
        return !ref.isEmpty() && ref.equals(poId);
    }

    private double number(StateLogResponse log, String field) {
        String raw = text(log == null ? null : log.getDecisionOutput(), field);
        if (raw == null || raw.trim().isEmpty()) return 0.0;
        try {
            return Double.parseDouble(raw.trim());
        } catch (NumberFormatException e) {
            return 0.0;
        }
    }

    private ItemSummary readItemSummary(JsonNode node) {
        ItemSummary summary = new ItemSummary();
        if (node == null) return summary;
        JsonNode items = node.get("items");
        if (items == null || !items.isArray()) return summary;
        for (JsonNode item : items) {
            if (item == null || item.isNull()) continue;
            double qty = item.path("qty").asDouble(0.0);
            if (qty <= 0.0) qty = item.path("orderedQty").asDouble(0.0);
            double unitPrice = item.path("unitPrice").asDouble(0.0);
            double amount = item.has("amount") ? item.path("amount").asDouble(qty * unitPrice) : qty * unitPrice;
            summary.qty += qty;
            summary.amount += amount;
        }
        return summary;
    }

    private double number(JsonNode node, String field) {
        if (node == null || field == null) return 0.0;
        return node.path(field).asDouble(0.0);
    }

    private List<P2PDetailResponse.LineItem> readDetailItems(JsonNode node) {
        List<P2PDetailResponse.LineItem> items = new ArrayList<>();
        if (node == null) return items;
        JsonNode arr = node.get("items");
        if (arr == null || !arr.isArray()) return items;
        int idx = 0;
        for (JsonNode item : arr) {
            if (item == null || item.isNull()) continue;
            double qty = item.path("orderedQty").asDouble(0.0);
            if (qty <= 0.0) qty = item.path("qty").asDouble(0.0);
            double unitPrice = item.path("unitPrice").asDouble(0.0);
            double amount = item.has("amount") ? item.path("amount").asDouble(qty * unitPrice) : qty * unitPrice;
            String lineId = text(item, "lineId");
            if (lineId.isEmpty()) lineId = "L-" + (idx + 1);
            String skuId = text(item, "skuId");
            String skuName = text(item, "skuName");
            if (skuName.isEmpty()) skuName = text(item, "productName");
            P2PDetailResponse.LineItem out = new P2PDetailResponse.LineItem();
            out.setLineId(lineId);
            out.setSkuId(skuId);
            if (!skuName.isEmpty()) out.setSkuName(skuName);
            out.setOrderedQty(qty > 0 ? qty : null);
            out.setUnitPrice(unitPrice > 0 ? unitPrice : null);
            out.setAmount(amount > 0 ? amount : null);
            items.add(out);
            idx += 1;
        }
        return items;
    }

    private List<P2PSummaryResponse.MismatchDetail> buildMismatchDetails(
            double poAmount,
            double grAmount,
            double invoiceAmount,
            double paymentAmount,
            double orderedQty,
            double receivedQty
    ) {
        List<P2PSummaryResponse.MismatchDetail> out = new ArrayList<>();
        double deltaPoGr = poAmount - grAmount;
        double deltaPoIv = poAmount - invoiceAmount;
        double deltaGrIv = grAmount - invoiceAmount;
        double deltaIvPay = invoiceAmount - paymentAmount;
        if (Math.abs(deltaPoGr) > 0.01) out.add(new P2PSummaryResponse.MismatchDetail("PO - GR", deltaPoGr, 0.0));
        if (Math.abs(deltaPoIv) > 0.01) out.add(new P2PSummaryResponse.MismatchDetail("PO - IV", deltaPoIv, 0.0));
        if (Math.abs(deltaGrIv) > 0.01) out.add(new P2PSummaryResponse.MismatchDetail("GR - IV", deltaGrIv, 0.0));
        if (Math.abs(deltaIvPay) > 0.01) out.add(new P2PSummaryResponse.MismatchDetail("IV - PAY", deltaIvPay, 0.0));
        double deltaQty = orderedQty - receivedQty;
        if (Math.abs(deltaQty) > 0.0001) out.add(new P2PSummaryResponse.MismatchDetail("PO_QTY - GR_QTY", 0.0, deltaQty));
        return out;
    }

    private List<LedgerEntryRow> loadLedgerEntries(String traceToken) {
        List<LedgerEntryRow> rows = new ArrayList<>();
        if (traceToken == null || traceToken.trim().isEmpty()) return rows;
        String sql = """
            select rule_version_id, account, direction, amount
            from ledger_entries
            where trace_token = ?
            """;
        try {
            rows.addAll(jdbc.query(sql, (rs, rowNum) -> new LedgerEntryRow(
                    rs.getString("rule_version_id"),
                    rs.getString("account"),
                    rs.getString("direction"),
                    rs.getDouble("amount")
            ), traceToken));
        } catch (Exception ignored) {
            return rows;
        }
        return rows;
    }

    private String pickLatestTraceToken(List<StateLogResponse> logs) {
        if (logs == null || logs.isEmpty()) return "";
        for (int i = logs.size() - 1; i >= 0; i--) {
            StateLogResponse log = logs.get(i);
            if (log == null) continue;
            String trace = normalize(log.getTraceToken());
            if (!trace.isEmpty()) return trace;
        }
        return "";
    }

    private double sumLedger(List<LedgerEntryRow> rows, String ruleVersionId, String account, String direction) {
        double sum = 0.0;
        if (rows == null) return 0.0;
        for (LedgerEntryRow row : rows) {
            if (!equalsIgnoreCase(ruleVersionId, row.ruleVersionId)) continue;
            if (!equalsIgnoreCase(account, row.account)) continue;
            if (!equalsIgnoreCase(direction, row.direction)) continue;
            sum += row.amount;
        }
        return sum;
    }

    private double netBalance(List<LedgerEntryRow> rows, String account) {
        double dr = 0.0;
        double cr = 0.0;
        if (rows == null) return 0.0;
        for (LedgerEntryRow row : rows) {
            if (!equalsIgnoreCase(account, row.account)) continue;
            if (equalsIgnoreCase("DEBIT", row.direction)) dr += row.amount;
            if (equalsIgnoreCase("CREDIT", row.direction)) cr += row.amount;
        }
        return dr - cr;
    }

    private boolean equalsIgnoreCase(String a, String b) {
        if (a == null || b == null) return false;
        return a.equalsIgnoreCase(b);
    }

    private boolean stepPresent(Map<String, Object> steps, String key) {
        if (steps == null || key == null) return false;
        Object raw = steps.get(key);
        if (raw instanceof Map<?, ?> map) {
            Object present = map.get("present");
            if (present instanceof Boolean) return (Boolean) present;
            return "true".equalsIgnoreCase(String.valueOf(present));
        }
        return false;
    }

    private static class ItemSummary {
        private double qty;
        private double amount;
    }

    private static class LedgerEntryRow {
        private final String ruleVersionId;
        private final String account;
        private final String direction;
        private final double amount;

        private LedgerEntryRow(String ruleVersionId, String account, String direction, double amount) {
            this.ruleVersionId = ruleVersionId;
            this.account = account;
            this.direction = direction;
            this.amount = amount;
        }
    }
}



