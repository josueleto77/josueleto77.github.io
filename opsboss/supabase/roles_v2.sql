-- OpsBoss — roles de la compañía (v2). Aplicado como migración "opsboss_roles_v2".
-- Roles nuevos: sales_manager, ops_manager, marketing, scheduler.
-- Los existentes no cambian de permisos (owner = CEO, finance = Accounting, purchasing = Material organizer,
-- sub = Contractor con oficio en su ficha de equipo).
--   ops_manager   → como ops, más compras/facturas de proveedor, documentos de la compañía y automatizaciones.
--   sales_manager → todo el pipeline, clientes, estimados y proyectos de todos los vendedores; sin facturas,
--                   costos privados, comisiones ni contabilidad.
--   marketing     → lee todo menos facturas y datos financieros; escribe leads, clientes, tareas, citas y workflows.
--   scheduler     → lee todo menos facturas y estimados; escribe proyectos, citas, tareas, clientes, permisos,
--                   tickets y garantías.

alter table public.opsboss_members drop constraint opsboss_members_role_check;
alter table public.opsboss_members add constraint opsboss_members_role_check check (role = any (array['owner','admin','office','tech','sales','ops','purchasing','finance','sub','sales_manager','ops_manager','marketing','scheduler']));
alter table public.opsboss_invites drop constraint opsboss_invites_role_check;
alter table public.opsboss_invites add constraint opsboss_invites_role_check check (role = any (array['owner','admin','office','tech','sales','ops','purchasing','finance','sub','sales_manager','ops_manager','marketing','scheduler']));

CREATE OR REPLACE FUNCTION public.opsboss_invite_create(p_email text, p_role text, p_name text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v_email text := lower(trim(coalesce(p_email, '')));
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email'; end if;
  if p_role not in ('owner', 'admin', 'office', 'tech', 'sales', 'ops', 'purchasing', 'finance', 'sub', 'sales_manager', 'ops_manager', 'marketing', 'scheduler') then raise exception 'invalid role'; end if;
  if p_role = 'owner' and opsboss_private.opsboss_role() <> 'owner' then raise exception 'only an owner can invite an owner'; end if;
  insert into public.opsboss_invites (email, role, name, token, expires_at, invited_by)
    values (v_email, p_role, nullif(trim(coalesce(p_name, '')), ''), v_token, now() + interval '14 days', auth.uid())
    on conflict (email) do update set role = excluded.role, name = coalesce(excluded.name, public.opsboss_invites.name), token = excluded.token, expires_at = excluded.expires_at, invited_by = excluded.invited_by, created_at = now();
  return v_token;
end;
$function$;

CREATE OR REPLACE FUNCTION opsboss_private.can_read(p_coll text, p_id text, p_data jsonb)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare r text := opsboss_private.opsboss_role(); t text;
begin
  if r is null then return false; end if;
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
    when 'customers' then exists (select 1 from public.opsboss_records j where j.coll = 'jobs' and j.data->>'customerId' = p_id and j.data->'techIds' ? t)
    when 'tasks' then coalesce(p_data->>'assignee' = t, false) or (p_data->'link'->>'kind' = 'job' and p_data->'link'->>'id' in (select opsboss_private.sub_jobs()))
    when 'permits' then p_data->>'jobId' in (select opsboss_private.sub_jobs())
    when 'warranties' then p_data->>'jobId' in (select opsboss_private.sub_jobs())
    when 'tickets' then coalesce(p_data->>'assignee' = t, false)
    else false end;
end;
$function$;

CREATE OR REPLACE FUNCTION opsboss_private.can_write(p_coll text, p_id text, p_data jsonb)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare r text := opsboss_private.opsboss_role(); t text;
begin
  if r is null then return false; end if;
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
    when 'customers' then exists (select 1 from public.opsboss_records j where j.coll = 'jobs' and j.data->>'customerId' = p_id and j.data->'techIds' ? t)
    when 'tasks' then coalesce(p_data->>'assignee' = t, false) or (p_data->'link'->>'kind' = 'job' and p_data->'link'->>'id' in (select opsboss_private.sub_jobs()))
    when 'warranties' then p_data->>'jobId' in (select opsboss_private.sub_jobs())
    when 'tickets' then coalesce(p_data->>'assignee' = t, false)
    else false end;
end;
$function$;

CREATE OR REPLACE FUNCTION opsboss_private.can_file(p_name text, p_write boolean)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare r text := opsboss_private.opsboss_role(); a text := (storage.foldername(p_name))[1]; b text := (storage.foldername(p_name))[2]; c text := (storage.foldername(p_name))[3];
begin
  if r is null then return false; end if;
  if a = 'company' then return r in ('owner', 'admin', 'ops', 'ops_manager', 'office', 'finance') or (r in ('tech', 'sub') and c = opsboss_private.my_tech_id()); end if;
  if r in ('sub', 'tech') then return a = 'jobs' and b in (select opsboss_private.sub_jobs()); end if;
  if r = 'sales' then return (a = 'leads' and b in (select opsboss_private.sales_leads())) or (a = 'jobs' and c = 'docs' and b in (select opsboss_private.sales_jobs())); end if;
  if r = 'marketing' then return a = 'leads' or (not p_write and a = 'jobs'); end if;
  if r = 'scheduler' then return a = 'jobs' or (not p_write and a = 'leads'); end if;
  return true;
end;
$function$;

drop policy opsboss_photos_delete on storage.objects;
create policy opsboss_photos_delete on storage.objects for delete to authenticated using (
  bucket_id = 'opsboss-photos' and (
    (select opsboss_private.opsboss_role()) = any (array['owner','admin','ops','ops_manager','office'])
    or ((select opsboss_private.opsboss_role()) = any (array['sales','sales_manager']) and opsboss_private.can_file(name, true)
        and (storage.foldername(name))[1] = any (array['leads','jobs']) and name !~~ 'jobs/%/req-%')));
