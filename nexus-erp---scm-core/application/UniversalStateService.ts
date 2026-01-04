
import { causalEngine } from '../core/CausalEngine';
import { gateService } from './GateService';

export interface ChronicleNode {
    id: string;
    timestamp: Date;
    event: string;
    description: string;
    impact: string;
    sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
    likelihoodScore: number;
    vectorGap: number;
}

export interface EntityBio {
    id: string;
    type: 'PERSON' | 'ASSET' | 'LOGISTICS' | 'SCM' | 'FINANCE' | 'INVENTORY' | 'GOVERNANCE';
    name: string;
    masterStatus: string;
    reliabilityScore: number;
    structuralCoherence: number;
    chronicle: ChronicleNode[];
}

export interface ActiveProbeCard {
    id: string;
    type: string;
    name: string;
    metricLabel: string;
    metricValue: string;
    surpriseScore: number;
    likelihood: number;
}

export class UniversalStateService {
    
    async getGlobalStateStream(): Promise<any[]> {
        const logs = causalEngine.getFullHistory();
        return logs.map(l => ({
            id: l.id,
            type: l.eventType,
            subjectId: l.subjectId,
            payload: JSON.stringify(l.decisionOutput).slice(0, 50) + '...',
            confidence: l.confidence,
            time: l.occurredOn.toLocaleTimeString()
        })).reverse();
    }

    async getActiveProbes(): Promise<ActiveProbeCard[]> {
        // 从 GateService 抓取最新的拦截事件
        const traces = gateService.getAllTraces();
        const latestRejection = traces.filter(t => t.rejectedIds.length > 0).pop();

        const baseProbes: ActiveProbeCard[] = [
            { id: 'FIN-PROBE-01', type: 'FINANCE', name: '月度预算执行偏离', metricLabel: '偏差率', metricValue: '+12.5%', surpriseScore: 0.85, likelihood: 0.15 },
            { id: 'SF-SIM-SURPRISE', type: 'LOGISTICS', name: '苏伊士支线突发停摆', metricLabel: '延误预估', metricValue: '72h+', surpriseScore: 0.98, likelihood: 0.02 }
        ];

        if (latestRejection) {
            baseProbes.unshift({
                id: latestRejection.id,
                type: 'GOVERNANCE',
                name: `逻辑门控拦截: ${latestRejection.domainId}`,
                metricLabel: '拦截数',
                metricValue: `${latestRejection.rejectedIds.length} 动作`,
                surpriseScore: 0.75,
                likelihood: 0.25
            });
        }

        return baseProbes;
    }
    
    async getEntityBio(id: string): Promise<EntityBio | null> {
        // 尝试从门控轨迹中查找
        const traces = gateService.getAllTraces();
        const gateMatch = traces.find(t => t.id === id || t.decisionId === id);

        if (gateMatch) {
            return {
                id: gateMatch.id,
                type: 'GOVERNANCE',
                name: `门控审计报告: ${gateMatch.decisionId}`,
                masterStatus: 'AUDITED',
                reliabilityScore: 0.95,
                structuralCoherence: 1.0,
                chronicle: gateMatch.candidates.map(c => ({
                    id: c.id,
                    timestamp: gateMatch.occurredOn,
                    event: 'GATE_EVALUATION',
                    description: `Candidate [${c.type}] Score: ${gateMatch.gateScores[c.id]}`,
                    impact: gateMatch.selectedIds.includes(c.id) ? 'PASSED' : 'BLOCKED',
                    sentiment: gateMatch.selectedIds.includes(c.id) ? 'POSITIVE' : 'NEGATIVE',
                    likelihoodScore: gateMatch.gateScores[c.id],
                    vectorGap: 1 - gateMatch.gateScores[c.id]
                }))
            };
        }

        const logs = causalEngine.tracePath(id);
        if (logs.length === 0) return null;
        return {
            id, type: 'SCM', name: `归因对象: ${id}`, masterStatus: 'TRACKED', reliabilityScore: 0.9, structuralCoherence: 0.85,
            chronicle: logs.map(l => ({
                id: l.id, timestamp: l.occurredOn, event: l.eventType, description: JSON.stringify(l.decisionOutput),
                impact: 'VECTOR_SHIFT', sentiment: 'POSITIVE', likelihoodScore: l.confidence, vectorGap: 1 - l.confidence
            }))
        };
    }
}

export const universalStateService = new UniversalStateService();
