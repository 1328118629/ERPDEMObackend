
import { QualityAggregate, InspectionMaster, DispositionExtension } from '../domains/quality/domain';
import { qualityRepo } from '../infrastructure/QualityRepo';
import { financeService } from './FinanceService';
import { StateLog } from '../types';

export class QualityService {
    private repo = qualityRepo;

    async getDashboard(): Promise<QualityAggregate[]> {
        return await this.repo.findAll();
    }

    /**
     * 🛡️ 发起专项稽核任务
     */
    async initiateQualityInspection(formData: any): Promise<void> {
        const id = `INS-REQ-${Date.now().toString().slice(-4)}`;
        const budget = parseFloat(formData.auditBudget || '0');

        // 1. 推送财务 (稽核费用/差旅费申请)
        await financeService.pushToAudit({
            sourceDomain: 'QUALITY',
            title: `专项质量稽核: ${formData.title}`,
            amount: budget,
            currency: 'CNY',
            initiator: 'QA_Manager',
            payload: { ...formData, id }
        });

        // 2. 预创建稽核任务 (PENDING 状态)
        const master = new InspectionMaster(id, formData.type, formData.orderId || 'INTERNAL', formData.skuId || 'GENERIC', 'TBD', 'PASS', new Date());
        const ext = new DispositionExtension(id, '待专家实地复核', 'PENDING_ON_SITE');
        const agg = new QualityAggregate(master, [], [], ext);
        
        await (this.repo as any).addInspection(agg);
    }

    async settleQualityIssue(inspectionId: string): Promise<void> {
        const inspections = await this.repo.findAll();
        const agg = inspections.find(i => i.id === inspectionId);
        if(!agg) return;

        for (const defect of agg.defects) {
            // Fix: Replaced non-existent postEntry with postWithRule to align with FinanceService API and 4-Table Rules
            await financeService.postWithRule({
                ruleCode: 'QUALITY_PENALTY',
                amount: defect.penaltyApplied,
                traceToken: `TRC-QUAL-${agg.master.orderId}`,
                triggerEventId: agg.id,
                sourceId: agg.master.orderId,
                description: `质量处罚: ${agg.master.id} (工序明细)`
            });
        }
    }

    /**
     * Auto-create inspection lots from real business events.
     * - GR inbound from PO -> IQC
     * - Putaway from MO -> FQC
     * - Sales shipment delivered -> OQC (per SKU line)
     */
    async autoCreateFromEvent(log: StateLog): Promise<void> {
        if (log.eventType === 'PhysicalStockAdjusted@v1') {
            const qtyChange = Number((log.decisionOutput as any)?.qtyChange) || 0;
            const reason = String((log.decisionOutput as any)?.reason || '');
            const referenceId = String((log.decisionOutput as any)?.referenceId || '');
            const skuId = String((log.decisionOutput as any)?.skuId || '');
            if (qtyChange <= 0 || !skuId) return;

            if (reason.startsWith('Inbound from') && referenceId.startsWith('PRO-')) {
                await this.createInspectionLot({
                    id: `INS-IQC-${log.id}`,
                    type: 'IQC',
                    orderId: referenceId,
                    skuId,
                    status: 'PENDING',
                    inspectorId: 'TBD',
                });
            } else if (reason.startsWith('Putaway from') && referenceId.startsWith('MO-')) {
                await this.createInspectionLot({
                    id: `INS-FQC-${log.id}`,
                    type: 'FQC',
                    orderId: referenceId,
                    skuId,
                    status: 'PENDING',
                    inspectorId: 'TBD',
                });
            }
        }

        if (log.eventType === 'ShipmentDelivered@v1' && log.domainId === 'SALES') {
            const items = Array.isArray((log.decisionOutput as any)?.items) ? (log.decisionOutput as any).items : [];
            const orderId = String((log.decisionOutput as any)?.orderId || log.subjectId || '');
            for (const it of items) {
                const skuId = String(it?.skuId || '');
                if (!skuId) continue;
                // eslint-disable-next-line no-await-in-loop
                await this.createInspectionLot({
                    id: `INS-OQC-${log.id}-${skuId}`,
                    type: 'OQC',
                    orderId,
                    skuId,
                    status: 'PENDING',
                    inspectorId: 'TBD',
                });
            }
        }
    }

    async recordResult(params: {
        inspectionId: string;
        status: 'PASS' | 'FAIL' | 'REWORK';
        inspectorId: string;
        remark: string;
    }): Promise<void> {
        const all = await this.repo.findAll();
        const agg = all.find(x => x.id === params.inspectionId);
        if (!agg) throw new Error('Inspection not found.');
        agg.master.status = params.status;
        agg.master.inspectorId = params.inspectorId;
        agg.extension.aiReasoning = params.remark;
        agg.master.timestamp = new Date();
        await this.repo.save(agg);
    }

    private async createInspectionLot(params: {
        id: string;
        type: 'IQC' | 'FQC' | 'OQC';
        orderId: string;
        skuId: string;
        inspectorId: string;
        status: 'PENDING' | 'PASS' | 'FAIL' | 'REWORK';
    }): Promise<void> {
        const existing = (await this.repo.findAll()).some(x => x.id === params.id);
        if (existing) return;
        const master = new InspectionMaster(params.id, params.type, params.orderId, params.skuId, params.inspectorId, params.status, new Date());
        const ext = new DispositionExtension(params.id, 'Pending inspection.', 'PENDING');
        const agg = new QualityAggregate(master, [], [], ext);
        (this.repo as any).addInspection(agg);
    }
}

export const qualityService = new QualityService();
