-- Tasquill — Part 1a tests: role permissions, user profiles, platform company profile, agency-only keys.
-- Run AFTER settings_agency.sql. One transaction, rolled back at the end; the last error is the report.
-- Expected last line: "RESULT: N passed, 0 failed".

begin;
create temp table t_results (name text, ok boolean, info text) on commit drop;
grant insert, select on t_results to authenticated;

do $$
declare
  u_pa uuid := gen_random_uuid(); u_own uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid();
  u_mkt uuid := gen_random_uuid(); u_off uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  c_a uuid; c_b uuid; n int; v jsonb;
begin
  insert into auth.users (id, email, email_confirmed_at, aud, role) values
    (u_pa, 'sa-pa@example.test', now(), 'authenticated', 'authenticated'), (u_own, 'sa-own@example.test', now(), 'authenticated', 'authenticated'),
    (u_adm, 'sa-adm@example.test', now(), 'authenticated', 'authenticated'), (u_mkt, 'sa-mkt@example.test', now(), 'authenticated', 'authenticated'),
    (u_off, 'sa-off@example.test', now(), 'authenticated', 'authenticated'), (u_b, 'sa-b@example.test', now(), 'authenticated', 'authenticated');
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('SA Alpha', 'active', 'internal', 'free') returning id into c_a;
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('SA Beta', 'active', 'internal', 'free') returning id into c_b;
  insert into public.platform_admins (user_id) values (u_pa);
  insert into public.opsboss_members (company_id, user_id, email, name, role) values
    (c_a, u_pa, 'sa-pa@example.test', 'Tasquill tech', 'owner'), (c_a, u_own, 'sa-own@example.test', 'Owner', 'owner'),
    (c_a, u_adm, 'sa-adm@example.test', 'Admin', 'admin'), (c_a, u_mkt, 'sa-mkt@example.test', 'Marketer', 'marketing'),
    (c_a, u_off, 'sa-off@example.test', 'Office', 'office'), (c_b, u_b, 'sa-b@example.test', 'Beta owner', 'owner');
  insert into public.opsboss_records (company_id, coll, id, data) values
    (c_a, 'settings', 'main', '{"company":"SA Alpha","city":"Quincy","state":"MA"}'),
    (c_a, 'invoices', 'i1', '{"id":"i1"}'), (c_a, 'estimates', 'e1', '{"id":"e1"}'),
    (c_a, 'profiles', u_own::text, '{"phone":"555-0001"}'), (c_a, 'profiles', u_off::text, '{"phone":"555-0002"}'),
    (c_a, 'profiles', u_mkt::text, '{"phone":"555-0003"}'), (c_b, 'profiles', u_b::text, '{"phone":"555-0009"}');
  insert into public.opsboss_integrations (company_id, key, value) values (c_a, 'ghl', '{"token":"pit-secret-1234","locationId":"LOC1","webhookKey":"wk"}')
    on conflict (company_id, key) do nothing;

  -- ── office user ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_off, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'profiles';
  insert into t_results values ('office sees only their own profile', n = 1, n || ' rows');
  update public.opsboss_records set data = '{"phone":"555-1111"}' where company_id = c_a and coll = 'profiles' and id = u_off::text; get diagnostics n = row_count;
  insert into t_results values ('office can edit their own profile', n = 1, n || ' rows');
  begin insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'profiles', u_mkt::text, '{"phone":"x"}')
      on conflict (company_id, coll, id) do update set data = excluded.data; get diagnostics n = row_count;
    insert into t_results values ('office cannot edit someone else''s profile', n = 0, n || ' rows');
  exception when others then insert into t_results values ('office cannot edit someone else''s profile', true, sqlerrm); end;
  begin perform public.opsboss_role_perms_set('sales', '{invoices}', '{}'); insert into t_results values ('office cannot change role permissions', false, 'worked');
  exception when others then insert into t_results values ('office cannot change role permissions', true, sqlerrm); end;
  begin insert into public.opsboss_role_perms (company_id, role, grants) values (c_a, 'office', '{profiles}'); insert into t_results values ('role perms not writable directly', false, 'worked');
  exception when others then insert into t_results values ('role perms not writable directly', true, sqlerrm); end;
  select count(*) into n from public.opsboss_records where coll = 'invoices';
  insert into t_results values ('office sees invoices by default', n = 1, n || ' rows');
  begin perform public.opsboss_keys_status(); insert into t_results values ('office cannot read key status', false, 'worked');
  exception when others then insert into t_results values ('office cannot read key status', true, sqlerrm); end;
  execute 'reset role';

  -- ── admin: may restrict modules, may not grant profiles ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'profiles';
  insert into t_results values ('admin sees every profile of the company', n = 3, n || ' rows');
  v := public.opsboss_role_perms_set('office', '{invoices,estimates}', '{}');
  insert into t_results values ('admin can turn modules off for a role', v->'deny' = '["estimates","invoices"]'::jsonb, v::text);
  begin perform public.opsboss_role_perms_set('office', '{invoices,estimates}', '{profiles}'); insert into t_results values ('admin cannot grant profiles', false, 'worked');
  exception when others then insert into t_results values ('admin cannot grant profiles', true, sqlerrm); end;
  begin perform public.opsboss_role_perms_set('owner', '{invoices}', '{}'); insert into t_results values ('owner role cannot be restricted', false, 'worked');
  exception when others then insert into t_results values ('owner role cannot be restricted', true, sqlerrm); end;
  begin perform public.opsboss_role_perms_set('admin', '{invoices}', '{}'); insert into t_results values ('admin cannot restrict admins', false, 'worked');
  exception when others then insert into t_results values ('admin cannot restrict admins', true, sqlerrm); end;
  begin perform public.opsboss_keys_save('hubspot', 'token', 'abc'); insert into t_results values ('company admin cannot save keys', false, 'worked');
  exception when others then insert into t_results values ('company admin cannot save keys', true, sqlerrm); end;
  begin perform public.opsboss_ghl_save('pit-x', null, null); insert into t_results values ('company admin cannot change HighLevel', false, 'worked');
  exception when others then insert into t_results values ('company admin cannot change HighLevel', true, sqlerrm); end;
  v := public.opsboss_ghl_config();
  insert into t_results values ('company admin sees HighLevel connected but no webhook key or token hint', (v->>'connected')::boolean and v->>'webhookKey' is null and v->>'tokenHint' is null and v->>'locationId' = 'LOC1', v::text);
  begin perform public.platform_company_profile(c_b); insert into t_results values ('company admin cannot read another company profile', false, 'worked');
  exception when others then insert into t_results values ('company admin cannot read another company profile', true, sqlerrm); end;
  execute 'reset role';

  -- ── office again: modules now off ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_off, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll in ('invoices', 'estimates');
  insert into t_results values ('office no longer reads invoices or estimates', n = 0, n || ' rows');
  begin insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'invoices', 'i2', '{}'); insert into t_results values ('office cannot create invoices', false, 'worked');
  exception when others then insert into t_results values ('office cannot create invoices', true, sqlerrm); end;
  select count(*) into n from public.opsboss_role_perms;
  insert into t_results values ('members can read their company role perms', n = 1, n || ' rows');
  execute 'reset role';

  -- ── owner: grants profiles to marketing ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.opsboss_role_perms_set('marketing', '{}', '{profiles}');
  insert into t_results values ('owner can give profile access to a role', v->'grants' = '["profiles"]'::jsonb, v::text);
  select count(*) into n from public.opsboss_records where coll = 'invoices';
  insert into t_results values ('owner always sees invoices', n = 1, n || ' rows');
  select count(*) into n from public.opsboss_records where coll = 'profiles' and company_id = c_b;
  insert into t_results values ('owner cannot see another company''s profiles', n = 0, n || ' rows');
  begin perform public.opsboss_keys_status(); insert into t_results values ('company owner cannot read key status', false, 'worked');
  exception when others then insert into t_results values ('company owner cannot read key status', true, sqlerrm); end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', u_mkt, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'profiles';
  insert into t_results values ('marketing sees every profile after the grant', n = 3, n || ' rows');
  execute 'reset role';

  -- ── Tasquill platform admin ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_pa, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v := public.platform_company_profile(c_b);
  insert into t_results values ('agency reads any company profile and users', v->>'name' = 'SA Beta' and jsonb_array_length(v->'users') = 1 and v->'users'->0->'profile'->>'phone' = '555-0009', left(v::text, 200));
  v := public.opsboss_keys_status();
  insert into t_results values ('agency reads key status', v ? 'stripe', '');
  v := public.opsboss_ghl_config();
  insert into t_results values ('agency sees webhook key and token hint', v->>'webhookKey' = 'wk' and v->>'tokenHint' = '…1234', v::text);
  execute 'reset role';
  select count(*) into n from public.platform_audit_log where company_id = c_b and action = 'company.view_profile';
  insert into t_results values ('profile views are logged', n = 1, n || ' rows');
end $$;

do $$
declare p int; f int; fails text;
begin
  select count(*) filter (where ok), count(*) filter (where not ok), string_agg(case when not ok then name || ' (' || coalesce(info, '') || ')' end, '; ') into p, f, fails from t_results;
  raise exception 'RESULT: % passed, % failed%', p, f, coalesce(' — ' || fails, '');
end $$;
