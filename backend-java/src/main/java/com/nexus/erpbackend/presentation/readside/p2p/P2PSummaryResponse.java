package com.nexus.erpbackend.presentation.readside.p2p;

import java.util.List;
import java.util.Map;

public class P2PSummaryResponse {
    private String poId;
    private String traceToken;
    private String supplierId;
    private String currency;
    private boolean found;
    private int eventCount;
    private Map<String, Object> steps;
    private List<String> issues;
    private Map<String, Double> amounts;
    private Map<String, Double> quantities;
    private List<MismatchDetail> mismatchDetails;

    public String getPoId() {
        return poId;
    }

    public void setPoId(String poId) {
        this.poId = poId;
    }

    public String getTraceToken() {
        return traceToken;
    }

    public void setTraceToken(String traceToken) {
        this.traceToken = traceToken;
    }

    public String getSupplierId() {
        return supplierId;
    }

    public void setSupplierId(String supplierId) {
        this.supplierId = supplierId;
    }

    public String getCurrency() {
        return currency;
    }

    public void setCurrency(String currency) {
        this.currency = currency;
    }

    /**
     * found=false means the backend has zero StateLog rows for this PO trace.
     * This allows the UI to distinguish "missing steps" vs "not found at all".
     */
    public boolean isFound() {
        return found;
    }

    public void setFound(boolean found) {
        this.found = found;
    }

    public int getEventCount() {
        return eventCount;
    }

    public void setEventCount(int eventCount) {
        this.eventCount = eventCount;
    }

    /**
     * A compact, UI-friendly shape:
     * {
     *   "PO_APPROVED": { present, eventId, occurredOn },
     *   "GOODS_RECEIPT": { present, eventId, occurredOn },
     *   "INVOICE": { present, eventId, occurredOn },
     *   "PAYMENT": { present, eventId, occurredOn }
     * }
     */
    public Map<String, Object> getSteps() {
        return steps;
    }

    public void setSteps(Map<String, Object> steps) {
        this.steps = steps;
    }

    public List<String> getIssues() {
        return issues;
    }

    public void setIssues(List<String> issues) {
        this.issues = issues;
    }

    /**
     * amounts: { poAmount, grAmount, invoiceAmount, paymentAmount }
     */
    public Map<String, Double> getAmounts() {
        return amounts;
    }

    public void setAmounts(Map<String, Double> amounts) {
        this.amounts = amounts;
    }

    /**
     * quantities: { orderedQty, receivedQty }
     */
    public Map<String, Double> getQuantities() {
        return quantities;
    }

    public void setQuantities(Map<String, Double> quantities) {
        this.quantities = quantities;
    }

    public List<MismatchDetail> getMismatchDetails() {
        return mismatchDetails;
    }

    public void setMismatchDetails(List<MismatchDetail> mismatchDetails) {
        this.mismatchDetails = mismatchDetails;
    }

    public static class MismatchDetail {
        private String label;
        private double deltaAmount;
        private double deltaQty;

        public MismatchDetail() {}

        public MismatchDetail(String label, double deltaAmount, double deltaQty) {
            this.label = label;
            this.deltaAmount = deltaAmount;
            this.deltaQty = deltaQty;
        }

        public String getLabel() {
            return label;
        }

        public void setLabel(String label) {
            this.label = label;
        }

        public double getDeltaAmount() {
            return deltaAmount;
        }

        public void setDeltaAmount(double deltaAmount) {
            this.deltaAmount = deltaAmount;
        }

        public double getDeltaQty() {
            return deltaQty;
        }

        public void setDeltaQty(double deltaQty) {
            this.deltaQty = deltaQty;
        }
    }
}

