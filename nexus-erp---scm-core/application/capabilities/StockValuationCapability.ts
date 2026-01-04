
import { ICapability, StateLog } from '../../types';
import { causalEngine } from '../../core/CausalEngine';

/**
 * 🟨 StockValuationCapability
 * 职责: 将物理入库动作 (PhysicalStockAdjusted) 映射为财务资产重估意图。
 */
export class StockValuationCapability implements ICapability<StateLog, void> {
    public readonly id = 'CAP-STOCK-VALUATION';

    async execute(log: StateLog): Promise<void> {
        if (log.eventType !== 'PhysicalStockAdjusted@v1') return;

        const { skuId, qtyChange, reason, referenceId, currentValue } = log.decisionOutput;
        // Valuation suggestions are intended for inbound capitalization / WIP conversion.
        // Outbound shipments and consumption should not generate "inbound valuation" suggestions.
        if (Number(qtyChange) <= 0) return;
        if (typeof reason === 'string' && reason.startsWith('ManualAdjustment:')) return;
        console.log(`[Valuation] 检测到物理库存变动，启动因果价值追溯: ${skuId}`);

        // ⛓️ 因果穿透：寻找产生这笔入库的始发事实
        // With a "super trace", both PO approval and production completion can appear in the same trace.
        // We therefore infer context primarily from the inventory reason/referenceId, then locate the best origin event.
        const history = causalEngine.getFullHistory();
        const isPutawayFromMo = typeof reason === 'string' && reason.startsWith('Putaway from');
        const isInboundFromPo = typeof referenceId === 'string' && referenceId.startsWith('PRO-');

        const originLog = isPutawayFromMo
            ? history.find(h =>
                  h.eventType === 'ProcessCompleted@v1' &&
                  h.traceToken === log.traceToken &&
                  (h.subjectId === referenceId || h.decisionOutput?.moId === referenceId),
              )
            : isInboundFromPo
              ? history.find(h =>
                    h.eventType === 'OrderApproved@v1' &&
                    h.traceToken === log.traceToken &&
                    (h.subjectId === referenceId || h.decisionOutput?.orderId === referenceId),
                )
              : history.find(h =>
                    (h.eventType === 'OrderApproved@v1' || h.eventType === 'ProcessCompleted@v1') &&
                    h.traceToken === log.traceToken,
                );

        // Prefer real currentValue from the inventory pulse when present (trainable + auditable).
        const amountFromPulse = Number(currentValue);
        let amount = Number.isFinite(amountFromPulse) ? amountFromPulse : 0;
        let context = 'INBOUND_VALUATION';

        if (originLog) {
            if (originLog.eventType === 'OrderApproved@v1') {
                context = 'PROCUREMENT_COST_ALIGN';
                if (!amount) {
                    const unitPrice = originLog.decisionOutput.amount / (originLog.decisionOutput.items?.[0]?.qty || 1);
                    amount = unitPrice * qtyChange;
                }
            } else {
                context = 'PRODUCTION_WIP_CONVERSION';
                if (!amount) {
                    // Fallback only: prefer pulse value; otherwise infer a conservative estimate.
                    amount = 45.0 * qtyChange;
                }
            }
        } else if (isPutawayFromMo) {
            context = 'PRODUCTION_WIP_CONVERSION';
        } else if (isInboundFromPo) {
            context = 'PROCUREMENT_COST_ALIGN';
        }

        // 📢 发布财务预提建议 (由财务中心仲裁入库资产价值)
        await causalEngine.publishState({
            id: `INT-VAL-${Date.now()}`,
            eventType: 'InventoryValuationSuggested@v1',
            domainId: 'FINANCE',
            traceToken: log.traceToken,
            subjectId: skuId,
            causalParent: log.id,
            decisionOutput: { 
                amount, 
                skuId, 
                qty: qtyChange,
                uom: (log.decisionOutput as any)?.uom || 'Pcs',
                currency: 'CNY',
                context
            },
            confidence: originLog ? 0.99 : 0.4,
            occurredOn: new Date(),
            status: 'SUGGESTED'
        });
    }
}

export const stockValuationCap = new StockValuationCapability();
