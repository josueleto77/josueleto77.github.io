-- Tasquill — multi-empresa.
-- Cada empresa tiene sus propios registros, usuarios, invitaciones, integraciones, archivos y links del portal.
-- Nexis Power queda como la empresa principal (is_home): todos los datos existentes se le asignan
-- y sus archivos con rutas antiguas (sin prefijo de empresa) siguen funcionando.
-- Un usuario pertenece a una sola empresa. Los super-admins (tabla opsboss_superadmins) crean empresas
-- y pueden suspenderlas; no ven los datos de otras empresas.

-- ── 1. Empresas y super-admins ──
create table if not exists public.opsboss_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  is_home boolean not null default false,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create unique index if not exists opsboss_companies_home on public.opsboss_companies (is_home) where is_home;
create index if not exists opsboss_companies_created_by_idx on public.opsboss_companies (created_by);
alter table public.opsboss_companies enable row level security;

create table if not exists public.opsboss_superadmins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.opsboss_superadmins enable row level security;

insert into public.opsboss_companies (name, is_home)
  select coalesce((select data->>'company' from public.opsboss_records where coll = 'settings' and id = 'main'), 'Nexis Power'), true
  where not exists (select 1 from public.opsboss_companies where is_home);
-- Los dueños actuales de la empresa principal son super-admins.
insert into public.opsboss_superadmins (user_id) select user_id from public.opsboss_members where role = 'owner' on conflict do nothing;

create or replace function opsboss_private.home_company() returns uuid language sql stable security definer set search_path = public
as $$ select id from public.opsboss_companies where is_home $$;

create or replace function opsboss_private.is_superadmin() returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.opsboss_superadmins where user_id = auth.uid()) $$;

-- ── 2. company_id en todas las tablas ──
do $$
declare h uuid := opsboss_private.home_company(); t text;
begin
  foreach t in array array['opsboss_records', 'opsboss_members', 'opsboss_invites', 'opsboss_integrations', 'opsboss_locks', 'opsboss_portal_links', 'opsboss_portal_events', 'opsboss_audit'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = 'company_id') then
      execute format('alter table public.%I add column company_id uuid', t);
      execute format('update public.%I set company_id = %L', t, h);
      execute format('alter table public.%I alter column company_id set not null', t);
      execute format('alter table public.%I add constraint %I foreign key (company_id) references public.opsboss_companies(id) on delete cascade', t, t || '_company_fkey');
    end if;
  end loop;
end $$;
create or replace function opsboss_private.my_company() returns uuid language sql stable security definer set search_path = public
as $$ select company_id from public.opsboss_members where user_id = auth.uid() $$;

-- Lo que escribe un usuario queda en su empresa; el service role debe indicarla siempre (si no, falla el NOT NULL).
alter table public.opsboss_records alter column company_id set default opsboss_private.my_company();
alter table public.opsboss_members alter column company_id drop default;
alter table public.opsboss_invites alter column company_id set default opsboss_private.my_company();
alter table public.opsboss_integrations alter column company_id set default opsboss_private.my_company();
alter table public.opsboss_locks alter column company_id set default opsboss_private.my_company();

alter table public.opsboss_records drop constraint opsboss_records_pkey, add primary key (company_id, coll, id);
alter table public.opsboss_integrations drop constraint opsboss_integrations_pkey, add primary key (company_id, key);
alter table public.opsboss_invites drop constraint opsboss_invites_pkey, add primary key (company_id, email);
alter table public.opsboss_locks drop constraint opsboss_locks_pkey, add primary key (company_id, key);
create index if not exists opsboss_records_coll_idx on public.opsboss_records (company_id, coll);
create index if not exists opsboss_members_company_idx on public.opsboss_members (company_id);
create index if not exists opsboss_invites_email_idx on public.opsboss_invites (email);
create index if not exists opsboss_portal_links_company_idx on public.opsboss_portal_links (company_id);
create index if not exists opsboss_portal_events_company_idx on public.opsboss_portal_events (company_id);
create index if not exists opsboss_audit_company_idx on public.opsboss_audit (company_id, at desc);

-- ── 3. Identidad del usuario: rol solo si su empresa está activa ──
create or replace function opsboss_private.opsboss_role() returns text language sql stable security definer set search_path = public
as $$ select m.role from public.opsboss_members m join public.opsboss_companies c on c.id = m.company_id and c.status = 'active' where m.user_id = auth.uid() $$;

create or replace function opsboss_private.opsboss_is_admin() returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(opsboss_private.opsboss_role() in ('owner', 'admin'), false) $$;

create or replace function opsboss_private.opsboss_is_member() returns boolean language sql stable security definer set search_path = public
as $$ select opsboss_private.opsboss_role() is not null $$;

create or replace function opsboss_private.my_tech_id() returns text language sql stable security definer set search_path = public
as $$ select id from public.opsboss_records where company_id = opsboss_private.my_company() and coll = 'techs' and opsboss_private.my_email() <> '' and lower(data->>'email') = opsboss_private.my_email() limit 1 $$;

create or replace function opsboss_private.sub_jobs() returns setof text language sql stable security definer set search_path = public
as $$ select id from public.opsboss_records where company_id = opsboss_private.my_company() and coll = 'jobs' and data->'techIds' ? opsboss_private.my_tech_id() $$;

create or replace function opsboss_private.sales_scope() returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare key text := 'opsboss.scope_u' || replace(coalesce(auth.uid()::text, 'x'), '-', ''); c text := current_setting(key, true);
  t text := opsboss_private.my_tech_id(); me text := opsboss_private.my_email(); cid uuid := opsboss_private.my_company(); v_leads jsonb; v_cust jsonb; v_jobs jsonb; v jsonb;
begin
  if c is not null and c <> '' then return c::jsonb; end if;
  select coalesce(jsonb_agg(id), '[]') into v_leads from public.opsboss_records
    where company_id = cid and coll = 'leads' and ((t is not null and data->>'owner' = t) or (me <> '' and lower(data->>'createdBy') = me));
  select coalesce(jsonb_agg(distinct x), '[]') into v_cust from (
    select data->>'customerId' x from public.opsboss_records where company_id = cid and coll = 'leads' and v_leads ? id
    union select id from public.opsboss_records where company_id = cid and coll = 'customers' and me <> '' and lower(data->>'createdBy') = me
    union select data->>'customerId' from public.opsboss_records where company_id = cid and coll = 'jobs' and t is not null and data->>'salesRepId' = t) s where x is not null;
  select coalesce(jsonb_agg(id), '[]') into v_jobs from public.opsboss_records
    where company_id = cid and coll = 'jobs' and ((t is not null and data->>'salesRepId' = t) or v_cust ? (data->>'customerId') or v_leads ? coalesce(data->>'leadId', ''));
  v := jsonb_build_object('leads', v_leads, 'customers', v_cust, 'jobs', v_jobs);
  perform set_config(key, v::text, true);
  return v;
end $$;

-- ── 4. Permisos de registros: misma empresa + reglas de rol de siempre ──
create or replace function opsboss_private.can_read(p_cid uuid, p_coll text, p_id text, p_data jsonb) returns boolean language plpgsql stable security definer set search_path = public
as $$
declare r text := opsboss_private.opsboss_role(); t text;
begin
  if r is null or p_cid is distinct from opsboss_private.my_company() then return false; end if;
  if p_coll in ('comp', 'ledger') or (p_coll = 'settings' and p_id = 'private') then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll in ('pos', 'bills', 'exceptions') then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'); end if;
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
end $$;

create or replace function opsboss_private.can_write(p_cid uuid, p_coll text, p_id text, p_data jsonb) returns boolean language plpgsql stable security definer set search_path = public
as $$
declare r text := opsboss_private.opsboss_role(); t text;
begin
  if r is null or p_cid is distinct from opsboss_private.my_company() then return false; end if;
  if p_coll in ('comp', 'ledger') or (p_coll = 'settings' and p_id = 'private') then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll in ('pos', 'bills', 'exceptions') then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'); end if;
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
end $$;

drop policy if exists opsboss_records_select on public.opsboss_records;
drop policy if exists opsboss_records_insert on public.opsboss_records;
drop policy if exists opsboss_records_update on public.opsboss_records;
drop policy if exists opsboss_records_delete on public.opsboss_records;
create policy opsboss_records_select on public.opsboss_records for select using (opsboss_private.can_read(company_id, coll, id, data));
create policy opsboss_records_insert on public.opsboss_records for insert with check (opsboss_private.can_write(company_id, coll, id, data));
create policy opsboss_records_update on public.opsboss_records for update using (opsboss_private.can_read(company_id, coll, id, data)) with check (opsboss_private.can_write(company_id, coll, id, data));
create policy opsboss_records_delete on public.opsboss_records for delete using (opsboss_private.can_write(company_id, coll, id, data));
drop function if exists opsboss_private.can_read(text, text, jsonb);
drop function if exists opsboss_private.can_write(text, text, jsonb);

-- Equipo, invitaciones, auditoría y portal: solo los de mi empresa.
drop policy if exists opsboss_members_select on public.opsboss_members;
drop policy if exists opsboss_members_update on public.opsboss_members;
drop policy if exists opsboss_members_delete on public.opsboss_members;
create policy opsboss_members_select on public.opsboss_members for select using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_member()));
create policy opsboss_members_update on public.opsboss_members for update
  using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_admin()) and (role <> 'owner' or (select opsboss_private.opsboss_role()) = 'owner'))
  with check (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_admin()) and (role <> 'owner' or (select opsboss_private.opsboss_role()) = 'owner'));
create policy opsboss_members_delete on public.opsboss_members for delete
  using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_admin()) and (role <> 'owner' or (select opsboss_private.opsboss_role()) = 'owner') and user_id <> (select auth.uid()));
drop policy if exists opsboss_invites_admin on public.opsboss_invites;
create policy opsboss_invites_admin on public.opsboss_invites for all
  using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_admin()))
  with check (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_admin()) and (role <> 'owner' or (select opsboss_private.opsboss_role()) = 'owner'));
drop policy if exists opsboss_audit_select on public.opsboss_audit;
create policy opsboss_audit_select on public.opsboss_audit for select using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_role()) in ('owner', 'admin', 'finance'));
drop policy if exists opsboss_portal_events_select on public.opsboss_portal_events;
create policy opsboss_portal_events_select on public.opsboss_portal_events for select using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_member()));
drop policy if exists opsboss_portal_links_select on public.opsboss_portal_links;
drop policy if exists opsboss_portal_links_update on public.opsboss_portal_links;
create policy opsboss_portal_links_select on public.opsboss_portal_links for select using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_member()));
create policy opsboss_portal_links_update on public.opsboss_portal_links for update
  using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_member()))
  with check (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_member()));
drop policy if exists opsboss_companies_select on public.opsboss_companies;
create policy opsboss_companies_select on public.opsboss_companies for select using (id = (select opsboss_private.my_company()) or (select opsboss_private.is_superadmin()));
drop policy if exists opsboss_superadmins_select on public.opsboss_superadmins;
create policy opsboss_superadmins_select on public.opsboss_superadmins for select using (user_id = (select auth.uid()));

-- ── 5. Archivos: rutas nuevas "<empresa>/<carpeta>/…"; las rutas sin prefijo son de la empresa principal ──
create or replace function opsboss_private.file_company(p_name text) returns uuid language sql stable security definer set search_path = public
as $$ select case when (storage.foldername(p_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then (storage.foldername(p_name))[1]::uuid else opsboss_private.home_company() end $$;

create or replace function opsboss_private.can_file(p_name text, p_write boolean) returns boolean language plpgsql stable security definer set search_path = public
as $$
declare r text := opsboss_private.opsboss_role(); f text[] := storage.foldername(p_name); a text; b text; c text;
begin
  if r is null or opsboss_private.file_company(p_name) is distinct from opsboss_private.my_company() then return false; end if;
  if f[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then f := f[2:]; end if;
  a := f[1]; b := f[2]; c := f[3];
  if a = 'company' then return r in ('owner', 'admin', 'ops', 'ops_manager', 'office', 'finance') or (r in ('tech', 'sub') and c = opsboss_private.my_tech_id()); end if;
  if r in ('sub', 'tech') then return a = 'jobs' and b in (select opsboss_private.sub_jobs()); end if;
  if r = 'sales' then return (a = 'leads' and b in (select opsboss_private.sales_leads())) or (a = 'jobs' and c = 'docs' and b in (select opsboss_private.sales_jobs())); end if;
  if r = 'marketing' then return a = 'leads' or (not p_write and a = 'jobs'); end if;
  if r = 'scheduler' then return a = 'jobs' or (not p_write and a = 'leads'); end if;
  return true;
end $$;

-- Carpeta dentro de la empresa (sin el prefijo), para las reglas de borrado.
create or replace function opsboss_private.file_rel(p_name text) returns text language sql immutable set search_path = public
as $$ select regexp_replace(p_name, '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/', '') $$;

drop policy if exists opsboss_photos_delete on storage.objects;
create policy opsboss_photos_delete on storage.objects for delete using (bucket_id = 'opsboss-photos' and opsboss_private.can_file(name, true) and (
  (select opsboss_private.opsboss_role()) in ('owner', 'admin', 'ops', 'ops_manager', 'office')
  or ((select opsboss_private.opsboss_role()) in ('sales', 'sales_manager') and split_part(opsboss_private.file_rel(name), '/', 1) in ('leads', 'jobs') and opsboss_private.file_rel(name) not like 'jobs/%/req-%')));
drop policy if exists opsboss_brand_insert on storage.objects;
drop policy if exists opsboss_brand_update on storage.objects;
drop policy if exists opsboss_brand_delete on storage.objects;
create policy opsboss_brand_insert on storage.objects for insert with check (bucket_id = 'opsboss-brand' and (select opsboss_private.opsboss_role()) in ('owner', 'admin') and opsboss_private.file_company(name) = (select opsboss_private.my_company()));
create policy opsboss_brand_update on storage.objects for update
  using (bucket_id = 'opsboss-brand' and (select opsboss_private.opsboss_role()) in ('owner', 'admin') and opsboss_private.file_company(name) = (select opsboss_private.my_company()))
  with check (bucket_id = 'opsboss-brand' and (select opsboss_private.opsboss_role()) in ('owner', 'admin') and opsboss_private.file_company(name) = (select opsboss_private.my_company()));
create policy opsboss_brand_delete on storage.objects for delete using (bucket_id = 'opsboss-brand' and (select opsboss_private.opsboss_role()) in ('owner', 'admin') and opsboss_private.file_company(name) = (select opsboss_private.my_company()));

-- ── 6. Triggers ──
create or replace function opsboss_private.audit() returns trigger language plpgsql security definer set search_path = public
as $$
declare c text := coalesce(new.coll, old.coll); rid text := coalesce(new.id, old.id); cid uuid := coalesce(new.company_id, old.company_id); o jsonb; n jsonb; k text; lbl text;
  v_email text := nullif(opsboss_private.my_email(), ''); v_role text := opsboss_private.opsboss_role();
begin
  if c not in ('jobs', 'invoices', 'pos', 'bills', 'estimates', 'comp', 'settings', 'tickets') then return null; end if;
  lbl := coalesce(new.data->>'number', old.data->>'number', new.data->>'vendor', old.data->>'vendor', rid);
  if tg_op = 'INSERT' then
    insert into public.opsboss_audit (company_id, user_id, email, role, coll, record_id, label, field) values (cid, auth.uid(), v_email, v_role, c, rid, lbl, 'created');
    return null;
  end if;
  if tg_op = 'DELETE' then
    insert into public.opsboss_audit (company_id, user_id, email, role, coll, record_id, label, field) values (cid, auth.uid(), v_email, v_role, c, rid, lbl, 'deleted');
    return null;
  end if;
  o := opsboss_private.audit_fields(c, rid, old.data); n := opsboss_private.audit_fields(c, rid, new.data);
  if n is null then return null; end if;
  for k in select jsonb_object_keys(n) loop
    if (o->>k) is distinct from (n->>k) then
      insert into public.opsboss_audit (company_id, user_id, email, role, coll, record_id, label, field, old_value, new_value)
        values (cid, auth.uid(), v_email, v_role, c, rid, lbl, k, left(o->>k, 2000), left(n->>k, 2000));
    end if;
  end loop;
  return null;
end $$;

create or replace function opsboss_private.comp_touch() returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  update public.opsboss_records set data = data where company_id = new.company_id and coll = 'jobs' and id = new.id;
  return null;
end $$;

drop function if exists opsboss_private.guard_job(jsonb, jsonb, text, text);
create or replace function opsboss_private.guard_job(p_cid uuid, o jsonb, n jsonb, p_id text, r text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  approver boolean := r is null or r in ('owner', 'admin', 'finance');
  v_comp jsonb; v_priv jsonb; v_main jsonb; v_lab jsonb := '[]'::jsonb; e jsonb; rmap jsonb; v_cost numeric := 0; v_rate numeric;
  v_comms jsonb; v_cos jsonb := '[]'::jsonb; c jsonb; oc jsonb; v_new_comp jsonb;
begin
  if n->'fin' is null or jsonb_typeof(n->'fin') <> 'object' then return n; end if;
  select data into v_comp from public.opsboss_records where company_id = p_cid and coll = 'comp' and id = p_id;
  select data into v_priv from public.opsboss_records where company_id = p_cid and coll = 'settings' and id = 'private';
  select data into v_main from public.opsboss_records where company_id = p_cid and coll = 'settings' and id = 'main';
  rmap := coalesce(v_comp->'labor', '{}'::jsonb);
  for e in select x from jsonb_array_elements(coalesce(n->'fin'->'labor', '[]'::jsonb)) x loop
    if approver and nullif(e->>'rate', '') is not null and not (rmap ? (e->>'id')) then
      rmap := rmap || jsonb_build_object(e->>'id', (e->>'rate')::numeric);
    end if;
    if not (rmap ? (e->>'id')) then
      v_rate := coalesce(nullif(v_priv->'techRates'->>(e->>'techId'), '')::numeric, nullif(v_main->>'laborRate', '')::numeric, 45);
      rmap := rmap || jsonb_build_object(e->>'id', v_rate);
    end if;
    v_cost := v_cost + coalesce(nullif(e->>'hours', '')::numeric, 0) * coalesce((rmap->>(e->>'id'))::numeric, 0);
    v_lab := v_lab || jsonb_build_array(e - 'rate');
  end loop;
  v_comms := coalesce(v_comp->'commissions', '[]'::jsonb);
  if approver and jsonb_typeof(n->'fin'->'commissions') = 'array' and jsonb_array_length(n->'fin'->'commissions') > 0 and jsonb_array_length(v_comms) = 0 then
    v_comms := n->'fin'->'commissions';
  end if;
  n := jsonb_set(n, '{fin,labor}', v_lab);
  n := n #- '{fin,commissions}';
  n := jsonb_set(n, '{fin,laborCost}', to_jsonb(round(v_cost, 2)));
  n := jsonb_set(n, '{fin,commPaid}', to_jsonb((select coalesce(round(sum(nullif(x->>'amount', '')::numeric), 2), 0) from jsonb_array_elements(v_comms) x where x->>'status' = 'paid')));
  n := jsonb_set(n, '{fin,commOpen}', to_jsonb((select coalesce(round(sum(nullif(x->>'amount', '')::numeric), 2), 0) from jsonb_array_elements(v_comms) x where x->>'status' = 'approved')));
  if not approver and o is not null and o->'fin' is not null then
    if coalesce(o->'fin'->'budget', 'null'::jsonb) <> 'null'::jsonb and (n->'fin'->'budget') is distinct from (o->'fin'->'budget') then
      n := jsonb_set(n, '{fin,budget}', o->'fin'->'budget');
    end if;
    for c in select x from jsonb_array_elements(coalesce(n->'fin'->'changeOrders', '[]'::jsonb)) x loop
      oc := (select x from jsonb_array_elements(coalesce(o->'fin'->'changeOrders', '[]'::jsonb)) x where x->>'id' = c->>'id' limit 1);
      if oc is null then
        if coalesce(c->>'status', 'pending') <> 'pending' then c := c || jsonb_build_object('status', 'pending', 'approvedBy', ''); end if;
      elsif (c->>'status') is distinct from (oc->>'status') or (oc->>'status' = 'approved' and ((c->>'price') is distinct from (oc->>'price') or (c->>'cost') is distinct from (oc->>'cost'))) then
        c := c || jsonb_build_object('status', oc->'status', 'approvedBy', coalesce(oc->'approvedBy', '""'::jsonb), 'approvedAt', coalesce(oc->'approvedAt', 'null'::jsonb), 'price', oc->'price', 'cost', oc->'cost');
      end if;
      v_cos := v_cos || jsonb_build_array(c);
    end loop;
    for oc in select x from jsonb_array_elements(coalesce(o->'fin'->'changeOrders', '[]'::jsonb)) x loop
      if oc->>'status' = 'approved' and not exists (select 1 from jsonb_array_elements(v_cos) y where y->>'id' = oc->>'id') then v_cos := v_cos || jsonb_build_array(oc); end if;
    end loop;
    n := jsonb_set(n, '{fin,changeOrders}', v_cos);
  end if;
  v_new_comp := jsonb_build_object('id', p_id, 'labor', rmap, 'commissions', v_comms);
  if v_comp is distinct from v_new_comp then
    insert into public.opsboss_records (company_id, coll, id, data) values (p_cid, 'comp', p_id, v_new_comp)
      on conflict (company_id, coll, id) do update set data = excluded.data;
  end if;
  return n;
end $$;

create or replace function opsboss_private.guard_records() returns trigger language plpgsql security definer set search_path = public
as $$
declare r text := opsboss_private.opsboss_role(); m jsonb; k text;
begin
  if tg_op = 'UPDATE' and new.company_id is distinct from old.company_id then raise exception 'company cannot change'; end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  if new.coll = 'jobs' then
    new.data := opsboss_private.guard_job(new.company_id, case when tg_op = 'UPDATE' then old.data end, new.data, new.id, r);
  end if;
  if r is null then return new; end if;
  if new.coll = 'settings' and new.id = 'main' and tg_op = 'UPDATE' and r not in ('owner', 'admin', 'finance') then
    m := old.data;
    foreach k in array array['counters', 'ledgerUpdatedAt', 'ledgerSource'] loop
      if new.data ? k then m := m || jsonb_build_object(k, new.data->k); end if;
    end loop;
    if m = old.data then return null; end if;
    new.data := m;
  end if;
  if new.coll = 'pos' and r not in ('owner', 'admin', 'finance') then
    if new.data->>'status' = 'approved' and (tg_op = 'INSERT' or old.data->>'status' is distinct from 'approved') then
      new.data := new.data || jsonb_build_object('status', 'pending', 'approvedBy', '');
    elsif tg_op = 'UPDATE' and old.data->>'status' = 'approved' and new.data->>'status' = 'approved' and (old.data->>'amount') is distinct from (new.data->>'amount') then
      new.data := new.data || jsonb_build_object('status', 'pending', 'approvedBy', '');
    end if;
  end if;
  if new.coll = 'customers' and r = 'sub' and tg_op = 'UPDATE' then
    m := old.data || jsonb_build_object('equipment', coalesce(new.data->'equipment', old.data->'equipment', '[]'::jsonb));
    if m = old.data then return null; end if;
    new.data := m;
  end if;
  return new;
end $$;

create or replace function opsboss_private.member_perms_from_invite() returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.perms is null then
    select perms into new.perms from public.opsboss_invites where company_id = new.company_id and email = lower(new.email);
  end if;
  return new;
end $$;

drop function if exists opsboss_private.link_for(text, text);
create or replace function opsboss_private.link_for(p_cid uuid, p_kind text, p_id text) returns text language plpgsql security definer set search_path = public
as $$
declare v_token text;
begin
  select token into v_token from public.opsboss_portal_links
    where company_id = p_cid and kind = p_kind and record_id = p_id and not revoked and expires_at > now() + interval '7 days'
    order by created_at desc limit 1;
  if v_token is null then
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.opsboss_portal_links (company_id, token, kind, record_id) values (p_cid, v_token, p_kind, p_id);
  end if;
  return v_token;
end $$;

-- ── 7. Funciones del equipo ──
create or replace function public.opsboss_claim() returns text language plpgsql security definer set search_path = public
as $$
declare v_user record; v_inv record;
begin
  if auth.uid() is null then return null; end if;
  if exists (select 1 from public.opsboss_members where user_id = auth.uid()) then return opsboss_private.opsboss_role(); end if;
  select id, email, email_confirmed_at, raw_user_meta_data into v_user from auth.users where id = auth.uid();
  if v_user.email is null or v_user.email_confirmed_at is null then return null; end if;
  select * into v_inv from public.opsboss_invites where lower(email) = lower(v_user.email) and (expires_at is null or expires_at > now()) order by created_at desc limit 1;
  if v_inv.email is null then return null; end if;
  insert into public.opsboss_members (company_id, user_id, email, name, role)
  values (v_inv.company_id, v_user.id, v_user.email, coalesce(v_user.raw_user_meta_data->>'name', split_part(v_user.email, '@', 1)), v_inv.role)
  on conflict (user_id) do nothing;
  delete from public.opsboss_invites where company_id = v_inv.company_id and email = v_inv.email;
  return opsboss_private.opsboss_role();
end $$;

create or replace function public.opsboss_my_access() returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('role', opsboss_private.opsboss_role(), 'perms', to_jsonb(opsboss_private.my_perms()), 'techId', opsboss_private.my_tech_id(),
    'company', (select jsonb_build_object('id', c.id, 'name', c.name, 'home', c.is_home, 'status', c.status) from public.opsboss_companies c where c.id = opsboss_private.my_company()),
    'superadmin', opsboss_private.is_superadmin())
$$;

create or replace function public.opsboss_invite_create(p_email text, p_role text, p_name text) returns text language plpgsql security definer set search_path = public
as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v_email text := lower(trim(coalesce(p_email, ''))); v_cid uuid := opsboss_private.my_company();
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email'; end if;
  if p_role not in ('owner', 'admin', 'office', 'tech', 'sales', 'ops', 'purchasing', 'finance', 'sub', 'sales_manager', 'ops_manager', 'marketing', 'scheduler') then raise exception 'invalid role'; end if;
  if p_role = 'owner' and opsboss_private.opsboss_role() <> 'owner' then raise exception 'only an owner can invite an owner'; end if;
  if exists (select 1 from public.opsboss_members where lower(email) = v_email and company_id <> v_cid) then raise exception 'this email already belongs to another company on Tasquill'; end if;
  insert into public.opsboss_invites (company_id, email, role, name, token, expires_at, invited_by)
    values (v_cid, v_email, p_role, nullif(trim(coalesce(p_name, '')), ''), v_token, now() + interval '14 days', auth.uid())
    on conflict (company_id, email) do update set role = excluded.role, name = coalesce(excluded.name, public.opsboss_invites.name), token = excluded.token, expires_at = excluded.expires_at, invited_by = excluded.invited_by, created_at = now();
  return v_token;
end $$;

create or replace function public.opsboss_invite_info(p_token text) returns jsonb language sql stable security definer set search_path = public
as $$
  select coalesce((select jsonb_build_object('email', i.email, 'name', i.name, 'role', i.role, 'company', c.name) from public.opsboss_invites i join public.opsboss_companies c on c.id = i.company_id
    where i.token = p_token and length(p_token) = 64 and (i.expires_at is null or i.expires_at > now()) and c.status = 'active'), jsonb_build_object('error', 'invalid'));
$$;

create or replace function public.opsboss_invite_set_perms(p_email text, p_perms text[]) returns void language plpgsql security definer set search_path = public
as $$
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed'; end if;
  update public.opsboss_invites set perms = (select array_agg(x) from unnest(p_perms) x where x in ('photos', 'calendar', 'projects'))
    where company_id = opsboss_private.my_company() and email = lower(trim(p_email));
end $$;

create or replace function public.opsboss_lock(p_key text) returns boolean language plpgsql security definer set search_path = public
as $$
begin
  if not opsboss_private.opsboss_is_member() then raise exception 'not allowed'; end if;
  insert into public.opsboss_locks (company_id, key) values (opsboss_private.my_company(), left(p_key, 200)) on conflict do nothing;
  return found;
end $$;

create or replace function public.opsboss_my_commissions() returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare t text := opsboss_private.my_tech_id(); n text; cid uuid := opsboss_private.my_company();
begin
  if t is null or opsboss_private.opsboss_role() is null then return '[]'::jsonb; end if;
  select lower(trim(data->>'name')) into n from public.opsboss_records where company_id = cid and coll = 'techs' and id = t;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', c->>'id', 'jobId', cp.id, 'number', j.data->>'number', 'title', j.data->>'title', 'division', j.data->>'division',
      'customer', cu.data->>'name', 'amount', nullif(c->>'amount', '')::numeric, 'status', c->>'status', 'approvedAt', c->>'approvedAt',
      'paidAt', c->>'paidAt', 'payMethod', c->>'payMethod', 'payRef', c->>'payRef', 'ruleName', c->>'ruleName', 'payWhen', c->>'payWhen')
      order by c->>'approvedAt' desc)
    from public.opsboss_records cp
    cross join lateral jsonb_array_elements(coalesce(cp.data->'commissions', '[]'::jsonb)) c
    left join public.opsboss_records j on j.company_id = cid and j.coll = 'jobs' and j.id = cp.id
    left join public.opsboss_records cu on cu.company_id = cid and cu.coll = 'customers' and cu.id = j.data->>'customerId'
    where cp.company_id = cid and cp.coll = 'comp' and coalesce(c->>'status', '') <> 'void'
      and (c->>'repId' = t or (n is not null and lower(trim(c->>'rep')) = n))), '[]'::jsonb);
end $$;

-- ── 8. Integraciones por empresa ──
create or replace function public.opsboss_ghl_config() returns jsonb language plpgsql security definer set search_path = public
as $$
declare v jsonb; is_admin boolean;
begin
  if not opsboss_private.opsboss_is_member() then raise exception 'not allowed'; end if;
  is_admin := opsboss_private.opsboss_is_admin();
  select value into v from public.opsboss_integrations where company_id = opsboss_private.my_company() and key = 'ghl';
  return jsonb_build_object(
    'connected', coalesce(v->>'token', '') <> '',
    'locationId', v->>'locationId',
    'autoSend', coalesce((v->>'autoSend')::boolean, false),
    'webhookKey', case when is_admin then v->>'webhookKey' else null end,
    'tokenHint', case when coalesce(v->>'token', '') <> '' then '…' || right(v->>'token', 4) else null end);
end $$;

create or replace function public.opsboss_ghl_save(p_token text, p_location text, p_auto boolean) returns jsonb language plpgsql security definer set search_path = public
as $$
declare v jsonb; cid uuid := opsboss_private.my_company();
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed'; end if;
  select value into v from public.opsboss_integrations where company_id = cid and key = 'ghl';
  v := coalesce(v, '{}'::jsonb);
  if nullif(trim(coalesce(p_token, '')), '') is not null then v := v || jsonb_build_object('token', trim(p_token)); end if;
  if nullif(trim(coalesce(p_location, '')), '') is not null then v := v || jsonb_build_object('locationId', trim(p_location)); end if;
  if p_auto is not null then v := v || jsonb_build_object('autoSend', p_auto); end if;
  if coalesce(v->>'webhookKey', '') = '' then v := v || jsonb_build_object('webhookKey', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')); end if;
  insert into public.opsboss_integrations (company_id, key, value, updated_at, updated_by) values (cid, 'ghl', v, now(), auth.uid())
    on conflict (company_id, key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  return public.opsboss_ghl_config();
end $$;

-- Llaves de Stripe y HubSpot de la empresa: solo se escriben; nunca se devuelven (solo una pista de 4 caracteres).
create or replace function public.opsboss_keys_status() returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare cid uuid := opsboss_private.my_company(); s jsonb; h jsonb; hint text;
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed'; end if;
  select value into s from public.opsboss_integrations where company_id = cid and key = 'stripe';
  select value into h from public.opsboss_integrations where company_id = cid and key = 'hubspot';
  return jsonb_build_object('company', cid, 'home', cid = opsboss_private.home_company(),
    'stripe', jsonb_build_object('secretKey', case when coalesce(s->>'secretKey', '') <> '' then '…' || right(s->>'secretKey', 4) end,
      'webhookSecret', case when coalesce(s->>'webhookSecret', '') <> '' then '…' || right(s->>'webhookSecret', 4) end),
    'hubspot', jsonb_build_object('token', case when coalesce(h->>'token', '') <> '' then '…' || right(h->>'token', 4) end));
end $$;

create or replace function public.opsboss_keys_save(p_kind text, p_field text, p_value text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare cid uuid := opsboss_private.my_company(); v jsonb; x text := nullif(trim(coalesce(p_value, '')), '');
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed'; end if;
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
end $$;

-- ── 9. Portal del cliente: la empresa sale del link ──
create or replace function public.opsboss_portal_link(p_kind text, p_id text) returns text language plpgsql security definer set search_path = public
as $$
declare cid uuid := opsboss_private.my_company();
begin
  if not opsboss_private.opsboss_is_member() or opsboss_private.opsboss_role() = 'sub' then raise exception 'not allowed'; end if;
  if p_kind not in ('estimate', 'invoice', 'project') then raise exception 'bad kind'; end if;
  if not exists (select 1 from public.opsboss_records where company_id = cid and coll = case p_kind when 'estimate' then 'estimates' when 'invoice' then 'invoices' else 'jobs' end and id = p_id) then
    raise exception 'record not found';
  end if;
  return opsboss_private.link_for(cid, p_kind, p_id);
end $$;

-- Datos de la empresa para el portal (nunca costos).
create or replace function opsboss_private.portal_company(s jsonb) returns jsonb language sql immutable set search_path = public
as $$ select jsonb_build_object('name', s->>'company', 'phone', s->>'phone', 'email', s->>'email', 'address', s->>'address', 'license', s->>'license',
  'logo', case when coalesce(s->>'logo', '') ~ '^https://' then s->>'logo' end, 'color', case when coalesce(s->>'brandColor', '') ~ '^#[0-9a-fA-F]{3,8}$' then s->>'brandColor' end) $$;

create or replace function public.opsboss_portal_approve(p_token text, p_option integer, p_name text, p_signature text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare l record; r jsonb; s jsonb; v_tax numeric; v_total numeric; v_dep numeric; v_n integer; v_inv_id text; v_now text := opsboss_private.now_iso(); v_dep_token text; m jsonb := opsboss_private.req_meta();
begin
  select * into l from public.opsboss_portal_links where token = p_token;
  if l.token is null or l.revoked or l.expires_at < now() or l.kind <> 'estimate' then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.opsboss_companies where id = l.company_id and status = 'active') then return jsonb_build_object('error', 'invalid'); end if;
  select data into r from public.opsboss_records where company_id = l.company_id and coll = 'estimates' and id = l.record_id for update;
  if r is null then return jsonb_build_object('error', 'missing'); end if;
  if r->>'status' = 'approved' then return jsonb_build_object('error', 'already'); end if;
  if r->>'status' not in ('sent', 'draft') then return jsonb_build_object('error', 'closed'); end if;
  if nullif(r->>'validUntil', '') is not null and (r->>'validUntil')::date < current_date then return jsonb_build_object('error', 'expired'); end if;
  if p_option is null or p_option < 0 or p_option >= jsonb_array_length(coalesce(r->'options', '[]'::jsonb)) then return jsonb_build_object('error', 'option'); end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 120 then return jsonb_build_object('error', 'name'); end if;
  if p_signature is null or p_signature not like 'data:image/png;base64,%' or length(p_signature) > 400000 then return jsonb_build_object('error', 'signature'); end if;

  select data into s from public.opsboss_records where company_id = l.company_id and coll = 'settings' and id = 'main';
  v_tax := coalesce(nullif(s->>'taxRate', '')::numeric, 0);
  v_total := round(opsboss_private.items_total(r->'options'->p_option->'items', v_tax), 2);
  r := r || jsonb_build_object('status', 'approved', 'selected', p_option, 'approvedAt', v_now, 'approvedVia', 'portal', 'signedBy', trim(p_name), 'signedAt', v_now);
  if r->'proposal'->'pub' is not null then
    r := r || jsonb_build_object('agreement', jsonb_build_object('pub', r->'proposal'->'pub', 'name', trim(p_name), 'signedAt', v_now, 'ip', m->>'ip', 'ua', m->>'ua'));
  end if;

  if coalesce(nullif(r->>'deposit', '')::numeric, 0) > 0 and v_total > 0 then
    v_dep := round(v_total * (r->>'deposit')::numeric / 100, 2);
    perform pg_advisory_xact_lock(hashtext('opsboss-inv-number:' || l.company_id));
    select greatest(coalesce(nullif(s->'counters'->>'inv', '')::integer, 0), coalesce(max(nullif(regexp_replace(data->>'number', '\D', '', 'g'), '')::integer), 0)) + 1
      into v_n from public.opsboss_records where company_id = l.company_id and coll = 'invoices';
    v_inv_id := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into public.opsboss_records (company_id, coll, id, data) values (l.company_id, 'invoices', v_inv_id, jsonb_build_object(
      'id', v_inv_id, 'number', 'INV-' || v_n, 'customerId', r->'customerId', 'jobId', null, 'division', r->'division',
      'items', jsonb_build_array(jsonb_build_object('id', substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
        'name', case when r->'proposal' is not null then 'Deposit — ' else 'Deposit ' || (r->>'deposit') || '% — ' end || (r->>'number') || ' ' || coalesce(r->>'title', ''), 'qty', 1, 'price', v_dep / (1 + v_tax / 100), 'cost', 0)),
      'status', 'sent', 'createdAt', v_now, 'due', to_char(current_date, 'YYYY-MM-DD'), 'payments', '[]'::jsonb, 'notes', '', 'estimateId', l.record_id, 'kind', 'deposit'));
    update public.opsboss_records set data = jsonb_set(data, '{counters,inv}', to_jsonb(v_n)) where company_id = l.company_id and coll = 'settings' and id = 'main' and data ? 'counters';
    r := r || jsonb_build_object('depositInvoiceId', v_inv_id);
    v_dep_token := opsboss_private.link_for(l.company_id, 'invoice', v_inv_id);
  end if;

  update public.opsboss_records set data = r where company_id = l.company_id and coll = 'estimates' and id = l.record_id;
  insert into public.opsboss_portal_events (company_id, token, kind, record_id, event, signer_name, signature, option_index, amount, ip, user_agent)
    values (l.company_id, p_token, 'estimate', l.record_id, 'approved', trim(p_name), p_signature, p_option, v_total, m->>'ip', m->>'ua');
  return jsonb_build_object('ok', true, 'depositToken', v_dep_token, 'deposit', v_dep, 'total', v_total);
end $$;

create or replace function public.opsboss_portal_decline(p_token text, p_reason text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare l record; r jsonb; m jsonb := opsboss_private.req_meta();
begin
  select * into l from public.opsboss_portal_links where token = p_token;
  if l.token is null or l.revoked or l.expires_at < now() or l.kind <> 'estimate' then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.opsboss_companies where id = l.company_id and status = 'active') then return jsonb_build_object('error', 'invalid'); end if;
  select data into r from public.opsboss_records where company_id = l.company_id and coll = 'estimates' and id = l.record_id for update;
  if r is null then return jsonb_build_object('error', 'missing'); end if;
  if r->>'status' not in ('sent', 'draft') then return jsonb_build_object('error', 'closed'); end if;
  update public.opsboss_records set data = r || jsonb_build_object('status', 'declined', 'declinedAt', opsboss_private.now_iso(), 'declinedVia', 'portal', 'declineReason', left(coalesce(p_reason, ''), 1000))
    where company_id = l.company_id and coll = 'estimates' and id = l.record_id;
  insert into public.opsboss_portal_events (company_id, token, kind, record_id, event, reason, ip, user_agent)
    values (l.company_id, p_token, 'estimate', l.record_id, 'declined', left(coalesce(p_reason, ''), 1000), m->>'ip', m->>'ua');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.opsboss_portal_get(p_token text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare l record; r jsonb; s jsonb; c jsonb; out jsonb; v_dep_token text;
begin
  select * into l from public.opsboss_portal_links where token = p_token;
  if l.token is null or l.revoked or l.expires_at < now() then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.opsboss_companies where id = l.company_id and status = 'active') then return jsonb_build_object('error', 'invalid'); end if;
  select data into r from public.opsboss_records where company_id = l.company_id and coll = case l.kind when 'estimate' then 'estimates' else 'invoices' end and id = l.record_id;
  if r is null then return jsonb_build_object('error', 'missing'); end if;
  select data into s from public.opsboss_records where company_id = l.company_id and coll = 'settings' and id = 'main';
  select data into c from public.opsboss_records where company_id = l.company_id and coll = 'customers' and id = r->>'customerId';
  update public.opsboss_portal_links set view_count = view_count + 1, last_viewed_at = now(), first_viewed_at = coalesce(first_viewed_at, now()) where token = p_token;

  out := jsonb_build_object(
    'kind', l.kind,
    'company', opsboss_private.portal_company(s) || jsonb_build_object('terms', s->>'terms',
      'taxRate', coalesce(nullif(s->>'taxRate', '')::numeric, 0), 'apr', coalesce(nullif(s->>'apr', '')::numeric, 0), 'term', coalesce(nullif(s->>'term', '')::numeric, 0),
      'paymentsEnabled', coalesce((s->>'paymentsEnabled')::boolean, false), 'payInstructions', s->>'payInstructions'),
    'customer', jsonb_build_object('name', c->>'name', 'address', c->>'address', 'city', c->>'city', 'zip', c->>'zip', 'email', c->>'email', 'phone', c->>'phone'));

  if l.kind = 'estimate' then
    if r->>'depositInvoiceId' is not null then v_dep_token := opsboss_private.link_for(l.company_id, 'invoice', r->>'depositInvoiceId'); end if;
    out := out || jsonb_build_object('depositToken', v_dep_token, 'record', jsonb_build_object(
      'number', r->'number', 'title', r->'title', 'division', r->'division', 'status', r->'status', 'createdAt', r->'createdAt', 'validUntil', r->'validUntil',
      'notes', r->'notes', 'deposit', r->'deposit', 'selected', r->'selected', 'signedBy', r->'signedBy', 'signedAt', r->'signedAt',
      'proposal', r->'proposal'->'pub',
      'options', (select coalesce(jsonb_agg(jsonb_build_object('name', o->'name', 'items', opsboss_private.strip_items(o->'items')) order by ord), '[]'::jsonb)
                  from jsonb_array_elements(coalesce(r->'options', '[]'::jsonb)) with ordinality as t(o, ord))));
  else
    out := out || jsonb_build_object('record', jsonb_build_object(
      'number', r->'number', 'status', r->'status', 'createdAt', r->'createdAt', 'due', r->'due', 'notes', r->'notes', 'kind', r->'kind',
      'items', opsboss_private.strip_items(r->'items'),
      'payments', (select coalesce(jsonb_agg(jsonb_build_object('amount', p->'amount', 'date', p->'date', 'method', p->'method')), '[]'::jsonb)
                   from jsonb_array_elements(coalesce(r->'payments', '[]'::jsonb)) p)));
  end if;
  return out;
end $$;

create or replace function public.opsboss_portal_project(p_token text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare l record; j jsonb; s jsonb; c jsonb; v_tax numeric; v_est jsonb := null; cid uuid;
begin
  select * into l from public.opsboss_portal_links where token = p_token;
  if l.token is null or l.revoked or l.expires_at < now() or l.kind <> 'project' then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.opsboss_companies where id = l.company_id and status = 'active') then return jsonb_build_object('error', 'invalid'); end if;
  cid := l.company_id;
  select data into j from public.opsboss_records where company_id = cid and coll = 'jobs' and id = l.record_id;
  if j is null then return jsonb_build_object('error', 'missing'); end if;
  select data into s from public.opsboss_records where company_id = cid and coll = 'settings' and id = 'main';
  select data into c from public.opsboss_records where company_id = cid and coll = 'customers' and id = j->>'customerId';
  v_tax := coalesce(nullif(s->>'taxRate', '')::numeric, 0);
  update public.opsboss_portal_links set view_count = view_count + 1, last_viewed_at = now(), first_viewed_at = coalesce(first_viewed_at, now()) where token = p_token;
  if nullif(j->>'estimateId', '') is not null then
    select jsonb_build_object('number', data->'number', 'status', data->'status', 'title', data->'title', 'token', opsboss_private.link_for(cid, 'estimate', id))
      into v_est from public.opsboss_records where company_id = cid and coll = 'estimates' and id = j->>'estimateId';
  end if;
  return jsonb_build_object(
    'company', opsboss_private.portal_company(s),
    'customer', jsonb_build_object('name', c->>'name', 'address', c->>'address', 'city', c->>'city', 'zip', c->>'zip'),
    'project', jsonb_build_object('number', j->'number', 'title', j->'title', 'division', j->'division', 'status', j->'status', 'start', j->'start',
      'expectedInstall', j->'expectedInstall', 'stage', j->'ops'->'stage', 'closed', j->'ops'->'closed', 'completedAt', j->'completedAt', 'portalNote', j->'portalNote',
      'equipment', (select coalesce(jsonb_agg(jsonb_build_object('type', e->'type', 'brand', e->'brand', 'model', e->'model', 'serial', e->'serial')), '[]'::jsonb) from jsonb_array_elements(coalesce(j->'installedEquip', '[]'::jsonb)) e),
      'signoff', case when j->'signoff' is not null then jsonb_build_object('name', j->'signoff'->'name', 'at', j->'signoff'->'at') else null end),
    'estimate', v_est,
    'invoices', (select coalesce(jsonb_agg(jsonb_build_object('number', data->'number', 'kind', data->'kind', 'status', data->'status', 'due', data->'due', 'createdAt', data->'createdAt',
        'total', round(opsboss_private.items_total(data->'items', v_tax), 2),
        'paid', (select coalesce(sum(nullif(p->>'amount', '')::numeric), 0) from jsonb_array_elements(coalesce(data->'payments', '[]'::jsonb)) p),
        'token', opsboss_private.link_for(cid, 'invoice', id)) order by data->>'createdAt'), '[]'::jsonb)
      from public.opsboss_records where company_id = cid and coll = 'invoices' and data->>'status' not in ('draft', 'void')
        and (data->>'jobId' = l.record_id or (nullif(j->>'estimateId', '') is not null and data->>'estimateId' = j->>'estimateId'))),
    'permits', (select coalesce(jsonb_agg(jsonb_build_object('type', data->'type', 'status', data->'status', 'number', data->'number')), '[]'::jsonb)
      from public.opsboss_records where company_id = cid and coll = 'permits' and data->>'jobId' = l.record_id),
    'visits', (select coalesce(jsonb_agg(jsonb_build_object('title', data->'title', 'start', data->'start', 'duration', data->'duration', 'status', data->'status') order by data->>'start'), '[]'::jsonb)
      from public.opsboss_records where company_id = cid and coll = 'jobs' and data->>'customerId' = j->>'customerId' and nullif(data->>'start', '') is not null
        and (data->>'start')::timestamptz > now() - interval '1 day' and data->>'status' not in ('cancelled', 'completed')),
    'appointments', (select coalesce(jsonb_agg(jsonb_build_object('title', data->'title', 'start', data->'start', 'status', data->'status') order by data->>'start'), '[]'::jsonb)
      from public.opsboss_records where company_id = cid and coll = 'appts' and data->>'customerId' = j->>'customerId' and data->>'status' = 'booked'
        and nullif(data->>'start', '') is not null and (data->>'start')::timestamptz > now() - interval '1 day'),
    'warranties', (select coalesce(jsonb_agg(jsonb_build_object('type', data->'type', 'item', data->'item', 'provider', data->'provider', 'start', data->'start', 'end', data->'end', 'registered', data->'registered')), '[]'::jsonb)
      from public.opsboss_records where company_id = cid and coll = 'warranties' and data->>'jobId' = l.record_id),
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object('number', data->'number', 'title', data->'title', 'status', data->'status', 'createdAt', data->'createdAt') order by data->>'createdAt' desc), '[]'::jsonb)
      from public.opsboss_records where company_id = cid and coll = 'tickets' and data->>'customerId' = j->>'customerId'));
end $$;

drop function if exists public.opsboss_portal_record_payment(text, numeric, text, text);
create or replace function public.opsboss_portal_record_payment(p_company uuid, p_invoice_id text, p_amount numeric, p_ref text, p_method text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare r jsonb;
begin
  select data into r from public.opsboss_records where company_id = p_company and coll = 'invoices' and id = p_invoice_id for update;
  if r is null then return jsonb_build_object('error', 'missing'); end if;
  if exists (select 1 from jsonb_array_elements(coalesce(r->'payments', '[]'::jsonb)) p where p->>'ref' = p_ref) then return jsonb_build_object('ok', true, 'duplicate', true); end if;
  r := jsonb_set(r, '{payments}', coalesce(r->'payments', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'id', substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), 'amount', p_amount, 'date', opsboss_private.now_iso(), 'method', coalesce(p_method, 'Online payment'), 'ref', p_ref, 'online', true)));
  if r->>'status' = 'draft' then r := r || jsonb_build_object('status', 'sent'); end if;
  update public.opsboss_records set data = r where company_id = p_company and coll = 'invoices' and id = p_invoice_id;
  insert into public.opsboss_portal_events (company_id, kind, record_id, event, amount) values (p_company, 'invoice', p_invoice_id, 'paid', p_amount);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.opsboss_portal_record_payment(uuid, text, numeric, text, text) from public, anon, authenticated;

create or replace function public.opsboss_portal_service_request(p_token text, p_title text, p_text text, p_contact text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare l record; j jsonb; c jsonb; v_n integer; v_id text; v_aid text; v_now text := opsboss_private.now_iso(); m jsonb := opsboss_private.req_meta(); cid uuid;
begin
  select * into l from public.opsboss_portal_links where token = p_token;
  if l.token is null or l.revoked or l.expires_at < now() or l.kind <> 'project' then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.opsboss_companies where id = l.company_id and status = 'active') then return jsonb_build_object('error', 'invalid'); end if;
  cid := l.company_id;
  if length(trim(coalesce(p_title, ''))) < 3 or length(p_title) > 120 then return jsonb_build_object('error', 'title'); end if;
  if length(coalesce(p_text, '')) > 2000 or length(coalesce(p_contact, '')) > 200 then return jsonb_build_object('error', 'too_long'); end if;
  if (select count(*) from public.opsboss_portal_events where token = p_token and event = 'service_request' and created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('error', 'limit');
  end if;
  select data into j from public.opsboss_records where company_id = cid and coll = 'jobs' and id = l.record_id;
  if j is null then return jsonb_build_object('error', 'missing'); end if;
  select data into c from public.opsboss_records where company_id = cid and coll = 'customers' and id = j->>'customerId';
  perform pg_advisory_xact_lock(hashtext('opsboss-ticket-number:' || cid));
  select coalesce(max(nullif(regexp_replace(data->>'number', '\D', '', 'g'), '')::integer), 1000) + 1 into v_n from public.opsboss_records where company_id = cid and coll = 'tickets';
  v_id := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.opsboss_records (company_id, coll, id, data) values (cid, 'tickets', v_id, jsonb_build_object(
    'id', v_id, 'number', 'T-' || v_n, 'customerId', j->'customerId', 'jobId', l.record_id, 'division', j->'division',
    'title', trim(p_title), 'description', coalesce(p_text, ''), 'contact', coalesce(p_contact, ''), 'source', 'portal', 'priority', 'normal',
    'status', 'new', 'assignee', '', 'createdAt', v_now, 'time', '[]'::jsonb, 'parts', '[]'::jsonb,
    'history', jsonb_build_array(jsonb_build_object('ts', v_now, 'by', 'Customer portal', 'text', 'Request submitted by the customer'))));
  v_aid := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.opsboss_records (company_id, coll, id, data) values (cid, 'alerts', v_aid, jsonb_build_object(
    'id', v_aid, 'kind', 'ticket.new', 'sev', 'warn', 'ts', v_now, 'title', 'Service request T-' || v_n || ': ' || trim(p_title),
    'text', coalesce(c->>'name', '') || ' · ' || coalesce(j->>'number', ''), 'link', jsonb_build_object('kind', 'ticket', 'id', v_id), 'readBy', '[]'::jsonb));
  insert into public.opsboss_portal_events (company_id, token, kind, record_id, event, reason, ip, user_agent)
    values (cid, p_token, 'project', l.record_id, 'service_request', left(trim(p_title) || ' — ' || coalesce(p_text, ''), 1000), m->>'ip', m->>'ua');
  return jsonb_build_object('ok', true, 'number', 'T-' || v_n);
end $$;

-- ── 10. Super-admin: crear, listar y suspender empresas ──
create or replace function public.opsboss_admin_companies() returns jsonb language plpgsql stable security definer set search_path = public
as $$
begin
  if not opsboss_private.is_superadmin() then raise exception 'not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'home', c.is_home, 'status', c.status, 'createdAt', c.created_at,
      'users', (select count(*) from public.opsboss_members m where m.company_id = c.id),
      'owners', (select coalesce(jsonb_agg(jsonb_build_object('email', m.email, 'name', m.name)), '[]') from public.opsboss_members m where m.company_id = c.id and m.role = 'owner'),
      'pending', (select coalesce(jsonb_agg(jsonb_build_object('email', i.email, 'role', i.role, 'expires', i.expires_at)), '[]') from public.opsboss_invites i where i.company_id = c.id),
      'records', (select count(*) from public.opsboss_records r where r.company_id = c.id)) order by c.is_home desc, c.created_at desc)
    from public.opsboss_companies c), '[]'::jsonb);
end $$;

create or replace function public.opsboss_admin_create_company(p_name text, p_owner_email text, p_owner_name text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_cid uuid; v_email text := lower(trim(coalesce(p_owner_email, ''))); v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not opsboss_private.is_superadmin() then raise exception 'not allowed'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 120 then raise exception 'Company name must be 2 to 120 characters'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email'; end if;
  if exists (select 1 from public.opsboss_members where lower(email) = v_email) then raise exception 'this email already belongs to a company on Tasquill'; end if;
  insert into public.opsboss_companies (name, created_by) values (trim(p_name), auth.uid()) returning id into v_cid;
  insert into public.opsboss_records (company_id, coll, id, data) values (v_cid, 'settings', 'main', jsonb_build_object('company', trim(p_name), 'lang', 'en', 'taxRate', 0, 'counters', jsonb_build_object('est', 1000, 'job', 2000, 'inv', 3000), 'template', 'pending'));
  insert into public.opsboss_invites (company_id, email, role, name, token, expires_at, invited_by)
    values (v_cid, v_email, 'owner', nullif(trim(coalesce(p_owner_name, '')), ''), v_token, now() + interval '14 days', auth.uid());
  return jsonb_build_object('id', v_cid, 'token', v_token);
end $$;

-- Nuevo link para el dueño de una empresa (la invitación anterior deja de servir).
create or replace function public.opsboss_admin_reinvite(p_company uuid, p_email text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); n int;
begin
  if not opsboss_private.is_superadmin() then raise exception 'not allowed'; end if;
  update public.opsboss_invites set token = v_token, expires_at = now() + interval '14 days', created_at = now()
    where company_id = p_company and email = lower(trim(p_email)) and role = 'owner';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'no pending owner invitation'; end if;
  return jsonb_build_object('token', v_token, 'name', (select name from public.opsboss_companies where id = p_company));
end $$;

create or replace function public.opsboss_admin_set_status(p_company uuid, p_status text) returns void language plpgsql security definer set search_path = public
as $$
begin
  if not opsboss_private.is_superadmin() then raise exception 'not allowed'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'bad status'; end if;
  if exists (select 1 from public.opsboss_companies where id = p_company and is_home) then raise exception 'the main company cannot be suspended'; end if;
  update public.opsboss_companies set status = p_status where id = p_company;
end $$;

revoke all on function public.opsboss_admin_companies() from public, anon;
revoke all on function public.opsboss_admin_create_company(text, text, text) from public, anon;
revoke all on function public.opsboss_admin_reinvite(uuid, text) from public, anon;
revoke all on function public.opsboss_admin_set_status(uuid, text) from public, anon;
revoke all on function public.opsboss_keys_status() from public, anon;
revoke all on function public.opsboss_keys_save(text, text, text) from public, anon;
grant execute on function public.opsboss_admin_companies(), public.opsboss_admin_create_company(text, text, text), public.opsboss_admin_reinvite(uuid, text),
  public.opsboss_admin_set_status(uuid, text), public.opsboss_keys_status(), public.opsboss_keys_save(text, text, text) to authenticated;
