
import { causalEngine } from '../core/CausalEngine';
import { GLOBAL_PROTOCOLS } from './ProtocolRegistry';
import { ProbeResult, GapCategory } from '../types';
import { planningRepo } from '../infrastructure/PlanningRepo';
import { procurementRepo } from '../infrastructure/ProcurementRepo';
import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { ecoRepo } from '../infrastructure/EcoRepo';

export class SignalProbeService {
    
    async auditDomainSignals(domainId: string): Promise<ProbeResult[]> {
        const activePulses = causalEngine.getPulseHistory();
        const contracts = GLOBAL_PROTOCOLS.filter(p => p.producer === domainId);
        
        const results: ProbeResult[] = [];

        for (const contract of contracts) {
            const myPulse = activePulses.filter(h => h.eventType === contract.eventType);
            const isMissing = myPulse.length === 0;
            
            let gapCategory: GapCategory = 'NONE';
            let rejectionReason: string | undefined;

            if (isMissing) {
                const rejection = causalEngine.getRejection(contract.eventType);
                if (rejection) {
                    gapCategory = 'REJECTED_GAP';
                    rejectionReason = rejection.reason;
                } else {
                    const actionOccurred = await this.detectBusinessAction(contract.producer, contract.eventType);
                    gapCategory = actionOccurred ? 'PUBLISH_GAP' : 'TRIGGER_GAP';
                }
            }

            results.push({
                eventType: contract.eventType,
                isMissing,
                gapCategory,
                rejectionReason,
                lastPulse: myPulse.length > 0 ? myPulse[myPulse.length - 1].occurredOn : undefined,
                livenessScore: isMissing ? 0 : 100,
                publishAnchor: this.getSuggestedAnchor(contract.eventType)
            });
        }

        return results;
    }

    private async detectBusinessAction(domainId: string, eventType: string): Promise<boolean> {
        switch (domainId) {
            case 'PLANNING': return (await planningRepo.findActive())?.master.status !== 'DRAFT';
            case 'PROCUREMENT': return (await procurementRepo.findAll()).some(o => o.master.status !== 'DRAFT');
            case 'ECO': return (await ecoRepo.findAll()).length > 0;
            case 'TRACEABILITY': return false; // 待实现
            case 'ESG': return false; // 待实现
            default: return false;
        }
    }

    private getSuggestedAnchor(eventType: string): string {
        const anchors: Record<string, string> = {
            'PlanningIntentDeclared@v1': 'PlanningService.publish()',
            'OrderApproved@v1': 'ProcurementService.approveOrder()',
            'EngineeringChangeReleased@v1': 'EcoService.releaseECO()',
            'EnergyConsumed@v1': 'EsgService.reportConsumption()',
            'ChainBreakDetected@v1': 'TraceService.monitorNodes()'
        };
        return anchors[eventType] || 'DomainService.execute()';
    }
}

export const signalProbeService = new SignalProbeService();
