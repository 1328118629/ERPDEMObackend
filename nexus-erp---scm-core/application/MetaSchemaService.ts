/**
 * 🏛️ MetaSchema Service (全景演进大脑)
 * 职责：定义《产品链路协同全景图》与代码 4-Table 结构的映射规则。
 */

export type TableLayer = 'MASTER' | 'BUSINESS' | 'STATE' | 'EXTENSION';

// 👈 Fix: Added DomainLink interface for mesh visualization
export interface DomainLink {
    source: string;
    target: string;
    protocol: string;
    sourceLayer: TableLayer;
    targetLayer: TableLayer;
    description: string;
}

// 👈 Fix: Added DomainContextMeta interface for mesh visualization
export interface DomainContextMeta {
    id: string;
    name: string;
    roles: string[];
    dependencies: DomainLink[];
}

export interface AlignmentNode {
    id: string;
    section: 'PLANNING' | 'DEVELOPMENT' | 'EXECUTION' | 'SETTLEMENT';
    label: string;
    subFeatures: string[];
    status: 'IMPLEMENTED' | 'WIP' | 'GAP';
    mapping?: {
        master?: string;
        business?: string;
        state?: string;
        extension?: string;
    };
    description: string;
}

export class MetaSchemaService {
    /**
     * 🗺️ 获取对齐全景图的原子节点列表
     * 完全对齐图 2 中的每一个蓝色框与文本描述
     */
    getDetailedAlignmentMap(): AlignmentNode[] {
        return [
            {
                id: 'PROD_PLAN',
                section: 'PLANNING',
                label: '商品企划 (Planning)',
                subFeatures: ['波段规划', '品类规划', '买手/设计师协同'],
                status: 'GAP',
                description: '图2起点：目前系统缺乏前置企划模块，波段预算未与财务预算互锁。',
                mapping: { master: 'PlanningMaster (Missing)' }
            },
            {
                id: 'MARKET_INTEL',
                section: 'PLANNING',
                label: '情报与样衣库',
                subFeatures: ['市场情报收集', '样衣信息库', '选品逻辑'],
                status: 'GAP',
                description: '缺少选品流程，样衣库目前仅作为普通物料存在。',
            },
            {
                id: 'DEVELOPMENT',
                section: 'DEVELOPMENT',
                label: '研发打样 (Sampling)',
                subFeatures: ['打样进度', '排版CAD', '研发BOM', '工序工价', '核价单'],
                status: 'IMPLEMENTED',
                description: '核心已实现：TechPack 已支持 BOM 与工序流。',
                mapping: { 
                    master: 'StyleMaster', 
                    business: 'TechPack (IE Rules)',
                    state: 'SampleIteration',
                    extension: 'StyleExtension'
                }
            },
            {
                id: 'REVIEW',
                section: 'DEVELOPMENT',
                label: '样衣评审',
                subFeatures: ['样衣评审闭环', '正式款式信息转换'],
                status: 'WIP',
                description: '样衣转大货的评审逻辑正在开发，目前依赖人工标记。',
                mapping: { state: 'ReviewLog' }
            },
            {
                id: 'REVIEW_TO_PROD',
                section: 'DEVELOPMENT',
                label: '正式款式转换',
                subFeatures: ['款式库同步', '属性继承'],
                status: 'IMPLEMENTED',
                description: '已完成：通过 Vault 插件支持正式款式归档。'
            },
            {
                id: 'STD_PACK',
                section: 'DEVELOPMENT',
                label: '标准资料包',
                subFeatures: ['标准BOM', '工序工价', '核价单', '排版CAD'],
                status: 'IMPLEMENTED',
                description: '已完成：通过 TechPack 固化款式生产标准。',
                mapping: { business: 'ManufacturingSpec' }
            },
            {
                id: 'DEMAND',
                section: 'EXECUTION',
                label: '订单需求 (OMS)',
                subFeatures: ['销售单同步', 'ATP 缺口计算'],
                status: 'IMPLEMENTED',
                description: '已完成：订单中心已实现跨渠道同步。',
                mapping: { master: 'SalesOrderMaster', business: 'OrderStrategy' }
            },
            {
                id: 'PRODUCTION',
                section: 'EXECUTION',
                label: '生产跟进 (MOM)',
                subFeatures: ['生产进度跟进', 'CMT/FOB 协同', '电子工票'],
                status: 'WIP',
                description: '工序级跟进尚不完整，PDA 管理正在灰度。',
                mapping: { master: 'ProductionMaster', state: 'ProcessNodeState' }
            },
            {
                id: 'QC',
                section: 'EXECUTION',
                label: 'QC 质检 (QMS)',
                subFeatures: ['物料质检', '产前/中/尾检', '外观/理化'],
                status: 'WIP',
                description: '质检结果已记录，但未强制触发库存锁定逻辑。',
                mapping: { master: 'InspectionMaster', state: 'DefectOccurrence' }
            },
            {
                id: 'WMS',
                section: 'EXECUTION',
                label: '入库与成品仓',
                subFeatures: ['预约入库', '成品出入库 (返修)', '货位管理'],
                status: 'IMPLEMENTED',
                description: '已完成：3D 孪生与物理库存对齐。',
                mapping: { master: 'InventoryMaster', business: 'StockLevel' }
            },
            {
                id: 'FINANCE',
                section: 'SETTLEMENT',
                label: '财务结算 (FICO)',
                subFeatures: ['应收/应付', '成本核算', '超付提醒'],
                status: 'IMPLEMENTED',
                description: '已完成：单品全生命周期成本自动结算。',
                mapping: { master: 'LedgerEntry', business: 'PostingRule' }
            }
        ];
    }

    // 👈 Fix: Added getDirectedPanorama method for alignment visualization
    getDirectedPanorama(): { nodes: AlignmentNode[], links: { from: string, to: string, isLogicBroken: boolean }[] } {
        const nodes = this.getDetailedAlignmentMap();
        const links = [
            { from: 'PROD_PLAN', to: 'DEVELOPMENT', isLogicBroken: true },
            { from: 'DEVELOPMENT', to: 'REVIEW', isLogicBroken: false },
            { from: 'REVIEW', to: 'STD_PACK', isLogicBroken: false },
            { from: 'STD_PACK', to: 'DEMAND', isLogicBroken: false },
            { from: 'DEMAND', to: 'PRODUCTION', isLogicBroken: false },
            { from: 'PRODUCTION', to: 'QC', isLogicBroken: true },
            { from: 'QC', to: 'WMS', isLogicBroken: false },
            { from: 'WMS', to: 'FINANCE', isLogicBroken: false }
        ];
        return { nodes, links };
    }

    // 👈 Fix: Added mock mesh data for global topology visualization
    getGlobalMesh(): DomainContextMeta[] {
        return [
            { 
                id: 'SCM_BRAIN', name: '战略指挥塔 (SCM Brain)', roles: ['STRATEGIC_COMMAND'], 
                dependencies: [
                    { source: 'SCM_BRAIN', target: 'PRODUCTION', protocol: 'STRATEGY_SYNC', sourceLayer: 'BUSINESS', targetLayer: 'BUSINESS', description: '决策指令同步' }
                ] 
            },
            { 
                id: 'SALES', name: '销售中心 (OMS)', roles: ['OMS'], 
                dependencies: [
                    { source: 'SALES', target: 'PRODUCTION', protocol: 'DEMAND_PULL', sourceLayer: 'MASTER', targetLayer: 'BUSINESS', description: '订单需求拉动' }
                ] 
            },
            { 
                id: 'PRODUCTION', name: '制造中心 (MOM)', roles: ['MOM'], 
                dependencies: [
                    { source: 'PRODUCTION', target: 'INVENTORY', protocol: 'STOCK_LOCK', sourceLayer: 'BUSINESS', targetLayer: 'BUSINESS', description: '物料预占' },
                    { source: 'PRODUCTION', target: 'FINANCE', protocol: 'COST_ACCRUAL', sourceLayer: 'STATE', targetLayer: 'STATE', description: '计件工资预提' }
                ] 
            },
            { id: 'FINANCE', name: '业财一体 (FICO)', roles: ['FICO'], dependencies: [] },
            { 
                id: 'PERSONNEL', name: '人力资源 (IAM)', roles: ['IAM'], 
                dependencies: [
                    { source: 'PERSONNEL', target: 'PRODUCTION', protocol: 'SKILL_SYNC', sourceLayer: 'MASTER', targetLayer: 'EXTENSION', description: '人员技艺同步' }
                ] 
            },
            { 
                id: 'ASSETS', name: '设备资产 (EAM)', roles: ['EAM'], 
                dependencies: [
                    { source: 'ASSETS', target: 'PRODUCTION', protocol: 'MACHINE_STATUS', sourceLayer: 'STATE', targetLayer: 'EXTENSION', description: '设备心跳监测' }
                ] 
            },
            { id: 'INVENTORY', name: '智能仓储 (WMS)', roles: ['WMS'], dependencies: [] },
            { id: 'QUALITY', name: '质量控制 (QMS)', roles: ['QMS'], dependencies: [] },
            { id: 'LOGISTICS', name: '物流履约 (TMS)', roles: ['TMS'], dependencies: [] },
            { id: 'PARTNER_NETWORK', name: '伙伴网络 (SRM)', roles: ['SRM'], dependencies: [] }
        ];
    }
}

export const metaSchemaService = new MetaSchemaService();