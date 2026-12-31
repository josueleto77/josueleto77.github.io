const { chromium } = require('playwright');
// Part 1d — Payments: sub-navigation, recurring invoices, templates, coupons, gift cards, documents & contracts,
// payment links, orders, transactions, products & inventory, settings, roles, public pay.html and sign.html.
// Run: serve the repo root on :8765, then `node opsboss/tests/payments.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(450); };
const text = (p, s) => p.textContent(s).catch(() => '');
const closeAll = p => p.evaluate(() => { const m = document.getElementById('modalRoot'); if (m) m.innerHTML = ''; });
async function session(b, role, X = {}) {
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role, X }) => {
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', city: 'Quincy', state: 'MA', lang: 'en', industries: ['solar', 'hvac', 'roofing'], taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', address: '', createdAt: '2026-01-01T10:00:00Z' } },
      { coll: 'customers', id: 'c2', data: { id: 'c2', name: 'Lou Park', city: 'Quincy', address: '', company: 'Acme Inc', createdAt: '2026-01-02T10:00:00Z' } },
      ...(X.recs || []),
      ...(X.profiles || []).map(([id, d]) => ({ coll: 'profiles', id, data: d })),
    ];
    const members = [{ user_id: 'u1', email: 'me@x.test', name: 'Me', role, created_at: '2026-01-01' }, { user_id: 'u2', email: 'ana@x.test', name: 'Ana Ruiz', role: 'office', created_at: '2026-01-02' }];
    window.__rpc = []; window.__up = [];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async (n, a) => {
        window.__rpc.push([n, a]);
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_my_access') return { data: { role, perms: null, techId: '', company: { id: HOME, name: 'Nexis Power', home: true, status: 'active' }, superadmin: !!X.agency, platform: !!X.agency }, error: null };
        if (n === 'opsboss_role_perms_set') return { data: { role: a.p_role, deny: a.p_deny, grants: a.p_grants }, error: null };
        if (n === 'platform_companies') return { data: [{ id: HOME, name: 'Nexis Power', users: 2, plan: 'internal' }, { id: 'c2', name: 'Lumio Builders', users: 1, plan: 'pro' }], error: null };
        if (n === 'platform_company_profile') return { data: { id: 'c2', name: 'Lumio Builders', status: 'active', plan: 'pro', profile: { email: 'hi@lumio.test', city: 'Boston', state: 'MA', industries: ['roofing'], bp: { legalName: 'Lumio Builders LLC' } }, users: [{ email: 'boss@lumio.test', name: 'Lu Boss', role: 'owner', profile: { title: 'CEO', phone: '617-555-0101' } }] }, error: null };
        if (n === 'opsboss_doc_link') return { data: 'a'.repeat(64), error: null };
        if (n === 'opsboss_recurring_run') return { data: { made: 2 }, error: null };
        if (n === 'opsboss_keys_status') return X.agency ? { data: { stripe: {}, hubspot: {} }, error: null } : { data: null, error: { message: 'Managed by the Tasquill team' } };
        return { data: null, error: null }; },
      from: t => ({ select: () => q(t === 'opsboss_records' ? recs : t === 'opsboss_members' ? members : t === 'opsboss_role_perms' ? (X.rolePerms || []) : []), upsert: async r => { window.__up.push(...[].concat(r)); return { error: null }; }, update: () => ({ eq: async () => ({ error: null }) }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }), getPublicUrl: x => ({ data: { publicUrl: x } }), createSignedUrls: async ps => ({ data: ps.map(x => ({ signedUrl: x })) }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { HOME, role, X });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}

async function local(b, vp = { width: 1400, height: 900 }) {
  const p = await b.newPage({ viewport: vp });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  p.on('dialog', d => d.accept(d.type() === 'prompt' ? (p.__prompt || '') : undefined));
  await p.goto('http://localhost:8765/opsboss/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(1500);
  return { p, errs };
}
const getDb = p => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const save = async p => { await p.click('[data-save]'); await p.waitForTimeout(350); };

(async () => {
  const b = await chromium.launch();
  let { p, errs } = await local(b);
  // ── Navigation ──
  await go(p, '#/invoices');
  ok(/Payments/.test(await text(p, '#nav')), 'menu item is called Payments');
  const tabs = await p.$$eval('.ct-nav a', a => a.map(x => x.textContent.trim()));
  ok(['Invoices', 'Recurring', 'Templates', 'Estimates', 'Documents & contracts', 'Orders', 'Subscriptions', 'Payment links', 'Transactions', 'Products', 'Coupons', 'Gift cards', 'Accounting sync', 'Settings', 'Integrations'].every(t => tabs.includes(t)), 'Payments sub-tabs: ' + tabs.join(','));
  await go(p, '#/plans'); ok(await p.$('.ct-nav a.on[href="#/plans"]'), 'subscriptions (memberships) inside Payments');
  let d = await getDb(p); const c0 = d.customers[0];

  // ── Recurring invoices ──
  await go(p, '#/recurring');
  const nInv0 = d.invoices.length;
  await p.click('[data-act=recEdit]'); await p.waitForTimeout(200);
  await p.fill('#mform [name=name]', 'Monthly care'); await p.selectOption('#mform [name=customerId]', c0.id);
  await p.fill('#mform [name=next]', today()); await p.fill('#mform [name=items]', 'Care plan | 1 | 30\nFilter | 2 | 10'); await p.fill('#mform [name=endAfter]', '2');
  await save(p); await p.waitForTimeout(500);
  d = await getDb(p);
  const rc = d.recurring.find(r => r.name === 'Monthly care'), rinv = d.invoices.filter(i => i.recurringId === rc.id);
  ok(rc && rc.items.length === 2 && rc.items[1].qty === 2 && rc.items[1].price === 10, 'line items parsed from “Name | qty | price”');
  ok(rinv.length === 1 && rinv[0].status === 'draft' && rinv[0].items.length === 2 && d.invoices.length === nInv0 + 1, 'invoice due today created at once');
  ok(rc.count === 1 && rc.next > today(), 'schedule moved to next month ' + rc.next);
  await p.click('[data-act=recRun]'); await p.waitForTimeout(400);
  ok((await getDb(p)).invoices.filter(i => i.recurringId === rc.id).length === 1, 'running again creates nothing');

  // ── Templates ──
  await go(p, '#/invtpls');
  await p.click('[data-act=tplEdit]'); await p.waitForTimeout(200);
  await p.fill('#mform [name=name]', 'Tune-up'); await p.fill('#mform [name=items]', 'Heat pump tune-up | 1 | 189'); await p.fill('#mform [name=dueDays]', '7'); await save(p);
  await p.click('[data-act=tplUse]'); await p.waitForTimeout(200); await save(p); await p.waitForTimeout(300);
  d = await getDb(p);
  const tinv = d.invoices.find(i => (i.items || []).some(x => x.name === 'Heat pump tune-up'));
  ok(tinv && /#\/invoice\//.test(await p.evaluate(() => location.hash)), 'invoice created from template and opened');
  ok(await p.$('[data-act=tplFromInv]') && await p.$('[data-act=invCoupon]'), 'invoice shows Save as template and Apply coupon');

  // ── Coupons ──
  await go(p, '#/coupons');
  await p.click('[data-act=cpnEdit]'); await p.waitForTimeout(200);
  await p.fill('#mform [name=code]', 'save10'); await p.fill('#mform [name=value]', '10'); await save(p);
  d = await getDb(p); ok(d.coupons[0].code === 'SAVE10', 'coupon saved in capitals');
  await p.click('[data-act=cpnEdit]'); await p.waitForTimeout(200); await p.fill('#mform [name=code]', 'SAVE10'); await p.fill('#mform [name=value]', '5'); await save(p);
  ok((await getDb(p)).coupons.length === 1, 'duplicate code refused'); await closeAll(p);
  await go(p, '#/invoice/' + tinv.id);
  await p.click('[data-act=invCoupon]'); await p.waitForTimeout(200); await p.fill('#mform [name=code]', 'NOPE'); await save(p); await closeAll(p);
  await p.click('[data-act=invCoupon]'); await p.waitForTimeout(200); await p.fill('#mform [name=code]', 'save10'); await save(p);
  d = await getDb(p); const cl = d.invoices.find(i => i.id === tinv.id).items.filter(x => x.coupon);
  ok(cl.length === 1 && Math.abs(cl[0].price + 18.9) < 0.01 && d.coupons[0].used === 1, 'coupon 10% → −$18.90 line, use counted (bad code ignored)');

  // ── Gift cards ──
  await go(p, '#/giftcards');
  await p.click('[data-act=gcNew]'); await p.waitForTimeout(200);
  await p.fill('#mform [name=amount]', '50'); await p.selectOption('#mform [name=sell]', 'give'); await save(p);
  d = await getDb(p); const gc = d.giftcards[0];
  ok(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(gc.code) && gc.balance === 50 && !gc.invoiceId, 'gift card given with a code ' + gc.code); await closeAll(p);
  let due = d.invoices.find(i => i.status !== 'draft' && i.status !== 'void' && (i.items || []).length && !(i.payments || []).length);
  if (!due) { // demo data ages: on some dates every invoice is paid, so open one up
    const did = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const i = d.invoices.find(x => (x.items || []).length && x.status !== 'void'); i.payments = []; i.status = 'sent'; i.giftcards = []; localStorage.setItem('opsboss.v1', JSON.stringify(d)); return i.id; });
    await p.reload(); await p.waitForTimeout(1300); d = await getDb(p); due = d.invoices.find(i => i.id === did);
  }
  await go(p, '#/invoice/' + due.id);
  await p.click('[data-act=invGift]'); await p.waitForTimeout(200); await p.fill('#mform [name=code]', gc.code.toLowerCase()); await save(p);
  d = await getDb(p); const gp = d.invoices.find(i => i.id === due.id).payments.find(x => x.method === 'Gift card');
  ok(gp && gp.amount > 0 && Math.abs(d.giftcards[0].balance - (50 - gp.amount)) < 0.01, 'gift card pays the invoice and its balance drops');

  // ── Documents & contracts ──
  await go(p, '#/contracts');
  await p.click('.tabs a[data-v=tpls]'); await p.waitForTimeout(300);
  await p.click('[data-act=docStarters]'); await p.waitForTimeout(300);
  ok((await getDb(p)).doctpls.length === 3, 'three starter templates');
  await p.click('[data-act=docNew]'); await p.waitForTimeout(200);
  await p.selectOption('#mform [name=customerId]', c0.id); await save(p); await p.waitForTimeout(300);
  d = await getDb(p); const doc = d.contracts[0];
  ok(doc.number === 'DOC-1' && doc.status === 'draft' && doc.body.includes(c0.name) && !doc.body.includes('{{customer}}'), 'document made from template with the customer filled in');
  ok(/#\/contract\//.test(await p.evaluate(() => location.hash)) && await p.$('.doc-body h2'), 'document page shows formatted text');
  await p.click('[data-act=docSend]'); await p.waitForTimeout(300);
  ok((await getDb(p)).contracts[0].status === 'sent', 'send marks it sent');
  await p.click('[data-act=docVoid]'); await p.waitForTimeout(200); await p.click('#cfYes'); await p.waitForTimeout(300);
  ok((await getDb(p)).contracts[0].status === 'void', 'void');

  // ── Products & inventory ──
  await go(p, '#/products');
  await p.click('[data-act=prodEdit]'); await p.waitForTimeout(200);
  await p.fill('#mform [name=name]', 'Smart thermostat'); await p.fill('#mform [name=sku]', 'TH-1'); await p.fill('#mform [name=price]', '249');
  await p.selectOption('#mform [name=trackStock]', '1'); await p.fill('#mform [name=stock]', '5'); await save(p);
  d = await getDb(p); const prod = d.pricebook.find(x => x.name === 'Smart thermostat');
  ok(prod && prod.trackStock && prod.stock === 5 && prod.cost === 0, 'product with stock saved');
  ok(!/cost/i.test(await text(p, '#view table thead')), 'products list shows no cost column');
  await p.click('.tabs a[data-v=inv]'); await p.waitForTimeout(300);
  await p.click(`[data-act=stockAdj][data-id="${prod.id}"]`); await p.waitForTimeout(200); await p.fill('#mform [name=qty]', '3'); await save(p);
  ok((await getDb(p)).pricebook.find(x => x.id === prod.id).stock === 8, 'stock adjusted to 8');

  // ── Payment links ──
  await go(p, '#/paylinks');
  await p.click('[data-act=plEdit]'); await p.waitForTimeout(200);
  await p.fill('#mform [name=title]', 'Deposit'); await p.fill('#mform [name=amount]', '100'); await save(p);
  d = await getDb(p); ok(/^[a-z0-9]{16,64}$/.test(d.paylinks[0].pub), 'payment link with a private key');
  ok((await p.$eval('[data-act=portalCopy]', e => e.dataset.url)).includes('pay.html?k=' + d.paylinks[0].pub), 'copy link points to pay.html');

  // ── Orders ──
  await go(p, '#/orders');
  await p.click('[data-act=ordNew]'); await p.waitForTimeout(200);
  await p.selectOption('#mform [name=p1]', prod.id); await p.fill('#mform [name=q1]', '2'); await save(p);
  d = await getDb(p); const ord = d.orders[0], oinv = d.invoices.find(i => i.id === ord.invoiceId);
  ok(ord.number === 'ORD-1' && oinv && oinv.orderId === ord.id && oinv.items[0].qty === 2, 'order creates its invoice');
  ok(!('cost' in ord.items[0]), 'order lines carry no cost');
  await p.evaluate(id => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const i = d.invoices.find(x => x.id === id); const t = i.items.reduce((s, x) => s + x.qty * x.price, 0) * (1 + (d.settings.taxRate || 0) / 100); i.payments.push({ id: 'pp1', amount: Math.round(t * 100) / 100 + 0.01, method: 'Card', date: new Date().toISOString() }); localStorage.setItem('opsboss.v1', JSON.stringify(d)); }, oinv.id);
  await p.reload(); await p.waitForTimeout(1200); await go(p, '#/orders');
  ok(await p.$(`[data-act=ordFulfill][data-id="${ord.id}"]`), 'paid order can be fulfilled');
  await p.click(`[data-act=ordFulfill][data-id="${ord.id}"]`); await p.waitForTimeout(300);
  d = await getDb(p); ok(d.orders[0].fulfillment === 'fulfilled' && d.pricebook.find(x => x.id === prod.id).stock === 6, 'fulfilling takes 2 out of stock (8 → 6)');
  await p.click('.tabs a[data-v=abandoned]'); await p.waitForTimeout(300);
  ok(/No abandoned/.test(await text(p, '#view')), 'abandoned checkouts tab');

  // ── Transactions ──
  await go(p, '#/transactions');
  ok(/Gift card/.test(await text(p, '#view table')), 'transactions list payments (gift card)');
  await p.click('[data-act=txRefund][data-id="pp1"]'); await p.waitForTimeout(200); await p.fill('#mform [name=amount]', '20'); await save(p);
  d = await getDb(p); ok(d.invoices.find(i => i.id === oinv.id).payments.some(x => x.amount === -20 && x.method === 'Refund'), 'refund recorded as a negative payment');

  // ── Settings ──
  await go(p, '#/paysettings');
  await p.fill('[data-k="pay.invPrefix"]', 'N1'); await p.dispatchEvent('[data-k="pay.invPrefix"]', 'change'); await p.waitForTimeout(200);
  ok((await getDb(p)).settings.pay.invPrefix === 'INV-', 'prefix with digits refused');
  await p.fill('[data-k="pay.invPrefix"]', 'NX-'); await p.dispatchEvent('[data-k="pay.invPrefix"]', 'change'); await p.waitForTimeout(200);
  await go(p, '#/invtpls'); await p.click('[data-act=tplUse]'); await p.waitForTimeout(200); await save(p); await p.waitForTimeout(300);
  d = await getDb(p); ok(/^NX-\d+$/.test(d.invoices[0].number), 'new invoices use the prefix ' + d.invoices[0].number);
  await go(p, '#/payinteg'); ok(/Stripe/.test(await text(p, '#view')) && /PayPal/.test(await text(p, '#view')) && /Coming soon/.test(await text(p, '#view')), 'integrations: Stripe live, others structure only');

  // ── Mobile ──
  await p.setViewportSize({ width: 390, height: 844 });
  for (const r of ['#/orders', '#/contracts', '#/transactions']) { await go(p, r); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fits on mobile ' + r); }
  ok(!errs.length, 'no page errors (demo) ' + errs.join(' | '));
  await p.close();

  // ── Roles (cloud mocked) ──
  const blocked = async (s, r) => { await go(s.p, r); return /isn’t available|can’t open/.test(await text(s.p, '#view')); };
  let s = await session(b, 'tech');
  ok(!/Payments/.test(await text(s.p, '#nav')) || !(await s.p.$('#nav a[href="#/invoices"]')), 'tech: no Payments in the menu');
  ok(await blocked(s, '#/orders') && await blocked(s, '#/contracts') && await blocked(s, '#/paylinks'), 'tech: payments pages blocked');
  await s.p.close();
  s = await session(b, 'sales');
  ok(!(await blocked(s, '#/contracts')) && await blocked(s, '#/orders') && await blocked(s, '#/coupons'), 'sales rep: documents yes, orders and coupons no');
  await s.p.close();
  s = await session(b, 'sales_manager');
  ok(!(await blocked(s, '#/contracts')) && await blocked(s, '#/orders'), 'sales manager: documents yes, orders no');
  await s.p.close();
  s = await session(b, 'office', { recs: [{ coll: 'contracts', id: 'd1', data: { id: 'd1', number: 'DOC-7', title: 'Agreement', body: 'x', customerId: 'c1', status: 'draft' } }, { coll: 'recurring', id: 'r1', data: { id: 'r1', name: 'R', customerId: 'c1', status: 'active', every: 'month', next: '2020-01-01', items: [{ name: 'a', qty: 1, price: 1 }] } }] });
  await go(s.p, '#/recurring'); await s.p.waitForTimeout(400);
  ok((await s.p.evaluate(() => window.__rpc.map(x => x[0]))).includes('opsboss_recurring_run'), 'office: recurring invoices created by the server');
  await go(s.p, '#/contract/d1'); await s.p.click('[data-act=docSend]'); await s.p.waitForTimeout(500);
  ok((await s.p.evaluate(() => window.__rpc.map(x => x[0]))).includes('opsboss_doc_link') && (await s.p.inputValue('.modal input[readonly]')).includes('sign.html?t=' + 'a'.repeat(64)), 'office: signing link from the server');
  ok(!s.errs.length, 'no page errors (office) ' + s.errs.join(' | '));
  await s.p.close();
  s = await session(b, 'office', { rolePerms: [{ role: 'office', deny: ['invoices'], grants: [] }] });
  ok(await blocked(s, '#/orders') && await blocked(s, '#/paylinks'), 'Payments turned off for office → blocked');
  await s.p.close();

  // ── Public payment link page ──
  p = await b.newPage({ viewport: { width: 1100, height: 900 } }); errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    window.__pl = [];
    const info = { company: { name: 'Nexis Power', taxRate: 10, paymentsEnabled: true }, link: { title: 'Heat pump tune-up', desc: 'Yearly check', price: 200, unit: 'visit', qty: true, maxQty: 3, coupons: true, tax: true } };
    const client = { rpc: async (fn, a) => { window.__pl.push([fn, a]);
      if (fn === 'opsboss_paylink_info') return { data: info, error: null };
      if (fn === 'opsboss_paylink_coupon') return { data: a.p_code.toUpperCase() === 'SAVE10' ? { ok: true, off: 20 * a.p_qty, label: '10% off' } : { ok: false }, error: null };
      if (fn === 'opsboss_paylink_checkout') return { data: { ok: true, token: 'b'.repeat(64), number: 'ORD-1' }, error: null };
      return { data: null, error: null }; } };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  });
  await p.goto('http://localhost:8765/opsboss/pay.html?k=abcdefghijkmnpqrstuv'); await p.waitForTimeout(1000);
  ok(/Heat pump tune-up/.test(await text(p, '#pl')) && /\$200\.00/.test(await text(p, '#pl')), 'pay page shows product and price');
  await p.click('#qp'); await p.waitForTimeout(200);
  ok(/\$440\.00/.test(await text(p, '.pl-sum')), 'quantity 2 + 10% tax = $440');
  await p.fill('#cp', 'save10'); await p.click('#cpb'); await p.waitForTimeout(300);
  ok(/\$396\.00/.test(await text(p, '.pl-sum')), 'coupon applied ($400 − $40 + tax = $396)');
  await p.click('#go'); await p.waitForTimeout(200);
  ok(/full name/.test(await text(p, '#er')), 'name required');
  await p.fill('#nm', 'Al Buyer'); await p.fill('#em', 'al@example.test');
  const errsBefore = [...errs];
  await Promise.all([p.waitForURL(/portal\.html\?t=b{64}/, { timeout: 5000 }).catch(() => {}), p.click('#go')]);
  ok(/portal\.html\?t=b{64}/.test(p.url()), 'checkout goes to the invoice portal to pay');
  ok(!errsBefore.length, 'no page errors (pay page) ' + errsBefore.join(' | '));
  const bad = await b.newPage(); await bad.goto('http://localhost:8765/opsboss/pay.html?k=x'); await bad.waitForTimeout(400);
  ok(/Link not found/.test(await bad.textContent('#pl')), 'bad payment link rejected'); await bad.close(); await p.close();

  // ── Public signing page ──
  p = await b.newPage({ viewport: { width: 1000, height: 1000 } }); errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    window.__sg = []; let signed = false;
    const doc = () => ({ company: { name: 'Nexis Power' }, customer: { name: 'Eve' }, doc: { number: 'DOC-3', title: 'Install agreement', body: '# Agreement\n\nWe will **install** it.\n\n- Item one\n- Item two', status: signed ? 'signed' : 'viewed', signedBy: signed ? 'Eve Customer' : null, signedAt: signed ? new Date().toISOString() : null } });
    const client = { rpc: async (fn, a) => { window.__sg.push([fn, a]);
      if (fn === 'opsboss_doc_get') return { data: doc(), error: null };
      if (fn === 'opsboss_doc_sign') { signed = true; return { data: { ok: true }, error: null }; }
      return { data: null, error: null }; } };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  });
  await p.goto('http://localhost:8765/opsboss/sign.html?t=' + 'c'.repeat(64)); await p.waitForTimeout(1000);
  ok(await p.$('.doc h2') && await p.$('.doc ul li') && /install/.test(await p.textContent('.doc b')), 'document text formatted');
  await p.click('#signBtn'); await p.waitForTimeout(200); ok(/sign in the box/.test(await text(p, '#er')), 'signature required');
  const bx = await p.$('#sig').then(e => e.boundingBox());
  await p.mouse.move(bx.x + 30, bx.y + 60); await p.mouse.down(); await p.mouse.move(bx.x + 160, bx.y + 90, { steps: 8 }); await p.mouse.move(bx.x + 260, bx.y + 50, { steps: 8 }); await p.mouse.up();
  await p.fill('#sname', 'Eve Customer'); await p.click('#signBtn'); await p.waitForTimeout(200);
  ok(/accept the terms/.test(await text(p, '#er')), 'terms box required');
  await p.check('#agree'); await p.click('#signBtn'); await p.waitForTimeout(700);
  const sg = await p.evaluate(() => window.__sg.find(x => x[0] === 'opsboss_doc_sign'));
  ok(sg && sg[1].p_name === 'Eve Customer' && /^data:image\/png;base64,/.test(sg[1].p_signature), 'signature sent as an image with the name');
  ok(/Signed by Eve Customer/.test(await text(p, '#dc')), 'page shows it signed');
  await p.setViewportSize({ width: 390, height: 844 });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'signing page fits on mobile');
  ok(!errs.length, 'no page errors (sign page) ' + errs.join(' | '));
  const bad2 = await b.newPage(); await bad2.goto('http://localhost:8765/opsboss/sign.html?t=zz'); await bad2.waitForTimeout(400);
  ok(/Link not found/.test(await bad2.textContent('#dc')), 'bad signing link rejected');
  await b.close();
})();
