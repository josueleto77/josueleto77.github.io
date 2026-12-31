-- Tasquill — Part 1d: Payments.
-- 1. New record collections:
--    recurring (recurring invoice schedules), invtpls (invoice templates), orders, paylinks (payment links), coupons,
--    giftcards, previews (product reviews) → "money" roles only: owner, admin, finance, office, ops, ops manager,
--      unless the company turned "Payments & invoices" off for that role.
--    contracts + doctpls (documents & contracts and their templates) → owner, admin, finance, office, ops, ops manager,
--      sales manager (unless "Documents & contracts" is off for the role); a sales rep reads the templates and reads/edits
--      only their own documents (ownerId) until the customer signs. Technicians and subcontractors never see any of it.
-- 2. Public pages (anyone with the private link):
--    pay.html?k=<key>  → opsboss_paylink_info / opsboss_paylink_coupon / opsboss_paylink_checkout. The amount is always
--      computed here from the saved link or product price (never the cost). Checkout matches or creates the contact,
--      creates an order and an invoice, and returns the invoice's portal link, where the customer pays with Stripe
--      (existing opsboss-pay / opsboss-stripe-webhook, no change) or sees the company's payment instructions.
--    sign.html?t=<token> → opsboss_doc_get / opsboss_doc_sign / opsboss_doc_decline (signature with name, IP and browser).
-- 3. opsboss_recurring_run(): creates the invoices that recurring schedules owe, atomically (two people opening Tasquill
--    at the same time can't create the same invoice twice).
-- Safe to run more than once.

create or replace function opsboss_private.pay_role(p_cid uuid, r text) returns boolean language sql stable security definer set search_path = public as $$
  select r in ('owner', 'admin', 'finance', 'office', 'ops', 'ops_manager') and not (r <> 'owner' and opsboss_private.role_denies(p_cid, r, 'invoices')) $$;
create or replace function opsboss_private.doc_role(p_cid uuid, r text) returns boolean language sql stable security definer set search_path = public as $$
  select r in ('owner', 'admin', 'finance', 'office', 'ops', 'ops_manager', 'sales_manager') and not (r <> 'owner' and opsboss_private.role_denies(p_cid, r, 'contracts')) $$;

alter table public.opsboss_records drop constraint if exists opsboss_records_coll_check;
alter table public.opsboss_records add constraint opsboss_records_coll_check check (coll = any (array['settings', 'customers', 'leads', 'estimates', 'jobs',
  'invoices', 'plans', 'permits', 'pricebook', 'techs', 'activity', 'workflows', 'tasks', 'pos', 'bills', 'ledger', 'exceptions', 'runs', 'alerts', 'appts',
  'tickets', 'warranties', 'comp', 'enrollments', 'portals', 'compdocs', 'cwos', 'profiles', 'orgs', 'trash', 'payplans', 'wfevents', 'calendars',
  'recurring', 'invtpls', 'contracts', 'doctpls', 'orders', 'paylinks', 'coupons', 'giftcards', 'previews']));

create or replace function opsboss_private.can_read_as(p_cid uuid, p_coll text, p_id text, p_data jsonb, p_role text, p_my uuid)
 returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
  if p_coll = 'profiles' then return p_id = (select auth.uid())::text or r in ('owner', 'admin') or opsboss_private.role_grants(p_cid, r, 'profiles'); end if;
  if p_coll = 'trash' then return r in ('owner', 'admin'); end if;
  if p_coll = 'orgs' then return r not in ('tech', 'sub') and not (r <> 'owner' and opsboss_private.role_denies(p_cid, r, 'customers')); end if;
  if p_coll = 'calendars' then return true; end if;
  if p_coll in ('recurring', 'invtpls', 'orders', 'paylinks', 'coupons', 'giftcards') then return opsboss_private.pay_role(p_cid, r); end if;
  if p_coll = 'previews' then return opsboss_private.pay_role(p_cid, r) or r = 'marketing'; end if;
  if p_coll in ('contracts', 'doctpls') then return opsboss_private.doc_role(p_cid, r) or (r = 'sales' and (p_coll = 'doctpls' or p_data->>'ownerId' = opsboss_private.my_tech_id())); end if;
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
  if p_coll = 'trash' then return r in ('owner', 'admin'); end if;
  if p_coll = 'orgs' then return r not in ('tech', 'sub', 'finance', 'purchasing') and not (r <> 'owner' and opsboss_private.role_denies(p_cid, r, 'customers')); end if;
  if p_coll = 'calendars' then return r in ('owner', 'admin', 'ops', 'ops_manager', 'office', 'scheduler', 'sales_manager', 'marketing') and not (r <> 'owner' and opsboss_private.role_denies(p_cid, r, 'schedule')); end if;
  if p_coll in ('recurring', 'invtpls', 'orders', 'paylinks', 'coupons', 'giftcards', 'previews') then return opsboss_private.pay_role(p_cid, r); end if;
  if p_coll = 'doctpls' then return opsboss_private.doc_role(p_cid, r); end if;
  if p_coll = 'contracts' then return opsboss_private.doc_role(p_cid, r) or (r = 'sales' and p_data->>'ownerId' = opsboss_private.my_tech_id() and coalesce(p_data->>'status', 'draft') in ('draft', 'sent', 'viewed')); end if;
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



alter table public.opsboss_portal_links drop constraint if exists opsboss_portal_links_kind_check;
alter table public.opsboss_portal_links add constraint opsboss_portal_links_kind_check check (kind = any (array['estimate', 'invoice', 'project', 'cwo', 'doc']));
create index if not exists opsboss_records_paypub_idx on public.opsboss_records ((data->>'pub')) where coll = 'paylinks';

create or replace function opsboss_private.short_id() returns text language sql volatile as $$ select substr(replace(gen_random_uuid()::text, '-', ''), 1, 10) $$;

-- Next document number (invoice "INV-", order "ORD-"), past every number already used. Prefix from Settings › Payments.
create or replace function opsboss_private.next_no(p_cid uuid, p_kind text) returns text language plpgsql security definer set search_path = public as $$
declare s jsonb; v_pre text; v_max integer;
begin
  select data into s from public.opsboss_records where company_id = p_cid and coll = 'settings' and id = 'main' for update;
  s := coalesce(s, '{}'::jsonb);
  v_pre := case p_kind when 'inv' then coalesce(nullif(s->'pay'->>'invPrefix', ''), 'INV-') else coalesce(nullif(s->'pay'->>'ordPrefix', ''), 'ORD-') end;
  select greatest(coalesce(nullif(s->'counters'->>p_kind, '')::int, 0), coalesce(max(nullif(regexp_replace(r.data->>'number', '\D', '', 'g'), '')::bigint), 0)::int)
    into v_max from public.opsboss_records r where r.company_id = p_cid and r.coll = case p_kind when 'inv' then 'invoices' else 'orders' end
    and length(regexp_replace(coalesce(r.data->>'number', ''), '\D', '', 'g')) between 1 and 9;
  v_max := v_max + 1;
  update public.opsboss_records set data = jsonb_set(coalesce(data, '{}'::jsonb), '{counters}', coalesce(data->'counters', '{}'::jsonb) || jsonb_build_object(p_kind, v_max))
    where company_id = p_cid and coll = 'settings' and id = 'main';
  return v_pre || v_max;
end $$;

-- Contact from a public page: match by phone, then email; otherwise create it.
create or replace function opsboss_private.match_contact(p_cid uuid, p_name text, p_email text, p_phone text, p_source text) returns text
language plpgsql security definer set search_path = public as $$
declare cust jsonb; v_id text; v_dig text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
begin
  select r.data into cust from public.opsboss_records r where r.company_id = p_cid and r.coll = 'customers' and length(v_dig) = 10
    and right(regexp_replace(coalesce(r.data->>'phone', ''), '\D', '', 'g'), 10) = v_dig limit 1;
  if cust is null and coalesce(p_email, '') <> '' then
    select r.data into cust from public.opsboss_records r where r.company_id = p_cid and r.coll = 'customers' and lower(r.data->>'email') = p_email limit 1;
  end if;
  if cust is null then
    v_id := opsboss_private.short_id();
    cust := jsonb_build_object('id', v_id, 'name', p_name, 'phone', coalesce(p_phone, ''), 'email', coalesce(p_email, ''), 'address', '', 'city', '', 'zip', '',
      'source', p_source, 'tags', jsonb_build_array(p_source), 'createdAt', opsboss_private.now_iso(), 'notes', '', 'property', '{}'::jsonb, 'equipment', '[]'::jsonb,
      'consent', jsonb_build_object('sms', true, 'email', true, 'call', true));
  else
    v_id := cust->>'id';
    if coalesce(cust->>'phone', '') = '' and coalesce(p_phone, '') <> '' then cust := cust || jsonb_build_object('phone', p_phone); end if;
    if coalesce(cust->>'email', '') = '' and coalesce(p_email, '') <> '' then cust := cust || jsonb_build_object('email', p_email); end if;
  end if;
  insert into public.opsboss_records (company_id, coll, id, data) values (p_cid, 'customers', v_id, cust)
    on conflict (company_id, coll, id) do update set data = excluded.data, updated_at = now();
  return v_id;
end $$;

create or replace function opsboss_private.alert(p_cid uuid, p_kind text, p_title text, p_text text, p_link jsonb) returns void language plpgsql security definer set search_path = public as $$
declare v_id text := opsboss_private.short_id();
begin
  insert into public.opsboss_records (company_id, coll, id, data) values (p_cid, 'alerts', v_id, jsonb_build_object('id', v_id, 'kind', p_kind, 'sev', 'info',
    'ts', opsboss_private.now_iso(), 'title', left(p_title, 200), 'text', left(coalesce(p_text, ''), 300), 'link', p_link, 'readBy', '[]'::jsonb));
end $$;

/* ─── Recurring invoices ─── */
create or replace function opsboss_private.recur_next(p_d date, p_every text) returns date language sql immutable as $$
  select (case p_every when 'week' then p_d + 7 when 'biweek' then p_d + 14 when 'quarter' then p_d + interval '3 months'
    when 'halfyear' then p_d + interval '6 months' when 'year' then p_d + interval '1 year' else p_d + interval '1 month' end)::date $$;

create or replace function public.opsboss_recurring_run() returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := opsboss_private.my_company(); r text := opsboss_private.opsboss_role(); s jsonb; rec record; d jsonb; v_next date; v_today date;
  v_inv text; v_no text; v_made integer := 0; v_n integer; v_tz text;
begin
  if cid is null or not opsboss_private.opsboss_is_member() or not opsboss_private.pay_role(cid, r) or not opsboss_private.company_writable(cid) then return jsonb_build_object('made', 0); end if;
  select data into s from public.opsboss_records where company_id = cid and coll = 'settings' and id = 'main';
  v_tz := coalesce(nullif(s->>'tz', ''), 'America/New_York');
  v_today := (now() at time zone v_tz)::date;
  for rec in select id from public.opsboss_records where company_id = cid and coll = 'recurring' and data->>'status' = 'active'
      and nullif(data->>'next', '') is not null and (data->>'next') <= to_char(v_today, 'YYYY-MM-DD') loop
    select data into d from public.opsboss_records where company_id = cid and coll = 'recurring' and id = rec.id for update;
    -- up to 12 missed periods per run, never past the end
    for i in 1..12 loop
      exit when d->>'status' <> 'active' or nullif(d->>'next', '') is null or (d->>'next')::date > v_today;
      v_n := coalesce(nullif(d->>'count', '')::int, 0);
      if coalesce(nullif(d->>'endAfter', '')::int, 0) > 0 and v_n >= (d->>'endAfter')::int then d := d || jsonb_build_object('status', 'ended'); exit; end if;
      if nullif(d->>'endDate', '') is not null and (d->>'next')::date > (d->>'endDate')::date then d := d || jsonb_build_object('status', 'ended'); exit; end if;
      v_inv := opsboss_private.short_id(); v_no := opsboss_private.next_no(cid, 'inv');
      insert into public.opsboss_records (company_id, coll, id, data) values (cid, 'invoices', v_inv, jsonb_build_object(
        'id', v_inv, 'number', v_no, 'customerId', d->>'customerId', 'jobId', null, 'division', coalesce(nullif(d->>'division', ''), 'hvac'),
        'items', coalesce(d->'items', '[]'::jsonb), 'status', case when coalesce((d->>'autoSend')::boolean, false) then 'sent' else 'draft' end,
        'createdAt', to_char((d->>'next')::date, 'YYYY-MM-DD') || 'T12:00:00.000Z', 'due', to_char((d->>'next')::date + coalesce(nullif(d->>'dueDays', '')::int, 15), 'YYYY-MM-DD'),
        'payments', '[]'::jsonb, 'notes', coalesce(d->>'notes', ''), 'recurringId', rec.id, 'period', d->>'next'));
      d := d || jsonb_build_object('count', v_n + 1, 'last', d->>'next', 'lastInvoiceId', v_inv, 'next', to_char(opsboss_private.recur_next((d->>'next')::date, d->>'every'), 'YYYY-MM-DD'));
      v_made := v_made + 1;
      perform opsboss_private.alert(cid, 'inv.recurring', 'Recurring invoice ' || v_no || ' created', coalesce(d->>'name', ''), jsonb_build_object('kind', 'invoice', 'id', v_inv));
    end loop;
    update public.opsboss_records set data = d, updated_at = now() where company_id = cid and coll = 'recurring' and id = rec.id;
  end loop;
  return jsonb_build_object('made', v_made);
end $$;

/* ─── Documents & contracts: e-signature ─── */
create or replace function public.opsboss_doc_link(p_id text) returns text language plpgsql security definer set search_path = public as $$
declare cid uuid := opsboss_private.my_company(); r text := opsboss_private.opsboss_role(); d jsonb;
begin
  if not opsboss_private.opsboss_is_member() then raise exception 'not allowed'; end if;
  select data into d from public.opsboss_records where company_id = cid and coll = 'contracts' and id = p_id;
  if d is null then raise exception 'record not found'; end if;
  if not coalesce(opsboss_private.doc_role(cid, r) or (r = 'sales' and d->>'ownerId' = opsboss_private.my_tech_id()), false) then raise exception 'not allowed'; end if;
  if d->>'status' in ('void', 'declined') then raise exception 'document is closed'; end if;
  return opsboss_private.link_for(cid, 'doc', p_id);
end $$;

create or replace function opsboss_private.doc_by_token(p_token text, out cid uuid, out rid text, out d jsonb) language plpgsql security definer set search_path = public as $$
declare l record;
begin
  select * into l from public.opsboss_portal_links where token = p_token;
  if l.token is null or l.revoked or l.expires_at < now() or l.kind <> 'doc' then return; end if;
  if not exists (select 1 from public.opsboss_companies where id = l.company_id and status = 'active') then return; end if;
  select data into d from public.opsboss_records where company_id = l.company_id and coll = 'contracts' and id = l.record_id for update;
  if d is null then return; end if;
  cid := l.company_id; rid := l.record_id;
end $$;

create or replace function public.opsboss_doc_get(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare x record; s jsonb; c jsonb;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error', 'invalid'); end if;
  select * into x from opsboss_private.doc_by_token(p_token);
  if x.cid is null then return jsonb_build_object('error', 'invalid'); end if;
  if x.d->>'status' = 'void' then return jsonb_build_object('error', 'void'); end if;
  if x.d->>'status' = 'sent' then
    x.d := x.d || jsonb_build_object('status', 'viewed', 'viewedAt', opsboss_private.now_iso());
    update public.opsboss_records set data = x.d, updated_at = now() where company_id = x.cid and coll = 'contracts' and id = x.rid;
    perform opsboss_private.alert(x.cid, 'doc.viewed', 'Document viewed: ' || coalesce(x.d->>'title', ''), coalesce(x.d->>'number', ''), jsonb_build_object('kind', 'contract', 'id', x.rid));
  end if;
  update public.opsboss_portal_links set view_count = view_count + 1, last_viewed_at = now(), first_viewed_at = coalesce(first_viewed_at, now()) where token = p_token;
  select data into s from public.opsboss_records where company_id = x.cid and coll = 'settings' and id = 'main';
  select data into c from public.opsboss_records where company_id = x.cid and coll = 'customers' and id = x.d->>'customerId';
  return jsonb_build_object('company', opsboss_private.portal_company(coalesce(s, '{}'::jsonb)), 'customer', jsonb_build_object('name', c->>'name'),
    'doc', jsonb_build_object('number', x.d->'number', 'title', x.d->'title', 'body', x.d->'body', 'status', x.d->'status', 'sentAt', x.d->'sentAt',
      'expires', x.d->'expires', 'signedBy', x.d->'signedBy', 'signedAt', x.d->'signedAt', 'declinedAt', x.d->'declinedAt'));
end $$;

create or replace function public.opsboss_doc_sign(p_token text, p_name text, p_signature text) returns jsonb language plpgsql security definer set search_path = public as $$
declare x record; m jsonb := opsboss_private.req_meta(); v_now text := opsboss_private.now_iso();
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error', 'invalid'); end if;
  select * into x from opsboss_private.doc_by_token(p_token);
  if x.cid is null or not opsboss_private.company_writable(x.cid) then return jsonb_build_object('error', 'invalid'); end if;
  if x.d->>'status' = 'signed' then return jsonb_build_object('error', 'already'); end if;
  if x.d->>'status' not in ('sent', 'viewed') then return jsonb_build_object('error', 'closed'); end if;
  if nullif(x.d->>'expires', '') is not null and (x.d->>'expires')::date < current_date then return jsonb_build_object('error', 'expired'); end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 120 then return jsonb_build_object('error', 'name'); end if;
  if p_signature is null or p_signature not like 'data:image/png;base64,%' or length(p_signature) > 400000 then return jsonb_build_object('error', 'signature'); end if;
  x.d := x.d || jsonb_build_object('status', 'signed', 'signedBy', trim(p_name), 'signedAt', v_now, 'signedIp', m->>'ip', 'signedUa', left(coalesce(m->>'ua', ''), 300));
  update public.opsboss_records set data = x.d, updated_at = now() where company_id = x.cid and coll = 'contracts' and id = x.rid;
  insert into public.opsboss_portal_events (company_id, token, kind, record_id, event, signer_name, signature, ip, user_agent)
    values (x.cid, p_token, 'doc', x.rid, 'signed', trim(p_name), p_signature, m->>'ip', m->>'ua');
  perform opsboss_private.alert(x.cid, 'doc.signed', '✍ Signed: ' || coalesce(x.d->>'title', ''), trim(p_name) || ' · ' || coalesce(x.d->>'number', ''), jsonb_build_object('kind', 'contract', 'id', x.rid));
  return jsonb_build_object('ok', true, 'signedAt', v_now);
end $$;

create or replace function public.opsboss_doc_decline(p_token text, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare x record; m jsonb := opsboss_private.req_meta();
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error', 'invalid'); end if;
  select * into x from opsboss_private.doc_by_token(p_token);
  if x.cid is null or not opsboss_private.company_writable(x.cid) then return jsonb_build_object('error', 'invalid'); end if;
  if x.d->>'status' not in ('sent', 'viewed') then return jsonb_build_object('error', 'closed'); end if;
  x.d := x.d || jsonb_build_object('status', 'declined', 'declinedAt', opsboss_private.now_iso(), 'declineReason', left(coalesce(p_reason, ''), 1000));
  update public.opsboss_records set data = x.d, updated_at = now() where company_id = x.cid and coll = 'contracts' and id = x.rid;
  insert into public.opsboss_portal_events (company_id, token, kind, record_id, event, reason, ip, user_agent) values (x.cid, p_token, 'doc', x.rid, 'declined', left(coalesce(p_reason, ''), 1000), m->>'ip', m->>'ua');
  perform opsboss_private.alert(x.cid, 'doc.declined', 'Declined: ' || coalesce(x.d->>'title', ''), left(coalesce(p_reason, ''), 200), jsonb_build_object('kind', 'contract', 'id', x.rid));
  return jsonb_build_object('ok', true);
end $$;

/* ─── Payment links ─── */
create or replace function opsboss_private.paylink(p_key text, out cid uuid, out pl jsonb, out s jsonb, out prod jsonb) language plpgsql stable security definer set search_path = public as $$
begin
  if p_key is null or p_key !~ '^[a-z0-9]{16,64}$' then return; end if;
  select r.company_id, r.data into cid, pl from public.opsboss_records r join public.opsboss_companies co on co.id = r.company_id and co.status = 'active'
    where r.coll = 'paylinks' and r.data->>'pub' = p_key and coalesce((r.data->>'active')::boolean, true) limit 1;
  if cid is null then return; end if;
  select data into s from public.opsboss_records where company_id = cid and coll = 'settings' and id = 'main';
  s := coalesce(s, '{}'::jsonb);
  if pl->>'mode' = 'product' then select data into prod from public.opsboss_records where company_id = cid and coll = 'pricebook' and id = pl->>'productId'; end if;
end $$;

-- Unit price of a link: its own amount, or the product's sale price (never its cost).
create or replace function opsboss_private.paylink_price(pl jsonb, prod jsonb) returns numeric language sql immutable as $$
  select round(greatest(coalesce(case when pl->>'mode' = 'product' then nullif(prod->>'price', '')::numeric else nullif(pl->>'amount', '')::numeric end, 0), 0), 2) $$;

create or replace function public.opsboss_paylink_info(p_key text) returns jsonb language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from opsboss_private.paylink(p_key);
  if x.cid is null or (x.pl->>'mode' = 'product' and x.prod is null) then return jsonb_build_object('error', 'invalid'); end if;
  return jsonb_build_object('company', opsboss_private.portal_company(x.s) || jsonb_build_object('taxRate', coalesce(nullif(x.s->>'taxRate', '')::numeric, 0),
      'currency', coalesce(nullif(x.s->'pay'->>'currency', ''), 'USD'), 'paymentsEnabled', coalesce((x.s->>'paymentsEnabled')::boolean, false)),
    'link', jsonb_build_object('title', coalesce(nullif(x.pl->>'title', ''), x.prod->>'name', 'Payment'), 'desc', coalesce(nullif(x.pl->>'desc', ''), x.prod->>'description', ''),
      'price', opsboss_private.paylink_price(x.pl, x.prod), 'unit', case when x.pl->>'mode' = 'product' then coalesce(x.prod->>'unit', '') else '' end,
      'qty', coalesce((x.pl->>'allowQty')::boolean, false), 'maxQty', least(greatest(coalesce(nullif(x.pl->>'maxQty', '')::int, 10), 1), 999),
      'coupons', coalesce((x.pl->>'allowCoupon')::boolean, false), 'tax', coalesce((x.pl->>'tax')::boolean, true),
      'image', case when coalesce(x.prod->>'image', x.pl->>'image', '') ~ '^https://' then coalesce(x.prod->>'image', x.pl->>'image') end));
end $$;

-- Coupon for a link and subtotal → discount in dollars (0 = not valid).
create or replace function opsboss_private.coupon_off(p_cid uuid, p_code text, p_sub numeric, p_link text, out off numeric, out cp jsonb) language plpgsql stable security definer set search_path = public as $$
begin
  off := 0;
  select data into cp from public.opsboss_records where company_id = p_cid and coll = 'coupons' and upper(data->>'code') = upper(trim(coalesce(p_code, ''))) limit 1;
  if cp is null or not coalesce((cp->>'active')::boolean, true) then cp := null; return; end if;
  if nullif(cp->>'expires', '') is not null and (cp->>'expires')::date < current_date then cp := null; return; end if;
  if nullif(cp->>'starts', '') is not null and (cp->>'starts')::date > current_date then cp := null; return; end if;
  if coalesce(nullif(cp->>'maxUses', '')::int, 0) > 0 and coalesce(nullif(cp->>'used', '')::int, 0) >= (cp->>'maxUses')::int then cp := null; return; end if;
  if p_sub < coalesce(nullif(cp->>'minAmount', '')::numeric, 0) then cp := null; return; end if;
  if jsonb_typeof(cp->'links') = 'array' and jsonb_array_length(cp->'links') > 0 and not (cp->'links' ? p_link) then cp := null; return; end if;
  off := case when cp->>'type' = 'fixed' then coalesce(nullif(cp->>'value', '')::numeric, 0) else p_sub * least(greatest(coalesce(nullif(cp->>'value', '')::numeric, 0), 0), 100) / 100 end;
  off := round(least(greatest(off, 0), p_sub), 2);
end $$;

create or replace function public.opsboss_paylink_coupon(p_key text, p_code text, p_qty integer) returns jsonb language plpgsql security definer set search_path = public as $$
declare x record; c record; v_sub numeric;
begin
  select * into x from opsboss_private.paylink(p_key);
  if x.cid is null or not coalesce((x.pl->>'allowCoupon')::boolean, false) or length(coalesce(p_code, '')) not between 2 and 40 then return jsonb_build_object('ok', false); end if;
  v_sub := opsboss_private.paylink_price(x.pl, x.prod) * greatest(least(coalesce(p_qty, 1), 999), 1);
  select * into c from opsboss_private.coupon_off(x.cid, p_code, v_sub, x.pl->>'id');
  if c.cp is null or c.off <= 0 then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'off', c.off, 'label', case when c.cp->>'type' = 'fixed' then '$' || (c.cp->>'value') || ' off' else (c.cp->>'value') || '% off' end);
end $$;

create or replace function public.opsboss_paylink_checkout(p_key text, p_qty integer, p_name text, p_email text, p_phone text, p_coupon text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record; c record; v_qty integer; v_price numeric; v_sub numeric; v_off numeric := 0; v_items jsonb; v_cust text; v_inv text; v_ord text; v_no text; v_ono text;
  v_name text := trim(coalesce(p_name, '')); v_email text := lower(trim(coalesce(p_email, ''))); v_phone text := trim(coalesce(p_phone, ''));
  v_dig text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10); v_now text := opsboss_private.now_iso(); v_title text; v_tax boolean;
begin
  select * into x from opsboss_private.paylink(p_key);
  if x.cid is null or (x.pl->>'mode' = 'product' and x.prod is null) or not opsboss_private.company_writable(x.cid) then return jsonb_build_object('error', 'invalid'); end if;
  if length(v_name) < 2 or length(v_name) > 120 then return jsonb_build_object('error', 'name'); end if;
  if v_email = '' or length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('error', 'email'); end if;
  if v_phone <> '' and (length(v_phone) > 40 or length(v_dig) < 10) then return jsonb_build_object('error', 'phone'); end if;
  v_qty := case when coalesce((x.pl->>'allowQty')::boolean, false) then greatest(least(coalesce(p_qty, 1), least(greatest(coalesce(nullif(x.pl->>'maxQty', '')::int, 10), 1), 999)), 1) else 1 end;
  v_price := opsboss_private.paylink_price(x.pl, x.prod);
  if v_price <= 0 then return jsonb_build_object('error', 'invalid'); end if;
  perform pg_advisory_xact_lock(hashtext('opsboss-paylink:' || x.cid));
  -- Abuse limits: 5 checkouts a day per email, 100 an hour per link.
  if (select count(*) from public.opsboss_records o where o.company_id = x.cid and o.coll = 'orders' and o.data->>'source' = 'paylink'
      and opsboss_private.ts(o.data->>'createdAt') > now() - interval '1 day' and lower(o.data->'buyer'->>'email') = v_email) >= 5
    or (select count(*) from public.opsboss_records o where o.company_id = x.cid and o.coll = 'orders' and o.data->>'paylinkId' = x.pl->>'id'
      and opsboss_private.ts(o.data->>'createdAt') > now() - interval '1 hour') >= 100 then return jsonb_build_object('error', 'limit'); end if;
  v_sub := round(v_price * v_qty, 2);
  v_title := coalesce(nullif(x.pl->>'title', ''), x.prod->>'name', 'Payment');
  v_tax := coalesce((x.pl->>'tax')::boolean, true);
  -- Lines are stored before tax; the portal adds the company tax rate. A link without tax divides it back out.
  v_items := jsonb_build_array(jsonb_build_object('id', opsboss_private.short_id(), 'name', v_title, 'qty', v_qty,
    'price', case when v_tax then v_price else round(v_price / (1 + coalesce(nullif(x.s->>'taxRate', '')::numeric, 0) / 100), 4) end,
    'pbId', case when x.pl->>'mode' = 'product' then x.pl->>'productId' end));
  if coalesce(trim(p_coupon), '') <> '' and coalesce((x.pl->>'allowCoupon')::boolean, false) then
    select * into c from opsboss_private.coupon_off(x.cid, p_coupon, v_sub, x.pl->>'id');
    if c.cp is null or c.off <= 0 then return jsonb_build_object('error', 'coupon'); end if;
    v_off := c.off;
    v_items := v_items || jsonb_build_array(jsonb_build_object('id', opsboss_private.short_id(), 'name', 'Coupon ' || upper(c.cp->>'code'), 'qty', 1,
      'price', -case when v_tax then v_off else round(v_off / (1 + coalesce(nullif(x.s->>'taxRate', '')::numeric, 0) / 100), 4) end, 'coupon', c.cp->>'id'));
    update public.opsboss_records set data = data || jsonb_build_object('used', coalesce(nullif(data->>'used', '')::int, 0) + 1), updated_at = now()
      where company_id = x.cid and coll = 'coupons' and id = c.cp->>'id';
  end if;
  v_cust := opsboss_private.match_contact(x.cid, v_name, v_email, v_phone, 'Payment link');
  v_inv := opsboss_private.short_id(); v_no := opsboss_private.next_no(x.cid, 'inv');
  v_ord := opsboss_private.short_id(); v_ono := opsboss_private.next_no(x.cid, 'ord');
  insert into public.opsboss_records (company_id, coll, id, data) values (x.cid, 'invoices', v_inv, jsonb_build_object('id', v_inv, 'number', v_no, 'customerId', v_cust,
    'jobId', null, 'division', coalesce(nullif(x.pl->>'division', ''), nullif(x.prod->>'division', ''), 'solar'), 'items', v_items, 'status', 'sent', 'createdAt', v_now,
    'due', to_char(current_date, 'YYYY-MM-DD'), 'payments', '[]'::jsonb, 'notes', '', 'orderId', v_ord, 'source', 'paylink'));
  insert into public.opsboss_records (company_id, coll, id, data) values (x.cid, 'orders', v_ord, jsonb_build_object('id', v_ord, 'number', v_ono, 'source', 'paylink',
    'paylinkId', x.pl->>'id', 'customerId', v_cust, 'invoiceId', v_inv, 'items', v_items, 'subtotal', v_sub, 'discount', v_off, 'coupon', case when v_off > 0 then upper(p_coupon) end,
    'status', 'open', 'fulfillment', 'unfulfilled', 'createdAt', v_now, 'buyer', jsonb_build_object('name', v_name, 'email', v_email, 'phone', v_phone)));
  perform opsboss_private.alert(x.cid, 'order.new', 'New order ' || v_ono || ' — ' || v_name, v_title || ' × ' || v_qty, jsonb_build_object('kind', 'order', 'id', v_ord));
  return jsonb_build_object('ok', true, 'token', opsboss_private.link_for(x.cid, 'invoice', v_inv), 'number', v_ono);
end $$;

revoke all on function opsboss_private.pay_role(uuid, text), opsboss_private.doc_role(uuid, text), opsboss_private.short_id(), opsboss_private.next_no(uuid, text),
  opsboss_private.match_contact(uuid, text, text, text, text), opsboss_private.alert(uuid, text, text, text, jsonb), opsboss_private.recur_next(date, text),
  opsboss_private.doc_by_token(text), opsboss_private.paylink(text), opsboss_private.paylink_price(jsonb, jsonb), opsboss_private.coupon_off(uuid, text, numeric, text) from public, anon, authenticated;
revoke all on function public.opsboss_recurring_run(), public.opsboss_doc_link(text), public.opsboss_doc_get(text), public.opsboss_doc_sign(text, text, text),
  public.opsboss_doc_decline(text, text), public.opsboss_paylink_info(text), public.opsboss_paylink_coupon(text, text, integer),
  public.opsboss_paylink_checkout(text, integer, text, text, text, text) from public, anon;
grant execute on function public.opsboss_recurring_run(), public.opsboss_doc_link(text) to authenticated;
grant execute on function public.opsboss_doc_get(text), public.opsboss_doc_sign(text, text, text), public.opsboss_doc_decline(text, text),
  public.opsboss_paylink_info(text), public.opsboss_paylink_coupon(text, text, integer), public.opsboss_paylink_checkout(text, integer, text, text, text, text) to anon, authenticated;
