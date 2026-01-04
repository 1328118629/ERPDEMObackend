
import { 
    PlanningAggregate, PlanningMaster, WaveStrategy, OtbSnapshot, PlanningExtension 
} from '../domains/planning/domain';

class PlanningRepository {
    private plans = new Map<string, PlanningAggregate>();

    constructor() {
        this.seed();
    }

    private seed() {
        const id = 'PLN-2025-SS';
        const master = new PlanningMaster(
            id, '2025-春夏-战略总纲', 1, 5000000, 'DRAFT', new Date(), new Date()
        );
        const waves = [
            new WaveStrategy('W1', 'W1-波段', new Date('2025-03-01'), [
                { id: 'Q1', category: '上装', targetSkuCount: 12, budgetLimit: 1200000, targetMargin: 0.65 },
                { id: 'Q2', category: '下装', targetSkuCount: 8, budgetLimit: 800000, targetMargin: 0.60 }
            ])
        ];
        const snapshot = new OtbSnapshot('SNAP-01', new Date(), 450000, 0, 4550000, 0);
        const extension = new PlanningExtension(id, [], 0.05, '市场调研显示运动休闲风持续走强', 'N/A');

        this.plans.set(id, new PlanningAggregate(master, waves, snapshot, extension));
    }

    async findActive(): Promise<PlanningAggregate | null> {
        return Array.from(this.plans.values())[0] || null;
    }

    async save(agg: PlanningAggregate): Promise<void> {
        this.plans.set(agg.id, agg);
    }
}

export const planningRepo = new PlanningRepository();
