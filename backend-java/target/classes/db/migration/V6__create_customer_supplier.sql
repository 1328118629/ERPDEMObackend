create table if not exists customers (
    customer_id varchar(64) primary key,
    name text not null,
    status varchar(16) not null,
    parent_customer_id varchar(64),
    tier varchar(16) not null,
    credit_limit numeric(18,6) not null default 0,
    currency varchar(16) not null default 'CNY',
    payment_term varchar(64) not null default '',
    is_blocked boolean not null default false,
    block_reason text,
    settlement_term_code varchar(64) not null default '',
    reconciliation_cycle_days int not null default 30,
    tax_id text,
    invoice_type varchar(32) not null default 'VAT_NORMAL',
    open_ar numeric(18,6) not null default 0,
    last_payment_at timestamptz,
    overdue_days int not null default 0,
    contacts_json jsonb not null default '[]'::jsonb,
    addresses_json jsonb not null default '[]'::jsonb,
    tags_json jsonb not null default '[]'::jsonb,
    external_ids_json jsonb not null default '{}'::jsonb,
    notes_json jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists suppliers (
    supplier_id varchar(64) primary key,
    name text not null,
    type varchar(32) not null,
    category varchar(64) not null,
    contact_person text,
    phone text,
    payment_term text,
    logo_initials varchar(16),
    settlement_term_code varchar(64) not null default '',
    reconciliation_cycle_days int not null default 30,
    tax_id text,
    invoice_type varchar(32) not null default 'VAT_NORMAL',
    tier varchar(16) not null default 'Tier B',
    is_strategic boolean not null default false,
    is_risk_warning boolean not null default false,
    risk_type varchar(32) not null default 'NONE',
    risk_reason text,
    risk_solution text,
    qualification_status varchar(16) not null default 'APPROVED',
    is_qualified boolean not null default true,
    qualification_expires_at text,
    qualification_note text,
    total_score numeric(10,4) not null default 0,
    quality_rate numeric(10,4) not null default 0,
    on_time_rate numeric(10,4) not null default 0,
    cost_exposure numeric(18,6) not null default 0,
    on_time_breakdown_json jsonb not null default '[]'::jsonb,
    defect_breakdown_json jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_customers_status on customers(status);
create index if not exists idx_customers_updated on customers(updated_at);
create index if not exists idx_suppliers_type on suppliers(type);
create index if not exists idx_suppliers_updated on suppliers(updated_at);
