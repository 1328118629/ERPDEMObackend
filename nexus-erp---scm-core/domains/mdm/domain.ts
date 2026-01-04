/**
 * Master Data Management (MDM) domain.
 *
 * Why: ERP needs stable identifiers and consistent semantics for accounts, tax, and UoM.
 * This module is intentionally lightweight (in-memory repo) so we can migrate to backend later.
 */
export type NormalBalance = 'DEBIT' | 'CREDIT';

export type AccountType =
  | 'ASSET'
  | 'LIABILITY'
  | 'EQUITY'
  | 'REVENUE'
  | 'EXPENSE'
  | 'COST';

export interface Entity<T> {
  equals(other: T): boolean;
}

/**
 * Chart of Account (COA) master.
 * - `code` should be unique and human-readable (e.g., 2202 for AP).
 * - `id` is system stable identifier.
 */
export class ChartOfAccount implements Entity<ChartOfAccount> {
  constructor(
    public readonly id: string,
    public code: string,
    public name: string,
    public type: AccountType,
    public normalBalance: NormalBalance,
    public isActive: boolean = true,
    public updatedAt: Date = new Date(),
  ) {}

  equals(other: ChartOfAccount): boolean {
    return this.id === other.id;
  }
}

/**
 * Tax code master.
 * Example: VAT13, VAT6, EXEMPT.
 */
export class TaxCode implements Entity<TaxCode> {
  constructor(
    public readonly id: string,
    public code: string,
    public name: string,
    public rate: number,
    public isActive: boolean = true,
    public updatedAt: Date = new Date(),
  ) {}

  equals(other: TaxCode): boolean {
    return this.id === other.id;
  }
}

/**
 * Unit of Measure master.
 * Example: PCS, M, KG.
 */
export class UnitOfMeasure implements Entity<UnitOfMeasure> {
  constructor(
    public readonly id: string,
    public code: string,
    public name: string,
    public isActive: boolean = true,
    public updatedAt: Date = new Date(),
  ) {}

  equals(other: UnitOfMeasure): boolean {
    return this.id === other.id;
  }
}

export interface IMdmRepository {
  listAccounts(): Promise<ChartOfAccount[]>;
  upsertAccount(account: ChartOfAccount): Promise<void>;
  archiveAccount(id: string): Promise<void>;

  listTaxCodes(): Promise<TaxCode[]>;
  upsertTaxCode(code: TaxCode): Promise<void>;
  archiveTaxCode(id: string): Promise<void>;

  listUoms(): Promise<UnitOfMeasure[]>;
  upsertUom(uom: UnitOfMeasure): Promise<void>;
  archiveUom(id: string): Promise<void>;
}


























