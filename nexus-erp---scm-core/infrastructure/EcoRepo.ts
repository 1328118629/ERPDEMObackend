
import { EcoAggregate } from '../domains/governance/eco_domain';

class EcoRepository {
    private items = new Map<string, EcoAggregate>();

    async findAll(): Promise<EcoAggregate[]> {
        return Array.from(this.items.values());
    }

    async findById(id: string): Promise<EcoAggregate | null> {
        return this.items.get(id) || null;
    }

    async save(agg: EcoAggregate): Promise<void> {
        this.items.set(agg.id, agg);
    }
}

export const ecoRepo = new EcoRepository();
