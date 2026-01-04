import { AggregateRoot, Entity } from '../../types';

export type CustomerStatus = 'ACTIVE' | 'SUSPENDED';
export type CustomerTier = 'VIP' | 'STANDARD' | 'RISK';

export interface CustomerContact {
  id: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  isPrimary: boolean;
  createdAt: string;
}

export interface CustomerAddress {
  id: string;
  label: string;
  country: string;
  region: string;
  city: string;
  line1: string;
  postalCode: string;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
  createdAt: string;
}

/** 🟢 Master: Customer identity */
export class CustomerMaster implements Entity<CustomerMaster> {
  constructor(
    public readonly id: string,
    public name: string,
    public status: CustomerStatus,
    public parentCustomerId: string | null,
    public createdAt: Date,
    public updatedAt: Date,
  ) {}
  equals(other: CustomerMaster): boolean {
    return this.id === other.id;
  }
}

/** 🔵 Business: Terms + credit policy */
export class CustomerBusiness implements Entity<CustomerBusiness> {
  constructor(
    public readonly customerId: string,
    public tier: CustomerTier,
    public creditLimit: number,
    public currency: string,
    public paymentTerm: string,
    public isBlocked: boolean = false,
    public blockReason: string = '',
    public settlementTermCode: string = '',
    public reconciliationCycleDays: number = 30,
    public taxId: string = '',
    public invoiceType: string = 'VAT_NORMAL',
  ) {}
  get id() {
    return this.customerId;
  }
  equals(other: CustomerBusiness): boolean {
    return this.customerId === other.customerId;
  }
}

/** 🔴 State: AR exposure */
export class CustomerState implements Entity<CustomerState> {
  constructor(
    public readonly customerId: string,
    public openAr: number,
    public lastPaymentAt: Date | null,
    public overdueDays: number,
  ) {}
  get id() {
    return this.customerId;
  }
  equals(other: CustomerState): boolean {
    return this.customerId === other.customerId;
  }
}

/** 🟡 Extension: human notes and non-standard signals */
export class CustomerExtension implements Entity<CustomerExtension> {
  constructor(
    public readonly customerId: string,
    public contacts: CustomerContact[] = [],
    public addresses: CustomerAddress[] = [],
    public tags: string[] = [],
    public externalIds: Record<string, string> = {},
    public notes: { at: string; actor: string; note: string }[] = [],
  ) {}
  get id() {
    return this.customerId;
  }
  equals(other: CustomerExtension): boolean {
    return this.customerId === other.customerId;
  }
}

export class CustomerAggregate extends AggregateRoot<CustomerAggregate> {
  public readonly id: string;
  constructor(
    public master: CustomerMaster,
    public biz: CustomerBusiness,
    public state: CustomerState,
    public extension: CustomerExtension,
  ) {
    super();
    this.id = master.id;
  }

  canPlaceOrder(amount: number): { ok: boolean; reason?: string } {
    if (this.master.status !== 'ACTIVE') return { ok: false, reason: `Customer status: ${this.master.status}` };
    if (this.biz.isBlocked) return { ok: false, reason: this.biz.blockReason || 'Customer is blocked.' };
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: 'Invalid order amount.' };
    if (this.state.openAr + amount > this.biz.creditLimit) {
      return { ok: false, reason: `Credit limit exceeded. openAR=${this.state.openAr}, amount=${amount}, limit=${this.biz.creditLimit}` };
    }
    return { ok: true };
  }

  recordOrder(amount: number): void {
    this.state.openAr += amount;
    this.master.updatedAt = new Date();
  }

  recordPayment(amount: number): void {
    this.state.openAr = Math.max(0, this.state.openAr - amount);
    this.state.lastPaymentAt = new Date();
    this.master.updatedAt = new Date();
  }

  addNote(actor: string, note: string): void {
    const a = String(actor || 'UNKNOWN');
    const n = String(note || '').trim();
    if (!n) return;
    this.extension.notes.push({ at: new Date().toISOString(), actor: a, note: n });
    this.master.updatedAt = new Date();
  }

  setParentCustomer(parentCustomerId: string | null): void {
    const p = parentCustomerId ? String(parentCustomerId).trim() : null;
    this.master.parentCustomerId = p && p.length > 0 ? p : null;
    this.master.updatedAt = new Date();
  }

  upsertContact(contact: CustomerContact): void {
    const idx = this.extension.contacts.findIndex(c => c.id === contact.id);
    if (idx >= 0) this.extension.contacts[idx] = contact;
    else this.extension.contacts.push(contact);
    if (contact.isPrimary) {
      this.extension.contacts = this.extension.contacts.map(c => ({ ...c, isPrimary: c.id === contact.id }));
    }
    this.master.updatedAt = new Date();
  }

  upsertAddress(addr: CustomerAddress): void {
    const idx = this.extension.addresses.findIndex(a => a.id === addr.id);
    if (idx >= 0) this.extension.addresses[idx] = addr;
    else this.extension.addresses.push(addr);
    if (addr.isDefaultShipping) {
      this.extension.addresses = this.extension.addresses.map(a => ({ ...a, isDefaultShipping: a.id === addr.id }));
    }
    if (addr.isDefaultBilling) {
      this.extension.addresses = this.extension.addresses.map(a => ({ ...a, isDefaultBilling: a.id === addr.id }));
    }
    this.master.updatedAt = new Date();
  }

  equals(other: CustomerAggregate): boolean {
    return this.id === other.id;
  }
}

export interface ICustomerRepository {
  findAll(): Promise<CustomerAggregate[]>;
  findById(id: string): Promise<CustomerAggregate | null>;
  save(agg: CustomerAggregate): Promise<void>;
}


