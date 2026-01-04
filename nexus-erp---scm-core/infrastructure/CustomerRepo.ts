import { CustomerAddress, CustomerAggregate, CustomerBusiness, CustomerContact, CustomerExtension, CustomerMaster, CustomerState, ICustomerRepository } from '../domains/customer/domain';

class CustomerRepository implements ICustomerRepository {
  private items = new Map<string, CustomerAggregate>();

  constructor() {
    this.seed();
  }

  private seed() {
    const now = new Date();
    const ts = now.toISOString();

    const contact = (id: string, name: string, email: string, phone: string, title: string, isPrimary: boolean): CustomerContact => ({
      id,
      name,
      email,
      phone,
      title,
      isPrimary,
      createdAt: ts,
    });

    const addr = (id: string, label: string, city: string, line1: string, isShip: boolean, isBill: boolean): CustomerAddress => ({
      id,
      label,
      country: 'CN',
      region: 'CN',
      city,
      line1,
      postalCode: '000000',
      isDefaultShipping: isShip,
      isDefaultBilling: isBill,
      createdAt: ts,
    });

    const c007 = new CustomerAggregate(
      new CustomerMaster('CUST-007', 'Madame Zhang', 'ACTIVE', null, now, now),
      new CustomerBusiness('CUST-007', 'VIP', 50000, 'CNY', 'PREPAID'),
      new CustomerState('CUST-007', 0, null, 0),
      new CustomerExtension(
        'CUST-007',
        [contact('CT-007-01', 'Madame Zhang', '', '', 'Buyer', true)],
        [addr('AD-007-01', 'Default', 'Suzhou', 'Suzhou Studio', true, true)],
        ['VIP', 'OFFLINE'],
        { legacy: 'CUST-007' },
        [{ at: now.toISOString(), actor: 'SYSTEM', note: 'Offline VIP customer.' }],
      ),
    );

    const c888 = new CustomerAggregate(
      new CustomerMaster('CUST-888', 'Global Influencer', 'ACTIVE', 'CUST-999', now, now),
      new CustomerBusiness('CUST-888', 'RISK', 100000, 'CNY', 'NET_7'),
      new CustomerState('CUST-888', 75000, null, 0),
      new CustomerExtension(
        'CUST-888',
        [contact('CT-888-01', 'Account Ops', '', '', 'Ops', true)],
        [addr('AD-888-01', 'Default', 'Shanghai', 'Shanghai Hub', true, true)],
        ['RISK', 'SOCIAL_COMMERCE'],
        { legacy: 'CUST-888' },
        [{ at: now.toISOString(), actor: 'SYSTEM', note: 'High volatility demand source.' }],
      ),
    );

    const c999 = new CustomerAggregate(
      new CustomerMaster('CUST-999', 'Multiple Consumers', 'ACTIVE', null, now, now),
      new CustomerBusiness('CUST-999', 'STANDARD', 3000000, 'CNY', 'NET_30'),
      new CustomerState('CUST-999', 0, null, 0),
      new CustomerExtension(
        'CUST-999',
        [contact('CT-999-01', 'Marketplace Ops', '', '', 'Ops', true)],
        [addr('AD-999-01', 'Default', 'Hangzhou', 'Hangzhou WMS', true, true)],
        ['MARKETPLACE'],
        { legacy: 'CUST-999' },
        [{ at: now.toISOString(), actor: 'SYSTEM', note: 'Marketplace aggregated customers.' }],
      ),
    );

    this.items.set(c007.id, c007);
    this.items.set(c888.id, c888);
    this.items.set(c999.id, c999);
  }

  async findAll(): Promise<CustomerAggregate[]> {
    return Array.from(this.items.values()).sort((a, b) => a.master.name.localeCompare(b.master.name));
  }

  async findById(id: string): Promise<CustomerAggregate | null> {
    return this.items.get(id) || null;
  }

  async save(agg: CustomerAggregate): Promise<void> {
    this.items.set(agg.id, agg);
  }
}

export const customerRepo = new CustomerRepository();


