
import { DomainAlignment, DomainCharterSchema } from '../types';
import { governanceRegistry } from './GovernanceRegistryService';
import { causalEngine } from '../core/CausalEngine';
import { planningRepo } from '../infrastructure/PlanningRepo';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { productionRepo } from '../infrastructure/ProductionRepo';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { financeRepo } from '../infrastructure/FinanceRepo';
import { iamRepo } from '../infrastructure/IamRepo';
import { logisticsRepo } from '../infrastructure/LogisticsRepo';
import { qualityRepo } from '../infrastructure/QualityRepo';
import { assetService } from './AssetService';

export class AlignmentProjectionService {
    
    async getGlobalAlignment(): Promise<DomainAlignment[]> {
        const domainIds = governanceRegistry.getAllDomainIds();
        const results: DomainAlignment[] = [];
        
        for (const id of domainIds) {
            const charter = governanceRegistry.getCharter(id);
            if (charter) {
                results.push(await this.projectDomain(charter));
            }
        }
        return results;
    }

    private async projectDomain(charter: DomainCharterSchema): Promise<DomainAlignment> {
        // 1. 物理层实绩扫描
        const masterReality = await this.checkMasterReality(charter.domainId);
        const pulses = causalEngine.getFullHistory();
        
        const signalMap: Record<string, string> = {
            'PLANNING': 'PlanningIntentDeclared',
            'FINANCE': 'FinancialVoucherAccrued',
            'PROCUREMENT': 'OrderApproved',
            'INVENTORY': 'PhysicalStockAdjusted',
            'PRODUCTION': 'ProcessCompleted',
            'IAM': 'USER_SKILL_UPGRADED',
            'LOGISTICS': 'LogisticsBookingSuggested',
            'QUALITY': 'QualityDefectConfirmed',
            'ASSETS': 'HEARTBEAT'
        };

        const expectedPulsePrefix = signalMap[charter.domainId] || 'Unknown';
        const hit = pulses.some(p => p.eventType.startsWith(expectedPulsePrefix));

        let healthScore = (masterReality.exists ? 50 : 0) + (hit ? 50 : 0);
        
        return {
            domainId: charter.domainId,
            label: `${charter.domainId} 领域`,
            section: 'CORE',
            status: healthScore === 100 ? 'SYNC' : healthScore > 0 ? 'WIP' : 'GAP',
            healthScore,
            charterVersion: charter.version,
            registryVersion: governanceRegistry.getLatestVersion(),
            mapping: { 
                M: masterReality.exists ? [masterReality.tableName] : [], 
                B: [], 
                S: hit ? ['EventStream'] : [], 
                E: [] 
            },
            missing: { 
                masters: masterReality.exists ? [] : ['MasterTable'], 
                signals: hit ? [] : ['TriggerPulse'] 
            }
        };
    }

    private async checkMasterReality(domainId: string): Promise<{ exists: boolean, tableName: string }> {
        try {
            switch (domainId) {
                case 'PLANNING': 
                    return { exists: !!(await planningRepo.findActive()), tableName: 'PlanningMaster' };
                case 'FINANCE':
                    const period = await financeRepo.getFiscalPeriod('FY2024-LIVE');
                    return { exists: period.ledger.length > 0, tableName: 'FinanceLedger' };
                case 'PROCUREMENT':
                    return { exists: (await procurementRepo.findAll()).length > 0, tableName: 'ProcurementMaster' };
                case 'INVENTORY':
                    return { exists: (await inventoryRepo.findAll()).length > 0, tableName: 'InventoryMaster' };
                case 'PRODUCTION':
                    return { exists: (await productionRepo.findAll()).length > 0, tableName: 'ProductionMaster' };
                case 'IAM':
                    return { exists: (await iamRepo.findAll()).length > 0, tableName: 'UserMaster' };
                case 'LOGISTICS':
                    return { exists: (await logisticsRepo.findAll()).length > 0, tableName: 'ShipmentMaster' };
                case 'QUALITY':
                    return { exists: (await qualityRepo.findAll()).length > 0, tableName: 'InspectionMaster' };
                case 'ASSETS':
                    return { exists: (await assetService.getAssets()).length > 0, tableName: 'AssetMaster' };
                default:
                    return { exists: false, tableName: 'N/A' };
            }
        } catch (e) {
            return { exists: false, tableName: 'ERR_REPO' };
        }
    }
}

export const alignmentProjectionService = new AlignmentProjectionService();
