-- Tasquill — platform admin permission tests.
-- Run AFTER platform.sql, in the SQL editor. Everything happens inside one transaction that is
-- rolled back at the end (the final error message is the report), so no test data is left behind.
-- Expected last line: "RESULT: N passed, 0 failed".

begin;

create temp table t_results (name text, ok boolean, info text) on commit drop;
grant insert, select on t_results to authenticated;

do $$
declare
  u_admin uuid := gen_random_uuid(); u_owner uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  c_a uuid; c_b uuid; n int; v jsonb; err text;
  procedure_ok boolean;
begin
  -- fixtures (as the database owner)
  insert into auth.users (id, email, email_confirmed_at, aud, role) values
    (u_admin, 'pa-test-admin@example.test', now(), 'authenticated', 'authenticated'),
    (u_owner, 'pa-test-owner@example.test', now(), 'authenticated', 'authenticated'),
    (u_other, 'pa-test-other@example.test', now(), 'authenticated', 'authenticated');
  insert into public.platform_admins (user_id) values (u_admin);
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('PA Test Alpha', 'active', 'internal', 'free') returning id into c_a;
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('PA Test Beta', 'active', 'internal', 'free') returning id into c_b;
  insert into public.opsboss_members (company_id, user_id, email, name, role) values
    (c_a, u_owner, 'pa-test-owner@example.test', 'Owner A', 'owner'),
    (c_b, u_other, 'pa-test-other@example.test', 'Owner B', 'owner');
  insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'customers', 'pa1', '{"name":"Alpha customer"}'), (c_b, 'customers', 'pb1', '{"name":"Beta customer"}');

  -- ===== a normal company owner =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  begin insert into public.opsboss_companies (name) values ('Sneaky Co'); insert into t_results values ('owner cannot create a company', false, 'insert worked');
  exception when others then insert into t_results values ('owner cannot create a company', true, sqlerrm); end;

  begin delete from public.opsboss_companies where id = c_a; get diagnostics n = row_count;
    insert into t_results values ('owner cannot delete their company', n = 0, n || ' rows');
  exception when others then insert into t_results values ('owner cannot delete their company', true, sqlerrm); end;

  begin update public.opsboss_companies set plan = 'enterprise', seat_limit = 999 where id = c_a; insert into t_results values ('owner cannot change plan or seats', false, 'update worked');
  exception when others then insert into t_results values ('owner cannot change plan or seats', true, sqlerrm); end;

  begin update public.opsboss_companies set deleted_at = now() where id = c_a; insert into t_results values ('owner cannot soft-delete by hand', false, 'update worked');
  exception when others then insert into t_results values ('owner cannot soft-delete by hand', true, sqlerrm); end;

  update public.opsboss_companies set name = 'PA Test Alpha Renamed' where id = c_a; get diagnostics n = row_count;
  insert into t_results values ('owner can rename their own company', n = 1, n || ' rows');
  update public.opsboss_companies set name = 'Hijack' where id = c_b; get diagnostics n = row_count;
  insert into t_results values ('owner cannot rename another company', n = 0, n || ' rows');

  select count(*) into n from public.opsboss_companies where id in (c_a, c_b);
  insert into t_results values ('owner sees only their company', n = 1, n || ' rows');
  select count(*) into n from public.opsboss_records where company_id = c_b;
  insert into t_results values ('owner cannot read another company''s records', n = 0, n || ' rows');

  begin perform count(*) from public.platform_admins; insert into t_results values ('platform_admins not readable', false, 'select worked');
  exception when others then insert into t_results values ('platform_admins not readable', true, sqlerrm); end;
  begin insert into public.platform_admins (user_id) values (u_owner); insert into t_results values ('platform_admins not writable', false, 'insert worked');
  exception when others then insert into t_results values ('platform_admins not writable', true, sqlerrm); end;
  begin perform count(*) from public.platform_sessions; insert into t_results values ('platform_sessions not readable', false, 'select worked');
  exception when others then insert into t_results values ('platform_sessions not readable', true, sqlerrm); end;

  begin v := public.platform_companies(); insert into t_results values ('owner cannot list all companies', false, 'rpc worked');
  exception when others then insert into t_results values ('owner cannot list all companies', true, sqlerrm); end;
  begin v := public.platform_open_company(c_b); insert into t_results values ('owner cannot open another company', false, 'rpc worked');
  exception when others then insert into t_results values ('owner cannot open another company', true, sqlerrm); end;
  begin perform public.platform_delete_company(c_a, 'PA Test Alpha Renamed'); insert into t_results values ('owner cannot delete via RPC', false, 'rpc worked');
  exception when others then insert into t_results values ('owner cannot delete via RPC', true, sqlerrm); end;
  begin v := public.opsboss_admin_create_company('Sneaky Co', 'x@example.test', 'X'); insert into t_results values ('owner cannot create via RPC', false, 'rpc worked');
  exception when others then insert into t_results values ('owner cannot create via RPC', true, sqlerrm); end;
  select count(*) into n from public.platform_audit_log;
  insert into t_results values ('owner cannot read the platform audit log', n = 0, n || ' rows');
  insert into t_results values ('owner is not a platform admin', not public.is_platform_admin(), '');

  execute 'reset role';

  -- ===== the platform admin =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  insert into t_results values ('admin is a platform admin', public.is_platform_admin(), '');
  v := public.platform_companies();
  insert into t_results values ('admin lists every company', (select count(*) from jsonb_array_elements(v) e where (e->>'id')::uuid in (c_a, c_b)) = 2, '');

  insert into public.opsboss_companies (name) values ('PA Test Gamma'); get diagnostics n = row_count;
  insert into t_results values ('admin can create a company', n = 1, '');

  v := public.platform_open_company(c_b);
  insert into t_results values ('open as admin switches the company', opsboss_private.my_company() = c_b and opsboss_private.opsboss_role() = 'owner', coalesce(opsboss_private.my_company()::text, 'null'));
  select count(*) into n from public.opsboss_records where company_id = c_b;
  insert into t_results values ('admin reads the opened company''s records', n = 1, n || ' rows');
  select count(*) into n from public.opsboss_records where company_id = c_a;
  insert into t_results values ('only the opened company, not others', n = 0, n || ' rows');
  v := public.opsboss_my_access();
  insert into t_results values ('my_access reports the acting company', (v->'acting'->>'id')::uuid = c_b and (v->>'platform')::boolean, v::text);
  perform public.platform_exit_company();
  insert into t_results values ('exit returns to no company', opsboss_private.my_company() is null, '');

  begin perform public.platform_delete_company(c_a, 'wrong name'); insert into t_results values ('delete needs the exact name', false, 'deleted');
  exception when others then insert into t_results values ('delete needs the exact name', true, sqlerrm); end;
  perform public.platform_delete_company(c_a, 'pa test alpha renamed');
  select count(*) into n from public.opsboss_companies where id = c_a and deleted_at is not null and status = 'suspended';
  insert into t_results values ('soft delete marks and suspends the company', n = 1, '');

  delete from public.opsboss_companies where id = c_a; get diagnostics n = row_count;
  insert into t_results values ('no hard delete before 30 days', n = 0, n || ' rows');
  begin perform public.platform_purge_company(c_a, 'PA Test Alpha Renamed'); insert into t_results values ('purge refused before 30 days', false, 'purged');
  exception when others then insert into t_results values ('purge refused before 30 days', true, sqlerrm); end;

  select count(*) into n from public.platform_audit_log where company_id in (c_a, c_b) and action in ('company.open_as_admin', 'company.exit_admin', 'company.delete', 'company.update');
  insert into t_results values ('actions are in the audit log', n >= 4, n || ' rows');

  execute 'reset role';

  -- ===== the owner of the deleted company is locked out =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where company_id = c_a;
  insert into t_results values ('deleted company: members lose access', n = 0 and opsboss_private.my_company() is null, n || ' rows');
  execute 'reset role';

  -- ===== after 30 days the admin may purge =====
  update public.opsboss_companies set deleted_at = now() - interval '31 days' where id = c_a;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.platform_purge_company(c_a, 'PA Test Alpha Renamed');
  execute 'reset role';
  select count(*) into n from public.opsboss_records where company_id = c_a;
  insert into t_results values ('purge after 30 days removes company and records', n = 0 and not exists (select 1 from public.opsboss_companies where id = c_a), '');
end $$;

do $$
declare p int; f int; fails text;
begin
  select count(*) filter (where ok), count(*) filter (where not ok), string_agg(case when not ok then name || ' (' || coalesce(info, '') || ')' end, '; ') into p, f, fails from t_results;
  raise exception 'RESULT: % passed, % failed%', p, f, coalesce(' — ' || fails, '');
end $$;
