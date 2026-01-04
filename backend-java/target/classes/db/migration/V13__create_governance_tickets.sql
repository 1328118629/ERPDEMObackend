create table if not exists governance_tickets (
    ticket_id varchar(64) primary key,
    source_trace_token varchar(128) not null,
    trigger_log_id varchar(128) not null,
    domain_id varchar(64) not null,
    category varchar(32) not null,
    description text not null,
    status varchar(32) not null,
    severity varchar(32) not null,
    created_at timestamp not null,
    resolved_at timestamp null,
    resolution_action varchar(128) null,
    responsible_actor varchar(64) null,
    updated_at timestamp not null
);

create index if not exists idx_governance_tickets_trigger on governance_tickets(trigger_log_id);
create index if not exists idx_governance_tickets_status on governance_tickets(status);
