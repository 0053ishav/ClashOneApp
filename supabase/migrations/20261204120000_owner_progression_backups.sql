create table public.owner_progression_backups (
  owner_user_id text not null default private.current_clerk_user_id(),
  state_schema_version integer not null check (state_schema_version > 0),
  revision bigint not null default 1 check (revision > 0),
  state jsonb not null,
  client_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint owner_progression_backups_pkey primary key (owner_user_id),
  constraint owner_progression_backups_owner_nonempty check (length(owner_user_id) > 0)
);

create or replace function private.set_owner_backup_revision()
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

create trigger owner_progression_backups_set_revision
before insert or update on public.owner_progression_backups
for each row execute function private.set_owner_backup_revision();

alter table public.owner_progression_backups enable row level security;
alter table public.owner_progression_backups force row level security;

revoke all on public.owner_progression_backups from anon, authenticated;
grant select, insert, update, delete on public.owner_progression_backups to authenticated;

create policy "clerk users manage their owner progression backup"
on public.owner_progression_backups
for all
to authenticated
using (owner_user_id = (select private.current_clerk_user_id()))
with check (owner_user_id = (select private.current_clerk_user_id()));

comment on table public.owner_progression_backups is
  'One versioned backup per authenticated Clerk owner. The JSONB payload contains all linked villages and their progression; player tags are nested data, never authorization keys.';
comment on column public.owner_progression_backups.revision is
  'Server-managed owner-wide monotonic revision. Every village mutation advances the same backup revision.';
