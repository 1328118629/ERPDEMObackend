# ERPDEMO — Causal ERP Kernel (DDD × 4-Table × Gated Attention)

This repo is a **hands-on ERP kernel** built for **causal traceability** and **AI-trainable operations**, not "Excel/JSON ERP".

## ✅ What you can run (today)

- **Nexus kernel UI (primary)**: `ERPDEMO/nexus-erp---scm-core` (Vite + React)
  - Multi-domain ERP cockpit (Sales/Inventory/Procurement/Production/Finance)
  - Gated attention lab (math verification)
  - P2P 3‑way match (PO/GR/IV) + governance tickets
  - WMS ↔ Production material issue & putaway
  - Sales outbound shipment (OUTBOUND_SO) → Finance O2C triggers
  - Independent **SKURegistry** (Master/Business/Extension/State vector)
- **Backend (secondary)**: `ERPDEMO/backend` (NestJS + GraphQL + Prisma) — **health endpoint OK**, DB auth needs follow-up

## 🚀 Quick start (Windows / PowerShell)

### Run Nexus UI (recommended)

```powershell
cd D:\CS\ERPDEMO\nexus-erp---scm-core
npm install
npm run dev -- --port 3002
```

Open: `http://localhost:3002`

### Run Backend (optional)

```powershell
cd D:\CS\ERPDEMO\backend
npm install
npm run start:dev
```

Health: `http://localhost:4000/health`

## 🧠 Architecture: DDD + 4-Table kernel (trainable)

We model each domain with a **4-table alignment**:

- **Master**: stable identity + core attributes (index-friendly)
- **Business**: bounded-context semantics + causal features + gating inputs
- **Extension**: anti-fragile notes / evidence / surprise stats / human overrides
- **State**: vector snapshot + trajectory (stable dims for ML)

Cross-domain coordination is via **StateLog pulses** (`CausalEngine.publishState`), carrying `traceToken` for causal replay.

## 📌 Progress Tracker (keep your attention here)

### ✅ Completed - Core Business Modules

#### Sales (订单管理)
- Order lifecycle state machine (PENDING_AUDIT → PROTOTYPING → MASS_PRODUCTION → WMS_PUSHED → SHIPPED → COMPLETED)
- Order pre-planning (sample MO + mass MO + BOM material calculation + lead time estimation)
- Cross-module navigation (Design/Planning/Procurement/Production/Finance)
- Serialized workflow UI (1.计划 → 2.设计 → 3.采购 → 4.生产 → 5.财务)
- Order detail drawer with tabs (Overview/Production/Materials/Finance/Trace)
- Flow log display (all lifecycle events with domain color coding)
- Customer selection from CRM master data
- Credit limit check at shipment (not order entry)
- Order auto-bootstrap (auto-generates pre-plan, POs, MOs, financial plan pulse)

#### Production (生产管理)
- Multi-step workflow (领料 → 日报工 → 入库确认)
- Material issue from inventory (BOM-aware, RecipeService priority)
- Daily production reporting with traceability (7-day chart)
- Worker assignment from Personnel module
- Outsourcing support (PAUSED status, vendor tracking)
- APS integration (capacity-aware scheduling)
- Permission checks for all critical operations (audit trail)

#### Procurement (采购管理)
- PO creation with supplier qualification gate
- Approval workflow with IAM permission checks
- Supplier qualification status tracking
- Inline debug notes for blocked approvals
- P2P 3-way match (PO/GR/IV) with reconciliation UI

#### Inventory (库存管理)
- Manual stock adjustment (remark required)
- Material issue to production
- Putaway from production
- Outbound shipment for sales
- SKU assetization (via SKURegistry)

#### Finance (财务管理)
- **P2P (Procurement-to-Payment)**:
  - PO accrual (P2P_ACCRUAL)
  - GR asset recognition (P2P_GR)
  - Invoice matching (P2P_MATCH)
  - 3-way reconciliation with status machine
- **O2C (Order-to-Cash)**:
  - Revenue recognition at shipment (O2C_REVENUE)
  - COGS alignment with WMS outbound cost (O2C_FULFILL)
  - AR state tracking (openAR at shipment, cleared at payment)
- **WIP (Work-in-Progress)**:
  - Material issue to WIP (WIP_MAT_ISSUE)
  - Labor/overhead allocation (WIP_LABOR, WIP_OVERHEAD_APPLY)
  - WIP close to finished goods (WIP_CLOSE_TO_FG)
  - Explainable allocation policy (versioned, configurable)
- **Governance**:
  - Gated attention mechanism (rolling mean baseline + gate+amount modulation)
  - Auto ArbitrationTicket creation on gate failures
  - Rollback mechanism (red-storno) with warnings
  - Manual audit notes (Extension table)
  - Structured decision capture (reasonCode, evidenceLinks, decisionNote)

#### CRM (客户关系管理)
- Customer 360 view (master + contacts + addresses + activity timeline)
- Customer hierarchy (parent/child accounts)
- Credit limit management
- CRM cases (via ArbitrationTicket)
- Evidence bundle (orders/events/WMS/ledger correlation)
- Account Group rollup view
- Customer Portal Preview (read-only order asset bundle)

#### Planning (计划管理)
- MRP (Material Requirements Planning): net requirements calculation from Sales/Inventory/Production
- One-click execution (BUY/MAKE recommendations)
- APS (Advanced Planning and Scheduling): capacity-aware scheduling
- Recipe/BOM MDM: explicit BOM definition with validation

#### Quality (质量管理)
- Auto-inspection lot creation (IQC/FQC/OQC) based on events
- FPY calculation
- Inspection source tracking (sourceEventId, sourceEventType)

#### Logistics (物流管理)
- Shipment tracking with traceToken
- Automatic GR upon delivery for PO-related shipments
- Shipment status state machine

#### IAM (权限管理)
- User roles and permissions
- Permission checks for critical operations
- AccessDenied@v1 pulses on failures
- User switcher for testing

#### SKU Registry (SKU资产化)
- Independent 4-table structure (SkuAssetMaster/Business/Extension/State)
- Event snapshots at every business step
- Component graph reconstruction (product → components)
- Anomaly-first timeline view
- Full lifecycle trace explorer (Item SKU / Order SKU / Process SKU)

### 🔄 In Progress - Finance-Business Integration Gaps

#### Current Integration Status

**✅ Fully Integrated:**
- P2P: PO → GR → IV → Payment (complete loop)
- O2C: Order → Shipment → Revenue/COGS → Payment (complete loop)
- WIP: Material Issue → Labor/Overhead → Putaway → FG (complete loop)
- Governance: Gate failures → Tickets → Decisions (complete loop)

**⚠️ Partially Integrated:**
- **Cost Accounting**: WIP allocation exists, but no standard cost vs actual cost variance analysis
- **Budget Control**: Budget control capability exists, but no budget planning/analysis UI
- **Profit Analysis**: CorporatePnLService exists, but no detailed cost center/profit center management

**❌ Not Yet Integrated:**
- **Cost Management**:
  - Standard cost maintenance
  - Cost variance analysis (material/labor/overhead variances)
  - Cost center accounting
  - Activity-based costing (ABC)
- **Budget Management**:
  - Budget planning/forecasting
  - Budget vs actual analysis
  - Budget approval workflow
- **Cash Management**:
  - Cash flow forecasting
  - Bank reconciliation
  - Payment planning
- **Tax Management**:
  - VAT/TAX calculation
  - Tax reporting
  - Multi-tax rate support
- **Fixed Assets**:
  - Asset master data
  - Depreciation calculation
  - Asset disposal/transfer
- **Financial Reporting**:
  - Balance sheet generation
  - Income statement (P&L)
  - Cash flow statement
  - Multi-dimensional reporting (by cost center, profit center, product line)
- **Multi-currency/Multi-company**:
  - Currency conversion
  - Exchange rate management
  - Intercompany transactions
  - Consolidated reporting

### 📋 Next Development Plan (参考成熟ERP: SAP/Oracle/用友/金蝶)

#### Phase 1: Cost Management Enhancement (优先级: 高)
**目标**: 完善成本核算体系，实现标准成本与实际成本的差异分析

1. **Standard Cost Maintenance** (标准成本维护)
   - SKU standard cost (material/labor/overhead)
   - Cost versioning (effective date ranges)
   - Cost rollup (BOM cost calculation)
   - Integration: `RecipeService` → standard cost calculation

2. **Cost Variance Analysis** (成本差异分析)
   - Material variance (price variance, usage variance)
   - Labor variance (rate variance, efficiency variance)
   - Overhead variance (spending variance, volume variance)
   - Variance reporting UI in Finance module

3. **Cost Center Accounting** (成本中心核算)
   - Cost center master data (4-table structure)
   - Cost allocation rules (direct/indirect allocation)
   - Cost center reporting (actual vs budget vs standard)

**实现路径**:
- Extend `WipAllocationPolicyService` to support standard cost
- Create `CostVarianceService` for variance calculation
- Create `CostCenterService` with 4-table structure
- Add cost variance UI in Finance plugin

#### Phase 2: Budget Management (优先级: 高)
**目标**: 实现预算编制、控制和分析的完整闭环

1. **Budget Planning** (预算编制)
   - Budget template definition
   - Budget versioning (FY2024, FY2025, etc.)
   - Budget entry UI (by cost center, account, period)
   - Budget approval workflow (via ArbitrationTicket)

2. **Budget Control** (预算控制)
   - Real-time budget check (enhance existing `budgetControlCap`)
   - Budget alerts (via ArbitrationTicket)
   - Budget override (with approval)

3. **Budget Analysis** (预算分析)
   - Budget vs Actual reporting
   - Variance analysis (by period, by cost center)
   - Budget utilization dashboard

**实现路径**:
- Create `BudgetService` with 4-table structure
- Enhance `budgetControlCap` to use real budget data
- Add budget planning UI in Finance plugin
- Add budget analysis dashboard

#### Phase 3: Financial Reporting (优先级: 中)
**目标**: 生成标准财务报表，支持多维度分析

1. **Financial Statements** (财务报表)
   - Balance Sheet (资产负债表)
   - Income Statement / P&L (利润表)
   - Cash Flow Statement (现金流量表)
   - Trial Balance (试算平衡表)

2. **Multi-dimensional Reporting** (多维度报表)
   - By cost center / profit center
   - By product line / SKU
   - By customer / supplier
   - By time period (daily/weekly/monthly/quarterly/yearly)

3. **Report Generation** (报表生成)
   - Real-time report calculation
   - Report export (PDF/Excel)
   - Report scheduling

**实现路径**:
- Create `FinancialReportingService` for statement generation
- Extend `FinanceService` with account balance queries
- Add reporting UI in Finance plugin
- Use existing `CorporatePnLService` as foundation

#### Phase 4: Cash Management (优先级: 中)
**目标**: 实现现金流预测和银行对账

1. **Cash Flow Forecasting** (现金流预测)
   - AR collection forecast (based on payment terms)
   - AP payment forecast (based on PO due dates)
   - Net cash flow projection (by period)

2. **Bank Reconciliation** (银行对账)
   - Bank statement import
   - Auto-matching (by amount, date, reference)
   - Manual reconciliation UI
   - Reconciliation report

**实现路径**:
- Create `CashFlowService` for forecasting
- Create `BankReconciliationService` with 4-table structure
- Add cash management UI in Finance plugin
- Integrate with existing AR/AP data

#### Phase 5: Tax Management (优先级: 低)
**目标**: 支持税务计算和申报

1. **Tax Calculation** (税务计算)
   - VAT/TAX rate configuration
   - Tax calculation on transactions (sales/purchase)
   - Tax reporting (by period, by type)

2. **Tax Compliance** (税务合规)
   - Tax return preparation
   - Tax filing support

**实现路径**:
- Extend `FinanceService` with tax calculation
- Create `TaxService` with tax rate master data
- Add tax reporting UI

#### Phase 6: Fixed Assets (优先级: 低)
**目标**: 固定资产管理

1. **Asset Master** (资产主数据)
   - Asset card (4-table structure)
   - Asset category / depreciation method
   - Asset location / custodian

2. **Depreciation** (折旧)
   - Depreciation calculation (straight-line, declining balance, etc.)
   - Depreciation posting (monthly/quarterly)
   - Depreciation report

**实现路径**:
- Create `FixedAssetService` with 4-table structure
- Add depreciation calculation logic
- Add asset management UI

### 🎯 Integration Architecture Principles

1. **Event-Driven Integration**: All finance postings triggered by business events (StateLog pulses)
2. **4-Table Consistency**: All domains use Master/Business/Extension/State structure
3. **Causal Traceability**: Every transaction linked via `traceToken` for full replay
4. **Gated Attention**: Finance postings go through gate mechanism for anomaly detection
5. **Governance Loop**: Gate failures → Tickets → Decisions → Actions (complete loop)

### 📊 Current Module Coverage

| Module | Status | Finance Integration | Notes |
|--------|--------|---------------------|-------|
| Sales | ✅ Complete | ✅ O2C (Revenue/COGS/AR) | Order lifecycle + pre-plan |
| Production | ✅ Complete | ✅ WIP (Material/Labor/Overhead) | Multi-step workflow |
| Procurement | ✅ Complete | ✅ P2P (Accrual/GR/Match/AP) | Supplier qualification gate |
| Inventory | ✅ Complete | ✅ Valuation | SKU assetization |
| Finance | ✅ Core Complete | ✅ Self | P2P/O2C/WIP loops |
| CRM | ✅ Complete | ✅ AR state | Customer 360 + cases |
| Planning | ✅ Beta | ⚠️ Partial | MRP/APS, no budget integration |
| Quality | ✅ Complete | ⚠️ Partial | Auto-inspection, no cost impact |
| Logistics | ✅ Complete | ⚠️ Partial | Shipment tracking, no freight cost |
| IAM | ✅ Complete | ✅ Audit trail | Permission checks |
| SKU Registry | ✅ Complete | ✅ Asset tracking | Full lifecycle snapshots |

### 🔧 Repo layout (high-level)

```
ERPDEMO/
├── nexus-erp---scm-core/     # Primary: Nexus kernel UI (in-memory)
├── backend/                 # Secondary: NestJS GraphQL + Prisma
├── frontend/                # Legacy/basic React frontend (not primary)
└── docker/                  # Postgres/Redis/RabbitMQ dev compose
```

## 🧪 How to verify key flows (UI)

### P2P 3‑way match (PO/GR/IV)
- Finance → **P2P对账**
- Use built-in self-test + SIM GR / RECEIVE IV buttons

### WMS manual adjustment
- Inventory → click **🧾 调整库存**
- Remark required → generates ADJUSTMENT movement + causal pulse

### WMS → Production
- Production → open a MO
- Use **Issue Materials** + **Complete & Putaway**

### Sales outbound shipment
- Sales → click **📦 确认发货**
- This executes WMS outbound and then publishes `ShipmentDelivered@v1`

### Order lifecycle
- Sales → Create order → Pre-plan → Generate documents (Planning/Procurement/Production)
- View order detail drawer → See serialized workflow (1→2→3→4→5)
- Check flow log → See all lifecycle events with domain colors
