-- Tasquill — Part 1b: Contacts.
-- 1. New record collections: 'orgs' (companies that contacts belong to) and 'trash' (deleted contacts, restorable).
-- 2. trash: only owner/admin can read or write it. orgs: every office role reads; field roles (tech, sub) don't;
--    finance and purchasing read only; a role whose company turned "Contacts" off sees none.
-- 3. Fix: 'payplans' (contractor pay plans) and 'wfevents' (HighLevel events for workflows) were missing from the
--    collection check, so those records could not be saved.
-- Everything else in can_read_as / can_write_as is unchanged from settings_agency.sql.
-- Safe to run more than once.

alter table public.opsboss_records drop constraint if exists opsboss_records_coll_check;
alter table public.opsboss_records add constraint opsboss_records_coll_check check (coll = any (array['settings', 'customers', 'leads', 'estimates', 'jobs',
  'invoices', 'plans', 'permits', 'pricebook', 'techs', 'activity', 'workflows', 'tasks', 'pos', 'bills', 'ledger', 'exceptions', 'runs', 'alerts', 'appts',
  'tickets', 'warranties', 'comp', 'enrollments', 'portals', 'compdocs', 'cwos', 'profiles', 'orgs', 'trash', 'payplans', 'wfevents']));

create or replace function opsboss_private.can_read_as(p_cid uuid, p_coll text, p_id text, p_data jsonb, p_role text, p_my uuid)
 returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
  if p_coll = 'profiles' then return p_id = (select auth.uid())::text or r in ('owner', 'admin') or opsboss_private.role_grants(p_cid, r, 'profiles'); end if;
  if p_coll = 'trash' then return r in ('owner', 'admin'); end if;
  if p_coll = 'orgs' then return r not in ('tech', 'sub') and not (r <> 'owner' and opsboss_private.role_denies(p_cid, r, 'customers')); end if;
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

