const { chromium } = require('playwright');
// Plans & billing in the client, against a mocked Supabase backend:
// trial banner and Plan & billing card (monthly/annual prices, extra users), choosing a plan calls opsboss-billing,
// hitting the user limit shows an upgrade dialog, a read-only company sees the read-only banner, the main company
// sees no plans, and the super-admin Companies page shows MRR and can set a plan by hand.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/billing.js`.
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const CO = '11111111-2222-3333-4444-555555555555';
const SETTINGS = { coll: 'settings', id: 'main', data: { company: 'Acme Roofing', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 }, wfSeeded: true } };
async function session(b, { home = false, superadmin = false, role = 'owner', billing }) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  p.__bill = [];
  await p.route('**/functions/v1/opsboss-billing', async r => { const body = JSON.parse(r.request().postData() || '{}'); p.__bill.push(body); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body.action === 'checkout' ? { ok: true, updated: true } : { ok: true }) }); });
  await p.route('**/functions/v1/opsboss-email', r => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'server', message: 'SEAT_LIMIT: Your plan allows 3 users and you have 3. Upgrade in Settings → Plan & billing to add more.' }) }));
  await p.addInitScript(({ home, superadmin, role, billing, CO, SETTINGS }) => {
    window.__rpc = [];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: JSON.parse(JSON.stringify(list)), error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'owner@acme.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async (n, a) => { window.__rpc.push([n, a]);
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_my_access') return { data: { role, perms: null, techId: '', company: { id: CO, name: 'Acme Roofing', home, status: 'active' }, billing, superadmin }, error: null };
        if (n === 'opsboss_invite_create') return { data: null, error: { message: 'SEAT_LIMIT: Your plan allows 3 users and you have 3. Upgrade in Settings → Plan & billing to add more.' } };
        if (n === 'opsboss_admin_companies') return { data: [
          { id: 'home', name: 'Nexis Power', home: true, status: 'active', users: 2, records: 5400, owners: [], pending: [], billing: { plan: 'internal', status: 'free' } },
          { id: 'c2', name: 'Acme Roofing', home: false, status: 'active', users: 12, records: 40, owners: [], pending: [], billing: { plan: 'pro', planName: 'Pro', status: 'active', used: 12, included: 10, mrr: 289, writable: true } },
          { id: 'c3', name: 'Bolt Solar', home: false, status: 'active', users: 2, records: 3, owners: [], pending: [], billing: { plan: 'trial', planName: 'Free trial', status: 'trialing', used: 2, included: 10, mrr: 0, trialEndsAt: '2027-01-01T00:00:00Z', writable: true } },
          { id: 'c4', name: 'Late HVAC', home: false, status: 'active', users: 4, records: 9, owners: [], pending: [], billing: { plan: 'starter', planName: 'Starter', status: 'past_due', used: 4, included: 3, mrr: 124, graceUntil: '2026-12-20T00:00:00Z', writable: true } }], error: null };
        if (n === 'opsboss_ghl_config' || n === 'opsboss_keys_status') return { data: {}, error: null };
        return { data: null, error: null }; },
      from: t => t !== 'opsboss_records' ? q(t === 'opsboss_members' ? [{ user_id: 'u1', email: 'owner@acme.test', name: 'Owner', role: 'owner' }] : []) : ({ select: () => q([SETTINGS]), upsert: async () => ({ error: null }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: path => ({ data: { publicUrl: 'https://cdn.test/' + path } }), createSignedUrls: async () => ({ data: [] }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { home, superadmin, role, billing, CO, SETTINGS });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2000);
  return { p, errs };
}
const trial = { plan: 'trial', planName: 'Free trial', status: 'trialing', interval: 'month', trialEndsAt: new Date(Date.now() + 5 * 864e5).toISOString(), writable: true, included: 10, cap: 10, used: 3, office: 2, techs: 2, subs: 1, aiQuota: 50, hasSubscription: false, mrr: 0 };
(async () => {
  const b = await chromium.launch();
  // 1) Trial company, owner.
  let { p, errs } = await session(b, { billing: trial });
  assert(/Free trial:.*5 days left.*3 of 10 users/.test(await p.textContent('#billBanner')), 'trial banner with days left and users');
  await p.evaluate(() => location.hash = '#/settings'); await p.waitForTimeout(700);
  let card = await p.textContent('#planCard');
  assert(/Starter/.test(card) && /\$99/.test(card) && /\$249/.test(card) && /\$499/.test(card), 'three plans with monthly prices');
  assert(/2 field techs \(count as ½\)/.test(card) && /1 subcontractor \(free\)/.test(card), 'field techs count as half, subcontractors free');
  assert(/With your 3 users/.test(card) === false, 'no extra-user total when within the plan');
  await p.click('[data-act="planYear"][data-y="1"]'); card = await p.textContent('#planCard');
  assert(/\$2,490/.test(card) && /\/year/.test(card), 'annual prices = 10 months');
  await p.click('[data-act="planPick"][data-plan="pro"]'); await p.waitForTimeout(500);
  assert(p.__bill.some(x => x.action === 'checkout' && x.plan === 'pro' && x.interval === 'year'), 'choosing Pro annual calls the billing function');
  // seat limit when inviting
  await p.fill('#inviteForm [name=email]', 'new@acme.test'); await p.click('#inviteForm button'); await p.waitForTimeout(800);
  const mt = await p.textContent('.modal').catch(() => '');
  assert(/User limit reached/.test(mt) && /allows 3 users/.test(mt) && !/SEAT_LIMIT/.test(mt), 'user-limit dialog with an upgrade button');
  assert(!errs.length, 'no page errors (trial): ' + errs.join(' | '));
  await p.close();

  // 2) Read-only company, non-admin user.
  ({ p, errs } = await session(b, { role: 'office', billing: { ...trial, status: 'canceled', trialEndsAt: null, graceUntil: null, writable: false } }));
  assert(/read-only/.test(await p.textContent('#billBanner')) && /ask the owner/.test(await p.textContent('#billBanner')), 'read-only banner for everyone');
  await p.close();

  // 3) Past due, admin, extra users on Starter.
  ({ p, errs } = await session(b, { role: 'admin', billing: { ...trial, plan: 'starter', planName: 'Starter', status: 'past_due', trialEndsAt: null, graceUntil: new Date(Date.now() + 3 * 864e5).toISOString(), hasSubscription: true, included: 3, cap: null, used: 5 } }));
  assert(/Payment failed.*3 days/.test(await p.textContent('#billBanner')), 'past-due banner with grace days');
  await p.evaluate(() => location.hash = '#/settings'); await p.waitForTimeout(600);
  card = await p.textContent('#planCard');
  assert(/With your 5 users: \$149/.test(card), 'starter total with 2 extra users ($99 + 2×$25)');
  assert(/Only an owner can change the plan/.test(card), 'admins see plans but only owners change them');
  await p.close();

  // 4) Main company: no plans.
  ({ p, errs } = await session(b, { home: true, superadmin: true, billing: { plan: 'internal', planName: 'Internal', status: 'free', writable: true, included: null, used: 2 } }));
  await p.evaluate(() => location.hash = '#/settings'); await p.waitForTimeout(600);
  assert(!(await p.$('#planCard')) && !(await p.$('#billBanner')), 'main company: no plan card and no banner');
  await p.evaluate(() => location.hash = '#/companies'); await p.waitForTimeout(800);
  const v = await p.textContent('#view');
  assert(/\$289/.test(v) && /\$3,468/.test(v) && /2 paying/.test(v) === false && /1 paying/.test(v), 'Companies: MRR counts only active paying companies');
  assert(/Payment problems\s*1/.test(v) && /Internal plan · unlimited users/.test(v), 'payment problems KPI and internal plan line');
  await p.click('[data-act="coPlan"][data-id="c3"]'); await p.waitForTimeout(200);
  await p.selectOption('#cpPlan', 'enterprise'); await p.selectOption('#cpStatus', 'free'); await p.fill('#cpSeats', '60'); await p.click('#cpSave'); await p.waitForTimeout(300);
  const call = await p.evaluate(() => window.__rpc.find(r => r[0] === 'opsboss_admin_set_plan'));
  assert(call && call[1].p_company === 'c3' && call[1].p_plan === 'enterprise' && call[1].p_billing === 'free' && call[1].p_seat_limit === 60 && call[1].p_trial_days === null, 'super-admin sets Enterprise / billed by Tasquill / 60 users');
  assert(!errs.length, 'no page errors (main): ' + errs.join(' | '));
  await b.close();
})();
