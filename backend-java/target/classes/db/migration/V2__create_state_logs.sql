-- This exists because an earlier bootstrap used Flyway "baseline-on-migrate"
-- which can mark V1 as applied without running it.
-- V2 ensures the `state_logs` table exists in all environments.

create table if not exists state_logs (
  id text primary key,
  event_type text not null,
  domain_id text not null,
  trace_token text not null,
  subject_id text not null,
  causal_parent text null,
  trigger_event_id text null,
  gate_trace_id text null,
  idempotency_key text null,
  decision_output jsonb not null default '{}'::jsonb,
  confidence numeric(5,4) not null default 1.0,
  occurred_on timestamptz not null,
  status text not null,
  policy_version text null
);

create index if not exists idx_state_logs_event_domain on state_logs(event_type, domain_id);
create index if not exists idx_state_logs_trace_token on state_logs(trace_token);
create index if not exists idx_state_logs_subject_id on state_logs(subject_id);
create index if not exists idx_state_logs_occurred_on on state_logs(occurred_on);
create index if not exists idx_state_logs_status on state_logs(status);

-- Optional write-side safety key; enforce uniqueness when provided.
create unique index if not exists uq_state_logs_idempotency_key
  on state_logs(idempotency_key)
  where idempotency_key is not null and length(idempotency_key) > 0;





















