alter table if exists inventory_skus
    add column if not exists sub_category text,
    add column if not exists min_stock_level numeric(18,6) not null default 0;
