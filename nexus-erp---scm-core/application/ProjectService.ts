
import { 
    ProjectAggregate, 
    ProjectMaster, 
    WorkflowNode, 
    ContractBaseline, 
    DeliveryMilestone,
    LegalContract,
    FinancialSettlement
} from '../domains/project/domain';

export class ProjectService {
    private projects: ProjectAggregate[] = [];

    constructor() { this.seed(); }

    private seed() {
        const now = new Date();
        const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86400000);
        
        // 🚀 案例：全周期闭环大货项目
        const p1Id = 'PRJ-2024-C2C';
        
        // 1. 起点：商流契约
        const contract = new LegalContract(
            'CON-7788', 'CT-2405-001', 1250000, 30, 
            addDays(now, -60), addDays(now, 30), 'SIGNED'
        );

        // 2. 终点：财务回款
        const settlement = new FinancialSettlement(
            'SET-7788', 1250000, 375000, null, 'PARTIAL' // 仅付了30%预付
        );

        // 3. 核心节点
        const nodes = [
            new WorkflowNode('N1', '合规性初审', 'GOV', [], 'COMPLETED', 100, 'Legal'),
            new WorkflowNode('N2', '生产执行', 'MFG', ['N1'], 'RUNNING', 45, 'Alex'),
            new WorkflowNode('N3', '尾款对账', 'GOV', ['N2'], 'LOCKED', 0, 'Finance'),
        ];

        // 4. 全图里程碑 (涵盖商流与资金流)
        const milestones: DeliveryMilestone[] = [
            { label: '契约生效', plannedDate: addDays(now, -60), estimatedDate: addDays(now, -60), actualDate: addDays(now, -60), stage: 'COMMERCIAL' },
            { label: '样品封样', plannedDate: addDays(now, -45), estimatedDate: addDays(now, -45), actualDate: addDays(now, -45), stage: 'DESIGN' },
            { label: '物料就绪', plannedDate: addDays(now, -10), estimatedDate: addDays(now, -10), actualDate: addDays(now, -10), stage: 'SOURCING' },
            { label: '大货交放', plannedDate: addDays(now, 10), estimatedDate: addDays(now, 15), actualDate: null, stage: 'LOGISTICS' },
            { label: '货款结清', plannedDate: addDays(now, 45), estimatedDate: addDays(now, 50), actualDate: null, stage: 'FINANCE' }
        ];

        const p1 = new ProjectAggregate(
            new ProjectMaster(p1Id, 'PRD-2001', '全链路测试项目 (经典丹宁)', 'OEM', 'Sarah Wu', addDays(now, 30), 1000000, 450000, 'ACTIVE'),
            nodes,
            contract,
            settlement,
            new ContractBaseline('BL-01', addDays(now, -55), 'v1.0', 'TP-01', 980000, 90, 'SIGN_HASH_0x123'),
            milestones
        );

        this.projects = [p1];
    }

    async getProjectList() { return this.projects; }

    async getStrategicAdvices(prjId: string) {
        const prj = this.projects.find(p => p.id === prjId);
        if (!prj) return [];
        const advices = [];
        // 财务风险预警
        if (prj.settlement && prj.settlement.receivedAmount / prj.settlement.invoicedAmount < 0.5) {
            advices.push({
                id: 'AD-FIN-01', domain: 'FINANCE', level: 'CRITICAL',
                title: '资金回笼严重滞后',
                content: '当前项目已进入生产中后期，但回款率仅 30%（预付款）。建议在发货前触发第二次款项催收指令。',
                actionLabel: '推送对账单', actionType: 'FINANCE'
            });
        }
        return advices;
    }

    async getNodeOperationalDetail(prjId: string, nodeId: string) { return null; }
}

export const projectService = new ProjectService();
