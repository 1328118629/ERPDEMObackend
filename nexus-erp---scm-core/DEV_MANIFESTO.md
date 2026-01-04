# Nexus ERP 开发者宪章 (Development Manifesto)

为了确保系统的**反脆弱性**、**逻辑连贯性**与**因果可解释性**，所有开发者（及 AI Agent）必须遵守：

## 🛡️ 1. 模块完整性协议 (Integrity Protocol) - **【硬约束】**
- **禁止隐形删除**：严禁在未获得明确“删除指令”的情况下，移除 `Registry.ts` 中定义的任何模块。
- **保留业务入口**：若对底层 Domain 进行重构，必须确保 UI 层的入口及相关的 `application` 服务接口保持兼容或进行逻辑迁移。
- **软约束感知**：AI 在执行更新前，必须自检 `DOCS_TECHNICAL_DEEP_DIVE.md` 中的模块白名单。

## 🧪 2. 统一表架构协议 (Unified Table Protocol)
开发任何业务域时，必须实现 4-Table 语义对齐：
1. **Master (实体主档)**：定义核心生命周期状态。
2. **Business (计算策略)**：必须暴露 `StandardValue` 接口供 AI 计算惊奇值。
3. **State (状态轨迹)**：记录必须包含 `Reason` 和 `FinancialSnapshot`。
4. **Extension (增强背景)**：支持存储 `Surprise_Value` 和 `Vector_Representation`（向量表示）。

## 🤖 3. 推理增强规范
- **因果溯源**：所有 `Service` 方法在处理异常时，应尝试通过 `Master_ID` 检索跨域相关性。
- **可解释决策**：AI 生成的建议必须引用 `State` 表中的历史证据节点。

---
> *“代码是逻辑的骨架，数据是因果的血肉。我们不只是在编程，而是在孕育一个具备直觉的业务生命体。”*
