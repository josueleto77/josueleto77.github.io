const { chromium } = require('playwright');
// Integrations page (mocked backend): status of every connection, one-click connect/disconnect, email from Gmail/Outlook, photos to Google Drive.
// Run: serve the repo root on :8765, then `node opsboss/tests/integrations.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555', ACME = '22222222-3333-4444-5555-666666666666', OLD = '33333333-4444-5555-6666-777777777777';
async function session(b, { platform, acting, missing }) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  p.loads = 0; p.on('load', () => { p.loads++; });
  // every rpc call is also kept in sessionStorage so it survives the reload the app does when switching company
  await p.addInitScript(({ platform, acting, missing, HOME, ACME, OLD }) => {
    window.__rpc = [];
    const day = 864e5, now = Date.now();
    const cos = [
      { id: HOME, name: 'Nexis Power', home: true, status: 'active', plan: 'internal', createdAt: '2026-01-05T10:00:00Z', deletedAt: null, purgeAfter: null, users: 6, owners: [{ email: 'boss@nexis.test' }] },
      { id: ACME, name: 'Acme Roofing', home: false, status: 'active', plan: 'team', createdAt: '2026-11-01T10:00:00Z', deletedAt: null, purgeAfter: null, users: 3, owners: [{ email: 'owner@acme.test' }] },
      { id: OLD, name: 'Old Solar Co', home: false, status: 'suspended', plan: 'starter', createdAt: '2026-03-01T10:00:00Z', deletedAt: new Date(now - 40 * day).toISOString(), purgeAfter: new Date(now - 10 * day).toISOString(), users: 1, owners: [] },
    ];
    const audit = [{ at: new Date(now - 3600e3).toISOString(), actor_email: 'me@x.test', action: 'company.open_as_admin', company_name: 'Acme Roofing' }];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const err = m => ({ data: null, error: { message: m } });
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async (n, a) => { window.__rpc.push([n, a]); try { const k = JSON.parse(sessionStorage.getItem('pfRpc') || '[]'); k.push([n, a]); sessionStorage.setItem('pfRpc', JSON.stringify(k)); } catch (e) { /* ignore */ }
        if (n === 'opsboss_keys_status') return { data: { company: 'c1', home: false, stripe: { secretKey: '…4242' }, hubspot: {} }, error: null };
        if (n === 'opsboss_claim') return { data: 'owner', error: null };
        if (n === 'opsboss_my_access') return { data: { role: 'owner', perms: null, techId: '', company: acting ? { id: ACME, name: 'Acme Roofing', home: false, status: 'active' } : { id: HOME, name: 'Nexis Power', home: true, status: 'active' }, superadmin: platform, platform, acting: acting ? { id: ACME, name: 'Acme Roofing' } : null }, error: null };
        if (n.startsWith('platform_') && !platform) return err('not allowed');
        if (n.startsWith('platform_') && missing) return err('Could not find the function public.platform_companies without parameters in the schema cache');
        if (n === 'platform_companies') return { data: JSON.parse(JSON.stringify(cos)), error: null };
        if (n === 'platform_audit') return { data: audit, error: null };
        if (n === 'platform_open_company' || n === 'platform_exit_company') return { data: null, error: null };
        if (n === 'platform_delete_company') { const c = cos.find(x => x.id === a.p_company); if (!c || c.name.toLowerCase() !== String(a.p_confirm_name).toLowerCase()) return err('type the company name exactly to confirm'); c.deletedAt = new Date().toISOString(); c.purgeAfter = new Date(now + 30 * day).toISOString(); return { data: null, error: null }; }
        if (n === 'platform_restore_company') { const c = cos.find(x => x.id === a.p_company); c.deletedAt = null; c.purgeAfter = null; return { data: null, error: null }; }
        if (n === 'platform_purge_company') { const i = cos.findIndex(x => x.id === a.p_company); cos.splice(i, 1); return { data: null, error: null }; }
        return { data: null, error: null }; },
      from: t => ({ select: () => q(t === 'opsboss_records' ? [{ coll: 'settings', id: 'main', data: { company: acting ? 'Acme Roofing' : 'Nexis Power', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } }, { coll: 'jobs', id: 'j1', data: { id: 'j1', number: 'J-2001', customerId: 'c1', division: 'solar', title: 'Solar install', techIds: [], status: 'inprogress', items: [], checklist: [], photos: [], reqPhotos: [{ id: 's1', pack: 'solar', reqId: 'front', label: 'Front of house', path: 'jobs/j1/a.jpg', takenAt: '2026-12-01T10:00:00Z' }], createdAt: '2026-12-01T10:00:00Z' } }, { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', phone: '555', email: 'pat@example.test', createdAt: '2026-12-01T10:00:00Z' } }] : []), upsert: async () => ({ error: null }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: path => ({ data: { publicUrl: 'https://cdn.test/' + path } }), createSignedUrls: async () => ({ data: [] }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { platform, acting, missing, HOME, ACME, OLD });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };
const J = (r, o, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });
async function mock(b, prov, platform = true) {
  const s = await session(b, { platform, acting: false }); s.calls = [];
  await s.p.route('**/functions/v1/opsboss-connect', r => { const body = JSON.parse(r.request().postData() || '{}'); s.calls.push(body);
    if (body.action === 'status') return J(r, { providers: prov, redirectUri: 'https://x.supabase.co/functions/v1/opsboss-connect' });
    if (body.action === 'connect') return J(r, { url: 'http://localhost:8765/opsboss/?fake-oauth=1#/integrations?conn=' + body.provider + ':connected' });
    if (body.action === 'disconnect') { prov[body.provider].connected = false; return J(r, { ok: true }); }
    if (body.action === 'send_email') return J(r, { ok: true, via: body.via, from: 'me@gmail.test' });
    if (body.action === 'drive_upload') { s.up = (s.up || 0) + 1; return J(r, s.up === 1 ? { ok: true, uploaded: 40, remaining: 3, folderUrl: 'https://drive.google.com/drive/folders/F1' } : { ok: true, uploaded: 3, remaining: 0, folderUrl: 'https://drive.google.com/drive/folders/F1' }); }
    return J(r, { error: 'unknown' }, 400); });
  await s.p.route('**/functions/v1/opsboss-gcal', r => { const body = JSON.parse(r.request().postData() || '{}'); s.calls.push({ gcal: body.action });
    if (body.action === 'status') return J(r, { configured: true, connected: true, linked: true, googleEmail: 'me@gmail.test', lastSync: new Date().toISOString() });
    if (body.action === 'busy') return J(r, { busy: {} }); return J(r, { ok: true, people: [] }); });
  await s.p.route('**/functions/v1/opsboss-qbo', r => J(r, { configured: true, connected: false }));
  return s;
}
(async () => {
  const b = await chromium.launch();
  const prov = { gdrive: { configured: true, connected: false, email: '' }, gmail: { configured: true, connected: true, email: 'me@gmail.test' }, outlook: { configured: false, connected: false, email: '' } };
  let { p, errs, calls } = await mock(b, prov);
  const nav = await p.textContent('nav, #nav, .sidebar').catch(() => '');
  ok(/Integrations/.test(nav), 'Integrations is in the menu');
  await go(p, '#/integrations'); await p.waitForTimeout(1200);
  const card = k => p.textContent(`[data-integ="${k}"]`);
  for (const n of ['Google Calendar', 'Google Drive', 'Gmail', 'Outlook', 'Stripe', 'QuickBooks', 'HighLevel', 'HubSpot']) ok((await p.textContent('#view')).includes(n), 'card: ' + n);
  { const c = await mock(b, JSON.parse(JSON.stringify(prov)), false); await go(c.p, '#/integrations'); await c.p.waitForTimeout(800); const v = await c.p.textContent('#view');
    ok(/Google Calendar/.test(v) && !/Company accounts/.test(v) && !(await c.p.$('[data-integ="stripe"], [data-integ="ghl"], [data-integ="hubspot"], [data-integ="qbo"]')), 'company owner (not Tasquill): personal accounts only, company integrations live in Agency View');
    ok(!/MICROSOFT_CLIENT|GOOGLE_CLIENT|secret/i.test(await c.p.textContent('.in-grid')), 'companies see no technical steps or secret names'); await c.p.close(); }
  ok(/Connected/.test(await card('gcal')) && /me@gmail\.test/.test(await card('gcal')), 'Google Calendar shows connected with the account');
  ok(/Connected/.test(await card('gmail')) && await p.$('[data-integ="gmail"] [data-act="integOff"]'), 'Gmail connected → Disconnect button');
  ok(/Not connected/.test(await card('gdrive')) && await p.$('[data-integ="gdrive"] [data-act="integOn"]'), 'Google Drive not connected → Connect button');
  ok(/Coming soon/.test(await card('outlook')) && !(await p.$('[data-integ="outlook"] [data-act="integOn"]')) , 'Outlook not switched on → “Coming soon”');
  ok(/Connected/.test(await card('stripe')) && /4242/.test(await card('stripe')), 'Stripe shows the saved key (last 4 only)');
  ok(/Not connected/.test(await card('hubspot')) && /Not connected/.test(await card('qbo')), 'HubSpot and QuickBooks show not connected');
  ok(!/sk_live_|sk_test_|whsec_/i.test(await p.textContent('.in-grid')), 'no secret values on the page');
  // one-click connect
  await p.click('[data-integ="gdrive"] [data-act="integOn"]'); await p.waitForTimeout(2500);
  const cn = calls.find(c => c.action === 'connect');
  ok(cn && cn.provider === 'gdrive' && cn.ret === 'integrations', 'Connect asks the server for the sign-in link and comes back to Integrations');
  ok(/fake-oauth=1/.test(p.url()) && /Google Drive connected/.test(await p.textContent('body')) && (await p.evaluate(() => location.hash)) === '#/integrations', 'browser goes to the sign-in page and back with a confirmation');
  // disconnect
  await p.waitForTimeout(800);
  await p.click('[data-integ="gmail"] [data-act="integOff"]'); await p.click('#cfYes'); await p.waitForTimeout(900);
  ok(calls.some(c => c.action === 'disconnect' && c.provider === 'gmail'), 'Disconnect asks the server to remove the tokens');
  ok(/Not connected/.test(await card('gmail')), 'card updates to Not connected');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await p.close();

  // Email from Gmail + photos to Drive
  const prov2 = { gdrive: { configured: true, connected: true, email: 'me@gmail.test', folderUrl: 'https://drive.google.com/drive/folders/ROOT' }, gmail: { configured: true, connected: true, email: 'me@gmail.test' }, outlook: { configured: true, connected: false, email: '' } };
  ({ p, errs, calls } = await mock(b, prov2));
  await go(p, '#/customer/c1');
  ok(await p.$('.ct-bar [data-act="ctEmail"]'), 'contact has an Email button');
  await p.click('[data-act="ctEmail"]'); await p.waitForSelector('#emMsg');
  ok(/from your Gmail/.test(await p.textContent('.modal')), 'email goes out from your Gmail');
  await p.click('.modal .chip'); ok((await p.$eval('#emMsg', t => t.value)).startsWith('Hi Pat'), 'template fills the message with the first name');
  await p.click('#emSend'); await p.waitForTimeout(700);
  const se = calls.find(c => c.action === 'send_email');
  ok(se && se.to === 'pat@example.test' && se.via === 'gmail' && se.subject && se.text, 'server sends the email from Gmail');
  ok(await p.evaluate(() => { const d = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /opsboss\.v1/.test(k)) || 'opsboss.v1') || '{}'); const c = (d.customers || []).find(x => x.id === 'c1'); return !c || (c.log || []).some(l => l.kind === 'email'); }), 'email saved to the contact history');
  // Drive
  await go(p, '#/photos/j1'); await p.waitForTimeout(500);
  ok(await p.$('#driveSave'), 'photo checklist has “Save to Google Drive”');
  await p.click('#driveSave'); await p.waitForTimeout(1500);
  const ups = calls.filter(c => c.action === 'drive_upload');
  ok(ups.length === 2 && ups.every(c => c.jobId === 'j1'), 'keeps copying until every photo is in Drive (2 rounds)');
  ok(/43 photos were copied/.test(await p.textContent('.modal')) && await p.$('.modal a[href="https://drive.google.com/drive/folders/F1"]'), 'shows how many were saved and opens the folder');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(process.exitCode ? 'INTEGRATIONS CHECKS FAILED' : 'INTEGRATIONS CHECKS PASSED');
})();
