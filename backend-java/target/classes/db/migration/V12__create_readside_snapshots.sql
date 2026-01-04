create table if not exists p2p_snapshot (
    po_id varchar(64) primary key,
    trace_token text,
    supplier_id varchar(64),
    currency varchar(16),
    status varchar(32) not null default 'OPEN',
    total_amount numeric(18,6) not null default 0,
    ordered_qty numeric(18,6) not null default 0,
    received_qty numeric(18,6) not null default 0,
    received_amount numeric(18,6) not null default 0,
    invoice_amount numeric(18,6) not null default 0,
    payment_amount numeric(18,6) not null default 0,
    issues jsonb not null default '[]'::jsonb,
    mismatch_details jsonb not null default '[]'::jsonb,
    last_event_count int not null default 0,
    updated_at timestamptz not null default now()
);

create index if not exists idx_p2p_snapshot_trace on p2p_snapshot(trace_token);

create table if not exists o2c_snapshot (
    order_id varchar(64) primary key,
    trace_token text,
    customer_id varchar(64),
    currency varchar(16),
    status varchar(32) not null default 'OPEN',
    total_amount numeric(18,6) not null default 0,
    shipped_amount numeric(18,6) not null default 0,
    invoice_amount numeric(18,6) not null default 0,
    payment_amount numeric(18,6) not null default 0,
    issues jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now()
);

create index if not exists idx_o2c_snapshot_trace on o2c_snapshot(trace_token);

create table if not exists inventory_snapshot (
    sku_id varchar(64) primary key,
    total_on_hand numeric(18,6) not null default 0,
    total_value numeric(18,6) not null default 0,
    moving_average_cost numeric(18,6) not null default 0,
    updated_at timestamptz not null default now()
);
