-- Tasquill — Part 1b tests: contact companies (orgs), deleted contacts (trash), collection check fixes.
-- Run AFTER contacts.sql. One transaction, rolled back at the end; the last error is the report.
-- Expected last line: "RESULT: N passed, 0 failed".

begin;
create temp table t_results (name text, ok boolean, info text) on commit drop;
grant insert, select on t_results to authenticated;

do $$
declare
  u_own uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid(); u_off uuid := gen_random_uuid();
  u_fin uuid := gen_random_uuid(); u_tech uuid := gen_random_uuid(); u_mkt uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  c_a uuid; c_b uuid; n int;
begin
  insert into auth.users (id, email, email_confirmed_at, aud, role) values
    (u_own, 'ct-own@example.test', now(), 'authenticated', 'authenticated'), (u_adm, 'ct-adm@example.test', now(), 'authenticated', 'authenticated'),
    (u_off, 'ct-off@example.test', now(), 'authenticated', 'authenticated'), (u_fin, 'ct-fin@example.test', now(), 'authenticated', 'authenticated'),
    (u_tech, 'ct-tech@example.test', now(), 'authenticated', 'authenticated'), (u_mkt, 'ct-mkt@example.test', now(), 'authenticated', 'authenticated'),
    (u_b, 'ct-b@example.test', now(), 'authenticated', 'authenticated');
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('CT Alpha', 'active', 'internal', 'free') returning id into c_a;
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('CT Beta', 'active', 'internal', 'free') returning id into c_b;
  insert into public.opsboss_members (company_id, user_id, email, name, role) values
    (c_a, u_own, 'ct-own@example.test', 'Owner', 'owner'), (c_a, u_adm, 'ct-adm@example.test', 'Admin', 'admin'),
    (c_a, u_off, 'ct-off@example.test', 'Office', 'office'), (c_a, u_fin, 'ct-fin@example.test', 'Finance', 'finance'),
    (c_a, u_tech, 'ct-tech@example.test', 'Tech', 'tech'), (c_a, u_mkt, 'ct-mkt@example.test', 'Marketer', 'marketing'),
    (c_b, u_b, 'ct-b@example.test', 'Beta owner', 'owner');
  insert into public.opsboss_records (company_id, coll, id, data) values
    (c_a, 'settings', 'main', '{"company":"CT Alpha"}'),
    (c_a, 'orgs', 'o1', '{"id":"o1","name":"Acme Roofing"}'), (c_b, 'orgs', 'o9', '{"id":"o9","name":"Beta Org"}'),
    (c_a, 'trash', 'cx', '{"id":"cx","coll":"customers","name":"Deleted Dan","data":{"id":"cx","name":"Deleted Dan"}}');

  -- ── office: reads and writes orgs, never trash ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_off, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'orgs';
  insert into t_results values ('office sees only its company''s orgs', n = 1, n || ' rows');
  insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'orgs', 'o2', '{"id":"o2","name":"New Org"}'); get diagnostics n = row_count;
  insert into t_results values ('office can create an org', n = 1, n || ' rows');
  select count(*) into n from public.opsboss_records where coll = 'trash';
  insert into t_results values ('office cannot see deleted contacts', n = 0, n || ' rows');
  begin insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'trash', 'cy', '{"id":"cy"}'); insert into t_results values ('office cannot write trash', false, 'worked');
  exception when others then insert into t_results values ('office cannot write trash', true, sqlerrm); end;
  begin insert into public.opsboss_records (company_id, coll, id, data) values (c_b, 'orgs', 'oz', '{"id":"oz"}'); insert into t_results values ('office cannot write another company''s orgs', false, 'worked');
  exception when others then insert into t_results values ('office cannot write another company''s orgs', true, sqlerrm); end;
  execute 'reset role';

  -- ── finance: reads orgs, cannot write ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'orgs';
  insert into t_results values ('finance reads orgs', n = 2, n || ' rows');
  begin update public.opsboss_records set data = '{"id":"o1","name":"x"}' where company_id = c_a and coll = 'orgs' and id = 'o1'; get diagnostics n = row_count;
    insert into t_results values ('finance cannot edit orgs', n = 0, n || ' rows');
  exception when others then insert into t_results values ('finance cannot edit orgs', true, sqlerrm); end;
  execute 'reset role';

  -- ── tech: no orgs ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll in ('orgs', 'trash');
  insert into t_results values ('field tech sees no orgs or trash', n = 0, n || ' rows');
  execute 'reset role';

  -- ── admin: trash read, restore (delete from trash), write ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'trash';
  insert into t_results values ('admin sees deleted contacts', n = 1, n || ' rows');
  insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'trash', 'cz', '{"id":"cz","coll":"customers"}'); get diagnostics n = row_count;
  insert into t_results values ('admin can move a contact to trash', n = 1, n || ' rows');
  delete from public.opsboss_records where company_id = c_a and coll = 'trash' and id = 'cx'; get diagnostics n = row_count;
  insert into t_results values ('admin can restore / purge from trash', n = 1, n || ' rows');
  perform public.opsboss_role_perms_set('marketing', '{customers}', '{}');
  execute 'reset role';

  -- ── marketing with Contacts turned off: no orgs ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_mkt, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'orgs';
  insert into t_results values ('role with Contacts off sees no orgs', n = 0, n || ' rows');
  execute 'reset role';

  -- ── owner: payplans now accepted by the collection check ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'payplans', 'pp1', '{"id":"pp1","techId":"t1"}'); get diagnostics n = row_count;
  insert into t_results values ('owner can save a contractor pay plan', n = 1, n || ' rows');
  select count(*) into n from public.opsboss_records where coll = 'trash';
  insert into t_results values ('owner sees deleted contacts', n = 1, n || ' rows');
  execute 'reset role';

  -- ── service role: wfevents accepted ──
  insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'wfevents', 'ev1', '{"id":"ev1","type":"customer.replied"}'); get diagnostics n = row_count;
  insert into t_results values ('workflow events can be stored', n = 1, n || ' rows');

  -- ── beta owner sees nothing of alpha ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll in ('orgs', 'trash') and company_id = c_a;
  insert into t_results values ('other company sees no orgs or trash', n = 0, n || ' rows');
  execute 'reset role';
end $$;

do $$
declare p int; f int; fails text;
begin
  select count(*) filter (where ok), count(*) filter (where not ok), string_agg(case when not ok then name || ' (' || coalesce(info, '') || ')' end, '; ') into p, f, fails from t_results;
  raise exception 'RESULT: % passed, % failed%', p, f, coalesce(' — ' || fails, '');
end $$;
