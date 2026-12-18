const { chromium } = require('playwright');
// Platform admin client behaviour against a mocked Supabase backend:
// only platform admins get the Platform page; it lists companies (name, plan, users, created),
// "Open as admin" switches company and shows the fixed banner with Exit, Delete needs the typed
// company name, deleted companies can be restored and removed for good only after 30 days,
// and the audit log is shown. The server-side rules are tested in supabase/tests/platform_test.sql.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/platform.js`.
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
(async () => {
  const b = await chromium.launch();
  // 1) A normal owner: no Platform page, no banner.
  let { p, errs } = await session(b, { platform: false, acting: false });
  ok(!(await p.$('#nav a[href="#/platform"]')), 'normal user: no Platform item in the menu');
  await go(p, '#/platform');
  ok(!/Every company on Tasquill/.test(await p.textContent('#view')), 'normal user: /platform does not open');
  ok(!(await p.$('#pfBanner')), 'normal user: no admin banner');
  ok(!(await p.evaluate(() => window.__rpc.some(r => r[0].startsWith('platform_')))), 'normal user: the app never calls platform RPCs');
  ok(!errs.length, 'normal user: no page errors ' + errs.join(' | '));
  await p.close();

  // 2) Platform admin in their own company.
  ({ p, errs } = await session(b, { platform: true, acting: false }));
  ok(!!(await p.$('#nav a[href="#/platform"]')), 'platform admin: Platform in the menu');
  await go(p, '#/platform'); await p.waitForTimeout(300);
  const heads = await p.$$eval('.pf-table thead th', t => t.map(x => x.textContent.trim()));
  ok(['Company', 'Plan', 'Users', 'Created'].every(h => heads.includes(h)), 'table shows name, plan, users, created: ' + heads.join(','));
  const rows = await p.$$eval('.pf-table tbody tr', r => r.map(x => x.textContent));
  ok(rows.length === 2 && /Nexis Power/.test(rows[0]) && /Acme Roofing/.test(rows[1]) && /Internal/.test(rows[0]) && /6/.test(rows[0]), 'active companies listed (deleted ones hidden)');
  ok(!(await p.$(`[data-act=pfDelete][data-id="${HOME}"]`)) && !!(await p.$(`[data-act=pfDelete][data-id="${ACME}"]`)), 'main company cannot be deleted; others can');
  ok(/Opened as admin/.test(await p.textContent('#pfAudit')), 'audit log shown');
  // New company
  await p.click('[data-act=pfNew]'); await p.waitForTimeout(200);
  ok(!!(await p.$('#pfForm [name=company]')) && !!(await p.$('#pfForm [name=email]')), 'New company form');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  // Delete with typed name
  await p.click(`[data-act=pfDelete][data-id="${ACME}"]`); await p.waitForTimeout(200);
  ok(await p.$eval('#pfYes', e => e.disabled), 'Delete is disabled until the name is typed');
  await p.fill('#pfName', 'Acme'); ok(await p.$eval('#pfYes', e => e.disabled), 'partial name keeps it disabled');
  await p.fill('#pfName', 'acme roofing'); ok(!(await p.$eval('#pfYes', e => e.disabled)), 'exact name (any case) enables it');
  await p.click('#pfYes'); await p.waitForTimeout(400);
  const del = await p.evaluate(() => window.__rpc.find(r => r[0] === 'platform_delete_company'));
  ok(del && del[1].p_confirm_name === 'acme roofing', 'delete sends the typed name to the server');
  ok(!/Acme Roofing/.test(await p.textContent('.pf-table tbody')), 'deleted company leaves the active list');
  await p.click('[data-act=pfShow][data-v=deleted]'); await p.waitForTimeout(400);
  const dv = await p.textContent('.pf-table tbody');
  ok(/Acme Roofing/.test(dv) && /Removable for good after/.test(dv) && !(await p.$(`[data-act=pfPurge][data-id="${ACME}"]`)), 'just deleted: restorable, not removable for 30 days');
  ok(!!(await p.$(`[data-act=pfPurge][data-id="${OLD}"]`)), 'deleted 40 days ago: Delete forever offered');
  await p.click(`[data-act=pfRestore][data-id="${ACME}"]`); await p.waitForTimeout(200); await p.click('.modal .btn.primary').catch(() => {}); await p.waitForTimeout(400);
  ok(await p.evaluate(() => window.__rpc.some(r => r[0] === 'platform_restore_company')), 'restore calls the server');
  await p.click(`[data-act=pfPurge][data-id="${OLD}"]`); await p.waitForTimeout(200);
  await p.fill('#pfName', 'Old Solar Co'); await p.click('#pfYes'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => window.__rpc.some(r => r[0] === 'platform_purge_company' && r[1].p_confirm_name === 'Old Solar Co')), 'delete forever needs the typed name too');
  // Open as admin
  await p.click('[data-act=pfShow][data-v=active]'); await p.waitForTimeout(400);
  let l0 = p.loads; await p.click(`[data-act=pfOpen][data-id="${ACME}"]`); await p.waitForTimeout(1500);
  ok(await p.evaluate(a => JSON.parse(sessionStorage.getItem('pfRpc') || '[]').some(r => r[0] === 'platform_open_company' && r[1].p_company === a), ACME) && p.loads > l0, 'Open as admin asks the server and reloads into that company');
  ok(!(await p.$('#pfBanner')), 'no banner while in your own company');
  ok(!errs.length, 'platform admin: no page errors ' + errs.join(' | '));
  await p.close();

  // 3) Platform admin viewing another company.
  ({ p, errs } = await session(b, { platform: true, acting: true }));
  ok(await p.isVisible('#pfBanner') && /Viewing Acme Roofing as platform admin/.test(await p.textContent('#pfBanner')), 'fixed banner: Viewing Acme Roofing as platform admin');
  const top0 = await p.$eval('#pfBanner', e => e.getBoundingClientRect().top);
  await go(p, '#/customers'); await p.evaluate(() => window.scrollTo(0, 500)); await p.waitForTimeout(150);
  ok(await p.isVisible('#pfBanner') && (await p.$eval('#pfBanner', e => e.getBoundingClientRect().top)) === top0, 'banner stays on every page');
  l0 = p.loads; await p.click('#pfBanner [data-act=pfExit]'); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => JSON.parse(sessionStorage.getItem('pfRpc') || '[]').some(r => r[0] === 'platform_exit_company')) && p.loads > l0, 'Exit leaves the company');
  ok(!errs.length, 'acting: no page errors ' + errs.join(' | '));
  await p.close();

  // 4) Migration not installed yet: clear message, no crash.
  ({ p, errs } = await session(b, { platform: true, acting: false, missing: true }));
  await go(p, '#/platform'); await p.waitForTimeout(300);
  ok(/platform\.sql/.test(await p.textContent('#pfList')), 'missing migration: tells you to run platform.sql');
  ok(!errs.length, 'missing migration: no page errors ' + errs.join(' | '));
  await b.close();
  console.log(process.exitCode ? 'PLATFORM CHECKS FAILED' : 'PLATFORM CHECKS PASSED');
})();
