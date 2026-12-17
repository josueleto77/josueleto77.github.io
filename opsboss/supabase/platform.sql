-- Tasquill — platform admin permissions
-- Run once in the Supabase SQL editor (or with `supabase db push`). Safe to re-run.
--
-- What it does
--  * platform_admins: the only list of people who can create, open and delete companies.
--    Not readable or writable from the app; add rows only in the SQL editor (see README at the end).
--  * is_platform_admin(): SECURITY DEFINER, fixed search_path.
--  * Companies: INSERT/DELETE only for a platform admin; SELECT/UPDATE for the company's members
--    or a platform admin. Members may change only the company name; plan and billing columns stay
--    server-only. Hard delete only 30 days after a soft delete.
--  * "Open as admin": platform_sessions points a platform admin at one company at a time; every
--    company-scoped policy (records, members, invites, files, integrations…) then lets them in as owner.
--    This is how "members OR platform admin" applies to every company_id table, and every open/exit is logged.
--  * Soft delete (deleted_at) confirmed by typing the company name; purge after 30 days.
--  * platform_audit_log: who did what, readable only by platform admins.

-- 1. Platform admins -------------------------------------------------------------------------
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
-- no policies: nobody can read or write it through the API

-- carry over the existing super-admin list (opsboss_superadmins is kept only for history)
insert into public.platform_admins (user_id)
  select s.user_id from public.opsboss_superadmins s join auth.users u on u.id = s.user_id
  on conflict do nothing;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.platform_admins where user_id = (select auth.uid())) $$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- the old name now means the same thing
create or replace function opsboss_private.is_superadmin()
returns boolean language sql stable security definer set search_path = ''
as $$ select public.is_platform_admin() $$;

-- 2. Soft delete ------------------------------------------------------------------------------
alter table public.opsboss_companies add column if not exists deleted_at timestamptz;
alter table public.opsboss_companies add column if not exists deleted_by uuid references auth.users(id) on delete set null;

-- 3. Audit log --------------------------------------------------------------------------------
create table if not exists public.platform_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_email text,
  action text not null,
  company_id uuid,
  company_name text,
  details jsonb not null default '{}'::jsonb
);
create index if not exists platform_audit_log_company_idx on public.platform_audit_log (company_id, at desc);
alter table public.platform_audit_log enable row level security;
revoke all on public.platform_audit_log from anon, authenticated;
grant select on public.platform_audit_log to authenticated;
drop policy if exists platform_audit_log_select on public.platform_audit_log;
create policy platform_audit_log_select on public.platform_audit_log for select to authenticated
  using ((select public.is_platform_admin()));

create or replace function opsboss_private.platform_log(p_action text, p_company uuid, p_name text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = ''
as $$
  insert into public.platform_audit_log (actor, actor_email, action, company_id, company_name, details)
  values ((select auth.uid()), (select lower(email) from auth.users where id = (select auth.uid())), p_action, p_company, p_name, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function opsboss_private.platform_log(text, uuid, text, jsonb) from public, anon, authenticated;

-- 4. "Open as admin" sessions -----------------------------------------------------------------
create table if not exists public.platform_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid not null references public.opsboss_companies(id) on delete cascade,
  started_at timestamptz not null default now()
);
alter table public.platform_sessions enable row level security;
revoke all on public.platform_sessions from anon, authenticated;
-- no policies: only the RPCs below touch it

create or replace function opsboss_private.acting_company()
returns uuid language sql stable security definer set search_path = ''
as $$
  select s.company_id from public.platform_sessions s
  join public.opsboss_companies c on c.id = s.company_id and c.deleted_at is null
  where s.user_id = (select auth.uid()) and public.is_platform_admin()
$$;

-- the company the signed-in person is working in: the one they opened as platform admin, else their own
create or replace function opsboss_private.my_company()
returns uuid language sql stable security definer set search_path = ''
as $$
  select coalesce(opsboss_private.acting_company(),
    (select m.company_id from public.opsboss_members m join public.opsboss_companies c on c.id = m.company_id and c.deleted_at is null
     where m.user_id = (select auth.uid())))
$$;

create or replace function opsboss_private.opsboss_role()
returns text language sql stable security definer set search_path = ''
as $$
  select case when opsboss_private.acting_company() is not null then 'owner' else
    (select m.role from public.opsboss_members m
     join public.opsboss_companies c on c.id = m.company_id and c.status = 'active' and c.deleted_at is null
     where m.user_id = (select auth.uid())) end
$$;

create or replace function opsboss_private.my_perms()
returns text[] language sql stable security definer set search_path = ''
as $$
  select case when opsboss_private.acting_company() is not null then array['photos', 'calendar', 'projects']
    else (select coalesce(perms, array['photos', 'calendar', 'projects']) from public.opsboss_members where user_id = (select auth.uid())) end
$$;

-- 5. Companies: row level security ------------------------------------------------------------
revoke all on public.opsboss_companies from anon, authenticated;
grant select on public.opsboss_companies to authenticated;
grant insert (name) on public.opsboss_companies to authenticated;   -- RLS: platform admin only
grant update (name) on public.opsboss_companies to authenticated;   -- members may rename; billing stays server-only
grant delete on public.opsboss_companies to authenticated;          -- RLS: platform admin, 30 days after soft delete

drop policy if exists opsboss_companies_select on public.opsboss_companies;
create policy opsboss_companies_select on public.opsboss_companies for select to authenticated
  using ((id = (select opsboss_private.my_company()) and deleted_at is null) or (select public.is_platform_admin()));

drop policy if exists opsboss_companies_update on public.opsboss_companies;
create policy opsboss_companies_update on public.opsboss_companies for update to authenticated
  using ((id = (select opsboss_private.my_company()) and deleted_at is null and (select opsboss_private.opsboss_is_admin())) or (select public.is_platform_admin()))
  with check ((id = (select opsboss_private.my_company()) and deleted_at is null and (select opsboss_private.opsboss_is_admin())) or (select public.is_platform_admin()));

drop policy if exists opsboss_companies_insert on public.opsboss_companies;
create policy opsboss_companies_insert on public.opsboss_companies for insert to authenticated
  with check ((select public.is_platform_admin()));

drop policy if exists opsboss_companies_delete on public.opsboss_companies;
create policy opsboss_companies_delete on public.opsboss_companies for delete to authenticated
  using ((select public.is_platform_admin()) and not is_home and deleted_at is not null and deleted_at < now() - interval '30 days');

-- every insert, change or delete of a company is written to the audit log
create or replace function opsboss_private.companies_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_changes jsonb := '{}'::jsonb; k text;
begin
  if tg_op = 'INSERT' then perform opsboss_private.platform_log('company.create', new.id, new.name); return new; end if;
  if tg_op = 'DELETE' then perform opsboss_private.platform_log('company.purge', old.id, old.name); return old; end if;
  foreach k in array array['name', 'status', 'plan', 'billing_status', 'seat_limit', 'ai_quota', 'trial_ends_at', 'deleted_at'] loop
    if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(old) -> k, 'to', to_jsonb(new) -> k));
    end if;
  end loop;
  if v_changes <> '{}'::jsonb then
    perform opsboss_private.platform_log(case when old.deleted_at is null and new.deleted_at is not null then 'company.delete'
      when old.deleted_at is not null and new.deleted_at is null then 'company.restore' else 'company.update' end, new.id, new.name, v_changes);
  end if;
  return new;
end $$;
drop trigger if exists opsboss_companies_audit on public.opsboss_companies;
create trigger opsboss_companies_audit after insert or update or delete on public.opsboss_companies
  for each row execute function opsboss_private.companies_audit();

-- an invite to a deleted company can no longer be claimed
create or replace function public.opsboss_claim()
returns text language plpgsql security definer set search_path = public
as $$
declare v_user record; v_inv record;
begin
  if auth.uid() is null then return null; end if;
  if exists (select 1 from public.opsboss_members where user_id = auth.uid()) then return opsboss_private.opsboss_role(); end if;
  select id, email, email_confirmed_at, raw_user_meta_data into v_user from auth.users where id = auth.uid();
  if v_user.email is null or v_user.email_confirmed_at is null then return null; end if;
  select i.* into v_inv from public.opsboss_invites i join public.opsboss_companies c on c.id = i.company_id and c.deleted_at is null
    where lower(i.email) = lower(v_user.email) and (i.expires_at is null or i.expires_at > now()) order by i.created_at desc limit 1;
  if v_inv.email is null then return null; end if;
  insert into public.opsboss_members (company_id, user_id, email, name, role)
  values (v_inv.company_id, v_user.id, v_user.email, coalesce(v_user.raw_user_meta_data->>'name', split_part(v_user.email, '@', 1)), v_inv.role)
  on conflict (user_id) do nothing;
  delete from public.opsboss_invites where company_id = v_inv.company_id and email = v_inv.email;
  return opsboss_private.opsboss_role();
end $$;

-- 6. Platform RPCs ----------------------------------------------------------------------------
create or replace function public.platform_companies()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'home', c.is_home, 'status', c.status,
      'plan', c.plan, 'billingStatus', c.billing_status, 'createdAt', c.created_at, 'deletedAt', c.deleted_at,
      'purgeAfter', case when c.deleted_at is not null then c.deleted_at + interval '30 days' end,
      'users', (select count(*) from public.opsboss_members m where m.company_id = c.id),
      'owners', (select coalesce(jsonb_agg(jsonb_build_object('email', m.email, 'name', m.name)), '[]'::jsonb) from public.opsboss_members m where m.company_id = c.id and m.role = 'owner'))
    order by c.deleted_at nulls first, c.is_home desc, c.created_at desc) from public.opsboss_companies c), '[]'::jsonb);
end $$;

create or replace function public.platform_open_company(p_company uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v record;
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select id, name into v from public.opsboss_companies where id = p_company and deleted_at is null;
  if v.id is null then raise exception 'company not found'; end if;
  insert into public.platform_sessions (user_id, company_id) values ((select auth.uid()), v.id)
    on conflict (user_id) do update set company_id = excluded.company_id, started_at = now();
  perform opsboss_private.platform_log('company.open_as_admin', v.id, v.name);
  return jsonb_build_object('id', v.id, 'name', v.name);
end $$;

create or replace function public.platform_exit_company()
returns void language plpgsql security definer set search_path = ''
as $$
declare v record;
begin
  select s.company_id, c.name into v from public.platform_sessions s left join public.opsboss_companies c on c.id = s.company_id where s.user_id = (select auth.uid());
  delete from public.platform_sessions where user_id = (select auth.uid());
  if v.company_id is not null then perform opsboss_private.platform_log('company.exit_admin', v.company_id, v.name); end if;
end $$;

create or replace function public.platform_delete_company(p_company uuid, p_confirm_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v record;
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select id, name, is_home, deleted_at into v from public.opsboss_companies where id = p_company;
  if v.id is null then raise exception 'company not found'; end if;
  if v.is_home then raise exception 'the main company cannot be deleted'; end if;
  if v.deleted_at is not null then raise exception 'already deleted'; end if;
  if lower(trim(coalesce(p_confirm_name, ''))) <> lower(trim(v.name)) then raise exception 'type the company name exactly to confirm'; end if;
  -- suspended as well, so every existing status check (portal, payments, invites, webhooks) shuts it off too
  update public.opsboss_companies set deleted_at = now(), deleted_by = (select auth.uid()), status = 'suspended' where id = v.id;
  delete from public.platform_sessions where company_id = v.id;
end $$;

create or replace function public.platform_restore_company(p_company uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.opsboss_companies set deleted_at = null, deleted_by = null, status = 'active' where id = p_company and deleted_at is not null;
  if not found then raise exception 'company is not deleted'; end if;
end $$;

-- permanent delete, 30+ days after the soft delete; records, members, invites and keys go with it (ON DELETE CASCADE)
create or replace function public.platform_purge_company(p_company uuid, p_confirm_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v record;
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select id, name, is_home, deleted_at into v from public.opsboss_companies where id = p_company;
  if v.id is null then raise exception 'company not found'; end if;
  if v.is_home then raise exception 'the main company cannot be deleted'; end if;
  if v.deleted_at is null or v.deleted_at > now() - interval '30 days' then raise exception 'a company can be removed for good only 30 days after it was deleted'; end if;
  if lower(trim(coalesce(p_confirm_name, ''))) <> lower(trim(v.name)) then raise exception 'type the company name exactly to confirm'; end if;
  delete from public.opsboss_companies where id = v.id;
end $$;

create or replace function public.platform_audit(p_company uuid default null, p_limit int default 100)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(a) order by a.at desc) from (select * from public.platform_audit_log
    where p_company is null or company_id = p_company order by at desc limit least(greatest(coalesce(p_limit, 100), 1), 500)) a), '[]'::jsonb);
end $$;

revoke all on function public.platform_companies(), public.platform_open_company(uuid), public.platform_exit_company(),
  public.platform_delete_company(uuid, text), public.platform_restore_company(uuid), public.platform_purge_company(uuid, text),
  public.platform_audit(uuid, int) from public, anon;
grant execute on function public.platform_companies(), public.platform_open_company(uuid), public.platform_exit_company(),
  public.platform_delete_company(uuid, text), public.platform_restore_company(uuid), public.platform_purge_company(uuid, text),
  public.platform_audit(uuid, int) to authenticated;

-- 7. Tell the app who is a platform admin and which company they opened ----------------------
create or replace function public.opsboss_my_access()
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('role', opsboss_private.opsboss_role(), 'perms', to_jsonb(opsboss_private.my_perms()), 'techId', opsboss_private.my_tech_id(),
    'company', (select jsonb_build_object('id', c.id, 'name', c.name, 'home', c.is_home, 'status', c.status) from public.opsboss_companies c where c.id = opsboss_private.my_company()),
    'billing', case when opsboss_private.opsboss_role() is not null then opsboss_private.billing_json(opsboss_private.my_company()) end,
    'superadmin', public.is_platform_admin(),
    'platform', public.is_platform_admin(),
    'acting', (select jsonb_build_object('id', c.id, 'name', c.name) from public.opsboss_companies c where c.id = opsboss_private.acting_company()))
$$;

-- README — add yourself as platform admin (SQL editor, run as the database owner):
--   1. Find your user id:   select id, email from auth.users where email = '<your email>';
--   2. Add it:              insert into public.platform_admins (user_id) values ('<that id>') on conflict do nothing;
--   3. Sign out of Tasquill and back in. "Platform" appears in the menu.
-- To remove someone:        delete from public.platform_admins where user_id = '<id>';
