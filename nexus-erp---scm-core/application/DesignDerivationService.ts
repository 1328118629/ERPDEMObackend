
import { PlanningAggregate } from '../domains/planning/domain';
import { RndRequestSlot } from '../domains/design/rnd_slot';

export class DesignDerivationService {
    private slots: RndRequestSlot[] = [];

    /**
     * 🧬 核心：根据企划配额派生 R&D 坑位 (Idempotent)
     */
    async deriveSlotsFromPlan(plan: PlanningAggregate): Promise<number> {
        console.group(`[Derivation] 正在执行战略下发: ${plan.id}`);
        
        let newCount = 0;
        plan.waves.forEach(wave => {
            wave.quotas.forEach(quota => {
                for (let i = 1; i <= quota.targetSkuCount; i++) {
                    const slotId = `SLOT-${plan.id}-${wave.waveCode}-${quota.category}-${i}`;
                    // 幂等性检查
                    if (!this.slots.some(s => s.id === slotId)) {
                        this.slots.push(new RndRequestSlot(
                            slotId, plan.id, wave.id, quota.category, 'VACANT'
                        ));
                        newCount++;
                    }
                }
            });
        });
        
        console.log(`✅ 战略派生完成，新增 ${newCount} 个研发坑位。`);
        console.groupEnd();
        return newCount;
    }

    async getPendingSlots(): Promise<RndRequestSlot[]> {
        return this.slots;
    }
}

export const designDerivationService = new DesignDerivationService();
