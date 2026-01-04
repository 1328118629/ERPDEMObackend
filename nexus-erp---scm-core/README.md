
# Nexus ERP | 现代服装产业战略大脑 (v21.5)

> **核心哲学**：主档驱动 (Master), 策略约束 (Business), 向量感知 (State), 因果反馈 (Extension).  
> **新增特性**: 🧠 门控注意力机制 (Gated Attention Mechanism) - 智能决策过滤器

---

## 🏗️ 统一 4-Table 数据分层标准

任何业务领域（MOM, WMS, SRM, FICO）的聚合根必须遵循以下四表映射逻辑：

### 🟢 1. 统一主表 (Master / Entity)
*   **语义**：实体的法律身份与当前生命周期阶段。
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| **Entity_ID** | PK (String) | 全局唯一标识 (如 SKU-001, PO-2024-01) |
| **Entity_Type** | Enum | 物品类型/订单类型等 |
| **Current_Status**| String | 状态机当前位置 (如 WIP, SHIPPED) |
| **Context** | JSON | 核心属性快照 (当前任务、关键参数) |

### 🔵 2. 业务策略表 (Business Logic)
*   **语义**：AI 推理的“ Planned”基准与优化参数。
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| **Entity_ID** | FK | 关联主表 |
| **Business_Rules** | JSON | 存储业务约束 (如：优先级、排产策略) |
| **Optimization_Strategy**| String | 具体算法参数 (成本优先/交期优先) |

### 🔴 3. 状态时序表 (State)
*   **语义**：状态演进的向量空间轨迹（轨迹即因果）。
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| **Entity_ID** | FK | 关联主表 |
| **State_Change_Timestamp** | DateTime | 变更发生的精确时间 |
| **State_Change_Reason** | String | 变更诱因 (ROOT_CAUSE 原始信号) |
| **Vector_Representation** | Vector | 状态在向量空间的位置 (由 Embedding 生成) |

### 🟡 4. 扩展因果表 (Extension)
*   **语义**：AI 的“惊奇感知”与人工干预的非结构化反馈。
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| **Entity_ID** | FK | 关联主表 |
| **Feedback** | Text | 现场工人、AI 的非结构化反馈 |
| **Surprise_Value**| Decimal | 惊奇值 (0~1)，表示业务决策的异常偏离点 |
| **AI_Recommendation**| Text | AI 基于因果链生成的纠偏建议 |

---

## 🕸️ 决策闭环流程
1.  **感知 (Perceive)**：`State` 表产生新的向量坐标。
2.  **比对 (Contrast)**：AI 比对 `State` (实绩) 与 `Business` (期望)。
3.  **量化 (Quantify)**：若偏离，在 `Extension` 生成 `Surprise_Value`。
4.  **归因 (Attribute)**：沿 `Master_ID` 穿透至相关领域的 `State` 历史，构建因果图。
