alter table sales_orders
    add column if not exists platform_order_id text,
    add column if not exists platform varchar(32) not null default 'OFFLINE',
    add column if not exists store_name text,
    add column if not exists customer_name text,
    add column if not exists payment_time timestamptz;

create table if not exists sales_order_extensions (
    order_id varchar(64) primary key references sales_orders(order_id) on delete cascade,
    raw_payload text,
    buyer_message text,
    shipping_address text,
    customer_phone text,
    demand_snapshot text,
    logistics_company text,
    tracking_number text,
    strategy_snapshot text
);

create table if not exists sales_order_audit_logs (
    log_id varchar(80) primary key,
    order_id varchar(64) not null references sales_orders(order_id) on delete cascade,
    check_name text not null,
    passed boolean not null,
    message text,
    actor text,
    occurred_on timestamptz not null default now()
);

create index if not exists idx_sales_orders_status on sales_orders(status);
create index if not exists idx_sales_orders_customer on sales_orders(customer_id);
create index if not exists idx_sales_orders_platform on sales_orders(platform);
create index if not exists idx_sales_orders_platform_order on sales_orders(platform_order_id);
create index if not exists idx_sales_order_extensions_order on sales_order_extensions(order_id);
create index if not exists idx_sales_order_audit_order on sales_order_audit_logs(order_id);
