
import { designRepo } from '../infrastructure/DesignRepo';
import { DesignAggregate, StyleMaster, TechPack } from '../domains/design/domain';

export class DesignService {
    private repo = designRepo;

    private jsonSafeCopy<T>(input: T): T {
        try {
            return JSON.parse(JSON.stringify(input)) as T;
        } catch {
            return input;
        }
    }

    /**
     * The UI currently edits extra fields on `master` (e.g. matrix, dueDate, customerName).
     * StyleMaster doesn't model them yet, so we persist them in TechPack.metadata and re-hydrate
     * them when reading back for UI.
     */
    private applyUiMasterExtras(agg: DesignAggregate): DesignAggregate {
        const extras = (agg.techPack?.metadata as any)?.masterExtras;
        if (extras && typeof extras === 'object') {
            Object.assign(agg.master as any, extras);
        }
        return agg;
    }

    /**
     * 🧠 研发矩阵核心：相似性检索
     */
    async findSimilarDesigns(draftId: string): Promise<any[]> {
        const all = await this.repo.findAll();
        const current = await this.repo.findById(draftId);
        if (!current) return [];

        return all
            .filter(d => d.id !== draftId)
            .map(other => {
                let score = 0;
                let reasons = [];
                
                // 1. 轮廓匹配 (权重 40%)
                // Fix: Access silhouette from master (StyleMaster)
                if (other.master.silhouette === current.master.silhouette) {
                    score += 40; reasons.push('廓形完全一致');
                }
                // 2. 复杂度匹配 (权重 30%)
                const compDelta = Math.abs(other.master.complexityScore - current.master.complexityScore);
                if (compDelta <= 1) { score += 30; reasons.push('工艺复杂度相近'); }
                // 3. 面料大类匹配 (权重 30%)
                if (other.master.fabricCategory === current.master.fabricCategory) {
                    score += 30; reasons.push('面料属性契合');
                }

                return {
                    id: other.id,
                    name: other.master.name,
                    score,
                    reason: reasons.join(' + '),
                    smv: other.techPack.totalSmv
                };
            })
            .filter(res => res.score > 50)
            .sort((a, b) => b.score - a.score);
    }

    async getMatrix(): Promise<DesignAggregate[]> {
        const all = await this.repo.findAll();
        return all.map(a => this.applyUiMasterExtras(a));
    }

    async getByIdForUi(id: string): Promise<DesignAggregate | null> {
        const key = String(id || '').trim();
        if (!key) return null;
        const agg = await this.repo.findById(key);
        if (!agg) return null;
        return this.applyUiMasterExtras(agg);
    }

    async getIEAtoms() { return await this.repo.getIEAssets('ATOM'); }
    async getIEProcedures() { return await this.repo.getIEAssets('PROCEDURE'); }

    /**
     * Persist edits coming from the R&D detail view.
     * Why: the UI previously "saved" via console.log only, so review changes were lost.
     */
    async saveFromUi(input: {
        id: string;
        master: any;
        techPack: any;
        iterations?: any[];
        insights?: any[];
    }): Promise<void> {
        const id = String(input?.id || input?.master?.id || '').trim();
        if (!id) throw new Error('Style id is required.');

        const masterIn = input.master || {};
        const techIn = input.techPack || {};

        // Persist any extra UI-only master fields into metadata for later re-hydration.
        const knownMasterKeys = new Set([
            'id',
            'name',
            'season',
            'leadDesigner',
            'status',
            'complexityScore',
            'createdAt',
            'silhouette',
            'fabricCategory',
        ]);
        const masterExtras: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(masterIn)) {
            if (knownMasterKeys.has(k)) continue;
            // Normalize Dates into ISO strings so they are stable.
            if (v instanceof Date) {
                masterExtras[k] = v.toISOString();
            } else {
                masterExtras[k] = v as unknown;
            }
        }

        const statusRaw = String(masterIn.status || 'IDEATION').toUpperCase();
        const status: 'IDEATION' | 'SAMPLING' | 'DONE' =
            statusRaw === 'SAMPLING' ? 'SAMPLING' : statusRaw === 'DONE' ? 'DONE' : 'IDEATION';

        const createdAt = new Date(masterIn.createdAt || new Date());
        const createdAtSafe = Number.isFinite(createdAt.getTime()) ? createdAt : new Date();

        const master = new StyleMaster(
            id,
            String(masterIn.name || id),
            String(masterIn.season || ''),
            String(masterIn.leadDesigner || ''),
            status,
            Number(masterIn.complexityScore || 0),
            createdAtSafe,
            String(masterIn.silhouette || 'H-LINE'),
            String(masterIn.fabricCategory || 'COTTON')
        );

        const ops = Array.isArray(techIn.operations) ? techIn.operations : [];
        const materials = Array.isArray(techIn.materials) ? techIn.materials : [];
        const linkedOps = Array.isArray(techIn.linkedOps) ? techIn.linkedOps : [];

        const nextMetadata = {
            ...(techIn.metadata || {}),
            masterExtras: this.jsonSafeCopy(masterExtras),
        };

        const techPack = new TechPack(
            id,
            ops.map((o: any) => ({
                opId: String(o.opId || ''),
                opName: String(o.opName || ''),
                targetSmv: Number(o.targetSmv || 0),
                order: Number(o.order || 0),
            })),
            materials.map((m: any) => String(m)),
            linkedOps.map((o: any) => ({
                opId: String(o.opId || ''),
                opName: String(o.opName || ''),
                targetSmv: Number(o.targetSmv || 0),
            })),
            nextMetadata
        );

        const agg = new DesignAggregate(master, techPack, Array.isArray(input.iterations) ? input.iterations : [], Array.isArray(input.insights) ? input.insights : []);
        await this.repo.save(agg);
    }
}

export const designService = new DesignService();
