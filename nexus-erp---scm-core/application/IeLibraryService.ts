
import { 
    IeAggregate, ProcessMaster, ProcessBusinessRule, 
    ProcessGlobalState, ProcessExtension 
} from '../domains/manufacturing/ie_domain';

export class IeLibraryService {
    private items: IeAggregate[] = [];

    constructor() {
        this.seed();
    }

    private seed() {
        const processes = [
            { id: 'SEW-001', name: '平缝开袋', cat: 'SEWING', smv: 1.2, diff: 4, machine: '平缝机', rate: 0.8 },
            { id: 'SEW-002', name: '上袖 (装袖)', cat: 'SEWING', smv: 2.8, diff: 8, machine: '平缝机', rate: 2.5 },
            { id: 'CUT-001', name: '激光裁片', cat: 'CUTTING', smv: 0.5, diff: 2, machine: '激光裁床', rate: 0.2 },
            { id: 'FIN-001', name: '大身整烫', cat: 'FINISHING', smv: 1.5, diff: 5, machine: '烫台', rate: 1.0 },
        ];

        processes.forEach(p => {
            this.items.push(new IeAggregate(
                new ProcessMaster(p.id, p.name, p.cat as any, 'ACTIVE'),
                new ProcessBusinessRule(p.id, p.smv, p.diff, p.machine, p.rate),
                new ProcessGlobalState(p.id, p.smv * (1 + (Math.random() * 0.2 - 0.1)), 0.02, 1200, new Date()),
                new ProcessExtension(p.id, [
                    { action: '取片', description: '从左侧工作台取裁片', tmueScore: 10 },
                    { action: '对位', description: '对齐标识线', tmueScore: 25 }
                ], "建议：优化物料摆放位置，可减少取片动作耗时 15%。")
            ));
        });
    }

    async getAllProcesses(): Promise<IeAggregate[]> {
        return this.items;
    }

    async getById(id: string): Promise<IeAggregate | null> {
        return this.items.find(i => i.id === id) || null;
    }

    async updateStandard(id: string, newSmv: number): Promise<void> {
        const item = this.items.find(i => i.id === id);
        if (item) {
            item.business.standardSmv = newSmv;
            console.log(`[IE] Process ${id} standard SMV updated to ${newSmv}`);
        }
    }
}

export const ieLibraryService = new IeLibraryService();
