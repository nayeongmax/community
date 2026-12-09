create table if not exists public.loop_storage_backup (
  store_name text not null,
  object_key text not null,
  object_value jsonb not null,
  backed_up_at timestamptz not null default now(),
  primary key (store_name, object_key)
);

alter table public.loop_storage_backup enable row level security;
revoke all on public.loop_storage_backup from public, anon, authenticated;
grant select, insert, update on public.loop_storage_backup to service_role;
