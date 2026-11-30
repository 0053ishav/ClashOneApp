create schema if not exists private;

create or replace function private.current_clerk_user_id()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'sub', '')
$$;

create table public.player_accounts (
  owner_user_id text not null default private.current_clerk_user_id(),
  player_tag text not null,
  account_name text not null default '',
  display_color text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint player_accounts_owner_user_id_nonempty check (length(owner_user_id) > 0),
  constraint player_accounts_player_tag_format check (
    player_tag = upper(player_tag)
    and player_tag ~ '^#[A-Z0-9]{3,15}$'
  ),
  constraint player_accounts_pkey primary key (owner_user_id, player_tag)
);

create table public.progression_snapshots (
  owner_user_id text not null default private.current_clerk_user_id(),
  player_tag text not null,
  state_schema_version integer not null check (state_schema_version > 0),
  revision bigint not null default 1 check (revision > 0),
  state jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint progression_snapshots_pkey primary key (owner_user_id, player_tag),
  constraint progression_snapshots_account_fkey
    foreign key (owner_user_id, player_tag)
    references public.player_accounts (owner_user_id, player_tag)
    on delete cascade
);

create index player_accounts_updated_at_idx
  on public.player_accounts (owner_user_id, updated_at desc);

create index progression_snapshots_updated_at_idx
  on public.progression_snapshots (owner_user_id, updated_at desc);

create or replace function private.set_account_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.set_snapshot_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.revision := 1;
  else
    new.revision := old.revision + 1;
  end if;
  return new;
end;
$$;

create trigger player_accounts_set_updated_at
before update on public.player_accounts
for each row execute function private.set_account_updated_at();

create trigger progression_snapshots_set_revision
before insert or update on public.progression_snapshots
for each row execute function private.set_snapshot_revision();

alter table public.player_accounts enable row level security;
alter table public.player_accounts force row level security;
alter table public.progression_snapshots enable row level security;
alter table public.progression_snapshots force row level security;

revoke all on public.player_accounts from anon, authenticated;
revoke all on public.progression_snapshots from anon, authenticated;
grant select, insert, update, delete on public.player_accounts to authenticated;
grant select, insert, update, delete on public.progression_snapshots to authenticated;

create policy "clerk users manage their own player accounts"
on public.player_accounts
for all
to authenticated
using (owner_user_id = (select private.current_clerk_user_id()))
with check (owner_user_id = (select private.current_clerk_user_id()));

create policy "clerk users manage their own progression snapshots"
on public.progression_snapshots
for all
to authenticated
using (owner_user_id = (select private.current_clerk_user_id()))
with check (owner_user_id = (select private.current_clerk_user_id()));

comment on table public.player_accounts is
  'Private linked Clash of Clans accounts. Ownership is the Clerk JWT sub, not the player tag.';
comment on table public.progression_snapshots is
  'Versioned per-owner progression aggregate snapshots. Same player tag can exist under multiple Clerk users.';
comment on column public.progression_snapshots.revision is
  'Server-managed monotonic revision. Clients should compare the fetched revision before updates to detect conflicts.';
