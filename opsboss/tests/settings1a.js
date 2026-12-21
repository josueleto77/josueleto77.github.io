const { chromium } = require('playwright');
// Part 1a — Settings: Business Profile, My Profile, Users, Roles & permissions, Agency View, sales trades.
// Run: serve the repo root on :8765, then `node opsboss/tests/settings1a.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };

async function session(b, role, X = {}) {
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role, X }) => {
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', city: 'Quincy', state: 'MA', lang: 'en', industries: ['solar', 'hvac', 'roofing'], taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', address: '', createdAt: '2026-01-01T10:00:00Z' } },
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
const hrefs = (p, sel) => p.$$eval(sel, xs => xs.map(x => x.getAttribute('href') || x.dataset.app || ''));
const closeAll = p => p.evaluate(() => { const m = document.getElementById('modalRoot'); if (m) m.innerHTML = ''; });

(async () => {
  const b = await chromium.launch();
  // ── Company owner (not Tasquill): business only ──
  let { p, errs } = await session(b, 'owner');
  ok(!(await hrefs(p, '#nav a')).includes('#/agency'), 'owner: no Agency View in the menu');
  await go(p, '#/apps'); let apps = await hrefs(p, '#appCats .app-t');
  ok(!apps.includes('#/agency') && !apps.includes('#/audit') && apps.includes('#/bizprofile') && apps.includes('#/perms'), 'owner Apps: Business Profile and Roles & permissions, no Agency View or Audit log ' + apps.join(' '));
  await go(p, '#/agency'); ok(!/Agency View/.test(await p.textContent('#view .page-head').catch(() => '')), 'owner cannot open #/agency');
  await go(p, '#/settings'); let t = await p.textContent('#view');
  const hs = await p.$$eval('#view .card-h h3', xs => xs.map(x => x.textContent).join('|'));
  ok(!/Integration keys|HighLevel/.test(hs) && !/below, in/.test(t), 'owner Settings: no integration keys or HighLevel token cards ' + hs);
  ok(/Business Profile/.test(await p.textContent('.set-nav')) && !/Agency View/.test(await p.textContent('.set-nav')), 'Settings submenu without the agency section');
  await go(p, '#/integrations'); t = await p.textContent('#view');
  ok(/Your accounts/.test(t) && !/Company accounts/.test(t), 'owner Integrations: personal accounts only');
  // Business Profile: validation and save
  await go(p, '#/bizprofile');
  await p.fill('[data-bp=general][data-k=email]', 'not-an-email'); await p.click('[data-act=bpUpdate][data-sec=general]'); await p.waitForTimeout(300);
  ok(/valid email/.test(await p.textContent('[data-sec=general] .bp-msg')) && !(await p.evaluate(() => window.__up.some(r => r.coll === 'settings' && /not-an-email/.test(JSON.stringify(r))))), 'invalid email is rejected and not saved');
  await p.fill('[data-bp=general][data-k=email]', 'office@nexis.test'); await p.fill('[data-bp=general][data-k=legalName]', 'Nexis Power LLC');
  await p.click('[data-act=bpUpdate][data-sec=general]'); await p.waitForTimeout(2500);
  ok(/Saved/.test(await p.textContent('[data-sec=general] .bp-msg').catch(() => '')) || await p.evaluate(() => window.__up.some(r => JSON.stringify(r).includes('Nexis Power LLC'))), 'general section saves');
  await p.fill('[data-bp=address][data-k=city]', 'Braintree'); await p.click('[data-act=bpUpdate][data-sec=address]'); await p.waitForTimeout(900);
  ok(/Braintree/.test(await p.textContent('.sidebar .brand')), 'saved city feeds the portal header');
  await p.selectOption('[data-bp=business][data-k=regType]', 'EIN (USA)'); await p.fill('[data-bp=business][data-k=regNumber]', '123'); await p.click('[data-act=bpUpdate][data-sec=business]'); await p.waitForTimeout(300);
  ok(/9 digits/.test(await p.textContent('[data-sec=business] .bp-msg')), 'EIN must have 9 digits');
  await p.waitForTimeout(2500);
  ok(await p.evaluate(() => window.__up.some(r => r.coll === 'settings' && JSON.stringify(r).includes('Nexis Power LLC') && JSON.stringify(r).includes('office@nexis.test'))), 'Business Profile is stored in the company settings');
  // Roles & permissions
  await go(p, '#/perms');
  ok(await p.$eval('[data-pm=office][data-mod=invoices]', e => e.checked && !e.disabled), 'office has Payments by default');
  ok(await p.$eval('[data-pm=marketing][data-mod=invoices]', e => e.disabled), 'modules outside a role are locked');
  await p.click('[data-pm=office][data-mod=invoices]'); await p.waitForTimeout(500);
  let call = await p.evaluate(() => window.__rpc.filter(x => x[0] === 'opsboss_role_perms_set').pop());
  ok(call && call[1].p_role === 'office' && call[1].p_deny.includes('invoices'), 'turning Payments off for Office calls the server');
  await p.click('[data-pg=office]'); await p.waitForTimeout(500);
  call = await p.evaluate(() => window.__rpc.filter(x => x[0] === 'opsboss_role_perms_set').pop());
  ok(call && call[1].p_grants.includes('profiles'), 'owner can give profile access to a role');
  // My Profile
  await go(p, '#/myprofile'); await p.fill('#pfForm [name=title]', 'Founder'); await p.fill('#pfForm [name=phone]', '617 555 0100'); await p.click('[data-act=pfSave]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => window.__up.some(r => r.coll === 'profiles' && r.id === 'u1' && r.data.title === 'Founder')), 'My Profile saves to my own profile record');
  // Sales trade + commission plan
  await closeAll(p); await go(p, '#/team'); await p.click('[data-act=newTech]'); await p.waitForTimeout(400);
  const opts = await p.$$eval('[name=trade] option', xs => xs.map(x => x.textContent));
  ok(['Solar Sales Consultant', 'HVAC Sales', 'Roofing Sales', 'All Services Sales'].every(x => opts.includes(x)), 'Trade lists the sales positions');
  await p.fill('#mform [name=name]', 'Rita Sol'); await p.selectOption('[name=trade]', 'sales_solar'); await p.waitForTimeout(200);
  ok(await p.$eval('[name=division]', e => e.value) === 'solar' && !!(await p.$('#tmPlan [data-cp=epc]')) && !(await p.$('#tmPlan [data-cp=hvacPct]')), 'Solar Sales Consultant shows the solar commission plan');
  await p.selectOption('#tmPlan [data-cp-tier]', 'elite'); ok(await p.$eval('#tmPlan [data-cp=epc]', e => e.value) === '3', 'choosing Elite sets the 3.00 baseline');
  await p.click('[data-save]'); await p.waitForTimeout(800);
  await p.selectOption('[name=trade]', 'sales_all').catch(() => {});
  ok(await p.evaluate(() => window.__up.some(r => r.coll === 'settings' && r.id === 'private' && JSON.stringify(r.data.repPlans || {}).includes('"tier":"elite"'))), 'the commission plan is saved with the team member');
  ok(/Solar Sales Consultant/.test(await p.textContent('#view')), 'team card shows the sales position');
  ok(!errs.length, 'no page errors (owner) ' + errs.join(' | '));
  await p.close();

  // ── Office with Payments turned off and no profile access ──
  ({ p, errs } = await session(b, 'office', { rolePerms: [{ role: 'office', deny: ['invoices'], grants: [] }] }));
  await p.waitForTimeout(800); await go(p, '#/home');
  ok(!(await hrefs(p, '#nav a')).includes('#/invoices'), 'office: Invoices gone from the menu');
  await go(p, '#/apps'); apps = await hrefs(p, '#appCats .app-t');
  ok(!apps.includes('#/invoices') && !apps.includes('#/money') && !apps.includes('#/perms'), 'office Apps: no Invoices, Money or permissions');
  await p.click('#qaBtn'); await p.waitForTimeout(200);
  ok(!(await p.$$eval('#qaMenu [data-qa]', xs => xs.map(x => x.dataset.qa))).includes('payment'), 'office quick actions: no New Payment');
  await p.evaluate(() => document.querySelectorAll('#qaMenu').forEach(x => x.remove()));
  await go(p, '#/users'); await p.waitForTimeout(500);
  ok((await p.$$('[data-act=userProfile]')).length === 1, 'office sees only their own profile button');
  ok(!errs.length, 'no page errors (office) ' + errs.join(' | '));
  await p.close();

  // ── Office with profile access granted ──
  ({ p, errs } = await session(b, 'office', { rolePerms: [{ role: 'office', deny: [], grants: ['profiles'] }], profiles: [['u2', { title: 'Coordinator', phone: '617-555-0199' }]] }));
  await p.waitForTimeout(800); await go(p, '#/users'); await p.waitForTimeout(500);
  ok((await p.$$('[data-act=userProfile]')).length === 2, 'with the grant, office sees every profile');
  await p.click('[data-act=userProfile][data-id=u2]'); await p.waitForTimeout(300);
  ok(/Coordinator/.test(await p.textContent('#modalRoot')), 'profile shows the teammate details');
  ok(!errs.length, 'no page errors (office + grant) ' + errs.join(' | '));
  await p.close();

  // ── Tasquill agency ──
  ({ p, errs } = await session(b, 'owner', { agency: true }));
  ok((await hrefs(p, '#nav a')).includes('#/agency'), 'agency: Agency View in the menu');
  await go(p, '#/agency'); t = await p.textContent('#view');
  ok(/Tasquill Agency View/.test(t) && /Companies/.test(t) && /Integrations & keys/.test(t) && /Audit logs/.test(t), 'Agency View lists companies, integrations and audit');
  await go(p, '#/agency?profiles'); await p.waitForTimeout(500);
  await p.click('[data-act=agProfile][data-id=c2]'); await p.waitForTimeout(400);
  t = await p.textContent('#modalRoot');
  ok(/Lumio Builders LLC/.test(t) && /Lu Boss/.test(t) && /CEO/.test(t), 'agency reads another company profile and its users');
  await closeAll(p); await go(p, '#/settings'); t = await p.textContent('#view');
  ok(/Integration keys/.test(t) && /Tasquill agency/.test(t), 'agency sees the keys card, marked Tasquill agency');
  await go(p, '#/integrations'); ok(/Company accounts/.test(await p.textContent('#view')), 'agency sees company integrations');
  ok(!errs.length, 'no page errors (agency) ' + errs.join(' | '));
  await b.close();
})();
