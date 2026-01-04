import { causalEngine } from '../../core/CausalEngine';
import { StateLog, ICapability } from '../../types';
import { procurementService } from '../ProcurementService';

/**
 * Emit an order-level procurement status pulse whenever procurement request state changes.
 * Why: other modules (Planning/Production/Finance/Sales) can read a single event on the order trace
 * instead of each doing its own inference logic.
 */
export class OrderProcurementStatusCapability implements ICapability<StateLog, void> {
  public readonly id = 'CAP-ORDER-PROCUREMENT-STATUS';

  async execute(log: StateLog): Promise<void> {
    const et = String(log.eventType || '');
    if (!['PurchaseRequestSubmitted@v1', 'PurchaseRequestUpdated@v1', 'PurchaseRequestLinkedToPo@v1'].includes(et)) return;

    const sourceOrderId = String((log as any)?.decisionOutput?.sourceOrderId || '').trim();
    const traceToken = String(log.traceToken || '').trim();
    if (!sourceOrderId || !traceToken) return;

    const reqs = await procurementService.listPendingRequirements();
    const relevant = reqs.filter((r: any) =>
      String(r.sourceOrderId || '').trim() === sourceOrderId &&
      String(r.traceToken || '').trim() === traceToken,
    );

    const pending = relevant.filter((r: any) => !r.linkedPoId).length;
    const linked = relevant.filter((r: any) => !!r.linkedPoId).length;

    await causalEngine.publishState({
      id: `ST-ORDER-PROC-${Date.now()}`,
      eventType: 'OrderProcurementStateUpdated@v1',
      domainId: 'COORDINATION',
      traceToken,
      subjectId: sourceOrderId,
      idempotencyKey: `coord:order:proc:${sourceOrderId}:${traceToken}:${et}:${log.id}`,
      decisionOutput: {
        sourceOrderId,
        traceToken,
        triggerEventType: et,
        triggerEventId: log.id,
        requestCount: relevant.length,
        pendingRequestCount: pending,
        linkedRequestCount: linked,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }
}

export const orderProcurementStatusCap = new OrderProcurementStatusCapability();



























