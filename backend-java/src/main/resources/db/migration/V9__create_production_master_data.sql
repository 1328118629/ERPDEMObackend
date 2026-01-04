create table if not exists production_lines (
    line_id varchar(64) primary key,
    name text not null,
    type varchar(32) not null,
    updated_at timestamptz not null default now()
);

create table if not exists production_machines (
    machine_id varchar(64) primary key,
    name text not null,
    line_id varchar(64),
    state varchar(16) not null default 'IDLE',
    daily_capacity numeric(18,6) not null default 0,
    updated_at timestamptz not null default now()
);

create table if not exists production_work_centers (
    work_center_id varchar(64) primary key,
    name text not null,
    type varchar(16) not null,
    line_id varchar(64),
    machine_ids jsonb not null default '[]'::jsonb,
    status varchar(16) not null default 'ACTIVE',
    scada_tag text,
    daily_capacity numeric(18,6) not null default 0,
    updated_at timestamptz not null default now()
);
