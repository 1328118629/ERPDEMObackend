# Nexus ERP SCM Core 开发/技术文档

## 范围
- 本仓库是 Nexus ERP 的 SCM Core 前端与领域模型（React/Vite + TypeScript）。
- 大量领域仓库为内存实现（in-memory），后端是可选项，用于 StateLog 与读侧查询。

## 技术栈
- React 19, Vite 6, TypeScript 5, Zod, @google/genai（可选）
- ESLint / Prettier / tsx（脚本）

## 架构总览（DDD + Quad-Model）
- 聚合采用四表模型（Quad-Model）：Master/Business/State/Extension。
  - Master：身份与生命周期
  - Business：业务策略与计算
  - State：不可变事件/审计
  - Extension：策略快照/配置
- 领域模型示例：`domains/inventory/domain.ts`（InventoryAggregate + 4类实体）。
- 核心理念在 `ARCHITECTURE.md` 内有完整定义。

## 运行时启动流程
1. `index.tsx` 注册致命错误处理（崩溃兜底）。
2. `index.tsx` 向 `core/Registry.ts` 注册插件（PluginDefinition）。
3. `App.tsx` 登录 IAM、加载员工、加载插件，渲染侧栏与活动模块。

## 模块功能总览（插件级）
说明：
- “已注册”= `index.tsx` 中已注册的模块，默认会显示在 UI。
- “可用未注册”= 插件存在于 `plugins/`，但未在 `index.tsx` 注册。

### 已注册模块
- dashboard / StateHub：因果状态脉冲、StateLog 观察、能力同步进度、因果链重放入口。
- planning / Planning：战略计划编辑、发布、MRP 运行与建议列表、订单聚焦协同面板。
- design / R&D：BOM/Recipe 管理、工序路线与产线工序推进、CAD/工艺资产联动。
- sales / Sales：订单驾驶舱、BOM 缺口检查、订单预计划与跨域链路、财务分录追溯。
- customer / CRM：客户主数据、信用/收款风险、案件与证据、客户 360/Portal 预览。
- scm / SCM Tower：SCM 总控台（KPI、策略、Go-Live）、整合采购/库存/生产/质量/物流等子视图。
- inventory / WMS：库存总览、库位/批次、入库/发货/盘点调整、局部搜索与焦点跳转。
- supplier / SRM：供应商资质、风险预警、绩效指标、付款/结算条款维护。
- production / MES：工单与产线执行、工位/设备配置、APS 运行、领料/报工、聚焦订单协同。
- procurement / P2P：采购单与物料需求、供应商承诺、物流执行联动、审批与异常处理。
- logistics / TMS：发运建议与承运单、运单状态流转、因果链关联（订单/采购/财务）。
- quality / QMS：检验与缺陷追溯、责任工序/人员绑定、质量结果结算联动。
- finance / FICO：P2P/O2C 对账与读侧校验、WIP/成本/预算、合规模块与结账演练。
- profit_center / PnL：企业损益快照与成本结构视图。
- personnel / HRM：员工绩效与计件激励、待审核激励决策、产线关联跳转。
- asset / EAM：设备资产卡片、健康/维保提醒、SKU 轨迹快照与组件图。
- twin / Digital Twin：仓储数字孪生视图、入库任务与货位可视化。
- inbound_ai / GR：入库工作台（收货/上架/验收）与智能建议入口。
- gating_lab / Gating：门控注意力计算验证、阈值与票据触发、审计回溯。
- flow_runner / Flow：端到端全链路流转模拟与 Trace 重放。
- integration_hub / Integration：跨域 Trace 汇总、读侧检索、后端健康探测。
- trace_center / Trace：输入任意 ID 解析跨域链路、时间线与实体联动。
- skuid_trace_explorer / SKUID：SKU 维度追溯与跨域流转探索。
- master_data / MDM：会计科目/税码/计量单位等基础主数据。
- closure_map / Closure：ERP/MES/WMS 能力闭环度评估与差距列表。
- constitution / Constitution：治理宪章、约束规则、阈值策略与导出。
- engineering_map / Engineering：系统地图、能力进度、开发日志。
- erp_audit / Audit：功能缺口审计、后端集成模式评估、路线图估算。

### 可用未注册模块
- connect：供应链网络/连接性视图；展示上下游协同与跨域连通性入口。
- governance：治理中枢视图，展示门控筛选与全局上下文拓扑。
- vault：治理/档案库入口（治理相关档案与视图集合）。
- identity_vault：身份/对象档案视图（聚合身份与合规入口）。
- project_control：项目/周期控制台，用于跨部门里程碑与周期进度管理。
- insight：语义洞察与 Surprise 空间（知识查询、异常聚类、语义检索）。
- evolution：域能力对齐矩阵、治理动作触发与演进蓝图展示。
- resonance_monitor：资源共振/瓶颈监测（跨域资源脉冲与异常提示）。
- topology：供应链拓扑/策略结构视图（结构化展示策略树/拓扑网）。
- ie_library：IE 工时库/工序基准（工序标准时间与效率基线）。
- voyage_explorer：价值流追溯探索（跨域轨迹与链路分析）。
- lifecycle_explorer：生命周期追溯探索（事件链与阶段性状态归档）。
- garment_asset：样例资产视图（演示型资产卡片/模板）。

## 模块交互与逻辑拆分（首批 10 个）
说明：以下仅写入技术文档，不改代码。每个模块按“业务逻辑拆分 + 交互方式”描述。

### sales / Sales
- 业务逻辑拆分
  - 订单聚合与订单生命周期：`application/OrderLifecycleService.ts`
  - 订单预计划与跨域建议：`application/OrderPrePlanService.ts`
  - BOM/Recipe 推导与缺口检测：`application/RecipeService.ts`
  - 订单与财务联动：`application/FinanceService.ts`
- 交互方式
  - 输入：表单创建订单、BOM 缺口修复、跨域跳转
  - 输出：订单驾驶舱、跨域状态面板、财务分录追溯
  - 副作用：发布 `OrderSubmitted@v1` 等 StateLog，触发 P2P/O2C 能力

### procurement / P2P
- 业务逻辑拆分
  - 物料需求提交与更新：`application/ProcurementService.ts`
  - PO 创建/审批与供应商风控：`application/ProcurementService.ts`
  - 采购对账与匹配状态：`application/FinanceCausalService.ts`
- 交互方式
  - 输入：采购需求、审批、承诺变更、对账处理
  - 输出：采购执行卡片、物流联动状态、对账结果
  - 副作用：发布 `PurchaseRequest*` 与 `OrderApproved@v1`，触发 P2P 记账

### inventory / WMS
- 业务逻辑拆分
  - 库存聚合与移动：`domains/inventory/domain.ts`
  - 入库/出库/盘点：`application/InventoryService.ts`
  - SKU 快照与追溯：`application/SkuRegistryService.ts`
- 交互方式
  - 输入：库存调整、入库上架、批次盘点
  - 输出：库存总览、批次明细、追溯入口
  - 副作用：发布 `PhysicalStockAdjusted@v1`

### finance / FICO
- 业务逻辑拆分
  - 记账规则与分录：`application/FinanceService.ts`
  - P2P/O2C 对账与闭环：`application/FinanceCausalService.ts`
  - 自动过账能力：`application/capabilities/FinanceIntegratedCapabilities.ts`
- 交互方式
  - 输入：发票录入、付款释放、结账/合规动作
  - 输出：对账面板、分录链路、治理票据
  - 副作用：发布 `InvoiceReceived@v1`、`ProcurementPaymentReleased@v1`

### production / MES
- 业务逻辑拆分
  - 生产工单与产线资源：`application/ProductionService.ts`
  - APS 计划与执行：`application/ApsService.ts`
  - WIP 价值流与成本：`application/CostingService.ts`
- 交互方式
  - 输入：工单创建/报工、APS 运行与提交
  - 输出：产线看板、工单详情、WIP 状态
  - 副作用：发布 `MaterialsIssuedToMo@v1`、`ProcessCompleted@v1`

### logistics / TMS
- 业务逻辑拆分
  - 运输单与状态推进：`application/LogisticsModuleService.ts`
  - 物流联动能力：`application/capabilities/LogisticsCapabilities.ts`
- 交互方式
  - 输入：订舱、节点状态更新、因果关联补充
  - 输出：运输生命周期视图、异常/延误提示
  - 副作用：发布物流状态事件，联动采购/财务

### quality / QMS
- 业务逻辑拆分
  - 质检单与缺陷记录：`application/QualityService.ts`
  - 自动质检触发：`application/capabilities/QualityAutoInspectionCapability.ts`
- 交互方式
  - 输入：检验结果、缺陷责任人绑定
  - 输出：质检看板、缺陷追溯与绩效联动
  - 副作用：发布 `QualityDefectConfirmed@v1`

### planning / Planning
- 业务逻辑拆分
  - 计划主数据与策略：`application/PlanningService.ts`
  - MRP 计算与建议：`application/MrpService.ts`
- 交互方式
  - 输入：策略编辑、计划发布、MRP 执行
  - 输出：需求/采购建议列表、聚焦订单状态
  - 副作用：发布 `PlanningIntentDeclared@v1`（规划链路）

### supplier / SRM
- 业务逻辑拆分
  - 供应商主数据与资质：`application/SupplierService.ts`
  - 风险/绩效计算：`application/SupplierService.ts`
- 交互方式
  - 输入：资质更新、条款维护、风险处理
  - 输出：供应商画像、风险提醒、绩效分解
  - 副作用：影响采购审批与门控

### inbound_ai / GR
- 业务逻辑拆分
  - 收货与上架：`application/InventoryService.ts`
  - 采购单联动：`application/ProcurementService.ts`
- 交互方式
  - 输入：GR 过账、批次与库位选择
  - 输出：收货轨迹、最近 Trace 事件
  - 副作用：触发 `PhysicalStockAdjusted@v1` 与 P2P_GR 记账

### dashboard / StateHub
- 业务逻辑拆分
  - 因果历史与能力同步状态：`core/CausalEngine.ts`、`core/Registry.ts`
- 交互方式
  - 输入：重放 Trace、筛选最近脉冲
  - 输出：StateLog 脉冲流、能力同步进度
  - 副作用：重放触发 `CausalEngine.replay`

### design / R&D
- 业务逻辑拆分
  - 设计与工序管理：`application/DesignService.ts`
  - BOM/Recipe 版本：`application/RecipeService.ts`
  - CAD 资料库：`application/CadVaultService.ts`
- 交互方式
  - 输入：工序编辑、BOM 版本创建、CAD 附件
  - 输出：工序进度与BOM版本表
  - 副作用：更新工艺与BOM基线

### customer / CRM
- 业务逻辑拆分
  - 客户主数据：`application/CustomerService.ts`
  - CRM/案件/证据：`application/CustomerCrmService.ts`、`application/CustomerCaseService.ts`、`application/CustomerEvidenceService.ts`
  - 客户分组汇总：`application/CustomerRollupService.ts`
- 交互方式
  - 输入：客户信息、信用与案件处理
  - 输出：客户画像、Portal 预览、风险汇总
  - 副作用：更新客户信用与风险状态

### scm / SCM Tower
- 业务逻辑拆分
  - 供应链 KPI 与策略：`application/SupplyChainService.ts`
  - Go-Live MVP 视图：`plugins/scm/GoLiveMvpView.tsx`
- 交互方式
  - 输入：策略切换、模块跳转
  - 输出：KPI、防御线、执行视图
  - 副作用：跨模块聚合展示，无直接写侧

### profit_center / PnL
- 业务逻辑拆分
  - 企业损益与成本分解：`application/CorporatePnLService.ts`
- 交互方式
  - 输入：刷新快照
  - 输出：损益看板与成本结构
  - 副作用：只读计算

### personnel / HRM
- 业务逻辑拆分
  - 组织与绩效：`application/IamService.ts`
- 交互方式
  - 输入：绩效激励审批、产线跳转
  - 输出：人员绩效卡片、待审批激励
  - 副作用：发布激励相关 StateLog

### asset / EAM
- 业务逻辑拆分
  - 资产台账：`application/AssetService.ts`
  - SKU 资产追溯：`application/SkuRegistryService.ts`
- 交互方式
  - 输入：资产维护与追溯查询
  - 输出：资产卡片、SKU 快照与组件图
  - 副作用：资产状态更新

### twin / Digital Twin
- 业务逻辑拆分
  - 仓储孪生与入库任务：`application/TwinService.ts`
- 交互方式
  - 输入：任务筛选与状态查看
  - 输出：3D 仓储视图、货位占用
  - 副作用：只读展示

### gating_lab / Gating
- 业务逻辑拆分
  - 门控注意力：`application/GatedAttentionMechanism.ts`
  - 门控审计：`core/CausalEngine.ts`、`infrastructure/FinanceRepo.ts`
- 交互方式
  - 输入：门控参数与规则测试
  - 输出：门控评分、拒绝原因、票据结果
  - 副作用：可能触发治理票据

### flow_runner / Flow
- 业务逻辑拆分
  - 端到端流转模拟：`application/FlowRunnerService.ts`
- 交互方式
  - 输入：一键运行模拟
  - 输出：Trace 链路与事件列表
  - 副作用：写入多域 StateLog

### integration_hub / Integration
- 业务逻辑拆分
  - 读侧检索：`application/services/ReadSideApi.ts`
  - Trace 聚合：`core/CausalEngine.ts`
- 交互方式
  - 输入：读侧搜索、Trace 过滤
  - 输出：读侧摘要、跨域 Trace
  - 副作用：可触发后端拉取

### trace_center / Trace
- 业务逻辑拆分
  - Trace 解析与实体解析：`application/AnchorTraceService.ts`
- 交互方式
  - 输入：任意 ID/TraceToken
  - 输出：跨域时间线、实体跳转
  - 副作用：设置全局 FocusContext

### skuid_trace_explorer / SKUID
- 业务逻辑拆分
  - 追溯与异常评分：`application/AnchorTraceService.ts`
- 交互方式
  - 输入：SKUID/订单/工艺锚点
  - 输出：Trace 事件与异常优先排序
  - 副作用：只读探索

### master_data / MDM
- 业务逻辑拆分
  - 主数据维护：`application/MdmService.ts`
- 交互方式
  - 输入：科目/税码/单位维护
  - 输出：主数据列表与编辑
  - 副作用：主数据变更影响后续对账口径

### closure_map / Closure
- 业务逻辑拆分
  - 能力闭环计算：`plugins/closure/closureModel.ts`
- 交互方式
  - 输入：筛选与域切换
  - 输出：闭环达成度与缺口
  - 副作用：只读

### constitution / Constitution
- 业务逻辑拆分
  - 治理宪章与阈值策略：`plugins/constitution/ConstitutionPlugin.tsx`
- 交互方式
  - 输入：阈值编辑、导出
  - 输出：规则图谱/Checklist
  - 副作用：更新本地策略

### engineering_map / Engineering
- 业务逻辑拆分
  - 能力与进度图谱：`application/projections/*`、`core/Registry.ts`
- 交互方式
  - 输入：筛选与日志记录
  - 输出：系统地图、能力缺口
  - 副作用：记录开发日志

### erp_audit / Audit
- 业务逻辑拆分
  - 现状审计与差距清单：`plugins/audit/*`
  - 后端连通性校验：`application/services/StateLogApi.ts`
- 交互方式
  - 输入：筛选与模式选择
  - 输出：差距清单、路线图建议
  - 副作用：只读评估

## 可用未注册模块补全（交互与拆分）
### connect
- 业务逻辑拆分：`application/ConnectService.ts`
- 交互方式：合作伙伴/网络状态看板，风险提示与协同概览。

### governance / vault / identity_vault
- 业务逻辑拆分：`application/MetaSchemaService.ts`、`application/GateService.ts`、`application/UniversalStateService.ts`
- 交互方式：治理拓扑/门控追踪、对象画像与历史编年。

### project_control
- 业务逻辑拆分：`application/ProjectService.ts`
- 交互方式：项目里程碑、交付节奏、C2C 资金流看板。

### insight
- 业务逻辑拆分：`application/InsightAgentService.ts`
- 交互方式：语义查询与 Surprise 空间探索。

### evolution
- 业务逻辑拆分：`application/AlignmentProjectionService.ts`、`application/GovernanceRegistryService.ts`
- 交互方式：域能力对齐矩阵与治理动作入口。

### resonance_monitor
- 业务逻辑拆分：`application/StateVectorMonitor.ts`、`application/SurpriseEngine.ts`
- 交互方式：资源/异常共振监测与告警提示。

### topology
- 业务逻辑拆分：`plugins/topology/TopologyPlugin.tsx`
- 交互方式：供应链拓扑/策略结构浏览。

### ie_library
- 业务逻辑拆分：`application/IeLibraryService.ts`
- 交互方式：工序工时基准与标准工艺库。

### voyage_explorer / lifecycle_explorer
- 业务逻辑拆分：`application/AnchorTraceService.ts`
- 交互方式：价值流与生命周期追溯探索。

### garment_asset
- 业务逻辑拆分：`plugins/asset/GarmentAssetPlugin.tsx`
- 交互方式：样例资产视图（演示用）。

## 状态与因果链（StateLog + CausalEngine）
- 写侧由应用服务更新聚合并落库（in-memory repo）。
- 关键变更会通过 `core/CausalEngine` 发布 StateLog。
- CausalEngine：
  - 本地记录历史（globalHistory）
  - 可选 POST `/api/state-logs`
  - 根据 eventType 执行 Capabilities（能力）
  - 可回放/追踪因果链
- 读侧接口在 `application/services/ReadSideApi.ts`（p2p/wip）。

## 因果边表（Causal Edges + Gate Sparse）
目标：为 AI 训练与溯源提供“稀疏、可解释、可裁剪”的因果子图，而不是全量 DAG。

### 写入时机
- 仅在 StateLog `COMMITTED` 时写入边。
- 写入位置：后端 `StateLogService` -> `CausalEdgeWriter`。

### 关系类型
- `PRECEDES`：时间先后（由 `causal_parent` 形成）
- `CAUSES`：触发因果（由 `trigger_event_id` 形成）
- `GATED_OUT`：门控稀疏后被抑制的边（保留负样本）
- `GATED_BY`：门控关联（由 `gate_trace_id` 形成）

### 门控稀疏（Qwen 门控注意力思路的工程映射）
- 候选边先生成，再经过 Gate（类比 SDPA 输出后门控）。
- Gate 输出 `score + decision`，用于稀疏化边：
  - 允许：`CAUSES`
  - 拒绝：`GATED_OUT`
- 默认阈值：`0.35`（可配置）。
- 评分示例（MVP）：
  - `score = amount / (amount + 50000) * confidence`
  - `eventType` 含 `Blocked` 时强制低分

### 表结构（建议）
`causal_edges`
- `id` (pk)
- `trace_token`
- `from_event_id`
- `to_event_id`
- `relation_type`
- `gate_score` / `gate_decision` / `gate_reason` / `gate_version`
- `occurred_on`
- `metadata` (jsonb)
- `created_at`

### 查询与裁剪
- 主入口：`trace_token`（链路视角）
- 子图裁剪：`occurred_on` + `relation_type`（最近窗口 + 主因）
- AI 训练：`StateLog + Extension + CausalEdges` 拼接成样本

## 能力（Capabilities）
- 能力由 `core/Registry.ts` 统一注册到特定事件（如 `PhysicalStockAdjusted@v1`）。
- 能力实现文件在 `application/capabilities/`：
  - 财务集成：`FinanceIntegratedCapabilities.ts`
  - 物流、质量、库存估值等：对应 Capability 文件
- CausalEngine 并行执行能力，隔离失败，保证流程确定性。

## 业财一体化（Finance Integration）
- 原则：业务动作必须触发财务反应（Shadow Ledger）。
- 机制：
  - 业务域发布 StateLog
  - 通过 Capability 自动生成财务分录/票据
- 相关位置：
  - `core/Registry.ts`（Ledger Auto Post 能力注册）
  - `application/FinanceService.ts` 与 `application/capabilities/FinanceIntegratedCapabilities.ts`
  - `ViewSchemaAssembler.ts` 提供财务审计/回滚 UI 契约

## 业财一体化规范（前后端职责 + DDD 约束）
目标：明确“前端负责交互，后端负责事实”，避免前端口径漂移导致业财不一致。

### 核心原则
- 前端不定义业务事实，仅负责交互与表单校验。
- 后端聚合/领域服务为唯一事实源，所有写操作必须落库。
- 读侧投影为唯一查询入口（P2P/O2C/WIP/审计），前端不得自行推断业务结论。
- 冲销/回滚必须由后端触发并生成 StateLog 审计事件。

### 前端职责
- UI 编排、流程引导、权限提示、轻量校验（必填/格式/范围）。
- 只做“展示型计算”（差额、进度、提示），不做“决定型计算”（匹配结论、审批结果）。
- 只保留 UI 临时态（筛选、选中、输入草稿），不持久化业务事实。

### 后端职责
- 聚合/领域服务处理业务规则与状态机。
- UseCase/Command 执行写入，必须产出 StateLog。
- Read-side 统一输出审计口径，供 UI 查询。
- 财务分录与发票/付款必须落库，保持可追溯。

### 数据与交互约束
- 写操作：前端 -> 后端 UseCase -> 聚合 -> StateLog -> 持久化。
- 读操作：前端 -> Read-side（不读取前端内存状态作为权威）。
- 不允许前端直接修改聚合状态或绕开后端规则。

## 业财一体化职责表（落地版）
说明：以 P2P/O2C 为主干，明确“前端执行/后端执行/数据归档”。

| 业务环节 | 前端职责 | 后端职责 | 事实来源/存储 |
| --- | --- | --- | --- |
| PO 提交/审批 | 发起/审批交互、表单校验、权限提示 | 状态机变更、审批规则、StateLog 写入 | 聚合 + StateLog |
| GR 入库 | 入库交互、库位/批次选择、超量提示 | 校验规则、库存变更、StateLog 写入 | 聚合 + StateLog |
| IV 发票 | 发票录入表单、差异提示 | 发票校验、税码/价税分离、StateLog 写入 | 发票表 + StateLog |
| AP 付款 | 付款表单、审批提示 | 付款规则、支付执行、StateLog 写入 | 付款表 + Ledger |
| 采购对账 | 展示差异与跳转 | 匹配规则、读侧投影 | Read-side |
| 发运/出库 | 发运交互、批次/物流选择 | WMS 出库、StateLog 写入 | 聚合 + StateLog |
| 收入过账 | 展示结果 | 收入/成本规则、Ledger 过账 | Ledger |
| 回款 | 回款交互 | 现金/应收结清、StateLog 写入 | Ledger + Read-side |
| 冲销/回滚 | 选择类型/原因/数量 | 规则校验、冲销事件与分录 | StateLog + Ledger |

## 迁移执行规则（从前端逻辑到后端）
1) 先补后端：领域模型 -> UseCase -> StateLog -> Read-side。
2) 再调整前端：仅保留 UI 交互与展示计算。
3) 所有“口径类计算”移到后端 Read-side（差异、匹配、门控）。
4) 冲销/回滚只允许后端触发，前端不做数据修正。

## 后端迁移任务清单（1/2/3，渐进式）
目标：逐步把“写侧事实”迁移到后端，前端只保留交互态与展示。

### 1) P2P 写侧后端化（权威口径）
- 前端按钮只调用 `/api/p2p/*`（approve/gr/invoice/payment/close），不再写入前端仓库。
- Read-side 作为唯一口径：`/api/read/p2p/summary` 与 `/api/read/p2p/gate`。
- 最小验证：完成 PO_APPROVED → GR → IV → PAYMENT，Read-side steps 全部 `present=true`，Gate `ok=true`。

### 2) 取消前端持久化（P2P 域优先）
- 只允许 UI 级临时状态：筛选、选中、草稿、焦点上下文。
- 禁止前端持久化业务事实（PO/GR/IV/Payment/Inventory/Ledger）。
- 现有内存仓库改为“只读缓存”，写操作必须转到后端。
- 最小验证：刷新页面后仍能从后端恢复数据，前端仓库不影响口径。

### 3) 库存 + 主数据后端化（扩展）
- Inventory/WMS：新增入库/出库/盘点 API，迁移 `InventoryRepo`。
- MDM/Supplier/Customer：新增查询/维护 API，迁移 `MdmRepo`、`SupplierRepo`、`CustomerRepo`。
- 最小验证：Inbound 走后端库存，GR 数量/金额与 P2P Read-side 一致。

## 业财一体化落地缺口与补齐路线（现状）
说明：以下为“可演示”与“可真实落地”之间的差距清单，按闭环顺序整理，后续逐步补齐。

## 业财一体化全景流程图（Mermaid）
说明：包含 P2P + O2C + 成本对齐与门控，适合作为研发与联调的流程基线。

```mermaid
flowchart LR
  %% End-to-end Finance Integration (P2P + O2C + Cost Alignment)

  subgraph PLAN[Planning]
    P1[Demand/MRP] --> P2[Purchase Requisition]
    P1 --> S1[Sales Order]
  end

  subgraph PROC[Procurement]
    P2 --> PR1[PR Approval]
    PR1 --> PO1[Create PO]
    PO1 --> PO2[PO Approval]
  end

  subgraph WMS[Warehouse]
    GR1[Goods Receipt (GR)] --> GR2{Over Receipt?}
    GR2 -- No --> GR3[GR Completed]
    GR2 -- Yes --> GR4[Reject / Supplement / Append PO] --> GR1
  end

  subgraph AP[Accounts Payable]
    IV1[Invoice Received (IV)] --> IV2{3-way Match?}
    IV2 -- No --> IV3[Dispute / Adjust]
    IV2 -- Yes --> AP1[Payment Approval]
    AP1 --> AP2[Payment Released]
  end

  subgraph SALES[Sales/Delivery]
    S1 --> SH1[Shipment / Issue (WMS Outbound)]
    SH1 --> AR1[Revenue Posting]
    SH1 --> COGS1[COGS Posting]
    AR1 --> RC1[Receipt / Cash]
  end

  subgraph COST[Cost Alignment]
    CA1[WIP/COGS Alignment] --> CA2{Cost Aligned?}
    CA2 -- No --> CA3[Adjust / Reconcile]
  end

  subgraph LEDGER[Finance Ledger]
    L1[P2P_ACCRUAL]
    L2[P2P_GR]
    L3[P2P_MATCH]
    L4[P2P_PAYMENT]
    L5[O2C_REVENUE]
    L6[O2C_FULFILL]
    L7[O2C_PAYMENT]
  end

  subgraph READ[Read-side / Audit]
    R1[P2P Summary] --> R2{Closable?}
    R2 -- No --> R3[Issues + Jump Actions]
    R2 -- Yes --> R4[Close P2P]
    R5[O2C Summary] --> R6{Closable?}
    R6 -- No --> R7[Issues + Jump Actions]
    R6 -- Yes --> R8[Close O2C]
  end

  %% P2P flow
  PO2 --> GR1
  PO2 --> L1
  GR3 --> L2
  GR3 --> IV1
  IV1 --> L3
  AP2 --> L4
  AP2 --> R1

  %% O2C flow
  SH1 --> L6
  AR1 --> L5
  RC1 --> L7
  RC1 --> R5

  %% Cost alignment gate
  SH1 --> CA1
  CA2 -- Yes --> R5

  %% Cross-domain governance
  R3 --> PO1
  R3 --> GR1
  R3 --> IV1
  R7 --> SH1
  R7 --> AR1
```

## O2C 全流程图（Mermaid）
说明：销售到收款的完整闭环，含发运、收入、成本与回款对齐。

```mermaid
flowchart LR
  subgraph SALES[Sales]
    S1[Sales Order] --> S2[Order Approval]
    S2 --> S3[Delivery Plan]
  end

  subgraph WMS[Warehouse]
    W1[Pick/Pack] --> W2[Shipment (Outbound)]
  end

  subgraph FIN[Finance]
    F1[Revenue Posting (O2C_REVENUE)]
    F2[COGS Posting (O2C_FULFILL)]
    F3[Receipt / Cash]
  end

  subgraph COST[Cost Alignment]
    C1[WMS Outbound Cost] --> C2{COGS Aligned?}
    C2 -- No --> C3[Adjust / Reconcile]
  end

  subgraph READ[Read-side / Audit]
    R1[O2C Summary] --> R2{Closable?}
    R2 -- No --> R3[Issues + Jump Actions]
    R2 -- Yes --> R4[Close O2C]
  end

  S3 --> W1
  W2 --> F1
  W2 --> F2
  F3 --> R1
  W2 --> C1
  C2 -- Yes --> R1

  %% Issues jump
  R3 --> S1
  R3 --> W2
  R3 --> F1
  R3 --> F3
```

## O2C 四泳道细化图（前端/后端/事件/分录）
说明：按“前端模块 -> 后端服务 -> 事件 -> 财务分录”四层拆解。

```mermaid
flowchart LR
  subgraph UI[Front-end Modules]
    UI1[sales: Create SO / Approve]
    UI2[inventory: WMS Outbound]
    UI3[finance: Revenue / COGS / Receipt]
  end

  subgraph APP[Backend Services]
    AP1[SalesService]
    AP2[InventoryService]
    AP3[FinanceService]
  end

  subgraph EVT[StateLog Events]
    E1[OrderSubmitted@v1]
    E2[ProcessCompleted@v1]
    E3[PhysicalStockAdjusted@v1 (Outbound)]
    E4[OrderPaymentReceived@v1]
  end

  subgraph LED[Ledger Rules]
    L1[O2C_REVENUE]
    L2[O2C_FULFILL]
    L3[O2C_PAYMENT]
  end

  UI1 --> AP1 --> E1
  UI2 --> AP2 --> E3
  UI3 --> AP3 --> E4

  E1 --> L1
  E3 --> L2
  E4 --> L3
```

### 业务闭环缺口（P2P/O2C）
- 采购审批：PO 多级审批、价格/税率/交期变更记录、追加/补单/冲销流程。
- 入库执行：GR 与 PO 明细的数量/单位/批次/计量维度一致性校验；拒收/退货/补收流程。
- 发票处理：供应商发票接收/验真/税码匹配，IV 不只录金额。
- 付款流程：付款审批、付款计划、批量付款与回单对账。
- 销售闭环：出库/发运确认与回款对账，O2C 不只做收入过账。

### 核心财务能力缺口
- AP/AR 子账全链路（发票 -> 付款 -> 结清）。
- 税务（VAT 税码、价税分离、进项/销项抵扣、税务凭证）。
- 成本核算（标准/实际/WIP 分摊与结转规则）。
- 期末结账（期间结转、锁账、反结账与调整）。

### 主数据与计量一致性
- 主数据完整：供应商/客户/物料/计量单位/税码/科目/成本中心。
- 计量一致性：重量/长度/件数等“业务计量”与“金额计量”的双维对账。
- 单据链路：统一单据编号与上下游引用，避免断链。

### 流程与权限治理
- 审批流配置（角色、额度、异常升级）。
- 操作权限控制（过账/冲销/结案权限）。
- 异常治理规则（超量入库、差异处理、索赔/扣款）。

### 系统落地条件
- 持久化一致性：StateLog/分录/发票/快照落库。
- 读侧可审计：查询维度与口径一致，支持追溯。

### 分阶段补齐路线（建议）
1) 阶段1：最小闭环可用（P2P + O2C）
   - PO 审批 -> GR -> IV -> 付款
   - 发运 -> 收入过账 -> 回款
   - 需要补齐的功能清单（建议按顺序落地）：
     - 采购审批
       - 审批状态：Draft -> Submitted -> Approved/Rejected
       - 审批记录：审批人/时间/意见/额度
       - 变更记录：价格/税率/交期变更的审计轨迹
     - 入库 GR
       - PO 行级校验：数量/计量单位/批次/库位一致性
       - 超量处理：拒收/补单/追加 PO（流程与审计）
       - GR 事件：`PhysicalStockAdjusted@v1` 必须带 referenceId=poId
     - 供应商发票（IV）
       - 发票录入：金额/税额/税码/含税标记
       - 发票校验：发票金额与 PO/GR 差异提示
       - 事件：`InvoiceReceived@v1`
     - 付款
       - 付款申请/审批/执行
       - 付款与发票关联
       - 事件：`ProcurementPaymentReleased@v1`
     - O2C 发运与回款
       - 发运确认：出库/批次追溯
       - 收入过账与回款对账
  - 触点模块：
    - procurement / inbound_ai / finance / sales / inventory
  - 读侧与追溯：
    - `/api/read/p2p/summary`、`/api/read/p2p/search`
    - `/api/read/wip/summary`（用于成本侧 WIP）

### 阶段1详解：采购审批（P2P 起点）
目标：在进入 GR/IV/付款前，形成可审计的 PO 批准事实，避免财务提前结案。

#### 业务状态机
- Draft -> Submitted -> Approved | Rejected
- 允许变更：价格/数量/税率/交期
- 每次变更必须记录：变更前/变更后/原因/审批人

#### 必要字段（建议）
- PO 主表：`poId` `supplierId` `currency` `totalAmount` `taxCode` `status`
- PO 行：`lineId` `skuId` `orderedQty` `uom` `unitPrice` `amount`
- 审批记录：`approvalId` `poId` `approver` `decision` `comment` `approvedAt`

#### 事件与财务联动
- 提交：`PurchaseRequestSubmitted@v1`
- 批准：`OrderApproved@v1`
- 事件必须包含：`poId`、`supplierId`、`items`（行级数量/价格）
- 批准后才允许：
  - 入库 GR（`PhysicalStockAdjusted@v1`）
  - 发票 IV（`InvoiceReceived@v1`）
  - 付款（`ProcurementPaymentReleased@v1`）

#### 门控规则（建议）
- 未审批：禁止财务结案/冻结凭证
- 审批后变更：自动回到 `Submitted` 重新审批
- 超额变更：触发高级审批或治理票据

#### UI 提示与跳转
- P2P Issue 出现 `MISSING_PO_APPROVAL_OR_ACCRUAL` 时：
  - 显示“去 PO 审批”按钮，自动定位该 PO
  - 提示缺失原因（未提交/待审批/已拒绝）

#### 读侧校验
- `/api/read/p2p/summary` 中必须能读到：
  - `PO_APPROVED` 步骤
  - 审批事件 ID 与时间

### 阶段1详解：入库 GR（收货/上架）
目标：GR 以“数量 + 计量 + 批次 + 库位”作为事实依据，驱动库存与财务分录。

#### 业务规则
- GR 必须引用 PO 行（poId + lineId）。
- 计量维度必须一致：数量 + UOM + 批次 + 仓位。
- 超量处理三选一：
  - 拒收（形成拒收记录）
  - 补单（新 PO）
  - 追加 PO（原 PO 上追加）

#### 必要字段（建议）
- GR 主表：`grId` `poId` `lineId` `skuId` `qty` `uom` `unitCost`
- 批次与库位：`lotId` `locationId` `expiryIso`
- 超量信息：`overQty` `overAmount` `action` `reason`

#### 事件与联动
- 入库事件：`PhysicalStockAdjusted@v1`
  - 必须携带 `referenceId=poId` 与 `reason` 包含 `Inbound`
- 触发能力：库存变更 + P2P_GR 记账

#### 门控规则（建议）
- PO 未审批 -> 禁止 GR
- GR 超量 -> 必须选处理方式并留痕
- GR 后允许 IV 录入与匹配

#### UI 提示与跳转
- P2P Issue 出现 `MISSING_GR` 时：
  - 显示“去收货（GR）”按钮
  - 自动定位 PO 行

#### 读侧校验
- `/api/read/p2p/summary` 能读到 `GOODS_RECEIPT` 步骤
- GR 行应与库存 movement 对齐

### 阶段1详解：供应商发票（IV）
目标：发票是“对方主张”，必须与 PO/GR 事实匹配。

#### 业务规则
- 发票金额/税额/税码必须可追溯。
- 发票金额与 GR/PO 不一致时标记差异并门控付款。

#### 必要字段（建议）
- 发票：`invoiceId` `poId` `amount` `taxAmount` `taxCode` `receivedAt`
- 价税口径：`isTaxIncluded`

#### 事件与联动
- 发票事件：`InvoiceReceived@v1`
- 触发能力：P2P_MATCH 记账（匹配时）

#### 门控规则（建议）
- PO 未审批或 GR 未完成 -> 禁止 IV 结案
- 差异未处理 -> 禁止付款

#### UI 提示与跳转
- P2P Issue 出现 `MISSING_INVOICE` 或 `NOT_MATCHED:*` 时：
  - 显示“去收票/去收货”按钮

#### 读侧校验
- `/api/read/p2p/summary` 能读到 `INVOICE` 步骤
- 发票事件 ID 与时间可追溯

### 阶段1详解：付款（AP）
目标：付款必须绑定可审计的匹配结果。

#### 业务规则
- 付款必须绑定发票与 PO。
- 付款前必须满足：PO 已批、GR 完成、IV 匹配通过。

#### 必要字段（建议）
- 付款：`paymentId` `poId` `amount` `method` `paidAt` `bankRef`

#### 事件与联动
- 付款事件：`ProcurementPaymentReleased@v1`
- 触发能力：P2P_PAYMENT 记账

#### 门控规则（建议）
- 未匹配 -> 禁止付款
- 未完成 IV -> 禁止付款

#### UI 提示与跳转
- P2P Issue 出现 `MISSING_PAYMENT_POSTING` 时：
  - 显示“去付款/去财务”按钮

#### 读侧校验
- `/api/read/p2p/summary` 能读到 `PAYMENT` 步骤

### 阶段1详解：O2C 发运与回款
目标：发运事实驱动收入确认与回款。

#### 业务规则
- 发运必须绑定订单与批次。
- 收入与成本必须与 WMS 出库对齐。

#### 必要字段（建议）
- 发运：`shipLogId` `orderId` `lots` `qty` `issuedAt`
- 回款：`receiptId` `orderId` `amount` `paidAt`

#### 事件与联动
- 发运事件：`DeliveryIssued@v1` 或 WMS 出库事件
- 收入过账：`O2C_REVENUE`
- 成本过账：`O2C_FULFILL`
- 回款：`OrderPaymentReceived@v1`

#### 门控规则（建议）
- 未发运 -> 禁止收入/回款结案
- 成本未对齐 -> 禁止 O2C 结案

#### UI 提示与跳转
- O2C Issue 出现 `MISSING_SHIPMENT` 等问题时：
  - 显示“去销售/发运”按钮

#### 读侧校验
- `/api/read/o2c/summary`（后续补）
- O2C Read-side 中可见：发运/收入/回款步骤
2) 阶段2：税务 + 成本
   - VAT 税码/价税分离
   - COGS/WIP 成本分摊
3) 阶段3：结账与治理
   - 期间结转、锁账、反结账
   - 异常治理与审计合规

### 阶段2详解：税务（VAT）与成本
目标：税务与成本成为可审计的标准口径，而非临时字段。

#### 税务（VAT）
- 价税分离：含税/不含税两套金额，税额入 `TAX_INPUT` / `TAX_OUTPUT`。
- 税码管理：税率、适用范围、币种与国家维度。
- 税务凭证：发票验真、红字发票、税务调整。

#### 成本（COGS/WIP）
- 标准成本：物料/工序/制造费用基准。
- 实际成本：基于领料、报工、制造费用分摊。
- WIP：在制品的借贷闭环（投料 -> 产出 -> 入库）。

#### 门控规则（建议）
- 未完成成本结转 -> 禁止 O2C 结案。
- VAT 未匹配 -> 禁止 AP 付款结案。

### 阶段3详解：结账与治理
目标：保证期间数据“可冻结、可回溯、可审计”。

#### 期末结账
- 期间结转：收入/成本/费用归集与结转。
- 锁账：冻结已结案期间的可写入口。
- 反结账：需审批并生成审计记录。

#### 治理与审计
- 异常治理：超量入库、差异账龄、异常供应商。
- 审计口径：`traceToken + triggerEventId + snapshotId` 三元联动。

## 门控注意力（Gated Attention）
- 逻辑实现：`application/GatedAttentionMechanism.ts`
- 说明文档：`GATED_ATTENTION_IMPLEMENTATION.md`
- 典型作用：在跨域决策时进行候选筛选、门控评分、可审计决策路径。

## UI 契约层（ViewSchema）
- `types.ts` 定义 ViewSchema 结构。
- `application/ViewSchemaAssembler.ts` 组装领域详情页的读写契约。
- `ui/components/GenericFormEngine` 执行契约渲染。

## 目录结构
- `application/` 领域服务、capabilities、projections、coordinators
- `core/` CausalEngine、EventBus、Registry
- `domains/` 各领域聚合
- `infrastructure/` in-memory 仓库与初始种子
- `plugins/` 模块 UI
- `ui/` 通用组件、搜索、交互、弹窗
- `scripts/` 烟测脚本

## 后端集成
- `/api/state-logs`：状态日志写入与追溯
- `/api/read/p2p/*` & `/api/read/wip/*`：读侧查询
- `VITE_BACKEND_URL` 可指定远端 API

## 关键流程图（接手开发优先读）
### O2C（销售到收款）概览
```text
Sales Order -> OrderPrePlan -> Production Plan -> Inventory/WMS -> Shipment -> Finance Ledger
  |              |                 |               |              |              |
  |              |                 |               |              |              +-- O2C rules post revenue/cash
  |              |                 |               +-- PhysicalStockAdjusted@v1
  |              |                 +-- ProcessCompleted@v1
  +-- OrderSubmitted@v1
```

### P2P（采购到付款）概览
```text
Material Requirement -> Purchase Request -> PO Approval -> Shipment -> Receiving -> Finance Ledger
          |                   |                |              |            |           |
          |                   |                |              |            +-- PhysicalStockAdjusted@v1
          |                   |                |              +-- Logistics status updates
          |                   |                +-- OrderApproved@v1
          +-- Planning/MRP derives demand
```

### StateLog + Capability 机制
```text
Domain Service -> CausalEngine.publishState -> StateLog (local + optional backend)
                                      |
                                      +-- Capability.execute (Finance, Logistics, Quality...)
```

## 业财一体化标准（SAP 对齐版）
目标：对齐 SAP MM/FI 口径，支持后端持久化与可审计门控调节。

### P2P 标准分录口径（SAP 近似）
1) PO 批准（Commitment / GR-IR 预提）
- 触发事件：`OrderApproved@v1`
- 业务含义：形成采购承诺/预提，等待 GR/IV 对冲
- 会计处理（示例口径）：
  - DR: `PO_ACCRUAL_PENDING`（采购预提/承诺）
  - CR: `ACCOUNTS_PAYABLE_GRNI`（GR/IR 中间科目）

2) GR 入库（MIGO）
- 触发事件：`PhysicalStockAdjusted@v1`（Inbound）
- 业务含义：存货入账，冲减预提
- 会计处理：
  - DR: `INVENTORY_RAW`（原材料存货）
  - CR: `PO_ACCRUAL_PENDING`

3) IV 发票（MIRO）
- 触发事件：`InvoiceReceived@v1`
- 业务含义：发票入账并匹配 GR/PO，转入应付
- 会计处理：
  - DR: `ACCOUNTS_PAYABLE_GRNI`（冲减 GR/IR）
  - CR: `ACCOUNTS_PAYABLE_TRADE`（应付账款）
- 税务处理（必补）：价税分离
  - DR: `TAX_INPUT`（进项税）
  - CR: `ACCOUNTS_PAYABLE_TRADE`（税额计入应付）

4) AP 付款（F110）
- 触发事件：`ProcurementPaymentReleased@v1`
- 业务含义：应付结清
- 会计处理：
  - DR: `ACCOUNTS_PAYABLE_TRADE`
  - CR: `CASH_AT_BANK`

### 差异与补充口径（必补）
- 价格差异：发票价差/采购价差入 `PRICE_VARIANCE`
- 数量差异：收货数量差异入 `QTY_VARIANCE`
- 运费/杂费：进入 `FREIGHT_IN` 或按政策计入存货/费用
- 退货/红冲：GR/IV/付款的逆向事件与反向分录
- 多币种/汇率：交易币种 + 本位币，汇兑差异入 `FX_GAIN_LOSS`

### 门控调节（允许）
- 允许金额调节，但必须记录：
  - 原始金额 / 调整金额 / 门控原因 / 审批票据 / 触发事件
- 审计口径：`triggerEventId` + `traceToken` 全链路可追溯

### 后端持久化（要求）
- 存储范围：
  - `StateLog`（事件源）
  - `LedgerEntry`（分录）
  - `FinancialContextSnapshot`（上下文快照）
  - `FinancialInvoice`（发票）
- 读侧输出：
  - P2P Summary（已实现雏形）
  - P2P Reconciliation（金额/数量/差异）

## P2P 口径差距清单（现状 vs SAP 对齐）
以下为当前实现与标准口径的差距点，按优先级排序：

1) 税务口径缺失
- 现状：发票税额仅使用 `amount * 0.13`，且未入账。
- 目标：支持税码/价税分离/含税处理，税额分录落 `TAX_INPUT`。
- 相关代码：`application/FinanceService.ts`、`application/ProcurementService.ts`

2) 费用项与运杂费未入账
- 现状：无运费/保险/杂费入账逻辑。
- 目标：支持费用归集（`FREIGHT_IN`）或计入存货成本。
- 相关代码：`application/FinanceService.ts`

3) 价格/数量差异处理缺口
- 现状：对账只做简单容差判断（2%/1元），无差异分录。
- 目标：价格差异 → `PRICE_VARIANCE`，数量差异 → `QTY_VARIANCE`。
- 相关代码：`application/FinanceCausalService.ts`、`application/projections/p2pProjection.ts`

4) 退货/红冲链路缺失
- 现状：无 GR/IV/付款逆向事件与反向分录。
- 目标：支持退货、红冲、冲销审计闭环。
- 相关代码：`application/InventoryService.ts`、`application/FinanceService.ts`

5) 多币种与汇率缺失
- 现状：默认 CNY，未处理汇率与汇兑损益。
- 目标：交易币种 + 本位币折算，差异入 `FX_GAIN_LOSS`。
- 相关代码：`application/FinanceService.ts`

6) 规则可配置化不足
- 现状：规则与科目在种子中硬编码。
- 目标：规则/科目外部化配置（MDM + 配置服务）。
- 相关代码：`infrastructure/FinanceRepo.ts`

7) 门控调节与口径一致性
- 现状：门控可调节金额，但未落 “调节差异说明” 统一口径。
- 目标：调节必须记录原始金额、调整金额、原因、审批票据。
- 相关代码：`application/capabilities/FinanceIntegratedCapabilities.ts`

## 后端接口与表结构草案（Java 后端）
目标：后端持久化 StateLog + 分录 + 发票 + 快照，并提供读侧接口（P2P/WIP）。

### 接口草案（Spring Boot）
- POST `/api/state-logs`
  - 写入事件源（StateLog），供读侧投影与审计。
- GET `/api/state-logs?traceToken=&subjectId=&limit=`
  - 事件查询（已在前端调用）。
- GET `/api/read/p2p/summary?poId=`
  - P2P Summary（已存在 Java DTO：`P2PSummaryResponse`）。
- GET `/api/read/p2p/search?query=&limit=`
  - P2P 搜索（按 PO/Trace/供应商）。
- GET `/api/read/wip/summary?moId=`
  - WIP Summary（对齐现有前端 `ReadSideApi.ts`）。
- GET `/api/read/wip/search?query=&limit=`
  - WIP 搜索。
- GET `/api/read/cards/aggregate?poId=&orderId=&traceToken=&ledgerLimit=`
  - 读侧卡片聚合（P2P + Ledger + Inventory），并发 + 超时 + 降级。
- POST `/api/finance/ledger`
  - 持久化分录（写侧，来自 `postWithRule`）。
- POST `/api/finance/invoices`
  - 发票入账（IV）。
- POST `/api/finance/payments`
  - 付款释放（AP）。

### 表结构草案（Postgres）
1) `state_logs`
- id (PK), event_type, domain_id, trace_token, subject_id
- causal_parent, trigger_event_id, gate_trace_id, idempotency_key
- decision_output (JSONB), confidence, occurred_on, status, policy_version

2) `ledger_entries`
- id (PK), date, trace_token, trigger_event_id, rule_version_id
- context_snapshot_id, account, direction, amount, description, status
- created_at

3) `p2p_snapshot`
- po_id (PK), trace_token, supplier_id, currency, status
- total_amount, ordered_qty, received_qty, received_amount
- invoice_amount, payment_amount, issues(JSONB), mismatch_details(JSONB), updated_at

4) `o2c_snapshot`
- order_id (PK), trace_token, customer_id, currency, status
- total_amount, shipped_amount, invoice_amount, payment_amount, issues(JSONB), updated_at

5) `inventory_snapshot`
- sku_id (PK), total_on_hand, total_value, moving_average_cost, updated_at

3) `financial_context_snapshots`
- id (PK), source_id, tax_rate, currency, fx_rate, valuation_method
- created_at, metadata (JSONB)

4) `financial_invoices`
- id (PK), invoice_no, po_id, vendor_id, amount, tax_amount
- received_at, status, paid_amount, currency, note

5) `arbitration_tickets`
- id (PK), trace_token, trigger_log_id, domain_id, category, severity
- description, status, created_at, resolved_at, responsible_actor

### DTO 对齐建议
- `StateLog` 与前端 `types.ts` 对齐（字段名保持一致）。
- P2P/WIP Summary 响应保持与 `ReadSideApi.ts` 解析一致：
  - `steps` 字段含 `{ present, eventId, occurredOn, eventType }`。
  - `issues` 为字符串数组。

## 后端 DDD 分层引入（Java）
目标：引入清晰的 Domain/Application/Infrastructure 分层，不打断现有读侧能力。

### 目标分层包结构
- `domain/`：聚合根、值对象、领域事件  
  例：`ProcurementOrder`、`GoodsReceipt`、`Invoice`、`LedgerEntry`
- `application/`：用例编排（不落 DB）  
  例：`ApprovePOUseCase`、`PostGRUseCase`、`ReceiveInvoiceUseCase`、`ReleasePaymentUseCase`
- `infrastructure/`：仓储实现、事件存储、读侧投影  
  例：`Jdbc*Repository`、`JdbcStateLogStore`
- `presentation/`：Controller + DTO

### 渐进改造路线（P2P 优先）
Phase 1（不破现有功能）  
- 新增 `domain` 与 `application` 包，保留现有 `StateLog` 读侧。  
- P2P 写侧用例以领域聚合驱动（PO/GR/IV/AP）。  

Phase 2（读侧标准化）  
- P2P/WIP Summary 改为基于领域事件/聚合状态，而非字符串启发式。  
- 读侧 DTO 保持向前兼容。

Phase 3（全链路拓展）  
- 扩展 O2C/WIP 聚合写侧 + 财务持久化。  
- 逐步把前端业务逻辑迁移到后端（保留前端轻逻辑）。

### 前端与后端职责边界（最终形态）
- 后端：状态机、记账规则、风控/门控、跨域协调、财务口径。  
- 前端：表单校验、视图模型、交互编排、乐观更新。  
- 原则：前端不定义财务口径/状态机/分录规则。

## 开发与校验
- `npm run dev` 启动前端
- `npm run typecheck` 类型检查
- `npm run lint` / `npm run format`
- `npm run smoke:o2c` / `npm run smoke:wip`

## 新增模块/领域的建议流程
1. 在 `domains/<domain>/domain.ts` 设计四表聚合。
2. 在 `infrastructure/` 添加仓库与种子。
3. 在 `application/` 添加领域服务。
4. 如需跨域触发，新增 Capability 并在 `core/Registry.ts` 注册。
5. 在 `plugins/<module>/` 创建 UI，并在 `index.tsx` 注册。
6. 需要动态表单时，扩展 `ViewSchemaAssembler.ts`。

## 关键文件索引
- `core/CausalEngine.ts`
- `core/Registry.ts`
- `types.ts`
- `application/InventoryService.ts`
- `application/GatedAttentionMechanism.ts`
- `application/capabilities/FinanceIntegratedCapabilities.ts`
- `application/services/StateLogApi.ts`

## 数据存储与轻量化架构（冷热分层 + 可插拔）
目标：热数据 3 个月、可归档、表结构轻量、读侧可并发拼装。

### 表分层（DDD + 4 表的落地）
- Master/Business：主表只放高频字段，字段尽量少。
- State：只增不改的大表（StateLog、Movements、Ledger），重点做分区和幂等。
- Extension：大字段与策略快照放这里（JSONB 或外部存储指针）。
- Snapshot：读侧专用快照表（P2P/O2C/Inventory），避免 UI 扫历史大表。

### 分区与归档策略（默认方案）
- 事件类大表按月分区（state_logs / ledger_entries / inventory_movements）。
- 热保留 90 天（3 个月），超期分区转为归档或冷库。
- 合规保留由客户配置（仅影响归档层，不拖慢热库）。

### 幂等与重复写的控制
- 事件表使用 `idempotency_key` 做唯一约束或去重索引。
- 写侧入口统一生成幂等键，防止重放或重复请求膨胀。

### 读侧编排（参考美团 CF 思路）
- 每张卡片独立拉取，CompletableFuture 并发。
- 超时返回默认值，异常降级，输出 `partial/missingSections`。
- 读侧只负责“拼装视图”，不参与写侧状态机逻辑。

### 大字段策略
- 超大文本/附件不进主表，改为对象存储 + 引用字段。
- Extension 内 JSONB 限制大小，超过阈值转存外部。

## 领域落表清单（按 DDD 四表落地）
说明：这里只列出“结构归属”，具体字段按业务再细化。

### P2P（采购到付款）
- Master：`procurement_orders`（PO 主记录）、`goods_receipts`（GR）、`ap_invoices`（IV）、`ap_payments`（PAY）
- Business：`procurement_policies`（容差/审批策略/门控规则）
- State：`state_logs`、`ledger_entries`、`inventory_movements`
- Extension：`procurement_extensions`（策略快照、风险说明、审批记录）
- Snapshot：`p2p_snapshot`（三单匹配状态、差异、提示）

### O2C（销售到收款）
- Master：`sales_orders`（SO）、`shipments`（SHIP）、`ar_invoices`（AR）、`ar_receipts`（收款）
- Business：`sales_policies`（信用策略、价格策略、门控规则）
- State：`state_logs`、`ledger_entries`、`inventory_movements`
- Extension：`sales_extensions`（条款、交付策略、异常备注）
- Snapshot：`o2c_snapshot`（交付/收款/对账状态）

### Inventory/WMS（库存与入出库）
- Master：`inventory_skus`、`inventory_lots`、`warehouse_locations`
- Business：`inventory_policies`（安全库存、ABC 策略、补货策略）
- State：`inventory_movements`、`state_logs`
- Extension：`inventory_extensions`（估值策略、风险标签）
- Snapshot：`inventory_snapshot`（可用/在途/冻结/估值）

### Finance/Ledger（财务）
- Master：`ledger_accounts`、`fiscal_periods`
- Business：`posting_rules`（过账规则/门控策略）
- State：`ledger_entries`、`state_logs`
- Extension：`ledger_extensions`（审计备注/合规标记）
- Snapshot：`ledger_balances_snapshot`（科目余额、期间汇总）

## 状态机模板（P2P/O2C/Inventory）
统一格式：StateSet + Events + Guards + SideEffects + IdempotencyKey。

### P2P 状态机（模板）
- StateSet：`PO_SUBMITTED` → `PO_APPROVED` → `GR_POSTED` → `IV_RECEIVED` → `MATCHED` → `PAYMENT_RELEASED` → `CLOSED`
- Events：
  - `PurchaseOrderSubmitted@v1`
  - `PurchaseOrderApproved@v1`
  - `GoodsReceiptPosted@v1`
  - `InvoiceReceived@v1`
  - `ThreeWayMatched@v1`
  - `PaymentReleased@v1`
  - `P2PClosed@v1`
- Guards：
  - `GR` 前必须 `PO_APPROVED`
  - `PAYMENT_RELEASED` 前必须 `MATCHED`
  - 超量入库需门控：`overReceiptQty <= tolerance`
- SideEffects：
  - 发布 `state_logs`
  - 自动过账（Capability）
  - 更新 `p2p_snapshot`
- IdempotencyKey：`p2p:<poId>:<eventType>:<payloadHash>`

### O2C 状态机（模板）
- StateSet：`SO_SUBMITTED` → `SO_APPROVED` → `SHIP_CONFIRMED` → `AR_INVOICED` → `PAYMENT_RECEIVED` → `CLOSED`
- Events：
  - `SalesOrderSubmitted@v1`
  - `SalesOrderApproved@v1`
  - `ShipmentDelivered@v1`
  - `ArInvoiceIssued@v1`
  - `OrderPaymentReceived@v1`
  - `O2CClosed@v1`
- Guards：
  - 发货前信用门控
  - 发货前库存可用量检查
- SideEffects：
  - 发布 `state_logs`
  - 自动过账（Capability）
  - 更新 `o2c_snapshot`
- IdempotencyKey：`o2c:<soId>:<eventType>:<payloadHash>`

### Inventory 状态机（模板）
- StateSet：`AVAILABLE` / `ALLOCATED` / `IN_TRANSIT` / `FROZEN`
- Events：
  - `PhysicalStockAdjusted@v1`
  - `InventoryLotReceived@v1`
  - `InventoryLotIssued@v1`
  - `InventoryLotShipped@v1`
  - `InventoryFrozen@v1`
- Guards：
  - 冻结库位不可出库
  - 出库必须匹配有效 LOT
- SideEffects：
  - 更新 `inventory_snapshot`
  - 同步 WMS 位置/批次
- IdempotencyKey：`inv:<skuId>:<lotId>:<eventType>:<payloadHash>`

## 常用 KPI / 规则清单（行业通用，待业务确认）
说明：以下为常用公式模板，需结合你们业务口径确认字段定义。

### 库存类
- 库存周转率 = 销售成本（或出库成本） / 平均库存
- 库存周转天数 = 365 / 库存周转率
- 库存准确率 = 准确库存记录数 / 总库存记录数
- 缺货率 = 缺货次数 / 总需求次数
- 呆滞库存占比 = 超过阈值天数库存金额 / 总库存金额

### 采购类
- 采购准时率 = 按期交付订单数 / 总订单数
- 采购合格率 = 合格收货数量 / 总收货数量
- 采购降本率 =（原采购成本 - 新采购成本）/ 原采购成本
- 采购执行效率 = 实际完成采购单数 / 计划采购单数

### 物流类
- OTIF（按时足量）= 同时满足“按时 + 足量”的订单数 / 总订单数
- 投递成功率 = 成功投递单数 / 总投递单数
- 客诉率 = 客诉数量 / 总订单数

### 财务类
- 应收周转率 = 销售收入 / 平均应收账款
- DSO（应收周转天数）= 365 / 应收周转率
- 应付周转率 = 采购成本 / 平均应付账款
- DPO（应付周转天数）= 365 / 应付周转率
- 现金转换周期（CCC）= DIO + DSO - DPO
- 毛利率 =（销售收入 - 销售成本）/ 销售收入

## KPI 口径配置建议（避免“同名不同算”）
说明：同一指标在不同行业/公司口径差异很大，建议将口径配置化。

### 统一口径字段（建议）
- 时间窗口：日/周/月/季度/年（含自然日或工作日）
- 维度粒度：公司/事业部/仓库/客户/供应商/SKU/订单
- 成本口径：标准成本/移动平均成本/实际成本
- 库存口径：期初期末均值 / 日均（滚动平均）
- 金额口径：含税/未税、币种（本位币/交易币）

### 口径配置表（建议结构）
- `metric_id`：指标编码
- `name`：指标名
- `numerator_def`：分子定义（可读公式 + SQL 片段）
- `denominator_def`：分母定义
- `window_def`：时间窗口与刷新频率
- `grain`：粒度（SKU/订单/客户）
- `filters`：过滤条件（状态、仓库、渠道）
- `cost_basis`：成本基准（STD/MAVG/ACTUAL）

### 常见指标补充（业务可选）
#### 库存
- DIO（库存周转天数）= 365 / 库存周转率
- 安全库存达标率 = 达标 SKU 数 / 总 SKU 数
- 盘点差异率 = |盘点差异量| / 系统库存量
- 库存资金占用 = 库存金额 / 总资产（或营运资金）

#### 采购
- 价格差异（PPV）=（标准价 - 实际价）× 采购数量
- GR/IR 未清金额 = GRNI 余额（应付暂估）
- 采购退货率 = 退货数量 / 采购收货数量

#### 物流
- OTD（按期交付率）= 按期交付订单数 / 总订单数
- OTIF（按时足量）= 同时满足“按时 + 足量”的订单数 / 总订单数
- 运输成本率 = 运输成本 / 销售收入

#### 财务
- 应收账龄结构：0-30/31-60/61-90/90+
- 应付账龄结构：同上
- 期间损益 = 收入 - 成本 - 费用

## 跨模块指标口径（基于现有业务场景 + 行业常用口径）
说明：以下为“可落地”口径模板，默认以业务事实为依据，需结合客户口径确认。

### 采购（P2P）核心指标
- 采购合格率 = 合格收货数量 / 总收货数量
  - 数据来源：`goods_receipts` + 质量检验结果（如 `quality_defects`）
- 采购及时率 = 按期交付订单数 / 总订单数
  - 数据来源：`procurement_orders.expected_delivery_date` 与 `goods_receipts.occurred_on`
- 采购降本率 =（原采购成本 - 新采购成本）/ 原采购成本
  - 数据来源：`procurement_orders.unit_price`（基准价 vs 实际价）
- 综合降本率 =（基准成本 - 实际成本）/ 基准成本
  - 数据来源：采购 + 物流 + 质量（综合成本）
- 物料齐套率 = 齐套订单数 / 总订单数
  - 数据来源：P2P+Inventory，BOM 物料在库可用率
- 采购效率提升率 =（优化后效率 - 优化前效率）/ 优化前效率
  - 数据来源：采购周期、人均处理量等

### 物流（TMS）核心指标
- 投递成功率 = 成功投递单数 / 总投递单数
- 及时交付率（OTD）= 按期交付订单数 / 总订单数
- 客诉率 = 客诉数量 / 总订单数
- 运输成本率 = 运输成本 / 销售收入
  - 数据来源：`logistics_shipments` 与 `ledger_entries`

### 仓储（WMS）核心指标
- 作业及时率 = 按时完成作业数 / 总作业数
- 货损率 = 货损数量 / 总商品数量
- 单位储存成本 = 总存储成本 / 平均库存数量
- 数字准确率 = 准确数据条目 / 总数据条目
  - 数据来源：`inventory_movements` + 盘点差异

### 计划（Planning）核心指标
- 库存周转率 = 销售成本 / 平均库存
- 库存周转天数 = 365 / 库存周转率
- 库存销售比 = 库存金额 / 销售额
- 计划准确率 = 1 - |实际产量 - 计划产量| / 计划产量
- 安全库存 =（最大日需求量 × 最大提前期）-（平均日需求量 × 平均提前期）

### 跨域组合指标（P2P + Inventory + Finance）
- 三单匹配率 = 三单匹配成功的 PO 数 / 总 PO 数
  - 数据来源：`p2p_snapshot` 或 `ledger_entries` 的匹配标记
- GR/IV 偏差率 = |GR 金额 - IV 金额| / PO 金额
  - 数据来源：`goods_receipts` / `ap_invoices` / `procurement_orders`
- 暂估应付清零率 = 已清零 GRNI 余额的 PO 数 / 总 PO 数
  - 数据来源：`ledger_entries` + `p2p_snapshot`

### 跨域组合指标（O2C + Inventory + Finance）
- 发货及时率 = 按期发货订单数 / 总订单数
  - 数据来源：`shipments` 与 `sales_orders.due_date`
- 收款及时率 = 按期收款订单数 / 总订单数
  - 数据来源：`ar_receipts` 与 `sales_orders.payment_terms`
- COGS 对齐率 = 订单出库成本与总账 COGS 差异为 0 的订单数 / 总订单数
  - 数据来源：`inventory_movements` + `ledger_entries`

## 状态机书写规范（建议落地标准）
目标：保证可读、可追溯、可回放、可补偿，避免“状态漂移”。

### 统一结构
- StateSet：领域状态集合（稳定、少而精）。
- Transition：允许的状态迁移矩阵（from → to + 触发事件）。
- Guard：前置条件（必填），失败要输出可读阻断原因。
- SideEffects：发布 StateLog、更新 Snapshot、触发 Capability。
- IdempotencyKey：每个事件必须有幂等键。
- Compensation：必须定义可逆事件（冲销/回滚）。

### 命名与版本
- 事件命名：`<DomainAction>@v1`（例如 `PurchaseOrderApproved@v1`）。
- 状态命名：大写枚举，如 `PO_APPROVED`、`GR_POSTED`。
- 版本变更：只新增不删旧事件，兼容老读侧。

### 必选字段（Event Schema）
- `eventType` / `domainId` / `traceToken` / `subjectId`
- `idempotencyKey` / `occurredOn` / `decisionOutput`
- `status`（COMMITTED/REJECTED/ROLLED_BACK）

### Guard 输出模板
- `code`：阻断原因编码（如 `PO_NOT_APPROVED`）
- `message`：可读说明
- `data`：必要的业务上下文

### Compensation 规范
- 每个不可逆动作必须有“反向事件”（冲销/撤回）。
- 反向事件写入 StateLog，并更新 Snapshot。

## 状态机模板（可直接复制）
以下模板用于业务落地，建议每个领域放在 `application/<domain>/StateMachine.ts`。

### P2P（采购到付款）
StateSet:
`PO_SUBMITTED` → `PO_APPROVED` → `GR_POSTED` → `IV_RECEIVED` → `MATCHED` → `PAYMENT_RELEASED` → `CLOSED`

Transitions:
- `PO_SUBMITTED` -> `PO_APPROVED` via `PurchaseOrderApproved@v1`
- `PO_APPROVED` -> `GR_POSTED` via `GoodsReceiptPosted@v1`
- `GR_POSTED` -> `IV_RECEIVED` via `InvoiceReceived@v1`
- `IV_RECEIVED` -> `MATCHED` via `ThreeWayMatched@v1`
- `MATCHED` -> `PAYMENT_RELEASED` via `PaymentReleased@v1`
- `PAYMENT_RELEASED` -> `CLOSED` via `P2PClosed@v1`

Guards:
- GR 必须 PO_APPROVED
- Payment 必须 MATCHED
- 超量入库必须容差内（或走冲销/补单）

Compensation:
- `GoodsReceiptReversed@v1`
- `InvoiceReversed@v1`
- `PaymentReversed@v1`

### O2C（销售到收款）
StateSet:
`SO_SUBMITTED` → `SO_APPROVED` → `SHIP_CONFIRMED` → `AR_INVOICED` → `PAYMENT_RECEIVED` → `CLOSED`

Guards:
- 发货前信用门控
- 发货前库存可用量检查

Compensation:
- `ShipmentReversed@v1`
- `ArInvoiceReversed@v1`
- `PaymentReversed@v1`

### Inventory（库存/批次）
StateSet:
`AVAILABLE` / `ALLOCATED` / `IN_TRANSIT` / `FROZEN`

Guards:
- 冻结库位不可出库
- 出库必须匹配有效 LOT

Compensation:
- `InventoryAdjustmentReversed@v1`
- `InventoryLotReversed@v1`

## 状态机实现建议
- 写侧只负责状态迁移与 StateLog 产出。
- 读侧用 Snapshot 汇总状态（避免历史全量扫描）。
- 任何 “跨域动作” 必须通过 Capability 触发，不允许直接跨域写。

## 因果链闭环（业务如何形成闭环）
目标：把业务事实变成可回放、可审计、可对账的因果链，最终闭环到财务与治理。

### 总体闭环（通用）
```text
事实输入 -> 领域写侧 -> StateLog -> Capability -> 读侧 Snapshot -> 审计/对账 -> 闭环
```

关键原则：
- 每个业务动作必须发布 StateLog，确保可追溯。
- Capability 是跨域桥梁（业务触发财务/库存/物流）。
- Snapshot 是读侧闭环面板来源，不直接扫历史表。
- 对账与审计只读 Snapshot + Ledger，不重算业务事实。

### P2P 闭环（采购到付款）
```text
PR/PO -> PO_APPROVED -> GR_POSTED -> IV_RECEIVED -> THREE_WAY_MATCHED -> PAYMENT_RELEASED -> P2P_CLOSED
   |         |              |             |                |                   |
   |         |              |             |                |                   +-- Ledger: AP/Cash
   |         |              |             |                +-- Snapshot: p2p_snapshot
   |         |              |             +-- Ledger: AP/GRNI
   |         |              +-- Inventory: PhysicalStockAdjusted@v1
   |         +-- Guard: approval + tolerance
   +-- StateLog: PurchaseOrderSubmitted@v1
```

闭环产物：
- `p2p_snapshot`（三单匹配状态、差异、阻断原因）
- `ledger_entries`（GRNI/应付/现金）
- `state_logs`（全链路回放）

### O2C 闭环（销售到收款）
```text
SO_SUBMITTED -> SO_APPROVED -> SHIP_CONFIRMED -> AR_INVOICED -> PAYMENT_RECEIVED -> O2C_CLOSED
   |               |              |               |                   |
   |               |              |               |                   +-- Ledger: Cash/AR
   |               |              |               +-- Ledger: AR/Revenue
   |               |              +-- Inventory: PhysicalStockAdjusted@v1
   |               +-- Guard: credit gate + inventory availability
   +-- StateLog: SalesOrderSubmitted@v1
```

闭环产物：
- `o2c_snapshot`（交付/收款/对账状态）
- `ledger_entries`（应收/收入/现金）
- `state_logs`（链路追溯）

### Inventory/WMS 闭环（库存闭环）
```text
Inbound -> Putaway -> Available -> Issue/Ship -> Movement Posted -> Stock Reconciled
    |         |            |           |              |                 |
    |         |            |           |              |                 +-- Snapshot: inventory_snapshot
    |         |            |           +-- StateLog: PhysicalStockAdjusted@v1
    |         |            +-- Guard: location frozen
    |         +-- Lot evidence (lot/location)
    +-- Causal evidence ties to PO/MO/SO via traceToken
```

闭环产物：
- `inventory_snapshot`（可用/冻结/估值）
- `inventory_movements`（变动流水）
- `state_logs`（跨域追溯）

### 审计闭环（治理）
```text
StateLog -> Snapshot -> Audit Rules -> Governance Ticket -> Resolution -> StateLog
```

典型场景：
- 三单不匹配 -> 生成治理票据 -> 冲销/补单 -> 重新匹配 -> 关闭

### 追溯规则（Trace）
- `traceToken` 贯穿 P2P/O2C/Inventory 的所有事件。
- `subjectId` 指向聚合根（PO/SO/MO/SKU）。
- 读侧通过 `traceToken` 拼装因果链 DAG，用于回放与审计。

## 闭环结构表（节点 → 事件 → 表/快照）
说明：每个节点明确 “触发事件 + 写入表 + 快照更新 + 关键字段”。

### P2P 闭环结构表
| 阶段 | 触发事件（已落地） | 主表写入（已落地） | 读侧聚合（已落地） | 关键字段 |
| --- | --- | --- | --- | --- |
| 采购申请/下单 | `PurchaseOrderSubmitted@v1` | `procurement_orders`, `procurement_order_lines` | `state_logs` + `p2p_snapshot` | `po_id, supplier_id, total_amount, currency` |
| 采购审批 | `OrderApproved@v1` | `procurement_orders` | `state_logs` + `p2p_snapshot` | `approved_by, approved_at, status` |
| 收货入库 | `GoodsReceipt@v1` / `PhysicalStockAdjusted@v1`(Inbound) | `inventory_lots`, `inventory_movements` | `state_logs` + `p2p_snapshot` | `po_id, lot_id, qty, amount` |
| 发票录入 | `InvoiceReceived@v1` | (MVP) `state_logs` | `state_logs` + `p2p_snapshot` | `po_id, invoice_id, amount, tax` |
| 付款释放 | `ProcurementPaymentReleased@v1` | `ledger_entries` | `ledger_entries` + `p2p_snapshot` | `payment_id, amount, account` |
| 冲销/补单 | `RollbackApplied@v1` | `ledger_entries` | `ledger_entries` + `p2p_snapshot` | `reversal_of, amount` |
| 关闭 | (规划) `P2PClosed@v1` | (规划) `p2p_snapshot` | `p2p_snapshot`（已建表） | `status, closed_at` |

### O2C 闭环结构表
| 阶段 | 触发事件（已落地） | 主表写入（已落地） | 读侧聚合（已落地） | 关键字段 |
| --- | --- | --- | --- | --- |
| 订单提交 | `OrderSubmitted` | `sales_orders`, `sales_order_lines` | `state_logs` + `sales_*` | `so_id, customer_id, total_amount` |
| 发货确认 | `ShipmentDelivered@v1` | `shipments`, `shipment_lines`, `inventory_movements` | `state_logs` + `shipments` | `so_id, ship_id, qty, cogs` |
| 应收开票 | (规划) `ArInvoiceIssued@v1` | (规划) `ar_invoices` + `ledger_entries` | `o2c_snapshot`（已建表） | `invoice_id, amount, account` |
| 收款确认 | `OrderPaymentReceived@v1` | (MVP) `ledger_entries` | `ledger_entries` | `receipt_id, amount, cash_account` |
| 关闭 | (规划) `O2CClosed@v1` | (规划) `o2c_snapshot` | `o2c_snapshot`（已建表） | `status, closed_at` |

### Inventory/WMS 闭环结构表
| 阶段 | 触发事件（已落地） | 主表写入（已落地） | 读侧聚合（已落地） | 关键字段 |
| --- | --- | --- | --- | --- |
| 入库/上架 | `PhysicalStockAdjusted@v1`(Inbound/Putaway) | `inventory_lots`, `inventory_movements` | `state_logs` + `inventory_*` | `sku_id, lot_id, qty, unit_cost` |
| 领料/发料 | `PhysicalStockAdjusted@v1`(Issue) | `inventory_movements` | `state_logs` + `inventory_movements` | `mo_id, qty, lot_id` |
| 出库发货 | `ShipmentDelivered@v1` + `PhysicalStockAdjusted@v1`(Outbound) | `shipment_lines`, `inventory_movements` | `state_logs` + `inventory_movements` | `so_id, qty, lot_id` |
| 冻结/解冻 | (规划) `InventoryFrozen@v1` | `warehouse_locations` | `inventory_snapshot`（已建表） | `location_id, is_frozen` |

### 审计闭环结构表
| 阶段 | 触发事件（已落地） | 主表写入（已落地） | 读侧聚合（已落地） | 关键字段 |
| --- | --- | --- | --- | --- |
| 异常检测 | (规划) `AuditIssueDetected@v1` | (规划) `governance_tickets` | (规划) `audit_snapshot` | `issue_code, severity, traceToken` |
| 仲裁/修复 | (规划) `AuditIssueResolved@v1` | (规划) `governance_tickets` | (规划) `audit_snapshot` | `resolution, resolved_at` |
| 冲销/补单 | `RollbackApplied@v1` | `ledger_entries` | `ledger_entries` | `reversal_of, amount` |


## 容量预估脚本
路径：`scripts/db_storage_estimator.ts`

示例：
```bash
npx tsx scripts/db_storage_estimator.ts --tps 50 --events-per-request 4 --row-bytes 800 --retention-days 90 --index-multiplier 2.5
npx tsx scripts/db_storage_estimator.ts --rows-per-day 3000000 --row-bytes 900
```

解释：
- `row-bytes` 可用真实库的平均行大小替换（上线后校准）。
- `index-multiplier` 用于估算索引放大（建议 2.0~3.0）。
