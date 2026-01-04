import { financeService } from './FinanceService';
import { iamService } from './IamService';

export class CustomerCaseService {
  async openCase(params: {
    customerId: string;
    traceToken: string;
    severity: 'LOW' | 'MED' | 'HIGH' | 'CRITICAL';
    description: string;
    category?: 'MATCH_GAP' | 'SURPRISE_OFFSET' | 'RISK_ALERT';
  }): Promise<void> {
    const customerId = String(params.customerId || '').trim();
    const traceToken = String(params.traceToken || '').trim();
    const description = String(params.description || '').trim();
    if (!customerId) throw new Error('customerId is required.');
    if (!traceToken) throw new Error('traceToken is required.');
    if (!description) throw new Error('description is required.');

    await iamService.assertPermission({
      permission: 'MDM_EDIT',
      traceToken,
      subjectId: customerId,
      decisionOutput: { severity: params.severity },
    });

    const user = await iamService.getCurrentUser();
    const actor = user?.master?.username || user?.id || 'UNKNOWN';

    await financeService.openArbitrationTicket({
      sourceTraceToken: traceToken,
      triggerLogId: `CRM-CASE-${customerId}-${Date.now()}`,
      domainId: 'CRM',
      category: params.category || 'RISK_ALERT',
      severity: params.severity,
      description: `[CRM] Customer case for ${customerId}: ${description}`,
      responsibleActor: actor,
    });
  }
}

export const customerCaseService = new CustomerCaseService();





























