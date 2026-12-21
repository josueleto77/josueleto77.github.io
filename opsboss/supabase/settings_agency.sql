-- Tasquill — Part 1a: Settings, Business Profile, Users & permissions, profiles, Agency View.
-- 1. opsboss_role_perms: per-company module restrictions and grants per role (owner/admin write via RPC only).
-- 2. Records: 'profiles' collection (own profile; owner/admin; roles granted "profiles"), and
--    invoices / estimates hidden from a role when the company turned that module off.
-- 3. platform_company_profile(): the Tasquill team reads any company's Business Profile and users.
-- 4. Agency-only: integration keys, HighLevel token and webhook URLs are only for Tasquill platform admins.
-- Safe to run more than once.

-- New collection: user profiles.
alter table public.opsboss_records drop constraint if exists opsboss_records_coll_check;
alter table public.opsboss_records add constraint opsboss_records_coll_check check (coll = any (array['settings', 'customers', 'leads', 'estimates', 'jobs',
  'invoices', 'plans', 'permits', 'pricebook', 'techs', 'activity', 'workflows', 'tasks', 'pos', 'bills', 'ledger', 'exceptions', 'runs', 'alerts', 'appts',
  'tickets', 'warranties', 'comp', 'enrollments', 'portals', 'compdocs', 'cwos', 'profiles']));

create table if not exists public.opsboss_role_perms (
  company_id uuid not null references public.opsboss_companies(id) on delete cascade,
  role text not null,
  deny text[] not null default '{}',
  grants text[] not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (company_id, role)
);
alter table public.opsboss_role_perms enable row level security;
drop policy if exists opsboss_role_perms_select on public.opsboss_role_perms;
create policy opsboss_role_perms_select on public.opsboss_role_perms for select to authenticated
  using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_member()));
revoke insert, update, delete on public.opsboss_role_perms from anon, authenticated;
grant select on public.opsboss_role_perms to authenticated;

create or replace function opsboss_private.role_denies(p_cid uuid, p_role text, p_mod text)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select p_mod = any(rp.deny) from public.opsboss_role_perms rp where rp.company_id = p_cid and rp.role = p_role), false)
$$;
create or replace function opsboss_private.role_grants(p_cid uuid, p_role text, p_grant text)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select p_grant = any(rp.grants) from public.opsboss_role_perms rp where rp.company_id = p_cid and rp.role = p_role), false)
$$;

-- Owner and admin set module restrictions; only the owner can grant "profiles" (see every user's profile).
create or replace function public.opsboss_role_perms_set(p_role text, p_deny text[], p_grants text[])
returns jsonb language plpgsql security definer set search_path to '' as $$
declare cid uuid := opsboss_private.my_company(); me text := opsboss_private.opsboss_role(); old text[]; d text[]; g text[];
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_role is null or p_role = 'owner' or p_role !~ '^[a-z_]{2,30}$' then raise exception 'this role cannot be changed'; end if;
  if p_role = 'admin' and me <> 'owner' then raise exception 'only the owner can change admin permissions' using errcode = '42501'; end if;
  select coalesce(array_agg(distinct x order by x), '{}') into d from unnest(coalesce(p_deny, '{}')) x where x ~ '^[a-z_]{2,30}$';
  select coalesce(array_agg(distinct x order by x), '{}') into g from unnest(coalesce(p_grants, '{}')) x where x in ('profiles');
  select grants into old from public.opsboss_role_perms where company_id = cid and role = p_role;
  if g is distinct from coalesce(old, '{}') and me <> 'owner' and not public.is_platform_admin() then
    raise exception 'only the owner can give access to user profiles' using errcode = '42501'; end if;
  insert into public.opsboss_role_perms (company_id, role, deny, grants, updated_at, updated_by) values (cid, p_role, d, g, now(), (select auth.uid()))
    on conflict (company_id, role) do update set deny = excluded.deny, grants = excluded.grants, updated_at = now(), updated_by = excluded.updated_by;
  insert into public.opsboss_audit (user_id, email, role, coll, record_id, label, field, old_value, new_value, company_id)
    values ((select auth.uid()), opsboss_private.my_email(), me, 'roleperms', p_role, 'Role permissions', 'deny/grants', null,
      array_to_string(d, ',') || ' | ' || array_to_string(g, ','), cid);
  return jsonb_build_object('role', p_role, 'deny', d, 'grants', g);
end $$;
revoke all on function public.opsboss_role_perms_set(text, text[], text[]) from public, anon;
grant execute on function public.opsboss_role_perms_set(text, text[], text[]) to authenticated;

create or replace function opsboss_private.can_read_as(p_cid uuid, p_coll text, p_id text, p_data jsonb, p_role text, p_my uuid)
 returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
  if p_coll = 'profiles' then return p_id = (select auth.uid())::text or r in ('owner', 'admin') or opsboss_private.role_grants(p_cid, r, 'profiles'); end if;
  if p_coll in ('invoices', 'estimates') and r <> 'owner' and opsboss_private.role_denies(p_cid, r, p_coll) then return false; end if;
  if p_coll in ('comp', 'ledger') or (p_coll = 'settings' and p_id = 'private') then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll in ('pos', 'bills', 'exceptions') then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'); end if;
  if p_coll = 'cwos' then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing', 'office') or (r = 'sub' and p_data->>'contractorId' = opsboss_private.my_tech_id()); end if;
  if p_coll = 'wfevents' then return false; end if;
  if p_coll = 'payplans' then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager') or (r in ('tech', 'sub') and p_data->>'techId' = opsboss_private.my_tech_id()); end if;
  if p_coll = 'compdocs' then return r in ('owner', 'admin', 'ops', 'ops_manager', 'office', 'finance') or (r in ('tech', 'sub') and p_data->>'techId' = opsboss_private.my_tech_id()); end if;
  if p_coll = 'runs' and r not in ('sales', 'sub', 'tech') then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing') or lower(coalesce(p_data->>'by', '')) = opsboss_private.my_email(); end if;
  if r = 'sales' then return opsboss_private.sales_can(p_coll, p_id, p_data, false); end if;
  if r in ('sales_manager', 'marketing') then return p_coll not in ('invoices'); end if;
  if r = 'scheduler' then return p_coll not in ('invoices', 'estimates'); end if;
  if r not in ('sub', 'tech') then return true; end if;
  if p_coll in ('settings', 'techs') then return true; end if;
  t := opsboss_private.my_tech_id();
  if t is null then return false; end if;
  return case p_coll
    when 'jobs' then coalesce(p_data->'techIds' ? t, false)
    when 'customers' then exists (select 1 from public.opsboss_records j where j.company_id = p_cid and j.coll = 'jobs' and j.data->>'customerId' = p_id and j.data->'techIds' ? t)
    when 'tasks' then coalesce(p_data->>'assignee' = t, false) or (p_data->'link'->>'kind' = 'job' and p_data->'link'->>'id' in (select opsboss_private.sub_jobs()))
    when 'permits' then p_data->>'jobId' in (select opsboss_private.sub_jobs())
    when 'warranties' then p_data->>'jobId' in (select opsboss_private.sub_jobs())
    when 'tickets' then coalesce(p_data->>'assignee' = t, false)
    else false end;
end $function$;

create or replace function opsboss_private.can_write_as(p_cid uuid, p_coll text, p_id text, p_data jsonb, p_role text, p_my uuid)
 returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
  if not opsboss_private.company_writable(p_cid) then return false; end if;
  if p_coll = 'profiles' then return p_id = (select auth.uid())::text or r in ('owner', 'admin'); end if;
  if p_coll in ('invoices', 'estimates') and r <> 'owner' and opsboss_private.role_denies(p_cid, r, p_coll) then return false; end if;
  if p_coll in ('comp', 'ledger') or (p_coll = 'settings' and p_id = 'private') then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll in ('pos', 'bills', 'exceptions') then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'); end if;
  if p_coll = 'cwos' then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing', 'office'); end if;
  if p_coll = 'wfevents' then return false; end if;
  if p_coll = 'payplans' then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll = 'compdocs' then return r in ('owner', 'admin', 'ops', 'ops_manager', 'office', 'finance') or (r in ('tech', 'sub') and p_data->>'techId' = opsboss_private.my_tech_id() and coalesce(p_data->>'status', 'pending') = 'pending'); end if;
  if r = 'sales' then return opsboss_private.sales_can(p_coll, p_id, p_data, true); end if;
  if r = 'sales_manager' then return p_coll not in ('invoices', 'techs', 'pricebook'); end if;
  if r = 'marketing' then return p_coll in ('leads', 'customers', 'tasks', 'activity', 'alerts', 'runs', 'enrollments', 'appts', 'workflows', 'settings'); end if;
  if r = 'scheduler' then return p_coll in ('jobs', 'appts', 'tasks', 'customers', 'activity', 'alerts', 'runs', 'enrollments', 'permits', 'tickets', 'warranties', 'settings'); end if;
  if r not in ('sub', 'tech') then return true; end if;
  if p_coll in ('activity', 'runs', 'alerts', 'settings', 'enrollments') then return true; end if;
  t := opsboss_private.my_tech_id();
  if t is null then return false; end if;
  return case p_coll
    when 'jobs' then coalesce(p_data->'techIds' ? t, false)
    when 'customers' then exists (select 1 from public.opsboss_records j where j.company_id = p_cid and j.coll = 'jobs' and j.data->>'customerId' = p_id and j.data->'techIds' ? t)
    when 'tasks' then coalesce(p_data->>'assignee' = t, false) or (p_data->'link'->>'kind' = 'job' and p_data->'link'->>'id' in (select opsboss_private.sub_jobs()))
    when 'warranties' then p_data->>'jobId' in (select opsboss_private.sub_jobs())
    when 'tickets' then coalesce(p_data->>'assignee' = t, false)
    else false end;
end $function$;

-- Tasquill team: read one company's Business Profile and its users (logged in the platform audit log).
create or replace function public.platform_company_profile(p_company uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c record; s jsonb;
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select id, name, status, plan, created_at into c from public.opsboss_companies where id = p_company;
  if c.id is null then raise exception 'company not found'; end if;
  select data into s from public.opsboss_records where company_id = p_company and coll = 'settings' and id = 'main';
  perform opsboss_private.platform_log('company.view_profile', c.id, c.name);
  return jsonb_build_object('id', c.id, 'name', c.name, 'status', c.status, 'plan', c.plan, 'createdAt', c.created_at,
    'profile', coalesce(s, '{}'::jsonb) - 'counters' - 'photoReqs' - 'wfTemplates',
    'users', coalesce((select jsonb_agg(jsonb_build_object('userId', m.user_id, 'email', m.email, 'name', m.name, 'role', m.role, 'since', m.created_at,
        'profile', (select r.data from public.opsboss_records r where r.company_id = p_company and r.coll = 'profiles' and r.id = m.user_id::text)) order by m.created_at)
      from public.opsboss_members m where m.company_id = p_company), '[]'::jsonb));
end $$;
revoke all on function public.platform_company_profile(uuid) from public, anon;
grant execute on function public.platform_company_profile(uuid) to authenticated;

-- Agency only: keys and the HighLevel connection are managed by the Tasquill team.
create or replace function public.opsboss_keys_status()
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare cid uuid := opsboss_private.my_company(); s jsonb; h jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Managed by the Tasquill team' using errcode = '42501'; end if;
  select value into s from public.opsboss_integrations where company_id = cid and key = 'stripe';
  select value into h from public.opsboss_integrations where company_id = cid and key = 'hubspot';
  return jsonb_build_object('company', cid, 'home', cid = opsboss_private.home_company(),
    'stripe', jsonb_build_object('secretKey', case when coalesce(s->>'secretKey', '') <> '' then '…' || right(s->>'secretKey', 4) end,
      'webhookSecret', case when coalesce(s->>'webhookSecret', '') <> '' then '…' || right(s->>'webhookSecret', 4) end),
    'hubspot', jsonb_build_object('token', case when coalesce(h->>'token', '') <> '' then '…' || right(h->>'token', 4) end));
end $function$;

create or replace function public.opsboss_keys_save(p_kind text, p_field text, p_value text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare cid uuid := opsboss_private.my_company(); v jsonb; x text := nullif(trim(coalesce(p_value, '')), '');
begin
  if not public.is_platform_admin() or not opsboss_private.opsboss_is_member() then raise exception 'Managed by the Tasquill team' using errcode = '42501'; end if;
  if not ((p_kind = 'stripe' and p_field in ('secretKey', 'webhookSecret')) or (p_kind = 'hubspot' and p_field = 'token')) then raise exception 'bad field'; end if;
  if x is not null and (length(x) > 300 or x ~ '\s') then raise exception 'invalid key'; end if;
  if p_field = 'secretKey' and x is not null and x !~ '^(sk|rk)_(live|test)_' then raise exception 'Stripe secret keys start with sk_live_, sk_test_, rk_live_ or rk_test_'; end if;
  if p_field = 'webhookSecret' and x is not null and x !~ '^whsec_' then raise exception 'Stripe webhook signing secrets start with whsec_'; end if;
  select value into v from public.opsboss_integrations where company_id = cid and key = p_kind;
  v := coalesce(v, '{}'::jsonb);
  v := case when x is null then v - p_field else v || jsonb_build_object(p_field, x) end;
  insert into public.opsboss_integrations (company_id, key, value, updated_at, updated_by) values (cid, p_kind, v, now(), auth.uid())
    on conflict (company_id, key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  return public.opsboss_keys_status();
end $function$;

create or replace function public.opsboss_ghl_save(p_token text, p_location text, p_auto boolean)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v jsonb; cid uuid := opsboss_private.my_company();
begin
  if not public.is_platform_admin() or not opsboss_private.opsboss_is_member() then raise exception 'Managed by the Tasquill team' using errcode = '42501'; end if;
  select value into v from public.opsboss_integrations where company_id = cid and key = 'ghl';
  v := coalesce(v, '{}'::jsonb);
  if nullif(trim(coalesce(p_token, '')), '') is not null then v := v || jsonb_build_object('token', trim(p_token)); end if;
  if nullif(trim(coalesce(p_location, '')), '') is not null then v := v || jsonb_build_object('locationId', trim(p_location)); end if;
  if p_auto is not null then v := v || jsonb_build_object('autoSend', p_auto); end if;
  if coalesce(v->>'webhookKey', '') = '' then v := v || jsonb_build_object('webhookKey', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')); end if;
  insert into public.opsboss_integrations (company_id, key, value, updated_at, updated_by) values (cid, 'ghl', v, now(), auth.uid())
    on conflict (company_id, key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  return public.opsboss_ghl_config();
end $function$;

create or replace function public.opsboss_ghl_config()
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v jsonb; agency boolean;
begin
  if not opsboss_private.opsboss_is_member() then raise exception 'not allowed'; end if;
  agency := public.is_platform_admin();
  select value into v from public.opsboss_integrations where company_id = opsboss_private.my_company() and key = 'ghl';
  return jsonb_build_object(
    'connected', coalesce(v->>'token', '') <> '',
    'locationId', v->>'locationId',
    'autoSend', coalesce((v->>'autoSend')::boolean, false),
    'webhookKey', case when agency then v->>'webhookKey' else null end,
    'tokenHint', case when agency and coalesce(v->>'token', '') <> '' then '…' || right(v->>'token', 4) else null end);
end $function$;
