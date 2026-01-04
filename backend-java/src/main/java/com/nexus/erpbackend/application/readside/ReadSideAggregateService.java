package com.nexus.erpbackend.application.readside;

import com.nexus.erpbackend.presentation.readside.aggregate.ReadSideAggregateResponse;
import com.nexus.erpbackend.presentation.readside.inventory.InventoryCogsResponse;
import com.nexus.erpbackend.presentation.readside.ledger.LedgerEntryResponse;
import com.nexus.erpbackend.presentation.readside.p2p.P2PDetailResponse;
import com.nexus.erpbackend.presentation.readside.p2p.P2PSummaryResponse;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

@Service
public class ReadSideAggregateService {
    private final P2PReadSideService p2p;
    private final LedgerReadSideService ledger;
    private final InventoryReadSideService inventory;
    private final ReadSideAsyncExecutor async;
    private static final Duration SECTION_TIMEOUT = Duration.ofMillis(900);
    private static final long DETAIL_TIMEOUT_MS = 1200;

    public ReadSideAggregateService(
            P2PReadSideService p2p,
            LedgerReadSideService ledger,
            InventoryReadSideService inventory,
            ReadSideAsyncExecutor async
    ) {
        this.p2p = p2p;
        this.ledger = ledger;
        this.inventory = inventory;
        this.async = async;
    }

    public ReadSideAggregateResponse aggregate(String poIdRaw, String orderIdRaw, String traceTokenRaw, int ledgerLimitRaw) {
        String poId = ReadSideUtil.normalize(poIdRaw);
        String orderId = ReadSideUtil.normalize(orderIdRaw);
        String traceToken = ReadSideUtil.normalize(traceTokenRaw);
        int ledgerLimit = Math.max(1, Math.min(500, ledgerLimitRaw));

        ReadSideAggregateResponse out = new ReadSideAggregateResponse();
        out.setPoId(poId);
        out.setOrderId(orderId);
        out.setTraceToken(traceToken);

        List<String> missing = new ArrayList<>();
        List<String> degraded = new ArrayList<>();

        CompletableFuture<P2PSummaryResponse> p2pSummaryFuture = poId.isEmpty()
                ? CompletableFuture.completedFuture(null)
                : async.supply(() -> p2p.buildSummary(poId), fallbackP2PSummary(poId), SECTION_TIMEOUT);

        CompletableFuture<P2PDetailResponse> p2pDetailFuture = poId.isEmpty()
                ? CompletableFuture.completedFuture(null)
                : p2pSummaryFuture.thenApplyAsync(
                        summary -> summary == null ? null : p2p.buildDetail(poId, summary),
                        async.executor()
                ).orTimeout(DETAIL_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                .exceptionally(ex -> fallbackP2PDetail(poId, traceToken));

        CompletableFuture<List<LedgerEntryResponse>> ledgerFuture;
        if (!traceToken.isEmpty()) {
            ledgerFuture = async.supply(() -> ledger.listByTraceToken(traceToken, ledgerLimit), List.<LedgerEntryResponse>of(), SECTION_TIMEOUT);
        } else {
            ledgerFuture = p2pSummaryFuture.thenApplyAsync(summary -> {
                if (summary == null) return List.<LedgerEntryResponse>of();
                String resolvedTrace = ReadSideUtil.normalize(summary.getTraceToken());
                if (resolvedTrace.isEmpty()) return List.<LedgerEntryResponse>of();
                return ledger.listByTraceToken(resolvedTrace, ledgerLimit);
            }, async.executor()).orTimeout(SECTION_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS).exceptionally(ex -> List.<LedgerEntryResponse>of());
        }

        CompletableFuture<InventoryCogsResponse> inventoryFuture = orderId.isEmpty()
                ? CompletableFuture.completedFuture(null)
                : async.supply(() -> inventory.getCogsByOrder(orderId), fallbackInventory(orderId), SECTION_TIMEOUT);

        P2PSummaryResponse summary = p2pSummaryFuture.join();
        P2PDetailResponse detail = p2pDetailFuture.join();
        List<LedgerEntryResponse> ledgerEntries = ledgerFuture.join();
        InventoryCogsResponse inventoryCogs = inventoryFuture.join();

        if (summary != null) {
            out.setP2pSummary(summary);
            if (summary.getIssues() != null && summary.getIssues().contains("READSIDE_DEGRADED")) {
                degraded.add("P2P_SUMMARY");
            }
            if (!summary.isFound()) {
                missing.add("P2P_SUMMARY");
            }
            if (out.getTraceToken() == null || out.getTraceToken().isEmpty()) {
                out.setTraceToken(summary.getTraceToken());
            }
        } else if (!poId.isEmpty()) {
            missing.add("P2P_SUMMARY");
        }

        if (detail != null) {
            out.setP2pDetail(detail);
            if ("DEGRADED".equalsIgnoreCase(detail.getStatus())) {
                degraded.add("P2P_DETAIL");
            }
        } else if (!poId.isEmpty()) {
            missing.add("P2P_DETAIL");
        }

        out.setLedgerEntries(ledgerEntries);
        if (!ledgerEntries.isEmpty()) {
            // ok
        } else if (!ReadSideUtil.normalize(out.getTraceToken()).isEmpty()) {
            missing.add("LEDGER");
        }

        out.setInventoryCogs(inventoryCogs);
        if (inventoryCogs == null && !orderId.isEmpty()) {
            missing.add("INVENTORY_COGS");
        } else if (inventoryCogs != null && (inventoryCogs.getLines() == null || inventoryCogs.getLines().isEmpty()) && !orderId.isEmpty()) {
            missing.add("INVENTORY_COGS");
        }

        out.setMissingSections(missing);
        out.setDegradedSections(degraded);
        return out;
    }

    private P2PSummaryResponse fallbackP2PSummary(String poId) {
        P2PSummaryResponse out = new P2PSummaryResponse();
        out.setPoId(poId);
        out.setTraceToken("TRC-PO-" + poId);
        out.setFound(false);
        out.setEventCount(0);
        out.setSteps(new java.util.HashMap<>());
        out.setIssues(List.of("READSIDE_DEGRADED"));
        return out;
    }

    private P2PDetailResponse fallbackP2PDetail(String poId, String traceToken) {
        P2PDetailResponse out = new P2PDetailResponse();
        out.setPoId(poId);
        out.setTraceToken(traceToken == null || traceToken.isEmpty() ? "TRC-PO-" + poId : traceToken);
        out.setStatus("DEGRADED");
        out.setItems(List.of());
        return out;
    }

    private InventoryCogsResponse fallbackInventory(String orderId) {
        InventoryCogsResponse out = new InventoryCogsResponse();
        out.setOrderId(orderId);
        out.setTraceToken("");
        out.setTotalQty(0.0);
        out.setTotalCogs(0.0);
        out.setBySku(java.util.Map.of());
        out.setLines(List.of());
        return out;
    }
}
