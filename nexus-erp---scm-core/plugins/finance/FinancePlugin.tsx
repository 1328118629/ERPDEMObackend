
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PluginDefinition, ViewSchema, StateLog } from '../../types';
import { Card, Badge, Button, AIInsightBadge, SearchInput } from '../../ui/components/SharedUI';
import { financeCausalService, P2PReconRow, O2CReconRow, O2CDocumentNode, O2CAuditAnchor } from '../../application/FinanceCausalService';
import { financeRepo } from '../../infrastructure/FinanceRepo';
import { financeService, CCCMetrics, InventoryAssetSummary } from '../../application/FinanceService';
import { financeGovernanceService } from '../../application/FinanceGovernanceService';
import { procurementRepo } from '../../infrastructure/ProcurementRepo';
import { procurementService } from '../../application/ProcurementService';
import { inventoryService } from '../../application/InventoryService';
import { viewSchemaAssembler } from '../../application/ViewSchemaAssembler';
import { GenericFormEngine } from '../../ui/components/GenericFormEngine';
import { causalEngine } from '../../core/CausalEngine';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';
import { productionRepo } from '../../infrastructure/ProductionRepo';
import { productionService } from '../../application/ProductionService';
import { wipAllocationPolicyService, WipAllocationPolicy } from '../../application/WipAllocationPolicyService';
import { costingService } from '../../application/CostingService';
import { budgetService, BudgetEvaluation } from '../../application/BudgetService';
import { CostCenterAggregate, StandardCostAggregate, BudgetLine, P2PMatchStatus } from '../../domains/finance/domain';
import { getFocusContext, setFocusContext } from '../../ui/interaction/FocusContext';
import { useUiActionRunner } from '../../ui/interaction/useUiActionRunner';
import { UiActionBanner } from '../../ui/interaction/UiActionBanner';
import { salesService } from '../../application/SalesService';
import { buildWipProjection, WipProjection } from '../../application/projections/wipProjection';
import { buildP2PProjection } from '../../application/projections/p2pProjection';
import { getP2PReadSideSummary, listLedgerEntriesByTrace, listP2PReadSideRecent, searchP2PReadSide, type LedgerReadSideEntry, type P2PReadSideSearchItem, type P2PReadSideSummary } from '../../application/services/ReadSideApi';
import { postP2PClose, postP2PFreeze, postP2PInvoice, postP2PPayment, postP2PRollback } from '../../application/services/P2PCommandApi';
import { getProcurementOrder, isProcurementBackendEnabled } from '../../application/services/ProcurementApi';
import { listStateLogs } from '../../application/services/StateLogApi';
import { rankQuickSearch } from '../../ui/search/quickSearch';
import { ReadSideInspector } from '../../ui/components/ReadSideInspector';
import { ReadSideSearchBar } from '../../ui/components/ReadSideSearchBar';
import { useModal } from '../../ui/modal/ModalContext';
import { flowRunnerService, type FlowRunResult, type FullFlowParams } from '../../application/FlowRunnerService';
import { supplierRepo } from '../../infrastructure/SupplierRepo';
import { customerRepo } from '../../infrastructure/CustomerRepo';
import { financeCloseService } from '../../application/FinanceCloseService';
import { businessFinanceService, type BizFinanceOrderResult } from '../../application/BusinessFinanceService';
import { financeComplianceService, type VatDraft, type FinanceApproval } from '../../application/FinanceComplianceService';
import { mdmService } from '../../application/MdmService';

function toIso(d: any): string {
    try {
        return new Date(d).toISOString();
    } catch {
        return new Date().toISOString();
    }
}

function normalizePoFromQuery(q: string): string | null {
    const raw = String(q || '').trim();
    if (!raw) return null;
    // Use the first token only (users may type "poId=PO-xxx" etc).
    const token = raw.split(/\s+/)[0] || '';
    const t = token.trim();
    if (!t) return null;
    // Accept demo ids like PO_DEMO_001 and common ids like PO-2024-055.
    const upper = t.toUpperCase();
    if (!upper.startsWith('PO')) return null;
    if (!/^[A-Z0-9_-]+$/.test(upper)) return null;
    return t;
}

type O2CAlignmentCheck = {
    orderId: string;
    traceToken: string;
    totalAmount: number;
    wmsOutboundCost: number;
    postedCogs: number;
    delta: number;
    passed: boolean;
    shipLogId: string;
    shippedAt: Date;
};

type WipAlignmentCheck = {
    moId: string;
    traceToken: string;
    materialIssued: number;
    laborApplied: number;
    overheadApplied: number;
    fgPutawayValue: number;
    wipDebits: number;
    wipCredits: number;
    delta: number;
    passed: boolean;
};

const LANG = 'zh-CN' as const;

const I18N = {
    en: {
        WIP_POLICY_TITLE: 'WIP ALLOCATION POLICY',
        WIP_POLICY_SUBTITLE: 'Versioned policy for piece-rate and overhead absorption',
        SAVE: 'Save Policy',
        REFRESH: 'Refresh',
        P2P_READSIDE_TITLE: 'Read-side (backend) - P2P status',
        P2P_READSIDE_SUBTITLE: 'Java backend read-side projection derived from StateLog.',
        P2P_READSIDE_LONG_SUBTITLE: 'Backend projection from StateLog. Uses the single P2P search box above; click Search to load.',
        SEARCH_O2C: 'Search (O2C)',
        SEARCH_LEDGER: 'Search (Ledger)',
        SEARCH_GOV: 'Search (Governance)',
        GATE_MISSING_SHIPMENT: 'Missing shipment',
        GATE_MISSING_REVENUE: 'Missing revenue posting',
        GATE_MISSING_COGS: 'Missing COGS posting',
        GATE_MISSING_PAYMENT: 'Missing payment',
        GATE_ISSUES_PRESENT: 'Issues present',
        GATE_NOT_MATCHED: 'Not fully matched',
        P2P_READSIDE_CONFIRM: 'Search',
        P2P_READSIDE_LOCAL_TITLE: 'Search (P2P)',
        P2P_READSIDE_LOCAL_PLACEHOLDER: 'Type a PO id / trace / supplier...',
        RUN_TITLE: 'Finance close runner',
        RUN_SUBTITLE: 'Run P2P + O2C and validate closure via ledger reconciliation.',
        RUN_BUTTON: 'Run full flow',
        RUN_RUNNING: 'Running...',
        RUN_LAST: 'Last run',
        RUN_CONFIG: 'Run config',
        RUN_CLOSE_TITLE: 'Financial close (B)',
        RUN_CLOSE_SUBTITLE: 'Attempt close for P2P + O2C. If not closable, create governance tickets and show document chains.',
        RUN_CLOSE_OK: 'CLOSED',
        RUN_CLOSE_FAIL: 'NOT CLOSED',
        RUN_DOC_CHAIN: 'Document chain',
        RUN_OPEN_TICKETS: 'Open tickets',
        COPY_OK: 'Copied.',
        ISSUES: 'Issues',
        BLOCKED: 'Blocked',
        P2P_TITLE: 'P2P (Three-Way Match)',
        O2C_TITLE: 'O2C COST ALIGNMENT',
        O2C_AUDIT: 'O2C Audit',
        P2P_AUDIT: 'P2P Audit',
        AUDIT_ANCHOR: 'Audit anchor',
        CLOSE_P2P_FINANCIAL: 'Close P2P (Financial)',
        FREEZE_P2P_VOUCHERS: 'Freeze vouchers (P2P)',
        CLOSE_O2C_FINANCIAL: 'Close O2C (Financial)',
        FREEZE_O2C_VOUCHERS: 'Freeze vouchers (O2C)',
        GO_GR: 'Go GR',
        GO_SALES_SHIP: 'Go to Sales (Ship by lot)',
        PAY: 'Pay',
        RECEIVE_INVOICE: 'Receive invoice',
        AUDIT: 'Audit',
        PO_SUPPLIER: 'PO / Supplier',
        PO_AMOUNT: 'PO Amount',
        GR_RECEIVED: 'GR (Received)',
        IV_INVOICE: 'IV (Invoice)',
        MATCH: 'Match',
        ACTION: 'Action',
        ORDER: 'Order',
        ORDERS: 'Orders',
        NO_ORDER_SELECTED: 'No order selected.',
        COPY: 'Copy',
        TRACE: 'TRACE',
        CLOSE: 'Close',
        SHOW: 'Show',
        HIDE: 'Hide',
        DOC: 'Doc',
        ID: 'Id',
        AMOUNT: 'Amount',
        STATUS: 'Status',
        LOCKED: 'Locked',
        O2C_CARD_ORDER: 'Order',
        O2C_WMS_OUTBOUND_COST: 'WMS OUTBOUND COST',
        O2C_POSTED_COGS: 'POSTED COGS',
        O2C_DELTA: 'DELTA',
        O2C_PASS: 'PASS: GL == WMS',
        O2C_FAIL: 'FAIL: mismatch',
        O2C_DOC_VIEW: 'Document view',
        O2C_REVENUE_POSTED: 'Revenue posted',
        O2C_PAYMENT_POSTED: 'Payment posted',
        O2C_AR_BALANCE: 'AR balance',
        O2C_LOT_EVIDENCE: 'Lot evidence',
        P2P_DOC_VIEW_COMPRESSED: 'Document view (compressed)',
        PAY_AMOUNT: 'Pay amount (CNY)',
        METHOD: 'Method',
        NOTE: 'Note',
        APPROVE_PAY_TITLE: 'Approve & execute AP payment',
        RECEIVE_INVOICE_TITLE: 'Receive supplier invoice (IV)',
        INVOICE_NO: 'Invoice no',
        INVOICE_AMOUNT: 'Invoice amount (CNY)',
        TAX_AMOUNT: 'Tax amount (CNY)',
        RECEIVED_AT: 'Received at',
        POST_REVENUE: 'Post Revenue',
        POST_COGS: 'Post COGS (from WMS)',
        RECEIVE_PAYMENT: 'Receive Payment',
        P2P_ACCOUNT_AUDIT: 'P2P Account Audit',
        P2P_LEDGER_SUMMARY: 'Posted ledger totals for this PO (by rule/account). Flags highlight non-zero balances.',
        READSIDE_REFRESH: 'Refresh',
        BLOCKED_ALREADY_CLOSED: 'Already closed',
        REVERSE_GR: 'Reverse GR',
        REVERSE_GR_TITLE: 'Reverse goods receipt',
        REVERSE_GR_SUBTITLE: 'Structured reversal form (GR)',
        REVERSE_GR_TYPE: 'Reversal type',
        REVERSE_GR_REASON: 'Reason code',
        REVERSE_GR_QTY: 'Reverse qty',
        REVERSE_GR_AMOUNT: 'Reverse amount',
        REVERSE_GR_DATE: 'Posting date',
        REVERSE_GR_REF: 'Reference',
        REVERSE_GR_NOTE: 'Note',
        REVERSE_GR_SUBMIT: 'Submit reversal',
        P2P_ISSUE_NOT_MATCHED: 'GR value and invoice amount are not aligned.',
        P2P_ISSUE_MISSING_GR: 'Receive goods in Inbound (GR/putaway) for this PO.',
        P2P_ISSUE_MISSING_GR_POSTING: 'GR exists but finance posting P2P_GR is missing.',
        P2P_ISSUE_MISSING_INVOICE: 'Receive vendor invoice (IV) for this PO.',
        P2P_ISSUE_MISSING_PO_APPROVAL_OR_ACCRUAL: 'PO approval or accrual posting is missing.',
        P2P_ISSUE_OVER_RECEIPT_QTY: 'Received qty exceeds PO qty.',
        P2P_ISSUE_OVER_RECEIPT_AMOUNT: 'Received amount exceeds PO amount.',
        P2P_ISSUE_MISSING_MATCH_POSTING: 'Invoice exists and matched but P2P_MATCH posting is missing.',
        P2P_ISSUE_MISSING_PAYMENT_POSTING: 'Payment event exists but P2P_PAYMENT posting is missing.',
        P2P_ISSUE_INVOICE_VS_PO_DIFF: 'Invoice total differs from PO contract amount.',
        P2P_ISSUE_BAL_PO_ACCRUAL_PENDING_NOT_ZERO: 'PO accrual pending account should net to 0 after GR+match.',
        P2P_ISSUE_BAL_AP_GRNI_NOT_ZERO: 'GRNI account should net to 0 after match.',
        P2P_ISSUE_BAL_AP_TRADE_NOT_ZERO: 'AP Trade should net to 0 after payment.',
        ACTION_PO_APPROVAL: 'Go to PO approval',
        ACTION_GO_GR: 'Go GR',
        ACTION_GO_INVOICE: 'Go invoice',
        ACTION_GO_PAYMENT: 'Go payment',
        ACTION_GO_FINANCE: 'Go finance',
        ACTION_GO_PROCUREMENT: 'Go procurement',
        ACTION_GO_SALES: 'Go sales',
    },
    'zh-CN': {
        WIP_POLICY_TITLE: '\u0057\u0049\u0050 \u5206\u6458\u7b56\u7565',
        WIP_POLICY_SUBTITLE: '\u8ba1\u4ef6\u4e0e\u5236\u9020\u8d39\u7528\u5438\u6536\u7684\u7248\u672c\u5316\u7b56\u7565',
        SAVE: '\u4fdd\u5b58',
        REFRESH: '\u5237\u65b0',
        P2P_READSIDE_TITLE: '\u8bfb\u4fa7\uff08\u540e\u7aef\uff09- P2P \u72b6\u6001',
        P2P_READSIDE_SUBTITLE: 'Java \u540e\u7aef\u8bfb\u4fa7\u6295\u5f71\uff0c\u6765\u6e90\u4e8e StateLog\u3002',
        P2P_READSIDE_LONG_SUBTITLE: '\u540e\u7aef\u6295\u5f71\u6765\u81ea StateLog\uff0c\u4f7f\u7528\u4e0a\u65b9 P2P \u641c\u7d22\u6846\u5b8c\u6210\u8f7d\u5165\u3002',
        SEARCH_O2C: '\u67e5\u8be2\uff08O2C\uff09',
        SEARCH_LEDGER: '\u67e5\u8be2\uff08\u603b\u8d26\uff09',
        SEARCH_GOV: '\u67e5\u8be2\uff08\u6cbb\u7406\uff09',
        GATE_MISSING_SHIPMENT: '\u7f3a\u5c11\u53d1\u8fd0',
        GATE_MISSING_REVENUE: '\u7f3a\u5c11\u6536\u5165\u8fc7\u8d26',
        GATE_MISSING_COGS: '\u7f3a\u5c11\u6210\u672c\u8fc7\u8d26',
        GATE_MISSING_PAYMENT: '\u7f3a\u5c11\u4ed8\u6b3e',
        GATE_ISSUES_PRESENT: '\u5b58\u5728\u95ee\u9898',
        GATE_NOT_MATCHED: '\u672a\u5b8c\u6210\u5339\u914d',
        P2P_READSIDE_CONFIRM: '\u67e5\u8be2',
        P2P_READSIDE_LOCAL_TITLE: '\u67e5\u8be2\uff08P2P\uff09',
        P2P_READSIDE_LOCAL_PLACEHOLDER: '\u8f93\u5165 PO/Trace/\u4f9b\u5e94\u5546...',
        RUN_TITLE: '\u8d22\u52a1\u7ed3\u6848\u8fd0\u884c\u5668',
        RUN_SUBTITLE: '\u8fd0\u884c P2P + O2C\uff0c\u5e76\u901a\u8fc7\u5206\u5f55\u5bf9\u8d26\u9a8c\u8bc1\u95ed\u73af\u3002',
        RUN_BUTTON: '\u8fd0\u884c\u5168\u94fe\u8def',
        RUN_RUNNING: '\u8fd0\u884c\u4e2d...',
        RUN_LAST: '\u4e0a\u6b21\u8fd0\u884c',
        RUN_CONFIG: '\u8fd0\u884c\u914d\u7f6e',
        RUN_CLOSE_TITLE: '\u8d22\u52a1\u7ed3\u6848\uff08B\uff09',
        RUN_CLOSE_SUBTITLE: '\u5c1d\u8bd5\u5173\u95ed P2P + O2C\uff1b\u82e5\u4e0d\u53ef\u5173\u95ed\uff0c\u751f\u6210\u6cbb\u7406\u7968\u636e\u5e76\u5c55\u793a\u5355\u636e\u94fe\u8def\u3002',
        RUN_CLOSE_OK: '\u5df2\u5173\u95ed',
        RUN_CLOSE_FAIL: '\u672a\u5173\u95ed',
        RUN_DOC_CHAIN: '\u5355\u636e\u94fe\u8def',
        RUN_OPEN_TICKETS: '\u672a\u7ed3\u7968\u636e',
        COPY_OK: '\u5df2\u590d\u5236\u3002',
        ISSUES: '\u95ee\u9898',
        BLOCKED: '\u88ab\u95e8\u63a7',
        P2P_TITLE: 'P2P\uff08\u4e09\u5355\u5339\u914d\uff09',
        O2C_TITLE: 'O2C \u6210\u672c\u5bf9\u9f50',
        O2C_AUDIT: 'O2C \u5ba1\u8ba1',
        P2P_AUDIT: 'P2P \u5ba1\u8ba1',
        AUDIT_ANCHOR: '\u5ba1\u8ba1\u951a\u70b9',
        CLOSE_P2P_FINANCIAL: '\u5173\u95ed P2P\uff08\u8d22\u52a1\uff09',
        FREEZE_P2P_VOUCHERS: '\u51bb\u7ed3\u51ed\u8bc1\uff08P2P\uff09',
        CLOSE_O2C_FINANCIAL: '\u5173\u95ed O2C\uff08\u8d22\u52a1\uff09',
        FREEZE_O2C_VOUCHERS: '\u51bb\u7ed3\u51ed\u8bc1\uff08O2C\uff09',
        GO_GR: '\u53bb\u6536\u8d27\uff08GR\uff09',
        GO_SALES_SHIP: '\u53bb\u9500\u552e\u53d1\u8fd0\uff08\u6309\u6279\u6b21\uff09',
        PAY: '\u4ed8\u6b3e',
        RECEIVE_INVOICE: '\u6536\u7968',
        AUDIT: '\u5ba1\u8ba1',
        PO_SUPPLIER: 'PO / \u4f9b\u5e94\u5546',
        PO_AMOUNT: 'PO \u91d1\u989d',
        GR_RECEIVED: '\u6536\u8d27\uff08GR\uff09',
        IV_INVOICE: '\u53d1\u7968\uff08IV\uff09',
        MATCH: '\u5339\u914d',
        ACTION: '\u64cd\u4f5c',
        ORDER: '\u8ba2\u5355',
        ORDERS: '\u8ba2\u5355',
        NO_ORDER_SELECTED: '\u672a\u9009\u62e9\u8ba2\u5355\u3002',
        COPY: '\u590d\u5236',
        TRACE: 'TRACE',
        CLOSE: '\u5173\u95ed',
        SHOW: '\u663e\u793a',
        HIDE: '\u9690\u85cf',
        DOC: '\u5355\u636e',
        ID: '\u7f16\u53f7',
        AMOUNT: '\u91d1\u989d',
        STATUS: '\u72b6\u6001',
        LOCKED: '\u9501\u5b9a',
        O2C_CARD_ORDER: '\u8ba2\u5355',
        O2C_WMS_OUTBOUND_COST: 'WMS \u51fa\u5e93\u6210\u672c',
        O2C_POSTED_COGS: '\u5df2\u8fc7\u8d26\u6210\u672c',
        O2C_DELTA: '\u5dee\u5f02',
        O2C_PASS: '\u901a\u8fc7\uff1aGL == WMS',
        O2C_FAIL: '\u5931\u8d25\uff1a\u4e0d\u5339\u914d',
        O2C_DOC_VIEW: '\u5355\u636e\u89c6\u56fe',
        O2C_REVENUE_POSTED: '\u6536\u5165\u8fc7\u8d26',
        O2C_PAYMENT_POSTED: '\u6536\u6b3e\u8fc7\u8d26',
        O2C_AR_BALANCE: '\u5e94\u6536\u4f59\u989d',
        O2C_LOT_EVIDENCE: '\u6279\u6b21\u8bc1\u636e',
        P2P_DOC_VIEW_COMPRESSED: '\u5355\u636e\u89c6\u56fe\uff08\u538b\u7f29\uff09',
        PAY_AMOUNT: '\u4ed8\u6b3e\u91d1\u989d\uff08CNY\uff09',
        METHOD: '\u65b9\u5f0f',
        NOTE: '\u5907\u6ce8',
        APPROVE_PAY_TITLE: '\u5ba1\u6279\u5e76\u6267\u884c\u4ed8\u6b3e',
        RECEIVE_INVOICE_TITLE: '\u6536\u7968\uff08\u4f9b\u5e94\u5546\u53d1\u7968\uff09',
        INVOICE_NO: '\u53d1\u7968\u53f7',
        INVOICE_AMOUNT: '\u53d1\u7968\u91d1\u989d\uff08CNY\uff09',
        TAX_AMOUNT: '\u7a0e\u989d\uff08CNY\uff09',
        RECEIVED_AT: '\u6536\u7968\u65e5\u671f',
        POST_REVENUE: '\u8bb0\u6536\u5165',
        POST_COGS: '\u8bb0\u6210\u672c\uff08WMS\uff09',
        RECEIVE_PAYMENT: '\u6536\u6b3e',
        P2P_ACCOUNT_AUDIT: 'P2P \u5e10\u6237\u5ba1\u8ba1',
        P2P_LEDGER_SUMMARY: '\u672c PO \u8d26\u6237\u5206\u5f55\u6c47\u603b\uff08\u6309\u89c4\u5219/\u8d26\u6237\uff09\uff0c\u6807\u8bb0\u975e\u96f6\u4f59\u989d\u3002',
        READSIDE_REFRESH: '\u5237\u65b0',
        BLOCKED_ALREADY_CLOSED: '\u5df2\u5173\u95ed',
        REVERSE_GR: '\u51b2\u9500 GR',
        REVERSE_GR_TITLE: '\u51b2\u9500\u6536\u8d27',
        REVERSE_GR_SUBTITLE: 'GR \u51b2\u9500\u8868\u5355',
        REVERSE_GR_TYPE: '\u51b2\u9500\u7c7b\u578b',
        REVERSE_GR_REASON: '\u51b2\u9500\u539f\u56e0\u7801',
        REVERSE_GR_QTY: '\u51b2\u9500\u6570\u91cf',
        REVERSE_GR_AMOUNT: '\u51b2\u9500\u91d1\u989d',
        REVERSE_GR_DATE: '\u8fc7\u8d26\u65e5\u671f',
        REVERSE_GR_REF: '\u53c2\u8003\u5355\u53f7',
        REVERSE_GR_NOTE: '\u5907\u6ce8',
        REVERSE_GR_SUBMIT: '\u63d0\u4ea4\u51b2\u9500',
        P2P_ISSUE_NOT_MATCHED: 'GR \u91d1\u989d\u4e0e\u53d1\u7968\u91d1\u989d\u4e0d\u5339\u914d\u3002',
        P2P_ISSUE_MISSING_GR: '\u8be5 PO \u7f3a\u6536\u8d27\uff0c\u8bf7\u5148\u5728\u5165\u5e93\u5b8c\u6210 GR\u3002',
        P2P_ISSUE_MISSING_GR_POSTING: '\u5df2\u6536\u8d27\u4f46 P2P_GR \u5206\u5f55\u7f3a\u5931\u3002',
        P2P_ISSUE_MISSING_INVOICE: '\u7f3a\u4f9b\u5e94\u5546\u53d1\u7968\uff08IV\uff09\u3002',
        P2P_ISSUE_MISSING_PO_APPROVAL_OR_ACCRUAL: '\u7f3a PO \u5ba1\u6279\u6216\u9884\u63d0\u5206\u5f55\u3002',
        P2P_ISSUE_OVER_RECEIPT_QTY: '\u6536\u8d27\u6570\u91cf\u8d85\u51fa\u8ba2\u5355\u6570\u91cf\u3002',
        P2P_ISSUE_OVER_RECEIPT_AMOUNT: '\u6536\u8d27\u91d1\u989d\u8d85\u51fa\u8ba2\u5355\u91d1\u989d\u3002',
        P2P_ISSUE_MISSING_MATCH_POSTING: '\u5df2\u5339\u914d\u4f46 P2P_MATCH \u5206\u5f55\u7f3a\u5931\u3002',
        P2P_ISSUE_MISSING_PAYMENT_POSTING: '\u5df2\u4ed8\u6b3e\u4f46 P2P_PAYMENT \u5206\u5f55\u7f3a\u5931\u3002',
        P2P_ISSUE_INVOICE_VS_PO_DIFF: '\u53d1\u7968\u91d1\u989d\u4e0e PO \u5408\u540c\u91d1\u989d\u4e0d\u4e00\u81f4\u3002',
        P2P_ISSUE_BAL_PO_ACCRUAL_PENDING_NOT_ZERO: 'PO \u6682\u4f30\u8d26\u6237\u672a\u5f52\u96f6\u3002',
        P2P_ISSUE_BAL_AP_GRNI_NOT_ZERO: 'GRNI \u8d26\u6237\u672a\u5f52\u96f6\u3002',
        P2P_ISSUE_BAL_AP_TRADE_NOT_ZERO: 'AP Trade \u8d26\u6237\u672a\u5f52\u96f6\u3002',
        ACTION_PO_APPROVAL: '\u53bb PO \u5ba1\u6279',
        ACTION_GO_GR: '\u53bb\u6536\u8d27\uff08GR\uff09',
        ACTION_GO_INVOICE: '\u53bb\u6536\u7968',
        ACTION_GO_PAYMENT: '\u53bb\u4ed8\u6b3e',
        ACTION_GO_FINANCE: '\u53bb\u8d22\u52a1',
        ACTION_GO_PROCUREMENT: '\u53bb\u91c7\u8d2d',
        ACTION_GO_SALES: '\u53bb\u9500\u552e',
    },
} as const;

type I18nKey = keyof typeof I18N.en;

function t(key: I18nKey): string {
    const pack = (I18N as any)[LANG] || I18N.en;
    return String(pack[key] || I18N.en[key] || key);
}

const UI_TEXT = {
    WIP_POLICY_TITLE: t('WIP_POLICY_TITLE'),
    WIP_POLICY_SUBTITLE: t('WIP_POLICY_SUBTITLE'),
    SAVE: t('SAVE'),
    REFRESH: t('REFRESH'),
    P2P_READSIDE_TITLE: t('P2P_READSIDE_TITLE'),
    P2P_READSIDE_CONFIRM: t('P2P_READSIDE_CONFIRM'),
    P2P_READSIDE_LOCAL_TITLE: t('P2P_READSIDE_LOCAL_TITLE'),
    P2P_READSIDE_LOCAL_PLACEHOLDER: t('P2P_READSIDE_LOCAL_PLACEHOLDER'),
    RUN_TITLE: t('RUN_TITLE'),
    RUN_SUBTITLE: t('RUN_SUBTITLE'),
    RUN_BUTTON: t('RUN_BUTTON'),
    RUN_RUNNING: t('RUN_RUNNING'),
    RUN_LAST: t('RUN_LAST'),
    RUN_CONFIG: t('RUN_CONFIG'),
    RUN_CLOSE_TITLE: t('RUN_CLOSE_TITLE'),
    RUN_CLOSE_SUBTITLE: t('RUN_CLOSE_SUBTITLE'),
    RUN_CLOSE_OK: t('RUN_CLOSE_OK'),
    RUN_CLOSE_FAIL: t('RUN_CLOSE_FAIL'),
    RUN_DOC_CHAIN: t('RUN_DOC_CHAIN'),
    RUN_OPEN_TICKETS: t('RUN_OPEN_TICKETS'),
} as const;

type IssueAction = {
    id: string;
    label: string;
    onClick: () => void;
};

function dedupeActions(actions: IssueAction[]): IssueAction[] {
    const seen = new Set<string>();
    return actions.filter((a) => {
        if (seen.has(a.id)) return false;
        seen.add(a.id);
        return true;
    });
}

function ledgerBalanceByAccount(entries: Array<any>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const e of entries || []) {
        const acc = String(e?.account || '').trim();
        if (!acc) continue;
        const amt = Number(e?.amount || 0);
        const signed = String(e?.direction || '').toUpperCase() === 'DR' ? amt : -amt;
        out[acc] = (out[acc] || 0) + signed;
    }
    return out;
}

function p2pMatchLabel(code: number): string {
    if (code === 3) return 'MATCHED';
    if (code === 2) return 'PRICE_MISMATCH';
    if (code === 1) return 'INV_PENDING';
    return 'GR_PENDING';
}

function p2pIssueHint(issue: string): string {
    if (issue.startsWith('NOT_MATCHED:')) return t('P2P_ISSUE_NOT_MATCHED');
    if (issue === 'MISSING_GR') return t('P2P_ISSUE_MISSING_GR');
    if (issue === 'MISSING_GR_POSTING') return t('P2P_ISSUE_MISSING_GR_POSTING');
    if (issue === 'MISSING_INVOICE') return t('P2P_ISSUE_MISSING_INVOICE');
    if (issue === 'MISSING_PO_APPROVAL_OR_ACCRUAL') return t('P2P_ISSUE_MISSING_PO_APPROVAL_OR_ACCRUAL');
    if (issue === 'OVER_RECEIPT_QTY') return t('P2P_ISSUE_OVER_RECEIPT_QTY');
    if (issue === 'OVER_RECEIPT_AMOUNT') return t('P2P_ISSUE_OVER_RECEIPT_AMOUNT');
    if (issue === 'MISSING_MATCH_POSTING') return t('P2P_ISSUE_MISSING_MATCH_POSTING');
    if (issue === 'MISSING_PAYMENT_POSTING') return t('P2P_ISSUE_MISSING_PAYMENT_POSTING');
    if (issue === 'INVOICE_VS_PO_DIFF') return t('P2P_ISSUE_INVOICE_VS_PO_DIFF');
    if (issue === 'BAL_PO_ACCRUAL_PENDING_NOT_ZERO') return t('P2P_ISSUE_BAL_PO_ACCRUAL_PENDING_NOT_ZERO');
    if (issue === 'BAL_AP_GRNI_NOT_ZERO') return t('P2P_ISSUE_BAL_AP_GRNI_NOT_ZERO');
    if (issue === 'BAL_AP_TRADE_NOT_ZERO') return t('P2P_ISSUE_BAL_AP_TRADE_NOT_ZERO');
    return issue;
}

function buildO2cGate(row: O2CReconRow): { blocked: boolean; reasons: string[] } {
    const reasons: string[] = [];
    if (!row.hasShipment) reasons.push(t('GATE_MISSING_SHIPMENT'));
    if (row.postedRevenue <= 0.0001) reasons.push(t('GATE_MISSING_REVENUE'));
    if (row.postedCogs <= 0.0001 || Math.abs(row.cogsDelta) > 1e-6) reasons.push(t('GATE_MISSING_COGS'));
    if (!row.hasPayment) reasons.push(t('GATE_MISSING_PAYMENT'));
    if ((row.issues || []).length > 0) reasons.push(t('GATE_ISSUES_PRESENT'));
    return { blocked: reasons.length > 0, reasons };
}

function buildP2pGate(row: P2PReconRow, issues: string[]): { blocked: boolean; reasons: string[] } {
    const reasons: string[] = [];
    if (row.matchStatus !== 'MATCHED') reasons.push(t('GATE_NOT_MATCHED'));
    const issueReasons = (issues || []).map((issue) => p2pIssueHint(issue)).filter(Boolean);
    for (const reason of issueReasons) {
        if (!reasons.includes(reason)) reasons.push(reason);
    }
    return { blocked: reasons.length > 0, reasons };
}

function readNumber(v: any): number {
    if (v == null) return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}

function safeText(v: any): string {
    return String(v || '').trim();
}

function matchStatusFromAmounts(
    poAmt: number,
    orderedQty: number,
    receivedQty: number,
    grAmt: number,
    ivAmt: number,
): P2PMatchStatus {
    if (!grAmt || grAmt <= 0) return 'GR_PENDING';
    const qtyDiff = receivedQty - orderedQty;
    if (orderedQty > 0 && qtyDiff < -0.0001) return 'GR_PENDING';
    if (orderedQty > 0 && qtyDiff > 0.0001) return 'OVER_RECEIPT';
    if (!ivAmt || ivAmt <= 0) return 'INV_PENDING';
    if (poAmt > 0 && grAmt > poAmt * 1.02) return 'OVER_RECEIPT';
    if (Math.abs(grAmt - ivAmt) > 1.0) return 'PRICE_MISMATCH';
    if (poAmt > 0 && Math.abs(ivAmt - poAmt) < 0.01) return 'MATCHED';
    return 'BLOCKED';
}

function buildP2PRowFromLogs(poId: string, traceToken: string, logs: any[]): P2PReconRow {
    let contractAmount = 0;
    let orderedQty = 0;
    let supplierName = '';
    let receivedValue = 0;
    let receivedQty = 0;
    let receivedValueFromStock = 0;
    let receivedQtyFromStock = 0;
    let hasGoodsReceipt = false;
    let invoicedAmount = 0;
    let paidAmount = 0;
    let rollbackAmount = 0;
    let rollbackQty = 0;

    for (const log of logs || []) {
        const eventType = safeText(log?.eventType);
        const payload = log?.decisionOutput || {};
        const subjectId = safeText(log?.subjectId);
        const refId = safeText(payload.referenceId);
        const orderId = safeText(payload.orderId);
        const po = safeText(payload.poId);

        const matches =
            subjectId === poId ||
            refId === poId ||
            orderId === poId ||
            po === poId;

        if (!matches) continue;

        if (eventType === 'OrderApproved@v1') {
            const amount = readNumber(payload.amount);
            contractAmount = Math.max(contractAmount, amount);
            supplierName = supplierName || safeText(payload.supplierName) || safeText(payload.supplierId);
            const items = Array.isArray(payload.items) ? payload.items : [];
            if (items.length > 0) {
                orderedQty = items.reduce((s, it) => s + readNumber(it?.qty ?? it?.orderedQty), 0);
            }
        }

        if (eventType === 'InvoiceReceived@v1') {
            invoicedAmount += readNumber(payload.amount);
        }

        if (eventType === 'ProcurementPaymentReleased@v1') {
            paidAmount += readNumber(payload.amount);
        }

        if (eventType === 'GoodsReceipt@v1') {
            hasGoodsReceipt = true;
            receivedValue += readNumber(payload.amount);
            receivedQty += readNumber(payload.receivedQty);
        }

        if (eventType === 'PhysicalStockAdjusted@v1') {
            const reason = safeText(payload.reason);
            if (!reason.includes('Inbound')) continue;
            receivedValueFromStock += readNumber(payload.currentValue);
            receivedQtyFromStock += readNumber(payload.qtyChange);
        }

        if (eventType === 'RollbackApplied@v1') {
            const originalEventType = safeText(payload.originalEventType);
            if (originalEventType !== 'PhysicalStockAdjusted@v1' && originalEventType !== 'GoodsReceipt@v1') continue;
            if (safeText(payload.referenceId) !== poId) continue;
            rollbackAmount += readNumber(payload.rollbackAmount);
            rollbackQty += readNumber(payload.rollbackQty);
        }
    }

    if (rollbackAmount > 0) receivedValue = Math.max(0, receivedValue - rollbackAmount);
    if (rollbackQty > 0) receivedQty = Math.max(0, receivedQty - rollbackQty);
    if (!hasGoodsReceipt) {
        receivedValue = Math.max(0, receivedValueFromStock - rollbackAmount);
        receivedQty = Math.max(0, receivedQtyFromStock - rollbackQty);
    }

    const matchStatus = matchStatusFromAmounts(contractAmount, orderedQty, receivedQty, receivedValue, invoicedAmount);
    const payableOutstanding = Math.max(0, invoicedAmount - paidAmount);

    return {
        poId,
        supplierName: supplierName || 'UNKNOWN',
        contractAmount,
        receivedValue,
        invoicedAmount,
        paidAmount,
        diffQuantity: orderedQty > 0 ? receivedQty - orderedQty : 0,
        diffAmount: invoicedAmount - contractAmount,
        matchStatus,
        isPayable: matchStatus === 'MATCHED' && payableOutstanding > 0.0001,
        traceToken,
    };
}

function buildP2PBackendDetail(
    poId: string,
    traceToken: string,
    logs: any[],
    issues: string[],
    summary?: P2PReadSideSummary,
) {
    const normalizedLogs = (logs || []).filter((l) => safeText(l?.traceToken) === traceToken);
    const amountFrom = (eventType: string) =>
        normalizedLogs
            .filter((l) => safeText(l?.eventType) === eventType)
            .filter((l) => {
                const payload = l?.decisionOutput || {};
                return (
                    safeText(l?.subjectId) === poId ||
                    safeText(payload?.orderId) === poId ||
                    safeText(payload?.poId) === poId ||
                    safeText(payload?.referenceId) === poId
                );
            })
            .reduce((s, l) => s + readNumber(l?.decisionOutput?.amount), 0);

    const grLogs = normalizedLogs.filter((l) => {
        const eventType = safeText(l?.eventType);
        const payload = l?.decisionOutput || {};
        if (eventType === 'PhysicalStockAdjusted@v1') {
            return safeText(payload?.referenceId) === poId && safeText(payload?.reason).includes('Inbound');
        }
        if (eventType === 'GoodsReceipt@v1') {
            return (
                safeText(l?.subjectId) === poId ||
                safeText(payload?.orderId) === poId ||
                safeText(payload?.poId) === poId ||
                safeText(payload?.referenceId) === poId
            );
        }
        return false;
    });

    const poLog = normalizedLogs.find((l) => safeText(l?.eventType) === 'OrderApproved@v1' && safeText(l?.decisionOutput?.orderId) === poId);
    const poAmount = readNumber(poLog?.decisionOutput?.amount);
    const currency = safeText(poLog?.decisionOutput?.currency) || 'CNY';

    const grAmountFromReceipts = grLogs.reduce((s, l) => {
        const eventType = safeText(l?.eventType);
        if (eventType === 'GoodsReceipt@v1') {
            return s + readNumber(l?.decisionOutput?.amount);
        }
        return s + readNumber(l?.decisionOutput?.currentValue);
    }, 0);
    const grReceiptAmount = grLogs
        .filter((l) => safeText(l?.eventType) === 'GoodsReceipt@v1')
        .reduce((s, l) => s + readNumber(l?.decisionOutput?.amount), 0);
    const grStockAmount = grLogs
        .filter((l) => safeText(l?.eventType) === 'PhysicalStockAdjusted@v1')
        .reduce((s, l) => s + readNumber(l?.decisionOutput?.currentValue), 0);
    const grAmount = grReceiptAmount > 0 ? grReceiptAmount : grAmountFromReceipts > 0 ? grAmountFromReceipts : grStockAmount;
    const rollbackLogs = normalizedLogs
        .filter((l) => safeText(l?.eventType) === 'RollbackApplied@v1')
        .filter((l) => {
            const payload = l?.decisionOutput || {};
            const originalEventType = safeText(payload?.originalEventType);
            if (originalEventType !== 'PhysicalStockAdjusted@v1' && originalEventType !== 'GoodsReceipt@v1') return false;
            return safeText(payload?.referenceId) === poId;
        });
    const rollbackAmount = rollbackLogs.reduce((s, l) => s + readNumber(l?.decisionOutput?.rollbackAmount), 0);
    const grAmountNet = Math.max(0, grAmount - rollbackAmount);
    const invoiceAmount = amountFrom('InvoiceReceived@v1');
    const paymentAmount = amountFrom('ProcurementPaymentReleased@v1');

    const lastIdFor = (eventType: string, predicate?: (l: any) => boolean): string => {
        for (let i = normalizedLogs.length - 1; i >= 0; i--) {
            const log = normalizedLogs[i];
            if (!log) continue;
            if (safeText(log.eventType) !== eventType) continue;
            if (predicate && !predicate(log)) continue;
            return safeText(log.id);
        }
        return '';
    };

    const grFromStock = lastIdFor('PhysicalStockAdjusted@v1', (l) => safeText(l?.decisionOutput?.referenceId) === poId);
    const grFromReceipt = lastIdFor('GoodsReceipt@v1', (l) => safeText(l?.decisionOutput?.poId) === poId || safeText(l?.decisionOutput?.orderId) === poId);
    const grEventId = grFromStock || grFromReceipt;
    const grEventType = grFromStock ? 'PhysicalStockAdjusted@v1' : grFromReceipt ? 'GoodsReceipt@v1' : '';
    const invoiceEventId = lastIdFor('InvoiceReceived@v1', (l) => safeText(l?.decisionOutput?.poId) === poId);
    const paymentEventId = lastIdFor('ProcurementPaymentReleased@v1', (l) => safeText(l?.decisionOutput?.poId) === poId);
    const poApprovedEventId = lastIdFor('OrderApproved@v1', (l) => safeText(l?.decisionOutput?.orderId) === poId);
    const closeEventId = lastIdFor('P2PClosed@v1', (l) => safeText(l?.decisionOutput?.poId) === poId);
    const freezeEventId = lastIdFor('VoucherPackFrozen@v1', (l) => safeText(l?.decisionOutput?.poId) === poId);

    const docs = [
        {
            docType: 'PURCHASE_ORDER',
            docId: poId,
            status: 'OPEN',
            amount: poAmount,
            currency,
            traceToken,
            evidence: { poId },
        },
        {
            docType: 'GOODS_RECEIPT',
            docId: grEventId ? `GR-${grEventId}` : `GR-${poId}`,
            status: grAmountNet > 0 ? 'POSTED' : 'MISSING',
            amount: grAmountNet,
            currency,
            traceToken,
            evidence: { poId, grLogId: grEventId || undefined, grEventType: grEventType || undefined },
        },
        {
            docType: 'AP_INVOICE',
            docId: invoiceEventId ? `IV-${invoiceEventId}` : `IV-${poId}`,
            status: invoiceAmount > 0 ? 'OPEN' : 'MISSING',
            amount: invoiceAmount,
            currency,
            traceToken,
            evidence: { poId, invoiceLogId: invoiceEventId || undefined },
        },
        {
            docType: 'AP_PAYMENT',
            docId: paymentEventId ? `PAY-${paymentEventId}` : `PAY-${poId}`,
            status: paymentAmount > 0 ? 'POSTED' : 'MISSING',
            amount: paymentAmount,
            currency,
            traceToken,
            evidence: { poId, paymentEventId: paymentEventId || undefined },
        },
    ];

    const mismatchDetails = Array.isArray(summary?.mismatchDetails) ? summary?.mismatchDetails : null;
    const amounts = summary?.amounts ?? null;
    const quantities = summary?.quantities ?? null;

    return {
        poId,
        traceToken,
        isClosed: Boolean(closeEventId),
        isFrozen: Boolean(freezeEventId),
        issues,
        docs,
        mismatchDetails,
        amounts,
        quantities,
        anchor: {
            primary: { type: 'FIN_CONTEXT_SNAPSHOT', id: `SNAP-${poId}` },
            related: {
                poApprovedEventId: poApprovedEventId || undefined,
                grEventId: grEventId || undefined,
                grEventType: grEventType || undefined,
                invoiceEventId: invoiceEventId || undefined,
                paymentEventId: paymentEventId || undefined,
                closeEventId: closeEventId || undefined,
                freezeEventId: freezeEventId || undefined,
                snapshotId: `SNAP-${poId}`,
            },
        },
    };
}

type LifecycleEvent = {
    id: string;
    eventType: string;
    domainId: string;
    occurredOn: string;
};

type LifecyclePhase = {
    key: string;
    label: string;
    status: string;
    events: LifecycleEvent[];
};

function matchesPoLog(log: StateLog, poId: string): boolean {
    const payload = (log as any)?.decisionOutput || {};
    return (
        safeText(log?.subjectId) === poId ||
        safeText(payload?.orderId) === poId ||
        safeText(payload?.poId) === poId ||
        safeText(payload?.referenceId) === poId
    );
}

function buildLifecycleTimeline(poId: string, logs: StateLog[]): LifecyclePhase[] {
    const target = safeText(poId);
    if (!target) return [];
    const relevant = (logs || []).filter((l) => l && matchesPoLog(l, target));
    const sorted = relevant
        .slice()
        .sort((a, b) => new Date(a.occurredOn).getTime() - new Date(b.occurredOn).getTime());

    const hasType = (l: StateLog, tokens: string[]) =>
        tokens.some((t) => safeText(l.eventType).toUpperCase().includes(t.toUpperCase()));
    const hasDomain = (l: StateLog, domain: string) => safeText(l.domainId).toUpperCase() === domain.toUpperCase();

    const phases: Array<{ key: string; label: string; match: (l: StateLog) => boolean }> = [
        {
            key: 'PLAN',
            label: 'Planning',
            match: (l) => hasDomain(l, 'PLANNING') || hasType(l, ['PLAN', 'PLANNING', 'MRP']),
        },
        {
            key: 'DESIGN',
            label: 'Design',
            match: (l) => hasDomain(l, 'DESIGN') || hasType(l, ['BOM', 'RECIPE', 'DESIGN', 'R&D']),
        },
        {
            key: 'PROCURE',
            label: 'Procurement',
            match: (l) =>
                hasDomain(l, 'PROCUREMENT') ||
                hasType(l, ['PURCHASE', 'ORDERAPPROVED', 'SUBMITTED', 'PROCUREMENT']),
        },
        {
            key: 'PRODUCTION',
            label: 'Production',
            match: (l) => hasDomain(l, 'PRODUCTION') || hasType(l, ['WORKORDER', 'PROCESS', 'MES', 'PRODUCTION']),
        },
        {
            key: 'INVENTORY',
            label: 'Inventory',
            match: (l) =>
                hasDomain(l, 'INVENTORY') ||
                hasType(l, ['STOCK', 'INVENTORY', 'PUTAWAY', 'INBOUND', 'OUTBOUND', 'GOODSRECEIPT']),
        },
        {
            key: 'FINANCE',
            label: 'Finance',
            match: (l) =>
                hasDomain(l, 'FINANCE') ||
                hasType(l, ['INVOICE', 'PAYMENT', 'LEDGER', 'P2PCLOSED', 'VOUCHERPACKFROZEN']),
        },
    ];

    return phases.map((phase) => {
        const events = sorted
            .filter(phase.match)
            .map((l) => ({
                id: safeText(l.id),
                eventType: safeText(l.eventType),
                domainId: safeText(l.domainId),
                occurredOn: toIso(l.occurredOn),
            }));
        let status = events.length > 0 ? 'READY' : 'PENDING';
        if (phase.key === 'FINANCE') {
            if (events.some((e) => e.eventType === 'P2PClosed@v1')) status = 'CLOSED';
            else if (events.some((e) => e.eventType === 'VoucherPackFrozen@v1')) status = 'FROZEN';
        }
        return {
            key: phase.key,
            label: phase.label,
            status,
            events,
        };
    });
}

function downloadJsonFile(filename: string, payload: unknown) {
    const json = JSON.stringify(
        payload,
        (_k, v) => (v instanceof Date ? v.toISOString() : v),
        2,
    );
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

const FinancePluginView: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const uiAction = useUiActionRunner();
    const { openFormModal, openNodeModal } = useModal();
    const [viewMode, setViewMode] = useState<'RUN' | 'GOV' | 'P2P' | 'PNL' | 'LEDGER' | 'INV' | 'O2C' | 'WIP' | 'COSTING' | 'BUDGET'>('PNL');
    const [tickets, setTickets] = useState<any[]>([]);
    const [p2pRows, setP2pRows] = useState<P2PReconRow[]>([]);
    const [ledgerEntries, setLedgerEntries] = useState<any[]>([]);
    const [ruleCodeByVersionId, setRuleCodeByVersionId] = useState<Record<string, string>>({});
    const [sourceIdBySnapshotId, setSourceIdBySnapshotId] = useState<Record<string, string>>({});
    const [p2pAuditPoId, setP2pAuditPoId] = useState<string | null>(null);
    const [ccc, setCcc] = useState<CCCMetrics | null>(null);
    const [invValuation, setInvValuation] = useState<InventoryAssetSummary | null>(null);
    const [activeSchema, setActiveSchema] = useState<ViewSchema | null>(null);
    const [loading, setLoading] = useState(false);
    // P2P self-test UI removed to keep the surface minimal; keep logic available via dev tooling if needed later.
    const [o2cCheck, setO2cCheck] = useState<O2CAlignmentCheck | null>(null);
    const [o2cError, setO2cError] = useState<string | null>(null);
    const [o2cRows, setO2cRows] = useState<O2CReconRow[]>([]);
    const [o2cAuditOrderId, setO2cAuditOrderId] = useState<string | null>(null);
    const [o2cDocView, setO2cDocView] = useState<O2CDocumentNode[]>([]);
    const [showO2cDocView, setShowO2cDocView] = useState(true);
    const [o2cAnchor, setO2cAnchor] = useState<O2CAuditAnchor | null>(null);
    const [bizFinanceOrder, setBizFinanceOrder] = useState<BizFinanceOrderResult | null>(null);
    const [taxCodes, setTaxCodes] = useState<Array<{ id: string; code: string; name: string; rate: number }>>([]);
    const [vatTaxCodeId, setVatTaxCodeId] = useState<string>('TAX-VAT13');
    const [vatIncludesVat, setVatIncludesVat] = useState<boolean>(true);
    const [vatDrafts, setVatDrafts] = useState<VatDraft[]>([]);
    const [vatApprovals, setVatApprovals] = useState<FinanceApproval[]>([]);
    const [wipCheck, setWipCheck] = useState<WipAlignmentCheck | null>(null);
    const [wipError, setWipError] = useState<string | null>(null);
    const [wipProjection, setWipProjection] = useState<WipProjection | null>(null);
    const [wipPolicy, setWipPolicy] = useState<WipAllocationPolicy | null>(null);
    const [wipPolicyDraft, setWipPolicyDraft] = useState<any>(null);
    const [wipPolicySaving, setWipPolicySaving] = useState(false);
    
    // Cost Management state
    const [costCenters, setCostCenters] = useState<CostCenterAggregate[]>([]);
    const [standardCosts, setStandardCosts] = useState<StandardCostAggregate[]>([]);
    // Note: dialogs are opened via global ModalProvider to avoid duplicated modal instances across views.
    const [selectedSkuForCost, setSelectedSkuForCost] = useState<string>('');
    const [costVarianceData, setCostVarianceData] = useState<Array<{ skuId: string; skuName: string; standardCost: number; actualCost: number; variance: number; variancePct: number }>>([]);
    
    // Budget Management state
    const [budgetLines, setBudgetLines] = useState<BudgetLine[]>([]);
    const [budgetControlMode, setBudgetControlMode] = useState<'SOFT' | 'HARD'>('SOFT');
    // Note: dialogs are opened via global ModalProvider to avoid duplicated modal instances across views.
    const [budgetEvaluations, setBudgetEvaluations] = useState<BudgetEvaluation[]>([]);
    const [selectedCostCenterForBudget, setSelectedCostCenterForBudget] = useState<string>('');
    const [skuOptions, setSkuOptions] = useState<Array<{ label: string; value: string }>>([]);
    // Domain-scoped searches (do not share one input across different finance contexts).
    const [p2pQuery, setP2pQuery] = useState('');
    const [o2cQuery, setO2cQuery] = useState('');
    const [ledgerQuery, setLedgerQuery] = useState('');
    const [govQuery, setGovQuery] = useState('');
    const [costingQuery, setCostingQuery] = useState('');
    const [budgetQuery, setBudgetQuery] = useState('');
    const [ledgerBackendEntries, setLedgerBackendEntries] = useState<any[]>([]);
    const [ledgerBackendLoading, setLedgerBackendLoading] = useState(false);
    const [ledgerBackendError, setLedgerBackendError] = useState<string | null>(null);

    // P2P actions
    const [p2pProjection, setP2pProjection] = useState<any | null>(null);
    const [p2pReadSideInlinePoId, setP2pReadSideInlinePoId] = useState<string | null>(null);
    const [p2pReadSideRequestedPoId, setP2pReadSideRequestedPoId] = useState<string | null>(null);
    const [p2pSuggestions, setP2pSuggestions] = useState<P2PReadSideSearchItem[]>([]);
    const [p2pSuggestLoading, setP2pSuggestLoading] = useState(false);
    const [p2pSuggestError, setP2pSuggestError] = useState<string | null>(null);
    const [p2pBackendRows, setP2pBackendRows] = useState<P2PReconRow[]>([]);
    const [p2pBackendLoading, setP2pBackendLoading] = useState(false);
    const [p2pBackendError, setP2pBackendError] = useState<string | null>(null);
    const [p2pBackendDetail, setP2pBackendDetail] = useState<any | null>(null);
    const [p2pBackendLogs, setP2pBackendLogs] = useState<StateLog[]>([]);

    // --- Integrated finance runner (P2P + O2C) ---
    const [runnerSupplierOptions, setRunnerSupplierOptions] = useState<Array<{ label: string; value: string }>>([]);
    const [runnerCustomerOptions, setRunnerCustomerOptions] = useState<Array<{ label: string; value: string }>>([]);
    const [runnerMaterialSkuOptions, setRunnerMaterialSkuOptions] = useState<Array<{ label: string; value: string }>>([]);
    const [runnerProductSkuOptions, setRunnerProductSkuOptions] = useState<Array<{ label: string; value: string }>>([]);
    const [runnerConfig, setRunnerConfig] = useState<FullFlowParams>({
        supplierId: 'SUP-001',
        customerId: 'CUST-007',
        materialSkuId: 'MAT-1001',
        productSkuId: 'SKU-TEE-001',
        poQty: 120,
        soQty: 10,
        soAmount: 12800,
        etaDays: 5,
    });
    const [runnerRunning, setRunnerRunning] = useState(false);
    const [runnerError, setRunnerError] = useState<string | null>(null);
    const [runnerLast, setRunnerLast] = useState<FlowRunResult | null>(null);
    const [runnerLedgerDelta, setRunnerLedgerDelta] = useState<Array<{ account: string; before: number; after: number; delta: number }>>([]);
    const [runnerCloseO2c, setRunnerCloseO2c] = useState<{ ok: boolean; error: string | null; issues: string[] }>({
        ok: false,
        error: null,
        issues: [],
    });
    const [runnerCloseP2p, setRunnerCloseP2p] = useState<{ ok: boolean; error: string | null; issues: string[] }>({
        ok: false,
        error: null,
        issues: [],
    });
    const [runnerO2cDocs, setRunnerO2cDocs] = useState<O2CDocumentNode[]>([]);
    const [runnerP2pDocs, setRunnerP2pDocs] = useState<any[]>([]);
    const [runnerCreatedTicketIds, setRunnerCreatedTicketIds] = useState<string[]>([]);

    const refreshRunnerOptions = useCallback(async () => {
        const [suppliers, customers, invs] = await Promise.all([
            supplierRepo.findAll(),
            customerRepo.findAll(),
            inventoryRepo.findAll(),
        ]);
        const supOpts = suppliers
            .map((s: any) => ({ label: `${String(s?.master?.name || s?.id || '').trim()} (${String(s?.id || '').trim()})`, value: String(s?.id || '').trim() }))
            .filter((x) => x.value);
        const custOpts = customers
            .map((c: any) => ({ label: `${String(c?.master?.name || c?.id || '').trim()} (${String(c?.id || '').trim()})`, value: String(c?.id || '').trim() }))
            .filter((x) => x.value);
        const matOpts = invs
            .filter((i: any) => String(i?.master?.category || '').toUpperCase() === 'MATERIAL')
            .map((i: any) => ({ label: `${String(i?.master?.name || '').trim()} (${String(i?.id || '').trim()})`, value: String(i?.id || '').trim() }))
            .filter((x) => x.value);
        const prodOpts = invs
            .filter((i: any) => String(i?.master?.category || '').toUpperCase() === 'PRODUCT')
            .map((i: any) => ({ label: `${String(i?.master?.name || '').trim()} (${String(i?.id || '').trim()})`, value: String(i?.id || '').trim() }))
            .filter((x) => x.value);

        setRunnerSupplierOptions(supOpts);
        setRunnerCustomerOptions(custOpts);
        setRunnerMaterialSkuOptions(matOpts);
        setRunnerProductSkuOptions(prodOpts);

        setRunnerConfig((prev) => {
            const next: FullFlowParams = { ...prev };
            if (supOpts.length > 0 && !supOpts.some((x) => x.value === next.supplierId)) next.supplierId = supOpts[0].value;
            if (custOpts.length > 0 && !custOpts.some((x) => x.value === next.customerId)) next.customerId = custOpts[0].value;
            if (matOpts.length > 0 && !matOpts.some((x) => x.value === next.materialSkuId)) next.materialSkuId = matOpts[0].value;
            if (prodOpts.length > 0 && !prodOpts.some((x) => x.value === next.productSkuId)) next.productSkuId = prodOpts[0].value;
            return next;
        });
    }, []);

    // Hide the runner page by default (it is a dev tool / diagnostic surface).
    // Enable via localStorage: nexus_dev_runner=1 or URL hash query: "#/finance?dev=1".
    const showDevRunner = useMemo(() => {
        try {
            const q = String(window.location.hash || '').split('?')[1] || '';
            const dev = new URLSearchParams(q).get('dev');
            if (dev === '1') return true;
            return localStorage.getItem('nexus_dev_runner') === '1';
        } catch {
            return false;
        }
    }, []);

    useEffect(() => {
        if (!showDevRunner && viewMode === 'RUN') setViewMode('PNL');
    }, [showDevRunner, viewMode]);

    const hydrateP2pRowsFromBackend = useCallback(async (rows: P2PReconRow[]) => {
        if (!rows || rows.length === 0) return;
        const targets = rows.filter(r => Number(r.receivedValue || 0) <= 0 || r.matchStatus === 'GR_PENDING');
        if (targets.length === 0) return;

        const limited = targets.slice(0, 30);
        const results = await Promise.all(
            limited.map(async (r) => {
                try {
                    const summary = await getP2PReadSideSummary(r.poId);
                    if (summary?.found === false) return null;
                    return { poId: r.poId, summary };
                } catch {
                    return null;
                }
            }),
        );
        const map = new Map<string, P2PReadSideSummary>();
        results.forEach((r) => {
            if (r && r.summary) map.set(r.poId, r.summary);
        });
        if (map.size === 0) return;

        setP2pRows((prev) => prev.map((row) => {
            const summary = map.get(row.poId);
            if (!summary) return row;
            const poAmount = Number(summary.amounts?.poAmount);
            const grAmount = Number(summary.amounts?.grAmount);
            const ivAmount = Number(summary.amounts?.invoiceAmount);
            const payAmount = Number(summary.amounts?.paymentAmount);
            const orderedQty = Number(summary.quantities?.orderedQty);
            const receivedQty = Number(summary.quantities?.receivedQty);
            const nextPoAmount = Number.isFinite(poAmount) && poAmount > 0 ? poAmount : row.contractAmount;
            const nextGrAmount = Number.isFinite(grAmount) ? grAmount : row.receivedValue;
            const nextIvAmount = Number.isFinite(ivAmount) ? ivAmount : row.invoicedAmount;
            const nextPayAmount = Number.isFinite(payAmount) ? payAmount : row.paidAmount;
            const hasQty = Number.isFinite(orderedQty) && Number.isFinite(receivedQty);
            const nextMatchStatus = hasQty
                ? matchStatusFromAmounts(nextPoAmount, orderedQty, receivedQty, nextGrAmount, nextIvAmount)
                : row.matchStatus;
            const nextDiffQuantity = hasQty ? receivedQty - orderedQty : row.diffQuantity;
            const nextDiffAmount = nextIvAmount - nextPoAmount;
            const payableOutstanding = Math.max(0, nextIvAmount - nextPayAmount);
            const nextIsPayable = nextMatchStatus === 'MATCHED' && payableOutstanding > 0.0001;

            return {
                ...row,
                contractAmount: nextPoAmount,
                receivedValue: nextGrAmount,
                invoicedAmount: nextIvAmount,
                paidAmount: nextPayAmount,
                matchStatus: nextMatchStatus,
                diffQuantity: nextDiffQuantity,
                diffAmount: nextDiffAmount,
                isPayable: nextIsPayable,
            };
        }));
    }, []);

    const refresh = async () => {
        setLoading(true);
        try {
            await financeGovernanceService.scanAndCreateTickets();
            const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
            setTickets(agg.tickets);
            setLedgerEntries(agg.ledger);
            const ruleMap: Record<string, string> = {};
            for (const r of agg.rules) ruleMap[String(r.master.id)] = String(r.master.code);
            setRuleCodeByVersionId(ruleMap);
            const snapMap: Record<string, string> = {};
            for (const s of agg.snapshots) snapMap[String(s.id)] = String((s as any).sourceId || '');
            setSourceIdBySnapshotId(snapMap);
            
            const [p2p, cccMetrics, invReport, costCentersData, standardCostsData, budgetMode] = await Promise.all([
                financeCausalService.getP2PReconciliation(),
                financeService.calculateCCC(),
                financeService.getInventoryAssetValuation(),
                costingService.listCostCenters(),
                costingService.listStandardCosts(),
                budgetService.getBudgetControlMode()
            ]);
            setP2pRows(p2p);
            void hydrateP2pRowsFromBackend(p2p);
            setCcc(cccMetrics);
            setInvValuation(invReport);
            setCostCenters(costCentersData);
            setStandardCosts(standardCostsData);
            setBudgetControlMode(budgetMode);
            
            // Load budget lines
            const budgetPlan = agg.budgetPlans.find(p => p.master.status === 'ACTIVE');
            if (budgetPlan) {
                setBudgetLines(budgetPlan.biz.lines);
            }
            
            // Calculate cost variance
            await refreshCostVariance();
            
            // Load SKU options for standard cost modal
            const invs = await inventoryRepo.findAll();
            setSkuOptions(invs.map(i => ({ label: `${i.master.name} (${i.id})`, value: i.id })));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        refreshRunnerOptions().catch(() => {});
    }, [refreshRunnerOptions]);

    const visibleP2pRows = useMemo(() => {
        if (viewMode !== 'P2P') return p2pRows;
        const baseRows = p2pBackendRows.length > 0 ? p2pBackendRows : p2pRows;
        const q = p2pQuery.trim();
        if (!q) return baseRows;
        return rankQuickSearch(
            baseRows,
            q,
            (r) => `${r.poId} ${r.supplierName} ${r.matchStatus} ${r.contractAmount} ${r.traceToken}`,
            { limit: baseRows.length }
        ).map((h) => h.item);
    }, [p2pRows, p2pBackendRows, p2pQuery, viewMode]);

    const visibleO2cRows = useMemo(() => {
        if (viewMode !== 'O2C') return o2cRows;
        const q = o2cQuery.trim();
        if (!q) return o2cRows;
        return rankQuickSearch(
            o2cRows,
            q,
            (r) => `${r.orderId} ${r.customerName} ${r.currency} ${r.totalAmount} ${r.traceToken}`,
            { limit: o2cRows.length }
        ).map((h) => h.item);
    }, [o2cRows, o2cQuery, viewMode]);

    const ledgerSearchIsTrace = useMemo(() => {
        const q = ledgerQuery.trim().toUpperCase();
        return q.startsWith('TRC-');
    }, [ledgerQuery]);

    const visibleLedgerEntries = useMemo(() => {
        if (viewMode !== 'LEDGER') return ledgerEntries;
        const q = ledgerQuery.trim();
        const baseEntries = ledgerSearchIsTrace ? ledgerBackendEntries : ledgerEntries;
        if (!q) return baseEntries;
        if (ledgerSearchIsTrace) return baseEntries;
        return rankQuickSearch(
            baseEntries,
            q,
            (e: any) => `${e.id} ${e.account} ${e.direction} ${e.amount} ${e.status} ${e.description} ${e.traceToken} ${toIso(e.date)}`,
            { limit: baseEntries.length }
        ).map((h) => h.item);
    }, [ledgerEntries, ledgerBackendEntries, ledgerQuery, viewMode, ledgerSearchIsTrace]);

    useEffect(() => {
        if (viewMode !== 'LEDGER') return;
        const q = ledgerQuery.trim();
        if (!q || !ledgerSearchIsTrace) {
            setLedgerBackendEntries([]);
            setLedgerBackendError(null);
            setLedgerBackendLoading(false);
            return;
        }

        let cancelled = false;
        setLedgerBackendLoading(true);
        setLedgerBackendError(null);
        (async () => {
            try {
                const rows = await listLedgerEntriesByTrace(q, 400);
                if (cancelled) return;
                const mapped = rows.map((r: LedgerReadSideEntry) => ({
                    id: r.id,
                    date: r.entryDate,
                    traceToken: r.traceToken,
                    triggerEventId: r.triggerEventId,
                    account: r.account,
                    direction: r.direction === 'DEBIT' ? 'DR' : r.direction === 'CREDIT' ? 'CR' : r.direction,
                    amount: Number(r.amount || 0),
                    description: r.description || '',
                    status: r.status,
                    ruleVersionId: r.ruleVersionId,
                    contextSnapshotId: r.contextSnapshotId,
                    source: 'backend',
                }));
                setLedgerBackendEntries(mapped);
            } catch (e: any) {
                if (cancelled) return;
                setLedgerBackendError(e?.message || String(e));
                setLedgerBackendEntries([]);
            } finally {
                if (!cancelled) setLedgerBackendLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [ledgerQuery, ledgerSearchIsTrace, viewMode]);

    const visibleTickets = useMemo(() => {
        if (viewMode !== 'GOV') return tickets;
        const q = govQuery.trim();
        if (!q) return tickets;
        return rankQuickSearch(
            tickets,
            q,
            (t: any) => `${t.id} ${t.status} ${t.triggerLogId} ${t.description}`,
            { limit: tickets.length }
        ).map((h) => h.item);
    }, [tickets, govQuery, viewMode]);

    const visibleCostCenters = useMemo(() => {
        if (viewMode !== 'COSTING') return costCenters;
        const q = costingQuery.trim();
        if (!q) return costCenters;
        return rankQuickSearch(
            costCenters,
            q,
            (cc) => `${cc.id} ${cc.master?.name || ''} ${cc.master?.status || ''} ${cc.biz?.owner || ''} ${cc.state?.ytdActual || 0} ${cc.biz?.description || ''}`,
            { limit: costCenters.length }
        ).map((h) => h.item);
    }, [costCenters, costingQuery, viewMode]);

    const visibleStandardCosts = useMemo(() => {
        if (viewMode !== 'COSTING') return standardCosts;
        const q = costingQuery.trim();
        if (!q) return standardCosts;
        return rankQuickSearch(
            standardCosts,
            q,
            (sc) => `${sc.id} ${sc.master?.skuId || ''} ${sc.master?.status || ''} ${sc.master?.version || ''} ${sc.totalUnitCost || 0}`,
            { limit: standardCosts.length }
        ).map((h) => h.item);
    }, [standardCosts, costingQuery, viewMode]);

    const visibleBudgetLines = useMemo(() => {
        if (viewMode !== 'BUDGET') return budgetLines;
        const q = budgetQuery.trim();
        if (!q) return budgetLines;
        return rankQuickSearch(
            budgetLines,
            q,
            (b: any) => `${b.id || ''} ${b.master?.costCenterId || b.costCenterId || ''} ${b.master?.ruleCode || b.ruleCode || ''} ${b.master?.period || b.period || ''} ${b.master?.capAmount || b.capAmount || 0} ${b.master?.currency || b.currency || ''}`,
            { limit: budgetLines.length }
        ).map((h) => h.item);
    }, [budgetLines, budgetQuery, viewMode]);

    const visibleBudgetEvaluations = useMemo(() => {
        if (viewMode !== 'BUDGET') return budgetEvaluations;
        const q = budgetQuery.trim();
        if (!q) return budgetEvaluations;
        return rankQuickSearch(
            budgetEvaluations,
            q,
            (e: any) => `${e.costCenterId || ''} ${e.ruleCode || ''} ${e.period || ''} ${e.status || ''} ${e.budgetCap || 0} ${e.usedAmount || 0}`,
            { limit: budgetEvaluations.length }
        ).map((h) => h.item);
    }, [budgetEvaluations, budgetQuery, viewMode]);

    const p2pAudit = useMemo(() => {
        const toMoney = (n: any) => Math.round(Number(n || 0) * 100) / 100;
        const poSummaries: Record<string, any> = {};
        for (const e of ledgerEntries || []) {
            if (!e || e.status !== 'COMMITTED') continue;
            const poId = sourceIdBySnapshotId[String(e.contextSnapshotId)];
            if (!poId || !String(poId).startsWith('PO-')) continue;
            if (!poSummaries[poId]) {
                poSummaries[poId] = {
                    byRule: {} as Record<string, { dr: number; cr: number }>,
                    byAccount: {} as Record<string, { dr: number; cr: number }>,
                    entries: [] as any[],
                };
            }
            const ruleCode = ruleCodeByVersionId[String(e.ruleVersionId)] || String(e.ruleVersionId);
            const account = String(e.account || 'UNKNOWN');
            const amount = Number(e.amount) || 0;
            const dir = String(e.direction || '');
            const s = poSummaries[poId];
            s.entries.push(e);
            if (!s.byRule[ruleCode]) s.byRule[ruleCode] = { dr: 0, cr: 0 };
            if (!s.byAccount[account]) s.byAccount[account] = { dr: 0, cr: 0 };
            if (dir === 'DR') {
                s.byRule[ruleCode].dr += amount;
                s.byAccount[account].dr += amount;
            } else if (dir === 'CR') {
                s.byRule[ruleCode].cr += amount;
                s.byAccount[account].cr += amount;
            }
        }

        const buildNet = (acc: { dr: number; cr: number }) => toMoney((acc?.dr || 0) - (acc?.cr || 0));
        const summaries = Object.entries(poSummaries).reduce((out: any, [poId, s]: any) => {
            const byRule = s.byRule || {};
            const byAccount = s.byAccount || {};
            const netByAccount: Record<string, number> = {};
            for (const [acc, v] of Object.entries(byAccount)) netByAccount[acc] = buildNet(v as any);
            const p2pRules = ['P2P_ACCRUAL', 'P2P_GR', 'P2P_MATCH', 'P2P_PAYMENT'];
            const ruleBalance: Record<string, number> = {};
            for (const rc of p2pRules) {
                const v = byRule[rc] || { dr: 0, cr: 0 };
                ruleBalance[rc] = toMoney((v.dr || 0) - (v.cr || 0));
            }
            out[poId] = {
                ...s,
                netByAccount,
                ruleBalance,
                expectedCoreAccounts: {
                    PO_ACCRUAL_PENDING: netByAccount['PO_ACCRUAL_PENDING'] || 0,
                    ACCOUNTS_PAYABLE_GRNI: netByAccount['ACCOUNTS_PAYABLE_GRNI'] || 0,
                    ACCOUNTS_PAYABLE_TRADE: netByAccount['ACCOUNTS_PAYABLE_TRADE'] || 0,
                    INVENTORY_RAW: netByAccount['INVENTORY_RAW'] || 0,
                    CASH_AT_BANK: netByAccount['CASH_AT_BANK'] || 0,
                },
            };
            return out;
        }, {});
        return summaries;
    }, [ledgerEntries, ruleCodeByVersionId, sourceIdBySnapshotId]);

    const p2pLifecyclePhases = useMemo(() => {
        const poId = String(p2pAuditPoId || '').trim();
        if (!poId) return [] as LifecyclePhase[];
        return buildLifecycleTimeline(poId, p2pBackendLogs || []);
    }, [p2pAuditPoId, p2pBackendLogs]);

    const findP2pRow = (poId: string) => p2pRows.find((r) => r.poId === poId) || null;

    const openInboundForPo = (poId: string, traceToken: string) => {
        if (!onNavigate) return;
        setFocusContext({ focusPoId: String(poId), focusTraceToken: String(traceToken) });
        onNavigate('inbound_ai');
    };
    const openProcurementForPo = (poId: string, traceToken: string) => {
        if (!onNavigate) return;
        setFocusContext({ focusPoId: String(poId), focusTraceToken: String(traceToken) });
        onNavigate('procurement');
    };
    const openP2pAuditForPo = (poId: string, traceToken: string) => {
        setFocusContext({ focusPoId: String(poId), focusTraceToken: String(traceToken) });
        setViewMode('P2P');
        setP2pAuditPoId(poId);
        setP2pReadSideInlinePoId(poId);
        setP2pReadSideRequestedPoId(poId);
    };
    const openLedgerForTrace = (poId: string, traceToken: string) => {
        setFocusContext({ focusPoId: String(poId), focusTraceToken: String(traceToken) });
        setViewMode('LEDGER');
        setLedgerQuery(String(traceToken || poId));
    };
    const mapP2PRuleToOriginalEventType = (ruleVersionId: string) => {
        const key = String(ruleVersionId || '').trim();
        if (!key) return '';
        return (
            {
                'P2P-PO-APPROVAL@v1': 'OrderApproved@v1',
                'P2P-GR@v1': 'GoodsReceipt@v1',
                'P2P-INVOICE@v1': 'InvoiceReceived@v1',
                'P2P-PAYMENT@v1': 'ProcurementPaymentReleased@v1',
            } as Record<string, string>
        )[key] || '';
    };
    const derivePoIdFromLedgerEntry = (entry: any) => {
        const snap = String(entry?.contextSnapshotId || '').trim();
        if (snap.startsWith('SNAP-')) return snap.slice('SNAP-'.length);
        const trace = String(entry?.traceToken || '').trim();
        const match = trace.match(/TRC-PO-([^\s]+)/);
        return match ? match[1] : '';
    };
    const openLedgerRollbackForEntry = (entry: any) => {
        const triggerEventId = String(entry?.triggerEventId || '').trim();
        if (!triggerEventId) {
            window.alert('Missing triggerEventId; cannot rollback this entry.');
            return;
        }
        const originalEventType = mapP2PRuleToOriginalEventType(String(entry?.ruleVersionId || ''));
        if (!originalEventType) {
            window.alert('Unsupported rule for rollback: ' + String(entry?.ruleVersionId || ''));
            return;
        }
        const defaultPoId = derivePoIdFromLedgerEntry(entry);
        openFormModal({
            title: 'Rollback Ledger Entry',
            subtitle: String(entry?.id || ''),
            fields: [
                {
                    name: 'poId',
                    label: 'PO ID',
                    type: 'text',
                    required: true,
                    defaultValue: defaultPoId,
                },
                {
                    name: 'reason',
                    label: 'Reason',
                    type: 'textarea',
                    required: true,
                    defaultValue: '',
                },
                {
                    name: 'amount',
                    label: 'Rollback amount',
                    type: 'number',
                    required: true,
                    defaultValue: Number(entry?.amount || 0),
                },
                {
                    name: 'qty',
                    label: 'Rollback qty',
                    type: 'number',
                    required: false,
                    defaultValue: '',
                },
                {
                    name: 'referenceId',
                    label: 'Reference',
                    type: 'text',
                    required: false,
                    defaultValue: String(entry?.id || ''),
                },
            ],
            submitLabel: 'Rollback',
            onSubmit: async (data) => {
                const poId = String(data.poId || '').trim();
                if (!poId) throw new Error('PO ID is required.');
                const reason = String(data.reason || '').trim();
                if (!reason) throw new Error('Reason is required.');
                const amountVal = Number(data.amount);
                if (!Number.isFinite(amountVal) || amountVal <= 0) throw new Error('Rollback amount must be positive.');
                const qtyVal = Number(data.qty);
                await uiAction.run({
                    label: 'ROLLBACK_LEDGER',
                    traceToken: String(entry?.traceToken || `TRC-PO-${poId}`),
                    subjectId: poId,
                    action: async () => {
                        await postP2PRollback({
                            poId,
                            triggerEventId,
                            reason,
                            actor: 'USER',
                            qty: Number.isFinite(qtyVal) ? qtyVal : undefined,
                            amount: amountVal,
                            traceToken: String(entry?.traceToken || `TRC-PO-${poId}`),
                            referenceId: String(data.referenceId || ''),
                            originalEventType,
                        });
                        return true;
                    },
                    onSuccess: async () => {
                        await refresh();
                    },
                    successMessage: 'Rollback requested.',
                });
            },
        });
    };
    const openBackendLedgerDetail = (entry: any) => {
        openNodeModal(({ close }) => {
            const ruleLabel = String(ruleCodeByVersionId[String(entry?.ruleVersionId)] || entry?.ruleVersionId || '');
            const poId = derivePoIdFromLedgerEntry(entry);
            const canRollback = Boolean(poId) && Boolean(entry?.triggerEventId) && Boolean(mapP2PRuleToOriginalEventType(entry?.ruleVersionId));
            return (
                <div className="fixed inset-0 z-[260] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-6 animate-in fade-in">
                    <Card className="max-w-2xl w-full bg-white rounded-[3rem] shadow-3xl p-8 relative border-none">
                        <button onClick={close} className="absolute top-6 right-6 text-slate-300 hover:text-slate-900 text-xl transition-all">×</button>
                        <div className="mb-6">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Ledger Entry</div>
                            <div className="text-2xl font-black text-slate-900 mt-2">{String(entry?.id || '')}</div>
                        </div>
                        <div className="grid grid-cols-2 gap-4 text-[11px] font-mono text-slate-700">
                            <div><span className="text-slate-400">Rule</span><div className="font-bold">{ruleLabel || '-'}</div></div>
                            <div><span className="text-slate-400">Account</span><div className="font-bold">{String(entry?.account || '-')}</div></div>
                            <div><span className="text-slate-400">Direction</span><div className="font-bold">{String(entry?.direction || '-')}</div></div>
                            <div><span className="text-slate-400">Amount</span><div className="font-bold">{Number(entry?.amount || 0).toLocaleString()}</div></div>
                            <div><span className="text-slate-400">Trace</span><div className="font-bold">{String(entry?.traceToken || '-')}</div></div>
                            <div><span className="text-slate-400">PO</span><div className="font-bold">{poId || '-'}</div></div>
                            <div className="col-span-2"><span className="text-slate-400">Trigger Event</span><div className="font-bold break-all">{String(entry?.triggerEventId || '-')}</div></div>
                            <div className="col-span-2"><span className="text-slate-400">Description</span><div className="font-bold break-words">{String(entry?.description || '-')}</div></div>
                        </div>
                        <div className="mt-6 flex gap-3 justify-end">
                            <Button variant="outline" className="h-10 px-5 rounded-xl font-black text-[9px] uppercase" onClick={close}>Close</Button>
                            <Button
                                className="h-10 px-5 rounded-xl font-black text-[9px] uppercase bg-slate-900 text-white"
                                disabled={!canRollback}
                                onClick={() => {
                                    close();
                                    openLedgerRollbackForEntry(entry);
                                }}
                            >
                                Rollback
                            </Button>
                        </div>
                    </Card>
                </div>
            );
        });
    };
    const openSalesForOrder = (orderId: string, traceToken: string) => {
        if (!onNavigate) return;
        setFocusContext({ focusOrderId: String(orderId), focusTraceToken: String(traceToken) });
        onNavigate('sales');
    };
    const openO2cAuditForOrder = (orderId: string, traceToken: string) => {
        setFocusContext({ focusOrderId: String(orderId), focusTraceToken: String(traceToken) });
        setViewMode('O2C');
        setO2cAuditOrderId(orderId);
    };
    const buildP2pIssueActions = (issue: string, row: P2PReconRow, traceToken: string): IssueAction[] => {
        const actions: IssueAction[] = [];
        if (issue === 'MISSING_PO_APPROVAL_OR_ACCRUAL') {
            actions.push({
                id: 'p2p:po-approval',
                label: t('ACTION_PO_APPROVAL'),
                onClick: () => openProcurementForPo(row.poId, traceToken),
            });
        }
        if (issue === 'MISSING_GR' || issue === 'MISSING_GR_POSTING') {
            actions.push({
                id: 'p2p:go-gr',
                label: t('ACTION_GO_GR'),
                onClick: () => openInboundForPo(row.poId, traceToken),
            });
        }
        if (issue === 'OVER_RECEIPT_QTY' || issue === 'OVER_RECEIPT_AMOUNT') {
            actions.push({
                id: 'p2p:over-receipt',
                label: t('ACTION_GO_GR'),
                onClick: () => openInboundForPo(row.poId, traceToken),
            });
        }
        if (issue === 'MISSING_INVOICE') {
            actions.push({
                id: 'p2p:go-invoice',
                label: t('ACTION_GO_INVOICE'),
                onClick: () => openP2pAuditForPo(row.poId, traceToken),
            });
        }
        if (issue.startsWith('NOT_MATCHED:') || issue === 'INVOICE_VS_PO_DIFF') {
            actions.push({
                id: 'p2p:check-gr',
                label: t('ACTION_GO_GR'),
                onClick: () => openInboundForPo(row.poId, traceToken),
            });
            actions.push({
                id: 'p2p:check-invoice',
                label: t('ACTION_GO_INVOICE'),
                onClick: () => openP2pAuditForPo(row.poId, traceToken),
            });
        }
        if (issue === 'MISSING_MATCH_POSTING' || issue === 'MISSING_PAYMENT_POSTING') {
            actions.push({
                id: 'p2p:go-finance',
                label: t('ACTION_GO_FINANCE'),
                onClick: () => openLedgerForTrace(row.poId, traceToken),
            });
        }
        if (issue.startsWith('BAL_')) {
            actions.push({
                id: 'p2p:ledger',
                label: t('ACTION_GO_FINANCE'),
                onClick: () => openLedgerForTrace(row.poId, traceToken),
            });
        }
        return actions;
    };
    const buildO2cIssueActions = (issue: string, row: O2CReconRow, traceToken: string): IssueAction[] => {
        const actions: IssueAction[] = [];
        if (
            issue === 'MISSING_SHIPMENT' ||
            issue === 'MISSING_WMS_OUTBOUND' ||
            issue === 'MISSING_LOT_EVIDENCE'
        ) {
            actions.push({
                id: 'o2c:go-sales',
                label: t('ACTION_GO_SALES'),
                onClick: () => openSalesForOrder(row.orderId, traceToken),
            });
        }
        if (
            issue === 'MISSING_COGS_POSTING' ||
            issue === 'COGS_MISMATCH' ||
            issue === 'MISSING_REVENUE_POSTING' ||
            issue === 'REVENUE_MISMATCH' ||
            issue === 'MISSING_PAYMENT_POSTING' ||
            issue === 'AR_NOT_CLEARED'
        ) {
            actions.push({
                id: 'o2c:go-finance',
                label: t('ACTION_GO_FINANCE'),
                onClick: () => openO2cAuditForOrder(row.orderId, traceToken),
            });
        }
        return actions;
    };

    const loadP2PBackendList = useCallback(async () => {
        setP2pBackendLoading(true);
        setP2pBackendError(null);
        try {
            const [summaries, suppliers] = await Promise.all([
                listP2PReadSideRecent(20),
                supplierRepo.findAll(),
            ]);
            const supplierMap = new Map<string, string>();
            suppliers.forEach((s) => {
                const id = String(s?.id || '').trim();
                if (!id) return;
                supplierMap.set(id, String(s?.master?.name || '').trim());
            });

            const rows = summaries.map((summary) => {
                const poAmount = readNumber(summary.amounts?.poAmount);
                const grAmount = readNumber(summary.amounts?.grAmount);
                const ivAmount = readNumber(summary.amounts?.invoiceAmount);
                const payAmount = readNumber(summary.amounts?.paymentAmount);
                const orderedQty = readNumber(summary.quantities?.orderedQty);
                const receivedQty = readNumber(summary.quantities?.receivedQty);
                const matchStatus = matchStatusFromAmounts(poAmount, orderedQty, receivedQty, grAmount, ivAmount);
                const issueList = Array.isArray(summary.issues) ? summary.issues : [];
                const hasBlockingIssues = issueList.length > 0;
                const gatedMatchStatus = hasBlockingIssues && matchStatus === 'MATCHED' ? 'BLOCKED' : matchStatus;
                const diffQuantity = receivedQty - orderedQty;
                const diffAmount = ivAmount - poAmount;
                const payableOutstanding = Math.max(0, ivAmount - payAmount);
                const supplierId = String(summary.supplierId || '').trim();
                const supplierName = supplierId ? (supplierMap.get(supplierId) || supplierId) : '-';

                return {
                    poId: summary.poId,
                    supplierName,
                    contractAmount: poAmount,
                    receivedValue: grAmount,
                    invoicedAmount: ivAmount,
                    paidAmount: payAmount,
                    matchStatus: gatedMatchStatus,
                    diffQuantity,
                    diffAmount,
                    isPayable: gatedMatchStatus === 'MATCHED' && !hasBlockingIssues && payableOutstanding > 0.0001,
                    traceToken: String(summary.traceToken || `TRC-PO-${summary.poId}`),
                } as P2PReconRow;
            });

            setP2pBackendRows(rows);
        } catch (e: any) {
            setP2pBackendError(e?.message || String(e));
        } finally {
            setP2pBackendLoading(false);
        }
    }, []);

    const loadP2PBackendRow = useCallback(async (poId: string) => {
        const pid = String(poId || '').trim();
        if (!pid) return;
        setP2pBackendLoading(true);
        setP2pBackendError(null);
        try {
            const summary = await getP2PReadSideSummary(pid);
            const traceToken = String(summary.traceToken || `TRC-PO-${pid}`);
            let logs = await listStateLogs({ traceToken, limit: 2000 });
            if (!logs.length) logs = await listStateLogs({ subjectId: pid, limit: 2000 });
            const row = buildP2PRowFromLogs(pid, traceToken, logs);
            const detail = buildP2PBackendDetail(pid, traceToken, logs, summary.issues || [], summary);
            setP2pBackendRows(prev => (prev.length ? prev : [row]));
            setP2pBackendDetail(detail);
            setP2pBackendLogs(logs || []);
        } catch (e: any) {
            setP2pBackendError(e?.message || String(e));
            setP2pBackendDetail(null);
            setP2pBackendLogs([]);
        } finally {
            setP2pBackendLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            const pid = String(p2pAuditPoId || '').trim();
            if (!pid) {
                setP2pProjection(null);
                setP2pBackendDetail(null);
                setP2pBackendLogs([]);
                return;
            }
            try {
                const proj = await buildP2PProjection(pid);
                if (!cancelled) setP2pProjection(proj);
                if (!cancelled) void loadP2PBackendRow(pid);
            } catch {
                if (!cancelled) setP2pProjection(null);
            }
        };
        void run();
        return () => { cancelled = true; };
    }, [p2pAuditPoId, loadP2PBackendRow]);

    // Read-side is queried via the standardized ReadSideInspector module (modal + audit drawer).

    const focusedTraceToken = String(getFocusContext().focusTraceToken || '').trim();
    useEffect(() => {
        if (viewMode !== 'P2P') return;
        const pid = normalizePoFromQuery(p2pQuery);
        setP2pReadSideInlinePoId(pid);
    }, [p2pQuery, viewMode]);

    useEffect(() => {
        if (viewMode !== 'P2P') return;
        void loadP2PBackendList();
    }, [viewMode, loadP2PBackendList]);

    useEffect(() => {
        if (viewMode !== 'P2P') return;
        const q = String(p2pQuery || '').trim();
        if (q.length < 2) {
            setP2pSuggestions([]);
            setP2pSuggestError(null);
            setP2pSuggestLoading(false);
            return;
        }

        let cancelled = false;
        const t = window.setTimeout(async () => {
            setP2pSuggestLoading(true);
            setP2pSuggestError(null);
            try {
                const items = await searchP2PReadSide(q, 10);
                if (!cancelled) setP2pSuggestions(items);
            } catch (e: any) {
                if (!cancelled) {
                    setP2pSuggestions([]);
                    setP2pSuggestError(e?.message || String(e));
                }
            } finally {
                if (!cancelled) setP2pSuggestLoading(false);
            }
        }, 250);

        return () => {
            cancelled = true;
            window.clearTimeout(t);
        };
    }, [p2pQuery, viewMode]);

    const refreshCostVariance = async () => {
        const [invs, mos] = await Promise.all([
            inventoryRepo.findAll(),
            productionRepo.findAll()
        ]);
        
        const varianceData = standardCosts.map(sc => {
            const mo = mos.find(m => m.master.skuId === sc.master.skuId);
            const inv = invs.find(i => i.id === sc.master.skuId);
            const standard = sc.totalUnitCost;
            const actual = mo ? (mo.finance.accumulatedMaterialCost + mo.finance.accumulatedLaborCost + mo.finance.overheadAllocated) / Math.max(1, mo.master.completedQty) : 0;
            const variance = actual - standard;
            const variancePct = standard > 0 ? (variance / standard) * 100 : 0;
            
            return {
                skuId: sc.master.skuId,
                skuName: inv?.master.name || sc.master.skuId,
                standardCost: standard,
                actualCost: actual || standard,
                variance,
                variancePct
            };
        }).filter(v => v.actualCost > 0);
        
        setCostVarianceData(varianceData);
    };
    
    const refreshBudgetEvaluations = async () => {
        const agg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        const now = new Date();
        const evaluations: BudgetEvaluation[] = [];
        
        for (const line of budgetLines) {
            const evalResult = await budgetService.evaluate({
                fiscalYear: 'FY2024',
                costCenterId: line.costCenterId,
                ruleCode: line.ruleCode,
                when: now,
                amount: 0
            });
            evaluations.push(evalResult);
        }
        
        setBudgetEvaluations(evaluations);
    };

    const refreshO2CAlignment = async () => {
        setO2cError(null);
        try {
            const rows = await financeCausalService.getO2CReconciliation();
            setO2cRows(rows);
            if (rows.length === 0) {
                setO2cCheck(null);
                setO2cError('No sales orders found in current session.');
                return;
            }

            const preferredId = String(o2cAuditOrderId || '').trim();
            const preferred =
                (preferredId ? rows.find(r => r.orderId === preferredId) : null) ||
                rows.find(r => r.hasShipment) ||
                rows[0];

            setO2cAuditOrderId(preferred.orderId);

            const delta = Number(preferred.wmsOutboundCost) - Number(preferred.postedCogs);
            const passed = Math.abs(delta) < 1e-6 && preferred.wmsOutboundCost > 0;
            setO2cCheck({
                orderId: preferred.orderId,
                traceToken: preferred.traceToken,
                totalAmount: preferred.totalAmount,
                wmsOutboundCost: preferred.wmsOutboundCost,
                postedCogs: preferred.postedCogs,
                delta,
                passed,
                shipLogId: preferred.shipLogId || '-',
                shippedAt: preferred.shippedAtIso ? new Date(preferred.shippedAtIso) : new Date(),
            });

            const docs = await financeCausalService.getO2CDocumentView(preferred.orderId);
            setO2cDocView(docs);
            const anchor = await financeCausalService.getO2CAuditAnchor(preferred.orderId);
            setO2cAnchor(anchor);
        } catch (e: any) {
            setO2cCheck(null);
            setO2cError(e?.message || 'Failed to compute O2C alignment.');
        }
    };

    const runIntegratedFlow = useCallback(async () => {
        if (runnerRunning) return;
        setRunnerError(null);
        setRunnerCreatedTicketIds([]);
        setRunnerCloseO2c({ ok: false, error: null, issues: [] });
        setRunnerCloseP2p({ ok: false, error: null, issues: [] });
        setRunnerO2cDocs([]);
        setRunnerP2pDocs([]);
        setRunnerRunning(true);
        try {
            const beforeAgg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
            const beforeBal = ledgerBalanceByAccount(beforeAgg.ledger || []);

            const res = await flowRunnerService.runFullFlow(runnerConfig);
            setRunnerLast(res);

            // Refresh finance views (ledger + reconciliations) after the flow.
            await refresh();
            await refreshO2CAlignment();

            const afterAgg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
            const afterBal = ledgerBalanceByAccount(afterAgg.ledger || []);
            const accounts = Array.from(new Set([...Object.keys(beforeBal), ...Object.keys(afterBal)])).sort();
            const delta = accounts.map((account) => {
                const before = Number(beforeBal[account] || 0);
                const after = Number(afterBal[account] || 0);
                return { account, before, after, delta: after - before };
            });
            setRunnerLedgerDelta(delta.filter((d) => Math.abs(d.delta) > 1e-9));

            // --- B: attempt financial close for O2C + P2P, then show outcomes + doc chains.
            const closeTrace = String(res.traces.superTraceToken || '').trim();
            const closeOutcome = await financeCloseService.closeIntegrated({
                soId: res.entities.soId,
                poId: res.entities.poId,
                traceToken: closeTrace,
            });
            setRunnerCloseO2c(closeOutcome.o2c);
            setRunnerCloseP2p(closeOutcome.p2p);
            setRunnerCreatedTicketIds(closeOutcome.createdTicketIds);

            // Document chains (evidence)
            try {
                const o2cDocs = await financeCausalService.getO2CDocumentView(res.entities.soId);
                setRunnerO2cDocs(o2cDocs);
            } catch {
                // ignore
            }
            try {
                const p2pProj = await buildP2PProjection(res.entities.poId);
                setRunnerP2pDocs(p2pProj?.docs || []);
            } catch {
                // ignore
            }
        } catch (e: any) {
            setRunnerError(String(e?.message || e || 'Run failed.'));
        } finally {
            setRunnerRunning(false);
        }
    }, [
        financeCloseService,
        refresh,
        refreshO2CAlignment,
        runnerConfig,
        runnerRunning,
    ]);

    const exportSessionSnapshot = async () => {
        const history = causalEngine.getFullHistory();
        const finAgg = await financeRepo.getFiscalPeriod('FY2024-LIVE');
        const invAggs = await inventoryRepo.findAll();
        downloadJsonFile(`nexus-snapshot-${Date.now()}.json`, {
            exportedAt: new Date(),
            o2cCheck,
            history,
            finance: {
                periodId: finAgg.periodId,
                ledger: finAgg.ledger,
                tickets: finAgg.tickets,
                snapshots: finAgg.snapshots,
                rules: finAgg.rules,
            },
            inventory: invAggs.map(a => ({
                id: a.id,
                master: a.master,
                stocks: a.stocks,
                extension: a.extension,
                movements: a.movements,
            })),
        });
    };

    const refreshWipAlignment = async () => {
        setWipError(null);
        try {
            const history = causalEngine.getFullHistory();
            const lastProcAny = [...history].reverse().find(h => h.eventType === 'ProcessCompleted@v1');
            const lastMatAny = [...history].reverse().find(h => h.eventType === 'MaterialsIssuedToMo@v1');
            const lastPutawayAny = [...history].reverse().find(h =>
                h.eventType === 'PhysicalStockAdjusted@v1' &&
                typeof h.decisionOutput?.reason === 'string' &&
                h.decisionOutput.reason.includes('Putaway from') &&
                String(h.decisionOutput?.referenceId || '').startsWith('MO-')
            );

            const moId =
                (lastProcAny?.subjectId) ||
                (lastMatAny?.subjectId) ||
                (lastPutawayAny?.decisionOutput?.referenceId as string | undefined);

            const traceToken =
                (lastProcAny?.traceToken) ||
                (lastMatAny?.traceToken) ||
                (lastPutawayAny?.traceToken);

            if (!moId || !String(moId).startsWith('MO-')) {
                setWipCheck(null);
                setWipProjection(null);
                setWipError('No WIP events found in current session. Run production completion (ProcessCompleted) or use WIP self-test.');
                return;
            }

            const p = await buildWipProjection(String(moId));
            if (!p) {
                setWipCheck(null);
                setWipProjection(null);
                setWipError(`MO not found for WIP projection: ${String(moId)}`);
                return;
            }
            setWipProjection(p);
            setWipCheck({
                moId: p.key.id,
                traceToken: p.traceToken,
                materialIssued: p.metrics.materialIssued,
                laborApplied: p.metrics.laborApplied,
                overheadApplied: p.metrics.overheadApplied,
                fgPutawayValue: p.metrics.fgPutawayValue,
                wipDebits: p.metrics.wipDebits,
                wipCredits: p.metrics.wipCredits,
                delta: p.metrics.delta,
                passed: p.isClosed,
            });
        } catch (e: any) {
            setWipCheck(null);
            setWipProjection(null);
            setWipError(e?.message || 'Failed to compute WIP alignment.');
        }
    };

    const runWipSelfTest = async () => {
        setWipError(null);
        try {
            const invAggs = await inventoryRepo.findAll();
            const existingSkuIds = new Set(invAggs.map(i => i.id));
            const mos = await productionRepo.findAll();
            const mo =
                mos.find(m => existingSkuIds.has(m.master.skuId)) ||
                mos[0];
            if (!mo) throw new Error('No MO found.');

            // Issue materials + complete & putaway to generate WIP pulses.
            await productionService.issueMaterials(mo.id);
            const remaining = Math.max(1, Math.floor(Number(mo.master.plannedQty || 0) - Number(mo.master.completedQty || 0)));
            await productionService.completeOperation(mo.id, mo.assignedWorkerId || 'EMP-000', mo.assignedMachineId || 'M1-SEW-01', remaining);
            await productionService.confirmPutaway(mo.id);

            await refresh();
            await refreshWipAlignment();
        } catch (e: any) {
            setWipCheck(null);
            setWipError(e?.message || 'WIP self-test failed.');
        }
    };

    const refreshWipPolicy = async () => {
        const p = await wipAllocationPolicyService.getPolicy();
        setWipPolicy(p);
        setWipPolicyDraft({
            versionLabel: p.version,
            pieceRateEASY: p.pieceRateCny.EASY,
            pieceRateNORMAL: p.pieceRateCny.NORMAL,
            pieceRateCOMPLEX: p.pieceRateCny.COMPLEX,
            ohBaseEASY: p.overheadBaseRateOnLabor.EASY,
            ohBaseNORMAL: p.overheadBaseRateOnLabor.NORMAL,
            ohBaseCOMPLEX: p.overheadBaseRateOnLabor.COMPLEX,
            factorCUT: p.assetFactor.CUT,
            factorSEW: p.assetFactor.SEW,
            factorOTHER: p.assetFactor.OTHER,
        });
    };

    const saveWipPolicy = async () => {
        if (!wipPolicyDraft) return;
        setWipPolicySaving(true);
        try {
            const next = await wipAllocationPolicyService.updatePolicy({
                versionLabel: String(wipPolicyDraft.versionLabel || '').trim(),
                pieceRateCny: {
                    EASY: Number(wipPolicyDraft.pieceRateEASY),
                    NORMAL: Number(wipPolicyDraft.pieceRateNORMAL),
                    COMPLEX: Number(wipPolicyDraft.pieceRateCOMPLEX),
                },
                overheadBaseRateOnLabor: {
                    EASY: Number(wipPolicyDraft.ohBaseEASY),
                    NORMAL: Number(wipPolicyDraft.ohBaseNORMAL),
                    COMPLEX: Number(wipPolicyDraft.ohBaseCOMPLEX),
                },
                assetFactor: {
                    CUT: Number(wipPolicyDraft.factorCUT),
                    SEW: Number(wipPolicyDraft.factorSEW),
                    OTHER: Number(wipPolicyDraft.factorOTHER),
                },
            });
            setWipPolicy(next);
        } finally {
            setWipPolicySaving(false);
        }
    };

    useEffect(() => { 
        refresh(); 
        const t = setInterval(refresh, 15000); 
        return () => clearInterval(t); 
    }, []);

    useEffect(() => {
        mdmService.listTaxCodes().then((codes) => {
            setTaxCodes(
                codes
                    .filter((c: any) => Boolean(c?.isActive))
                    .map((c: any) => ({ id: String(c.id), code: String(c.code), name: String(c.name), rate: Number(c.rate) }))
            );
        }).catch(() => {});
    }, []);

    const refreshComplianceForOrder = useCallback(async (orderId: string, traceToken: string) => {
        const [drafts, approvals] = await Promise.all([
            financeComplianceService.listVatDrafts({ orderId, traceToken }),
            financeComplianceService.listApprovals({ traceToken }),
        ]);
        setVatDrafts(drafts);
        setVatApprovals(approvals);
    }, []);

    const handleOpenDetail = async (poId: string) => {
        const schema = await viewSchemaAssembler.assembleProcurementSchema(poId);
        setActiveSchema(schema);
    };

    const handleOpenLedgerDetail = async (entryId: string) => {
        const schema = await viewSchemaAssembler.assembleLedgerEntrySchema(entryId);
        setActiveSchema(schema);
    };

    const handleOpenTicketDetail = async (ticketId: string) => {
        const schema = await viewSchemaAssembler.assembleGovernanceTicketSchema(ticketId);
        setActiveSchema(schema);
    };

    const handleReleasePayment = async (poId: string) => {
        if (!window.confirm('Confirm release payment for PO: ' + poId + '.\\nThis triggers bank prepayment entries.')) return;
        await financeService.releasePayment(poId);
        refresh();
    };

    // runP2PSelfTest removed from UI

    return (
        <div className="space-y-10 animate-in fade-in pb-40">
            {/* Note: P2P invoice/payment dialogs are opened via global ModalProvider (single instance). */}
            {activeSchema && (
                <GenericFormEngine 
                    schema={activeSchema} 
                    onClose={() => setActiveSchema(null)} 
                    onSuccess={refresh}
                />
            )}

            <header className="flex justify-between items-end px-4">
    <div>
        <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase italic leading-none underline decoration-indigo-600 decoration-8 underline-offset-8">Causal Finance Hub</h1>
        <p className="text-slate-400 mt-6 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-600 pl-6 italic">Causal Financial Hub v72.5</p>
    </div>
    <div className="flex gap-1 p-1.5 bg-slate-100 rounded-3xl shadow-inner scale-90 overflow-x-auto">
        {showDevRunner && (
            <button
                onClick={() => setViewMode('RUN')}
                className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'RUN' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}
            >
                Run
            </button>
        )}
        <button onClick={() => setViewMode('PNL')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'PNL' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>PNL</button>
        <button onClick={() => setViewMode('INV')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'INV' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>Inventory</button>
        <button onClick={() => setViewMode('P2P')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'P2P' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>P2P</button>
        <button onClick={() => { setViewMode('O2C'); refreshO2CAlignment(); }} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'O2C' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>O2C</button>
        <button onClick={() => { setViewMode('WIP'); refreshWipAlignment(); }} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'WIP' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>WIP</button>
        <button onClick={() => setViewMode('GOV')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'GOV' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>Governance</button>
        <button onClick={() => setViewMode('LEDGER')} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'LEDGER' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>Ledger</button>
        <button onClick={() => { setViewMode('COSTING'); refresh(); }} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'COSTING' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>Costing</button>
        <button onClick={() => { setViewMode('BUDGET'); refresh(); refreshBudgetEvaluations(); }} className={`px-6 py-3 text-[10px] font-black rounded-2xl transition-all ${viewMode === 'BUDGET' ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-500'}`}>Budget</button>
    </div>
</header>

            <main>
                {(viewMode === 'O2C' || viewMode === 'LEDGER' || viewMode === 'GOV') && (
                    <Card className="p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                        <div className="grid grid-cols-12 gap-4 items-end">
                            <div className="col-span-12 md:col-span-8">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                    {viewMode === 'O2C' ? t('SEARCH_O2C') : viewMode === 'LEDGER' ? t('SEARCH_LEDGER') : t('SEARCH_GOV')}
                                </div>
                                <SearchInput
                                    value={viewMode === 'O2C' ? o2cQuery : viewMode === 'LEDGER' ? ledgerQuery : govQuery}
                                    onChange={(e) => {
                                        const next = String((e.target as any).value || '');
                                        if (viewMode === 'O2C') setO2cQuery(next);
                                        else if (viewMode === 'LEDGER') setLedgerQuery(next);
                                        else setGovQuery(next);
                                    }}
                                    className="mt-2"
                                    placeholder={
                                        viewMode === 'O2C'
                                            ? 'Search orderId / customer / trace / amount'
                                            : viewMode === 'LEDGER'
                                                ? 'Search entryId / account / trace / amount'
                                            : 'Search ticketId / status / trigger / text'
                                    }
                                />
                            </div>
                            <div className="col-span-12 md:col-span-4 flex items-center justify-end">
                                <Button
                                    variant="ghost"
                                    className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase"
                                    onClick={() => {
                                        if (viewMode === 'O2C') setO2cQuery('');
                                        else if (viewMode === 'LEDGER') setLedgerQuery('');
                                        else setGovQuery('');
                                    }}
                                    disabled={!(viewMode === 'O2C' ? o2cQuery.trim() : viewMode === 'LEDGER' ? ledgerQuery.trim() : govQuery.trim())}
                                >
                                    Clear
                                </Button>
                            </div>
                        </div>
                    </Card>
                )}
                {/* 0. ?(RUN) */}
                {showDevRunner && viewMode === 'RUN' && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2">
                        <Card className="p-8 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                            <div className="flex items-start justify-between gap-8">
                                <div>
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RUN_TITLE}</div>
                                    <div className="mt-2 text-2xl font-black text-slate-900">{UI_TEXT.RUN_SUBTITLE}</div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="ghost"
                                        className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase"
                                        onClick={() => refreshRunnerOptions()}
                                        disabled={runnerRunning}
                                    >
                                        Refresh masters
                                    </Button>
                                    <Button
                                        className="h-10 px-5 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                        onClick={runIntegratedFlow}
                                        disabled={runnerRunning}
                                    >
                                        {runnerRunning ? UI_TEXT.RUN_RUNNING : UI_TEXT.RUN_BUTTON}
                                    </Button>
                                </div>
                            </div>

                            {runnerError && (
                                <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-mono text-rose-800 break-words">
                                    {runnerError}
                                </div>
                            )}

                            <div className="mt-8 grid grid-cols-12 gap-4">
                                <div className="col-span-12 lg:col-span-6">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RUN_CONFIG}</div>
                                    <div className="mt-3 grid grid-cols-12 gap-3">
                                        <div className="col-span-12 md:col-span-6">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Supplier</div>
                                            <select
                                                value={runnerConfig.supplierId}
                                                onChange={(e) => setRunnerConfig((p) => ({ ...p, supplierId: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                            >
                                                {runnerSupplierOptions.map((o) => (
                                                    <option key={o.value} value={o.value}>
                                                        {o.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="col-span-12 md:col-span-6">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Customer</div>
                                            <select
                                                value={runnerConfig.customerId}
                                                onChange={(e) => setRunnerConfig((p) => ({ ...p, customerId: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                            >
                                                {runnerCustomerOptions.map((o) => (
                                                    <option key={o.value} value={o.value}>
                                                        {o.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="col-span-12 md:col-span-6">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Material SKU (P2P)</div>
                                            <select
                                                value={runnerConfig.materialSkuId}
                                                onChange={(e) => setRunnerConfig((p) => ({ ...p, materialSkuId: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                            >
                                                {runnerMaterialSkuOptions.map((o) => (
                                                    <option key={o.value} value={o.value}>
                                                        {o.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="col-span-12 md:col-span-6">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Product SKU (O2C)</div>
                                            <select
                                                value={runnerConfig.productSkuId}
                                                onChange={(e) => setRunnerConfig((p) => ({ ...p, productSkuId: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                            >
                                                {runnerProductSkuOptions.map((o) => (
                                                    <option key={o.value} value={o.value}>
                                                        {o.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="col-span-6 md:col-span-3">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">PO Qty</div>
                                            <input
                                                type="number"
                                                min={1}
                                                step={1}
                                                value={runnerConfig.poQty}
                                                onChange={(e) => setRunnerConfig((p) => ({ ...p, poQty: Math.max(1, Math.floor(Number(e.target.value || 1))) }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                            />
                                        </div>
                                        <div className="col-span-6 md:col-span-3">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">ETA Days</div>
                                            <input
                                                type="number"
                                                min={1}
                                                step={1}
                                                value={runnerConfig.etaDays}
                                                onChange={(e) => setRunnerConfig((p) => ({ ...p, etaDays: Math.max(1, Math.floor(Number(e.target.value || 1))) }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                            />
                                        </div>
                                        <div className="col-span-6 md:col-span-3">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">SO Qty</div>
                                            <input
                                                type="number"
                                                min={1}
                                                step={1}
                                                value={runnerConfig.soQty}
                                                onChange={(e) => setRunnerConfig((p) => ({ ...p, soQty: Math.max(1, Math.floor(Number(e.target.value || 1))) }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                            />
                                        </div>
                                        <div className="col-span-6 md:col-span-3">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">SO Amount</div>
                                            <input
                                                type="number"
                                                min={1}
                                                step={1}
                                                value={runnerConfig.soAmount}
                                                onChange={(e) => setRunnerConfig((p) => ({ ...p, soAmount: Math.max(1, Math.floor(Number(e.target.value || 1))) }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="col-span-12 lg:col-span-6">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RUN_LAST}</div>
                                    {!runnerLast && <div className="mt-3 text-xs font-mono text-slate-500">No run yet.</div>}
                                    {runnerLast && (
                                        <div className="mt-3 space-y-3">
                                            <Card className="p-5 rounded-[2rem] bg-white border border-slate-100">
                                                <div className="flex items-start justify-between gap-4">
                                                    <div className="min-w-0">
                                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Trace</div>
                                                        <div className="mt-1 text-xs font-mono text-slate-800 break-words">{runnerLast.traces.superTraceToken}</div>
                                                        <div className="mt-3 text-[9px] font-black text-slate-400 uppercase tracking-widest">Entities</div>
                                                        <div className="mt-1 text-xs font-mono text-slate-800 break-words">
                                                            SO: {runnerLast.entities.soId} ?PO: {runnerLast.entities.poId} ?MO: {runnerLast.entities.moIds.join(', ')}
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-col gap-2 shrink-0">
                                                        <Button
                                                            variant="outline"
                                                            className="h-9 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                            onClick={() => {
                                                                setViewMode('O2C');
                                                                setO2cQuery(runnerLast.entities.soId);
                                                                refreshO2CAlignment();
                                                            }}
                                                        >
                                                            Open O2C
                                                        </Button>
                                                        <Button
                                                            variant="outline"
                                                            className="h-9 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                            onClick={() => {
                                                                setViewMode('P2P');
                                                                setP2pQuery(runnerLast.entities.poId);
                                                            }}
                                                        >
                                                            Open P2P
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            className="h-9 px-4 rounded-2xl text-[10px] font-black uppercase"
                                                            onClick={() => downloadJsonFile(`finance-run-${runnerLast.runId}.json`, runnerLast)}
                                                        >
                                                            Export JSON
                                                        </Button>
                                                    </div>
                                                </div>
                                            </Card>

                                            <Card className="p-5 rounded-[2rem] bg-white border border-slate-100">
                                                <div className="flex items-start justify-between gap-4">
                                                    <div>
                                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RUN_CLOSE_TITLE}</div>
                                                        <div className="mt-1 text-[11px] font-mono text-slate-600">{UI_TEXT.RUN_CLOSE_SUBTITLE}</div>
                                                    </div>
                                                    {runnerCreatedTicketIds.length > 0 && (
                                                        <div className="text-right">
                                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RUN_OPEN_TICKETS}</div>
                                                            <div className="mt-1 text-xs font-mono text-slate-800">{runnerCreatedTicketIds.join(', ')}</div>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="mt-4 grid grid-cols-12 gap-4">
                                                    <div className="col-span-12 md:col-span-6">
                                                        <div className="p-4 rounded-2xl border border-slate-100 bg-slate-50">
                                                            <div className="flex items-center justify-between gap-3">
                                                                <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">O2C</div>
                                                                <div className={`text-[10px] font-black uppercase tracking-widest ${runnerCloseO2c.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                                    {runnerCloseO2c.ok ? UI_TEXT.RUN_CLOSE_OK : UI_TEXT.RUN_CLOSE_FAIL}
                                                                </div>
                                                            </div>
                                                            {runnerCloseO2c.error && (
                                                                <div className="mt-2 text-xs font-mono text-rose-700 break-words">{runnerCloseO2c.error}</div>
                                                            )}
                                                            {runnerCloseO2c.issues.length > 0 && (
                                                                <div className="mt-2 text-[10px] font-mono text-slate-600 break-words">
                                                                    {t('ISSUES')}: {runnerCloseO2c.issues.join(', ')}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="col-span-12 md:col-span-6">
                                                        <div className="p-4 rounded-2xl border border-slate-100 bg-slate-50">
                                                            <div className="flex items-center justify-between gap-3">
                                                                <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">P2P</div>
                                                                <div className={`text-[10px] font-black uppercase tracking-widest ${runnerCloseP2p.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                                    {runnerCloseP2p.ok ? UI_TEXT.RUN_CLOSE_OK : UI_TEXT.RUN_CLOSE_FAIL}
                                                                </div>
                                                            </div>
                                                            {runnerCloseP2p.error && (
                                                                <div className="mt-2 text-xs font-mono text-rose-700 break-words">{runnerCloseP2p.error}</div>
                                                            )}
                                                            {runnerCloseP2p.issues.length > 0 && (
                                                                <div className="mt-2 text-[10px] font-mono text-slate-600 break-words">
                                                                    {t('ISSUES')}: {runnerCloseP2p.issues.join(', ')}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="mt-5">
                                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.RUN_DOC_CHAIN}</div>
                                                    <div className="mt-3 grid grid-cols-12 gap-4">
                                                        <div className="col-span-12 md:col-span-6">
                                                            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">O2C</div>
                                                            {runnerO2cDocs.length === 0 ? (
                                                                <div className="mt-2 text-xs font-mono text-slate-500">No docs.</div>
                                                            ) : (
                                                                <div className="mt-2 space-y-2">
                                                                    {runnerO2cDocs.map((d) => (
                                                                        <div key={`${d.docType}:${d.docId}`} className="p-3 rounded-2xl border border-slate-100 bg-white">
                                                                            <div className="flex items-center justify-between gap-3">
                                                                                <div className="text-[10px] font-black text-slate-900">{d.docType}</div>
                                                                                <div className="text-[10px] font-black text-slate-500">{d.status}</div>
                                                                            </div>
                                                                            <div className="mt-1 text-xs font-mono text-slate-600 break-words">{d.docId}</div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        <div className="col-span-12 md:col-span-6">
                                                            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">P2P</div>
                                                            {runnerP2pDocs.length === 0 ? (
                                                                <div className="mt-2 text-xs font-mono text-slate-500">No docs.</div>
                                                            ) : (
                                                                <div className="mt-2 space-y-2">
                                                                    {runnerP2pDocs.map((d: any) => (
                                                                        <div key={`${String(d.docType)}:${String(d.docId)}`} className="p-3 rounded-2xl border border-slate-100 bg-white">
                                                                            <div className="flex items-center justify-between gap-3">
                                                                                <div className="text-[10px] font-black text-slate-900">{String(d.docType)}</div>
                                                                                <div className="text-[10px] font-black text-slate-500">{String(d.status)}</div>
                                                                            </div>
                                                                            <div className="mt-1 text-xs font-mono text-slate-600 break-words">{String(d.docId)}</div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </Card>

                                            <Card className="p-5 rounded-[2rem] bg-white border border-slate-100">
                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Ledger delta</div>
                                                {runnerLedgerDelta.length === 0 ? (
                                                    <div className="mt-2 text-xs font-mono text-slate-500">No delta captured.</div>
                                                ) : (
                                                    <div className="mt-3 overflow-x-auto">
                                                        <table className="min-w-[680px] w-full text-xs">
                                                            <thead>
                                                                <tr className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                                                    <th className="text-left py-2 pr-3">Account</th>
                                                                    <th className="text-right py-2 px-3">Before</th>
                                                                    <th className="text-right py-2 px-3">After</th>
                                                                    <th className="text-right py-2 pl-3">Delta</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {runnerLedgerDelta.slice(0, 18).map((r) => (
                                                                    <tr key={r.account} className="border-t border-slate-100">
                                                                        <td className="py-2 pr-3 font-mono text-slate-800">{r.account}</td>
                                                                        <td className="py-2 px-3 text-right font-mono text-slate-700">{Math.round(r.before * 100) / 100}</td>
                                                                        <td className="py-2 px-3 text-right font-mono text-slate-700">{Math.round(r.after * 100) / 100}</td>
                                                                        <td className={`py-2 pl-3 text-right font-mono ${r.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                                            {Math.round(r.delta * 100) / 100}
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                        {runnerLedgerDelta.length > 18 && (
                                                            <div className="mt-2 text-[10px] font-mono text-slate-400">
                                                                Showing first 18 rows. Export JSON for full details.
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </Card>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </Card>
                    </div>
                )}
                {/* 1.  (PNL) */}
                {viewMode === 'PNL' && ccc && (
                    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2">
                        <div className="grid grid-cols-4 gap-6">
                            <Card className="p-8 bg-slate-900 text-white rounded-[2.5rem] border-none flex flex-col justify-between h-44 shadow-2xl">
                                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest"> (CCC)</div>
                                <div className="text-5xl font-black italic text-indigo-400">{ccc.ccc}<span className="text-sm ml-2">Days</span></div>
                                <div className="text-[9px] font-bold text-slate-500 uppercase">Cash Flow Latency</div>
                            </Card>
                            <Card className="p-8 bg-white rounded-[2.5rem] flex flex-col justify-between h-44 shadow-xl border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest"> (DIO)</div>
                                <div className="text-5xl font-black text-slate-900 italic">{ccc.dio}</div>
                                <div className="text-[9px] font-bold text-slate-400 uppercase">Inventory Velocity</div>
                            </Card>
                            <Card className="p-8 bg-white rounded-[2.5rem] flex flex-col justify-between h-44 shadow-xl border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest"> (DSO)</div>
                                <div className="text-5xl font-black text-emerald-600 italic">{ccc.dso}</div>
                                <div className="text-[9px] font-bold text-slate-400 uppercase">Collection Speed</div>
                            </Card>
                            <Card className="p-8 bg-white rounded-[2.5rem] flex flex-col justify-between h-44 shadow-xl border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest"> (DPO)</div>
                                <div className="text-5xl font-black text-slate-900 italic">{ccc.dpo}</div>
                                <div className="text-[9px] font-bold text-slate-400 uppercase">Supplier Leverage</div>
                            </Card>
                        </div>
                        <AIInsightBadge text="CFO | CCC | DSO | O2C snapshot" />
                    </div>
                )}

                {/* 2.  (INV) */}
                {viewMode === 'INV' && invValuation && (
                    <Card className="p-12 bg-white rounded-[3.5rem] shadow-3xl border-none animate-in fade-in">
                        <div className="flex justify-between items-start mb-12">
                            <div>
                                <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter"> (PHYSICAL INVENTORY)</h3>
                                <p className="text-[10px] text-slate-400 font-bold uppercase mt-2"> VS  </p>
                            </div>
                            <div className="text-right">
                                <div className="text-[10px] font-black text-slate-400 uppercase mb-2"></div>
                                <div className="text-5xl font-black text-slate-900 italic">{invValuation.totalValue.toLocaleString()}</div>
                            </div>
                        </div>
                        <div className="space-y-10">
                            {invValuation.categories.map((cat, i) => (
                                <div key={i} className="group">
                                    <div className="flex justify-between items-end mb-4">
                                        <div className="flex items-center gap-4">
                                            <span className="text-lg font-black text-slate-800">{cat.label}</span>
                                            <Badge status={`${cat.count} SKUS`} size="sm" />
                                        </div>
                                        <div className="text-xl font-black text-slate-900 italic">{cat.value.toLocaleString()}</div>
                                    </div>
                                    <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                                        <div className="h-full transition-all duration-1000" style={{ width: `${(cat.value/invValuation.totalValue)*100}%`, backgroundColor: cat.color }}></div>
                                    </div>
                                </div>
                            ))}
                        </div>
                        {invValuation.reconciliationStatus === 'DRIFT' && (
                            <div className="mt-12 p-6 bg-rose-50 border border-rose-100 rounded-[2rem] flex items-center justify-between">
                                <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 rounded-full bg-rose-500 text-white flex items-center justify-center font-black">!</div>
                                    <span className="text-xs font-black text-rose-700 uppercase">{invValuation.ledgerVariance.toLocaleString()}</span>
                                </div>
                                <Button variant="danger" className="h-10 px-6 text-[9px] rounded-xl font-black"></Button>
                            </div>
                        )}
                    </Card>
                )}

                {/* 2.5 O2C alignment check (O2C) */}
                {viewMode === 'O2C' && (
                    <Card className="p-12 bg-white rounded-[3.5rem] shadow-3xl border-none animate-in fade-in">
                        <div className="flex justify-between items-start mb-10">
                            <div>
                                <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">{t('O2C_TITLE')}</h3>
                                <p className="text-[10px] text-slate-400 font-bold uppercase mt-2">WMS outbound cost vs GL COGS (in-memory session)</p>
                            </div>
                            <div className="flex gap-2">
                                <Button variant="outline" className="h-12 px-8 rounded-2xl font-black text-[10px] uppercase bg-white" onClick={refreshO2CAlignment}>
                                    Refresh
                                </Button>
                                <Button className="h-12 px-8 rounded-2xl font-black text-[10px] uppercase bg-slate-900 text-white shadow-lg" onClick={exportSessionSnapshot}>
                                    Export Snapshot
                                </Button>
                            </div>
                        </div>

                        <UiActionBanner status={uiAction.status} error={uiAction.error} info={uiAction.info} />

                        {o2cError && (
                            <div className="p-6 rounded-[2rem] border bg-rose-50 border-rose-200 text-rose-700 text-xs font-mono break-words">
                                {o2cError}
                            </div>
                        )}

                        {o2cCheck && (
                            <div className="space-y-8">
                                <div className="grid grid-cols-4 gap-6">
                                    <Card className="p-8 rounded-[2.5rem] border-slate-100 shadow-xl h-40 flex flex-col justify-between">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_CARD_ORDER')}</div>
                                        <div className="text-xl font-black text-slate-900">{o2cCheck.orderId}</div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase truncate">TRACE: {o2cCheck.traceToken}</div>
                                    </Card>
                                    <Card className="p-8 rounded-[2.5rem] border-slate-100 shadow-xl h-40 flex flex-col justify-between">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_WMS_OUTBOUND_COST')}</div>
                                        <div className="text-4xl font-black italic text-indigo-600">{o2cCheck.wmsOutboundCost.toLocaleString()}</div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase">From OUTBOUND_SO movements</div>
                                    </Card>
                                    <Card className="p-8 rounded-[2.5rem] border-slate-100 shadow-xl h-40 flex flex-col justify-between">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_POSTED_COGS')}</div>
                                        <div className="text-4xl font-black italic text-slate-900">{o2cCheck.postedCogs.toLocaleString()}</div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase">Rule: O2C_FULFILL (DR only)</div>
                                    </Card>
                                    <Card className={`p-8 rounded-[2.5rem] border-slate-100 shadow-xl h-40 flex flex-col justify-between ${o2cCheck.passed ? 'bg-emerald-50' : 'bg-rose-50'}`}>
                                        <div className={`text-[10px] font-black uppercase tracking-widest ${o2cCheck.passed ? 'text-emerald-700' : 'text-rose-700'}`}>{t('O2C_DELTA')}</div>
                                        <div className={`text-4xl font-black italic ${o2cCheck.passed ? 'text-emerald-600' : 'text-rose-600'}`}>{o2cCheck.delta.toLocaleString()}</div>
                                        <div className={`text-[9px] font-bold uppercase ${o2cCheck.passed ? 'text-emerald-700' : 'text-rose-700'}`}>{o2cCheck.passed ? t('O2C_PASS') : t('O2C_FAIL')}</div>
                                    </Card>
                                </div>

                                <div className="grid grid-cols-12 gap-6">
                                    <Card className="col-span-12 lg:col-span-5 p-0 overflow-hidden border-none shadow-xl rounded-[3rem]">
                                        <div className="px-8 py-6 bg-slate-950 text-white/60 flex items-center justify-between">
                                            <div className="text-[10px] font-black uppercase tracking-widest">{t('ORDERS')}</div>
                                            <Badge status={`${visibleO2cRows.length} rows`} size="sm" />
                                        </div>
                                        <div className="max-h-[520px] overflow-auto custom-scrollbar divide-y divide-slate-100">
                                            {visibleO2cRows.map(r => (
                                                <button
                                                    key={r.orderId}
                                                    type="button"
                                                    onClick={() => { setO2cAuditOrderId(r.orderId); }}
                                                    className={`w-full text-left px-8 py-5 hover:bg-slate-50 transition-colors ${
                                                        o2cAuditOrderId === r.orderId ? 'bg-indigo-50' : 'bg-white'
                                                    }`}
                                                >
                                                    <div className="flex items-start justify-between gap-4">
                                                        <div className="min-w-0">
                                                            <div className="text-[11px] font-black text-slate-900 break-all">{r.orderId}</div>
                                                            <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">{r.customerName} ?{r.currency} {Math.round(r.totalAmount).toLocaleString()}</div>
                                                        </div>
                                                        <div className="flex flex-col items-end gap-1 shrink-0">
                                                            <Badge status={r.isClosed ? 'CLOSED' : 'OPEN'} size="sm" />
                                                            <div className="flex gap-1">
                                                                <Badge status={r.hasShipment ? 'SHIPPED' : 'TODO'} size="sm" />
                                                                <Badge status={r.hasPayment ? 'PAID' : 'TODO'} size="sm" />
                                                            </div>
                                                        </div>
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    </Card>

                                    <Card className="col-span-12 lg:col-span-7 p-10 rounded-[3rem] border-slate-100 shadow-xl">
                                        {(() => {
                                            const row = visibleO2cRows.find(x => x.orderId === (o2cAuditOrderId || o2cCheck.orderId)) || null;
                                            if (!row) return <div className="text-sm font-bold text-slate-400">{t('NO_ORDER_SELECTED')}</div>;
                                            const issues = row.issues || [];
                                            const o2cGate = buildO2cGate(row);
                                            const o2cCloseBlocked = row.isClosed || o2cGate.blocked;
                                            const o2cCloseTitle = row.isClosed ? t('BLOCKED_ALREADY_CLOSED') : o2cGate.reasons.join(' | ');
                                            const o2cFreezeBlocked = o2cGate.blocked;
                                            const o2cFreezeTitle = o2cGate.reasons.join(' | ');
                                            const o2cIssueActions = dedupeActions(
                                                issues.flatMap((it) => buildO2cIssueActions(it, row, row.traceToken)),
                                            );
                                            return (
                                                <div className="space-y-6">
                                                    <div className="flex items-start justify-between gap-4">
                                                        <div className="min-w-0">
                                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_AUDIT')}</div>
                                                            <div className="mt-1 text-2xl font-black text-slate-900 break-all">{row.orderId}</div>
                                                            <div className="mt-2 text-[11px] font-mono text-slate-500 break-all">TRACE: {row.traceToken}</div>
                                                        </div>
                                                        <div className="flex flex-col items-end gap-2">
                                                            <Badge status={row.isClosed ? 'CLOSED' : 'OPEN'} size="sm" />
                                                            <div className="text-[10px] font-mono text-slate-400">{row.orderStatus}</div>
                                                        </div>
                                                    </div>

                                                            {o2cAnchor && o2cAnchor.orderId === row.orderId && (
                                                                <Card className="p-5 rounded-[2rem] border border-slate-100 bg-white">
                                                                    <div className="flex items-start justify-between gap-4">
                                                                        <div className="min-w-0">
                                                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('AUDIT_ANCHOR')}</div>
                                                                            <div className="mt-1 text-[11px] font-mono text-slate-800 break-all">
                                                                                {o2cAnchor.primary.type}:{o2cAnchor.primary.id}
                                                                            </div>
                                                                            <div className="mt-2 text-[10px] font-mono text-slate-400 break-all">
                                                                                related: ship={o2cAnchor.related.shipLogId || '-'} ?pay={o2cAnchor.related.paymentLogId || '-'} ?snap={o2cAnchor.related.snapshotId || '-'}
                                                                            </div>
                                                                        </div>
                                                                        <div className="flex flex-col gap-2 shrink-0">
                                                                            <Button
                                                                                variant="outline"
                                                                                className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                                                onClick={async () => {
                                                                                    const text = `${o2cAnchor.primary.type}:${o2cAnchor.primary.id}`;
                                                                                    await uiAction.run({
                                                                                        label: 'COPY_AUDIT_ANCHOR',
                                                                                        traceToken: o2cAnchor.traceToken,
                                                                                        subjectId: o2cAnchor.orderId,
                                                                                        action: async () => {
                                                                                            if (navigator?.clipboard?.writeText) {
                                                                                                await navigator.clipboard.writeText(text);
                                                                                            }
                                                                                            return true;
                                                                                        },
                                                                                        successMessage: t('COPY_OK'),
                                                                                    });
                                                                                }}
                                                                            >
                                                                                {t('COPY')}
                                                                            </Button>
                                                                            <Button
                                                                                className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                                                                onClick={() => {
                                                                                    setFocusContext({ focusOrderId: o2cAnchor.orderId, focusTraceToken: o2cAnchor.traceToken });
                                                                                    if (onNavigate) onNavigate('integration_hub');
                                                                                }}
                                                                            >
                                                                                {t('TRACE')}
                                                                            </Button>
                                                                        </div>
                                                                    </div>
                                                                </Card>
                                                            )}

                                                    <div className="grid grid-cols-2 gap-4">
                                                        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100">
                                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_REVENUE_POSTED')}</div>
                                                            <div className="mt-1 text-lg font-black text-slate-900">{row.postedRevenue.toLocaleString()}</div>
                                                        </div>
                                                        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100">
                                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_PAYMENT_POSTED')}</div>
                                                            <div className="mt-1 text-lg font-black text-slate-900">{row.postedPayment.toLocaleString()}</div>
                                                        </div>
                                                        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100">
                                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_AR_BALANCE')}</div>
                                                            <div className={`mt-1 text-lg font-black ${Math.abs(row.arBalance) < 0.01 ? 'text-emerald-700' : 'text-rose-700'}`}>{row.arBalance.toLocaleString()}</div>
                                                        </div>
                                                        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100">
                                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_LOT_EVIDENCE')}</div>
                                                            <div className="mt-1 text-lg font-black text-slate-900">{row.outboundLotsUsed}/{row.outboundMoves}</div>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-between gap-3">
                                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('O2C_DOC_VIEW')}</div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowO2cDocView(v => !v)}
                                                            className="px-3 py-2 rounded-2xl text-[10px] font-black uppercase border transition-colors bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                                        >
                                                            {showO2cDocView ? t('HIDE') : t('SHOW')}
                                                        </button>
                                                    </div>

                                                    {showO2cDocView && (
                                                        <Card className="p-0 overflow-hidden border border-slate-100 rounded-[2rem]">
                                                            <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-6 py-4 text-[9px] font-black uppercase tracking-widest italic">
                                                                <div className="col-span-4">{t('DOC')}</div>
                                                                <div className="col-span-4">{t('ID')}</div>
                                                                <div className="col-span-2 text-right">{t('AMOUNT')}</div>
                                                                <div className="col-span-2 text-right">{t('STATUS')}</div>
                                                            </div>
                                                            <div className="divide-y divide-slate-100">
                                                                {o2cDocView.length === 0 ? (
                                                                    <div className="p-6 text-sm font-bold text-slate-400">No document projection loaded.</div>
                                                                ) : (
                                                                    o2cDocView.map((d) => (
                                                                        <div key={`${d.docType}-${d.docId}`} className="grid grid-cols-12 px-6 py-4 items-center">
                                                                            <div className="col-span-4 text-[10px] font-black text-slate-900">{d.docType}</div>
                                                                            <div className="col-span-4 text-[10px] font-mono text-slate-700 break-all">{d.docId}</div>
                                                                            <div className="col-span-2 text-right text-[10px] font-black text-slate-900">
                                                                                {d.currency} {Math.round(Number(d.amount || 0)).toLocaleString()}
                                                                            </div>
                                                                            <div className="col-span-2 text-right">
                                                                                <Badge status={d.status} size="sm" />
                                                                            </div>
                                                                        </div>
                                                                    ))
                                                                )}
                                                            </div>
                                                        </Card>
                                                    )}

                                                    <Card className="p-6 rounded-[2rem] border border-slate-100 bg-white">
                                                        <div className="flex items-start justify-between gap-4">
                                                            <div className="min-w-0">
                                                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Biz-Finance</div>
                                                                <div className="mt-1 text-[11px] font-bold text-slate-500">
                                                                    Margin / commission / risk computed from O2C projection + customer credit + governance tickets.
                                                                </div>
                                                            </div>
                                                            <Button
                                                                variant="outline"
                                                                className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                                onClick={async () => {
                                                                    await uiAction.run({
                                                                        label: 'BIZ_FIN_COMPUTE',
                                                                        traceToken: row.traceToken,
                                                                        subjectId: row.orderId,
                                                                        action: async () => {
                                                                            const res = await businessFinanceService.computeOrder({ orderId: row.orderId });
                                                                            setBizFinanceOrder(res);
                                                                            return true;
                                                                        },
                                                                        successMessage: 'Biz-Fin computed.',
                                                                    });
                                                                }}
                                                            >
                                                                Compute
                                                            </Button>
                                                        </div>

                                                        {bizFinanceOrder && bizFinanceOrder.orderId === row.orderId && (
                                                            <div className="mt-5 grid grid-cols-12 gap-3">
                                                                <div className="col-span-12 md:col-span-4 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Gross margin</div>
                                                                    <div className="mt-1 text-lg font-black text-slate-900">
                                                                        {Math.round(bizFinanceOrder.profitability.grossMargin).toLocaleString()}
                                                                    </div>
                                                                    <div className="mt-1 text-[10px] font-mono text-slate-500">
                                                                        pct={(bizFinanceOrder.profitability.grossMarginPct * 100).toFixed(2)}%
                                                                    </div>
                                                                </div>
                                                                <div className="col-span-12 md:col-span-4 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Commission due</div>
                                                                    <div className="mt-1 text-lg font-black text-slate-900">
                                                                        {Math.round(bizFinanceOrder.commission.commissionDue).toLocaleString()}
                                                                    </div>
                                                                    <div className="mt-1 text-[10px] font-mono text-slate-500">
                                                                        rate={(bizFinanceOrder.commission.commissionRate * 100).toFixed(2)}% ?base={Math.round(bizFinanceOrder.commission.commissionBaseCash).toLocaleString()}
                                                                    </div>
                                                                </div>
                                                                <div className="col-span-12 md:col-span-4 p-4 rounded-2xl bg-slate-50 border border-slate-100">
                                                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Risk score</div>
                                                                    <div className="mt-1 text-lg font-black text-slate-900">{Math.round(bizFinanceOrder.risk.score01 * 100)} / 100</div>
                                                                    <div className="mt-1 text-[10px] font-mono text-slate-500 break-words">
                                                                        {bizFinanceOrder.risk.drivers.length > 0 ? bizFinanceOrder.risk.drivers.join(', ') : 'No risk drivers triggered.'}
                                                                    </div>
                                                                </div>
                                                                <div className="col-span-12 p-4 rounded-2xl bg-white border border-slate-100">
                                                                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Cost context</div>
                                                                    <div className="mt-2 text-[10px] font-mono text-slate-600 break-words">
                                                                        WMS outbound cost={Math.round(bizFinanceOrder.costContext.wmsOutboundCost).toLocaleString()} ?                                                                        WIP balance (linked MOs)={Math.round(bizFinanceOrder.costContext.wipTotalCost).toLocaleString()} ?                                                                        moIds={bizFinanceOrder.costContext.wipMoIds.slice(0, 6).join(', ') || '-'}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </Card>

                                                    <Card className="p-6 rounded-[2rem] border border-slate-100 bg-white">
                                                        <div className="flex items-start justify-between gap-4">
                                                            <div className="min-w-0">
                                                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Fin-Finance</div>
                                                                <div className="mt-1 text-[11px] font-bold text-slate-500">
                                                                    China VAT draft + approval flow anchored on the same O2C evidence (orderId + traceToken).
                                                                </div>
                                                            </div>
                                                            <Button
                                                                variant="outline"
                                                                className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                                onClick={async () => {
                                                                    await uiAction.run({
                                                                        label: 'FIN_FIN_REFRESH',
                                                                        traceToken: row.traceToken,
                                                                        subjectId: row.orderId,
                                                                        action: async () => {
                                                                            await refreshComplianceForOrder(row.orderId, row.traceToken);
                                                                            return true;
                                                                        },
                                                                        successMessage: 'Compliance refreshed.',
                                                                    });
                                                                }}
                                                            >
                                                                Refresh
                                                            </Button>
                                                        </div>

                                                        <div className="mt-4 grid grid-cols-12 gap-3 items-end">
                                                            <div className="col-span-12 md:col-span-6">
                                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Tax code</div>
                                                                <select
                                                                    value={vatTaxCodeId}
                                                                    onChange={(e) => setVatTaxCodeId(String((e.target as any).value || ''))}
                                                                    className="mt-2 h-10 w-full rounded-2xl border border-slate-200 bg-white px-4 text-[11px] font-mono text-slate-800 outline-none focus:border-slate-900"
                                                                >
                                                                    {taxCodes.map((t) => (
                                                                        <option key={t.id} value={t.id}>
                                                                            {t.code} ?{t.name} ?rate={(t.rate * 100).toFixed(0)}%
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            <div className="col-span-12 md:col-span-3">
                                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Pricing</div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setVatIncludesVat((v) => !v)}
                                                                    className={`mt-2 h-10 w-full rounded-2xl text-[10px] font-black uppercase tracking-widest border ${
                                                                        vatIncludesVat ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                                                                    }`}
                                                                >
                                                                    {vatIncludesVat ? 'Includes VAT' : 'Excludes VAT'}
                                                                </button>
                                                            </div>
                                                            <div className="col-span-12 md:col-span-3 flex justify-end">
                                                                <Button
                                                                    className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-indigo-600 text-white"
                                                                    onClick={async () => {
                                                                        await uiAction.run({
                                                                            label: 'VAT_DRAFT_CREATE',
                                                                            traceToken: row.traceToken,
                                                                            subjectId: row.orderId,
                                                                            action: async () => {
                                                                                await financeComplianceService.createVatDraft({
                                                                                    orderId: row.orderId,
                                                                                    taxCodeId: vatTaxCodeId,
                                                                                    pricingIncludesVat: vatIncludesVat,
                                                                                    actor: 'ADMIN',
                                                                                });
                                                                                await refreshComplianceForOrder(row.orderId, row.traceToken);
                                                                                return true;
                                                                            },
                                                                            successMessage: 'VAT draft created.',
                                                                        });
                                                                    }}
                                                                >
                                                                    Create VAT draft
                                                                </Button>
                                                            </div>
                                                        </div>

                                                        {vatDrafts.filter((d) => d.orderId === row.orderId).length > 0 && (
                                                            <div className="mt-4 space-y-2">
                                                                {vatDrafts.filter((d) => d.orderId === row.orderId).slice(0, 6).map((d) => {
                                                                    const approvals = vatApprovals.filter((a) => a.subjectId === d.id);
                                                                    const openApproval = approvals.find((a) => a.status === 'OPEN');
                                                                    return (
                                                                        <div key={d.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                                                                            <div className="flex items-start justify-between gap-3">
                                                                                <div className="min-w-0">
                                                                                    <div className="text-[10px] font-black text-slate-900">VAT draft ?{d.taxCode} ?{d.status}</div>
                                                                                    <div className="mt-1 text-[10px] font-mono text-slate-600 break-words">
                                                                                        gross={Math.round(d.grossAmount).toLocaleString()} ?net={Math.round(d.netAmount).toLocaleString()} ?vat={Math.round(d.vatAmount).toLocaleString()}
                                                                                    </div>
                                                                                    <div className="mt-1 text-[10px] font-mono text-slate-500 break-words">id={d.id}</div>
                                                                                </div>
                                                                                <div className="flex flex-col gap-2 shrink-0">
                                                                                    {!openApproval && d.status === 'DRAFT' && (
                                                                                        <Button
                                                                                            variant="outline"
                                                                                            className="h-9 px-3 rounded-xl text-[10px] font-black uppercase bg-white"
                                                                                            onClick={async () => {
                                                                                                await uiAction.run({
                                                                                                    label: 'VAT_APPROVAL_REQUEST',
                                                                                                    traceToken: row.traceToken,
                                                                                                    subjectId: d.id,
                                                                                                    action: async () => {
                                                                                                        await financeComplianceService.requestApprovalForVatDraft({
                                                                                                            vatDraftId: d.id,
                                                                                                            requestedBy: 'ADMIN',
                                                                                                        });
                                                                                                        await refreshComplianceForOrder(row.orderId, row.traceToken);
                                                                                                        return true;
                                                                                                    },
                                                                                                    successMessage: 'Approval requested.',
                                                                                                });
                                                                                            }}
                                                                                        >
                                                                                            Request approval
                                                                                        </Button>
                                                                                    )}
                                                                                    {openApproval && d.status === 'DRAFT' && (
                                                                                        <Button
                                                                                            className="h-9 px-3 rounded-xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                                                                            onClick={async () => {
                                                                                                await uiAction.run({
                                                                                                    label: 'VAT_APPROVE',
                                                                                                    traceToken: row.traceToken,
                                                                                                    subjectId: d.id,
                                                                                                    action: async () => {
                                                                                                        await financeComplianceService.approveVatDraft({
                                                                                                            vatDraftId: d.id,
                                                                                                            approvedBy: 'ADMIN',
                                                                                                            note: 'Approved in demo.',
                                                                                                        });
                                                                                                        await refreshComplianceForOrder(row.orderId, row.traceToken);
                                                                                                        return true;
                                                                                                    },
                                                                                                    successMessage: 'VAT draft approved.',
                                                                                                });
                                                                                            }}
                                                                                        >
                                                                                            Approve
                                                                                        </Button>
                                                                                    )}
                                                                                </div>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </Card>

                                                    {issues.length > 0 && (
                                                        <div className="p-5 rounded-2xl bg-rose-50 border border-rose-100">
                                                            <div className="text-[10px] font-black text-rose-700 uppercase tracking-widest">{t('ISSUES')}</div>
                                                            <div className="mt-3 flex flex-wrap gap-2">
                                                                {issues.slice(0, 12).map((it: string) => (
                                                                    <span key={it} className="px-3 py-1 rounded-full bg-white border border-rose-200 text-[10px] font-mono text-rose-700">{it}</span>
                                                                ))}
                                                            </div>
                                                            {o2cIssueActions.length > 0 && (
                                                                <div className="mt-3 flex flex-wrap gap-2">
                                                                    {o2cIssueActions.map((a) => (
                                                                        <Button
                                                                            key={`o2c-issue-${a.id}`}
                                                                            variant="outline"
                                                                            className="h-9 px-3 rounded-xl text-[9px] font-black uppercase bg-white"
                                                                            onClick={a.onClick}
                                                                        >
                                                                            {a.label}
                                                                        </Button>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                    {o2cGate.blocked && (
                                                        <div className="text-[10px] font-mono text-rose-700">
                                                            {t('BLOCKED')}: {o2cGate.reasons.join(' | ')}
                                                        </div>
                                                    )}

                                                    <div className="grid grid-cols-2 gap-3">
                                                        <Button
                                                            className="col-span-2 h-12 rounded-2xl font-black text-[10px] uppercase bg-black text-white"
                                                            disabled={o2cCloseBlocked}
                                                            title={o2cCloseBlocked ? o2cCloseTitle : ''}
                                                            onClick={async () => {
                                                                await uiAction.run({
                                                                    label: 'CLOSE_O2C_FINANCIAL',
                                                                    traceToken: row.traceToken,
                                                                    subjectId: row.orderId,
                                                                    action: async () => {
                                                                        const res = await financeCloseService.closeO2C({ orderId: row.orderId });
                                                                        if (!res.ok) {
                                                                            setFocusContext({ focusOrderId: row.orderId, focusTraceToken: row.traceToken });
                                                                            if (onNavigate) onNavigate('sales');
                                                                            throw new Error(res.error || 'O2C close failed.');
                                                                        }
                                                                        return true;
                                                                    },
                                                                    onSuccess: async () => {
                                                                        await refreshO2CAlignment();
                                                                        const docs = await financeCausalService.getO2CDocumentView(row.orderId);
                                                                        setO2cDocView(docs);
                                                                        const anchor = await financeCausalService.getO2CAuditAnchor(row.orderId);
                                                                        setO2cAnchor(anchor);
                                                                    },
                                                                    successMessage: 'O2C is financially closed.',
                                                                });
                                                            }}
                                                        >
                                                            {t('CLOSE_O2C_FINANCIAL')}
                                                        </Button>
                                                        <Button
                                                            className="h-12 rounded-2xl font-black text-[10px] uppercase bg-white border border-slate-200 text-slate-800"
                                                            disabled={o2cFreezeBlocked}
                                                            title={o2cFreezeBlocked ? o2cFreezeTitle : ''}
                                                            onClick={async () => {
                                                                await uiAction.run({
                                                                    label: 'FREEZE_O2C_VOUCHERS',
                                                                    traceToken: row.traceToken,
                                                                    subjectId: row.orderId,
                                                                    action: async () => {
                                                                        await financeService.solidifyVoucherPack({
                                                                            traceToken: row.traceToken,
                                                                            sourceIds: [row.orderId],
                                                                            scope: row.isClosed ? 'FINAL_CLOSE' : 'ATTEMPT_CLOSE',
                                                                            actor: 'USER',
                                                                        });
                                                                        return true;
                                                                    },
                                                                    onSuccess: async () => {
                                                                        // No explicit UI block yet; voucher packs are visible via Ledger Entry ?ViewSchema.
                                                                        await refresh();
                                                                    },
                                                                    successMessage: 'Voucher pack frozen.',
                                                                });
                                                            }}
                                                        >
                                                            {t('FREEZE_O2C_VOUCHERS')}
                                                        </Button>
                                                        {!row.hasShipment && (
                                                            <Button
                                                                className="h-12 rounded-2xl font-black text-[10px] uppercase bg-indigo-600 text-white"
                                                                onClick={() => {
                                                                    setFocusContext({ focusOrderId: row.orderId, focusTraceToken: row.traceToken });
                                                                    if (onNavigate) onNavigate('sales');
                                                                }}
                                                            >
                                                                {t('GO_SALES_SHIP')}
                                                            </Button>
                                                        )}

                                                        {row.hasShipment && row.postedRevenue <= 0.0001 && (
                                                            <Button
                                                                className="h-12 rounded-2xl font-black text-[10px] uppercase bg-slate-900 text-white"
                                                                onClick={async () => {
                                                                    await uiAction.run({
                                                                        label: 'POST_O2C_REVENUE',
                                                                        traceToken: row.traceToken,
                                                                        subjectId: row.orderId,
                                                                        action: async () => {
                                                                            await financeService.postWithRule({
                                                                                ruleCode: 'O2C_REVENUE',
                                                                                amount: row.totalAmount,
                                                                                traceToken: row.traceToken,
                                                                                triggerEventId: `manual:o2c:revenue:${row.orderId}`,
                                                                                sourceId: row.orderId,
                                                                                description: `[O2C] Manual revenue posting for order ${row.orderId}`,
                                                                            });
                                                                            return true;
                                                                        },
                                                                        onSuccess: async () => { await refreshO2CAlignment(); },
                                                                        successMessage: 'O2C revenue posted.',
                                                                    });
                                                                }}
                                                            >
                                                                {t('POST_REVENUE')}
                                                            </Button>
                                                        )}

                                                        {row.hasShipment && (row.postedCogs <= 0.0001 || Math.abs(row.cogsDelta) > 1e-6) && (
                                                            <Button
                                                                className="h-12 rounded-2xl font-black text-[10px] uppercase bg-slate-900 text-white"
                                                                onClick={async () => {
                                                                    await uiAction.run({
                                                                        label: 'POST_O2C_COGS',
                                                                        traceToken: row.traceToken,
                                                                        subjectId: row.orderId,
                                                                        action: async () => {
                                                                            await financeService.postWithRule({
                                                                                ruleCode: 'O2C_FULFILL',
                                                                                amount: row.wmsOutboundCost,
                                                                                traceToken: row.traceToken,
                                                                                triggerEventId: `manual:o2c:cogs:${row.orderId}`,
                                                                                sourceId: row.orderId,
                                                                                description: `[O2C] Manual COGS posting (from WMS) for order ${row.orderId}`,
                                                                            });
                                                                            return true;
                                                                        },
                                                                        onSuccess: async () => { await refreshO2CAlignment(); },
                                                                        successMessage: 'O2C COGS posted.',
                                                                    });
                                                                }}
                                                            >
                                                                {t('POST_COGS')}
                                                            </Button>
                                                        )}

                                                        {!row.hasPayment && (
                                                            <Button
                                                                className="h-12 rounded-2xl font-black text-[10px] uppercase bg-emerald-600 text-white"
                                                                onClick={async () => {
                                                                    await uiAction.run({
                                                                        label: 'RECEIVE_O2C_PAYMENT',
                                                                        traceToken: row.traceToken,
                                                                        subjectId: row.orderId,
                                                                        action: async () => {
                                                                            await salesService.receiveOrderPayment(row.orderId, row.totalAmount, row.traceToken);
                                                                            return true;
                                                                        },
                                                                        onSuccess: async () => { await refreshO2CAlignment(); },
                                                                        successMessage: 'Payment received.',
                                                                    });
                                                                }}
                                                            >
                                                                {t('RECEIVE_PAYMENT')}
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </Card>
                                </div>

                                <div className="text-[10px] font-mono text-slate-500">
                                    ShipLog: {o2cCheck.shipLogId} ?{o2cCheck.shippedAt.toLocaleString()}
                                </div>
                            </div>
                        )}
                    </Card>
                )}

                {/* 2.6 WIP alignment check (WIP) */}
                {viewMode === 'WIP' && (
                    <Card className="p-12 bg-white rounded-[3.5rem] shadow-3xl border-none animate-in fade-in">
                        <div className="flex justify-between items-start mb-10">
                            <div>
                                <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">WIP COST ALIGNMENT</h3>
                                <p className="text-[10px] text-slate-400 font-bold uppercase mt-2">Material + labor + overhead into WIP, then close to FG</p>
                            </div>
                            <div className="flex gap-2">
                                <Button className="h-12 px-8 rounded-2xl font-black text-[10px] uppercase bg-indigo-600 text-white shadow-lg" onClick={runWipSelfTest}>
                                    RUN WIP SELF-TEST
                                </Button>
                                <Button variant="outline" className="h-12 px-8 rounded-2xl font-black text-[10px] uppercase bg-white" onClick={refreshWipAlignment}>
                                    Refresh
                                </Button>
                                <Button className="h-12 px-8 rounded-2xl font-black text-[10px] uppercase bg-slate-900 text-white shadow-lg" onClick={exportSessionSnapshot}>
                                    Export Snapshot
                                </Button>
                            </div>
                        </div>

                        {wipError && (
                            <div className="p-6 rounded-[2rem] border bg-rose-50 border-rose-200 text-rose-700 text-xs font-mono break-words">
                                {wipError}
                            </div>
                        )}

                        {wipCheck && (
                            <div className="space-y-6">
                                <div className="grid grid-cols-4 gap-6">
                                    <Card className="p-8 rounded-[2.5rem] border-slate-100 shadow-xl h-40 flex flex-col justify-between">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">MO</div>
                                        <div className="text-xl font-black text-slate-900">{wipCheck.moId}</div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase truncate">TRACE: {wipCheck.traceToken}</div>
                                    </Card>
                                    <Card className="p-8 rounded-[2.5rem] border-slate-100 shadow-xl h-40 flex flex-col justify-between">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">WIP DEBITS</div>
                                        <div className="text-4xl font-black italic text-indigo-600">{wipCheck.wipDebits.toLocaleString()}</div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase">MAT + LAB + OH</div>
                                    </Card>
                                    <Card className="p-8 rounded-[2.5rem] border-slate-100 shadow-xl h-40 flex flex-col justify-between">
                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">WIP CREDITS</div>
                                        <div className="text-4xl font-black italic text-slate-900">{wipCheck.wipCredits.toLocaleString()}</div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase">Close to FG (CR)</div>
                                    </Card>
                                    <Card className={`p-8 rounded-[2.5rem] border-slate-100 shadow-xl h-40 flex flex-col justify-between ${wipCheck.passed ? 'bg-emerald-50' : 'bg-rose-50'}`}>
                                        <div className={`text-[10px] font-black uppercase tracking-widest ${wipCheck.passed ? 'text-emerald-700' : 'text-rose-700'}`}>DELTA</div>
                                        <div className={`text-4xl font-black italic ${wipCheck.passed ? 'text-emerald-600' : 'text-rose-600'}`}>{wipCheck.delta.toLocaleString()}</div>
                                        <div className={`text-[9px] font-bold uppercase ${wipCheck.passed ? 'text-emerald-700' : 'text-rose-700'}`}>{wipCheck.passed ? 'PASS: WIP closes cleanly' : 'FAIL: mismatch'}</div>
                                    </Card>
                                </div>

                                {wipProjection && (
                                    <div className="grid grid-cols-12 gap-6">
                                        <Card className="col-span-12 lg:col-span-5 p-6 rounded-[2.5rem] border-slate-100 shadow-xl">
                                            <div className="flex items-start justify-between gap-4">
                                                <div className="min-w-0">
                                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('AUDIT_ANCHOR')}</div>
                                                    <div className="mt-1 text-[11px] font-mono text-slate-800 break-all">
                                                        {wipProjection.anchor.primary.type}:{wipProjection.anchor.primary.id}
                                                    </div>
                                                    <div className="mt-2 text-[10px] font-mono text-slate-400 break-all">
                                                        related: mat={wipProjection.anchor.related.matEventId || '-'} ?proc={wipProjection.anchor.related.procEventId || '-'} ?put={wipProjection.anchor.related.putawayEventId || '-'} ?snap={wipProjection.anchor.related.snapshotId || '-'}
                                                    </div>
                                                </div>
                                                <div className="flex flex-col items-end gap-2 shrink-0">
                                                    <Badge status={wipProjection.isClosed ? 'CLOSED' : 'OPEN'} size="sm" />
                                                    <Button
                                                        variant="outline"
                                                        className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                                        onClick={() => {
                                                            setFocusContext({ focusOrderId: '', focusTraceToken: wipProjection.traceToken });
                                                            if (onNavigate) onNavigate('integration_hub');
                                                        }}
                                                    >
                                                        Trace
                                                    </Button>
                                                </div>
                                            </div>
                                        </Card>

                                        <Card className="col-span-12 lg:col-span-7 p-0 overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-xl">
                                            <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-8 py-4 text-[9px] font-black uppercase tracking-widest italic">
                                                <div className="col-span-4">{t('DOC')}</div>
                                                <div className="col-span-4">{t('ID')}</div>
                                                <div className="col-span-2 text-right">{t('AMOUNT')}</div>
                                                <div className="col-span-2 text-right">{t('STATUS')}</div>
                                            </div>
                                            <div className="divide-y divide-slate-100">
                                                {wipProjection.docs.map(d => (
                                                    <div key={`${d.docType}-${d.docId}`} className="grid grid-cols-12 px-8 py-4 items-center">
                                                        <div className="col-span-4 text-[10px] font-black text-slate-900">{d.docType}</div>
                                                        <div className="col-span-4 text-[10px] font-mono text-slate-700 break-all">{d.docId}</div>
                                                        <div className="col-span-2 text-right text-[10px] font-black text-slate-900">
                                                            {d.currency} {Math.round(Number(d.amount || 0)).toLocaleString()}
                                                        </div>
                                                        <div className="col-span-2 text-right">
                                                            <Badge status={d.status} size="sm" />
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </Card>
                                    </div>
                                )}

                                {wipProjection && wipProjection.issues.length > 0 && (
                                    <div className="p-6 rounded-[2rem] border bg-rose-50 border-rose-100">
                                        <div className="text-[10px] font-black text-rose-700 uppercase tracking-widest">{t('ISSUES')}</div>
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {wipProjection.issues.slice(0, 12).map((it) => (
                                                <span key={it} className="px-3 py-1 rounded-full bg-white border border-rose-200 text-[10px] font-mono text-rose-700">
                                                    {it}
                                                </span>
                                            ))}
                                        </div>
                                        <div className="mt-4 flex justify-end">
                                            <Button
                                                className="h-10 px-6 rounded-2xl text-[10px] font-black uppercase bg-indigo-600 text-white"
                                                onClick={() => {
                                                    setFocusContext({ focusOrderId: '', focusTraceToken: wipProjection.traceToken });
                                                    if (onNavigate) onNavigate('production');
                                                }}
                                            >
                                                Go to Production
                                            </Button>
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-4 gap-6">
                                    <Card className="p-6 rounded-[2rem] border-slate-100 shadow-sm">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Material issued</div>
                                        <div className="text-2xl font-black text-slate-900 italic">{wipCheck.materialIssued.toLocaleString()}</div>
                                    </Card>
                                    <Card className="p-6 rounded-[2rem] border-slate-100 shadow-sm">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Labor applied</div>
                                        <div className="text-2xl font-black text-slate-900 italic">{wipCheck.laborApplied.toLocaleString()}</div>
                                    </Card>
                                    <Card className="p-6 rounded-[2rem] border-slate-100 shadow-sm">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Overhead applied</div>
                                        <div className="text-2xl font-black text-slate-900 italic">{wipCheck.overheadApplied.toLocaleString()}</div>
                                    </Card>
                                    <Card className="p-6 rounded-[2rem] border-slate-100 shadow-sm">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">FG putaway value</div>
                                        <div className="text-2xl font-black text-slate-900 italic">{wipCheck.fgPutawayValue.toLocaleString()}</div>
                                    </Card>
                                </div>
                            </div>
                        )}

                        <div className="mt-12">
                            <div className="flex justify-between items-end mb-6">
                                <div>
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.WIP_POLICY_TITLE}</div>
                                    <div className="text-xs font-bold text-slate-500 mt-1">{UI_TEXT.WIP_POLICY_SUBTITLE}</div>
                                </div>
                                <div className="flex gap-2">
                                    <Button variant="outline" className="h-10 px-6 rounded-xl font-black text-[9px] uppercase bg-white" onClick={refreshWipPolicy}>
                                        {UI_TEXT.REFRESH}
                                    </Button>
                                    <Button className="h-10 px-6 rounded-xl font-black text-[9px] uppercase bg-indigo-600 text-white shadow-lg" onClick={saveWipPolicy} disabled={wipPolicySaving}>
                                        {wipPolicySaving ? 'Saving...' : UI_TEXT.SAVE}
                                    </Button>
                                </div>
                            </div>

                            {!wipPolicy && (
                                <div className="text-xs font-mono text-slate-400">No policy loaded.</div>
                            )}

                            {wipPolicy && wipPolicyDraft && (
                                <div className="grid grid-cols-12 gap-4">
                                    <div className="col-span-12 md:col-span-6">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Version label</div>
                                        <input className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                            value={wipPolicyDraft.versionLabel}
                                            onChange={e => setWipPolicyDraft({ ...wipPolicyDraft, versionLabel: e.target.value })}
                                        />
                                    </div>
                                    <div className="col-span-12 md:col-span-6">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Updated</div>
                                        <div className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-3 text-sm font-bold text-slate-500">
                                            {new Date(wipPolicy.updatedAt).toLocaleString()}
                                        </div>
                                    </div>

                                    <div className="col-span-12">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mt-2">Piece rate (CNY)</div>
                                    </div>
                                    {(['EASY', 'NORMAL', 'COMPLEX'] as const).map(k => (
                                        <div key={k} className="col-span-12 md:col-span-4">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{k}</div>
                                            <input type="number" className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                                value={wipPolicyDraft[`pieceRate${k}`]}
                                                onChange={e => setWipPolicyDraft({ ...wipPolicyDraft, [`pieceRate${k}`]: e.target.value })}
                                            />
                                        </div>
                                    ))}

                                    <div className="col-span-12">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mt-2">Overhead base rate on labor</div>
                                    </div>
                                    {(['EASY', 'NORMAL', 'COMPLEX'] as const).map(k => (
                                        <div key={k} className="col-span-12 md:col-span-4">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{k}</div>
                                            <input type="number" step="0.01" className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                                value={wipPolicyDraft[`ohBase${k}`]}
                                                onChange={e => setWipPolicyDraft({ ...wipPolicyDraft, [`ohBase${k}`]: e.target.value })}
                                            />
                                        </div>
                                    ))}

                                    <div className="col-span-12">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mt-2">Asset factor</div>
                                    </div>
                                    {(['CUT', 'SEW', 'OTHER'] as const).map(k => (
                                        <div key={k} className="col-span-12 md:col-span-4">
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">{k}</div>
                                            <input type="number" step="0.01" className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-3 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                                                value={wipPolicyDraft[`factor${k}`]}
                                                onChange={e => setWipPolicyDraft({ ...wipPolicyDraft, [`factor${k}`]: e.target.value })}
                                            />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </Card>
                )}

                {/* 3. P2P  (P2P) */}
                {viewMode === 'P2P' && (
                    <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white animate-in slide-in-from-bottom-4">
                        <header className="px-12 py-10 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
                            <div>
                                <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">{t('P2P_TITLE')}</h3>
                                <p className="text-[10px] text-slate-400 font-bold uppercase mt-2 tracking-widest italic"></p>
                            </div>
                            <div className="flex gap-2 items-center">
                                {/* Header actions removed: keep the surface minimal; search is the primary entry. */}
                            </div>
                        </header>

                        {/* P2P local search (single search UX). Edge-to-edge to avoid inset grey gutters. */}
                        <ReadSideSearchBar
                            variant="edge"
                            title={UI_TEXT.P2P_READSIDE_LOCAL_TITLE}
                            placeholder={UI_TEXT.P2P_READSIDE_LOCAL_PLACEHOLDER}
                            value={p2pQuery}
                            onChange={(next) => setP2pQuery(next)}
                            confirmLabel={UI_TEXT.P2P_READSIDE_CONFIRM}
                            onConfirm={() => {
                                if (!p2pReadSideInlinePoId) return;
                                setP2pBackendRows([]);
                                setP2pBackendError(null);
                                setP2pReadSideRequestedPoId(p2pReadSideInlinePoId);
                                void loadP2PBackendRow(p2pReadSideInlinePoId);
                            }}
                            confirmDisabled={!p2pReadSideInlinePoId}
                            onClear={() => {
                                setP2pQuery('');
                                setP2pReadSideRequestedPoId(null);
                                setP2pBackendRows([]);
                                setP2pBackendError(null);
                            }}
                            clearDisabled={!p2pQuery.trim() && !p2pReadSideRequestedPoId}
                            suggestionsTitle="Suggestions"
                            loading={p2pSuggestLoading || p2pBackendLoading}
                            error={p2pSuggestError || p2pBackendError}
                            suggestions={p2pSuggestions.map((it) => ({
                                id: it.poId,
                                title: it.poId,
                                meta: it.lastOccurredOn ? it.lastOccurredOn.slice(0, 19) : '',
                                amountCny: it.amountCny,
                            }))}
                            onPickSuggestion={(id) => {
                                setP2pQuery(id);
                                setP2pReadSideRequestedPoId(id);
                                void loadP2PBackendRow(id);
                            }}
                        />

                        {p2pReadSideRequestedPoId && (
                            <div className="px-12 pt-6">
                                <ReadSideInspector
                                    key={`p2p-readside:${String(p2pReadSideRequestedPoId)}`}
                                    kind="P2P"
                                    title={UI_TEXT.P2P_READSIDE_TITLE}
                                    subtitle={t('P2P_READSIDE_LONG_SUBTITLE')}
                                    idLabel="PO id"
                                    idPlaceholder=""
                                    initialId={String(p2pReadSideRequestedPoId || '')}
                                    autoFetch={true}
                                    idReadOnly={true}
                                    searchLabel={t('READSIDE_REFRESH')}
                                    fetcher={async (pid) => {
                                        const res = await getP2PReadSideSummary(pid);
                                    return {
                                        id: res.poId,
                                        traceToken: res.traceToken,
                                        found: res.found === undefined ? undefined : Boolean(res.found),
                                        eventCount: res.eventCount === undefined ? undefined : Number(res.eventCount),
                                        steps: res.steps,
                                        issues: res.issues,
                                    };
                                    }}
                                    steps={[
                                        { key: 'PO_APPROVED', label: 'PO_APPROVED' },
                                        { key: 'GOODS_RECEIPT', label: 'GOODS_RECEIPT' },
                                        { key: 'INVOICE', label: 'INVOICE' },
                                        { key: 'PAYMENT', label: 'PAYMENT' },
                                    ]}
                                />
                            </div>
                        )}

                        {/* Self-test panel removed (keep UX minimal). */}
                        
                        <div className="grid grid-cols-12 bg-slate-100 text-slate-500 px-12 py-5 text-[9px] font-black uppercase tracking-widest border-y border-slate-200">
                            <div className="col-span-3">{t('PO_SUPPLIER')}</div>
                            <div className="col-span-2 text-right px-6">{t('PO_AMOUNT')}</div>
                            <div className="col-span-2 text-right px-6">{t('GR_RECEIVED')}</div>
                            <div className="col-span-2 text-right px-6">{t('IV_INVOICE')}</div>
                            <div className="col-span-1.5 text-center">{t('MATCH')}</div>
                            <div className="col-span-1.5 text-right pr-6">{t('ACTION')}</div>
                        </div>

                        <div className="divide-y divide-slate-100 min-h-[500px]">
                            {visibleP2pRows.map(row => (
                                <div key={row.poId} className="group">
                                    <div className="grid grid-cols-12 py-10 px-12 items-center hover:bg-indigo-50/30 transition-all">
                                        <div className="col-span-3">
                                            <div className="flex items-center gap-3">
                                                <div className="min-w-0 cursor-pointer" onClick={() => handleOpenDetail(row.poId)}>
                                                    <div className="text-lg font-black text-slate-900 tracking-tight underline decoration-indigo-200 underline-offset-4 group-hover:text-indigo-600 transition-colors">{row.poId}</div>
                                                    <div className="text-[10px] text-slate-400 font-bold uppercase mt-1 truncate">{row.supplierName}</div>
                                                </div>
                                                <Button
                                                    variant="outline"
                                                    className="h-8 px-3 rounded-xl font-black text-[9px] uppercase bg-white"
                                                    onClick={() => setP2pAuditPoId(cur => (cur === row.poId ? null : row.poId))}
                                                >
                                                    {t('AUDIT')}
                                                </Button>
                                            </div>
                                        </div>
                                    <div className="col-span-2 text-right px-6 font-black text-slate-600">{row.contractAmount.toLocaleString()}</div>
                                    <div className="col-span-2 text-right px-6">
                                        <div className={`font-black ${row.receivedValue > 0 ? 'text-indigo-600' : 'text-slate-300'}`}>{row.receivedValue.toLocaleString()}</div>
                                        <div className="text-[8px] font-bold text-slate-400 uppercase mt-1"></div>
                                    </div>
                                    <div className="col-span-2 text-right px-6">
                                        <div className={`font-black ${row.invoicedAmount > 0 ? 'text-slate-900' : 'text-slate-300'}`}>{row.invoicedAmount.toLocaleString()}</div>
                                        <div className="text-[8px] font-bold text-slate-400 uppercase mt-1"></div>
                                    </div>
                                    <div className="col-span-1.5 flex justify-center"><Badge status={row.matchStatus} size="sm" /></div>
                                    <div className="col-span-1.5 text-right pr-6">
                                        {row.isPayable ? (
                                            <Button
                                                onClick={() => {
                                                    const active = findP2pRow(row.poId);
                                                    openFormModal({
                                                        title: t('APPROVE_PAY_TITLE'),
                                                        subtitle: `PO: ${row.poId}`,
                                                        fields: [
                                                            {
                                                                name: 'payAmount',
                                                                label: t('PAY_AMOUNT'),
                                                                type: 'number',
                                                                required: true,
                                                                defaultValue: Math.max(0, Number(active?.invoicedAmount || 0) - Number((active as any)?.paidAmount || 0)),
                                                            },
                                                            { name: 'method', label: t('METHOD'), type: 'text', required: true, defaultValue: 'BANK_TRANSFER' },
                                                            { name: 'note', label: t('NOTE'), type: 'textarea', required: false, defaultValue: '' },
                                                        ],
                                                        submitLabel: t('PAY'),
                                                        onSubmit: async (val) => {
                                                            await postP2PPayment({
                                                                poId: row.poId,
                                                                amount: Number(val.payAmount),
                                                                method: String(val.method || 'BANK_TRANSFER'),
                                                                note: String(val.note || ''),
                                                                traceToken: String(active?.traceToken || `TRC-PO-${row.poId}`),
                                                            });
                                                            await refresh();
                                                            setViewMode('P2P');
                                                        },
                                                    });
                                                }}
                                                className="h-9 px-5 rounded-xl font-black text-[9px] uppercase bg-emerald-600 text-white shadow-lg animate-in zoom-in"
                                            >
                                                {t('PAY')}
                                            </Button>
                                        ) : (
                                            <div className="flex items-center justify-end gap-2">
                                                {row.receivedValue <= 0 && (
                                                    <Button
                                                        variant="outline"
                                                        className="h-9 px-4 rounded-xl font-black text-[9px] uppercase bg-white"
                                                        onClick={() => openInboundForPo(row.poId, row.traceToken)}
                                                    >
                                                        {t('GO_GR')}
                                                    </Button>
                                                )}
                                                {row.invoicedAmount <= 0 && (
                                                    <Button
                                                        variant="outline"
                                                        className="h-9 px-4 rounded-xl font-black text-[9px] uppercase bg-white"
                                                        onClick={() => {
                                                            const active = findP2pRow(row.poId);
                                                            openFormModal({
                                                                title: t('RECEIVE_INVOICE_TITLE'),
                                                                subtitle: `PO: ${row.poId}`,
                                                                fields: [
                                                                    { name: 'invoiceNo', label: t('INVOICE_NO'), type: 'text', required: true, defaultValue: `INV-${Date.now()}` },
                                                                    { name: 'amount', label: t('INVOICE_AMOUNT'), type: 'number', required: true, defaultValue: Number(active?.contractAmount || 0) },
                                                                    { name: 'taxAmount', label: t('TAX_AMOUNT'), type: 'number', required: true, defaultValue: Number(active?.contractAmount || 0) * 0.13 },
                                                                    { name: 'receivedAt', label: t('RECEIVED_AT'), type: 'date', required: true, defaultValue: new Date().toISOString().slice(0, 10) },
                                                                ],
                                                                submitLabel: t('RECEIVE_INVOICE'),
                                                                onSubmit: async (val) => {
                                                                    let vendorId = '';
                                                                    if (isProcurementBackendEnabled()) {
                                                                        try {
                                                                            const po = await getProcurementOrder(row.poId);
                                                                            vendorId = String((po as any)?.master?.supplierId || '').trim();
                                                                        } catch {
                                                                            // Ignore backend lookup failures; fallback to local cache.
                                                                        }
                                                                    }
                                                                    if (!vendorId) {
                                                                        const po = await procurementRepo.findById(row.poId);
                                                                        vendorId = String(po?.master?.supplierId || '').trim();
                                                                    }
                                                                    await postP2PInvoice({
                                                                        poId: row.poId,
                                                                        invoiceNo: String(val.invoiceNo || '').trim(),
                                                                        amount: Number(val.amount),
                                                                        taxAmount: Number(val.taxAmount),
                                                                        vendorId: vendorId || undefined,
                                                                        receivedAtIso: new Date(String(val.receivedAt || '')).toISOString(),
                                                                        traceToken: String(active?.traceToken || `TRC-PO-${row.poId}`),
                                                                    });
                                                                    await refresh();
                                                                    setViewMode('P2P');
                                                                },
                                                            });
                                                        }}
                                                    >
                                                        {t('RECEIVE_INVOICE')}
                                                    </Button>
                                                )}
                                                <span className="text-[9px] font-black text-slate-300 uppercase tracking-widest border-b-2 border-slate-100 pb-1">{t('LOCKED')}</span>
                                            </div>
                                        )}
                                    </div>
                                    </div>

                                    {p2pAuditPoId === row.poId && (() => {
                                        const backendDetail =
                                            p2pBackendDetail && String(p2pBackendDetail.poId || '') === row.poId ? p2pBackendDetail : null;
                                        const localProj =
                                            p2pProjection && String(p2pProjection.key?.id || '') === row.poId ? p2pProjection : null;
                                        const issues = backendDetail?.issues || localProj?.issues || [];
                                        const grEventId = backendDetail?.anchor?.related?.grEventId || localProj?.anchor?.related?.grEventId;
                                        const grEventType = backendDetail?.anchor?.related?.grEventType || localProj?.anchor?.related?.grEventType || 'PhysicalStockAdjusted@v1';
                                        const amounts = backendDetail?.amounts || null;
                                        const quantities = backendDetail?.quantities || null;
                                        const isClosed = backendDetail?.isClosed ?? localProj?.isClosed;
                                        const isFrozen = backendDetail?.isFrozen ?? false;
                                        const p2pGate = buildP2pGate(row, issues);
                                        const p2pCloseBlocked = Boolean(isClosed);
                                        const p2pCloseTitle = isClosed ? t('BLOCKED_ALREADY_CLOSED') : '';
                                        const p2pFreezeBlocked = Boolean(isFrozen);
                                        const p2pFreezeTitle = isFrozen ? 'Already frozen.' : '';
                                        return (
                                        <div className="px-12 pb-10">
                                            <div className="p-6 rounded-[2rem] border border-slate-100 bg-white shadow-sm">
                                                <div className="flex items-center justify-between gap-4">
                                                    <div>
                                                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('P2P_ACCOUNT_AUDIT')}</div>
                                                        <div className="mt-1 text-[11px] font-mono text-slate-500">{t('P2P_LEDGER_SUMMARY')}</div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Button
                                                            className="h-10 px-5 rounded-xl font-black text-[9px] uppercase bg-black text-white"
                                                            disabled={p2pCloseBlocked}
                                                            title={p2pCloseBlocked ? p2pCloseTitle : ''}
                                                            onClick={async () => {
                                                                if (p2pGate.blocked) {
                                                                    const msg = `Gate blocked: ${p2pGate.reasons.join(' | ')}. Continue?`;
                                                                    if (!window.confirm(msg)) return;
                                                                }
                                                                const traceToken = String(row.traceToken || `TRC-PO-${row.poId}`);
                                                                await uiAction.run({
                                                                    label: 'CLOSE_P2P_FINANCIAL',
                                                                    traceToken,
                                                                    subjectId: row.poId,
                                                                    action: async () => {
                                                                        await postP2PClose({ poId: row.poId, traceToken });
                                                                        return true;
                                                                    },
                                                                    onSuccess: async () => {
                                                                        await refresh();
                                                                        void loadP2PBackendRow(row.poId);
                                                                    },
                                                                    successMessage: 'P2P is financially closed.',
                                                                });
                                                            }}
                                                        >
                                                            {t('CLOSE_P2P_FINANCIAL')}
                                                        </Button>
                                                        <Button
                                                            className="h-10 px-5 rounded-xl font-black text-[9px] uppercase bg-white border border-slate-200 text-slate-800"
                                                            disabled={p2pFreezeBlocked}
                                                            title={p2pFreezeBlocked ? p2pFreezeTitle : ''}
                                                            onClick={async () => {
                                                                if (p2pGate.blocked) {
                                                                    const msg = `Gate blocked: ${p2pGate.reasons.join(' | ')}. Freeze anyway?`;
                                                                    if (!window.confirm(msg)) return;
                                                                }
                                                                const traceToken = String(row.traceToken || `TRC-PO-${row.poId}`);
                                                                await uiAction.run({
                                                                    label: 'FREEZE_P2P_VOUCHERS',
                                                                    traceToken,
                                                                    subjectId: row.poId,
                                                                    action: async () => {
                                                                        const scope = row.matchStatus === 'MATCHED' && !row.isPayable ? 'FINAL_CLOSE' : 'ATTEMPT_CLOSE';
                                                                        await postP2PFreeze({
                                                                            poId: row.poId,
                                                                            traceToken,
                                                                            scope,
                                                                            actor: 'USER',
                                                                        });
                                                                        await financeService.solidifyVoucherPack({
                                                                            traceToken,
                                                                            sourceIds: [row.poId],
                                                                            scope,
                                                                            actor: 'USER',
                                                                        });
                                                                        return true;
                                                                    },
                                                                    onSuccess: async () => {
                                                                        await refresh();
                                                                        void loadP2PBackendRow(row.poId);
                                                                    },
                                                                    successMessage: 'Voucher pack frozen.',
                                                                });
                                                            }}
                                                        >
                                                            {t('FREEZE_P2P_VOUCHERS')}
                                                        </Button>
                                                        <Button
                                                            className="h-10 px-5 rounded-xl font-black text-[9px] uppercase bg-white border border-slate-200 text-slate-800"
                                                            disabled={!grEventId}
                                                            title={!grEventId ? 'Missing GR event id' : ''}
                                                            onClick={async () => {
                                                                openFormModal({
                                                                    title: t('REVERSE_GR_TITLE'),
                                                                    subtitle: `${t('P2P_TITLE')} · PO ${row.poId}`,
                                                                    fields: [
                                                                        {
                                                                            name: 'reverseType',
                                                                            label: t('REVERSE_GR_TYPE'),
                                                                            type: 'select',
                                                                            required: true,
                                                                            defaultValue: '102',
                                                                            options: [
                                                                                { label: '102 (Cancel GR)', value: '102' },
                                                                                { label: '122 (Return to vendor)', value: '122' },
                                                                                { label: '122R (Return & cancel)', value: '122R' },
                                                                            ],
                                                                        },
                                                                        {
                                                                            name: 'reasonCode',
                                                                            label: t('REVERSE_GR_REASON'),
                                                                            type: 'select',
                                                                            required: true,
                                                                            defaultValue: 'OVER_RECEIPT',
                                                                            options: [
                                                                                { label: 'OVER_RECEIPT', value: 'OVER_RECEIPT' },
                                                                                { label: 'QUALITY_REJECT', value: 'QUALITY_REJECT' },
                                                                                { label: 'VENDOR_ERROR', value: 'VENDOR_ERROR' },
                                                                                { label: 'WAREHOUSE_ERROR', value: 'WAREHOUSE_ERROR' },
                                                                                { label: 'DAMAGE', value: 'DAMAGE' },
                                                                                { label: 'OTHER', value: 'OTHER' },
                                                                            ],
                                                                        },
                                                                        {
                                                                            name: 'qty',
                                                                            label: t('REVERSE_GR_QTY'),
                                                                            type: 'number',
                                                                            required: false,
                                                                            defaultValue: quantities?.receivedQty || '',
                                                                        },
                                                                        {
                                                                            name: 'amount',
                                                                            label: t('REVERSE_GR_AMOUNT'),
                                                                            type: 'number',
                                                                            required: false,
                                                                            defaultValue: amounts?.grAmount || '',
                                                                        },
                                                                        {
                                                                            name: 'postingDate',
                                                                            label: t('REVERSE_GR_DATE'),
                                                                            type: 'date',
                                                                            required: true,
                                                                            defaultValue: new Date().toISOString().slice(0, 10),
                                                                        },
                                                                        {
                                                                            name: 'reference',
                                                                            label: t('REVERSE_GR_REF'),
                                                                            type: 'text',
                                                                            required: false,
                                                                            defaultValue: grEventId ? `GR-${grEventId}` : '',
                                                                        },
                                                                        {
                                                                            name: 'note',
                                                                            label: t('REVERSE_GR_NOTE'),
                                                                            type: 'textarea',
                                                                            required: false,
                                                                            defaultValue: '',
                                                                        },
                                                                    ],
                                                                    submitLabel: t('REVERSE_GR_SUBMIT'),
                                                                    onSubmit: async (val) => {
                                                                        const reason = [
                                                                            `type=${String(val.reverseType || '')}`,
                                                                            `reason=${String(val.reasonCode || '')}`,
                                                                            `qty=${String(val.qty || '')}`,
                                                                            `amount=${String(val.amount || '')}`,
                                                                            `date=${String(val.postingDate || '')}`,
                                                                            `ref=${String(val.reference || '')}`,
                                                                            `note=${String(val.note || '')}`,
                                                                        ].join(' | ');
                                                                        await uiAction.run({
                                                                            label: 'REVERSE_GR',
                                                                            traceToken: String(row.traceToken || `TRC-PO-${row.poId}`),
                                                                            subjectId: row.poId,
                                                                            action: async () => {
                                                                                await postP2PRollback({
                                                                                  poId: String(row.poId || ''),
                                                                                  triggerEventId: String(grEventId || ''),
                                                                                  reason: reason.trim(),
                                                                                  actor: 'USER',
                                                                                  qty: Number(val.qty),
                                                                                  amount: Number(val.amount),
                                                                                  traceToken: String(row.traceToken || `TRC-PO-${row.poId}`),
                                                                                  referenceId: String(row.poId || ''),
                                                                                  originalEventType: grEventType,
                                                                                });
                                                                                  return true;
                                                                              },
                                                                            onSuccess: async () => {
                                                                                await refresh();
                                                                                void loadP2PBackendRow(row.poId);
                                                                            },
                                                                            successMessage: 'Rollback requested.',
                                                                        });
                                                                    },
                                                                });
                                                            }}
                                                        >
                                                            {t('REVERSE_GR')}
                                                        </Button>
                                                        <Button variant="ghost" className="h-10 px-5 rounded-xl font-black text-[9px] uppercase" onClick={() => setP2pAuditPoId(null)}>{t('CLOSE')}</Button>
                                                    </div>
                                                </div>
                                                {p2pGate.blocked && (
                                                    <div className="mt-2 text-[10px] font-mono text-rose-700">
                                                        {t('BLOCKED')}: {p2pGate.reasons.join(' | ')}
                                                    </div>
                                                )}

                                                <div className="mt-5">
                                                    <ReadSideInspector
                                                        kind="P2P"
                                                        title={UI_TEXT.P2P_READSIDE_TITLE}
                                                        subtitle={t('P2P_READSIDE_SUBTITLE')}
                                                        idLabel="PO id"
                                                        idPlaceholder=""
                                                        initialId={String(row.poId || '')}
                                                        autoFetch={true}
                                                        idReadOnly={true}
                                                        searchLabel={t('READSIDE_REFRESH')}
                                                        fetcher={async (pid) => {
                                                            const res = await getP2PReadSideSummary(pid);
                                                            return { id: res.poId, traceToken: res.traceToken, steps: res.steps, issues: res.issues };
                                                        }}
                                                        steps={[
                                                            { key: 'PO_APPROVED', label: 'PO_APPROVED' },
                                                            { key: 'GOODS_RECEIPT', label: 'GOODS_RECEIPT' },
                                                            { key: 'INVOICE', label: 'INVOICE' },
                                                            { key: 'PAYMENT', label: 'PAYMENT' },
                                                        ]}
                                                    />
                                                </div>

                                                <div className="mt-5 rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
                                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Lifecycle timeline</div>
                                                    {p2pLifecyclePhases.length === 0 ? (
                                                        <div className="mt-3 text-[10px] font-bold text-slate-400">No lifecycle events yet.</div>
                                                    ) : (
                                                        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                                                            {p2pLifecyclePhases.map((phase) => (
                                                                <div key={phase.key} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                                                                    <div className="flex items-center justify-between gap-3">
                                                                        <div className="text-[11px] font-black text-slate-900">{phase.label}</div>
                                                                        <Badge status={phase.status} size="sm" />
                                                                    </div>
                                                                    {phase.events.length > 0 ? (
                                                                        <div className="mt-2 space-y-1">
                                                                            {phase.events.slice(-3).map((ev) => (
                                                                                <div key={`${phase.key}:${ev.id}`} className="text-[10px] font-mono text-slate-600">
                                                                                    {ev.eventType} · {ev.occurredOn.slice(0, 19)}
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    ) : (
                                                                        <div className="mt-2 text-[10px] font-bold text-slate-400">No events in this phase.</div>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>

                                                {(() => {
    const backendDetail =
        p2pBackendDetail && String(p2pBackendDetail.poId || '') === row.poId ? p2pBackendDetail : null;
    const localProj =
        p2pProjection && String(p2pProjection.key?.id || '') === row.poId ? p2pProjection : null;
    const anchor = backendDetail?.anchor || localProj?.anchor;
    const traceToken = backendDetail?.traceToken || localProj?.traceToken;
    const docs = backendDetail?.docs || localProj?.docs || [];
    const issues = backendDetail?.issues || localProj?.issues || [];
    const isClosed = backendDetail?.isClosed ?? localProj?.isClosed;
    const p2pGate = buildP2pGate(row, issues);
    const p2pCloseBlocked = Boolean(isClosed) || p2pGate.blocked;
    const p2pCloseTitle = isClosed ? t('BLOCKED_ALREADY_CLOSED') : p2pGate.reasons.join(' | ');
    const p2pFreezeBlocked = p2pGate.blocked;
    const p2pFreezeTitle = p2pGate.reasons.join(' | ');
    const p2pIssueActions = dedupeActions(
        issues.flatMap((it) => buildP2pIssueActions(it, row, traceToken || row.traceToken)),
    );
    if (!anchor || !traceToken || docs.length === 0) return null;

    return (
        <div className="mt-5 grid grid-cols-12 gap-4">
            <div className="col-span-12 md:col-span-5">
                <Card className="p-5 rounded-[2rem] border border-slate-100 bg-white">
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('AUDIT_ANCHOR')}</div>
                            <div className="mt-1 text-[11px] font-mono text-slate-800 break-all">
                                {anchor.primary.type}:{anchor.primary.id}
                            </div>
                            <div className="mt-2 text-[10px] font-mono text-slate-400 break-all">
                                related: po={row.poId}  gr={anchor.related?.grEventId || '-'}  iv={anchor.related?.invoiceEventId || '-'}  pay={anchor.related?.paymentEventId || '-'}  snap={anchor.related?.snapshotId || '-'}
                            </div>
                            <div className="mt-2 text-[10px] font-mono text-slate-500 break-all">TRACE: {traceToken}</div>
                        </div>
                        <div className="flex flex-col gap-2 shrink-0">
                            <Button
                                variant="outline"
                                className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-white"
                                onClick={async () => {
                                    const text = `${anchor.primary.type}:${anchor.primary.id}`;
                                    await uiAction.run({
                                        label: 'COPY_P2P_AUDIT_ANCHOR',
                                        traceToken,
                                        subjectId: row.poId,
                                        action: async () => {
                                            if (navigator?.clipboard?.writeText) {
                                                await navigator.clipboard.writeText(text);
                                            }
                                            return true;
                                        },
                                        successMessage: t('COPY_OK'),
                                    });
                                }}
                            >
                                {t('COPY')}
                            </Button>
                            <Button
                                className="h-10 px-4 rounded-2xl text-[10px] font-black uppercase bg-slate-900 text-white"
                                onClick={() => {
                                    setFocusContext({ focusPoId: row.poId, focusTraceToken: traceToken });
                                    if (onNavigate) onNavigate('integration_hub');
                                }}
                            >
                                {t('TRACE')}
                            </Button>
                        </div>
                    </div>
                </Card>
            </div>
            <div className="col-span-12 md:col-span-7">
                <div className="p-5 rounded-[2rem] bg-slate-50 border border-slate-100">
                    <div className="flex items-center justify-between gap-3">
                        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('P2P_DOC_VIEW_COMPRESSED')}</div>
                        <Badge status={isClosed ? 'CLOSED' : 'OPEN'} size="sm" />
                    </div>
                    <div className="mt-4 grid grid-cols-12 gap-2">
                        <div className="col-span-3 text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('DOC')}</div>
                        <div className="col-span-4 text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('ID')}</div>
                        <div className="col-span-2 text-right text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('AMOUNT')}</div>
                        <div className="col-span-3 text-right text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('STATUS')}</div>
                        {docs.map((d: any) => (
                            <React.Fragment key={`${String(d.docType)}:${String(d.docId)}`}>
                                <div className="col-span-3 text-[10px] font-mono text-slate-800">{String(d.docType)}</div>
                                <div className="col-span-4 text-[10px] font-mono text-slate-500 truncate">{String(d.docId)}</div>
                                <div className="col-span-2 text-right text-[10px] font-black text-slate-900">{Number(d.amount || 0).toLocaleString()}</div>
                                <div className="col-span-3 text-right"><Badge status={String(d.status)} size="sm" /></div>
                            </React.Fragment>
                        ))}
                    </div>
                    {docs.length > 0 && (
                        <div className="mt-4 rounded-2xl border border-slate-100 bg-white p-4">
                            {(() => {
                                const mismatchDetails = Array.isArray((backendDetail as any)?.mismatchDetails)
                                    ? (backendDetail as any).mismatchDetails
                                    : null;
                                if (mismatchDetails && mismatchDetails.length > 0) {
                                    return (
                                        <div>
                                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Mismatch details</div>
                                            <div className="mt-2 grid grid-cols-2 gap-2">
                                                {mismatchDetails.map((d: any) => (
                                                    <div key={String(d.label)} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                                                        <div className="text-[10px] font-mono text-slate-700">{String(d.label)}</div>
                                                        <div className="text-right">
                                                            {typeof d.deltaQty === 'number' && Math.abs(d.deltaQty) > 0.0001 && (
                                                                <div className="text-[10px] font-black text-rose-700">qty {Number(d.deltaQty).toLocaleString()}</div>
                                                            )}
                                                            {typeof d.deltaAmount === 'number' && Math.abs(d.deltaAmount) > 0.01 && (
                                                                <div className="text-[10px] font-black text-rose-700">amt {Number(d.deltaAmount).toLocaleString()}</div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                }

                                const docMap = docs.reduce((acc: Record<string, any>, d: any) => {
                                    const key = String(d.docType || '');
                                    acc[key] = d;
                                    return acc;
                                }, {});
                                const poAmt = Number(docMap.PURCHASE_ORDER?.amount || 0);
                                const grAmt = Number(docMap.GOODS_RECEIPT?.amount || 0);
                                const ivAmt = Number(docMap.AP_INVOICE?.amount || 0);
                                const payAmt = Number(docMap.AP_PAYMENT?.amount || 0);
                                const diffs = [
                                    { k: 'PO - GR', v: poAmt - grAmt },
                                    { k: 'PO - IV', v: poAmt - ivAmt },
                                    { k: 'GR - IV', v: grAmt - ivAmt },
                                    { k: 'IV - PAY', v: ivAmt - payAmt },
                                ].filter((d) => Math.abs(d.v) > 0.01);
                                if (diffs.length === 0) return null;
                                return (
                                    <div>
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Mismatch details (amount deltas)</div>
                                        <div className="mt-2 grid grid-cols-2 gap-2">
                                            {diffs.map((d) => (
                                                <div key={d.k} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                                                    <div className="text-[10px] font-mono text-slate-700">{d.k}</div>
                                                    <div className={`text-[10px] font-black ${Math.abs(d.v) < 0.01 ? 'text-slate-400' : 'text-rose-700'}`}>
                                                        {d.v.toLocaleString()}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>
                    )}
                    {Array.isArray(issues) && issues.length > 0 && (
                        <div className="mt-4">
                            <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{t('ISSUES')}</div>
                            <div className="mt-2 flex flex-wrap gap-2">
                                {issues.map((it: string) => (
                                    <span
                                        key={it}
                                        title={it}
                                        className="px-3 py-1 rounded-full bg-white border border-rose-200 text-[10px] font-mono text-rose-700"
                                    >
                                        {p2pIssueHint(it)}
                                    </span>
                                ))}
                            </div>
                            {p2pIssueActions.length > 0 && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {p2pIssueActions.map((a) => (
                                        <Button
                                            key={`p2p-issue-${a.id}`}
                                            variant="outline"
                                            className="h-8 px-3 rounded-xl text-[9px] font-black uppercase bg-white"
                                            onClick={a.onClick}
                                        >
                                            {a.label}
                                        </Button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
})()}

                                                {(() => {
                                                    const a = (p2pAudit as any)[row.poId];
                                                    if (!a) {
                                                        return <div className="mt-4 text-sm font-bold text-slate-400">No ledger entries posted for this PO yet.</div>;
                                                    }
                                                    const core = a.expectedCoreAccounts || {};
                                                    const coreRows = [
                                                        { k: 'PO_ACCRUAL_PENDING', v: core.PO_ACCRUAL_PENDING },
                                                        { k: 'ACCOUNTS_PAYABLE_GRNI', v: core.ACCOUNTS_PAYABLE_GRNI },
                                                        { k: 'ACCOUNTS_PAYABLE_TRADE', v: core.ACCOUNTS_PAYABLE_TRADE },
                                                        { k: 'INVENTORY_RAW', v: core.INVENTORY_RAW },
                                                        { k: 'CASH_AT_BANK', v: core.CASH_AT_BANK },
                                                    ];
                                                    const ruleBalance = a.ruleBalance || {};
                                                    const p2pRules = ['P2P_ACCRUAL', 'P2P_GR', 'P2P_MATCH', 'P2P_PAYMENT'];
                                                    return (
                                                        <div className="mt-5 grid grid-cols-12 gap-4">
                                                            <div className="col-span-12 md:col-span-6">
                                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Net balance by core account (DR-CR)</div>
                                                                <div className="mt-3 space-y-2">
                                                                    {coreRows.map(r => (
                                                                        <div key={r.k} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
                                                                            <div className="text-[10px] font-mono text-slate-700">{r.k}</div>
                                                                            <div className={`text-[11px] font-black ${Math.abs(Number(r.v || 0)) < 0.01 ? 'text-slate-400' : 'text-rose-700'}`}>
                                                                                {Number(r.v || 0).toLocaleString()}
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="col-span-12 md:col-span-6">
                                                                <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Rule balance (DR-CR) ?should be 0 for each posting</div>
                                                                <div className="mt-3 space-y-2">
                                                                    {p2pRules.map(rc => (
                                                                        <div key={rc} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
                                                                            <div className="text-[10px] font-mono text-slate-700">{rc}</div>
                                                                            <div className={`text-[11px] font-black ${Math.abs(Number(ruleBalance[rc] || 0)) < 0.01 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                                                {Number(ruleBalance[rc] || 0).toLocaleString()}
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="col-span-12">
                                                                <div className="mt-2 text-[9px] font-black text-slate-400 uppercase tracking-widest">Entries (latest)</div>
                                                                <div className="mt-3 space-y-2 max-h-72 overflow-y-auto">
                                                                    {a.entries.slice(-20).reverse().map((e: any) => (
                                                                        <div key={String(e.id)} className="p-3 rounded-2xl bg-white border border-slate-100">
                                                                            <div className="flex items-start justify-between gap-4">
                                                                                <div className="min-w-0">
                                                                                    <div className="text-[10px] font-black text-slate-800 uppercase truncate">{String(ruleCodeByVersionId[String(e.ruleVersionId)] || e.ruleVersionId)} ?{String(e.account)} ?{String(e.direction)}</div>
                                                                                    <div className="mt-1 text-[10px] font-mono text-slate-500 break-words">{String(e.description || '')}</div>
                                                                                </div>
                                                                                <div className="text-right shrink-0">
                                                                                    <div className="text-[11px] font-black text-slate-900">{Number(e.amount || 0).toLocaleString()}</div>
                                                                                    <div className="mt-1 text-[10px] font-mono text-slate-400">{toIso(e.postedAt || e.postingDate || new Date()).slice(0, 19)}</div>
                                                                                </div>
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        </div>
                                        );
                                    })()}
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* 4.  (GOV) */}
                {viewMode === 'GOV' && (
                    <div className="space-y-8 animate-in fade-in">
                        <div className="grid grid-cols-3 gap-6">
                            <Card className="p-8 bg-rose-950 text-white rounded-[2.5rem] h-40 flex flex-col justify-between border-none">
                                <div className="text-[10px] font-black text-rose-400 uppercase tracking-widest">Open</div>
                                <div className="text-5xl font-black italic">{tickets.filter(t=>t.status==='OPEN').length}</div>
                            </Card>
                            <Card className="p-8 bg-white rounded-[2.5rem] h-40 flex flex-col justify-between shadow-xl border-slate-100">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest"></div>
                                <div className="text-5xl font-black text-slate-900 italic">14.2<span className="text-sm">h</span></div>
                            </Card>
                        </div>
                        <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white">
                            <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-12 py-8 text-[9px] font-black uppercase italic">
                                <div className="col-span-3"></div>
                                <div className="col-span-4 px-10"></div>
                                <div className="col-span-2 text-center"></div>
                                <div className="col-span-3 text-right"></div>
                            </div>
                            <div className="divide-y divide-slate-100">
                                {visibleTickets.map(t => (
                                    <div key={t.id} className="grid grid-cols-12 py-8 px-12 items-center hover:bg-slate-50 transition-all">
                                        <div
                                            className="col-span-3 cursor-pointer"
                                            onClick={() => {
                                                handleOpenTicketDetail(t.id);
                                                return;
                                            }}
                                        >
                                            <div className="text-sm font-black text-slate-900 underline decoration-slate-200 underline-offset-4">{t.id}</div>
                                            <div className="text-[9px] text-slate-400 font-bold truncate">Subject: {t.triggerLogId}</div>
                                        </div>
                                        <div className="col-span-4 px-10">
                                            <p className="text-xs font-bold text-slate-600 italic">{t.description}</p>
                                        </div>
                                        <div className="col-span-2 text-center"><Badge status={t.status} size="sm" /></div>
                                        <div className="col-span-3 text-right flex gap-2 justify-end">
                                            {t.status === 'OPEN' && (
                                                <>
                                                    <Button onClick={() => financeGovernanceService.rejectTicket(t.id, 'Rejected by reviewer', 'ADMIN').then(refresh)} variant="danger" className="h-9 text-[9px] font-black rounded-xl px-4">Reject</Button>
                                                    <Button onClick={() => financeGovernanceService.resolveTicket(t.id, 'MANUAL_OVERRIDE', 'ADMIN').then(refresh)} className="h-9 text-[9px] font-black bg-indigo-600 text-white rounded-xl px-4">Approve</Button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    </div>
                )}

                {/* (Old GOV view block removed by patch rewrite above) */}
                {false && (
                    <div>
                        {(() => {
                            const _t = tickets[0];
                            return _t ? _t.id : '';
                        })()}
                    </div>
                )}

                {/* 5.  (LEDGER) */}
                {viewMode === 'LEDGER' && (
                    <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white animate-in slide-in-from-right-4">
                        <header className="px-12 py-8 bg-slate-50 border-b border-slate-100">
                            <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter"> (General Ledger)</h3>
                            <p className="text-[10px] text-slate-400 font-bold uppercase mt-1 tracking-widest italic"></p>
                        </header>
                        {ledgerSearchIsTrace && (
                            <div className="px-12 py-4 border-b border-slate-100">
                                {ledgerBackendLoading && (
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Loading backend ledger...</div>
                                )}
                                {!ledgerBackendLoading && ledgerBackendError && (
                                    <div className="text-[10px] font-black text-rose-600 uppercase tracking-widest">Backend ledger error: {ledgerBackendError}</div>
                                )}
                                {!ledgerBackendLoading && !ledgerBackendError && ledgerBackendEntries.length === 0 && (
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">No backend ledger entries for this trace.</div>
                                )}
                            </div>
                        )}
                        <div className="grid grid-cols-12 bg-slate-950 text-white/40 px-12 py-6 text-[9px] font-black uppercase tracking-widest border-b border-white/5 italic">
                            <div className="col-span-2"></div>
                            <div className="col-span-4 px-6"> / </div>
                            <div className="col-span-3"></div>
                            <div className="col-span-2 text-right"></div>
                            <div className="col-span-1 text-center"></div>
                        </div>
                        <div className="divide-y divide-slate-100 max-h-[700px] overflow-y-auto custom-scrollbar font-mono">
                            {visibleLedgerEntries.map((e, idx) => (
                                <div
                                    key={idx}
                                    className="grid grid-cols-12 py-6 px-12 items-center hover:bg-indigo-50/30 transition-colors cursor-pointer group"
                                    onClick={() => {
                                        if (e.source === 'backend') {
                                            openBackendLedgerDetail(e);
                                            return;
                                        }
                                        handleOpenLedgerDetail(e.id);
                                    }}
                                >
                                    <div className="col-span-2">
                                        <div className="text-xs font-bold text-slate-600">{new Date(e.date || Date.now()).toLocaleDateString()}</div>
                                        <div className="text-[10px] text-slate-400 mt-0.5">{e.id}</div>
                                    </div>
                                    <div className="col-span-4 px-6">
                                        <div className="text-xs font-black text-slate-900 uppercase group-hover:text-indigo-600 transition-colors underline decoration-slate-200 underline-offset-4">{e.description}</div>
                                        <div className="text-[8px] text-slate-400 mt-1 uppercase font-bold tracking-tighter">TRACE: {e.traceToken}</div>
                                    </div>
                                    <div className="col-span-3 text-xs font-bold text-slate-500 uppercase tracking-widest">{e.account}</div>
                                    <div className={`col-span-2 text-right text-sm font-black ${e.direction === 'CR' ? 'text-rose-500' : 'text-emerald-600'}`}>
                                        {e.direction === 'CR' ? '-' : '+'}{e.amount.toLocaleString()}
                                    </div>
                                    <div className="col-span-1 text-center"><Badge status={e.status} size="sm" /></div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* 8. Cost Management View (COSTING) */}
                {viewMode === 'COSTING' && (
                    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2">
                        <div className="grid grid-cols-3 gap-6">
                            <Card className="p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4"></div>
                                <div className="text-5xl font-black text-slate-900 tabular-nums">{costCenters.length}</div>
                                <div className="mt-3 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
                                    <div className="h-full w-[55%] bg-indigo-500" />
                                </div>
                            </Card>
                            <Card className="p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4"></div>
                                <div className="text-5xl font-black text-slate-900 tabular-nums">{standardCosts.length}</div>
                                <div className="mt-3 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
                                    <div className="h-full w-[68%] bg-indigo-500" />
                                </div>
                            </Card>
                            <Card className="p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4"></div>
                                <div className="text-5xl font-black text-slate-900 tabular-nums">{costVarianceData.filter(v => Math.abs(v.variancePct) > 5).length}</div>
                                <div className="mt-3 h-1.5 rounded-full bg-amber-100 overflow-hidden">
                                    <div className="h-full w-[42%] bg-amber-500" />
                                </div>
                            </Card>
                        </div>

                        <Card className="p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                            <div className="grid grid-cols-12 gap-4 items-end">
                                <div className="col-span-12 md:col-span-8">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search (Costing)</div>
                                    <SearchInput
                                        value={costingQuery}
                                        onChange={(e) => setCostingQuery(String((e.target as any).value || ''))}
                                        className="mt-2"
                                        placeholder="Search cost center / owner / sku / amount"
                                    />
                                </div>
                                <div className="col-span-12 md:col-span-4 flex items-center justify-end">
                                    <div className="text-[10px] font-mono text-slate-500">
                                        {visibleCostCenters.length}/{costCenters.length} CC | {visibleStandardCosts.length}/{standardCosts.length} SKU
                                    </div>
                                </div>
                            </div>
                        </Card>

                        <div className="grid grid-cols-2 gap-8">
                            {/* Cost Centers */}
                            <Card className="p-8 rounded-[3rem] shadow-2xl border-slate-100">
                                <div className="flex justify-between items-start mb-8">
                                    <div>
                                        <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter"> (COST CENTERS)</h3>
                                        <p className="text-[10px] text-slate-400 font-bold uppercase mt-2">Cost Center Management</p>
                                    </div>
                                    <Button
                                        onClick={() =>
                                            openFormModal({
                                                title: 'Create Cost Center',
                                                subtitle: 'Create Cost Center',
                                                fields: [
                                                    { name: 'id', label: 'ID', type: 'text', placeholder: 'CC-FAC-SHANGHAI', required: false },
                                                    { name: 'name', label: 'Name', type: 'text', placeholder: 'Shanghai Factory', required: true },
                                                    { name: 'owner', label: 'Owner', type: 'text', placeholder: 'EMP-001', defaultValue: 'ADMIN', required: true },
                                                    { name: 'description', label: 'Description', type: 'textarea', placeholder: 'Notes', required: false },
                                                ],
                                                submitLabel: 'Create',
                                                onSubmit: async (data) => {
                                                    await costingService.createCostCenter(data);
                                                    await refresh();
                                                },
                                            })
                                        }
                                        className="h-10 px-6 rounded-xl font-black text-[10px] uppercase bg-slate-900 text-white"
                                    >
                                        + Add
                                    </Button>
                                </div>
                                <div className="space-y-4 max-h-[500px] overflow-y-auto custom-scrollbar">
                                    {visibleCostCenters.map(cc => (
                                        <div key={cc.id} className="p-6 bg-slate-50 rounded-2xl border border-slate-200 hover:border-indigo-300 transition-all">
                                            <div className="flex justify-between items-start mb-3">
                                                <div>
                                                    <div className="text-lg font-black text-slate-900">{cc.master.name}</div>
                                                    <div className="text-[10px] font-bold text-slate-400 uppercase mt-1">ID: {cc.id}</div>
                                                </div>
                                                <Badge status={cc.master.status} />
                                            </div>
                                            <div className="grid grid-cols-2 gap-4 mt-4 text-[10px]">
                                                <div>
                                                    <div className="text-slate-400 uppercase font-black mb-1">Owner</div>
                                                    <div className="text-slate-900 font-bold">{cc.biz.owner}</div>
                                                </div>
                                                <div>
                                                    <div className="text-slate-400 uppercase font-black mb-1">YTD</div>
                                                    <div className="text-slate-900 font-bold">{cc.state.ytdActual.toLocaleString()}</div>
                                                </div>
                                            </div>
                                            {cc.biz.description && (
                                                <div className="mt-3 text-[10px] text-slate-500 italic">{cc.biz.description}</div>
                                            )}
                                            {cc.master.status === 'ACTIVE' && (
                                                <Button
                                                    variant="ghost"
                                                    className="mt-4 h-8 px-4 text-[9px] rounded-lg"
                                                    onClick={async () => {
                                                        if (window.confirm(`Archive cost center ${cc.master.name}?`)) {
                                                            await costingService.archiveCostCenter(cc.id);
                                                            await refresh();
                                                        }
                                                    }}
                                                >
                                                    Archive
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                                    {costCenters.length === 0 && (
                                        <div className="text-center py-12 text-slate-400 text-sm font-bold">No cost centers yet.</div>
                                    )}
                                </div>
                            </Card>

                            {/* Standard Costs */}
                            <Card className="p-8 rounded-[3rem] shadow-2xl border-slate-100">
                                <div className="flex justify-between items-start mb-8">
                                    <div>
                                        <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter"> (STANDARD COSTS)</h3>
                                        <p className="text-[10px] text-slate-400 font-bold uppercase mt-2">Standard Cost Maintenance</p>
                                    </div>
                                    <Button
                                        onClick={() =>
                                            openFormModal({
                                                title: 'Create Standard Cost',
                                                subtitle: 'Create Standard Cost',
                                                fields: [
                                                    { name: 'skuId', label: 'SKU ID', type: 'select', required: true, options: skuOptions },
                                                    { name: 'materialUnitCost', label: 'Material unit cost (CNY)', type: 'number', placeholder: '0.00', defaultValue: '0', required: true },
                                                    { name: 'laborUnitCost', label: 'Labor unit cost (CNY)', type: 'number', placeholder: '0.00', defaultValue: '0', required: true },
                                                    { name: 'overheadUnitCost', label: 'Overhead unit cost (CNY)', type: 'number', placeholder: '0.00', defaultValue: '0', required: true },
                                                    { name: 'currency', label: 'Currency', type: 'text', defaultValue: 'CNY', required: true },
                                                    { name: 'uom', label: 'UOM', type: 'text', defaultValue: 'Pcs', required: true },
                                                    { name: 'effectiveFrom', label: 'Effective from', type: 'date', required: false },
                                                    { name: 'reasoning', label: 'Reason', type: 'textarea', placeholder: 'Notes', required: false },
                                                ],
                                                submitLabel: 'Save',
                                                onSubmit: async (data) => {
                                                    await costingService.upsertStandardCost({
                                                        ...data,
                                                        effectiveFrom: data.effectiveFrom ? new Date(data.effectiveFrom) : new Date(),
                                                        traceToken: `TRC-FIN-COSTING-${Date.now()}`,
                                                    });
                                                    await refresh();
                                                },
                                            })
                                        }
                                        className="h-10 px-6 rounded-xl font-black text-[10px] uppercase bg-slate-900 text-white"
                                    >
                                        + Add
                                    </Button>
                                </div>
                                <div className="space-y-4 max-h-[500px] overflow-y-auto custom-scrollbar">
                                    {visibleStandardCosts.map(sc => (
                                        <div key={sc.id} className="p-6 bg-slate-50 rounded-2xl border border-slate-200 hover:border-emerald-300 transition-all">
                                            <div className="flex justify-between items-start mb-3">
                                                <div>
                                                    <div className="text-lg font-black text-slate-900">{sc.master.skuId}</div>
                                                    <div className="text-[10px] font-bold text-slate-400 uppercase mt-1">Ver: {sc.master.version}</div>
                                                </div>
                                                <Badge status={sc.master.status} />
                                            </div>
                                            <div className="grid grid-cols-3 gap-3 mt-4 text-[10px]">
                                                <div>
                                                    <div className="text-slate-400 uppercase font-black mb-1">Material</div>
                                                    <div className="text-slate-900 font-bold">{sc.biz.materialUnitCost.toFixed(2)}</div>
                                                </div>
                                                <div>
                                                    <div className="text-slate-400 uppercase font-black mb-1">Labor</div>
                                                    <div className="text-slate-900 font-bold">{sc.biz.laborUnitCost.toFixed(2)}</div>
                                                </div>
                                                <div>
                                                    <div className="text-slate-400 uppercase font-black mb-1">Overhead</div>
                                                    <div className="text-slate-900 font-bold">{sc.biz.overheadUnitCost.toFixed(2)}</div>
                                                </div>
                                            </div>
                                            <div className="mt-4 pt-4 border-t border-slate-200">
                                                <div className="flex justify-between items-center">
                                                    <div className="text-[10px] text-slate-400 uppercase font-black">Total</div>
                                                    <div className="text-xl font-black text-emerald-600">{sc.totalUnitCost.toFixed(2)}</div>
                                                </div>
                                            </div>
                                            <div className="text-[9px] text-slate-500 mt-2 italic">
                                                Effective: {sc.master.effectiveFrom.toLocaleDateString()}
                                            </div>
                                        </div>
                                    ))}
                                    {standardCosts.length === 0 && (
                                        <div className="text-center py-12 text-slate-400 text-sm font-bold">No standard costs yet.</div>
                                    )}
                                </div>
                            </Card>
                        </div>

                        {/* Cost Variance Analysis */}
                        {costVarianceData.length > 0 && (
                            <Card className="p-8 rounded-[3rem] shadow-2xl border-slate-100">
                                <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter mb-8"> (COST VARIANCE)</h3>
                                <div className="overflow-x-auto">
                                    <table className="w-full">
                                        <thead>
                                            <tr className="border-b-2 border-slate-200">
                                                <th className="text-left py-4 px-6 text-[10px] font-black text-slate-400 uppercase">SKU</th>
                                                <th className="text-right py-4 px-6 text-[10px] font-black text-slate-400 uppercase"></th>
                                                <th className="text-right py-4 px-6 text-[10px] font-black text-slate-400 uppercase"></th>
                                                <th className="text-right py-4 px-6 text-[10px] font-black text-slate-400 uppercase"></th>
                                                <th className="text-right py-4 px-6 text-[10px] font-black text-slate-400 uppercase"></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {costVarianceData.map((v, i) => (
                                                <tr key={i} className="border-b border-slate-100 hover:bg-slate-50">
                                                    <td className="py-4 px-6">
                                                        <div className="font-black text-slate-900">{v.skuName}</div>
                                                        <div className="text-[9px] text-slate-400">{v.skuId}</div>
                                                    </td>
                                                    <td className="py-4 px-6 text-right font-bold text-slate-900">{v.standardCost.toFixed(2)}</td>
                                                    <td className="py-4 px-6 text-right font-bold text-slate-900">{v.actualCost.toFixed(2)}</td>
                                                    <td className={`py-4 px-6 text-right font-black ${v.variance >= 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                                        {v.variance >= 0 ? '+' : ''}{v.variance.toFixed(2)}
                                                    </td>
                                                    <td className={`py-4 px-6 text-right font-black ${Math.abs(v.variancePct) > 5 ? 'text-rose-600' : 'text-slate-600'}`}>
                                                        {v.variancePct >= 0 ? '+' : ''}{v.variancePct.toFixed(1)}%
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </Card>
                        )}
                    </div>
                )}

                {/* 9. Budget Management View (BUDGET) */}
                {viewMode === 'BUDGET' && (
                    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2">
                        <div className="grid grid-cols-3 gap-6">
                            <Card className="p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Control Mode</div>
                                <div className="text-3xl font-black text-slate-900 tabular-nums">{budgetControlMode === 'HARD' ? 'HARD' : 'SOFT'}</div>
                                <div className="mt-3 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
                                    <div className={`h-full ${budgetControlMode === 'HARD' ? 'w-[85%] bg-indigo-600' : 'w-[55%] bg-indigo-500'}`} />
                                </div>
                            </Card>
                            <Card className="p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4"></div>
                                <div className="text-5xl font-black text-slate-900 tabular-nums">{budgetLines.length}</div>
                                <div className="mt-3 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
                                    <div className="h-full w-[62%] bg-indigo-500" />
                                </div>
                            </Card>
                            <Card className="p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4"></div>
                                <div className="text-5xl font-black text-slate-900 tabular-nums">{budgetEvaluations.filter(e => e.status === 'BREACH').length}</div>
                                <div className="mt-3 h-1.5 rounded-full bg-rose-100 overflow-hidden">
                                    <div className="h-full w-[38%] bg-rose-500" />
                                </div>
                            </Card>
                        </div>

                        <Card className="p-6 rounded-[2.5rem] bg-white border border-slate-100 shadow-sm">
                            <div className="grid grid-cols-12 gap-4 items-end">
                                <div className="col-span-12 md:col-span-8">
                                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Search (Budget)</div>
                                    <SearchInput
                                        value={budgetQuery}
                                        onChange={(e) => setBudgetQuery(String((e.target as any).value || ''))}
                                        className="mt-2"
                                        placeholder="Search cost center / rule / period / amount"
                                    />
                                </div>
                                <div className="col-span-12 md:col-span-4 flex items-center justify-end">
                                    <div className="text-[10px] font-mono text-slate-500">
                                        {visibleBudgetLines.length}/{budgetLines.length} lines | {visibleBudgetEvaluations.length}/{budgetEvaluations.length} evals
                                    </div>
                                </div>
                            </div>
                        </Card>

                        <div className="grid grid-cols-2 gap-8">
                            {/* Budget Control Settings */}
                            <Card className="p-8 rounded-[3rem] shadow-2xl border-slate-100">
                                <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter mb-8">Budget Control</h3>
                                <div className="space-y-6">
                                    <div>
                                        <div className="text-[10px] font-black text-slate-400 uppercase mb-4">Control Mode</div>
                                        <div className="flex gap-4">
                                            <button
                                                onClick={async () => {
                                                    await budgetService.setBudgetControlMode({ mode: 'SOFT' });
                                                    await refresh();
                                                }}
                                                className={`flex-1 h-16 rounded-2xl font-black text-xs uppercase transition-all ${
                                                    budgetControlMode === 'SOFT' 
                                                        ? 'bg-blue-600 text-white shadow-xl' 
                                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                                }`}
                                            >
                                                Soft
                                            </button>
                                            <button
                                                onClick={async () => {
                                                    await budgetService.setBudgetControlMode({ mode: 'HARD' });
                                                    await refresh();
                                                }}
                                                className={`flex-1 h-16 rounded-2xl font-black text-xs uppercase transition-all ${
                                                    budgetControlMode === 'HARD' 
                                                        ? 'bg-red-600 text-white shadow-xl' 
                                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                                }`}
                                            >
                                                Hard
                                            </button>
                                        </div>
                                        <div className="mt-4 text-[10px] text-slate-500 italic">
                                            {budgetControlMode === 'HARD'
                                                ? 'Hard mode blocks submissions when budget is exceeded.'
                                                : 'Soft mode allows submissions and flags breaches.'}
                                        </div>
                                    </div>
                                </div>
                            </Card>

                            {/* Budget Lines */}
                            <Card className="p-8 rounded-[3rem] shadow-2xl border-slate-100">
                                <div className="flex justify-between items-start mb-8">
                                    <div>
                                        <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter"> (BUDGET LINES)</h3>
                                        <p className="text-[10px] text-slate-400 font-bold uppercase mt-2">Budget Planning</p>
                                    </div>
                                    <Button
                                        onClick={() =>
                                            openFormModal({
                                                title: 'Create Budget Line',
                                                subtitle: 'Create Budget Line',
                                                fields: [
                                                    {
                                                        name: 'costCenterId',
                                                        label: 'Cost center',
                                                        type: 'select',
                                                        required: true,
                                                        options: costCenters.map((cc) => ({ label: `${cc.master.name} (${cc.id})`, value: cc.id })),
                                                    },
                                                    {
                                                        name: 'ruleCode',
                                                        label: 'Rule code',
                                                        type: 'select',
                                                        required: true,
                                                        options: [
                                                            { label: 'WIP_MATERIAL_ISSUE (material)', value: 'WIP_MATERIAL_ISSUE' },
                                                            { label: 'WIP_LABOR_APPLY (labor)', value: 'WIP_LABOR_APPLY' },
                                                            { label: 'WIP_OVERHEAD_APPLY (overhead)', value: 'WIP_OVERHEAD_APPLY' },
                                                            { label: 'P2P_ACCRUAL (accrual)', value: 'P2P_ACCRUAL' },
                                                        ],
                                                    },
                                                    { name: 'period', label: 'Period (YYYY-MM)', type: 'text', placeholder: '2024-12', required: true },
                                                    { name: 'capAmount', label: 'Cap amount (CNY)', type: 'number', placeholder: '100000', required: true },
                                                    { name: 'currency', label: 'Currency', type: 'text', defaultValue: 'CNY', required: true },
                                                ],
                                                submitLabel: 'Save',
                                                onSubmit: async (data) => {
                                                    await budgetService.upsertBudgetLine({ ...data, fiscalYear: 'FY2024' });
                                                    await refresh();
                                                    await refreshBudgetEvaluations();
                                                },
                                            })
                                        }
                                        className="h-10 px-6 rounded-xl font-black text-[10px] uppercase bg-slate-900 text-white"
                                    >
                                        + Add
                                    </Button>
                                </div>
                                <div className="space-y-4 max-h-[500px] overflow-y-auto custom-scrollbar">
                                    {visibleBudgetLines.map(line => {
                                        const evalResult = budgetEvaluations.find(e => 
                                            e.costCenterId === line.costCenterId && 
                                            e.ruleCode === line.ruleCode && 
                                            e.period === line.period
                                        );
                                        const usedAmount = evalResult?.usedAmount || 0;
                                        const remainingAmount = evalResult?.remainingAmount || line.capAmount;
                                        const usagePct = line.capAmount > 0 ? (usedAmount / line.capAmount) * 100 : 0;
                                        
                                        return (
                                            <div key={line.id} className="p-6 bg-slate-50 rounded-2xl border border-slate-200 hover:border-purple-300 transition-all">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div>
                                                        <div className="text-lg font-black text-slate-900">{line.costCenterId}</div>
                                                        <div className="text-[10px] font-bold text-slate-400 uppercase mt-1">
                                                            {line.ruleCode} | {line.period}
                                                        </div>
                                                    </div>
                                                    {evalResult?.status === 'BREACH' && (
                                                        <Badge status="BREACH" />
                                                    )}
                                                </div>
                                                <div className="space-y-3">
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-slate-400 uppercase font-black">Cap</span>
                                                        <span className="text-slate-900 font-bold">{line.capAmount.toLocaleString()}</span>
                                                    </div>
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-slate-400 uppercase font-black">Used</span>
                                                        <span className="text-slate-900 font-bold">{usedAmount.toLocaleString()}</span>
                                                    </div>
                                                    <div className="flex justify-between text-[10px]">
                                                        <span className="text-slate-400 uppercase font-black">Remaining</span>
                                                        <span className={`font-bold ${remainingAmount < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                                            {remainingAmount.toLocaleString()}
                                                        </span>
                                                    </div>
                                                    <div className="mt-4">
                                                        <div className="flex justify-between mb-2 text-[10px]">
                                                            <span className="text-slate-400 uppercase font-black">Usage</span>
                                                            <span className={`font-black ${usagePct > 100 ? 'text-rose-600' : usagePct > 80 ? 'text-amber-600' : 'text-slate-600'}`}>
                                                                {usagePct.toFixed(1)}%
                                                            </span>
                                                        </div>
                                                        <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                                                            <div 
                                                                className={`h-full transition-all ${
                                                                    usagePct > 100 ? 'bg-rose-500' : 
                                                                    usagePct > 80 ? 'bg-amber-500' : 
                                                                    'bg-emerald-500'
                                                                }`}
                                                                style={{ width: `${Math.min(100, usagePct)}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                    {budgetLines.length === 0 && (
                                        <div className="text-center py-12 text-slate-400 text-sm font-bold">No budget lines yet.</div>
                                    )}
                                </div>
                            </Card>
                        </div>
                    </div>
                )}
            </main>

            {/* Note: form dialogs are opened via global ModalProvider (single instance). */}
        </div>
    );
};

export const financePlugin: PluginDefinition = {
    id: 'finance',
    name: ' (FICO)',
    version: '72.6.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
    component: FinancePluginView
};
    
