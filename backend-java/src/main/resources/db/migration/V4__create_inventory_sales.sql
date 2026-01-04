create table if not exists inventory_skus (
    sku_id varchar(64) primary key,
    name text not null,
    category varchar(32) not null,
    uom varchar(16) not null,
    standard_cost numeric(18,6) not null default 0,
    moving_average_cost numeric(18,6) not null default 0,
    total_on_hand numeric(18,6) not null default 0,
    total_value numeric(18,6) not null default 0,
    updated_at timestamptz not null default now()
);

create table if not exists warehouse_locations (
    location_id varchar(64) primary key,
    name text not null,
    zone varchar(32) not null,
    is_frozen boolean not null default false,
    updated_at timestamptz not null default now()
);

create table if not exists inventory_lots (
    lot_id varchar(80) primary key,
    sku_id varchar(64) not null references inventory_skus(sku_id),
    location_id varchar(64) not null references warehouse_locations(location_id),
    qty_on_hand numeric(18,6) not null default 0,
    unit_cost_snapshot numeric(18,6) not null default 0,
    received_at timestamptz not null default now(),
    reference_id text,
    expiry_iso varchar(32),
    status varchar(16) not null default 'AVAILABLE'
);

create table if not exists inventory_movements (
    movement_id varchar(80) primary key,
    sku_id varchar(64) not null references inventory_skus(sku_id),
    lot_id varchar(80) references inventory_lots(lot_id),
    location_id varchar(64) references warehouse_locations(location_id),
    qty_change numeric(18,6) not null,
    unit_cost numeric(18,6) not null default 0,
    reference_id text,
    reason text,
    trace_token text,
    event_type text,
    occurred_on timestamptz not null default now()
);

create table if not exists sales_orders (
    order_id varchar(64) primary key,
    customer_id varchar(64),
    status varchar(32) not null,
    total_amount numeric(18,6) not null default 0,
    currency varchar(16) not null default 'CNY',
    trace_token text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists sales_order_lines (
    line_id varchar(80) primary key,
    order_id varchar(64) not null references sales_orders(order_id),
    sku_id varchar(64) not null,
    sku_name text,
    qty numeric(18,6) not null,
    unit_price numeric(18,6) not null default 0,
    amount numeric(18,6) not null default 0
);

create table if not exists shipments (
    shipment_id varchar(80) primary key,
    order_id varchar(64) not null references sales_orders(order_id),
    status varchar(32) not null,
    trace_token text,
    shipped_at timestamptz,
    created_at timestamptz not null default now()
);

create table if not exists shipment_lines (
    line_id varchar(80) primary key,
    shipment_id varchar(80) not null references shipments(shipment_id),
    lot_id varchar(80) references inventory_lots(lot_id),
    sku_id varchar(64) not null,
    qty numeric(18,6) not null,
    unit_cost_snapshot numeric(18,6) not null default 0,
    location_id varchar(64)
);

create table if not exists production_mos (
    mo_id varchar(64) primary key,
    order_id varchar(64),
    sku_id varchar(64),
    status varchar(32) not null,
    planned_qty numeric(18,6) not null default 0,
    due_date date,
    trace_token text,
    created_at timestamptz not null default now()
);

create table if not exists production_issue_lines (
    line_id varchar(80) primary key,
    mo_id varchar(64) not null references production_mos(mo_id),
    lot_id varchar(80) references inventory_lots(lot_id),
    sku_id varchar(64) not null,
    qty numeric(18,6) not null,
    unit_cost_snapshot numeric(18,6) not null default 0,
    location_id varchar(64),
    issued_at timestamptz not null default now()
);

create index if not exists idx_inventory_movements_trace on inventory_movements(trace_token);
create index if not exists idx_sales_orders_trace on sales_orders(trace_token);
create index if not exists idx_shipments_order on shipments(order_id);
