-- Lounge catering (replaces Foodics): terminals, lounges, zones, tables, shifts per zone,
-- check-ins, waiter requests, routing alerts, pushed integration events and Foodics id mapping.

-- ---------- reference data ----------
create table public.terminals (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name_ar text not null, name_en text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.lounges (
  id uuid primary key default gen_random_uuid(),
  terminal_id uuid not null references public.terminals(id),
  code text not null unique,
  name_ar text not null, name_en text not null,
  crm_lounge_id text unique,                       -- CRM lounge mapping
  provider text not null default 'new' check (provider in ('new','foodics')),  -- per-lounge cut-over switch
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.zones (
  id uuid primary key default gen_random_uuid(),
  lounge_id uuid not null references public.lounges(id),
  name_ar text not null, name_en text not null,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.zones(id),
  label text not null,
  seats int not null default 4,
  code text not null unique default lower(substr(md5(gen_random_uuid()::text), 1, 8)),  -- NFC / QR code
  code_issued_at timestamptz not null default now(),
  foodics_id text unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.terminal_admins (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  terminal_id uuid not null references public.terminals(id) on delete cascade,
  primary key (profile_id, terminal_id)
);

create table public.shift_zones (
  shift_id uuid not null references public.shifts(id) on delete cascade,
  zone_id uuid not null references public.zones(id),
  primary key (shift_id, zone_id)
);

-- ---------- guests / contacts ----------
alter table public.clients
  add column if not exists fr_number text unique,
  add column if not exists is_member boolean not null default false,
  add column if not exists member_tier text;

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id),
  lounge_id uuid not null references public.lounges(id),
  flight text,
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz
);
create unique index checkins_one_open on public.checkins(client_id) where checked_out_at is null;

create table public.guest_otps (
  id uuid primary key default gen_random_uuid(),
  phone text not null, code text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '5 minutes',
  consumed boolean not null default false
);

create table public.guest_sessions (
  token uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id),
  table_id uuid not null references public.dining_tables(id),
  verified_by text not null default 'otp',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '8 hours'
);

-- ---------- orders & waiter requests ----------
alter table public.orders
  add column if not exists lounge_id uuid references public.lounges(id),
  add column if not exists zone_id uuid references public.zones(id),
  add column if not exists table_id uuid references public.dining_tables(id),
  add column if not exists source text,
  add column if not exists assigned_to uuid references public.profiles(id),
  add column if not exists accepted_at timestamptz,
  add column if not exists escalated_at timestamptz,
  add column if not exists decline_reason text,
  add column if not exists guest_verified_by text,
  add column if not exists foodics_id text unique;
create index if not exists orders_lounge_open on public.orders(lounge_id, status);

alter table public.menu_items add column if not exists calories int;

alter table public.notifications
  add column if not exists title_en text,
  add column if not exists body_en text,
  add column if not exists kind text;

create type public.wr_status as enum ('requested','accepted','completed','cancelled');

create table public.waiter_requests (
  id uuid primary key default gen_random_uuid(),
  number text not null,
  lounge_id uuid not null references public.lounges(id),
  zone_id uuid not null references public.zones(id),
  table_id uuid not null references public.dining_tables(id),
  client_id uuid references public.clients(id),
  customer_id uuid references public.profiles(id),
  source text not null default 'app',
  status public.wr_status not null default 'requested',
  routed_to text not null default 'zone',
  accepted_by uuid references public.profiles(id),
  accepted_at timestamptz, completed_at timestamptz, cancelled_at timestamptz,
  reminded_at timestamptz, escalated_at timestamptz,
  foodics_id text unique,
  created_at timestamptz not null default now()
);
create unique index wr_one_active_per_contact on public.waiter_requests(client_id) where status in ('requested','accepted');

insert into public.doc_counters(doc, prefix, last_value) values ('waiter_request', 'WR-', 3000) on conflict do nothing;

create table public.request_alerts (
  id bigserial primary key,
  kind text not null check (kind in ('order','waiter_request')),
  ref_id uuid not null,
  profile_id uuid not null references public.profiles(id),
  reason text not null check (reason in ('new','reminder','escalation','no_waiter','handover')),
  sent_at timestamptz not null default now(),
  accepted_at timestamptz
);
create index request_alerts_ref on public.request_alerts(kind, ref_id);

-- ---------- integration with ALTANFEETHI ----------
create table public.integration_events (
  id bigserial primary key,
  event_key text not null unique,            -- idempotency key: entity:id:status
  entity text not null, entity_id uuid not null,
  status text not null, payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  delivered_at timestamptz, attempts int not null default 0,
  last_error text, duplicates int not null default 0
);

-- ALTANFEETHI / CRM side of the push (ntw_externalbooking type 14, ntw_waiterrequest)
create table public.crm_records (
  entity_id uuid primary key,
  entity text not null,
  crm_entity text not null,
  reference text, contact_id uuid,
  crm_status text not null, status_rank int not null,
  applied_events int not null default 0, ignored_events int not null default 0,
  updated_at timestamptz not null default now()
);

create table public.id_mappings (
  entity text not null check (entity in ('lounge','table','product','order','waiter_request')),
  foodics_id text not null,
  new_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (entity, foodics_id)
);

alter table public.settings
  add column if not exists order_escalate_min int not null default 45,
  add column if not exists waiter_reminder_min int not null default 2,
  add column if not exists waiter_escalate_min int not null default 5,
  add column if not exists menu_cache_seconds int not null default 60,
  add column if not exists integration_down boolean not null default false;

-- ---------- helpers ----------
create or replace function public.terminal_of_lounge(l uuid) returns uuid language sql stable security definer set search_path = '' as
$$ select terminal_id from public.lounges where id = l $$;
create or replace function public.terminal_of_zone(z uuid) returns uuid language sql stable security definer set search_path = '' as
$$ select l.terminal_id from public.zones zz join public.lounges l on l.id = zz.lounge_id where zz.id = z $$;

create or replace function public.can_manage_terminal(t uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'admin'
     or (p.role = 'manager' and exists (select 1 from public.terminal_admins ta where ta.profile_id = p.id and ta.terminal_id = t))
     from public.profiles p where p.id = auth.uid() and p.active), false)
$$;

-- staff may read; a terminal-scoped catering admin (manager) only sees their own terminals
create or replace function public.can_see_terminal(t uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() and (public.my_role() <> 'manager' or public.can_manage_terminal(t))
$$;

create or replace function public.my_terminals() returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.terminals t where public.can_manage_terminal(t.id)
$$;

-- ---------- RLS ----------
alter table public.terminals enable row level security;
alter table public.lounges enable row level security;
alter table public.zones enable row level security;
alter table public.dining_tables enable row level security;
alter table public.terminal_admins enable row level security;
alter table public.shift_zones enable row level security;
alter table public.checkins enable row level security;
alter table public.guest_otps enable row level security;
alter table public.guest_sessions enable row level security;
alter table public.waiter_requests enable row level security;
alter table public.request_alerts enable row level security;
alter table public.integration_events enable row level security;
alter table public.crm_records enable row level security;
alter table public.id_mappings enable row level security;

create policy term_read on public.terminals for select using ((select public.can_see_terminal(id)));
create policy term_ins on public.terminals for insert with check ((select public.my_role()) = 'admin');
create policy term_upd on public.terminals for update using ((select public.can_manage_terminal(id))) with check ((select public.can_manage_terminal(id)));

create policy lounge_read on public.lounges for select using ((select public.can_see_terminal(terminal_id)));
create policy lounge_write on public.lounges for all using ((select public.can_manage_terminal(terminal_id))) with check ((select public.can_manage_terminal(terminal_id)));

create policy zone_read on public.zones for select using ((select public.can_see_terminal(public.terminal_of_lounge(lounge_id))));
create policy zone_write on public.zones for all using ((select public.can_manage_terminal(public.terminal_of_lounge(lounge_id)))) with check ((select public.can_manage_terminal(public.terminal_of_lounge(lounge_id))));

create policy table_read on public.dining_tables for select using ((select public.can_see_terminal(public.terminal_of_zone(zone_id))));
create policy table_write on public.dining_tables for all using ((select public.can_manage_terminal(public.terminal_of_zone(zone_id)))) with check ((select public.can_manage_terminal(public.terminal_of_zone(zone_id))));

create policy ta_read on public.terminal_admins for select using ((select public.is_staff()));
create policy ta_write on public.terminal_admins for all using ((select public.my_role()) = 'admin') with check ((select public.my_role()) = 'admin');

create policy sz_read on public.shift_zones for select using ((select public.is_staff()));
create policy sz_write on public.shift_zones for all using ((select public.can_manage_terminal(public.terminal_of_zone(zone_id)))) with check ((select public.can_manage_terminal(public.terminal_of_zone(zone_id))));

create policy ci_read on public.checkins for select using ((select public.is_staff()) or client_id in (select id from public.clients where profile_id = (select auth.uid())));
create policy ci_write on public.checkins for all using ((select public.can_manage_terminal(public.terminal_of_lounge(lounge_id)))) with check ((select public.can_manage_terminal(public.terminal_of_lounge(lounge_id))));

create policy wr_read on public.waiter_requests for select using ((select public.is_staff()) or customer_id = (select auth.uid()));
create policy ra_read on public.request_alerts for select using ((select public.is_manager()) or profile_id = (select auth.uid()));
create policy ie_read on public.integration_events for select using ((select public.is_manager()));
create policy crm_read on public.crm_records for select using ((select public.is_manager()));
create policy map_read on public.id_mappings for select using ((select public.is_manager()));
-- guest_otps / guest_sessions: no policies -> only reachable through SECURITY DEFINER functions

-- ---------- delete protection ----------
create or replace function public.guard_delete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'terminals' then
    raise exception 'terminal_deactivate_only';
  elsif tg_table_name = 'lounges' and exists (select 1 from public.zones where lounge_id = old.id) then
    raise exception 'lounge_has_zones';
  elsif tg_table_name = 'zones' and exists (select 1 from public.dining_tables where zone_id = old.id) then
    raise exception 'zone_has_tables';
  elsif tg_table_name = 'dining_tables' then
    if exists (select 1 from public.orders where table_id = old.id and status not in ('served','completed','cancelled')) then
      raise exception 'table_has_open_orders';
    end if;
    if exists (select 1 from public.orders where table_id = old.id) or exists (select 1 from public.waiter_requests where table_id = old.id) then
      raise exception 'table_has_history';
    end if;
  end if;
  return old;
end $$;
create trigger terminals_guard before delete on public.terminals for each row execute function public.guard_delete();
create trigger lounges_guard before delete on public.lounges for each row execute function public.guard_delete();
create trigger zones_guard before delete on public.zones for each row execute function public.guard_delete();
create trigger tables_guard before delete on public.dining_tables for each row execute function public.guard_delete();

-- ---------- audit (who, when, old and new value) ----------
create or replace function public.audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and o = n then return new; end if;
  insert into public.audit_log(actor, action, entity, entity_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name, nullif(coalesce(n, o)->>'id','')::uuid,
          jsonb_strip_nulls(jsonb_build_object('old', o, 'new', n)));
  return coalesce(new, old);
end $$;
create trigger terminals_audit after insert or update or delete on public.terminals for each row execute function public.audit_row();
create trigger lounges_audit after insert or update or delete on public.lounges for each row execute function public.audit_row();
create trigger zones_audit after insert or update or delete on public.zones for each row execute function public.audit_row();
create trigger tables_audit after insert or update or delete on public.dining_tables for each row execute function public.audit_row();
create trigger shifts_audit after insert or update or delete on public.shifts for each row execute function public.audit_row();
create trigger shift_zones_audit after insert or update or delete on public.shift_zones for each row execute function public.audit_row();
create trigger terminal_admins_audit after insert or update or delete on public.terminal_admins for each row execute function public.audit_row();
create trigger checkins_audit after insert or update or delete on public.checkins for each row execute function public.audit_row();

-- ---------- realtime ----------
alter publication supabase_realtime add table public.waiter_requests, public.request_alerts, public.integration_events, public.checkins, public.dining_tables, public.shift_zones;
create trigger profiles_audit after update on public.profiles for each row execute function public.audit_row();
