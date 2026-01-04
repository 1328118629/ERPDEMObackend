create table if not exists causal_edges (
  id text primary key,
  trace_token text not null,
  from_event_id text not null,
  to_event_id text not null,
  relation_type text not null,
  gate_score numeric(5,4) null,
  gate_decision text null,
  gate_reason text null,
  gate_version text null,
  occurred_on timestamptz not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_causal_edges_trace_token on causal_edges(trace_token);
create index if not exists idx_causal_edges_from_event on causal_edges(from_event_id);
create index if not exists idx_causal_edges_to_event on causal_edges(to_event_id);
create index if not exists idx_causal_edges_relation_type on causal_edges(relation_type);
create index if not exists idx_causal_edges_occurred_on on causal_edges(occurred_on);
