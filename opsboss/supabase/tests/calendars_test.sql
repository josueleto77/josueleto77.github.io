-- Tasquill — Part 1c tests: calendars collection, public booking (opsboss_book_info / opsboss_book_create).
-- Run AFTER calendars.sql. One transaction, rolled back at the end; the last error is the report.
-- Expected last line: "RESULT: N passed, 0 failed".

begin;
create temp table t_results (name text, ok boolean, info text) on commit drop;
grant insert, select on t_results to authenticated, anon;

do $$
declare
  u_off uuid := gen_random_uuid(); u_tech uuid := gen_random_uuid(); u_fin uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  c_a uuid; c_b uuid; n int; r jsonb; d date := (now() at time zone 'America/New_York')::date + 1;
  s10 timestamptz; s1030 timestamptz; s11 timestamptz;
  av jsonb := '{"0":[["08:00","18:00"]],"1":[["08:00","18:00"]],"2":[["08:00","18:00"]],"3":[["08:00","18:00"]],"4":[["08:00","18:00"]],"5":[["08:00","18:00"]],"6":[["08:00","18:00"]]}';
begin
  s10 := (d + time '10:00') at time zone 'America/New_York'; s1030 := s10 + interval '30 minutes'; s11 := s10 + interval '1 hour';
  insert into auth.users (id, email, email_confirmed_at, aud, role) values
    (u_off, 'cl-off@example.test', now(), 'authenticated', 'authenticated'), (u_tech, 'cl-tech@example.test', now(), 'authenticated', 'authenticated'),
    (u_fin, 'cl-fin@example.test', now(), 'authenticated', 'authenticated'), (u_b, 'cl-b@example.test', now(), 'authenticated', 'authenticated');
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('CL Alpha', 'active', 'internal', 'free') returning id into c_a;
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('CL Beta', 'active', 'internal', 'free') returning id into c_b;
  insert into public.opsboss_members (company_id, user_id, email, name, role) values
    (c_a, u_off, 'cl-off@example.test', 'Office', 'office'), (c_a, u_tech, 'cl-tech@example.test', 'Tech', 'tech'),
    (c_a, u_fin, 'cl-fin@example.test', 'Finance', 'finance'), (c_b, u_b, 'cl-b@example.test', 'Beta owner', 'owner');
  insert into public.opsboss_records (company_id, coll, id, data) values
    (c_a, 'settings', 'main', '{"company":"CL Alpha","timezone":"America/New_York","phone":"555-0100"}'),
    (c_a, 'techs', 't1', '{"id":"t1","name":"Ann Smith"}'), (c_a, 'techs', 't2', '{"id":"t2","name":"Bob Jones"}'),
    (c_a, 'calendars', 'k1', jsonb_build_object('id', 'k1', 'name', 'Solar consult', 'type', 'personal', 'pub', 'pubkeypersonal000001', 'duration', 30, 'interval', 30,
      'rangeDays', 30, 'avail', av, 'users', '[{"id":"t1","w":1}]'::jsonb, 'location', '{"kind":"phone","value":"We call you"}'::jsonb,
      'fields', '[{"key":"roof","label":"Roof age","type":"text","req":true}]'::jsonb, 'confirmMsg', 'See you soon')),
    (c_a, 'calendars', 'k2', jsonb_build_object('id', 'k2', 'name', 'Team intro', 'type', 'round_robin', 'pub', 'pubkeyroundrobin0002', 'duration', 30, 'avail', av,
      'users', '[{"id":"t1","w":1},{"id":"t2","w":1}]'::jsonb, 'phoneReq', false)),
    (c_a, 'calendars', 'k3', jsonb_build_object('id', 'k3', 'name', 'Solar class', 'type', 'class', 'pub', 'pubkeyclass000000003', 'duration', 60, 'avail', av, 'capacity', 2, 'phoneReq', false)),
    (c_a, 'calendars', 'k4', jsonb_build_object('id', 'k4', 'name', 'Off', 'type', 'personal', 'pub', 'pubkeyinactive000004', 'active', false, 'avail', av)),
    (c_b, 'calendars', 'k9', '{"id":"k9","name":"Beta cal","pub":"pubkeybeta0000000009"}'),
    (c_a, 'customers', 'cu1', '{"id":"cu1","name":"Existing Eve","phone":"(617) 555-0199","email":"eve@example.test"}');

  -- ── public page (anon) ──
  execute 'set local role anon';
  r := public.opsboss_book_info('pubkeypersonal000001');
  insert into t_results values ('info returns the calendar and staff first name', r->'cal'->>'name' = 'Solar consult' and r->'users'->0->>'name' = 'Ann' and r->>'tz' = 'America/New_York', left(r::text, 200));
  insert into t_results values ('info gives the company brand color field', r->'company' ? 'color', left((r->'company')::text, 200));
  insert into t_results values ('info hides the location value', not (r::text like '%We call you%'), '');
  r := public.opsboss_book_info('pubkeyinactive000004');
  insert into t_results values ('inactive calendar is not public', r->>'error' = 'invalid', r::text);
  r := public.opsboss_book_info('short');
  insert into t_results values ('bad key rejected', r->>'error' = 'invalid', r::text);

  r := public.opsboss_book_create('pubkeypersonal000001', s10, 'Paul Public', 'paul@example.test', '617-555-0123', '{"roof":"10"}', '');
  insert into t_results values ('booking a free slot works', r->>'ok' = 'true' and r->'location'->>'value' = 'We call you' and r->>'host' = 'Ann', r::text);
  r := public.opsboss_book_create('pubkeypersonal000001', s10, 'Second Sam', 'sam@example.test', '617-555-0124', '{"roof":"5"}', '');
  insert into t_results values ('same slot cannot be booked twice', r->>'error' = 'slot', r::text);
  r := public.opsboss_book_create('pubkeypersonal000001', (d + time '20:00') at time zone 'America/New_York', 'Late Lou', 'lou@example.test', '617-555-0125', '{"roof":"5"}', '');
  insert into t_results values ('outside hours rejected', r->>'error' = 'slot', r::text);
  r := public.opsboss_book_create('pubkeypersonal000001', s10 + interval '10 minutes', 'Odd Otto', 'otto@example.test', '617-555-0126', '{"roof":"5"}', '');
  insert into t_results values ('off-grid start rejected', r->>'error' = 'slot', r::text);
  r := public.opsboss_book_create('pubkeypersonal000001', now() - interval '1 day', 'Past Pat', 'pat@example.test', '617-555-0127', '{"roof":"5"}', '');
  insert into t_results values ('past time rejected', r->>'error' = 'slot', r::text);
  r := public.opsboss_book_create('pubkeypersonal000001', s11, 'Paul Public', 'not-an-email', '617-555-0123', '{"roof":"5"}', '');
  insert into t_results values ('bad email rejected', r->>'error' = 'email', r::text);
  r := public.opsboss_book_create('pubkeypersonal000001', s11, 'Paul Public', 'paul@example.test', '617-555-0123', '{}', '');
  insert into t_results values ('required question enforced', r->>'error' = 'field', r::text);
  r := public.opsboss_book_create('pubkeypersonal000001', s11, 'Eve', 'eve2@example.test', '617.555.0199', '{"roof":"3"}', '');
  insert into t_results values ('existing contact booked again by phone', r->>'ok' = 'true', r::text);

  r := public.opsboss_book_create('pubkeyroundrobin0002', s10, 'Rita Robin', 'rita@example.test', '', '{}', '');
  insert into t_results values ('round robin skips the busy member', r->>'ok' = 'true' and r->>'host' = 'Bob', r::text);

  r := public.opsboss_book_create('pubkeyclass000000003', s10, 'Cara One', 'cara1@example.test', '', '{}', '');
  r := public.opsboss_book_create('pubkeyclass000000003', s10, 'Cara Two', 'cara2@example.test', '', '{}', '');
  insert into t_results values ('class takes seats up to capacity', r->>'ok' = 'true', r::text);
  r := public.opsboss_book_create('pubkeyclass000000003', s10, 'Cara Three', 'cara3@example.test', '', '{}', '');
  insert into t_results values ('class full', r->>'error' = 'full', r::text);

  r := public.opsboss_book_create('pubkeyclass000000003', s11, 'Paul Public', 'paul@example.test', '', '{}', '');
  r := public.opsboss_book_create('pubkeyclass000000003', s11 + interval '1 hour', 'Paul Public', 'paul@example.test', '', '{}', '');
  r := public.opsboss_book_create('pubkeyclass000000003', s11 + interval '2 hours', 'Paul Public', 'paul@example.test', '', '{}', '');
  insert into t_results values ('fourth booking in a day by the same person is limited', r->>'error' = 'limit', r::text);

  r := public.opsboss_book_info('pubkeypersonal000001');
  insert into t_results values ('info lists busy times', jsonb_array_length(r->'busy') >= 2, jsonb_array_length(r->'busy')::text);
  execute 'reset role';

  -- ── records written by the bookings ──
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'appts' and data->>'source' = 'booking';
  insert into t_results values ('appointments stored', n = 7, n || ' appts');
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'customers' and data->>'name' = 'Existing Eve';
  insert into t_results values ('no duplicate contact for a known phone', n = 1 and not exists (select 1 from public.opsboss_records where company_id = c_a and coll = 'customers' and data->>'email' = 'eve2@example.test'), n::text);
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'customers' and data->>'source' = 'Online booking';
  insert into t_results values ('new contacts tagged Online booking', n = 4, n::text);
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'leads' and data->>'source' = 'Online booking';
  insert into t_results values ('one open lead per contact', n = 5, n::text);
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'wfevents' and data->>'type' = 'appointment.booked';
  insert into t_results values ('workflow event per booking', n = 7, n::text);
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'alerts' and data->>'kind' = 'appt.booked';
  insert into t_results values ('team alert per booking', n = 7, n::text);
  select count(*) into n from public.opsboss_records where company_id = c_b and coll in ('appts', 'customers', 'leads');
  insert into t_results values ('other company untouched', n = 0, n::text);

  -- ── RLS on calendars ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'calendars';
  insert into t_results values ('tech reads own company calendars', n = 4, n || ' rows');
  begin insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'calendars', 'kx', '{"id":"kx"}'); insert into t_results values ('tech cannot create calendars', false, 'worked');
  exception when others then insert into t_results values ('tech cannot create calendars', true, sqlerrm); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', u_off, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'calendars', 'k5', '{"id":"k5","name":"New"}'); get diagnostics n = row_count;
  insert into t_results values ('office creates calendars', n = 1, n || ' rows');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin update public.opsboss_records set data = '{"id":"k1","name":"x"}' where company_id = c_a and coll = 'calendars' and id = 'k1'; get diagnostics n = row_count;
    insert into t_results values ('finance cannot edit calendars', n = 0, n || ' rows');
  exception when others then insert into t_results values ('finance cannot edit calendars', true, sqlerrm); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'calendars' and company_id = c_a;
  insert into t_results values ('other company sees no calendars', n = 0, n || ' rows');
  execute 'reset role';
end $$;

do $$
declare p int; f int; fails text;
begin
  select count(*) filter (where ok), count(*) filter (where not ok), string_agg(case when not ok then name || ' (' || coalesce(info, '') || ')' end, '; ') into p, f, fails from t_results;
  raise exception 'RESULT: % passed, % failed%', p, f, coalesce(' — ' || fails, '');
end $$;
