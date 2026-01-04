
# Nexus ERP 技术架构深度指南 (v18.0)

## 🕸️ 因果推理框架 (Phase 3)

### 1. 因果链接器 (Causal Linker)
- **位置**：`core/CausalEngine.ts`
- **原理**：基于 `Master_ID` 维护一个弱引用的跨域图谱。
- **触发机制**：
    1. 业务流水执行时，由 Coordinator 主动注册关联（例如：销售单 -> 生产单）。
    2. 产生“高惊奇值”时，由 `SurpriseEngine` 自动加固关联强度。

### 2. 跨域穿透查询 (Cross-Domain Piercing)
- **逻辑**：当治理模块 (Titans) 启动归因时，因果引擎会沿着 Link 自动调用其他领域的 `getQuadContext()` 或 `findAll()`。
- **AI 赋能**：将穿透得到的跨域数据（如：库存缺料是由财务延付导致的）整合成“因果 Prompt”，交给 Gemini 寻找系统性根源。

---

## 📌 核心组件白名单
(保持不变...)
