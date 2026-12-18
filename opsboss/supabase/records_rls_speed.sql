-- Tasquill — speed fix for opsboss_records row level security (applied 2026-12-18).
-- The role and company are worked out once per query and passed in, instead of once per row.
-- Without this, loading ~5,000 records took longer than the 8 s statement timeout.

create or replace function opsboss_private.can_read_as(p_cid uuid, p_coll text, p_id text, p_data jsonb, p_role text, p_my uuid)
returns boolean language plpgsql stable security definer set search_path = public
as $$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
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

create or replace function opsboss_private.can_write_as(p_cid uuid, p_coll text, p_id text, p_data jsonb, p_role text, p_my uuid)
returns boolean language plpgsql stable security definer set search_path = public
as $$
declare r text := p_role; t text;
begin
  if r is null or p_cid is distinct from p_my then return false; end if;
  if not opsboss_private.company_writable(p_cid) then return false; end if;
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

-- the old names keep working for anything else that calls them
create or replace function opsboss_private.can_read(p_cid uuid, p_coll text, p_id text, p_data jsonb)
returns boolean language sql stable security definer set search_path = public
as $$ select opsboss_private.can_read_as(p_cid, p_coll, p_id, p_data, opsboss_private.opsboss_role(), opsboss_private.my_company()) $$;
create or replace function opsboss_private.can_write(p_cid uuid, p_coll text, p_id text, p_data jsonb)
returns boolean language sql stable security definer set search_path = public
as $$ select opsboss_private.can_write_as(p_cid, p_coll, p_id, p_data, opsboss_private.opsboss_role(), opsboss_private.my_company()) $$;
revoke all on function opsboss_private.can_read_as(uuid, text, text, jsonb, text, uuid), opsboss_private.can_write_as(uuid, text, text, jsonb, text, uuid) from public, anon;
grant execute on function opsboss_private.can_read_as(uuid, text, text, jsonb, text, uuid), opsboss_private.can_write_as(uuid, text, text, jsonb, text, uuid) to authenticated;

drop policy if exists opsboss_records_select on public.opsboss_records;
create policy opsboss_records_select on public.opsboss_records for select
  using (company_id = (select opsboss_private.my_company()) and opsboss_private.can_read_as(company_id, coll, id, data, (select opsboss_private.opsboss_role()), (select opsboss_private.my_company())));
drop policy if exists opsboss_records_insert on public.opsboss_records;
create policy opsboss_records_insert on public.opsboss_records for insert
  with check (opsboss_private.can_write_as(company_id, coll, id, data, (select opsboss_private.opsboss_role()), (select opsboss_private.my_company())));
drop policy if exists opsboss_records_update on public.opsboss_records;
create policy opsboss_records_update on public.opsboss_records for update
  using (company_id = (select opsboss_private.my_company()) and opsboss_private.can_read_as(company_id, coll, id, data, (select opsboss_private.opsboss_role()), (select opsboss_private.my_company())))
  with check (opsboss_private.can_write_as(company_id, coll, id, data, (select opsboss_private.opsboss_role()), (select opsboss_private.my_company())));
drop policy if exists opsboss_records_delete on public.opsboss_records;
create policy opsboss_records_delete on public.opsboss_records for delete
  using (company_id = (select opsboss_private.my_company()) and opsboss_private.can_write_as(company_id, coll, id, data, (select opsboss_private.opsboss_role()), (select opsboss_private.my_company())));
