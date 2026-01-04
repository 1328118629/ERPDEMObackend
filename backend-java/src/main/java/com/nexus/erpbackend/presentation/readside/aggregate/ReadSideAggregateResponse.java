package com.nexus.erpbackend.presentation.readside.aggregate;

import com.nexus.erpbackend.presentation.readside.inventory.InventoryCogsResponse;
import com.nexus.erpbackend.presentation.readside.ledger.LedgerEntryResponse;
import com.nexus.erpbackend.presentation.readside.p2p.P2PDetailResponse;
import com.nexus.erpbackend.presentation.readside.p2p.P2PSummaryResponse;

import java.util.List;

public class ReadSideAggregateResponse {
    private String poId;
    private String orderId;
    private String traceToken;
    private P2PSummaryResponse p2pSummary;
    private P2PDetailResponse p2pDetail;
    private List<LedgerEntryResponse> ledgerEntries;
    private InventoryCogsResponse inventoryCogs;
    private List<String> missingSections;
    private List<String> degradedSections;

    public String getPoId() {
        return poId;
    }

    public void setPoId(String poId) {
        this.poId = poId;
    }

    public String getOrderId() {
        return orderId;
    }

    public void setOrderId(String orderId) {
        this.orderId = orderId;
    }

    public String getTraceToken() {
        return traceToken;
    }

    public void setTraceToken(String traceToken) {
        this.traceToken = traceToken;
    }

    public P2PSummaryResponse getP2pSummary() {
        return p2pSummary;
    }

    public void setP2pSummary(P2PSummaryResponse p2pSummary) {
        this.p2pSummary = p2pSummary;
    }

    public P2PDetailResponse getP2pDetail() {
        return p2pDetail;
    }

    public void setP2pDetail(P2PDetailResponse p2pDetail) {
        this.p2pDetail = p2pDetail;
    }

    public List<LedgerEntryResponse> getLedgerEntries() {
        return ledgerEntries;
    }

    public void setLedgerEntries(List<LedgerEntryResponse> ledgerEntries) {
        this.ledgerEntries = ledgerEntries;
    }

    public InventoryCogsResponse getInventoryCogs() {
        return inventoryCogs;
    }

    public void setInventoryCogs(InventoryCogsResponse inventoryCogs) {
        this.inventoryCogs = inventoryCogs;
    }

    public List<String> getMissingSections() {
        return missingSections;
    }

    public void setMissingSections(List<String> missingSections) {
        this.missingSections = missingSections;
    }

    public List<String> getDegradedSections() {
        return degradedSections;
    }

    public void setDegradedSections(List<String> degradedSections) {
        this.degradedSections = degradedSections;
    }
}
