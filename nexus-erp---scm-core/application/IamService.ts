
import { iamRepo } from '../infrastructure/IamRepo';
import { UserAggregate, PerformanceMetric } from '../domains/iam/domain';
import { qualityService } from './QualityService';
import { productionService } from './ProductionService';
import { causalEngine } from '../core/CausalEngine';
import { StateLog } from '../types';

export interface PendingIncentive {
    id: string;
    workerId: string;
    amount: number;
    reason: string;
    confidence: number;
    timestamp: Date;
    traceToken: string;
}

export class IamService {
    private repo = iamRepo;
    private currentUserId: string | null = null;

    /** 抓取处于因果引擎中的待核准激励 (IP-IAM-02) */
    async getPendingIncentives(): Promise<PendingIncentive[]> {
        const history = causalEngine.getFullHistory();
        return history.filter(l => 
            l.eventType === 'WageAccrualSuggested@v1' && l.status === 'SUGGESTED'
        ).map(l => ({
            id: l.id,
            workerId: l.decisionOutput.workerId,
            amount: l.decisionOutput.amount,
            reason: '物理工序完工联动预提',
            confidence: l.confidence,
            timestamp: l.occurredOn,
            traceToken: l.traceToken
        }));
    }

    /** ⚖️ 财务/管理人员核准工资入账 */
    async approveIncentive(logId: string): Promise<void> {
        await causalEngine.resolveIntent(logId, 'COMMIT', 'PERFORMANCE_ARBITRATOR');
    }

    async login(userId: string): Promise<UserAggregate> {
        const user = await this.repo.findById(userId);
        if (!user) throw new Error("User not found");
        this.currentUserId = userId;
        return user;
    }

    async setCurrentUser(userId: string): Promise<UserAggregate> {
        return await this.login(userId);
    }

    async getCurrentUser(): Promise<UserAggregate | null> {
        if (!this.currentUserId) return null;
        return await this.repo.findById(this.currentUserId);
    }

    /**
     * Permissions are intentionally small and action-oriented.
     * This is the control plane for "AI-kernel ERP": actions must be auditable.
     */
    async assertPermission(params: { permission: string; traceToken?: string; subjectId?: string; decisionOutput?: any }): Promise<void> {
        const user = await this.getCurrentUser();
        if (!user) throw new Error('Not authenticated.');

        const role = String(user.master.role || '');
        const permission = String(params.permission || '').trim();
        if (!permission) throw new Error('permission is required.');

        const isAllowed =
            role === 'ADMIN' ||
            (role === 'MANAGER_PLANT' && ['PRODUCTION_SCHEDULE', 'PLANNING_EXECUTE', 'MDM_EDIT', 'PROCUREMENT_APPROVE', 'SUPPLIER_QUALIFY'].includes(permission)) ||
            (role === 'OPERATOR' && ['PRODUCTION_REPORT'].includes(permission));

        if (isAllowed) return;

        const traceToken = String(params.traceToken || `TRC-IAM-${Date.now()}`);
        const subjectId = String(params.subjectId || user.id);
        const payload = {
            permission,
            actorId: user.id,
            actorRole: role,
            subjectId,
            ...(params.decisionOutput ? { context: params.decisionOutput } : {}),
        };

        const log: StateLog = {
            id: `IAM-DENY-${Date.now()}`,
            eventType: 'AccessDenied@v1',
            domainId: 'IAM',
            traceToken,
            subjectId,
            decisionOutput: payload,
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        };
        await causalEngine.publishState(log);

        throw new Error(`Access denied: ${permission}`);
    }

    async getAllEmployees(): Promise<UserAggregate[]> { return await this.repo.findAll(); }
    async getEmployeeWorkload(userId: string) { return []; }
    async recalculatePerformance(userId: string) {}
}

export const iamService = new IamService();
