
import { DomainCharter } from '../types';

/**
 * ⚖️ Nexus Domain Charters - 组织操作系统宪法库
 * 这里定义了每个业务域的权责边界与因果红线
 */
export const DOMAIN_CHARTERS: Record<string, DomainCharter> = {
    'PLANNING': {
        domainId: 'PLANNING',
        purpose: '将战略假设转化为可被执行系统理解的“资源意图”。',
        coreFact: '战略资源分配方案已获得组织授权。',
        triggerMoment: '企划波段冻结发布（Publish）的那一刻。',
        publishedContracts: ['PlanningIntentDeclared@v1'],
        consumedContracts: ['MarketSignal', 'HistoricalPnL'],
        failureMode: '下游研发、采购和生产失去“锚点”，系统退化为被动响应订单的简单执行器。'
    },
    'ECO': {
        domainId: 'ECO',
        purpose: '对“已冻结标准”的任何偏离，进行组织级合法性治理。',
        coreFact: '变更指令已通过全域影响评估并获准执行。',
        triggerMoment: '变更评审通过（Release）的那一刻。',
        publishedContracts: ['EngineeringChangeReleased@v1'],
        consumedContracts: ['ChangeProposed@v1', 'ImpactAssessment'],
        failureMode: '标准与实绩脱节，各部门产生逻辑噪音，导致大规模呆滞物料或质量事故。'
    },
    'PROCUREMENT': {
        domainId: 'PROCUREMENT',
        purpose: '将“资源需求”转化为受法律和成本约束的“供应承诺”。',
        coreFact: '外部合作伙伴对交付与价格的最终确认。',
        triggerMoment: '合同/订单审批核准（Approve）的那一刻。',
        publishedContracts: ['OrderApproved@v1'],
        consumedContracts: ['PlanningIntentDeclared@v1', 'MaterialRequirement'],
        failureMode: '库存中心失去“在途可信度”，ATP 计算崩塌，供应连通性中断。'
    },
    'PRODUCTION': {
        domainId: 'PRODUCTION',
        purpose: '在资源与时间约束下，将“交付意图”转化为真实的物理动作。',
        coreFact: '某一物理工序/任务的实绩完成或真实阻断。',
        triggerMoment: '工序过站报工（Complete）的那一刻。',
        publishedContracts: ['ProcessCompleted@v1'],
        consumedContracts: ['OrderSubmitted@v1', 'ManufacturingSpecSealed@v1'],
        failureMode: '制造层成为黑盒，财务核算、质量追溯和 ESG 计量全部失去实绩支撑。'
    },
    'QUALITY': {
        domainId: 'QUALITY',
        purpose: '对“偏离预期的事实”进行权威确认、分级与责任溯源。',
        coreFact: '某一缺陷事实已获得组织判定的“不可撤回性”。',
        triggerMoment: '缺陷判定确认（Confirm）的那一刻。',
        publishedContracts: ['QualityDefectConfirmed@v1'],
        consumedContracts: ['ProcessCompleted@v1'],
        failureMode: '锁库、返工、索赔失去法律依据，质量治理退化为单纯的表格记录。'
    },
    'TRACEABILITY': {
        domainId: 'TRACEABILITY',
        purpose: '穿透全域节点，回答“因果链在何处崩坏”。',
        coreFact: '因果路径的完整性缺失点。',
        triggerMoment: '链路完整性校验失败的那一刻。',
        publishedContracts: ['ChainBreakDetected@v1'],
        consumedContracts: ['QualityDefectConfirmed@v1', 'ProcessCompleted@v1'],
        failureMode: '事故处理陷入“逐条排查”低效模式，无法进行规模化召回。'
    },
    'ESG': {
        domainId: 'ESG',
        purpose: '将资源消耗转化为可计量、可对冲的价值/责任账单。',
        coreFact: '物理动作产生的碳足迹与能源脉冲。',
        triggerMoment: '动作完工信号到达（Accrual）的那一刻。',
        publishedContracts: ['EnergyConsumed@v1'],
        consumedContracts: ['ProcessCompleted@v1', 'AssetHeartbeat'],
        failureMode: '可持续发展数据沦为年度估算，无法支撑“单件碳足迹”的业财一体核算。'
    }
};
