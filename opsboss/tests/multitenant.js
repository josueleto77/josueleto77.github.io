const { chromium } = require('playwright');
// Multi-company client behaviour against a mocked Supabase backend:
// a new company's first sign-in applies the editable template (no data from the main company),
// every saved row carries the company id, live updates are filtered by company, uploads go under the
// company folder, the logo shows in Settings, integration keys are write-only, and the Companies page
// is only for Tasquill super-admins (create company → invite link).
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/multitenant.js`.
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const CO = '11111111-2222-3333-4444-555555555555';
async function session(b, { home, superadmin, rows }) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.route('**/functions/v1/opsboss-email', async r => { const body = JSON.parse(r.request().postData() || '{}'); await p.evaluate(x => window.__email.push(x), body); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'not_configured', id: 'new-co', link: 'https://tasquill.com/?invite=' + 'a'.repeat(64) }) }); });
  await p.addInitScript(({ home, superadmin, rows, CO }) => {
    window.__ups = []; window.__rpc = []; window.__email = []; window.__chan = null; window.__paths = [];
    const store = rows.map(r => ({ ...r, data: JSON.parse(JSON.stringify(r.data)) }));
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: JSON.parse(JSON.stringify(list)), error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const keys = { stripe: {}, hubspot: {} };
    const status = () => ({ company: CO, home, stripe: { secretKey: keys.stripe.secretKey ? '…' + keys.stripe.secretKey.slice(-4) : null, webhookSecret: null }, hubspot: { token: null } });
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'owner@acme.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async (n, a) => { window.__rpc.push([n, a]);
        if (n === 'opsboss_claim') return { data: 'owner', error: null };
        if (n === 'opsboss_my_access') return { data: { role: 'owner', perms: null, techId: '', company: { id: CO, name: 'Acme Roofing', home, status: 'active' }, superadmin }, error: null };
        if (n === 'opsboss_keys_status') return { data: status(), error: null };
        if (n === 'opsboss_keys_save') { keys[a.p_kind][a.p_field] = a.p_value; return { data: status(), error: null }; }
        if (n === 'opsboss_admin_companies') return { data: [{ id: CO, name: 'Nexis Power', home: true, status: 'active', users: 2, records: 5387, owners: [{ email: 'boss@x.test', name: 'Boss' }], pending: [] }, { id: 'c2', name: 'Acme Roofing', home: false, status: 'active', users: 0, records: 1, owners: [], pending: [{ email: 'owner@acme.test', role: 'owner' }] }], error: null };
        if (n === 'opsboss_ghl_config') return { data: {}, error: null };
        return { data: null, error: null }; },
      from: t => t !== 'opsboss_records' ? q([]) : ({ select: () => q(store),
        upsert: async arr => { window.__ups.push(...arr.map(r => JSON.parse(JSON.stringify(r)))); return { error: null }; },
        delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: (...a) => { window.__chan = a[1]; return c; }, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async path => { window.__paths.push(path); return { error: null }; }, getPublicUrl: path => ({ data: { publicUrl: 'https://cdn.test/' + path } }), createSignedUrls: async () => ({ data: [] }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { home, superadmin, rows, CO });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}
(async () => {
  const b = await chromium.launch();
  // 1) Brand-new company, first sign-in of its owner.
  let { p, errs } = await session(b, { home: false, superadmin: false, rows: [{ coll: 'settings', id: 'main', data: { company: 'Acme Roofing', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 }, template: 'pending' } }] });
  const st = await p.evaluate(() => window.__ups.find(u => u.coll === 'settings' && u.id === 'main'));
  assert(st && st.company_id === CO && !st.data.template && st.data.company === 'Acme Roofing', 'template applied and saved for the company (template flag cleared)');
  assert(st && !/Nexis|nexispower|555\) 210/.test(JSON.stringify(st.data)), 'template has no data from the main company');
  const ups = await p.evaluate(() => window.__ups);
  assert(ups.filter(u => u.coll === 'workflows').length >= 3 && ups.filter(u => u.coll === 'pricebook').length >= 5, `starter workflows (${ups.filter(u => u.coll === 'workflows').length}) and price book (${ups.filter(u => u.coll === 'pricebook').length}) created`);
  assert(ups.every(u => u.company_id === CO), 'every saved row carries the company id');
  assert(!ups.some(u => ['customers', 'jobs', 'leads', 'invoices'].includes(u.coll)), 'no demo customers, projects, leads or invoices');
  assert((await p.evaluate(() => window.__chan && window.__chan.filter)) === 'company_id=eq.' + CO, 'live updates filtered to the company');
  await p.evaluate(() => location.hash = '#/pipeline'); await p.waitForTimeout(400);
  assert(/Solar|HVAC|Roofing/.test(await p.textContent('#view')), 'default Solar / HVAC / Roofing pipelines available');
  await p.evaluate(() => location.hash = '#/settings'); await p.waitForTimeout(700);
  let v = await p.textContent('#view');
  assert(/Your Tasquill workspace/.test(v) && !/Integration keys/.test(v.replace(/below, in Integration keys/, '')) && !(await p.$('#keysBox')), 'settings: company workspace and logo; integration keys are only in Agency View');
  await p.setInputFiles('[data-up="company.logo"]', { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') }); await p.waitForTimeout(800);
  const paths = await p.evaluate(() => window.__paths);
  assert(paths.length === 1 && paths[0].startsWith(CO + '/proposal/'), `logo uploaded under the company folder (${paths[0]})`);
  assert(await p.evaluate(() => !!document.querySelector('#view .qb-ph img[src^="https://cdn.test/"]')), 'logo shows in Settings');
  await p.evaluate(() => location.hash = '#/companies'); await p.waitForTimeout(300);
  assert(/isn’t available/.test(await p.textContent('#view')) && !(await p.$$eval('#nav a', a => a.map(x => x.getAttribute('href')))).includes('#/companies'), 'company owner cannot open Companies');
  assert(!/Nexis/.test(await p.evaluate(() => { location.hash = '#/settings'; return document.body.innerText; })), 'no “Nexis” text for another company');
  assert(!errs.length, 'company owner: no page errors ' + errs.join(' | ')); await p.close();

  // 2) Tasquill super-admin (main company): Companies page.
  ({ p, errs } = await session(b, { home: true, superadmin: true, rows: [{ coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', taxRate: 0, counters: {}, wfSeeded: true } }, { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Maria', createdAt: '2026-01-01', equipment: [], property: {} } }] }));
  assert(await p.evaluate(() => window.__ups.filter(u => u.coll === 'settings' && u.id === 'main').every(u => u.data.company === 'Nexis Power' && !u.data.pricing)) && !(await p.evaluate(() => window.__ups.some(u => u.coll === 'workflows' && u.company_id !== undefined && false))), 'main company: no template applied');
  await p.evaluate(() => location.hash = '#/companies'); await p.waitForTimeout(600);
  v = await p.textContent('#view');
  assert(/Acme Roofing/.test(v) && /Nexis Power/.test(v) && /Resend invite/.test(v), 'super-admin sees all companies with pending owner invite');
  await p.fill('#coForm [name=company]', 'Bolt HVAC'); await p.fill('#coForm [name=name]', 'Sam Bolt'); await p.fill('#coForm [name=email]', 'Sam@Bolt.test'); await p.click('#coForm button'); await p.waitForTimeout(800);
  const em = await p.evaluate(() => window.__email);
  assert(em.length === 1 && em[0].action === 'company' && em[0].company === 'Bolt HVAC' && em[0].email === 'sam@bolt.test', 'create company calls the email function with the owner');
  assert(/aaaaaaaa/.test(await p.innerHTML('#modalRoot')), 'when email is not set up, the invite link is shown to send manually');
  const tn = await p.evaluate(() => { location.hash = '#/settings'; return 0; }); void tn; await p.waitForTimeout(500);
  const paths2 = await p.evaluate(() => window.__paths);
  await p.evaluate(() => { const m = document.getElementById('modalRoot'); if (m) m.innerHTML = ''; }); await p.waitForTimeout(300); await p.$eval('#keysBox', e => e.scrollIntoView());
  await p.fill('#key_stripe_secretKey', 'sk_test_abcd1234'); await p.click('[data-act="keySave"][data-field="secretKey"]'); await p.waitForTimeout(500);
  assert(/saved …1234/.test(await p.textContent('#keysBox')) && !/abcd1234/.test(await p.innerHTML('#keysBox')) && /Tasquill agency/.test(await p.textContent('#view')), 'agency: Stripe key saved write-only (only the last 4 shown), card marked Tasquill agency');
  assert(paths2.length === 0, 'nothing uploaded');
  assert(!errs.length, 'super-admin: no page errors ' + errs.join(' | ')); await p.close();
  await b.close();
  if (!process.exitCode) console.log('MULTI-COMPANY CHECKS PASSED');
})();
