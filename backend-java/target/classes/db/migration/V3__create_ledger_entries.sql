create table if not exists ledger_entries (
  id text primary key,
  entry_date timestamptz not null,
  trace_token text not null,
  trigger_event_id text not null,
  rule_version_id text not null,
  context_snapshot_id text null,
  account text not null,
  direction text not null,
  amount numeric(18,2) not null,
  description text null,
  status text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ledger_entries_trace_token on ledger_entries(trace_token);
create index if not exists idx_ledger_entries_trigger_event on ledger_entries(trigger_event_id);
create index if not exists idx_ledger_entries_account on ledger_entries(account);
create index if not exists idx_ledger_entries_entry_date on ledger_entries(entry_date);

alter table ledger_entries
  add constraint chk_ledger_entries_direction
  check (direction in ('DEBIT', 'CREDIT'));
