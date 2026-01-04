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
    ('CUST-888', 'Global Influencer', 'ACTIVE', 'CUST-999', 'RISK', 100000, 'CNY', 'NET_7', false, null, 'NET_7', 30, null, 'VAT_NORMAL', 75000, 0, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, '[]'::jsonb),
    ('CUST-999', 'Multiple Consumers', 'ACTIVE', null, 'STANDARD', 3000000, 'CNY', 'NET_30', false, null, 'NET_30', 30, null, 'VAT_NORMAL', 0, 0, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, '[]'::jsonb)
on conflict (customer_id) do nothing;
