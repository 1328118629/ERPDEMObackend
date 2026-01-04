import { customerRepo } from '../infrastructure/CustomerRepo';
import { CustomerAddress, CustomerAggregate, CustomerContact, CustomerBusiness, CustomerExtension, CustomerMaster, CustomerState } from '../domains/customer/domain';
import { iamService } from './IamService';
import { causalEngine } from '../core/CausalEngine';
import { z } from 'zod';
import {
  addCustomerNote,
  getCustomer as getCustomerBackend,
  isCustomerBackendEnabled,
  listCustomers as listCustomersBackend,
  openCustomerAr,
  payCustomerAr,
  updateCustomerBiz as updateCustomerBizBackend,
  updateCustomerHierarchy as updateCustomerHierarchyBackend,
  upsertCustomerAddress,
  upsertCustomerContact,
} from './services/CustomerApi';

export class CustomerService {
  private repo = customerRepo;
  private useBackend(): boolean {
    const enabled = isCustomerBackendEnabled();
    if (!enabled) {
      throw new Error('Customer backend is required. Set VITE_BACKEND_URL.');
    }
    return true;
  }

  async listCustomers(): Promise<CustomerAggregate[]> {
    if (this.useBackend()) {
      const items = await listCustomersBackend();
      return items.map((item) => this.fromPayload(item));
    }
    return await this.repo.findAll();
  }

  async getCustomer(customerId: string): Promise<CustomerAggregate | null> {
    if (this.useBackend()) {
      const item = await getCustomerBackend(customerId);
      return this.fromPayload(item);
    }
    return await this.repo.findById(customerId);
  }

  async updateCustomerBiz(params: {
    customerId: string;
    tier: string;
    creditLimit: number;
    paymentTerm: string;
    settlementTermCode?: string;
    reconciliationCycleDays?: number;
    taxId?: string;
    invoiceType?: string;
    status: 'ACTIVE' | 'SUSPENDED';
    isBlocked: boolean;
    blockReason: string;
  }): Promise<void> {
    const schema = z.object({
      customerId: z.string().min(1),
      tier: z.string().min(1),
      creditLimit: z.number().finite().nonnegative(),
      paymentTerm: z.string().min(1),
      settlementTermCode: z.string().optional(),
      reconciliationCycleDays: z.number().int().positive().max(365).optional(),
      taxId: z.string().optional(),
      invoiceType: z.string().optional(),
      status: z.enum(['ACTIVE', 'SUSPENDED']),
      isBlocked: z.boolean(),
      blockReason: z.string(),
    });
    const validated = schema.parse({
      ...params,
      creditLimit: Number(params.creditLimit),
      reconciliationCycleDays: params.reconciliationCycleDays !== undefined ? Number(params.reconciliationCycleDays) : undefined,
    });

    const customerId = String(validated.customerId || '').trim();
    if (!customerId) throw new Error('customerId is required.');
    await iamService.assertPermission({ permission: 'MDM_EDIT', traceToken: `TRC-CUST-${customerId}`, subjectId: customerId, decisionOutput: params });

    const c = await this.getCustomer(customerId);
    if (!c) throw new Error('Customer not found.');

    c.master.status = validated.status;
    c.biz.tier = validated.tier as any;
    c.biz.creditLimit = Number(validated.creditLimit) || 0;
    c.biz.paymentTerm = String(validated.paymentTerm || '');
    c.biz.settlementTermCode = String(validated.settlementTermCode || c.biz.settlementTermCode || '');
    c.biz.reconciliationCycleDays = Number(validated.reconciliationCycleDays ?? c.biz.reconciliationCycleDays ?? 30);
    c.biz.taxId = String(validated.taxId || c.biz.taxId || '');
    c.biz.invoiceType = String(validated.invoiceType || c.biz.invoiceType || 'VAT_NORMAL');
    c.biz.isBlocked = Boolean(validated.isBlocked);
    c.biz.blockReason = String(validated.blockReason || '');
    c.master.updatedAt = new Date();

    if (this.useBackend()) {
      await updateCustomerBizBackend(customerId, {
        status: c.master.status,
        tier: c.biz.tier,
        creditLimit: c.biz.creditLimit,
        paymentTerm: c.biz.paymentTerm,
        isBlocked: c.biz.isBlocked,
        blockReason: c.biz.blockReason,
        settlementTermCode: c.biz.settlementTermCode,
        reconciliationCycleDays: c.biz.reconciliationCycleDays,
        taxId: c.biz.taxId,
        invoiceType: c.biz.invoiceType,
      });
    } else {
      await this.repo.save(c);
    }
    await causalEngine.publishState({
      id: `CUST-UPD-${Date.now()}`,
      eventType: 'CustomerMasterUpdated@v1',
      domainId: 'CRM',
      traceToken: `TRC-CUST-${customerId}`,
      subjectId: customerId,
      decisionOutput: {
        customerId,
        status: c.master.status,
        tier: c.biz.tier,
        creditLimit: c.biz.creditLimit,
        paymentTerm: c.biz.paymentTerm,
        settlementTermCode: c.biz.settlementTermCode,
        reconciliationCycleDays: c.biz.reconciliationCycleDays,
        taxId: c.biz.taxId,
        invoiceType: c.biz.invoiceType,
        isBlocked: c.biz.isBlocked,
      },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async updateHierarchy(params: { customerId: string; parentCustomerId: string | null }): Promise<void> {
    const customerId = String(params.customerId || '').trim();
    if (!customerId) throw new Error('customerId is required.');

    await iamService.assertPermission({
      permission: 'MDM_EDIT',
      traceToken: `TRC-CUST-${customerId}`,
      subjectId: customerId,
      decisionOutput: params,
    });

    const c = await this.getCustomer(customerId);
    if (!c) throw new Error('Customer not found.');

    const parentId = params.parentCustomerId ? String(params.parentCustomerId).trim() : null;
    if (parentId && parentId === customerId) throw new Error('Customer cannot be parent of itself.');
    if (parentId) {
      const p = await this.repo.findById(parentId);
      if (!p) throw new Error('Parent customer not found.');
    }

    c.setParentCustomer(parentId);
    if (this.useBackend()) {
      await updateCustomerHierarchyBackend(customerId, c.master.parentCustomerId);
    } else {
      await this.repo.save(c);
    }

    await causalEngine.publishState({
      id: `CUST-HIER-${Date.now()}`,
      eventType: 'CustomerHierarchyUpdated@v1',
      domainId: 'CRM',
      traceToken: `TRC-CUST-${customerId}`,
      subjectId: customerId,
      decisionOutput: { customerId, parentCustomerId: c.master.parentCustomerId },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async addAccountNote(params: { customerId: string; note: string }): Promise<void> {
    const customerId = String(params.customerId || '').trim();
    const note = String(params.note || '').trim();
    if (!customerId) throw new Error('customerId is required.');
    if (!note) throw new Error('note is required.');

    await iamService.assertPermission({ permission: 'MDM_EDIT', traceToken: `TRC-CUST-${customerId}`, subjectId: customerId });
    const c = await this.getCustomer(customerId);
    if (!c) throw new Error('Customer not found.');

    const user = await iamService.getCurrentUser();
    const actor = user?.master?.username || user?.id || 'UNKNOWN';
    c.addNote(actor, note);
    if (this.useBackend()) {
      await addCustomerNote(customerId, actor, note);
    } else {
      await this.repo.save(c);
    }
    await causalEngine.publishState({
      id: `CUST-NOTE-${Date.now()}`,
      eventType: 'CustomerNoteAdded@v1',
      domainId: 'CRM',
      traceToken: `TRC-CUST-${customerId}`,
      subjectId: customerId,
      decisionOutput: { customerId, actor },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async addContact(params: { customerId: string; name: string; email: string; phone: string; title: string; isPrimary: boolean }): Promise<void> {
    const customerId = String(params.customerId || '').trim();
    if (!customerId) throw new Error('customerId is required.');
    await iamService.assertPermission({ permission: 'MDM_EDIT', traceToken: `TRC-CUST-${customerId}`, subjectId: customerId });
    const c = await this.getCustomer(customerId);
    if (!c) throw new Error('Customer not found.');

    const contact: CustomerContact = {
      id: `CT-${customerId}-${Date.now()}`,
      name: String(params.name || '').trim(),
      email: String(params.email || '').trim(),
      phone: String(params.phone || '').trim(),
      title: String(params.title || '').trim(),
      isPrimary: Boolean(params.isPrimary),
      createdAt: new Date().toISOString(),
    };
    if (!contact.name) throw new Error('Contact name is required.');
    c.upsertContact(contact);
    if (this.useBackend()) {
      await upsertCustomerContact(customerId, contact);
    } else {
      await this.repo.save(c);
    }
    await causalEngine.publishState({
      id: `CUST-CT-${Date.now()}`,
      eventType: 'CustomerContactAdded@v1',
      domainId: 'CRM',
      traceToken: `TRC-CUST-${customerId}`,
      subjectId: customerId,
      decisionOutput: { customerId, contactId: contact.id, isPrimary: contact.isPrimary },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async addAddress(params: {
    customerId: string;
    label: string;
    country: string;
    region: string;
    city: string;
    line1: string;
    postalCode: string;
    isDefaultShipping: boolean;
    isDefaultBilling: boolean;
  }): Promise<void> {
    const customerId = String(params.customerId || '').trim();
    if (!customerId) throw new Error('customerId is required.');
    await iamService.assertPermission({ permission: 'MDM_EDIT', traceToken: `TRC-CUST-${customerId}`, subjectId: customerId });
    const c = await this.getCustomer(customerId);
    if (!c) throw new Error('Customer not found.');

    const address: CustomerAddress = {
      id: `AD-${customerId}-${Date.now()}`,
      label: String(params.label || '').trim(),
      country: String(params.country || '').trim() || 'CN',
      region: String(params.region || '').trim() || 'CN',
      city: String(params.city || '').trim(),
      line1: String(params.line1 || '').trim(),
      postalCode: String(params.postalCode || '').trim(),
      isDefaultShipping: Boolean(params.isDefaultShipping),
      isDefaultBilling: Boolean(params.isDefaultBilling),
      createdAt: new Date().toISOString(),
    };
    if (!address.city || !address.line1) throw new Error('Address city and line1 are required.');
    c.upsertAddress(address);
    if (this.useBackend()) {
      await upsertCustomerAddress(customerId, address);
    } else {
      await this.repo.save(c);
    }
    await causalEngine.publishState({
      id: `CUST-AD-${Date.now()}`,
      eventType: 'CustomerAddressAdded@v1',
      domainId: 'CRM',
      traceToken: `TRC-CUST-${customerId}`,
      subjectId: customerId,
      decisionOutput: { customerId, addressId: address.id, isDefaultShipping: address.isDefaultShipping, isDefaultBilling: address.isDefaultBilling },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async recordOrderExposure(params: { customerId: string; amount: number; traceToken: string; orderId: string }): Promise<void> {
    const c = await this.getCustomer(params.customerId);
    if (!c) return;
    c.recordOrder(Number(params.amount) || 0);
    if (this.useBackend()) {
      await openCustomerAr(params.customerId, Number(params.amount) || 0);
    } else {
      await this.repo.save(c);
    }
    await causalEngine.publishState({
      id: `AR-OPEN-${Date.now()}`,
      eventType: 'AccountsReceivableOpened@v1',
      domainId: 'FINANCE',
      traceToken: params.traceToken,
      subjectId: params.customerId,
      decisionOutput: { customerId: params.customerId, orderId: params.orderId, amount: params.amount, openAr: c.state.openAr, currency: c.biz.currency },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  async recordPayment(params: { customerId: string; amount: number; traceToken: string; orderId: string }): Promise<void> {
    const c = await this.getCustomer(params.customerId);
    if (!c) return;
    c.recordPayment(Number(params.amount) || 0);
    if (this.useBackend()) {
      await payCustomerAr(params.customerId, Number(params.amount) || 0);
    } else {
      await this.repo.save(c);
    }
    await causalEngine.publishState({
      id: `AR-CLOSE-${Date.now()}`,
      eventType: 'AccountsReceivablePaid@v1',
      domainId: 'FINANCE',
      traceToken: params.traceToken,
      subjectId: params.customerId,
      decisionOutput: { customerId: params.customerId, orderId: params.orderId, amount: params.amount, openAr: c.state.openAr, currency: c.biz.currency },
      confidence: 1.0,
      occurredOn: new Date(),
      status: 'COMMITTED',
    });
  }

  private fromPayload(payload: any): CustomerAggregate {
    const master = payload?.master || {};
    const biz = payload?.biz || {};
    const state = payload?.state || {};
    const extension = payload?.extension || {};

    const createdAt = this.parseDate(master.createdAt);
    const updatedAt = this.parseDate(master.updatedAt);

    return new CustomerAggregate(
      new CustomerMaster(
        String(master.id || payload?.id || ''),
        String(master.name || ''),
        (master.status || 'ACTIVE') as any,
        master.parentCustomerId ? String(master.parentCustomerId) : null,
        createdAt,
        updatedAt,
      ),
      new CustomerBusiness(
        String(biz.customerId || master.id || payload?.id || ''),
        (biz.tier || 'STANDARD') as any,
        Number(biz.creditLimit || 0),
        String(biz.currency || 'CNY'),
        String(biz.paymentTerm || ''),
        Boolean(biz.isBlocked),
        String(biz.blockReason || ''),
        String(biz.settlementTermCode || ''),
        Number(biz.reconciliationCycleDays || 30),
        String(biz.taxId || ''),
        String(biz.invoiceType || 'VAT_NORMAL'),
      ),
      new CustomerState(
        String(state.customerId || master.id || payload?.id || ''),
        Number(state.openAr || 0),
        state.lastPaymentAt ? this.parseDate(state.lastPaymentAt) : null,
        Number(state.overdueDays || 0),
      ),
      new CustomerExtension(
        String(extension.customerId || master.id || payload?.id || ''),
        Array.isArray(extension.contacts) ? extension.contacts : [],
        Array.isArray(extension.addresses) ? extension.addresses : [],
        Array.isArray(extension.tags) ? extension.tags : [],
        extension.externalIds || {},
        Array.isArray(extension.notes) ? extension.notes : [],
      ),
    );
  }

  private parseDate(raw: string | null | undefined): Date {
    if (!raw) return new Date();
    const dt = new Date(raw);
    if (!Number.isFinite(dt.getTime())) return new Date();
    return dt;
  }
}

export const customerService = new CustomerService();

