const { chromium } = require('playwright');
// Part 4 — company portal: company header, Apps catalog filtered by role, pinned apps, quick actions, Settings, company switcher.
// Run: serve the repo root on :8765, then `node opsboss/tests/portal.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(500); };

async function session(b, role, X = {}) {
  const p = await b.newPage(X.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role, X }) => {
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', city: 'Quincy', state: 'MA', lang: 'en', industries: ['solar', 'hvac', 'roofing'], taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', phone: '(617) 555-0100', city: 'Quincy', address: '', createdAt: '2026-01-01T10:00:00Z' } },
    ];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    window.__rpc = [];
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}), updateUser: async () => ({ error: null }) },
      rpc: async (n, a) => {
        window.__rpc.push(n);
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_my_access') return { data: { role, perms: null, techId: '', company: { id: HOME, name: 'Nexis Power', home: true, status: 'active' }, superadmin: !!X.superadmin }, error: null };
        if (n === 'platform_companies') return { data: [{ id: HOME, name: 'Nexis Power' }, { id: 'c2', name: 'Lumio Builders' }], error: null };
        return { data: null, error: null }; },
      from: t => ({ select: () => q(t === 'opsboss_records' ? recs : []), upsert: async () => ({ error: null }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }), getPublicUrl: x => ({ data: { publicUrl: x } }), createSignedUrls: async ps => ({ data: ps.map(x => ({ signedUrl: x })) }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { HOME, role, X });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}
const vis = (p, sel) => p.$$eval(sel, xs => xs.filter(x => x.offsetParent !== null || getComputedStyle(x).position === 'fixed').length);
const appKeys = p => p.$$eval('#appCats .app-t', xs => xs.map(x => x.getAttribute('href') || x.dataset.app));
const closeAll = p => p.evaluate(() => { const m = document.getElementById('modalRoot'); if (m) m.innerHTML = ''; document.querySelectorAll('#qaMenu,#meMenu,#coMenu').forEach(x => x.remove()); });

(async () => {
  const b = await chromium.launch();
  // ── Owner, desktop ──
  let { p, errs } = await session(b, 'owner');
  await go(p, '#/home');
  const brand = await p.textContent('.sidebar .brand').catch(() => '');
  ok(/Nexis Power/.test(brand) && /Quincy, MA/.test(brand), 'sidebar shows the company name and city, state');
  ok(!(await p.$('[data-co-switch]')), 'no company switcher for a regular owner');
  ok(await vis(p, '#qaBtn') === 1 && await vis(p, '#meMenuBtn') === 1, 'top bar has Quick actions and the account menu');
  await p.click('#qaBtn'); await p.waitForTimeout(200);
  let qa = await p.$$eval('#qaMenu [data-qa]', xs => xs.map(x => x.textContent.trim()));
  ok(['Add Contact', 'Make a Call', 'New Payment', 'New Opportunity', 'Book Appointment', 'New Ask AI Chat'].every(x => qa.includes(x)), 'owner quick actions: ' + qa.join(', '));
  await p.click('#qaMenu [data-qa=contact]'); await p.waitForTimeout(400);
  ok(/customer|contact/i.test(await p.textContent('#modalRoot').catch(() => '')), 'Add Contact opens the new contact form');
  await closeAll(p);
  await p.click('#meMenuBtn'); await p.waitForTimeout(200);
  const mm = await p.textContent('#meMenu');
  ok(/me@x\.test/.test(mm) && /My settings/.test(mm) && /Company settings/.test(mm) && /Log out/.test(mm), 'account menu: email, My settings, Company settings, Log out');
  await closeAll(p);
  await go(p, '#/apps');
  let keys = await appKeys(p);
  ok(keys.includes('#/invoices') && keys.includes('#/customers') && keys.includes('#/settings') && keys.includes('@ai'), 'owner Apps include Invoices, Contacts, Settings and Ask AI');
  ok(!keys.includes('#/platform'), 'Companies app hidden for a regular owner');
  await p.fill('#appQ', 'invo'); await p.waitForTimeout(150);
  const shown = await p.$$eval('#appCats .app-t', xs => xs.filter(x => !x.hidden).map(x => x.textContent.trim()));
  ok(shown.length >= 1 && shown.every(t => /invo/i.test(t)), 'Apps search filters the tiles: ' + shown.join(', '));
  await go(p, '#/me'); let me = await p.textContent('#view');
  ok(/Account/.test(me) && /Security/.test(me) && /Appearance/.test(me) && /Language/.test(me) && /version 2026\d{4}[a-z]/.test(me), 'Settings page: account, security, appearance, language, version');
  ok(await p.$eval('#view', v => /English/.test(v.textContent) && !!v.querySelector('[disabled]')), 'language stays English; Spanish is an option that is not applied automatically');
  await go(p, '#/settings');
  ok(!!(await p.$('[data-key=city], input[data-k=city], [name=city]')) || /City/.test(await p.textContent('#view')), 'company settings have City and State');
  ok(!errs.length, 'no page errors (owner) ' + errs.join(' | '));
  await p.close();

  // ── Owner, mobile ──
  ({ p, errs } = await session(b, 'owner', { mobile: true }));
  await go(p, '#/home');
  ok(await vis(p, '.m-home') === 1 && /Welcome, me/.test(await p.textContent('.m-home')), 'mobile Home shows the welcome');
  const cards = await p.$$eval('.mh-card .mh-l', xs => xs.map(x => x.textContent));
  ok(['Tasks', 'Pipeline Value', 'Unread Messages', 'Appointments'].every(x => cards.includes(x)), 'mobile Home metrics: ' + cards.join(', '));
  ok(await vis(p, '#coHead') === 1 && /Nexis Power/.test(await p.textContent('#coHead')), 'mobile header shows the company');
  const tabs = await p.$$eval('.tabbar a, .tabbar button', xs => xs.map(x => x.textContent.trim()));
  ok(['Home', 'Conversations', 'Search', 'Calendar', 'Apps'].every(x => tabs.includes(x)), 'mobile tab bar: ' + tabs.join(', '));
  let pins = await p.$$eval('.m-home .mh-sec .app-grid .app-t', xs => xs.map(x => x.textContent.trim()));
  ok(pins.includes('Invoices') && pins.length === 6, 'default pinned apps: ' + pins.join(', '));
  await p.click('[data-act=pinsEdit]'); await p.waitForTimeout(300);
  await p.$$eval('#modalRoot .pin-pick input', xs => xs.forEach(i => { if (i.checked) i.click(); }));
  await p.click('#modalRoot .pin-pick input[value=reports]'); await p.click('#modalRoot .pin-pick input[value=team]');
  await p.click('#pinSave'); await p.waitForTimeout(400);
  pins = await p.$$eval('.m-home .mh-sec .app-grid .app-t', xs => xs.map(x => x.textContent.trim()));
  ok(pins.join(',') === 'Reports,Team', 'edited pinned apps are saved: ' + pins.join(', '));
  await p.reload(); await p.waitForTimeout(1800); await go(p, '#/home');
  pins = await p.$$eval('.m-home .mh-sec .app-grid .app-t', xs => xs.map(x => x.textContent.trim()));
  ok(pins.join(',') === 'Reports,Team', 'pinned apps survive a reload');
  ok(await vis(p, '.qa-it') >= 5, 'mobile Home lists the quick actions');
  await p.click('.tabbar [href="#/apps"]'); await p.waitForTimeout(400);
  ok(/Search Apps/.test(await p.$eval('#appQ', e => e.placeholder)), 'Apps tab opens the catalog');
  ok(!errs.length, 'no page errors (mobile) ' + errs.join(' | '));
  await p.close();

  // ── Marketing: no invoices / schedule permission ──
  ({ p, errs } = await session(b, 'marketing', { mobile: true }));
  await go(p, '#/apps'); keys = await appKeys(p);
  ok(!keys.includes('#/invoices') && !keys.includes('#/schedule') && !keys.includes('#/jobs'), 'marketing Apps hide Invoices, Calendar and Jobs');
  ok(keys.includes('#/pipeline') && keys.includes('#/customers'), 'marketing Apps keep Opportunities and Contacts');
  await go(p, '#/home');
  const mq = await p.$$eval('.qa-it', xs => xs.map(x => x.textContent.trim()));
  ok(!mq.includes('New Payment') && !mq.includes('Book Appointment') && mq.includes('New Opportunity'), 'marketing quick actions hide payments and appointments: ' + mq.join(', '));
  const mc = await p.$$eval('.mh-card .mh-l', xs => xs.map(x => x.textContent));
  ok(!mc.includes('Appointments'), 'marketing Home has no Appointments metric');
  const mp = await p.$$eval('.m-home .mh-sec .app-grid .app-t', xs => xs.map(x => x.textContent.trim()));
  ok(!mp.includes('Invoices') && !mp.includes('Jobs'), 'pinned apps drop what the role cannot open: ' + mp.join(', '));
  ok(!(await p.$$eval('.tabbar a', xs => xs.some(x => x.getAttribute('href') === '#/schedule'))), 'tab bar hides Calendar without permission');
  await go(p, '#/invoices');
  ok(!(await p.$('#view .inv-list, #view [data-act=newInvoice]')), 'Invoices route stays blocked');
  ok(!errs.length, 'no page errors (marketing) ' + errs.join(' | '));
  await p.close();

  // ── Platform owner: company switcher ──
  ({ p, errs } = await session(b, 'owner', { superadmin: true }));
  await go(p, '#/home');
  ok(!!(await p.$('.sidebar [data-co-switch]')), 'platform owner sees the company switcher');
  await p.click('.sidebar [data-co-switch]'); await p.waitForTimeout(500);
  const cm = await p.textContent('#coMenu').catch(() => '');
  ok(/Lumio Builders/.test(cm) && /Nexis Power/.test(cm), 'switcher lists every company');
  ok(!errs.length, 'no page errors (platform) ' + errs.join(' | '));
  await b.close();
})();
