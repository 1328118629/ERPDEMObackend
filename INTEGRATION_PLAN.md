# 🎯 业财一体化集成计划（渐进式，避免破坏性重构）

## 📊 当前状态分析

### ✅ 已完成
1. **门控注意力机制**：数学验证通过，仲裁工单自动创建
2. **前端架构**：nexus-erp---scm-core 完整运行（内存存储）
3. **后端基础**：ERPDEMO/backend 有 GraphQL + Prisma + PostgreSQL

### ⚠️ 待集成
- **数据存储**：前端内存 → 后端 PostgreSQL
- **API 连接**：前端服务 → GraphQL API
- **领域模型映射**：前端领域模型 → Prisma Schema

---

## 🗺️ 集成策略：**渐进式迁移（Incremental Migration）**

### 原则
1. **保持前端可运行**：每次只迁移一个模块
2. **双写模式**：先写内存，再写后端（确保回滚）
3. **接口抽象**：通过 Repository 接口隔离变化
4. **小步快跑**：每次迁移后立即验证

---

## 📋 阶段 1：财务模块（Finance）集成（优先级最高）

### 1.1 扩展 Prisma Schema

```prisma
// 财务聚合根
model FinanceAggregate {
  id            String   @id @default(uuid())
  fiscalPeriodId String @unique
  budgetTotalCap Decimal @db.Decimal(15, 2)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  ledgerEntries    LedgerEntry[]
  postingRules      PostingRule[]
  snapshots         FinancialContextSnapshot[]
  invoices          FinancialInvoice[]
  arbitrationTickets ArbitrationTicket[]

  @@map("finance_aggregates")
}

// 总账分录
model LedgerEntry {
  id                String   @id
  date              DateTime
  traceToken        String
  triggerEventId    String
  ruleVersionId     String
  contextSnapshotId String
  account           String
  direction         String   // DR | CR
  amount            Decimal  @db.Decimal(15, 2)
  description       String
  status            String   // COMMITTED | PENDING_ARBITRATION | REVERSED
  createdAt         DateTime @default(now())

  aggregate         FinanceAggregate @relation(fields: [aggregateId], references: [id])
  aggregateId       String

  @@index([ruleVersionId, contextSnapshotId])
  @@index([traceToken])
  @@map("ledger_entries")
}

// 记账规则
model PostingRule {
  id            String   @id
  code          String   // P2P_ACCRUAL, P2P_GR, etc.
  version       String
  status        String   // ACTIVE | ARCHIVED
  drAccount     String
  crAccount     String
  formula       String?
  conditions    Json?
  lastUpdatedAt DateTime
  createdAt     DateTime @default(now())

  aggregate     FinanceAggregate @relation(fields: [aggregateId], references: [id])
  aggregateId   String

  @@unique([code, version])
  @@map("posting_rules")
}

// 财务上下文快照
model FinancialContextSnapshot {
  id              String   @id
  sourceId        String
  taxRate         Decimal  @db.Decimal(5, 4)
  currency        String
  exchangeRate    Decimal  @db.Decimal(10, 4)
  valuationMethod String   // FIFO | AVG | STD
  timestamp       DateTime
  metadata        Json?

  aggregate       FinanceAggregate @relation(fields: [aggregateId], references: [id])
  aggregateId     String

  @@index([sourceId])
  @@map("financial_context_snapshots")
}

// 财务发票
model FinancialInvoice {
  id          String   @id
  invoiceNo   String   @unique
  poId        String
  vendorId    String
  amount      Decimal  @db.Decimal(15, 2)
  taxAmount   Decimal  @db.Decimal(15, 2)
  receivedAt  DateTime
  status      String   // PENDING | MATCHED | PAID

  aggregate   FinanceAggregate @relation(fields: [aggregateId], references: [id])
  aggregateId String

  @@map("financial_invoices")
}

// 仲裁工单
model ArbitrationTicket {
  id                String   @id
  sourceTraceToken  String
  triggerLogId      String
  domainId          String
  category          String   // MATCH_GAP | SURPRISE_OFFSET | RISK_ALERT
  description       String   @db.Text
  status            String   // OPEN | INVESTIGATING | RESOLVED | VOID
  severity          String   // LOW | MED | HIGH | CRITICAL
  createdAt         DateTime @default(now())
  resolvedAt        DateTime?
  resolutionAction  String?
  responsibleActor  String?

  aggregate         FinanceAggregate @relation(fields: [aggregateId], references: [id])
  aggregateId       String

  @@index([status, severity])
  @@map("arbitration_tickets")
}

// 领域事件日志（StateLog）
model StateLog {
  id              String   @id
  eventType       String
  domainId        String
  traceToken      String
  subjectId       String
  causalParent    String?
  triggerEventId  String?
  gateTraceId     String?
  decisionOutput  Json
  confidence      Decimal  @db.Decimal(5, 4)
  occurredOn      DateTime
  status          String   // SUGGESTED | PENDING | COMMITTED | REJECTED | EXCEPTION
  policyVersion   String?

  @@index([eventType, domainId])
  @@index([traceToken])
  @@index([subjectId])
  @@index([occurredOn])
  @@map("state_logs")
}
```

### 1.2 创建 GraphQL Schema

```graphql
type FinanceAggregate {
  id: ID!
  fiscalPeriodId: String!
  budgetTotalCap: Float!
  ledgerEntries: [LedgerEntry!]!
  postingRules: [PostingRule!]!
  snapshots: [FinancialContextSnapshot!]!
  invoices: [FinancialInvoice!]!
  arbitrationTickets: [ArbitrationTicket!]!
}

type LedgerEntry {
  id: ID!
  date: DateTime!
  traceToken: String!
  account: String!
  direction: String!
  amount: Float!
  description: String!
  status: String!
}

type PostingRule {
  id: ID!
  code: String!
  version: String!
  drAccount: String!
  crAccount: String!
}

type ArbitrationTicket {
  id: ID!
  sourceTraceToken: String!
  category: String!
  description: String!
  status: String!
  severity: String!
  createdAt: DateTime!
}

type Query {
  getFinanceAggregate(fiscalPeriodId: String!): FinanceAggregate
  getLedgerEntries(fiscalPeriodId: String!, ruleCode: String, sourceId: String): [LedgerEntry!]!
  getArbitrationTickets(fiscalPeriodId: String!, status: String): [ArbitrationTicket!]!
  calculateRollingMean(fiscalPeriodId: String!, ruleCode: String!, sourceId: String!, windowSize: Int): Float
}

type Mutation {
  postWithRule(input: PostWithRuleInput!): LedgerEntry!
  createArbitrationTicket(input: CreateArbitrationTicketInput!): ArbitrationTicket!
  publishStateLog(input: StateLogInput!): StateLog!
}
```

### 1.3 实现 Repository 适配器（双写模式）

```typescript
// infrastructure/FinanceRepoAdapter.ts
class FinanceRepoAdapter implements IFinanceRepository {
  private memoryRepo = financeRepo;  // 保留内存存储
  private apolloClient: ApolloClient<any>;  // GraphQL客户端

  async getFiscalPeriod(periodId: string): Promise<FinanceAggregate> {
    // 1. 先尝试从后端获取
    try {
      const { data } = await this.apolloClient.query({
        query: GET_FINANCE_AGGREGATE,
        variables: { fiscalPeriodId: periodId }
      });
      return this.mapToDomain(data.getFinanceAggregate);
    } catch (error) {
      // 2. 如果失败，回退到内存存储
      console.warn('[FinanceRepo] Backend unavailable, using memory:', error);
      return this.memoryRepo.getFiscalPeriod(periodId);
    }
  }

  async save(agg: FinanceAggregate): Promise<void> {
    // 双写：先写内存（保证前端可用），再写后端
    await this.memoryRepo.save(agg);
    
    try {
      await this.apolloClient.mutate({
        mutation: SAVE_FINANCE_AGGREGATE,
        variables: { input: this.mapToGraphQL(agg) }
      });
    } catch (error) {
      console.warn('[FinanceRepo] Backend save failed, memory saved:', error);
      // 不抛出错误，因为内存已保存
    }
  }
}
```

---

## 📋 阶段 2：门控机制集成

### 2.1 后端 GraphQL Mutation

```graphql
type Mutation {
  gateTransaction(input: GatingInput!): GatingResult!
}

input GatingInput {
  amount: Float!
  ruleCode: String!
  sourceId: String!
  eventType: String!
  domainId: String!
  traceToken: String!
  confidence: Float!
  windowSize: Int
}

type GatingResult {
  passed: Boolean!
  gateScore: Float!
  surpriseValue: Float!
  adjustedAmount: Float
  rejectionReason: String
  arbitrationTicketId: String
}
```

### 2.2 前端调用

```typescript
// application/GatedAttentionMechanism.ts
async gate(context: GatingContext, originalAmount: number): Promise<GatingResult> {
  // 优先使用后端API
  try {
    const { data } = await apolloClient.mutate({
      mutation: GATE_TRANSACTION,
      variables: {
        input: {
          amount: originalAmount,
          ruleCode: context.ruleCode,
          sourceId: context.sourceId,
          eventType: context.eventType,
          domainId: context.domainId,
          traceToken: context.traceToken,
          confidence: context.confidence,
          windowSize: 30
        }
      }
    });
    return data.gateTransaction;
  } catch (error) {
    // 回退到前端计算
    return this.gateLocal(context, originalAmount);
  }
}
```

---

## 📋 阶段 3：P2P/O2C 链路集成

### 3.1 P2P 链路（采购到付款）

```
OrderApproved@v1 
  → [GatedAttention] → P2P_ACCRUAL (预提)
  → PhysicalStockAdjusted@v1 
  → [GatedAttention] → P2P_GR (入库确权)
  → InvoiceReceived@v1 
  → P2P_MATCH (发票匹配)
```

### 3.2 O2C 链路（订单到收款）

```
OrderFulfilled@v1 
  → [GatedAttention] → O2C_FULFILL (成本结转)
  → O2C_REVENUE (收入确认)
  → PaymentReceived@v1 
  → [GatedAttention] → O2C_PAYMENT (收款)
```

---

## 🛠️ 实施步骤（按优先级）

### Week 1: 财务数据模型
- [ ] 扩展 Prisma Schema（FinanceAggregate, LedgerEntry等）
- [ ] 运行 `prisma migrate dev`
- [ ] 创建 GraphQL Schema 和 Resolvers
- [ ] 实现 FinanceRepoAdapter（双写模式）

### Week 2: 门控机制集成
- [ ] 后端实现 `gateTransaction` mutation
- [ ] 前端 GatedAttentionMechanism 调用后端API
- [ ] 验证数学计算结果一致性

### Week 3: P2P 链路
- [ ] OrderApproved → P2P_ACCRUAL 集成
- [ ] PhysicalStockAdjusted → P2P_GR 集成
- [ ] Invoice → P2P_MATCH 集成

### Week 4: O2C 链路
- [ ] OrderFulfilled → O2C_FULFILL 集成
- [ ] O2C_REVENUE 集成
- [ ] Payment → O2C_PAYMENT 集成

---

## 🔒 回滚策略

1. **双写模式**：内存存储始终可用，后端失败不影响前端
2. **功能开关**：通过环境变量控制是否使用后端API
3. **数据同步**：定期从后端同步到内存（用于离线模式）

---

## ✅ 验证清单

- [ ] 前端可以独立运行（内存模式）
- [ ] 后端API正常响应
- [ ] 双写模式工作正常
- [ ] 门控机制计算结果一致
- [ ] 仲裁工单正确创建和查询
- [ ] P2P/O2C链路完整运行

---

## 🎯 下一步行动

**立即开始**：阶段1.1 - 扩展 Prisma Schema

这样可以：
1. ✅ 保持前端可运行（避免破坏性重构）
2. ✅ 渐进式迁移（每次只改一个模块）
3. ✅ 随时可以回滚（双写模式）
4. ✅ 小步快跑（每次迁移后立即验证）





























