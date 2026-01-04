import { z } from 'zod';
import { ChartOfAccount, TaxCode, UnitOfMeasure } from '../domains/mdm/domain';
import { mdmRepo } from '../infrastructure/MdmRepo';

const accountSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1).max(32),
  name: z.string().min(1).max(120),
  type: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE', 'COST']),
  normalBalance: z.enum(['DEBIT', 'CREDIT']),
  isActive: z.boolean().optional(),
});

const taxCodeSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1).max(32),
  name: z.string().min(1).max(120),
  rate: z.number().min(0).max(1),
  isActive: z.boolean().optional(),
});

const uomSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1).max(16),
  name: z.string().min(1).max(64),
  isActive: z.boolean().optional(),
});

export class MdmService {
  /**
   * Chart of Accounts
   */
  async listAccounts(): Promise<ChartOfAccount[]> {
    return await mdmRepo.listAccounts();
  }

  async upsertAccount(input: unknown): Promise<void> {
    const v = accountSchema.parse(input);
    await mdmRepo.upsertAccount(
      new ChartOfAccount(
        v.id,
        v.code.trim(),
        v.name.trim(),
        v.type,
        v.normalBalance,
        v.isActive ?? true,
        new Date(),
      ),
    );
  }

  async archiveAccount(id: unknown): Promise<void> {
    const safeId = z.string().min(1).parse(id);
    await mdmRepo.archiveAccount(safeId);
  }

  /**
   * Tax codes
   */
  async listTaxCodes(): Promise<TaxCode[]> {
    return await mdmRepo.listTaxCodes();
  }

  async upsertTaxCode(input: unknown): Promise<void> {
    const v = taxCodeSchema.parse(input);
    await mdmRepo.upsertTaxCode(
      new TaxCode(v.id, v.code.trim(), v.name.trim(), v.rate, v.isActive ?? true, new Date()),
    );
  }

  async archiveTaxCode(id: unknown): Promise<void> {
    const safeId = z.string().min(1).parse(id);
    await mdmRepo.archiveTaxCode(safeId);
  }

  /**
   * Units of measure
   */
  async listUoms(): Promise<UnitOfMeasure[]> {
    return await mdmRepo.listUoms();
  }

  async upsertUom(input: unknown): Promise<void> {
    const v = uomSchema.parse(input);
    await mdmRepo.upsertUom(new UnitOfMeasure(v.id, v.code.trim(), v.name.trim(), v.isActive ?? true, new Date()));
  }

  async archiveUom(id: unknown): Promise<void> {
    const safeId = z.string().min(1).parse(id);
    await mdmRepo.archiveUom(safeId);
  }
}

export const mdmService = new MdmService();


























