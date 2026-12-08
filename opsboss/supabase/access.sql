-- ============================================================
-- OpsBoss — Acceso por persona (técnicos y vendedores). Run AFTER roles.sql. Applied to the "opsboss" project.
--
-- opsboss_members.perms: permisos elegidos por el admin para técnicos/subcontratistas:
--   'photos' (órdenes de campo y fotos), 'calendar' (su agenda), 'projects' (sus proyectos). Por defecto los tres.
-- Técnico ('tech') y subcontratista ('sub'): solo sus trabajos asignados y lo que cuelga de ellos (como antes 'sub').
-- Vendedor ('sales'): solo sus deals (leads con owner = su ficha de equipo o creados por él), sus clientes,
--   estimados, proyectos (salesRepId = su ficha, o del cliente/deal suyo), tareas, citas, permisos y facturas
--   de esos proyectos (facturas solo lectura). Puede crear y editar deals, clientes, estimados y proyectos suyos,
--   y subir documentos a leads/<id>/ y jobs/<id>/docs/ en el almacenamiento.
-- La ficha de equipo se vincula por correo: Team → persona → "Login email".
-- ============================================================

alter table public.opsboss_members add column if not exists perms text[];

create or replace function opsboss_private.my_perms() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(perms, array['photos', 'calendar', 'projects']) from public.opsboss_members where user_id = auth.uid()
$$;

-- Alcance del vendedor, calculado una vez por transacción (las políticas se evalúan fila por fila).
create or replace function opsboss_private.sales_scope() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare key text := 'opsboss.scope_u' || replace(coalesce(auth.uid()::text, 'x'), '-', ''); c text := current_setting(key, true);
  t text := opsboss_private.my_tech_id(); me text := opsboss_private.my_email(); v_leads jsonb; v_cust jsonb; v_jobs jsonb; v jsonb;
begin
  if c is not null and c <> '' then return c::jsonb; end if;
  select coalesce(jsonb_agg(id), '[]') into v_leads from public.opsboss_records
    where coll = 'leads' and ((t is not null and data->>'owner' = t) or (me <> '' and lower(data->>'createdBy') = me));
  select coalesce(jsonb_agg(distinct x), '[]') into v_cust from (
    select data->>'customerId' x from public.opsboss_records where coll = 'leads' and v_leads ? id
    union select id from public.opsboss_records where coll = 'customers' and me <> '' and lower(data->>'createdBy') = me
    union select data->>'customerId' from public.opsboss_records where coll = 'jobs' and t is not null and data->>'salesRepId' = t) s where x is not null;
  select coalesce(jsonb_agg(id), '[]') into v_jobs from public.opsboss_records
    where coll = 'jobs' and ((t is not null and data->>'salesRepId' = t) or v_cust ? (data->>'customerId') or v_leads ? coalesce(data->>'leadId', ''));
  v := jsonb_build_object('leads', v_leads, 'customers', v_cust, 'jobs', v_jobs);
  perform set_config(key, v::text, true);
  return v;
end;
$$;

create or replace function opsboss_private.sales_leads() returns setof text language sql stable security definer set search_path = public as $$
  select jsonb_array_elements_text(opsboss_private.sales_scope()->'leads') $$;
create or replace function opsboss_private.sales_jobs() returns setof text language sql stable security definer set search_path = public as $$
  select jsonb_array_elements_text(opsboss_private.sales_scope()->'jobs') $$;

create or replace function opsboss_private.sales_can(p_coll text, p_id text, p_data jsonb, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare s jsonb; t text := opsboss_private.my_tech_id(); me text := opsboss_private.my_email(); mine boolean;
begin
  if p_coll in ('settings', 'techs', 'pricebook') then return not p_write or p_coll = 'settings'; end if;
  if p_coll in ('activity', 'runs', 'enrollments') then return p_write or lower(coalesce(p_data->>'by', '')) = me; end if;
  s := opsboss_private.sales_scope();
  mine := me <> '' and lower(coalesce(p_data->>'createdBy', '')) = me;
  return case p_coll
    when 'leads' then (t is not null and p_data->>'owner' = t) or mine or (not p_write and s->'leads' ? p_id)
    when 'customers' then mine or s->'customers' ? p_id
    when 'estimates' then mine or s->'customers' ? coalesce(p_data->>'customerId', '') or s->'leads' ? coalesce(p_data->>'leadId', '')
    when 'jobs' then (t is not null and p_data->>'salesRepId' = t) or mine or s->'jobs' ? p_id or s->'customers' ? coalesce(p_data->>'customerId', '')
    when 'tasks' then (t is not null and p_data->>'assignee' = t) or mine or s->'customers' ? coalesce(p_data->>'customerId', '')
      or (p_data->'link'->>'kind' = 'lead' and s->'leads' ? coalesce(p_data->'link'->>'id', '')) or (p_data->'link'->>'kind' = 'job' and s->'jobs' ? coalesce(p_data->'link'->>'id', ''))
    when 'appts' then s->'leads' ? coalesce(p_data->>'leadId', '') or s->'customers' ? coalesce(p_data->>'customerId', '')
    when 'alerts' then p_write or (p_data->'link'->>'kind' = 'lead' and s->'leads' ? coalesce(p_data->'link'->>'id', '')) or (p_data->'link'->>'kind' = 'job' and s->'jobs' ? coalesce(p_data->'link'->>'id', ''))
    when 'permits' then s->'jobs' ? coalesce(p_data->>'jobId', '')
    when 'invoices' then not p_write and (s->'jobs' ? coalesce(p_data->>'jobId', '') or s->'customers' ? coalesce(p_data->>'customerId', ''))
    else false end;
end;
$$;

create or replace function opsboss_private.can_read(p_coll text, p_id text, p_data jsonb) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r text := opsboss_private.opsboss_role(); t text;
begin
  if r is null then return false; end if;
  if p_coll in ('comp', 'ledger') or (p_coll = 'settings' and p_id = 'private') then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll in ('pos', 'bills', 'exceptions') then return r in ('owner', 'admin', 'finance', 'ops', 'purchasing'); end if;
  if p_coll = 'compdocs' then return r in ('owner', 'admin', 'ops', 'office', 'finance') or (r in ('tech', 'sub') and p_data->>'techId' = opsboss_private.my_tech_id()); end if;
  if p_coll = 'runs' and r not in ('sales', 'sub', 'tech') then return r in ('owner', 'admin', 'finance', 'ops', 'purchasing') or lower(coalesce(p_data->>'by', '')) = opsboss_private.my_email(); end if;
  if r = 'sales' then return opsboss_private.sales_can(p_coll, p_id, p_data, false); end if;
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
$$;

create or replace function opsboss_private.can_write(p_coll text, p_id text, p_data jsonb) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r text := opsboss_private.opsboss_role(); t text;
begin
  if r is null then return false; end if;
  if p_coll in ('comp', 'ledger') or (p_coll = 'settings' and p_id = 'private') then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll in ('pos', 'bills', 'exceptions') then return r in ('owner', 'admin', 'finance', 'ops', 'purchasing'); end if;
  if p_coll = 'compdocs' then return r in ('owner', 'admin', 'ops', 'office', 'finance') or (r in ('tech', 'sub') and p_data->>'techId' = opsboss_private.my_tech_id() and coalesce(p_data->>'status', 'pending') = 'pending'); end if;
  if r = 'sales' then return opsboss_private.sales_can(p_coll, p_id, p_data, true); end if;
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
$$;

-- Quién creó cada registro (antes de las políticas: así lo que crea un vendedor queda dentro de su alcance).
create or replace function opsboss_private.stamp_creator() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and opsboss_private.my_email() <> '' and not (new.data ? 'createdBy') and new.coll in ('leads', 'customers', 'estimates', 'jobs', 'tasks', 'appts') then
    new.data := new.data || jsonb_build_object('createdBy', opsboss_private.my_email());
  end if;
  return new;
end;
$$;
drop trigger if exists opsboss_a_stamp_creator on public.opsboss_records;
create trigger opsboss_a_stamp_creator before insert on public.opsboss_records for each row execute function opsboss_private.stamp_creator();

-- El técnico (como el subcontratista) solo puede agregar equipo instalado a la ficha del cliente.
create or replace function opsboss_private.field_customer_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := opsboss_private.opsboss_role(); m jsonb;
begin
  if new.coll = 'customers' and r = 'tech' and tg_op = 'UPDATE' then
    m := old.data || jsonb_build_object('equipment', coalesce(new.data->'equipment', old.data->'equipment', '[]'::jsonb));
    if m = old.data then return null; end if;
    new.data := m;
  end if;
  return new;
end;
$$;
drop trigger if exists opsboss_field_customer_guard on public.opsboss_records;
create trigger opsboss_field_customer_guard before update on public.opsboss_records for each row when (new.coll = 'customers') execute function opsboss_private.field_customer_guard();

-- Archivos: fotos de trabajos (jobs/<id>/...) y documentos (leads/<id>/..., jobs/<id>/docs/...).
create or replace function opsboss_private.can_file(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r text := opsboss_private.opsboss_role(); a text := (storage.foldername(p_name))[1]; b text := (storage.foldername(p_name))[2];
begin
  if r is null then return false; end if;
  if r in ('sub', 'tech') then return a = 'jobs' and b in (select opsboss_private.sub_jobs()); end if;
  if r = 'sales' then return (a = 'leads' and b in (select opsboss_private.sales_leads())) or (a = 'jobs' and b in (select opsboss_private.sales_jobs())); end if;
  return true;
end;
$$;
drop policy if exists "opsboss_photos_select" on storage.objects;
drop policy if exists "opsboss_photos_insert" on storage.objects;
drop policy if exists "opsboss_photos_update" on storage.objects;
drop policy if exists "opsboss_photos_delete" on storage.objects;
create policy "opsboss_photos_select" on storage.objects for select to authenticated using (bucket_id = 'opsboss-photos' and opsboss_private.can_file(name, false));
create policy "opsboss_photos_insert" on storage.objects for insert to authenticated with check (bucket_id = 'opsboss-photos' and opsboss_private.can_file(name, true));
create policy "opsboss_photos_update" on storage.objects for update to authenticated using (bucket_id = 'opsboss-photos' and opsboss_private.can_file(name, true)) with check (bucket_id = 'opsboss-photos' and opsboss_private.can_file(name, true));
create policy "opsboss_photos_delete" on storage.objects for delete to authenticated using (bucket_id = 'opsboss-photos' and (
  (select opsboss_private.opsboss_role()) in ('owner', 'admin', 'ops', 'office')
  or ((select opsboss_private.opsboss_role()) = 'sales' and opsboss_private.can_file(name, true) and (storage.foldername(name))[1] in ('leads', 'jobs') and name not like 'jobs/%/req-%')));

-- Acceso de la sesión actual: rol, permisos y ficha de equipo vinculada (lo usa la app al entrar).
create or replace function public.opsboss_my_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('role', opsboss_private.opsboss_role(), 'perms', to_jsonb(opsboss_private.my_perms()), 'techId', opsboss_private.my_tech_id())
$$;
grant execute on function public.opsboss_my_access() to authenticated;

-- Permisos elegidos al invitar: se guardan en la invitación y pasan al miembro cuando la acepta.
alter table public.opsboss_invites add column if not exists perms text[];
create or replace function public.opsboss_invite_set_perms(p_email text, p_perms text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed'; end if;
  update public.opsboss_invites set perms = (select array_agg(x) from unnest(p_perms) x where x in ('photos', 'calendar', 'projects'))
    where email = lower(trim(p_email));
end;
$$;
grant execute on function public.opsboss_invite_set_perms(text, text[]) to authenticated;
create or replace function opsboss_private.member_perms_from_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.perms is null then
    select perms into new.perms from public.opsboss_invites where email = lower(new.email);
  end if;
  return new;
end;
$$;
drop trigger if exists opsboss_member_perms on public.opsboss_members;
create trigger opsboss_member_perms before insert on public.opsboss_members for each row execute function opsboss_private.member_perms_from_invite();

-- Comisiones del vendedor: sus líneas (por repId o por nombre igual al de su ficha de equipo), sin anuladas.
create or replace function public.opsboss_my_commissions() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text := opsboss_private.my_tech_id(); n text;
begin
  if t is null or opsboss_private.opsboss_role() is null then return '[]'::jsonb; end if;
  select lower(trim(data->>'name')) into n from public.opsboss_records where coll = 'techs' and id = t;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', c->>'id', 'jobId', cp.id, 'number', j.data->>'number', 'title', j.data->>'title', 'division', j.data->>'division',
      'customer', cu.data->>'name', 'amount', nullif(c->>'amount', '')::numeric, 'status', c->>'status', 'approvedAt', c->>'approvedAt',
      'paidAt', c->>'paidAt', 'payMethod', c->>'payMethod', 'payRef', c->>'payRef', 'ruleName', c->>'ruleName', 'payWhen', c->>'payWhen')
      order by c->>'approvedAt' desc)
    from public.opsboss_records cp
    cross join lateral jsonb_array_elements(coalesce(cp.data->'commissions', '[]'::jsonb)) c
    left join public.opsboss_records j on j.coll = 'jobs' and j.id = cp.id
    left join public.opsboss_records cu on cu.coll = 'customers' and cu.id = j.data->>'customerId'
    where cp.coll = 'comp' and coalesce(c->>'status', '') <> 'void'
      and (c->>'repId' = t or (n is not null and lower(trim(c->>'rep')) = n))), '[]'::jsonb);
end;
$$;
grant execute on function public.opsboss_my_commissions() to authenticated;

-- Las fotos de campo son solo de técnicos: el vendedor solo sube documentos (leads/<id>/ y jobs/<id>/docs/).
create or replace function opsboss_private.can_file(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r text := opsboss_private.opsboss_role(); a text := (storage.foldername(p_name))[1]; b text := (storage.foldername(p_name))[2]; c text := (storage.foldername(p_name))[3];
begin
  if r is null then return false; end if;
  -- Company documents: company/<folder>/<techId|company>/file — office roles, or the technician for their own folder.
  if a = 'company' then return r in ('owner', 'admin', 'ops', 'office', 'finance') or (r in ('tech', 'sub') and c = opsboss_private.my_tech_id()); end if;
  if r in ('sub', 'tech') then return a = 'jobs' and b in (select opsboss_private.sub_jobs()); end if;
  if r = 'sales' then return (a = 'leads' and b in (select opsboss_private.sales_leads())) or (a = 'jobs' and c = 'docs' and b in (select opsboss_private.sales_jobs())); end if;
  return true;
end;
$$;

-- Portales de permisos e interconexión guardados por el equipo (coll "portals": nombre, link, cómo entrar — nunca contraseñas).
alter table public.opsboss_records drop constraint if exists opsboss_records_coll_check;
alter table public.opsboss_records add constraint opsboss_records_coll_check check (coll = any (array[
  'settings','customers','leads','estimates','jobs','invoices','plans','permits','pricebook','techs','activity','workflows','tasks','pos','bills',
  'ledger','exceptions','runs','alerts','appts','tickets','warranties','comp','enrollments','portals','compdocs']));

-- Company documents (coll "compdocs"): licenses, insurance, vehicles, contractor licenses/insurance.
-- Rules live in can_read / can_write / can_file above: office roles see all; a technician or sub only their own,
-- and can only add or change their own while it is waiting for review (they cannot approve).

-- Fotos de marca para los proposals (portada y equipos). Bucket público: el portal del cliente las carga sin sesión.
-- Solo owner/admin suben, cambian o borran. (Aplicado como migración opsboss_brand_bucket.)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('opsboss-brand', 'opsboss-brand', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists opsboss_brand_insert on storage.objects;
drop policy if exists opsboss_brand_update on storage.objects;
drop policy if exists opsboss_brand_delete on storage.objects;
create policy opsboss_brand_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'opsboss-brand' and (select opsboss_private.opsboss_role()) = any (array['owner','admin']));
create policy opsboss_brand_update on storage.objects for update to authenticated
  using (bucket_id = 'opsboss-brand' and (select opsboss_private.opsboss_role()) = any (array['owner','admin']))
  with check (bucket_id = 'opsboss-brand' and (select opsboss_private.opsboss_role()) = any (array['owner','admin']));
create policy opsboss_brand_delete on storage.objects for delete to authenticated
  using (bucket_id = 'opsboss-brand' and (select opsboss_private.opsboss_role()) = any (array['owner','admin']));
