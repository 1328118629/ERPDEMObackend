# 🧠 门控注意力机制实现说明

> **基于论文**: "Gated Attention for Large Language Models: Non-linearity, Sparsity, and Attention-Sink-Free"  
> **Qwen Team, Alibaba Group (2025)**

---

## 📋 核心实现

### 1. 数学公式

```
Y' = Y ⊙ σ(XWθ)
```

**在 ERP 中的应用**:
- **Y**: 原始记账金额 (`originalAmount`)
- **X**: 特征向量 (金额、惊奇值、置信度、领域权重)
- **Wθ**: 门控权重矩阵 (`weights`)
- **σ**: Sigmoid 激活函数
- **Y'**: 调整后的记账金额 (`adjustedAmount`)

---

## 🎯 论文核心发现的应用

### 1. Non-linearity (非线性)

**论文发现**: 在低秩线性映射后引入非线性，增强表达能力

**实现位置**: `GatedAttentionMechanism.gate()`

```typescript
// 计算 Logit: XWθ
const logit = baseScore - surprisePenalty + confidenceGain + domainGain + amountGain;

// 应用 Sigmoid 激活: σ(XWθ)
const activation = this.sigmoid(logit);
```

**效果**: 在财务记账的线性流程中引入非线性决策，增强系统对异常情况的识别能力。

---

### 2. Sparsity (稀疏性)

**论文发现**: 查询相关的稀疏门控分数，消除 attention sink

**实现位置**: `GatedAttentionMechanism.gate()`

```typescript
// 门控分数越低，稀疏性越高
const gateScore = activation;  // 0-1 之间
const sparsity = 1 - gateScore;  // 记录到 causalTrace
```

**效果**: 
- 高惊奇值 → 低门控分数 → 高稀疏性 → 拦截记账
- 消除"所有事件都自动记账"的"attention sink"问题

---

### 3. Head-specific Gating (头特定门控)

**论文发现**: 每个头独立的门控比共享门控更有效

**实现**: 每个记账规则 (`ruleCode`) 有独立的门控上下文和权重

```typescript
// 不同规则有不同的领域权重
domainWeights: {
    'FINANCE': 1.0,
    'SALES': 1.2,      // 销售领域更严格
    'PROCUREMENT': 1.1,
    'INVENTORY': 1.0,
    'PRODUCTION': 0.9,  // 生产领域较宽松
}
```

---

## 🔄 完整流程

### 步骤 1: 计算历史滚动平均

**位置**: `GatedAttentionMechanism.calculateRollingMean()`

```typescript
// 从 FinanceAggregate.ledger 计算滚动平均
const mean = await gatedAttention.calculateRollingMean(ruleCode, sourceId, 30);
```

**原理**: 基于论文的稀疏性原理，使用滚动窗口平滑短期波动，提供稳定的惊奇值计算基准。

---

### 步骤 2: 构建特征向量 X

**位置**: `GatedAttentionMechanism.gate()`

```typescript
const features = {
    amountFeature: Math.min(originalAmount / 1000000, 1.0),  // 金额特征 (归一化)
    surpriseFeature: surpriseValue,                            // 惊奇值特征
    confidenceFeature: context.confidence,                    // 置信度特征
    domainFeature: this.weights.domainWeights[context.domainId] || 1.0,  // 领域特征
};
```

---

### 步骤 3: 计算门控分数

**位置**: `GatedAttentionMechanism.gate()`

```typescript
// Logit = 基础得分 - 惊奇惩罚 + 置信度增益 + 领域增益 + 金额增益
const logit = baseScore - surprisePenalty + confidenceGain + domainGain + amountGain;

// 应用 Sigmoid: σ(XWθ)
const gateScore = this.sigmoid(logit);
```

---

### 步骤 4: Gate+Amount Modulation

**位置**: `GatedAttentionMechanism.gate()`

```typescript
// Y' = Y ⊙ σ(XWθ)
const adjustedAmount = originalAmount * gateScore;

// 判断是否通过
const passed = gateScore >= this.thresholds.minGateScore;
```

**效果**: 
- 如果通过 (`passed = true`): 使用调整后的金额记账
- 如果拦截 (`passed = false`): 不记账，创建仲裁工单

---

### 步骤 5: 创建仲裁工单 (如果拦截)

**位置**: `GatedAttentionMechanism.createArbitrationTicket()`

```typescript
// 自动创建 ArbitrationTicket
const ticket = new ArbitrationTicket(
    `ARB-${Date.now()}`,
    context.subjectId,
    `GATE-${Date.now()}`,
    context.domainId,
    'SURPRISE_OFFSET',
    `门控拦截: ${rejectionReason}...`,
    'OPEN',
    severity,  // 根据惊奇值确定严重程度
    new Date()
);
```

**因果溯源**: 发布 `ArbitrationTicketCreated@v1` 事件，记录完整的因果链。

---

### 步骤 6: 记录到因果引擎

**位置**: `GatedAttentionMechanism.gate()`

```typescript
await causalEngine.publishState({
    eventType: 'GatingDecisionLogged@v1',
    decisionOutput: {
        passed,
        gateScore,
        surpriseValue,
        causalTrace: {
            logit,
            activation,
            features,
            sparsity: 1 - gateScore,  // 稀疏性指标
        },
    },
});
```

**用途**: 支持因果溯源，可以追踪"为什么这个记账被拦截"。

---

## 🔍 因果溯源支持

### 1. 门控决策记录

每个门控决策都记录到 `CausalEngine`，包含:
- 原始金额 vs 调整后金额
- 惊奇值计算过程
- 门控分数和稀疏性
- 特征向量 (用于解释)

### 2. 仲裁工单关联

当门控拦截时，创建 `ArbitrationTicket`，包含:
- 触发事件类型和主体ID
- 门控决策详情
- 因果链 (`causalChain`)

### 3. 历史滚动平均追踪

从 `FinanceAggregate.ledger` 计算滚动平均，确保:
- 基线来源于真实财务数据
- 可以追踪历史趋势
- 支持审计和回溯

---

## 📊 配置参数

### 权重矩阵 (Wθ)

```typescript
weights: {
    amountThreshold: 0.5,      // 金额阈值权重
    surprisePenalty: 10.0,     // 惊奇值惩罚权重 (越高越严格)
    confidenceWeight: 2.0,     // 置信度权重
    domainWeights: {
        'FINANCE': 1.0,
        'SALES': 1.2,
        'PROCUREMENT': 1.1,
        'INVENTORY': 1.0,
        'PRODUCTION': 0.9,
    }
}
```

### 阈值配置

```typescript
thresholds: {
    minGateScore: 0.5,              // 最小门控分数
    amountChangeThreshold: 0.3,     // 金额变化阈值 (30%)
    surpriseThreshold: 0.6,         // 惊奇值阈值 (60%)
}
```

---

## 🎨 使用示例

### 场景: 订单批准自动记账

```typescript
// 1. 事件发生
await causalEngine.publishState({
    eventType: 'OrderApproved@v1',
    decisionOutput: { amount: 100000 },
    // ...
});

// 2. Capability 自动触发
// LedgerAutoPostingCapability 监听 'OrderApproved@v1'

// 3. 应用门控
const gateResult = await gatedAttention.gate(context, 100000);

// 4. 如果通过，记账 (金额可能被调整)
if (gateResult.passed) {
    await financeService.postWithRule({
        amount: gateResult.adjustedAmount || 100000,
        // ...
    });
}

// 5. 如果拦截，创建仲裁工单
// createArbitrationTicket() 自动执行
```

---

## 🔬 与论文的对应关系

| 论文概念 | ERP 实现 | 位置 |
|---------|---------|------|
| **Non-linearity** | Sigmoid 激活函数 | `GatedAttentionMechanism.sigmoid()` |
| **Sparsity** | 门控分数稀疏性 | `gateScore`, `sparsity = 1 - gateScore` |
| **Head-specific** | 规则特定门控 | 每个 `ruleCode` 独立计算 |
| **Attention Sink** | 消除"所有事件都记账" | 门控拦截异常事件 |
| **Rolling Window** | 历史滚动平均 | `calculateRollingMean()` |

---

## 📝 关键文件

- `application/GatedAttentionMechanism.ts`: 核心门控实现
- `application/capabilities/FinanceIntegratedCapabilities.ts`: 自动记账能力集成
- `domains/finance/domain.ts`: ArbitrationTicket 定义
- `infrastructure/FinanceRepo.ts`: 财务数据访问

---

**版本**: v21.5  
**最后更新**: 2025-12-25  
**论文参考**: "Gated Attention for Large Language Models: Non-linearity, Sparsity, and Attention-Sink-Free" (Qwen Team, 2025)




























