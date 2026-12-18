const { chromium } = require('playwright');
// Google Calendar one-click connect (mocked backend). Run: serve the repo root on :8765, then `node opsboss/tests/gcal-connect.js`.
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
      from: t => ({ select: () => q(t === 'opsboss_records' ? [{ coll: 'settings', id: 'main', data: { company: acting ? 'Acme Roofing' : 'Nexis Power', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } }, { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', phone: '555', createdAt: '2026-12-01T10:00:00Z' } }] : []), upsert: async () => ({ error: null }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: path => ({ data: { publicUrl: 'https://cdn.test/' + path } }), createSignedUrls: async () => ({ data: [] }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { platform, acting, missing, HOME, ACME, OLD });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(500); };
// Google Calendar one-click connect: the Connect button asks the server for Google's sign-in URL (saying which page you
// were on), the browser goes straight to Google, and coming back lands on that same page with a confirmation.
async function gc(b, status) {
  const s = await session(b, { platform: false, acting: false });
  s.calls = [];
  await s.p.route('**/functions/v1/opsboss-gcal', r => { const body = JSON.parse(r.request().postData() || '{}'); s.calls.push(body);
    if (body.action === 'connect') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: 'http://localhost:8765/opsboss/?fake-google=1#/schedule?gcal=connected' }) });
    if (body.action === 'status') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(status) });
    if (body.action === 'busy') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"busy":{}}' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"people":[]}' }); });
  return s;
}
(async () => {
  const b = await chromium.launch();
  let { p, errs, calls } = await gc(b, { configured: true, connected: false, linked: true, team: [] });
  await go(p, '#/schedule'); await p.waitForTimeout(800);
  ok(await p.isVisible('#schGcal'), 'Schedule shows "Connect Google Calendar" when you are not connected');
  await p.click('#schGcal'); await p.waitForTimeout(2500);
  const conn = calls.find(c => c.action === 'connect');
  ok(conn && conn.ret === 'schedule', 'Connect asks for the Google sign-in and remembers the page (schedule)');
  ok(/fake-google=1/.test(p.url()), 'the browser goes straight to Google’s sign-in page');
  ok((await p.evaluate(() => location.hash)) === '#/schedule' && /Google Calendar connected/.test(await p.textContent('body')), 'back from Google: lands on Schedule with a confirmation');
  ok(calls.some(c => c.action === 'sync') || await p.waitForTimeout(1200).then(() => calls.some(c => c.action === 'sync')), 'the first sync starts by itself');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await p.close();
  ({ p, errs, calls } = await gc(b, { configured: true, connected: true, linked: true, googleEmail: 'me@gmail.test', team: [] }));
  await go(p, '#/schedule'); await p.waitForTimeout(800);
  ok(!(await p.$('#schGcal')), 'already connected: no Connect button on Schedule');
  await go(p, '#/settings'); await p.waitForTimeout(900);
  ok(/Connected as me@gmail\.test/.test(await p.textContent('#gcBox')) && !/isn’t linked/.test(await p.textContent('#gcBox')), 'Settings: connected, and linked by the Google email');
  await p.close();
  ({ p, errs, calls } = await gc(b, { configured: false, connected: false, team: [] }));
  await go(p, '#/settings'); await p.waitForTimeout(900);
  const t = await p.textContent('#gcBox');
  ok(/isn’t switched on yet/.test(t) && !/GOOGLE_CLIENT/.test(t), 'not switched on: companies see a plain message, no technical setup steps');
  await go(p, '#/schedule'); await p.waitForTimeout(600);
  ok(!(await p.$('#schGcal')), 'not switched on: no Connect button on Schedule');
  await b.close();
  console.log(process.exitCode ? 'GCAL CHECKS FAILED' : 'GCAL CHECKS PASSED');
})();
