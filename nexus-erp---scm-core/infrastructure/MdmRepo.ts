import { ChartOfAccount, IMdmRepository, TaxCode, UnitOfMeasure } from '../domains/mdm/domain';

class InMemoryMdmRepository implements IMdmRepository {
  private accounts = new Map<string, ChartOfAccount>();
  private taxCodes = new Map<string, TaxCode>();
  private uoms = new Map<string, UnitOfMeasure>();

  constructor() {
    this.seed();
  }

  private seed() {
    const now = new Date();
    // COA: keep aligned with existing posting rule account strings used in Finance rules.
    const coa: Array<{ id: string; code: string; name: string; type: any; normalBalance: any }> = [
      { id: 'COA-INV-RAW', code: '1403', name: 'Inventory - Raw Materials', type: 'ASSET', normalBalance: 'DEBIT' },
      { id: 'COA-INV-FG', code: '1405', name: 'Inventory - Finished Goods', type: 'ASSET', normalBalance: 'DEBIT' },
      { id: 'COA-GRNI', code: '2202-GRNI', name: 'Accounts Payable - GRNI', type: 'LIABILITY', normalBalance: 'CREDIT' },
      { id: 'COA-AP-TRADE', code: '2202', name: 'Accounts Payable - Trade', type: 'LIABILITY', normalBalance: 'CREDIT' },
      { id: 'COA-BANK', code: '1002', name: 'Cash at Bank', type: 'ASSET', normalBalance: 'DEBIT' },
      { id: 'COA-PO-ACCR', code: '2202-ACCR', name: 'PO Accrual Pending', type: 'LIABILITY', normalBalance: 'CREDIT' },
      { id: 'COA-COGS', code: '6401', name: 'Cost of Goods Sold', type: 'COST', normalBalance: 'DEBIT' },
      { id: 'COA-REV', code: '6001', name: 'Sales Revenue', type: 'REVENUE', normalBalance: 'CREDIT' },
      { id: 'COA-AR', code: '1122', name: 'Accounts Receivable', type: 'ASSET', normalBalance: 'DEBIT' },
    ];
    for (const a of coa) {
      this.accounts.set(a.id, new ChartOfAccount(a.id, a.code, a.name, a.type, a.normalBalance, true, now));
    }

    // Tax codes (VAT examples).
    const taxes: Array<{ id: string; code: string; name: string; rate: number }> = [
      { id: 'TAX-VAT13', code: 'VAT13', name: 'VAT 13%', rate: 0.13 },
      { id: 'TAX-VAT6', code: 'VAT6', name: 'VAT 6%', rate: 0.06 },
      { id: 'TAX-EXEMPT', code: 'EXEMPT', name: 'Tax Exempt', rate: 0 },
    ];
    for (const t of taxes) {
      this.taxCodes.set(t.id, new TaxCode(t.id, t.code, t.name, t.rate, true, now));
    }

    // UoM
    const uoms: Array<{ id: string; code: string; name: string }> = [
      { id: 'UOM-PCS', code: 'PCS', name: 'Pieces' },
      { id: 'UOM-M', code: 'M', name: 'Meters' },
      { id: 'UOM-KG', code: 'KG', name: 'Kilograms' },
    ];
    for (const u of uoms) {
      this.uoms.set(u.id, new UnitOfMeasure(u.id, u.code, u.name, true, now));
    }
  }

  async listAccounts(): Promise<ChartOfAccount[]> {
    return Array.from(this.accounts.values()).sort((a, b) => String(a.code).localeCompare(String(b.code)));
  }
  async upsertAccount(account: ChartOfAccount): Promise<void> {
    account.updatedAt = new Date();
    this.accounts.set(account.id, account);
  }
  async archiveAccount(id: string): Promise<void> {
    const x = this.accounts.get(id);
    if (!x) return;
    x.isActive = false;
    x.updatedAt = new Date();
    this.accounts.set(id, x);
  }

  async listTaxCodes(): Promise<TaxCode[]> {
    return Array.from(this.taxCodes.values()).sort((a, b) => String(a.code).localeCompare(String(b.code)));
  }
  async upsertTaxCode(code: TaxCode): Promise<void> {
    code.updatedAt = new Date();
    this.taxCodes.set(code.id, code);
  }
  async archiveTaxCode(id: string): Promise<void> {
    const x = this.taxCodes.get(id);
    if (!x) return;
    x.isActive = false;
    x.updatedAt = new Date();
    this.taxCodes.set(id, x);
  }

  async listUoms(): Promise<UnitOfMeasure[]> {
    return Array.from(this.uoms.values()).sort((a, b) => String(a.code).localeCompare(String(b.code)));
  }
  async upsertUom(uom: UnitOfMeasure): Promise<void> {
    uom.updatedAt = new Date();
    this.uoms.set(uom.id, uom);
  }
  async archiveUom(id: string): Promise<void> {
    const x = this.uoms.get(id);
    if (!x) return;
    x.isActive = false;
    x.updatedAt = new Date();
    this.uoms.set(id, x);
  }
}

export const mdmRepo = new InMemoryMdmRepository();


























