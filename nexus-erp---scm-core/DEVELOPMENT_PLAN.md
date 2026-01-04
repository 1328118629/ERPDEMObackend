# Nexus ERP 下阶段开发路线图 (v21.0 - 执行闭环篇)

## 📌 当前架构状态 (Snapshot)
- **核心模式**：已实现 DDD 领域建模与 4-Table (M/B/S/E) 数据结构标准。
- **感知层**：已具备因果引擎 (Causal Engine) 和 惊奇值感知 (Surprise Engine)。
- **缺失点**：生产执行层颗粒度较粗，缺乏工序级/SKU矩阵级的数字化工单 (DWO)。

---

## ✅ Execution closures (A+B) — current status

### A) P2P (Procure-to-Pay) closure
- **GR (goods receipt)**: implemented via Inbound workstation (`inbound_ai` plugin) posting `PhysicalStockAdjusted@v1` with `referenceId=PO-*`.
- **IV (invoice receipt)**: implemented in Finance P2P view (`InvoiceReceived@v1`), stored as `FinancialInvoice` (supports multi-IV per PO).
- **3-way match**: derived by `FinanceCausalService.getP2PReconciliation()` (PO vs GR vs IV).
- **AP payment**: implemented as `ProcurementPaymentReleased@v1` + auto-posting rule `P2P_PAYMENT` (clears AP trade vs bank cash).
  - Supports **partial payment**: invoice keeps `paidAmount` and can be `PARTIAL` until fully paid.
  - Payment is blocked unless matchStatus == `MATCHED`.

### B) Production (WIP loop) closure
- **Issue materials**: `ProductionService.issueMaterials()` emits `MaterialsIssuedToMo@v1` and WIP postings run with `WIP_MATERIAL_ISSUE`.
- **Report completion**: `ProductionService.completeOperation()` emits `ProcessCompleted@v1` and posts labor/overhead absorption (`WIP_LABOR_APPLY`, `WIP_OVERHEAD_APPLY`).
- **Putaway finished goods**: `ProductionService.confirmPutaway()` + Inventory pulse triggers WIP close (`WIP_CLOSE_TO_FG`).
- **Quality coupling**: QMS auto-lot generation listens to Inventory pulses to create IQC/FQC lots.

---

## 🚀 阶段一：数字化工单 (DWO) 体系构建
**目标**：将排产指令转化为车间可操作的原子工票。

### 1. 领域模型扩展 (MOM Domain)
- [ ] **Master (身份)**: 实现 `WorkOrder` 实体，支持按 `Color/Size` 拆分批次。
- [ ] **Business (逻辑)**: 集成 IE 库的 SMV 数据，自动计算工单的标准成本与预估工时。
- [ ] **State (实绩)**: 建立 `ProcessNodeState` 表，实时捕捉“扫描-报工”向量。
- [ ] **Extension (因果)**: 关联“现场异常图片”与“AI 质量判定建议”。

### 2. UI 升级
- [ ] **移动端报工界面**: 专为车间平板/PDA 设计的高对比度操作面板。
- [ ] **电子工票看板**: 实时展示每一道工序的 WIP (在制品) 堆积情况。

---

## 📦 阶段二：物料齐套硬约束 (Kitting Interlock)
**目标**：消除“缺料开工”导致的生产熵增。

- [ ] **联动 WMS**: 引入 `KittingService`，工单必须关联具体的物料批次 (Batch ID)。
- [ ] **物理约束**: 若仓库未执行“发料确认”，MOM 系统的工单状态强行锁定为 `LOCKED_BY_MTL`。
- [ ] **因果归因**: 当工单延期时，自动向 SCM/SRM 追溯该批次原料的采购合同履行异常。

---

## 💰 阶段三：业财一体实绩核算 (Real-time FICO)
**目标**：从“过站报工”直接推演“财务损益”。

- [ ] **自动过账**: 每一道工序完工 (State 更新)，自动向 FICO 模块发送 `Expense_Incurred` 事件。
- [ ] **计件工资实时化**: 员工在 HRM 模块的绩效分值随工单完工实时波动。
- [ ] **成本穿透**: 能够查看任意一个工单的“料、工、费”实时占比。

---

## 🤖 阶段四：Titans 协同大脑进化
**目标**：从“数据展示”转向“自主纠偏”。

- [ ] **LTT (Learning at Test Time)**: AI 通过学习近期工单的平均耗时，自动修正 Business 表中的“标准 SMV”。
- [ ] **惊奇驱动调度**: 当 State 偏移度 > 30% 时，系统自动在“排产甘特图”中标记受灾区域，并生成“外包/加班”决策建议。

---
## 💼 业财一体化增强路线 (FICO Roadmap, v21.x+)
**目标**：把“业务流转”变成“可追溯、可核对、可训练”的财务事实流，逐步补齐成熟 ERP 的财务能力栈。

### 1) 当前未集成 / 待补齐能力清单
> 说明：这里的“未集成”指 **尚未形成端到端闭环**（业务事件 → 会计事实 → 报表/对账/管控），而不是“完全没有代码”。

- **成本管理**：标准成本、差异分析、成本中心核算
- **预算管理**：预算编制、预算控制、预算分析
- **资金管理**：现金流预测、银行对账
- **税务管理**：增值税、税务申报
- **固定资产**：资产卡片、折旧
- **财务报表**：三大报表、多维度管理报表
- **多币种 / 多账套**

### 2) 下一步开发计划（参考成熟 ERP：SAP/Oracle/用友/金蝶）
> 原则：优先级从高到低，先把“成本/预算”做成可落地的 **经营控制闭环**，再扩展到报表、资金、税务与资产。

| Phase | 优先级 | 主题 | 关键交付（MVP） | 验收口径（建议） |
|---|---:|---|---|---|
| 1 | 高 | 成本管理增强 | 标准成本维护；材料/人工/制造费用差异分析；成本中心核算 | 任意订单/工单可追溯“料工费”构成与差异来源，并能按成本中心汇总 |
| 2 | 高 | 预算管理 | 预算编制；预算控制（实时检查）；预算分析（预算 vs 实际） | 关键业务动作（采购/生产/费用）可触发预算占用/校验，超预算有明确阻断/放行审计 |
| 3 | 中 | 财务报表 | 三大报表（资产负债表、利润表、现金流量表）；多维度报表（成本中心/产品线/客户等） | 报表口径可配置、可复算，且报表来源与分录/事件可双向 drill-down |
| 4 | 中 | 资金管理 | 现金流预测；银行对账 | 订单-采购-生产-回款链路可生成现金流预测曲线；对账差异可定位到交易/分录 |
| 5 | 低 | 税务管理 | 税务计算；税务申报基础能力 | 税额可从业务单据与分录推导；申报数据可导出并可追溯来源 |
| 6 | 低 | 固定资产 | 资产卡片；折旧 | 资产入账、折旧分录、处置损益形成闭环并可审计 |

### 3) 与“因果内核/4-Table/事件驱动”的集成要求（落地约束）
- **事件驱动**：任何跨域财务影响必须由 Domain Event 触发，并写入可追溯日志（traceToken 可贯穿 O2C/P2P/M2M）。
- **4-Table 一致性**：财务类聚合根同样遵循 M/B/S/E 表结构，禁止把规则写死在 UI 或临时脚本中。
- **可核对**：任何报表数字都必须能下钻到“分录行/业务单据/原始事件”。
- **可训练**：关键判断（例如预算放行、差异归因、现金流预测修正）必须留下可学习的决策痕迹（Reason/Inputs/Outputs）。

---
> **执行准则**：严禁硬编码。所有状态变更必须产生 Domain Event 并记入 State 表。所有决策模型必须在 Business 表中可见。

## 🧱 ERP Core Completion Backlog (vNext) — “先补全功能”
**目标**：把 demo 从“闭环可演示”推进到“ERP 框架可落地”，先补齐 **主数据、可审计、可对账、可控** 四件事。

### Phase 0 — Auditability first (1-2 days)
- [ ] **P2P account audit panel**：在 Finance 的 P2P 对账里提供 “Audit” 展开面板，按 PO 输出：
  - 规则维度（`P2P_ACCRUAL/GR/MATCH/PAYMENT`）DR/CR 是否平衡
  - 核心科目余额（`PO_ACCRUAL_PENDING / AP_GRNI / AP_TRADE / INVENTORY_RAW / CASH_AT_BANK`）
  - 可 drill-down 到分录行（triggerEventId/traceToken/description）
- [ ] **Multi-invoice safe match**：`InvoiceReceived@v1` 触发 `P2P_MATCH` 时只补差额，避免多张发票导致 GRNI 残留。

**验收**：
- 任意 PO（含多张 IV、分次付款）在 Finance 的 Audit 里能解释：哪些科目余额应该为 0、哪些余额代表“未结清”。

### Phase 1 — Master Data governance (3-5 days)
- [ ] **SKU master normalization**：SKU 分类（RAW/PRODUCT/FG）、UoM、税码、计价币种统一；BOM 版本化（effectiveFrom/effectiveTo）。
- [ ] **Business partner masters**：Vendor/Customer 统一主数据（结算方式、税务属性、信用政策、对账周期）。
- [x] **Chart of accounts (lightweight)**：已新增 MDM 插件（`Master Data (MDM)`），可维护 COA/Tax Code/UoM（不改变现有字符串科目用法，便于后端迁移）。

**验收**：
- 任何业务单据/分录行的“科目/税码/UoM/币种”都有主数据来源，不再散落在 UI/脚本里。

### Phase 2 — WMS hardening (5-8 days)
- [ ] **Location/Bin**：库位/区域（QA/Blocked/Available）、上架/移库/冻结/解冻。
- [ ] **Batch/Lot**：批次号、有效期、批次追溯（入库批次→发料/发货）。
- [ ] **Cycle count**：盘点单、差异原因、差异过账（Inventory adjustment）与审计。

**验收**：
- 任意原料从入库批次到发料到消耗可追溯；盘点差异可追溯到调整事件与分录。

### Phase 3 — Procurement AP completeness (5-8 days)
- [ ] **Invoice pool**：多发票、红字/冲销、税票信息，支持按供应商对账单聚合。
- [ ] **Payment request + approval**：付款申请（分期/预付/尾款），审批链与审计。
- [ ] **Vendor statement reconciliation**：按供应商维度核对 GRNI/AP Trade/付款流水差异。

**验收**：
- 能按供应商生成“应付对账单”，差异可定位到 PO/GR/IV/Pay 的具体事件与分录。

### Phase 4 — Production execution granularity (8-12 days)
- [ ] **Routing + operation**：工艺路线/工序主数据；工序级报工与质检点。
- [ ] **Backflush / issue-return**：领料/退料、按工序/按批次消耗。
- [ ] **Cost roll-up**：工序级“料工费”归集到工单与产品，形成差异分析闭环。

**验收**：
- 任意工单可下钻到工序级的耗料/工时/费用与对应分录，且与库存/WMS 物理事实一致。

### Phase 5 — Controls & permissions (3-6 days)
- [ ] **Role-based access**：采购/仓库/财务/生产岗位权限。
- [ ] **Audit trails**：关键动作（approve/pay/rollback/adjust）必须记录 actor/reason/evidenceLink。

**验收**：
- 关键动作可审计、可追责；财务 rollback 有原因、有链路、有证据。