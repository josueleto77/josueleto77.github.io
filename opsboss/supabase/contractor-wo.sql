-- Tasquill — Work orders para contratistas (coll "cwos").
-- El contratista recibe un link privado (sin cuenta) y ve SOLO w.pub: lo que la empresa decidió mostrarle
-- (alcance, fotos, materiales, pago, fecha, acceso, entregables). Nunca precios del cliente ni márgenes.
-- Desde el link puede aceptar con firma, rechazar, marcar inicio y reportar terminado.

alter table public.opsboss_portal_links drop constraint if exists opsboss_portal_links_kind_check;
alter table public.opsboss_portal_links add constraint opsboss_portal_links_kind_check check (kind in ('estimate', 'invoice', 'project', 'cwo'));

-- Quién ve los work orders dentro de la app (llevan el pago al contratista).
create or replace function opsboss_private.can_read_as(p_cid uuid, p_coll text, p_id text, p_data jsonb, p_role text, p_my uuid)
 returns boolean language plpgsql stable security definer set search_path to 'public'
as $function$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
  if p_coll in ('comp', 'ledger') or (p_coll = 'settings' and p_id = 'private') then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll in ('pos', 'bills', 'exceptions') then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'); end if;
  if p_coll = 'cwos' then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing', 'office') or (r = 'sub' and p_data->>'contractorId' = opsboss_private.my_tech_id()); end if;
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
 returns boolean language plpgsql stable security definer set search_path to 'public'
as $function$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
  if not opsboss_private.company_writable(p_cid) then return false; end if;
  if p_coll in ('comp', 'ledger') or (p_coll = 'settings' and p_id = 'private') then return r in ('owner', 'admin', 'finance'); end if;
  if p_coll in ('pos', 'bills', 'exceptions') then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'); end if;
  if p_coll = 'cwos' then return r in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing', 'office'); end if;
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

-- Crear link: ahora también para work orders (solo quien puede editarlos).
create or replace function public.opsboss_portal_link(p_kind text, p_id text) returns text language plpgsql security definer set search_path = public
as $$
declare cid uuid := opsboss_private.my_company();
begin
  if not opsboss_private.opsboss_is_member() or opsboss_private.opsboss_role() = 'sub' then raise exception 'not allowed'; end if;
  if p_kind not in ('estimate', 'invoice', 'project', 'cwo') then raise exception 'bad kind'; end if;
  if p_kind = 'cwo' and opsboss_private.opsboss_role() not in ('owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing', 'office') then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.opsboss_records where company_id = cid and coll = case p_kind when 'estimate' then 'estimates' when 'invoice' then 'invoices' when 'cwo' then 'cwos' else 'jobs' end and id = p_id) then
    raise exception 'record not found';
  end if;
  return opsboss_private.link_for(cid, p_kind, p_id);
end $$;

-- Lo que ve el contratista.
create or replace function public.opsboss_cwo_get(p_token text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare l record; r jsonb; s jsonb;
begin
  select * into l from public.opsboss_portal_links where token = p_token;
  if l.token is null or l.revoked or l.expires_at < now() or l.kind <> 'cwo' then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.opsboss_companies where id = l.company_id and status = 'active') then return jsonb_build_object('error', 'invalid'); end if;
  select data into r from public.opsboss_records where company_id = l.company_id and coll = 'cwos' and id = l.record_id;
  if r is null or r->>'status' = 'cancelled' then return jsonb_build_object('error', 'missing'); end if;
  select data into s from public.opsboss_records where company_id = l.company_id and coll = 'settings' and id = 'main';
  update public.opsboss_portal_links set view_count = view_count + 1, last_viewed_at = now(), first_viewed_at = coalesce(first_viewed_at, now()) where token = p_token;
  if r->>'status' = 'sent' then
    update public.opsboss_records set data = data || jsonb_build_object('status', 'viewed', 'viewedAt', opsboss_private.now_iso())
      where company_id = l.company_id and coll = 'cwos' and id = l.record_id;
    r := r || jsonb_build_object('status', 'viewed');
  end if;
  return jsonb_build_object('company', opsboss_private.portal_company(s), 'wo', coalesce(r->'pub', '{}'::jsonb) || jsonb_build_object(
    'number', r->'number', 'status', r->'status', 'signedBy', r->'signedBy', 'acceptedAt', r->'acceptedAt', 'declinedAt', r->'declinedAt',
    'startedAt', r->'startedAt', 'completedAt', r->'completedAt', 'completionNote', r->'completionNote', 'sentAt', r->'sentAt'));
end $$;

-- Respuesta del contratista: accept (firma), decline, start, complete.
create or replace function public.opsboss_cwo_respond(p_token text, p_action text, p_name text, p_signature text, p_note text) returns jsonb language plpgsql security definer set search_path = public
as $$
declare l record; r jsonb; st text; v_now text := opsboss_private.now_iso(); m jsonb := opsboss_private.req_meta(); patch jsonb; ev text;
begin
  select * into l from public.opsboss_portal_links where token = p_token;
  if l.token is null or l.revoked or l.expires_at < now() or l.kind <> 'cwo' then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.opsboss_companies where id = l.company_id and status = 'active') then return jsonb_build_object('error', 'invalid'); end if;
  select data into r from public.opsboss_records where company_id = l.company_id and coll = 'cwos' and id = l.record_id for update;
  if r is null then return jsonb_build_object('error', 'missing'); end if;
  st := coalesce(r->>'status', 'draft');
  if p_action = 'accept' then
    if st not in ('sent', 'viewed') then return jsonb_build_object('error', 'state'); end if;
    if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 120 then return jsonb_build_object('error', 'name'); end if;
    if p_signature is null or p_signature not like 'data:image/png;base64,%' or length(p_signature) > 400000 then return jsonb_build_object('error', 'signature'); end if;
    patch := jsonb_build_object('status', 'accepted', 'acceptedAt', v_now, 'signedBy', trim(p_name), 'signIp', m->>'ip'); ev := 'accepted';
  elsif p_action = 'decline' then
    if st not in ('sent', 'viewed') then return jsonb_build_object('error', 'state'); end if;
    patch := jsonb_build_object('status', 'declined', 'declinedAt', v_now, 'declineReason', left(coalesce(p_note, ''), 1000)); ev := 'declined';
  elsif p_action = 'start' then
    if st <> 'accepted' then return jsonb_build_object('error', 'state'); end if;
    patch := jsonb_build_object('status', 'in_progress', 'startedAt', v_now); ev := 'started';
  elsif p_action = 'complete' then
    if st not in ('accepted', 'in_progress') then return jsonb_build_object('error', 'state'); end if;
    patch := jsonb_build_object('status', 'completed', 'completedAt', v_now, 'completionNote', left(coalesce(p_note, ''), 2000)); ev := 'completed';
  else return jsonb_build_object('error', 'action'); end if;
  patch := patch || jsonb_build_object('log', coalesce(r->'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', v_now, 'text', 'Contractor ' || ev || case when ev = 'accepted' then ' — signed by ' || trim(p_name) else '' end || case when coalesce(p_note, '') <> '' then ': ' || left(p_note, 300) else '' end)));
  update public.opsboss_records set data = r || patch where company_id = l.company_id and coll = 'cwos' and id = l.record_id;
  insert into public.opsboss_portal_events (company_id, token, kind, record_id, event, signer_name, signature, reason, ip, user_agent)
    values (l.company_id, p_token, 'cwo', l.record_id, ev, case when ev = 'accepted' then trim(p_name) end, case when ev = 'accepted' then p_signature end, left(coalesce(p_note, ''), 1000), m->>'ip', m->>'ua');
  return jsonb_build_object('ok', true, 'status', patch->>'status');
end $$;

revoke all on function public.opsboss_cwo_get(text) from public;
revoke all on function public.opsboss_cwo_respond(text, text, text, text, text) from public;
grant execute on function public.opsboss_cwo_get(text) to anon, authenticated;
grant execute on function public.opsboss_cwo_respond(text, text, text, text, text) to anon, authenticated;

-- La tabla de registros acepta la colección nueva.
alter table public.opsboss_records drop constraint if exists opsboss_records_coll_check;
alter table public.opsboss_records add constraint opsboss_records_coll_check check (coll = any (array['settings','customers','leads','estimates','jobs','invoices','plans','permits','pricebook','techs','activity','workflows','tasks','pos','bills','ledger','exceptions','runs','alerts','appts','tickets','warranties','comp','enrollments','portals','compdocs','cwos']));
