-- Tasquill — Part 1d tests: payments collections (RLS), payment links, coupons, recurring invoices, document e-signature.
-- Run AFTER payments.sql. One transaction, rolled back at the end; the last error is the report.
-- Expected last line: "RESULT: N passed, 0 failed".

begin;
create temp table t_results (name text, ok boolean, info text) on commit drop;
grant insert, select on t_results to authenticated, anon;

do $$
declare
  u_off uuid := gen_random_uuid(); u_tech uuid := gen_random_uuid(); u_sm uuid := gen_random_uuid(); u_sales uuid := gen_random_uuid();
  u_mkt uuid := gen_random_uuid(); u_fin uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  c_a uuid; c_b uuid; n int; r jsonb; v text; tok text; d jsonb; today text := to_char((now() at time zone 'America/New_York')::date, 'YYYY-MM-DD');
  sig text := 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  P text := 'paylinkfixed00000001'; Q text := 'paylinkproduct000002';
begin
  insert into auth.users (id, email, email_confirmed_at, aud, role) values
    (u_off, 'py-off@example.test', now(), 'authenticated', 'authenticated'), (u_tech, 'py-tech@example.test', now(), 'authenticated', 'authenticated'),
    (u_sm, 'py-sm@example.test', now(), 'authenticated', 'authenticated'), (u_sales, 'py-sales@example.test', now(), 'authenticated', 'authenticated'),
    (u_mkt, 'py-mkt@example.test', now(), 'authenticated', 'authenticated'), (u_fin, 'py-fin@example.test', now(), 'authenticated', 'authenticated'),
    (u_b, 'py-b@example.test', now(), 'authenticated', 'authenticated');
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('PY Alpha', 'active', 'internal', 'free') returning id into c_a;
  insert into public.opsboss_companies (name, status, plan, billing_status) values ('PY Beta', 'active', 'internal', 'free') returning id into c_b;
  insert into public.opsboss_members (company_id, user_id, email, name, role) values
    (c_a, u_off, 'py-off@example.test', 'Office', 'office'), (c_a, u_tech, 'py-tech@example.test', 'Tech', 'tech'),
    (c_a, u_sm, 'py-sm@example.test', 'Sales manager', 'sales_manager'), (c_a, u_sales, 'py-sales@example.test', 'Rep', 'sales'),
    (c_a, u_mkt, 'py-mkt@example.test', 'Marketing', 'marketing'), (c_a, u_fin, 'py-fin@example.test', 'Finance', 'finance'),
    (c_b, u_b, 'py-b@example.test', 'Beta owner', 'owner');
  insert into public.opsboss_records (company_id, coll, id, data) values
    (c_a, 'settings', 'main', '{"company":"PY Alpha","tz":"America/New_York","taxRate":10,"counters":{"inv":3},"pay":{"invPrefix":"INV-"}}'),
    (c_a, 'techs', 'rep1', '{"id":"rep1","name":"Rep One","email":"py-sales@example.test"}'),
    (c_a, 'invoices', 'i7', '{"id":"i7","number":"INV-7","customerId":"cu1","items":[],"payments":[]}'),
    (c_a, 'customers', 'cu1', '{"id":"cu1","name":"Existing Eve","phone":"(617) 555-0199","email":"eve@example.test"}'),
    (c_a, 'pricebook', 'pb1', '{"id":"pb1","name":"Heat pump tune-up","price":200,"cost":80,"unit":"visit","division":"hvac"}'),
    (c_a, 'paylinks', 'pl1', jsonb_build_object('id', 'pl1', 'title', 'Deposit', 'mode', 'amount', 'amount', 100, 'pub', P, 'active', true, 'allowQty', true, 'maxQty', 3, 'allowCoupon', true, 'tax', false)),
    (c_a, 'paylinks', 'pl2', jsonb_build_object('id', 'pl2', 'mode', 'product', 'productId', 'pb1', 'pub', Q, 'active', true)),
    (c_a, 'paylinks', 'pl3', '{"id":"pl3","mode":"amount","amount":50,"pub":"paylinkinactive00003","active":false}'),
    (c_a, 'coupons', 'cp1', '{"id":"cp1","code":"SAVE10","type":"percent","value":10,"active":true}'),
    (c_a, 'coupons', 'cp2', '{"id":"cp2","code":"OLD","type":"fixed","value":20,"active":true,"expires":"2020-01-01"}'),
    (c_a, 'coupons', 'cp3', '{"id":"cp3","code":"ONCE","type":"fixed","value":20,"active":true,"maxUses":1,"used":1}'),
    (c_a, 'recurring', 'rc1', jsonb_build_object('id', 'rc1', 'name', 'Monthly care', 'customerId', 'cu1', 'status', 'active', 'every', 'month', 'next', today, 'endAfter', 2,
      'items', '[{"name":"Care plan","qty":1,"price":30}]'::jsonb, 'dueDays', 10)),
    (c_a, 'recurring', 'rc2', '{"id":"rc2","name":"Paused","customerId":"cu1","status":"paused","every":"month","next":"2020-01-01","items":[]}'),
    (c_a, 'contracts', 'dc1', '{"id":"dc1","number":"DOC-1","title":"Install agreement","body":"Terms","customerId":"cu1","status":"sent","ownerId":"rep1"}'),
    (c_a, 'contracts', 'dc2', '{"id":"dc2","number":"DOC-2","title":"Other rep","body":"x","status":"draft","ownerId":"zz"}'),
    (c_a, 'orders', 'o0', '{"id":"o0","number":"ORD-0"}'), (c_a, 'previews', 'rv1', '{"id":"rv1","rating":5}'),
    (c_b, 'orders', 'ob', '{"id":"ob","number":"ORD-9"}'), (c_b, 'paylinks', 'plb', '{"id":"plb","mode":"amount","amount":10,"pub":"paylinkbeta000000009","active":true}');

  -- ── payment link page (anon) ──
  execute 'set local role anon';
  r := public.opsboss_paylink_info(Q);
  insert into t_results values ('product link shows sale price', (r->'link'->>'price')::numeric = 200, r->'link'->>'price');
  insert into t_results values ('link never shows cost', position('80' in (r->'link')::text) = 0 and not (r::text like '%cost%'), (r->'link')::text);
  insert into t_results values ('company tax rate shown', (r->'company'->>'taxRate')::numeric = 10, r->'company'->>'taxRate');
  insert into t_results values ('inactive link is invalid', public.opsboss_paylink_info('paylinkinactive00003')->>'error' = 'invalid', '');
  insert into t_results values ('bad key is invalid', public.opsboss_paylink_info('../x')->>'error' = 'invalid', '');
  insert into t_results values ('coupon SAVE10 on 2 × $100', (public.opsboss_paylink_coupon(P, 'save10', 2)->>'off')::numeric = 20, public.opsboss_paylink_coupon(P, 'save10', 2)::text);
  insert into t_results values ('expired coupon refused', not (public.opsboss_paylink_coupon(P, 'OLD', 1)->>'ok')::boolean, '');
  insert into t_results values ('used-up coupon refused', not (public.opsboss_paylink_coupon(P, 'ONCE', 1)->>'ok')::boolean, '');
  insert into t_results values ('coupons off on product link', not (public.opsboss_paylink_coupon(Q, 'SAVE10', 1)->>'ok')::boolean, '');
  insert into t_results values ('bad email refused', public.opsboss_paylink_checkout(P, 1, 'Al Buyer', 'nope', '', '')->>'error' = 'email', '');
  insert into t_results values ('bad coupon stops checkout', public.opsboss_paylink_checkout(P, 1, 'Al Buyer', 'al@example.test', '', 'NOPE')->>'error' = 'coupon', '');
  r := public.opsboss_paylink_checkout(P, 9, 'Al Buyer', 'Al@Example.test', '617-555-0123', 'save10');
  insert into t_results values ('checkout returns invoice portal token', r->>'token' ~ '^[a-f0-9]{64}$', r::text);
  execute 'reset role';
  select data into d from public.opsboss_records where company_id = c_a and coll = 'orders' and data->>'source' = 'paylink';
  insert into t_results values ('quantity capped at max (3)', (d->>'subtotal')::numeric = 300, d->>'subtotal');
  insert into t_results values ('coupon discount on order', (d->>'discount')::numeric = 30, d->>'discount');
  insert into t_results values ('order number', d->>'number' = 'ORD-1', d->>'number');
  select data into d from public.opsboss_records where company_id = c_a and coll = 'invoices' and data->>'source' = 'paylink';
  insert into t_results values ('invoice number continues past INV-7', d->>'number' = 'INV-8', d->>'number');
  insert into t_results values ('no-tax link: total with tax = $270', round(opsboss_private.items_total(d->'items', 10), 2) = 270, opsboss_private.items_total(d->'items', 10)::text);
  insert into t_results values ('invoice sent and linked to portal', d->>'status' = 'sent' and exists (select 1 from public.opsboss_portal_links where token = r->>'token' and kind = 'invoice' and record_id = d->>'id'), '');
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'customers' and lower(data->>'email') = 'al@example.test';
  insert into t_results values ('buyer saved as contact', n = 1, n::text);
  insert into t_results values ('coupon use counted', (select (data->>'used')::int from public.opsboss_records where company_id = c_a and coll = 'coupons' and id = 'cp1') = 1, '');
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'alerts' and data->>'kind' = 'order.new';
  insert into t_results values ('team alert for new order', n = 1, n::text);
  execute 'set local role anon';
  r := public.opsboss_paylink_checkout(Q, 5, 'Eve', 'eve@example.test', '', '');
  execute 'reset role';
  select data into d from public.opsboss_records where company_id = c_a and coll = 'orders' and data->>'paylinkId' = 'pl2';
  insert into t_results values ('no-quantity link buys 1', (d->>'subtotal')::numeric = 200, d->>'subtotal');
  insert into t_results values ('existing contact matched by email', d->>'customerId' = 'cu1', d->>'customerId');
  execute 'set local role anon';
  for i in 1..5 loop r := public.opsboss_paylink_checkout(Q, 1, 'Spam Bot', 'spam@example.test', '', ''); end loop;
  execute 'reset role';
  insert into t_results values ('6th checkout in a day is refused', r->>'error' = 'limit', r::text);
  select count(*) into n from public.opsboss_records where company_id = c_b and coll in ('orders', 'invoices', 'customers');
  insert into t_results values ('other company untouched', n = 1, n::text);

  -- ── RLS ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_off, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll in ('orders', 'paylinks', 'coupons', 'recurring');
  insert into t_results values ('office reads payments records', n >= 10, n || ' rows');
  insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'giftcards', 'g1', '{"id":"g1","code":"GIFT-1","balance":50}'); get diagnostics n = row_count;
  insert into t_results values ('office creates gift cards', n = 1, '');
  select count(*) into n from public.opsboss_records where coll = 'orders' and company_id = c_b;
  insert into t_results values ('office sees no other company orders', n = 0, '');
  r := public.opsboss_recurring_run();
  insert into t_results values ('recurring run creates the due invoice', (r->>'made')::int = 1, r::text);
  r := public.opsboss_recurring_run();
  insert into t_results values ('second run creates nothing', (r->>'made')::int = 0, r::text);
  execute 'reset role';
  select data into d from public.opsboss_records where company_id = c_a and coll = 'recurring' and id = 'rc1';
  insert into t_results values ('schedule advanced one month', d->>'next' = to_char(today::date + interval '1 month', 'YYYY-MM-DD') and (d->>'count')::int = 1, d->>'next');
  select data into d from public.opsboss_records where company_id = c_a and coll = 'invoices' and data->>'recurringId' = 'rc1';
  insert into t_results values ('recurring invoice: items, draft, due +10', d->'items'->0->>'name' = 'Care plan' and d->>'status' = 'draft' and d->>'due' = to_char(today::date + 10, 'YYYY-MM-DD'), d::text);
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'invoices' and data->>'recurringId' = 'rc2';
  insert into t_results values ('paused schedule makes nothing', n = 0, n::text);

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll in ('orders', 'paylinks', 'coupons', 'giftcards', 'recurring', 'contracts', 'doctpls', 'previews');
  insert into t_results values ('tech sees no payments or documents', n = 0, n || ' rows');
  begin insert into public.opsboss_records (company_id, coll, id, data) values (c_a, 'orders', 'ox', '{"id":"ox"}'); insert into t_results values ('tech cannot create orders', false, 'worked');
  exception when others then insert into t_results values ('tech cannot create orders', true, sqlerrm); end;
  insert into t_results values ('tech recurring run does nothing', (public.opsboss_recurring_run()->>'made')::int = 0, '');
  begin v := public.opsboss_doc_link('dc1'); insert into t_results values ('tech cannot get a signing link', false, 'worked');
  exception when others then insert into t_results values ('tech cannot get a signing link', true, sqlerrm); end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', u_sm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'orders';
  insert into t_results values ('sales manager sees no orders', n = 0, n || ' rows');
  select count(*) into n from public.opsboss_records where coll = 'contracts';
  insert into t_results values ('sales manager sees documents', n = 2, n || ' rows');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', u_sales, 'role', 'authenticated', 'email', 'py-sales@example.test')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'contracts';
  insert into t_results values ('sales rep sees only own documents', n = 1, n || ' rows');
  tok := public.opsboss_doc_link('dc1');
  insert into t_results values ('rep gets signing link for own document', tok ~ '^[a-f0-9]{64}$', tok);
  begin v := public.opsboss_doc_link('dc2'); insert into t_results values ('rep cannot link others document', false, 'worked');
  exception when others then insert into t_results values ('rep cannot link others document', true, sqlerrm); end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', u_sales, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin v := public.opsboss_doc_link('dc1'); insert into t_results values ('rep with no team profile gets no link', false, 'worked');
  exception when others then insert into t_results values ('rep with no team profile gets no link', true, sqlerrm); end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', u_mkt, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll = 'previews';
  insert into t_results values ('marketing reads product reviews', n = 1, n || ' rows');
  select count(*) into n from public.opsboss_records where coll in ('orders', 'coupons');
  insert into t_results values ('marketing sees no orders/coupons', n = 0, n || ' rows');
  execute 'reset role';

  insert into public.opsboss_role_perms (company_id, role, deny) values (c_a, 'finance', array['invoices']);
  perform set_config('request.jwt.claims', json_build_object('sub', u_fin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.opsboss_records where coll in ('orders', 'paylinks');
  insert into t_results values ('Payments turned off for finance → hidden', n = 0, n || ' rows');
  execute 'reset role';

  -- ── e-signature (anon) ──
  execute 'set local role anon';
  r := public.opsboss_doc_get(tok);
  insert into t_results values ('document opens with title and body', r->'doc'->>'title' = 'Install agreement' and r->'doc'->>'body' = 'Terms', r::text);
  insert into t_results values ('opening marks it viewed', r->'doc'->>'status' = 'viewed', r->'doc'->>'status');
  insert into t_results values ('bad token invalid', public.opsboss_doc_get(repeat('a', 64))->>'error' = 'invalid', '');
  insert into t_results values ('signature must be an image', public.opsboss_doc_sign(tok, 'Eve Existing', 'hello')->>'error' = 'signature', '');
  insert into t_results values ('name required', public.opsboss_doc_sign(tok, 'E', sig)->>'error' = 'name', '');
  r := public.opsboss_doc_sign(tok, 'Eve Existing', sig);
  insert into t_results values ('customer signs', (r->>'ok')::boolean, r::text);
  insert into t_results values ('cannot sign twice', public.opsboss_doc_sign(tok, 'Eve Existing', sig)->>'error' = 'already', '');
  insert into t_results values ('cannot decline after signing', public.opsboss_doc_decline(tok, 'no')->>'error' = 'closed', '');
  execute 'reset role';
  select data into d from public.opsboss_records where company_id = c_a and coll = 'contracts' and id = 'dc1';
  insert into t_results values ('document saved as signed', d->>'status' = 'signed' and d->>'signedBy' = 'Eve Existing', d->>'status');
  select count(*) into n from public.opsboss_portal_events where record_id = 'dc1' and kind = 'doc' and event = 'signed' and signature = sig;
  insert into t_results values ('signature kept in audit log', n = 1, n::text);
  select count(*) into n from public.opsboss_records where company_id = c_a and coll = 'alerts' and data->>'kind' in ('doc.viewed', 'doc.signed');
  insert into t_results values ('team alerted (viewed + signed)', n = 2, n::text);
  update public.opsboss_records set data = data || '{"status":"sent"}' where company_id = c_a and coll = 'contracts' and id = 'dc2';
  tok := opsboss_private.link_for(c_a, 'doc', 'dc2');
  execute 'set local role anon';
  r := public.opsboss_doc_decline(tok, 'Price too high');
  execute 'reset role';
  insert into t_results values ('customer can decline', (r->>'ok')::boolean and (select data->>'status' from public.opsboss_records where company_id = c_a and coll = 'contracts' and id = 'dc2') = 'declined', r::text);
  execute 'set local role anon';
  begin perform opsboss_private.next_no(c_a, 'inv'); insert into t_results values ('anon cannot call private helpers', false, 'worked');
  exception when others then insert into t_results values ('anon cannot call private helpers', true, sqlerrm); end;
  execute 'reset role';
end $$;

do $$
declare p int; f int; fails text;
begin
  select count(*) filter (where ok), count(*) filter (where not ok), string_agg(case when not ok then name || ' (' || coalesce(info, '') || ')' end, '; ') into p, f, fails from t_results;
  raise exception 'RESULT: % passed, % failed%', p, f, coalesce(' — ' || fails, '');
end $$;
