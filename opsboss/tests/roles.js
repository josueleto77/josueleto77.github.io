const { chromium } = require('playwright');
// Role behaviour in the app against a mocked Supabase backend: menus and route guard per role,
// subcontractor landing, server totals for roles without rate access, rates/commissions sent only by
// finance (to "comp" / settings "private"), and rows rejected by the server are reverted instead of retried.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/roles.js`.
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const settings = { aiEnabled: true, company: 'Nexis Power', taxRate: 0, counters: {}, laborRate: 45, photoReqs: { solar: ['Front of house'] }, wfSeeded: true };
const baseRows = role => [
  { coll: 'settings', id: 'main', data: settings },
  { coll: 'techs', id: 't1', data: { id: 't1', name: 'Sub Crew', email: 'me@test.local', division: 'solar', color: '#111' } },
  { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Maria Lopez', phone: '555', email: '', address: '1 Main', city: 'Boston', zip: '02101', createdAt: '2026-01-01T00:00:00Z', equipment: [], property: {} } },
  { coll: 'jobs', id: 'j1', data: { id: 'j1', number: 'J-1', customerId: 'c1', division: 'solar', title: 'Solar 8 kW', techIds: ['t1'], status: 'scheduled', start: new Date(Date.now() + 864e5).toISOString(), duration: 8, items: [{ id: 'i', name: 'System', qty: 1, price: 20000, cost: 12000 }], checklist: [], photos: [], createdAt: '2026-11-01T00:00:00Z',
    fin: { changeOrders: [], costs: [], labor: [{ id: 'l1', techId: 't1', hours: 10, date: '2026-11-20' }], remaining: 0, remainingSet: true, laborCost: 800, commPaid: 0, commOpen: 500 } } },
  ...(['owner', 'admin', 'finance'].includes(role) ? [{ coll: 'comp', id: 'j1', data: { id: 'j1', labor: { l1: 80 }, commissions: [{ id: 'k1', rep: 'Ann', amount: 500, status: 'approved', ruleName: 'Std', ruleFrom: '2026-01-01' }] } }, { coll: 'settings', id: 'private', data: { commRules: [], techRates: { t1: 80 } } }] : []),
];
async function session(b, role, deny = [], perms = null, extra = []) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.addInitScript(({ role, rows, deny, perms }) => {
    window.__ups = []; const store = rows.map(r => ({ ...r, data: JSON.parse(JSON.stringify(r.data)) }));
    const q = list => { const f = []; const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: (k, v) => { f.push([k, v]); return o; },
      range: async () => ({ data: JSON.parse(JSON.stringify(list)), error: null }), maybeSingle: async () => { const r = list.find(x => f.every(([k, v]) => x[k] === v)); return { data: r ? JSON.parse(JSON.stringify(r)) : null }; }, then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@test.local' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async n => ({ data: n === 'opsboss_claim' ? role : n === 'opsboss_my_access' ? { role, perms: perms || null, techId: 't1' } : n === 'opsboss_my_commissions' ? [{ id: 'k1', jobId: 'j1', number: 'J-1', title: 'Solar 8 kW', customer: 'Maria Lopez', amount: 1200, status: 'approved', approvedAt: '2026-11-20T00:00:00Z' }, { id: 'k2', jobId: 'j1', number: 'J-1', title: 'Solar 8 kW', customer: 'Maria Lopez', amount: 800, status: 'paid', paidAt: '2026-11-28', payMethod: 'Check', payRef: '#55' }] : n === 'opsboss_ghl_config' ? {} : n === 'opsboss_lock' ? true : null, error: null }),
      from: t => t !== 'opsboss_records' ? q([]) : ({ select: () => q(store),
        upsert: async arr => { window.__ups.push(...arr.map(r => JSON.parse(JSON.stringify(r)))); if (window.__denyOn && arr.some(r => deny.includes(r.coll))) return { error: { code: '42501', message: 'new row violates row-level security policy for table "opsboss_records"' } }; arr.forEach(r => { const i = store.findIndex(x => x.coll === r.coll && x.id === r.id); if (i >= 0) store[i] = r; else store.push(r); }); return { error: null }; },
        delete: () => ({ eq: () => ({ in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), createSignedUrls: async () => ({ data: [] }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { role, rows: [...baseRows(role), ...extra], deny, perms });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(1800);
  await p.evaluate(() => { window.__denyOn = true; window.__ups = []; });
  return { p, errs };
}
const navItems = p => p.$$eval('#nav a', a => a.map(x => x.getAttribute('href').slice(2)));
(async () => {
  const b = await chromium.launch();
  // subcontractor
  let { p, errs } = await session(b, 'sub');
  let nav = await navItems(p);
  await p.evaluate(() => location.hash = '#/settings?gcal=connected'); await p.waitForTimeout(500);
  assert((await p.evaluate(() => location.hash)) === '#/home' && /Google Calendar connected/.test(await p.textContent('#toast, .toast, body')), 'after connecting Google, a technician lands on their home (not Settings)');
  assert(nav.length <= 8 && nav.includes('mydocs') && nav.includes('field') && !nav.includes('finance') && !nav.includes('customers'), `sub menu limited: ${nav.join(', ')}`);
  assert(/#\/home/.test(await p.evaluate(() => location.hash)) && /Next 7 days/.test(await p.textContent('#view')) && /Maria Lopez/.test(await p.textContent('#view')), 'sub lands on Home with their upcoming jobs');
  await p.evaluate(() => location.hash = '#/finance'); await p.waitForTimeout(250);
  assert(/isn’t available for your role/.test(await p.textContent('#view')), 'sub blocked from finance page');
  await p.evaluate(() => location.hash = '#/wo/j1'); await p.waitForTimeout(300);
  assert(/Solar 8 kW/.test(await p.textContent('#view')), 'sub opens their work order');
  assert(!errs.length, 'sub: no page errors ' + errs.join(' | ')); await p.close();
  // operations: sees money with server totals, never sends rates or commissions
  ({ p, errs } = await session(b, 'ops'));
  nav = await navItems(p); assert(nav.includes('finance') && !nav.includes('accounting') && !nav.includes('commissions'), 'ops menu: finance yes, accounting/commissions no');
  await p.evaluate(() => location.hash = '#/job/j1'); await p.waitForTimeout(300); await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(200);
  const fin = await p.$$eval('.card:first-child table tr', rs => Object.fromEntries(rs.map(r => { const t = r.querySelectorAll('td'); return [t[0].childNodes[0].textContent.trim(), t[1].querySelector('input') ? t[1].querySelector('input').value : t[1].textContent.trim()]; })));
  assert(fin['Actual cost'] === '$800.00' && fin['+ Pending commitments'] === '$500.00', `ops sees server totals: actual ${fin['Actual cost']}, commitments ${fin['+ Pending commitments']}`);
  assert(!/× \$80/.test(await p.textContent('#view')), 'ops does not see individual labor rates');
  await p.evaluate(() => location.hash = '#/wo/j1'); await p.waitForTimeout(300);
  await p.click('[data-act="woHours"]'); await p.waitForTimeout(150); await p.selectOption('[name=techId]', 't1'); await p.fill('[name=hours]', '2'); await p.click('[data-save]'); await p.waitForTimeout(1200);
  let ups = await p.evaluate(() => window.__ups);
  const jobUp = ups.filter(u => u.coll === 'jobs').pop();
  assert(jobUp && jobUp.data.fin.labor.length === 2 && jobUp.data.fin.labor.every(l => !('rate' in l)) && !('commissions' in jobUp.data.fin), 'ops: project saved without rates or commissions');
  assert(!ups.some(u => u.coll === 'comp' || (u.coll === 'settings' && u.id === 'private')), 'ops never writes rates/commissions or private settings');
  assert(!errs.length, 'ops: no page errors ' + errs.join(' | ')); await p.close();
  // sales: a change the server rejects is reverted, not retried forever
  ({ p, errs } = await session(b, 'sales', ['customers']));
  await p.evaluate(() => location.hash = '#/customer/c1'); await p.waitForTimeout(300);
  await p.click('[data-act="editCustomer"]'); await p.waitForTimeout(200); await p.fill('[name=name]', 'Hacked Name'); await p.click('[data-save]'); await p.waitForTimeout(1500);
  const toastTxt = await p.textContent('#toastRoot');
  assert(/can’t change customers/.test(toastTxt), 'sales: rejected change shows a clear message');
  assert(/Maria Lopez/.test(await p.textContent('#view')) && !/Hacked Name/.test(await p.textContent('#view')), 'sales: rejected change reverted to the server version');
  const n1 = (await p.evaluate(() => window.__ups)).length; await p.waitForTimeout(2500); await p.evaluate(() => location.hash = '#/mywork'); await p.waitForTimeout(1200);
  const n2 = (await p.evaluate(() => window.__ups)).filter(u => u.coll === 'customers').length;
  assert(n2 <= 2, `sales: no retry loop (${n2} customer upserts)`);
  nav = await navItems(p); assert(!nav.includes('purchasing') && !nav.includes('audit'), 'sales menu hides purchasing and audit');
  assert(!errs.length, 'sales: no page errors ' + errs.join(' | ')); await p.close();
  // finance: rates and commissions go to comp / private settings
  ({ p, errs } = await session(b, 'finance'));
  await p.evaluate(() => location.hash = '#/job/j1'); await p.waitForTimeout(300); await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(200);
  assert(/10h × \$80\.00/.test(await p.textContent('#view')), 'finance sees the individual labor rate');
  await p.evaluate(() => location.hash = '#/commissions'); await p.waitForTimeout(300);
  await p.click('[data-act="commPaid"]'); await p.waitForTimeout(400); await p.click('.modal [data-save]'); await p.waitForTimeout(300);
  await p.waitForTimeout(1000);
  ups = await p.evaluate(() => window.__ups);
  const compUp = ups.filter(u => u.coll === 'comp').pop();
  assert(compUp && compUp.data.commissions[0].status === 'paid', 'finance: commission payment saved to comp');
  assert(ups.filter(u => u.coll === 'jobs').every(u => !('commissions' in (u.data.fin || {}))), 'finance: commissions never inside the project record');
  await p.evaluate(() => location.hash = '#/audit'); await p.waitForTimeout(400);
  assert(!/Audit log/.test(await p.textContent('#view .page-head').catch(() => '')), 'finance: the audit log is in the Tasquill Agency View only');
  assert(!errs.length, 'finance: no page errors ' + errs.join(' | ')); await p.close();
  // technician with only photos: field work orders, nothing else
  ({ p, errs } = await session(b, 'tech', [], ['photos']));
  nav = await navItems(p);
  assert(nav.includes('field') && !nav.includes('schedule') && !nav.includes('jobs') && !nav.includes('customers') && !nav.includes('pipeline'), `tech (photos only) menu: ${nav.join(', ')}`);
  assert(/#\/home/.test(await p.evaluate(() => location.hash)) && /Maria Lopez/.test(await p.textContent('#view')), 'tech lands on Home with their jobs');
  assert(nav.length <= 6, `tech menu is short: ${nav.length} items`);
  await p.evaluate(() => location.hash = '#/schedule'); await p.waitForTimeout(250);
  assert(/isn’t available for your role/.test(await p.textContent('#view')), 'tech without calendar permission is blocked from the schedule');
  assert(!errs.length, 'tech: no page errors ' + errs.join(' | ')); await p.close();
  // technician with calendar + projects (no photos)
  ({ p, errs } = await session(b, 'tech', [], ['calendar', 'projects']));
  nav = await navItems(p);
  assert(nav.includes('schedule') && nav.includes('jobs') && !nav.includes('field'), `tech (calendar + projects) menu: ${nav.join(', ')}`);
  assert(/#\/home/.test(await p.evaluate(() => location.hash)) && !(await p.$('#view a[href^="#/photos"]')), 'tech without photos permission: Home without photo buttons');
  await p.close();
  // sales rep: own deals, owner locked, documents on deals and projects
  const lead = { coll: 'leads', id: 'L1', data: { id: 'L1', customerId: 'c1', division: 'solar', title: 'Solar deal', value: 20000, stage: 'new', pipeline: 'solar', owner: 't1', createdAt: '2026-11-20T00:00:00Z', stageAt: '2026-11-20T00:00:00Z', history: [] } };
  ({ p, errs } = await session(b, 'sales', [], null, [lead]));
  nav = await navItems(p);
  assert(nav.includes('pipeline') && nav.includes('mycomm') && !nav.includes('workflows') && !nav.includes('accounting') && !nav.includes('commissions') && !nav.includes('field'), `sales menu: ${nav.join(', ')}`);
  await p.evaluate(() => location.hash = '#/mycomm'); await p.waitForTimeout(500);
  const mc = await p.textContent('#view');
  assert(/Earned \(all time\)\$2,000\.00/.test(mc) && /Paid to you\$800\.00/.test(mc) && /Owed to you\$1,200\.00/.test(mc) && /Check · #55/.test(mc), 'sales rep sees earned, paid and owed commissions with payment details');
  await p.evaluate(() => location.hash = '#/photos/j1'); await p.waitForTimeout(250);
  assert(/isn’t available for your role/.test(await p.textContent('#view')), 'sales rep cannot open photo checklists (technicians only)');
  await p.evaluate(() => location.hash = '#/home'); await p.waitForTimeout(600);
  const sh = await p.textContent('#view');
  assert(/New leads not contacted/.test(sh) && /Follow-ups/.test(sh) && /Overdue & urgent/.test(sh) && /Commissions owed to you\$1,200\.00/.test(sh) && !/Low margin|Overdue invoice/.test(sh), 'sales Today: leads, follow-ups, urgent list and commissions owed; no margins or invoices');
  nav = await navItems(p); assert(nav.slice(0, 3).join(',') === 'home,schedule,pipeline' && ['customers', 'estimates', 'tasks', 'mycomm'].every(k => nav.includes(k)) && !nav.includes('quote') && !nav.includes('settings') && !nav.includes('jobs') && !nav.includes('accounting') && !nav.includes('commissions'), `sales menu: Home/Schedule/Pipeline first, then their pages (${nav.join(', ')})`);
  await p.evaluate(() => location.hash = '#/pipeline'); await p.waitForTimeout(300);
  await p.click('.kcard[data-lead="L1"]'); await p.waitForTimeout(300);
  assert(await p.$eval('.pv-drawer [data-act-input=pvOwner]', e => e.disabled), 'sales cannot reassign the deal owner');
  assert(/Documents/.test(await p.textContent('.pv-drawer')), 'deal panel has a Documents section');
  await p.evaluate(() => { window.__ups = []; });
  await p.setInputFiles('.pv-drawer [data-doc-upload]', { name: 'contract.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await p.waitForTimeout(1500);
  ups = await p.evaluate(() => window.__ups);
  const up = ups.find(r => r.coll === 'leads' && r.id === 'L1');
  assert(up && up.data.docs && up.data.docs[0].name === 'contract.pdf' && /^leads\/L1\//.test(up.data.docs[0].path), 'document uploaded to leads/L1/ and saved on the deal');
  assert(/contract\.pdf/.test(await p.textContent('.pv-drawer')), 'uploaded document listed in the panel');
  await p.keyboard.press('Escape');
  await p.click('.hs-add'); await p.waitForTimeout(150); await p.click('.hs-dd [data-act="newLead"]'); await p.waitForTimeout(200);
  await p.$eval('.modal [name=customerId]', s => { s.value = 'c1'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await p.fill('.modal [name=title]', 'New sales deal'); await p.click('.modal [data-save]'); await p.waitForTimeout(1200);
  ups = await p.evaluate(() => window.__ups);
  assert(ups.some(r => r.coll === 'leads' && r.data.title === 'New sales deal' && r.data.owner === 't1'), 'a deal created by the sales rep is assigned to them');
  await p.evaluate(() => location.hash = '#/job/j1'); await p.waitForTimeout(300);
  assert(/isn’t available for your role/.test(await p.textContent('#view')), 'sales reps only get contacts, deals, calendar, proposals and messages (no project pages)');
  assert(!errs.length, 'sales: no page errors ' + errs.join(' | ')); await p.close();
  // owner: invite users from Team
  ({ p, errs } = await session(b, 'owner', [], null, [{ ...lead, data: { ...lead.data, createdAt: new Date(Date.now() - 3 * 864e5).toISOString() } }]));
  // AI daily briefing (function mocked): the app sends only minimal signals and shows the AI's priorities
  let aiBody = null;
  await p.route('**/functions/v1/opsboss-ai', r => { aiBody = JSON.parse(r.request().postData() || '{}'); r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: { headline: 'AI headline: call Maria first', summary: 'One new lead is waiting.', priorities: [{ signal_id: 's0', title: 'Call Maria today', why: 'New lead waiting 3 days', action: 'Call now' }], drafts: [{ signal_id: 's0', channel: 'sms', text: 'Hi Maria, thanks for contacting Nexis Power!' }] } }) }); });
  await p.evaluate(() => { try { Object.keys(localStorage).filter(k => k.startsWith('opsboss.brief')).forEach(k => localStorage.removeItem(k)); } catch (e) {} location.hash = '#/home'; }); await p.waitForTimeout(300);
  await p.click('[data-act=briefRefresh]'); await p.waitForTimeout(1200);
  const bc = await p.textContent('#briefCard');
  assert(/AI headline: call Maria first/.test(bc) && /Call Maria today/.test(bc) && /AI/.test(bc), 'Home briefing shows the AI version when AI is on');
  assert(aiBody && aiBody.action === 'briefing' && aiBody.signals.length && !JSON.stringify(aiBody).includes('555') && !/@/.test(JSON.stringify(aiBody.signals)), 'briefing sends minimal signals (no phone or email)');
  await p.evaluate(() => location.hash = '#/team'); await p.waitForTimeout(600);
  assert(await p.$('[data-act=inviteUser]') && /Give app access/.test(await p.textContent('#view')), 'Team page offers Invite user and Give app access');
  await p.click('[data-act=inviteUser]'); await p.waitForTimeout(200);
  const roleOpts = await p.$$eval('#ivRole option', o => o.map(x => x.value));
  assert(['sales', 'ops', 'admin', 'tech'].every(r => roleOpts.includes(r)), 'invite offers sales, operations, admin and technician roles');
  await p.selectOption('#ivRole', 'tech'); assert(await p.isVisible('#ivPerms'), 'technician invite shows permission choices');
  await p.selectOption('#ivRole', 'sales'); assert(!(await p.isVisible('#ivPerms')), 'sales invite hides technician permissions');
  // Google Calendar card (function mocked)
  await p.route('**/functions/v1/opsboss-gcal', r => { const b = JSON.parse(r.request().postData() || '{}'); const t0 = new Date(Date.now() + 864e5); t0.setHours(15, 0, 0, 0); r.fulfill({ contentType: 'application/json', body: JSON.stringify(b.action === 'busy' ? { busy: { t1: [{ start: t0.toISOString(), end: new Date(t0.getTime() + 36e5).toISOString() }] } } : b.action === 'connect' ? { url: 'about:blank#google' } : { configured: true, connected: false, team: [{ name: 'Sub Crew', email: 'me@test.local', connected: true }] }) }); });
  await p.keyboard.press('Escape'); await p.evaluate(() => location.hash = '#/settings'); await p.waitForTimeout(800);
  const gc = await p.textContent('#gcBox');
  assert(/Connect Google Calendar/.test(gc) && /Sub Crew/.test(gc) && /Connected/.test(gc), 'Settings shows Connect Google Calendar and who in the team is connected');
  await p.evaluate(() => location.hash = '#/schedule'); await p.waitForTimeout(900);
  assert(/Google busy 3/.test(await p.textContent('.board')), 'schedule shows when a person is busy in Google Calendar');
  assert(!errs.length, 'owner team: no page errors ' + errs.join(' | ')); await p.close();
  // New roles: menu and route guard per role, all routes render without errors
  const ROUTES_ALL = ['home', 'pipeline', 'customers', 'jobs', 'schedule', 'permits', 'tasks', 'reports', 'workflows', 'invoices', 'finance', 'accounting', 'commissions', 'purchasing', 'estimates', 'team', 'money', 'compdocs'];
  const expect = {
    ops_manager: { yes: ['schedule', 'jobs', 'permits', 'purchasing', 'finance', 'compdocs', 'team'], no: ['accounting', 'commissions'] },
    sales_manager: { yes: ['pipeline', 'customers', 'estimates', 'jobs', 'team'], no: ['reports', 'invoices', 'finance', 'accounting', 'commissions', 'purchasing', 'money', 'compdocs'] },
    marketing: { yes: ['pipeline', 'customers', 'workflows'], no: ['reports', 'jobs', 'invoices', 'finance', 'estimates', 'purchasing', 'permits', 'team', 'compdocs', 'money'] },
    scheduler: { yes: ['schedule', 'jobs', 'permits', 'customers'], no: ['invoices', 'finance', 'estimates', 'purchasing', 'accounting', 'money', 'reports'] },
  };
  for (const [role, e] of Object.entries(expect)) {
    ({ p, errs } = await session(b, role));
    nav = await navItems(p);
    const res = {};
    for (const r of ROUTES_ALL) { await p.evaluate(r => location.hash = '#/' + r, r); await p.waitForTimeout(120); res[r] = !/isn’t available for your role/.test(await p.textContent('#view')); }
    assert(e.yes.every(r => res[r]) && e.no.every(r => !res[r]), `${role}: allowed ${e.yes.join('/')} — blocked ${e.no.join('/')} (${Object.entries(res).filter(x => x[1]).map(x => x[0]).join(',')})`);
    assert(!e.no.some(r => nav.includes(r)), `${role}: menu shows only its pages (${nav.join(', ')})`);
    assert(!errs.length, `${role}: no page errors ` + errs.join(' | ')); await p.close();
  }
  ({ p, errs } = await session(b, 'owner'));
  await p.evaluate(() => location.hash = '#/team'); await p.waitForTimeout(500);
  await p.click('[data-act=inviteUser]'); await p.waitForTimeout(200);
  const ro2 = await p.$$eval('#ivRole option', o => o.map(x => x.textContent));
  assert(['CEO / Owner', 'Operations manager', 'Sales manager', 'Sales rep', 'Accounting', 'Marketing', 'Scheduler', 'Material organizer', 'Contractor'].every(r => ro2.includes(r)), 'invite lists the company roles: ' + ro2.join(', '));
  await p.selectOption('#ivRole', 'sub'); assert(await p.isVisible('#ivTrade'), 'contractor invite asks for the trade');
  const tr = await p.$$eval('#ivTrade option', o => o.map(x => x.textContent));
  assert(['Solar electrician', 'HVAC electrician', 'Roofer'].every(t => tr.includes(t)), 'trades: ' + tr.join(', '));
  await p.selectOption('#ivRole', 'marketing'); assert(!(await p.isVisible('#ivTrade')), 'trade hidden for office roles');
  await p.close();
  // Invitation is emailed directly (opsboss-email "invite"); fallback shows the link when email isn't set up
  ({ p, errs } = await session(b, 'owner'));
  let ivBody = null, ivMode = 'ok';
  await p.route('**/functions/v1/opsboss-email', r => { ivBody = JSON.parse(r.request().postData() || '{}'); r.fulfill({ contentType: 'application/json', body: JSON.stringify(ivMode === 'ok' ? { ok: true, id: 'e1', link: 'https://tasquill.com/?invite=' + 'a'.repeat(64), to: ivBody.email } : { ok: false, error: 'not_configured', link: 'https://tasquill.com/?invite=' + 'b'.repeat(64) }) }); });
  await p.evaluate(() => location.hash = '#/team'); await p.waitForTimeout(500);
  await p.click('[data-act=inviteUser]'); await p.waitForTimeout(200);
  await p.fill('#ivName', 'Rita Roofer'); await p.fill('#ivEmail', 'Rita@Example.com'); await p.selectOption('#ivRole', 'sub'); await p.selectOption('#ivTrade', 'roofer');
  await p.click('#ivGo'); await p.waitForTimeout(700);
  assert(ivBody && ivBody.action === 'invite' && ivBody.email === 'rita@example.com' && ivBody.role === 'sub' && /^http:\/\/localhost:8765\/opsboss\/$/.test(ivBody.base), 'invite calls the email function with email, role and app address');
  assert(await p.$('#ivSent') && /emailed/.test(await p.textContent('#ivSent')), 'owner sees "invitation emailed" confirmation');
  await p.click('[data-dismiss]').catch(() => {}); await p.waitForTimeout(200);
  ivMode = 'off';
  await p.click('[data-act=inviteUser]'); await p.waitForTimeout(200);
  await p.fill('#ivName', 'Sam Sched'); await p.fill('#ivEmail', 'sam@example.com'); await p.selectOption('#ivRole', 'scheduler');
  await p.click('#ivGo'); await p.waitForTimeout(700);
  assert(await p.$('#ivNotSent') && /bbbb/.test(await p.inputValue('.modal input.inp[readonly]')), 'without email set up, the link is shown to copy');
  assert(!errs.length, 'invite: no page errors ' + errs.join(' | ')); await p.close();
  console.log(process.exitCode ? 'ROLE CHECKS FAILED' : 'ROLE CHECKS PASSED');
  await b.close();
})();
