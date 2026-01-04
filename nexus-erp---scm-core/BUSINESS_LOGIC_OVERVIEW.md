# Nexus ERP 业务逻辑概览

> **快速理解系统的核心业务逻辑和关键流程**

---

## 🎯 核心业务理念

### 1. 4-Table 数据分层

每个业务实体都遵循**四表结构**，实现关注点分离：

```
Master (主档)     → 我是谁？当前状态是什么？
Business (策略)   → 我应该如何计算？规则是什么？
State (轨迹)      → 我经历了什么？为什么变化？
Extension (因果)  → AI 怎么看？有什么建议？
```

### 2. 事件驱动的业财一体化

**核心流程**:
```
业务操作 → 领域事件 → Event Bus → Finance Capability → 自动记账
```

**示例**: 订单批准 → `OrderApproved@v1` → 自动生成应付账款预提

---

## 🔄 关键业务流程

### 1. 销售到收款 (O2C - Order to Cash)

**流程**:
1. **订单创建** (`OrderSubmitted`)
   - 触发: 生产需求推导 (`prodDemandCap`)

2. **订单批准** (`OrderApproved@v1`)
   - 触发: 应付账款预提 (`apAccrualCap`)
   - 触发: 自动记账 (`ledgerAutoPostCap`)

3. **发货** (`ShipmentDelivered@v1`)
   - 触发: 收入确认 (`revenueAccrualCap`)
   - 触发: 成本结转 (`O2C_FULFILL`)
   - 自动记账: 借: 应收账款 / 贷: 销售收入

4. **收款** (`OrderPaymentReceived@v1`)
   - 触发: 货款回笼 (`O2C_PAYMENT`)
   - 自动记账: 借: 银行存款 / 贷: 应收账款

### 2. 采购到付款 (P2P - Procure to Pay)

**流程**:
1. **采购申请** (`PurchaseRequestSubmitted@v1`)
   - 触发: 预算控制 (`budgetControlCap`)

2. **订单批准** (`OrderApproved@v1`)
   - 触发: 采购预提 (`P2P_ACCRUAL`)
   - 自动记账: 借: 在途物资 / 贷: 应付账款-暂估

3. **入库** (`PhysicalStockAdjusted@v1` + `reason: 'Inbound'`)
   - 触发: 入库资产确权 (`P2P_GR`)
   - 自动记账: 借: 原材料库存 / 贷: 在途物资

4. **发票接收** (`FinanceService.receiveInvoice`)
   - 创建: `FinancialInvoice` (状态: PENDING)

5. **发票匹配** (自动或手动)
   - 匹配 PO、GR、Invoice (三单匹配)

6. **支付释放** (`FinanceService.releasePayment`)
   - 发布: `ProcurementPaymentReleased@v1`
   - 自动记账: 借: 应付账款 / 贷: 银行存款

### 3. 生产执行 (MOM - Manufacturing Operations Management)

**流程**:
1. **工单创建** (基于销售订单)
   - 关联: 物料清单 (BOM)
   - 计算: 标准工时 (SMV)

2. **物料齐套检查** (`KittingService`)
   - 硬约束: 缺料时工单状态 = `LOCKED_BY_MTL`

3. **工序报工** (`ProcessCompleted@v1`)
   - 触发: 资产联动 (`assetInterlockCap`)
   - 触发: 计件工资推导 (`wageDerivationCap`)
   - 记录: `ProcessNodeState` (State 表)

4. **完工确认**
   - 触发: 费用发生 (`Expense_Incurred`)
   - 自动记账: 借: 生产成本 / 贷: 原材料、制造费用

### 4. 库存管理 (WMS - Warehouse Management)

**核心操作**:
- **入库**: `PhysicalStockAdjusted@v1` (类型: INBOUND_PO)
- **出库**: `PhysicalStockAdjusted@v1` (类型: OUTBOUND_SO)
- **调整**: `PhysicalStockAdjusted@v1` (类型: ADJUSTMENT)

**估值策略**:
- `STANDARD_COST`: 标准成本
- `MOVING_AVERAGE`: 移动平均
- `FIFO`: 先进先出

**自动记账**:
- 入库时: 借: 库存资产 / 贷: 在途物资
- 出库时: 借: 销售成本 / 贷: 库存资产

---

## 🧠 门控注意力机制

### 核心功能

门控注意力机制 (`GatedAttentionMechanism`) 是业财一体化过程中的**智能过滤器**，确保只有在关键业务事件发生时才触发自动记账。

### 门控公式

```
Y' = Y ⊙ σ(XWθ)
```

- **Y**: 原始记账金额
- **X**: 特征向量 (金额、惊奇值、置信度、领域)
- **Wθ**: 门控权重矩阵
- **σ**: Sigmoid 激活函数
- **Y'**: 调整后的记账金额

### 应用场景

1. **订单批准**: 如果订单金额异常 (惊奇值 > 60%)，拦截记账，需要人工审核
2. **发货确认**: 根据门控分数调整收入确认金额
3. **库存调整**: 过滤掉不重要的库存变化

### 门控决策流程

```
业务事件 → 计算惊奇值 → 计算门控分数 → 判断是否通过
    ├─ 通过 → 执行记账 (金额可能被调整)
    └─ 拦截 → 记录拒绝原因，等待人工审核
```

**详细文档**: 参见 `GATED_ATTENTION_GUIDE.md`

---

## 🧠 AI 集成点

### 1. 因果推理

**Causal Engine** 维护全局状态历史，支持：
- **因果溯源**: 通过 `traceCausalPath` 追踪问题根源
- **跨域关联**: 通过 `registerLink` 建立领域间关联
- **事实撤销**: 通过 `reverseFact` 支持财务冲销

### 2. 惊奇值计算

**Surprise Engine** 计算业务决策的异常偏离：
- 比对 `State` (实绩) 与 `Business` (期望)
- 生成 `Surprise_Value` (0~1)
- 存储在 `Extension` 表

### 3. AI 建议生成

- **Inbound AI Service**: 接入 Gemini API
- **Insight Agent**: 生成业务洞察
- **Causal Attribution**: 因果归因分析

---

## 💰 财务集成亮点

### 1. 穿透式分析

**库存资产穿透** (`getInventoryAssetValuation`):
- 物理库存事实 vs 财务总账余额
- 自动计算差异 (Reconciliation)
- 按类别汇总资产价值

### 2. 动态 CCC 计算

**现金循环周期** (`calculateCCC`):
- DIO: 库存周转天数
- DSO: 应收账款周转天数  
- DPO: 应付账款周转天数
- CCC = DIO + DSO - DPO

### 3. 自动记账规则

**PostingRule** 支持：
- 基于事件自动触发
- 支持公式计算
- 支持条件判断
- 版本控制

---

## 🔗 跨域协同机制

### 1. 能力注册 (Capability Registration)

```typescript
// 在 Registry.ts 中注册
causalEngine.registerCapability(ledgerAutoPostCap, [
    'OrderApproved@v1',
    'ShipmentDelivered@v1'
]);
```

### 2. 事件监听

当指定事件发生时，相关 Capability 自动执行：
- `OrderApproved@v1` → 采购预提记账
- `ShipmentDelivered@v1` → 收入确认 + 成本结转
- `PhysicalStockAdjusted@v1` → 库存资产确权

### 3. 因果链路

通过 `traceToken` 关联跨域操作：
- 销售订单 → 生产工单 → 物料出库 → 成本核算
- 采购订单 → 入库 → 发票 → 付款

---

## 📊 关键业务指标 (KPI)

### SCM KPI
- 预测准确率 (Forecast Accuracy)
- 安全库存覆盖率 (Safety Stock Coverage)
- 紧急插单比 (Expedite Ratio)
- 供应商交付及时率

### Finance KPI
- 库存资产价值 (Inventory Asset Value)
- 现金循环周期 (CCC)
- 应收账款周转天数 (DSO)
- 应付账款周转天数 (DPO)

### Production KPI
- 工单完成率
- 标准工时达成率 (SMV Achievement)
- 在制品 (WIP) 水平
- 设备利用率

---

## 🎨 UI 功能模块

### Dashboard (中枢控制台)
- **实时状态脉冲流**: 显示所有领域事件
- **因果链路可视化**: 追踪跨域关联
- **架构治理报告**: 系统健康度监控

### SCM (供应链大脑)
- **三道防线**: 需求预测、库存缓冲、交付敏捷
- **自制/外购分析**: Make vs Buy 决策支持
- **执行视图**: 采购、供应商、质量、物流、资产

### Finance (业财一体)
- **库存资产穿透**: 物理 vs 财务对账
- **CCC 仪表板**: 现金循环周期可视化
- **自动记账日志**: 查看所有自动生成的会计分录

### Inventory (库存管理)
- **库存总览**: 按类别、仓库汇总
- **移动历史**: 查看所有出入库记录
- **估值分析**: 不同估值策略对比

---

## 🔍 关键设计模式

### 1. 聚合根模式
每个领域都有一个 Aggregate Root，封装业务不变性：
- `FinanceAggregate`: 财务聚合
- `InventoryAggregate`: 库存聚合
- `OrderAggregate`: 订单聚合

### 2. 仓储模式
通过 Repository 接口隔离领域层和基础设施层：
- `FinanceRepo`: 财务数据访问
- `InventoryRepo`: 库存数据访问
- `SalesRepo`: 销售数据访问

### 3. 领域事件模式
状态变更通过 Domain Event 通知其他领域：
- 订单批准 → 触发财务预提
- 发货 → 触发收入确认
- 入库 → 触发资产确权

### 4. 能力插件模式
跨域协同通过 Capability 实现：
- 注册到 Causal Engine
- 监听特定事件类型
- 自动执行协同逻辑

---

## 📝 业务规则示例

### 1. 采购预提规则

**触发条件**: `OrderApproved@v1`

**执行逻辑**:
```typescript
借: 在途物资 (DR: IN_TRANSIT)
贷: 应付账款-暂估 (CR: AP_ACCRUAL_PENDING)
金额: 订单金额
```

### 2. 收入确认规则

**触发条件**: `ShipmentDelivered@v1`

**执行逻辑**:
```typescript
借: 应收账款 (DR: ACCOUNTS_RECEIVABLE)
贷: 销售收入 (CR: SALES_REVENUE)
金额: 订单总金额

借: 销售成本 (DR: COST_OF_GOODS_SOLD)
贷: 库存资产 (CR: INVENTORY_FINISHED)
金额: 估算成本 (订单金额 × 0.7)
```

### 3. 库存估值规则

**策略**: 移动平均 (MOVING_AVERAGE)

**计算逻辑**:
```
新平均成本 = (旧库存价值 + 新入库价值) / (旧数量 + 新数量)
```

---

## 🚀 扩展点

### 1. 添加新的记账规则

1. 在 `domains/finance/domain.ts` 中定义 `PostingRuleMaster` 和 `PostingRuleBusiness`
2. 在 `FinanceService.postWithRule` 中添加规则处理逻辑
3. 在 `LedgerAutoPostingCapability` 中注册事件监听

### 2. 添加新的领域能力

1. 实现 `ICapability<StateLog, void>` 接口
2. 在 `core/Registry.ts` 中注册到 Causal Engine
3. 指定监听的事件类型

### 3. 添加新的业务模块

1. 创建领域模型 (`domains/{domain}/domain.ts`)
2. 实现应用服务 (`application/{Domain}Service.ts`)
3. 实现 Repository (`infrastructure/{Domain}Repo.ts`)
4. 创建 UI 插件 (`plugins/{domain}/{Domain}Plugin.tsx`)
5. 注册到 Registry (`index.tsx`)

---

**文档版本**: 1.0  
**最后更新**: 2025-12-25

