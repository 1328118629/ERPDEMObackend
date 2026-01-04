create table if not exists procurement_orders (
    po_id varchar(64) primary key,
    supplier_id varchar(64),
    supplier_name text,
    currency varchar(16) not null default 'CNY',
    total_amount numeric(18,6) not null default 0,
    status varchar(32) not null default 'DRAFT',
    payment_status varchar(16) not null default 'UNPAID',
    order_date timestamptz not null default now(),
    expected_delivery_date timestamptz,
    master_snapshot jsonb not null default '{}'::jsonb,
    business_context jsonb not null default '{}'::jsonb,
    extension_notes jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists procurement_order_lines (
    line_id varchar(80) primary key,
    po_id varchar(64) not null references procurement_orders(po_id) on delete cascade,
    sku_id varchar(64) not null,
    product_name text,
    ordered_qty numeric(18,6) not null default 0,
    received_qty numeric(18,6) not null default 0,
    unit_price numeric(18,6) not null default 0
);

create table if not exists procurement_requirements (
    requirement_id varchar(80) primary key,
    source_order_id varchar(64),
    trace_token text,
    sku_id varchar(64) not null,
    sku_name text,
    required_qty numeric(18,6) not null default 0,
    required_date date,
    source text,
    linked_po_id varchar(64),
    urgency varchar(16) not null default 'NORMAL',
    suggested_supplier_id varchar(64),
    suggested_supplier_name text,
    note text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_procurement_orders_status on procurement_orders(status);
create index if not exists idx_procurement_orders_supplier on procurement_orders(supplier_id);
create index if not exists idx_procurement_requirements_po on procurement_requirements(linked_po_id);
