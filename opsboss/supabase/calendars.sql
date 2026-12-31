-- Tasquill — Part 1c: Calendars.
-- 1. New record collection 'calendars' (booking calendars). Everyone in the company can read them (the calendar view
--    needs them); owner, admin, ops, office, scheduler, sales manager and marketing can edit them, unless the company
--    turned "Calendar" off for that role.
-- 2. Public booking page (book.html?k=<key>): two functions anyone can call with a calendar's public key.
--    opsboss_book_info returns only what the page needs (calendar rules, staff first names, busy times without details).
--    opsboss_book_create re-checks every rule on the server (hours, notice, range, buffers, conflicts, daily limit,
--    capacity, rate limit), then creates or matches the contact, opens a lead if there is none, books the appointment,
--    alerts the team and raises the "Appointment booked" workflow trigger.
-- Everything else in can_read_as / can_write_as is unchanged from contacts.sql. Safe to run more than once.

alter table public.opsboss_records drop constraint if exists opsboss_records_coll_check;
alter table public.opsboss_records add constraint opsboss_records_coll_check check (coll = any (array['settings', 'customers', 'leads', 'estimates', 'jobs',
  'invoices', 'plans', 'permits', 'pricebook', 'techs', 'activity', 'workflows', 'tasks', 'pos', 'bills', 'ledger', 'exceptions', 'runs', 'alerts', 'appts',
  'tickets', 'warranties', 'comp', 'enrollments', 'portals', 'compdocs', 'cwos', 'profiles', 'orgs', 'trash', 'payplans', 'wfevents', 'calendars']));

create or replace function opsboss_private.can_read_as(p_cid uuid, p_coll text, p_id text, p_data jsonb, p_role text, p_my uuid)
 returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
  if p_coll = 'profiles' then return p_id = (select auth.uid())::text or r in ('owner', 'admin') or opsboss_private.role_grants(p_cid, r, 'profiles'); end if;
  if p_coll = 'trash' then return r in ('owner', 'admin'); end if;
  if p_coll = 'orgs' then return r not in ('tech', 'sub') and not (r <> 'owner' and opsboss_private.role_denies(p_cid, r, 'customers')); end if;
  if p_coll = 'calendars' then return true; end if;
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


create index if not exists opsboss_records_calpub_idx on public.opsboss_records ((data->>'pub')) where coll = 'calendars';

-- Safe timestamp: bad or empty text → null instead of an error.
create or replace function opsboss_private.ts(p text) returns timestamptz language plpgsql immutable as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}[T ]\d' then return null; end if;
  return p::timestamptz;
exception when others then return null;
end $$;

create or replace function opsboss_private.hm(p text) returns integer language sql immutable as $$
  select case when p ~ '^\d{1,2}:\d{2}$' then split_part(p, ':', 1)::int * 60 + split_part(p, ':', 2)::int end
$$;

-- Does a slot of p_mins minutes starting at local time p_l fit the weekly hours (p_av: {"0".."6": [["09:00","17:00"], …]})
-- or that date's special hours (p_ov: [{date, hours: [...]}], empty hours = closed)? p_step > 0 also requires the start to
-- fall on the slot grid of its window. p_av null = no limits (a user without personal hours).
create or replace function opsboss_private.in_hours(p_av jsonb, p_ov jsonb, p_l timestamp, p_mins integer, p_step integer) returns boolean
language plpgsql immutable as $$
declare w jsonb; x jsonb; s integer := extract(hour from p_l)::int * 60 + extract(minute from p_l)::int; a integer; b integer;
begin
  if p_av is null or jsonb_typeof(p_av) <> 'object' then return true; end if;
  select o->'hours' into w from jsonb_array_elements(case when jsonb_typeof(p_ov) = 'array' then p_ov else '[]'::jsonb end) o
    where o->>'date' = to_char(p_l, 'YYYY-MM-DD') limit 1;
  if w is null then w := p_av->(extract(dow from p_l)::int::text); end if;
  if w is null or jsonb_typeof(w) <> 'array' then return false; end if;
  for x in select * from jsonb_array_elements(w) loop
    a := opsboss_private.hm(x->>0); b := opsboss_private.hm(x->>1);
    if a is not null and b is not null and s >= a and s + p_mins <= b and (coalesce(p_step, 0) <= 0 or (s - a) % p_step = 0) then return true; end if;
  end loop;
  return false;
end $$;

-- Is this team member (tech id) busy between p_s and p_e? Appointments, time blocks and scheduled jobs count.
create or replace function opsboss_private.book_busy(p_cid uuid, p_tid text, p_s timestamptz, p_e timestamptz, p_skip text default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.opsboss_records a where a.company_id = p_cid and a.coll = 'appts' and a.id is distinct from p_skip
      and coalesce(a.data->>'status', 'booked') <> 'cancelled' and (a.data->>'techId' = p_tid or coalesce(a.data->'techIds' ? p_tid, false))
      and opsboss_private.ts(a.data->>'start') < p_e
      and coalesce(opsboss_private.ts(a.data->>'end'), opsboss_private.ts(a.data->>'start') + interval '1 hour') > p_s)
  or exists (select 1 from public.opsboss_records j where j.company_id = p_cid and j.coll = 'jobs' and coalesce(j.data->'techIds' ? p_tid, false)
      and coalesce(j.data->>'status', '') not in ('cancelled', 'unscheduled')
      and opsboss_private.ts(j.data->>'start') < p_e
      and opsboss_private.ts(j.data->>'start') + make_interval(mins => (coalesce(nullif(j.data->>'duration', '')::numeric, 2) * 60)::int) > p_s)
$$;

create or replace function opsboss_private.book_cal(p_key text, out cid uuid, out cal jsonb, out tz text, out st jsonb)
language sql stable security definer set search_path = public as $$
  select r.company_id, r.data,
    coalesce(nullif(s.data->>'timezone', ''), nullif(s.data->>'tz', ''), nullif(s.data->'bp'->>'timezone', ''), 'America/New_York'), coalesce(s.data, '{}'::jsonb)
  from public.opsboss_records r
  join public.opsboss_companies c on c.id = r.company_id and c.status = 'active' and c.deleted_at is null
  left join public.opsboss_records s on s.company_id = r.company_id and s.coll = 'settings' and s.id = 'main'
  where length(coalesce(p_key, '')) >= 16 and r.coll = 'calendars' and r.data->>'pub' = p_key and coalesce(r.data->>'active', 'true') <> 'false'
  limit 1
$$;

create or replace function public.opsboss_book_info(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b record; c jsonb; us jsonb := '[]'::jsonb; busy jsonb := '[]'::jsonb; taken jsonb; days jsonb; v_to timestamptz; i integer := 0; u jsonb; t jsonb; ua jsonb;
begin
  select * into b from opsboss_private.book_cal(p_key);
  if b.cid is null then return jsonb_build_object('error', 'invalid'); end if;
  c := b.cal;
  v_to := now() + make_interval(days => least(greatest(coalesce(nullif(c->>'rangeDays', '')::int, 30), 1), 180));
  for u in select * from jsonb_array_elements(coalesce(c->'users', '[]'::jsonb)) loop
    select r.data into t from public.opsboss_records r where r.company_id = b.cid and r.coll = 'techs' and r.id = u->>'id';
    if t is not null then
      ua := b.st->'calPrefs'->'userAvail'->(u->>'id');
      us := us || jsonb_build_array(jsonb_build_object('name', split_part(coalesce(t->>'name', ''), ' ', 1), 'avail', ua->'avail', 'overrides', ua->'overrides'));
      busy := busy || coalesce((select jsonb_agg(jsonb_build_object('u', i, 's', x.s, 'e', x.e)) from (
          select opsboss_private.ts(a.data->>'start') s, coalesce(opsboss_private.ts(a.data->>'end'), opsboss_private.ts(a.data->>'start') + interval '1 hour') e
            from public.opsboss_records a where a.company_id = b.cid and a.coll = 'appts' and coalesce(a.data->>'status', 'booked') <> 'cancelled'
            and (a.data->>'techId' = u->>'id' or coalesce(a.data->'techIds' ? (u->>'id'), false))
          union all
          select opsboss_private.ts(j.data->>'start'), opsboss_private.ts(j.data->>'start') + make_interval(mins => (coalesce(nullif(j.data->>'duration', '')::numeric, 2) * 60)::int)
            from public.opsboss_records j where j.company_id = b.cid and j.coll = 'jobs' and coalesce(j.data->'techIds' ? (u->>'id'), false)
            and coalesce(j.data->>'status', '') not in ('cancelled', 'unscheduled')) x
        where x.s is not null and x.e > now() and x.s < v_to), '[]'::jsonb);
      i := i + 1;
    end if;
  end loop;
  -- Appointments on this calendar itself (calendars without team members, classes and events).
  busy := busy || coalesce((select jsonb_agg(jsonb_build_object('u', -1, 's', x.s, 'e', x.e)) from (
      select opsboss_private.ts(a.data->>'start') s, coalesce(opsboss_private.ts(a.data->>'end'), opsboss_private.ts(a.data->>'start') + interval '1 hour') e
      from public.opsboss_records a where a.company_id = b.cid and a.coll = 'appts' and a.data->>'calendarId' = c->>'id' and coalesce(a.data->>'status', 'booked') <> 'cancelled') x
    where x.s is not null and x.e > now() and x.s < v_to), '[]'::jsonb);
  select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) into taken from (
    select a.data->>'start' k, count(*) n from public.opsboss_records a where a.company_id = b.cid and a.coll = 'appts' and a.data->>'calendarId' = c->>'id'
      and coalesce(a.data->>'status', 'booked') <> 'cancelled' and opsboss_private.ts(a.data->>'start') > now() group by 1) q;
  select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) into days from (
    select to_char(opsboss_private.ts(a.data->>'start') at time zone b.tz, 'YYYY-MM-DD') k, count(*) n from public.opsboss_records a
      where a.company_id = b.cid and a.coll = 'appts' and a.data->>'calendarId' = c->>'id' and coalesce(a.data->>'status', 'booked') <> 'cancelled'
      and opsboss_private.ts(a.data->>'start') > now() - interval '1 day' group by 1) q;
  return jsonb_build_object(
    'cal', jsonb_build_object('name', c->'name', 'desc', c->'desc', 'type', coalesce(c->>'type', 'personal'), 'duration', coalesce(nullif(c->>'duration', '')::int, 30),
      'interval', coalesce(nullif(c->>'interval', '')::int, nullif(c->>'duration', '')::int, 30), 'bufBefore', coalesce(nullif(c->>'bufBefore', '')::int, 0),
      'bufAfter', coalesce(nullif(c->>'bufAfter', '')::int, 0), 'minNotice', coalesce(nullif(c->>'minNotice', '')::numeric, 0), 'maxPerDay', coalesce(nullif(c->>'maxPerDay', '')::int, 0),
      'rangeDays', coalesce(nullif(c->>'rangeDays', '')::int, 30), 'avail', c->'avail', 'overrides', c->'overrides', 'locKind', coalesce(c->'location'->>'kind', ''),
      'fields', coalesce(c->'fields', '[]'::jsonb), 'phoneReq', coalesce((c->>'phoneReq')::boolean, true), 'emailReq', coalesce((c->>'emailReq')::boolean, true),
      'color', c->'color', 'capacity', coalesce(nullif(c->>'capacity', '')::int, 1), 'eventAt', c->'eventAt'),
    'users', us, 'busy', busy, 'taken', taken, 'days', days, 'now', now(), 'tz', b.tz,
    'company', jsonb_build_object('name', coalesce(nullif(b.st->'bp'->>'name', ''), b.st->>'company', ''), 'phone', coalesce(nullif(b.st->'bp'->>'phone', ''), b.st->>'phone', ''),
      'logo', case when length(coalesce(b.st->'bp'->>'logo', b.st->>'logo', '')) < 400000 then coalesce(b.st->'bp'->>'logo', b.st->>'logo') end,
      'color', case when coalesce(b.st->>'brandColor', '') ~ '^#[0-9a-fA-F]{6}$' then b.st->>'brandColor' end));
end $$;

create or replace function public.opsboss_book_create(p_key text, p_start timestamptz, p_name text, p_email text, p_phone text, p_answers jsonb, p_notes text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b record; c jsonb; v_type text; v_dur integer; v_step integer; v_bb integer; v_ba integer; v_end timestamptz; v_local timestamp; v_cap integer;
  v_name text := trim(coalesce(p_name, '')); v_email text := lower(trim(coalesce(p_email, ''))); v_phone text := trim(coalesce(p_phone, ''));
  v_dig text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10); v_ans jsonb := coalesce(p_answers, '{}'::jsonb);
  f jsonb; u jsonb; v_free text[] := '{}'; v_tid text; v_tids text[] := '{}'; v_best numeric; v_load numeric; v_ua jsonb; v_ok boolean;
  cust jsonb; lead jsonb; v_cid text; v_lid text; v_aid text; v_alid text; v_eid text; v_now text := opsboss_private.now_iso(); v_tname text; v_new boolean := false;
  v_when text;
begin
  select * into b from opsboss_private.book_cal(p_key);
  if b.cid is null then return jsonb_build_object('error', 'invalid'); end if;
  if not opsboss_private.company_writable(b.cid) then return jsonb_build_object('error', 'invalid'); end if;
  c := b.cal; v_type := coalesce(c->>'type', 'personal');
  -- Contact details
  if length(v_name) < 2 or length(v_name) > 120 then return jsonb_build_object('error', 'name'); end if;
  if v_email <> '' and (length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then return jsonb_build_object('error', 'email'); end if;
  if v_phone <> '' and (length(v_phone) > 40 or length(v_dig) < 10) then return jsonb_build_object('error', 'phone'); end if;
  if coalesce((c->>'emailReq')::boolean, true) and v_email = '' then return jsonb_build_object('error', 'email'); end if;
  if coalesce((c->>'phoneReq')::boolean, true) and v_phone = '' then return jsonb_build_object('error', 'phone'); end if;
  if v_email = '' and v_phone = '' then return jsonb_build_object('error', 'email'); end if;
  if jsonb_typeof(v_ans) <> 'object' or length(v_ans::text) > 5000 or length(coalesce(p_notes, '')) > 2000 then return jsonb_build_object('error', 'too_long'); end if;
  for f in select * from jsonb_array_elements(coalesce(c->'fields', '[]'::jsonb)) loop
    if coalesce((f->>'req')::boolean, false) and coalesce(trim(v_ans->>(f->>'key')), '') in ('', 'false') then return jsonb_build_object('error', 'field', 'field', f->>'label'); end if;
  end loop;
  -- Time rules
  v_dur := least(greatest(coalesce(nullif(c->>'duration', '')::int, 30), 5), 720);
  v_step := greatest(coalesce(nullif(c->>'interval', '')::int, v_dur), 5);
  v_bb := greatest(coalesce(nullif(c->>'bufBefore', '')::int, 0), 0); v_ba := greatest(coalesce(nullif(c->>'bufAfter', '')::int, 0), 0);
  v_end := p_start + make_interval(mins => v_dur); v_local := p_start at time zone b.tz;
  if p_start is null or p_start < now() + make_interval(mins => (coalesce(nullif(c->>'minNotice', '')::numeric, 0) * 60)::int) then return jsonb_build_object('error', 'slot'); end if;
  if p_start > now() + make_interval(days => least(greatest(coalesce(nullif(c->>'rangeDays', '')::int, 30), 1), 180)) then return jsonb_build_object('error', 'slot'); end if;
  if v_type = 'event' then
    if opsboss_private.ts(c->>'eventAt') is distinct from p_start then return jsonb_build_object('error', 'slot'); end if;
  elsif not opsboss_private.in_hours(c->'avail', c->'overrides', v_local, v_dur, v_step) then return jsonb_build_object('error', 'slot'); end if;
  -- One booking at a time per company, so two people can't take the same slot.
  perform pg_advisory_xact_lock(hashtext('opsboss-book:' || b.cid));
  -- Abuse limits: 3 bookings a day per email / phone, 60 an hour per calendar.
  if (select count(*) from public.opsboss_records a where a.company_id = b.cid and a.coll = 'appts' and a.data->>'source' = 'booking'
      and opsboss_private.ts(a.data->>'createdAt') > now() - interval '1 day'
      and ((v_email <> '' and lower(a.data->'contact'->>'email') = v_email) or (v_dig <> '' and right(regexp_replace(coalesce(a.data->'contact'->>'phone', ''), '\D', '', 'g'), 10) = v_dig))) >= 3
    or (select count(*) from public.opsboss_records a where a.company_id = b.cid and a.coll = 'appts' and a.data->>'calendarId' = c->>'id'
      and opsboss_private.ts(a.data->>'createdAt') > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('error', 'limit');
  end if;
  if coalesce(nullif(c->>'maxPerDay', '')::int, 0) > 0 and (select count(*) from public.opsboss_records a where a.company_id = b.cid and a.coll = 'appts'
      and a.data->>'calendarId' = c->>'id' and coalesce(a.data->>'status', 'booked') <> 'cancelled'
      and to_char(opsboss_private.ts(a.data->>'start') at time zone b.tz, 'YYYY-MM-DD') = to_char(v_local, 'YYYY-MM-DD')) >= (c->>'maxPerDay')::int then
    return jsonb_build_object('error', 'slot');
  end if;
  -- Who takes it
  if v_type in ('class', 'event') then
    v_cap := greatest(coalesce(nullif(c->>'capacity', '')::int, 1), 1);
    if (select count(*) from public.opsboss_records a where a.company_id = b.cid and a.coll = 'appts' and a.data->>'calendarId' = c->>'id'
        and coalesce(a.data->>'status', 'booked') <> 'cancelled' and opsboss_private.ts(a.data->>'start') = p_start) >= v_cap then return jsonb_build_object('error', 'full'); end if;
    select array_agg(x->>'id') into v_tids from jsonb_array_elements(coalesce(c->'users', '[]'::jsonb)) x;
    v_tids := coalesce(v_tids, '{}'); v_tid := v_tids[1];
  else
    for u in select * from jsonb_array_elements(coalesce(c->'users', '[]'::jsonb)) loop
      if not exists (select 1 from public.opsboss_records t where t.company_id = b.cid and t.coll = 'techs' and t.id = u->>'id') then continue; end if;
      v_ua := b.st->'calPrefs'->'userAvail'->(u->>'id');
      v_ok := opsboss_private.in_hours(v_ua->'avail', v_ua->'overrides', v_local, v_dur, 0)
        and not opsboss_private.book_busy(b.cid, u->>'id', p_start - make_interval(mins => v_bb), v_end + make_interval(mins => v_ba));
      if v_type = 'collective' and not v_ok then return jsonb_build_object('error', 'slot'); end if;
      if v_ok then v_free := v_free || (u->>'id'); end if;
    end loop;
    if coalesce(jsonb_array_length(c->'users'), 0) = 0 then
      if exists (select 1 from public.opsboss_records a where a.company_id = b.cid and a.coll = 'appts' and a.data->>'calendarId' = c->>'id'
          and coalesce(a.data->>'status', 'booked') <> 'cancelled' and opsboss_private.ts(a.data->>'start') < v_end + make_interval(mins => v_ba)
          and coalesce(opsboss_private.ts(a.data->>'end'), opsboss_private.ts(a.data->>'start') + interval '1 hour') > p_start - make_interval(mins => v_bb)) then
        return jsonb_build_object('error', 'slot');
      end if;
    elsif cardinality(v_free) = 0 then return jsonb_build_object('error', 'slot');
    elsif v_type = 'collective' then v_tids := v_free; v_tid := v_free[1];
    elsif v_type = 'round_robin' then
      -- The free member with the fewest upcoming bookings on this calendar for their weight.
      for u in select * from jsonb_array_elements(c->'users') loop
        if not (u->>'id' = any (v_free)) then continue; end if;
        select count(*)::numeric / greatest(coalesce(nullif(u->>'w', '')::numeric, 1), 0.1) into v_load from public.opsboss_records a
          where a.company_id = b.cid and a.coll = 'appts' and a.data->>'calendarId' = c->>'id' and a.data->>'techId' = u->>'id'
          and coalesce(a.data->>'status', 'booked') <> 'cancelled' and opsboss_private.ts(a.data->>'start') > now() - interval '30 days';
        if v_best is null or v_load < v_best then v_best := v_load; v_tid := u->>'id'; end if;
      end loop;
      v_tids := array[v_tid];
    else v_tid := v_free[1]; v_tids := array[v_tid];
    end if;
  end if;
  select split_part(coalesce(t.data->>'name', ''), ' ', 1) into v_tname from public.opsboss_records t where t.company_id = b.cid and t.coll = 'techs' and t.id = v_tid;
  -- Contact: match by phone, then email; otherwise create it.
  select r.data into cust from public.opsboss_records r where r.company_id = b.cid and r.coll = 'customers' and v_dig <> ''
    and right(regexp_replace(coalesce(r.data->>'phone', ''), '\D', '', 'g'), 10) = v_dig limit 1;
  if cust is null and v_email <> '' then
    select r.data into cust from public.opsboss_records r where r.company_id = b.cid and r.coll = 'customers' and lower(r.data->>'email') = v_email limit 1;
  end if;
  if cust is null then
    v_new := true; v_cid := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    cust := jsonb_build_object('id', v_cid, 'name', v_name, 'phone', v_phone, 'email', v_email, 'address', '', 'city', '', 'zip', '', 'source', 'Online booking',
      'tags', jsonb_build_array('Booked online'), 'createdAt', v_now, 'notes', '', 'property', '{}'::jsonb, 'equipment', '[]'::jsonb, 'consent', jsonb_build_object('sms', true, 'email', true, 'call', true));
  else
    v_cid := cust->>'id';
    if coalesce(cust->>'phone', '') = '' and v_phone <> '' then cust := cust || jsonb_build_object('phone', v_phone); end if;
    if coalesce(cust->>'email', '') = '' and v_email <> '' then cust := cust || jsonb_build_object('email', v_email); end if;
  end if;
  insert into public.opsboss_records (company_id, coll, id, data) values (b.cid, 'customers', v_cid, cust)
    on conflict (company_id, coll, id) do update set data = excluded.data, updated_at = now();
  -- Lead: reuse the contact's open lead, else open one.
  select r.data into lead from public.opsboss_records r where r.company_id = b.cid and r.coll = 'leads' and r.data->>'customerId' = v_cid
    and coalesce(r.data->>'stage', '') not in ('won', 'lost', 'notint') order by r.data->>'createdAt' desc limit 1;
  if lead is null then
    v_lid := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    lead := jsonb_build_object('id', v_lid, 'customerId', v_cid, 'division', coalesce(nullif(c->>'division', ''), 'solar'), 'title', coalesce(c->>'name', 'Appointment'),
      'value', 0, 'stage', 'new', 'stageAt', v_now, 'source', 'Online booking', 'sourceKey', 'booking', 'owner', coalesce(v_tid, ''), 'createdAt', v_now,
      'history', jsonb_build_array(jsonb_build_object('ts', v_now, 'by', 'Online booking', 'text', 'Booked “' || coalesce(c->>'name', '') || '” online')));
    insert into public.opsboss_records (company_id, coll, id, data) values (b.cid, 'leads', v_lid, lead);
  else v_lid := lead->>'id';
  end if;
  v_when := to_char(v_local, 'Dy Mon FMDD, FMHH12:MI AM');
  v_aid := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.opsboss_records (company_id, coll, id, data) values (b.cid, 'appts', v_aid, jsonb_build_object(
    'id', v_aid, 'kind', 'appt', 'calendarId', c->>'id', 'customerId', v_cid, 'leadId', v_lid, 'title', coalesce(c->>'name', 'Appointment') || ' — ' || v_name,
    'start', to_char(p_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'end', to_char(v_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'status', 'booked', 'techId', coalesce(v_tid, ''), 'techIds', to_jsonb(coalesce(v_tids, '{}')), 'assignedTo', coalesce(v_tname, ''), 'source', 'booking',
    'answers', v_ans, 'notes', left(coalesce(p_notes, ''), 2000), 'location', coalesce(c->'location', '{}'::jsonb),
    'contact', jsonb_build_object('name', v_name, 'email', v_email, 'phone', v_phone), 'createdAt', v_now));
  v_alid := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.opsboss_records (company_id, coll, id, data) values (b.cid, 'alerts', v_alid, jsonb_build_object(
    'id', v_alid, 'kind', 'appt.booked', 'sev', 'info', 'ts', v_now, 'title', 'New booking: ' || coalesce(c->>'name', '') || ' — ' || v_name,
    'text', v_when || case when v_tname <> '' then ' · ' || v_tname else '' end || case when v_new then ' · new contact' else '' end,
    'link', jsonb_build_object('kind', 'customer', 'id', v_cid), 'readBy', '[]'::jsonb));
  v_eid := 'ev' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.opsboss_records (company_id, coll, id, data) values (b.cid, 'wfevents', v_eid, jsonb_build_object(
    'id', v_eid, 'type', 'appointment.booked', 'kind', 'lead', 'recId', v_lid, 'extra', jsonb_build_object('calendar', coalesce(c->>'name', ''), 'appt', v_aid), 'ts', v_now, 'done', false));
  return jsonb_build_object('ok', true, 'start', p_start, 'end', v_end, 'host', coalesce(v_tname, ''),
    'location', jsonb_build_object('kind', coalesce(c->'location'->>'kind', ''), 'value', coalesce(c->'location'->>'value', '')),
    'confirm', coalesce(c->>'confirmMsg', ''), 'redirect', case when coalesce(c->>'redirect', '') ~ '^https://' then c->>'redirect' else '' end);
end $$;

revoke all on function opsboss_private.ts(text), opsboss_private.hm(text), opsboss_private.in_hours(jsonb, jsonb, timestamp, integer, integer),
  opsboss_private.book_busy(uuid, text, timestamptz, timestamptz, text), opsboss_private.book_cal(text) from public, anon, authenticated;
revoke all on function public.opsboss_book_info(text), public.opsboss_book_create(text, timestamptz, text, text, text, jsonb, text) from public;
grant execute on function public.opsboss_book_info(text), public.opsboss_book_create(text, timestamptz, text, text, text, jsonb, text) to anon, authenticated;
