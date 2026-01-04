
import { ICapability, StateLog } from '../../types';
import { causalEngine } from '../../core/CausalEngine';

/**
 * 🟨 FinancialAccrualCapability
 * 职责：监听到任何“契约生效”或“完工”信号，自动产生财务预提状态。
 * 实现：行业中立，只关心金额和科目。
 */
export class FinancialAccrualCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-FIN-ACCRUAL';

    async execute(log: StateLog): Promise<void> {
        // 1. 识别具有财务意义的状态
        const triggerEvents = ['OrderApproved', 'QualityDefectConfirmed', 'RndSlotCreated'];
        if (!triggerEvents.includes(log.eventType)) return;

        console.log(`[Capability] FICO 自动过账引擎捕获: ${log.eventType}`);

        // 2. 根据输入状态，产生对应的财务状态 Log
        // 注意：这里不写入任何 B 表，只产出 S 表
        // Fix: Added missing domainId and traceToken to StateLog parameter
        causalEngine.publishState({
            id: `ACC-LOG-${Date.now()}`,
            eventType: 'FinancialVoucherAccrued',
            domainId: 'FINANCE',
            traceToken: log.traceToken,
            subjectId: log.subjectId,
            causalParent: log.id,
            decisionOutput: {
                accrualAmount: log.decisionOutput.amount || log.decisionOutput.totalBudget * 0.05 || 0,
                ledgerAccount: this.mapEventToAccount(log.eventType),
                action: 'DEBIT'
            },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED'
        });
    }

    private mapEventToAccount(evt: string): string {
        if (evt === 'OrderApproved') return 'ACCOUNTS_PAYABLE';
        if (evt === 'QualityDefectConfirmed') return 'QUALITY_LOSS_EXPENSE';
        return 'WIP_RESERVE';
    }
}

/**
 * 🟨 LogisticsBookingCapability
 * 职责：监听采购或销售状态，自动触发物流策略计算并产出订舱建议状态。
 */
export class LogisticsBookingCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-LOG-BOOKING';

    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'OrderApproved') return;

        console.log(`[Capability] TMS 物流策略引擎响应订单: ${log.subjectId}`);

        // 模拟物流计费算法
        const estimatedFee = (log.decisionOutput.weight || 10) * 2.5 + 12;

        // Fix: Added missing domainId and traceToken to StateLog parameter
        causalEngine.publishState({
            id: `LOG-BOOK-${Date.now()}`,
            eventType: 'LogisticsBookingSuggested',
            domainId: 'LOGISTICS',
            traceToken: log.traceToken,
            subjectId: log.subjectId,
            causalParent: log.id,
            decisionOutput: {
                carrier: 'SF_EXPRESS',
                estimatedFee,
                serviceLevel: 'STANDARD'
            },
            confidence: 0.92,
            occurredOn: new Date(),
            status: 'COMMITTED'
        });
    }
}

export const finAccrualCap = new FinancialAccrualCapability();
export const logBookingCap = new LogisticsBookingCapability();
