create table if not exists planning_plans (
    plan_id varchar(64) primary key,
    code varchar(128) not null,
    version integer not null,
    total_budget numeric(18,2) not null,
    status varchar(32) not null,
    created_at timestamp not null,
    updated_at timestamp not null
);

create index if not exists idx_planning_plans_status on planning_plans(status);
