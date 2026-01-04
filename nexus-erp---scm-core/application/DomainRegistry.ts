
import { AlignmentRequirement } from '../types';

export interface DomainProfile {
    domainId: string;
    label: string;
    section: 'PLANNING' | 'DEVELOPMENT' | 'EXECUTION' | 'SETTLEMENT' | 'RESOURCE' | 'GOVERNANCE';
    requirements: AlignmentRequirement;
}

/**
 * 🗺️ Domain Registry - 现代 ERP 全域业务版图
 * 我们在这里定义“理想状态”，演进蓝图将根据此表去探测代码实绩。
 */
export const DOMAIN_PROFILES: DomainProfile[] = [
    {
        domainId: 'PLANNING',
        label: '战略企划 (Planning)',
        section: 'PLANNING',
        requirements: {
            requiredMasters: ['PlanningMaster'],
            requiredBusiness: ['WaveQuotaStrategy'],
            requiredStateEvents: ['PlanningIntentDeclared@v1'],
            requiredCapabilities: ['CAP-SLOT-DERIVE'],
            requiredViews: ['StrategicBoard']
        }
    },
    {
        domainId: 'ECO',
        label: '工程变更 (ECO/PLM)',
        section: 'DEVELOPMENT',
        requirements: {
            requiredMasters: ['ChangeOrderMaster'],
            requiredBusiness: ['ImpactMatrixRule'],
            requiredStateEvents: ['EngineeringChangeReleased@v1'],
            requiredCapabilities: ['CAP-ECO-INFLUENCE'],
            requiredViews: ['EcoConsole']
        }
    },
    {
        domainId: 'PRODUCTION',
        label: '制造执行 (MOM/APS)',
        section: 'EXECUTION',
        requirements: {
            requiredMasters: ['ProductionOrderMaster', 'WorkCenterMaster'],
            requiredBusiness: ['SchedulingConstraint'],
            requiredStateEvents: ['ProcessCompleted@v1', 'MachineHeartbeat@v1'],
            requiredCapabilities: ['CAP-APS-SOLVER'],
            requiredViews: ['GanttTower']
        }
    },
    {
        domainId: 'ESG',
        label: '能耗治理 (Sustainability)',
        section: 'SETTLEMENT',
        requirements: {
            requiredMasters: ['CarbonMeterMaster'],
            requiredBusiness: ['EmissionFactorStrategy'],
            requiredStateEvents: ['EnergyConsumed@v1'],
            requiredCapabilities: ['CAP-CARBON-ACCRUAL'],
            requiredViews: ['EsgDashboard']
        }
    },
    {
        domainId: 'FICO',
        label: '业财一体 (Finance)',
        section: 'SETTLEMENT',
        requirements: {
            requiredMasters: ['LedgerEntry'],
            requiredBusiness: ['PostingRule'],
            requiredStateEvents: ['FinancialVoucherAccrued@v1'],
            requiredCapabilities: [],
            requiredViews: ['PnLBoard']
        }
    },
    {
        domainId: 'IAM',
        label: '组织与绩效 (HRM)',
        section: 'RESOURCE',
        requirements: {
            requiredMasters: ['UserMaster'],
            requiredBusiness: ['PieceRatePolicy'],
            requiredStateEvents: ['SkillEvolved@v1'],
            requiredCapabilities: ['CAP-PAYROLL-CALC'],
            requiredViews: ['OrgGraph']
        }
    }
];
