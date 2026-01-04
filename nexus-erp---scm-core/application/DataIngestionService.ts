
import { designRepo } from '../infrastructure/DesignRepo';
import { 
    DesignAggregate, StyleMaster, TechPack, SampleIteration, 
    StyleModule, LinkedOperation 
} from '../domains/design/domain';

export class DataIngestionService {
    
    /**
     * 🧵 智能跟单表同步 (不覆盖原有工序库)
     */
    async ingestLegacyGarmentExcel(rows: any[]): Promise<{ updated: number; created: number }> {
        let updated = 0;
        let created = 0;
        
        // 获取现有的模块库（工序库）
        // Fix: Method getModules now exists on DesignRepository via interface update
        const legoLibrary = await designRepo.getModules();

        for (const row of rows) {
            const styleId = row['款号（跟）'];
            if (!styleId) continue;

            const existingAgg = await designRepo.findById(styleId);
            
            // 1. 映射或保留 Master
            const master = existingAgg?.master || new StyleMaster(
                styleId, 
                `${row['品牌（跟）'] || ''} ${styleId}`, 
                row['季度（不再更新）'] || 'SS24',
                row['负责人（AUTO）'] || 'SYSTEM',
                'SAMPLING',
                0,
                new Date()
            );

            // 2. 映射 Business (如果已有 TechPack，则仅更新物料用量，保留工序流)
            let techPack: TechPack;
            if (existingAgg) {
                techPack = existingAgg.techPack;
                // 仅同步 Excel 里的关键物性参数到 Meta
                // Fix: Corrected property from cadMetadata to metadata to match TechPack domain model
                techPack.metadata = {
                    ...techPack.metadata,
                    fabricUsage: parseFloat(row['面料用量(m)(版)']) || 0,
                    fabricWidth: parseFloat(row['面料幅宽(m)(版)']) || 0,
                };
            } else {
                // 如果是全新款式，尝试根据“特殊工艺”语义关联现有工序模块
                const matchedOps: LinkedOperation[] = [];
                const specialText = row['特殊工艺（跟）'] || '';
                
                legoLibrary.forEach(mod => {
                    if (specialText.includes(mod.name.substring(0,2))) {
                        matchedOps.push(...mod.ops);
                    }
                });

                techPack = new TechPack(
                    styleId, [], 
                    [row['面辅料（跟）'] || 'TBD'], 
                    matchedOps, 
                    // Fix: Supported by expansion of TechPack metadata to any
                    { totalModules: matchedOps.length, aiConfidence: 0.8, parsedDate: new Date() }
                );
            }

            // 3. 映射 State (这是 Excel 的核心：日期与状态进度)
            const iterations = existingAgg?.iterations || [];
            const currentVersion = row['版号（不再更新）'] || '1';
            
            const newIteration = new SampleIteration(
                `${styleId}-${currentVersion}-${Date.now().toString().slice(-4)}`,
                currentVersion,
                row['样衣状态（助→跟）'] === '完成' ? 'APPROVED' : 'MAKING',
                new Date(row['打版开始日期（AUTO）'] || Date.now()),
                row['实际寄出日期（AUTO）'] ? new Date(row['实际寄出日期（AUTO）']) : null,
                (parseFloat(row['面料用量(m)(版)']) || 1.5) * 25
            );
            
            // 仅保留最新的 5 次打版迭代
            const updatedIterations = [newIteration, ...iterations].slice(0, 5);

            const agg = new DesignAggregate(master, techPack, updatedIterations, existingAgg?.insights || []);
            
            // 4. 存储扩展上下文
            (agg as any).legacyContext = {
                color: row['颜色（跟）'],
                patternMaker: row['版师（AUTO）'],
                sampleWorker: row['样衣工（孟）'],
                lastExcelSync: new Date()
            };

            await designRepo.save(agg);
            existingAgg ? updated++ : created++;
        }
        return { updated, created };
    }
}

export const dataIngestionService = new DataIngestionService();
