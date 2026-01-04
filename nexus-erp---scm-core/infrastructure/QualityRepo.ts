
import { IQualityRepository, QualityAggregate, InspectionMaster, QualityBusinessRule, DefectOccurrence, DispositionExtension } from '../domains/quality/domain';

class QualityRepository implements IQualityRepository {
    private items = new Map<string, QualityAggregate>();

    constructor() {
        // Start empty; inspections are created by real business events (GR/Putaway/Shipment) or explicit QA actions.
    }

    /**
     * 🚀 动态添加稽核记录
     */
    public addInspection(agg: QualityAggregate) {
        this.items.set(agg.id, agg);
    }

    async findAll(): Promise<QualityAggregate[]> {
        return Array.from(this.items.values()).sort((a,b) => b.master.timestamp.getTime() - a.master.timestamp.getTime());
    }

    async save(agg: QualityAggregate): Promise<void> {
        this.items.set(agg.id, agg);
    }
}

export const qualityRepo = new QualityRepository();
