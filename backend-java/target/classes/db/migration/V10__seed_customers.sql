insert into customers (
    customer_id,
    name,
    status,
    parent_customer_id,
    tier,
    credit_limit,
    currency,
    payment_term,
    is_blocked,
    block_reason,
    settlement_term_code,
    reconciliation_cycle_days,
    tax_id,
    invoice_type,
    open_ar,
    overdue_days,
    contacts_json,
    addresses_json,
    tags_json,
    external_ids_json,
    notes_json
) values
    ('CUST-001', 'Demo Customer 001', 'ACTIVE', null, 'Tier A', 500000, 'CNY', 'NET30', false, null, 'NET30', 30, null, 'VAT_NORMAL', 0, 0, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, '[]'::jsonb),
    ('CUST-007', 'Demo Customer 007', 'ACTIVE', null, 'Tier B', 200000, 'CNY', 'NET30', false, null, 'NET30', 30, null, 'VAT_NORMAL', 0, 0, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, '[]'::jsonb),
    ('CUST-009', 'Demo Customer 009', 'ACTIVE', null, 'Tier C', 100000, 'CNY', 'NET30', false, null, 'NET30', 30, null, 'VAT_NORMAL', 0, 0, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, '[]'::jsonb)
on conflict (customer_id) do nothing;
