
import { SupplierAggregate, SupplierProfile, SupplierStatus, SupplierMetrics, SupplierType } from '../domains/supplier/domain';
import { supplierRepo } from '../infrastructure/SupplierRepo';
import { financeService } from './FinanceService';
import { iamService } from './IamService';
import { causalEngine } from '../core/CausalEngine';
import { z } from 'zod';
import {
  getSupplier,
  isSupplierBackendEnabled,
  listSuppliers,
  updateSupplierQualification,
  updateSupplierTerms,
  upsertSupplier,
} from './services/SupplierApi';

export interface SupplierDashboardStats {
  tierCounts: Record<string, number>;
  avgScore: number;
  riskCount: number;
  strategicCount: number;
}

export class SupplierService {
  private repo = supplierRepo;
  private useBackend(): boolean {
    const enabled = isSupplierBackendEnabled();
    if (!enabled) {
      throw new Error('Supplier backend is required. Set VITE_BACKEND_URL.');
    }
    return true;
  }

  async getSuppliers(filterType: SupplierType | 'ALL'): Promise<SupplierAggregate[]> {
    if (this.useBackend()) {
      const items = await listSuppliers(filterType);
      return items.map((item) => this.fromPayload(item));
    }
    return await this.repo.findByType(filterType);
  }

  async getSupplierById(supplierId: string): Promise<SupplierAggregate | null> {
    const id = String(supplierId || '').trim();
    if (!id) return null;
    if (this.useBackend()) {
      try {
        const item = await getSupplier(id);
        return this.fromPayload(item);
      } catch (err) {
        return null;
      }
    }
    return await this.repo.findById(id);
  }

  /**
   * 🤝 核心：引入新合作伙伴并推送财务审核
   */
  async registerNewSupplier(formData: any): Promise<void> {
      const id = `SUP-NEW-${Date.now().toString().slice(-4)}`;
      const estVolume = parseFloat(formData.expectedVolume || '0');

      // 1. 推送财务中心 (资信审核请求)
      await financeService.pushToAudit({
          sourceDomain: 'SRM',
          title: `供应商准入申请: ${formData.name}`,
          amount: estVolume,
          currency: 'CNY',
          initiator: 'Procurement_Lead',
          payload: { ...formData, id }
      });

      // 2. 本地持久化 (初始为 PENDING 态)
      const profile = new SupplierProfile(
          id, 
          formData.name, 
          formData.type, 
          formData.category || 'TBD', 
          formData.contact, 
          formData.phone, 
          'TBD', 
          formData.name.substring(0,2).toUpperCase()
      );
      const status = new SupplierStatus(id, 'Tier B', false, false);
      const metrics = new SupplierMetrics(id, 60, 0, 0, 0, [], []);
      
      const agg = new SupplierAggregate(profile, status, metrics);
      if (this.useBackend()) {
          await upsertSupplier({
              id: agg.id,
              name: agg.master.name,
              type: agg.master.type,
              category: agg.master.category,
              contactPerson: agg.master.contactPerson,
              phone: agg.master.phone,
              paymentTerm: agg.master.paymentTerm,
              logoInitials: agg.master.logoInitials,
              settlementTermCode: agg.master.settlementTermCode,
              reconciliationCycleDays: agg.master.reconciliationCycleDays,
              taxId: agg.master.taxId,
              invoiceType: agg.master.invoiceType,
              tier: agg.status.tier,
              isStrategic: agg.status.isStrategic,
              isRiskWarning: agg.status.isRiskWarning,
              riskType: agg.status.riskType,
              riskReason: agg.status.riskReason,
              riskSolution: agg.status.riskSolution,
              qualificationStatus: agg.status.qualificationStatus,
              isQualified: agg.status.isQualified,
              qualificationExpiresAt: agg.status.qualificationExpiresAt,
              qualificationNote: agg.status.qualificationNote,
              totalScore: agg.metrics.totalScore,
              qualityRate: agg.metrics.qualityRate,
              onTimeRate: agg.metrics.onTimeRate,
              costExposure: agg.metrics.costExposure,
              onTimeBreakdown: agg.metrics.onTimeBreakdown,
              defectBreakdown: agg.metrics.defectBreakdown,
          });
      } else {
          await this.repo.save(agg);
      }
  }

  async getDashboardStats(): Promise<SupplierDashboardStats> {
    const all = this.useBackend()
      ? (await listSuppliers('ALL')).map((item) => this.fromPayload(item))
      : await this.repo.findAll();
    const tierCounts: Record<string, number> = { 'Tier S': 0, 'Tier A': 0, 'Tier B': 0, 'Tier C': 0 };
    let totalScore = 0;
    let riskCount = 0;
    let strategicCount = 0;

    all.forEach(s => {
      if (tierCounts[s.status.tier] !== undefined) tierCounts[s.status.tier]++;
      totalScore += s.metrics.totalScore;
      if (s.status.isRiskWarning) riskCount++;
      if (s.status.isStrategic) strategicCount++;
    });

    return {
      tierCounts,
      avgScore: all.length > 0 ? parseFloat((totalScore / all.length).toFixed(1)) : 0,
      riskCount,
      strategicCount
    };
  }

  async updateQualification(params: {
    supplierId: string;
    qualificationStatus: 'APPROVED' | 'PENDING' | 'SUSPENDED';
    isQualified: boolean;
    qualificationExpiresAt?: string;
    qualificationNote?: string;
    traceToken?: string;
  }): Promise<void> {
    const supplierId = String(params.supplierId || '').trim();
    if (!supplierId) throw new Error('supplierId is required.');

    const traceToken = String(params.traceToken || `TRC-SUP-${supplierId}`);
    await iamService.assertPermission({
      permission: 'SUPPLIER_QUALIFY',
      traceToken,
      subjectId: supplierId,
      decisionOutput: { qualificationStatus: params.qualificationStatus, isQualified: params.isQualified },
    });

    const agg = await this.getSupplierById(supplierId);
    if (!agg) throw new Error('Supplier not found.');

    agg.status.qualificationStatus = params.qualificationStatus;
    agg.status.isQualified = Boolean(params.isQualified);
    agg.status.qualificationExpiresAt = String(params.qualificationExpiresAt || '').trim();
    agg.status.qualificationNote = String(params.qualificationNote || '').trim();
    if (this.useBackend()) {
      await updateSupplierQualification(supplierId, {
        qualificationStatus: agg.status.qualificationStatus,
        isQualified: agg.status.isQualified,
        qualificationExpiresAt: agg.status.qualificationExpiresAt,
        qualificationNote: agg.status.qualificationNote,
      });
    } else {
      await this.repo.save(agg);
    }

    await causalEngine.publishState({
      id: `SUP-QUAL-${Date.now()}`,
      eventType: 'SupplierQualificationUpdated@v1',
      domainId: 'SRM',
      traceToken,
      subjectId: supplierId,
      decisionOutput: {
        supplierId,
        qualificationStatus: agg.status.qualificationStatus,
        isQualified: agg.status.isQualified,
        qualificationExpiresAt: agg.status.qualificationExpiresAt,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async updateCommercialTerms(params: {
    supplierId: string;
    paymentTerm: string;
    settlementTermCode?: string;
    reconciliationCycleDays?: number;
    taxId?: string;
    invoiceType?: string;
    traceToken?: string;
  }): Promise<void> {
    const schema = z.object({
      supplierId: z.string().min(1),
      paymentTerm: z.string().min(1),
      settlementTermCode: z.string().optional(),
      reconciliationCycleDays: z.number().int().positive().max(365).optional(),
      taxId: z.string().optional(),
      invoiceType: z.string().optional(),
      traceToken: z.string().optional(),
    });
    const validated = schema.parse({
      ...params,
      reconciliationCycleDays: params.reconciliationCycleDays !== undefined ? Number(params.reconciliationCycleDays) : undefined,
    });

    const supplierId = String(validated.supplierId || '').trim();
    const traceToken = String(validated.traceToken || `TRC-SUP-${supplierId}`);
    await iamService.assertPermission({
      permission: 'MDM_EDIT',
      traceToken,
      subjectId: supplierId,
      decisionOutput: { paymentTerm: validated.paymentTerm, settlementTermCode: validated.settlementTermCode, reconciliationCycleDays: validated.reconciliationCycleDays },
    });

    const agg = await this.getSupplierById(supplierId);
    if (!agg) throw new Error('Supplier not found.');

    agg.master.paymentTerm = String(validated.paymentTerm || '').trim();
    agg.master.settlementTermCode = String(validated.settlementTermCode || agg.master.settlementTermCode || '');
    agg.master.reconciliationCycleDays = Number(validated.reconciliationCycleDays ?? agg.master.reconciliationCycleDays ?? 30);
    agg.master.taxId = String(validated.taxId || agg.master.taxId || '');
    agg.master.invoiceType = String(validated.invoiceType || agg.master.invoiceType || 'VAT_NORMAL');
    if (this.useBackend()) {
      await updateSupplierTerms(supplierId, {
        paymentTerm: agg.master.paymentTerm,
        settlementTermCode: agg.master.settlementTermCode,
        reconciliationCycleDays: agg.master.reconciliationCycleDays,
        taxId: agg.master.taxId,
        invoiceType: agg.master.invoiceType,
      });
    } else {
      await this.repo.save(agg);
    }

    await causalEngine.publishState({
      id: `SUP-TERMS-${Date.now()}`,
      eventType: 'SupplierCommercialTermsUpdated@v1',
      domainId: 'SRM',
      traceToken,
      subjectId: supplierId,
      decisionOutput: {
        supplierId,
        paymentTerm: agg.master.paymentTerm,
        settlementTermCode: agg.master.settlementTermCode,
        reconciliationCycleDays: agg.master.reconciliationCycleDays,
        taxId: agg.master.taxId,
        invoiceType: agg.master.invoiceType,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  private fromPayload(payload: any): SupplierAggregate {
    const profile = payload?.profile || {};
    const status = payload?.status || {};
    const metrics = payload?.metrics || {};
    return new SupplierAggregate(
      new SupplierProfile(
        String(profile.id || payload?.id || ''),
        String(profile.name || ''),
        (profile.type || 'SRM') as any,
        String(profile.category || ''),
        String(profile.contactPerson || ''),
        String(profile.phone || ''),
        String(profile.paymentTerm || ''),
        String(profile.logoInitials || ''),
        String(profile.settlementTermCode || ''),
        Number(profile.reconciliationCycleDays || 30),
        String(profile.taxId || ''),
        String(profile.invoiceType || 'VAT_NORMAL'),
      ),
      new SupplierStatus(
        String(status.id || profile.id || payload?.id || ''),
        (status.tier || 'Tier B') as any,
        Boolean(status.isStrategic),
        Boolean(status.isRiskWarning),
        String(status.riskType || 'NONE'),
        String(status.riskReason || ''),
        String(status.riskSolution || ''),
        String(status.qualificationStatus || 'APPROVED'),
        Boolean(status.isQualified),
        String(status.qualificationExpiresAt || ''),
        String(status.qualificationNote || ''),
      ),
      new SupplierMetrics(
        String(metrics.id || profile.id || payload?.id || ''),
        Number(metrics.totalScore || 0),
        Number(metrics.qualityRate || 0),
        Number(metrics.onTimeRate || 0),
        Number(metrics.costExposure || 0),
        Array.isArray(metrics.onTimeBreakdown) ? metrics.onTimeBreakdown : [],
        Array.isArray(metrics.defectBreakdown) ? metrics.defectBreakdown : [],
      ),
    );
  }
}

export const supplierService = new SupplierService();
