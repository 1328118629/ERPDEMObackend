
import { StateLog, PublishResult, TraceToken } from '../types';
import { listStateLogs, postStateLog } from '../application/services/StateLogApi';

export class CausalEngine {
    private static instance: CausalEngine;
    private globalHistory: StateLog[] = [];
    private subscribers: Map<string, ((log: StateLog) => Promise<void>)[]> = new Map();
    private capabilities: Map<string, any[]> = new Map();

    private _activeVersion: string = 'v1';
    public pulseCounter: number = 0; 
    private configListeners: (() => void)[] = [];
    private links: { masterId: string, relatedId: string }[] = [];

    // --- Fix: Added for InventoryPlugin to monitor bus state ---
    public isBusAlive: boolean = true; 
    private remoteEnabled: boolean = true;

    public static getInstance() {
        if (!this.instance) this.instance = new CausalEngine();
        return this.instance;
    }

    public onConfigChange(listener: () => void) { this.configListeners.push(listener); }
    private notify() { 
        this.pulseCounter++; 
        this.configListeners.forEach(l => l()); 
    }

    get activeVersion() { return this._activeVersion; }

    public getCoordinationStatus(logId: string): Map<string, 'SUCCESS' | 'PENDING'> {
        const statusMap = new Map<string, 'SUCCESS' | 'PENDING'>();
        const log = this.globalHistory.find(l => l.id === logId);
        if (log) {
            const caps = this.capabilities.get(log.eventType) || [];
            caps.forEach(c => statusMap.set(c.id || 'CAP-UNSPECIFIED', 'SUCCESS'));
        }
        return statusMap;
    }

    public replay(traceToken: string) {
        this.notify();
    }

    /** 🚀 核心：撤销已确认的事实 (财务冲销专用) */
    public async reverseFact(logId: string, userId: string, reason: string): Promise<void> {
        const original = this.globalHistory.find(l => l.id === logId);
        if (!original || original.status !== 'COMMITTED') return;

        const reversalLog: StateLog = {
            ...original,
            id: `REVERSE-${Date.now()}`,
            eventType: original.eventType.replace('Accrued', 'Reversed'),
            causalParent: original.id,
            status: 'EXCEPTION',
            confidence: 1.0,
            occurredOn: new Date(),
            decisionOutput: { ...original.decisionOutput, reversalReason: reason, operator: userId }
        };

        original.status = 'PENDING'; // 标记原纪录为“已冲销过时”
        await this.publishState(reversalLog);
    }

    public async resolveIntent(logId: string, action: 'COMMIT' | 'REJECT', userId: string): Promise<void> {
        const original = this.globalHistory.find(l => l.id === logId);
        if (!original) return;

        const finalStatus = action === 'COMMIT' ? 'COMMITTED' : 'REJECTED';
        const finalEventType = action === 'COMMIT' 
            ? original.eventType.replace('Suggested', 'Accrued') 
            : original.eventType.replace('Suggested', 'Rejected');

        const resolutionLog: StateLog = {
            ...original,
            id: `FACT-${Date.now()}`,
            causalParent: original.id,
            status: finalStatus,
            eventType: finalEventType,
            occurredOn: new Date(),
            decisionOutput: { 
                ...original.decisionOutput, 
                arbitrator: userId, 
                arbitratedAt: new Date(),
                actionNotes: action === 'COMMIT' ? "仲裁通过：事实已固化" : `仲裁驳回：${original.decisionOutput.rejectReason || '不符合合规要求'}`
            }
        };

        // 修改原始意图状态，使其从待办中消失
        original.status = finalStatus === 'REJECTED' ? 'REJECTED' : 'PENDING';
        await this.publishState(resolutionLog);
    }

    // --- Fix: Added for SignalProbeService to detect rejection reasons ---
    public getRejection(eventType: string): { reason: string } | undefined {
        const log = this.globalHistory.find(l => l.eventType === eventType && l.status === 'REJECTED');
        if (log && log.decisionOutput) {
            return { reason: log.decisionOutput.rejectReason || log.decisionOutput.reason || 'Logic rejected' };
        }
        return undefined;
    }

    public async traceCausalPath(id: string): Promise<StateLog[]> {
        const linkedIds = this.links
            .filter(link => link.masterId === id || link.relatedId === id)
            .map(link => link.masterId === id ? link.relatedId : link.masterId);
        
        return this.globalHistory.filter(l => 
            l.subjectId === id || linkedIds.includes(l.subjectId) || l.traceToken.includes(id)
        );
    }

    public registerLink(masterId: string, relatedId: string) {
        if (!this.links.some(l => l.masterId === masterId && l.relatedId === relatedId)) {
            this.links.push({ masterId, relatedId });
        }
    }

    // --- Fix: Added for VoyageCoordinator to handle inter-domain handoffs ---
    public registerHandoff(token: TraceToken, protocol: string, fromId: string, toId: string, payload: any) {
        console.log(`[CausalEngine] Registering handoff: ${fromId} -> ${toId} via ${protocol}`, payload);
        this.publishState({
            id: `HANDOFF-${Date.now()}`,
            eventType: protocol,
            domainId: 'COORDINATION',
            traceToken: token.globalId,
            subjectId: toId,
            causalParent: fromId,
            decisionOutput: payload,
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED'
        });
    }

    public registerCapability(capability: any, eventTypes: string[]) {
        eventTypes.forEach(et => {
            const list = this.capabilities.get(et) || [];
            list.push(capability);
            this.capabilities.set(et, list);
        });
    }

    public async publishState(log: StateLog): Promise<PublishResult> {
        this.globalHistory.push(log);
        this.notify();
        if (this.remoteEnabled) {
            try {
                await postStateLog(log);
            } catch (e) {
                // Best-effort persistence: keep UI working even if backend is offline.
                // eslint-disable-next-line no-console
                console.warn('[CausalEngine] Remote StateLog write failed:', e);
            }
        }
        const caps = this.capabilities.get(log.eventType) || [];
        // Execute capabilities with error isolation, but await completion to make flows deterministic
        // (especially important for smoke tests and cross-domain invariants like WMS cost == GL COGS).
        const results = await Promise.allSettled(caps.map(c => c.execute(log)));
        results.forEach(r => {
            if (r.status === 'rejected') console.error(r.reason);
        });
        return { status: 'ACCEPTED' };
    }

    public setRemoteEnabled(enabled: boolean) {
        this.remoteEnabled = enabled;
    }

    public mergeHistory(logs: StateLog[]) {
        const byId = new Map<string, StateLog>();
        for (const h of this.globalHistory) byId.set(String(h.id), h);
        for (const h of logs || []) {
            const id = String((h as any)?.id || '').trim();
            if (!id) continue;
            if (!byId.has(id)) {
                byId.set(id, h);
                this.globalHistory.push(h);
            }
        }
        this.globalHistory.sort((a, b) => new Date(a.occurredOn).getTime() - new Date(b.occurredOn).getTime());
        this.notify();
    }

    public async hydrateFromBackend(params: { traceToken?: string; subjectId?: string; limit?: number }): Promise<void> {
        try {
            const logs = await listStateLogs(params);
            this.mergeHistory(logs);
        } catch (e) {
            // eslint-disable-next-line no-console
            console.warn('[CausalEngine] Remote hydrate failed:', e);
        }
    }

    public getTraceChain(token: string): StateLog[] {
        return this.globalHistory.filter(l => l.traceToken === token).sort((a, b) => a.occurredOn.getTime() - b.occurredOn.getTime());
    }

    public getRecentTraces(limit: number = 10): string[] {
        return Array.from(new Set(this.globalHistory.map(l => l.traceToken))).reverse().slice(0, limit);
    }

    public getFullHistory() { return [...this.globalHistory]; }
    public getPulseHistory() { return this.globalHistory.filter(h => h.eventType.includes('@')); }
    public tracePath(id: string): StateLog[] { return this.globalHistory.filter(l => l.subjectId === id || l.traceToken === id); }
}

export const causalEngine = CausalEngine.getInstance();
