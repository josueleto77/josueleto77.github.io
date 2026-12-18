const { chromium } = require('playwright');
// Project cost & profit (labor + materials + permits + interconnection + adders) and the weekly profit report by business.
// Run: serve the repo root on :8765, then `node opsboss/tests/profit.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };

async function session(b, role) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role }) => {
    const sod = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
    const ws = d => { const x = sod(d); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
    const lastWk = ws(new Date(Date.now() - 7 * 864e5)), at = n => { const x = new Date(lastWk); x.setDate(x.getDate() + n); x.setHours(15); return x.toISOString(); };
    const old = new Date(lastWk); old.setDate(old.getDate() - 14); old.setHours(15);
    window.__lastWk = lastWk;
    const job = (id, number, division, price, extra) => ({ coll: 'jobs', id, data: { id, number, customerId: 'c1', division, title: division + ' job', techIds: [], status: 'completed', items: [{ id: 'i' + id, name: 'Contract', qty: 1, price, cost: price * 0.6 }], checklist: [], photos: [], createdAt: '2026-10-01T10:00:00Z', ...extra } });
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', email: 'pat@example.test', createdAt: '2026-10-01T10:00:00Z' } },
      { coll: 'techs', id: 'k1', data: { id: 'k1', name: 'Rafa Ortiz', role: 'Installer' } },
      job('j1', 'J-2001', 'solar', 30000, { completedAt: at(1), fin: { changeOrders: [], costs: [{ id: 'x1', category: 'Materials', amount: 12000, paid: true, date: '2026-11-01' }, { id: 'x2', category: 'Permits', amount: 500, paid: true }, { id: 'x3', category: 'Interconnection', amount: 350, paid: true }], labor: [{ id: 'l1', techId: 'k1', hours: 10, date: '2026-11-02' }], remaining: 0, remainingSet: true } }),
      job('j2', 'J-2002', 'hvac', 15000, { completedAt: at(2), fin: { changeOrders: [], costs: [{ id: 'y1', category: 'Materials', amount: 6000, paid: true }, { id: 'y2', category: 'Subcontract', amount: 2000, paid: true }], labor: [], remaining: 0, remainingSet: true } }),
      job('j3', 'J-2003', 'roofing', 20000, { completedAt: at(4), fin: { changeOrders: [], costs: [{ id: 'z1', category: 'Materials', amount: 7000, paid: true }, { id: 'z2', category: 'Disposal', amount: 600, paid: true }], labor: [], remaining: 0, remainingSet: true } }),
      job('j4', 'J-2004', 'roofing', 10000, { completedAt: old.toISOString(), fin: { changeOrders: [], costs: [{ id: 'w1', category: 'Materials', amount: 4000, paid: true }], labor: [], remaining: 0, remainingSet: true } }),
      job('j5', 'J-2005', 'solar', 40000, { status: 'inprogress', fin: { changeOrders: [], costs: [{ id: 'v1', category: 'Materials', amount: 15000 }], labor: [], remaining: 9000, remainingSet: true } }),
      { coll: 'pos', id: 'po1', data: { id: 'po1', number: 'PO-1', projectId: 'j1', vendor: 'Sun Electric', category: 'Subcontract', amount: 4000, status: 'approved' } },
      { coll: 'comp', id: 'j1', data: { id: 'j1', labor: { l1: 50 }, commissions: [] } },
    ];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async n => {
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_my_access') return { data: { role, perms: null, techId: '', company: { id: HOME, name: 'Nexis Power', home: true, status: 'active' }, superadmin: false }, error: null };
        return { data: null, error: null }; },
      from: t => ({ select: () => q(t === 'opsboss_records' ? recs : []), upsert: async () => ({ error: null }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }), getPublicUrl: x => ({ data: { publicUrl: x } }), createSignedUrls: async ps => ({ data: ps.map(x => ({ signedUrl: x })) }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { HOME, role });
  await p.route('**/functions/v1/opsboss-email', r => { const body = JSON.parse(r.request().postData() || '{}'); (p.mails = p.mails || []).push(body); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }); });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}

(async () => {
  const b = await chromium.launch();
  const { p, errs } = await session(b, 'owner');

  // 1. Project cost card
  await go(p, '#/job/j1'); await p.waitForTimeout(800);
  await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(600);
  if (!(await p.$('#pcCard'))) console.log('VIEW', (await p.textContent('#view')).slice(0, 400), errs);
  const card = await p.$('#pcCard'); ok(!!card, 'Financials tab shows the project cost & profit card');
  const grp = async g => (await p.textContent(`#pcCard tr[data-g="${g}"]`)).replace(/\s+/g, ' ');
  ok(/Labor.*\$500\.00.*\$4,000\.00.*\$4,500\.00/.test(await grp('labor')), 'labor = crew hours $500 + committed subcontract PO $4,000');
  ok(/\$12,000\.00/.test(await grp('materials')), 'materials $12,000');
  ok(/\$500\.00/.test(await grp('permits')), 'permits $500');
  ok(/\$350\.00/.test(await grp('interconnection')), 'interconnection $350');
  let t = (await p.textContent('#pcCard')).replace(/\s+/g, ' ');
  ok(/Total cost\$17,350\.00/.test(t), 'total cost $17,350');
  ok(/Profit\$12,650\.0042\.17% margin/.test(t), 'profit $12,650 · 42.2% margin');

  // 2. Quick add an adder from its row
  await p.click('#pcCard tr[data-g="adders"] [data-act="addCost"]'); await p.waitForTimeout(300);
  ok(await p.$eval('.modal select[name="category"]', s => s.value) === 'Adders', 'adder button presets the Adders category');
  await p.fill('.modal input[name="amount"]', '1200'); await p.fill('.modal input[name="vendor"]', 'Main panel upgrade');
  await p.click('.modal [data-save]'); await p.waitForTimeout(500);
  ok(/\$1,200\.00/.test(await grp('adders')), 'adder $1,200 now counted');
  t = (await p.textContent('#pcCard')).replace(/\s+/g, ' ');
  ok(/Profit\$11,450\.0038\.17% margin/.test(t), 'profit updates to $11,450 · 38.2%');
  await p.click('#pcCard tr[data-g="interconnection"] [data-act="addCost"]'); await p.waitForTimeout(300);
  ok(await p.$eval('.modal select[name="category"]', s => [...s.options].some(o => o.value === 'Interconnection') && s.value === 'Interconnection'), 'Interconnection is a cost category');
  await p.click('.modal [data-dismiss]'); await p.waitForTimeout(200);

  // 3. Weekly report
  await go(p, '#/profit');
  const rep = (await p.textContent('#view')).replace(/\s+/g, ' ');
  ok(/Weekly profit/.test(rep), 'weekly profit page opens');
  ok(/Company sales\$65,0003 projects/.test(rep), 'company sales $65,000 (3 projects completed last week)');
  ok(/Company profit\$30,850/.test(rep), 'company profit $30,850');
  ok(/Aggregate margin47\.46%/.test(rep), 'aggregate margin = profit ÷ sales = 47.5%');
  const dv = async d => (await p.textContent(`.pr-div[data-div="${d}"]`)).replace(/\s+/g, ' ');
  ok(/Sales\$30,000Cost\$18,550Profit\$11,450Margin38\.17%/.test(await dv('solar')), 'solar section: $30,000 / $18,550 / $11,450 / 38.2%');
  ok(/Sales\$15,000Cost\$8,000Profit\$7,000Margin46\.67%/.test(await dv('hvac')), 'HVAC section: $15,000 / $8,000 / $7,000');
  ok(/Sales\$20,000Cost\$7,600Profit\$12,400/.test(await dv('roofing')), 'roofing section: $20,000 / $7,600 / $12,400 (older J-2004 not counted)');
  ok(!/J-2004/.test(await dv('roofing')), 'project completed 3 weeks ago is not in this week');
  ok(/In progress: 1 project · \$40,000 in contracts · projected profit \$16,000/.test(await dv('solar')), 'solar in-progress projected profit shown');
  ok((await p.$$('.pr-trend tbody tr')).length === 8, '8-week trend table');
  // previous week navigation
  await p.click('[data-act="pwk"][data-d="-7"]'); await p.waitForTimeout(400);
  ok(/Company sales\$0/.test((await p.textContent('#view')).replace(/\s+/g, ' ')), 'previous week has no completed projects');
  await p.click('[data-act="pwk"][data-d="-7"]'); await p.waitForTimeout(400);
  ok(/Company sales\$10,000/.test((await p.textContent('#view')).replace(/\s+/g, ' ')), '3 weeks ago shows J-2004');
  await p.click('[data-act="pwk"][data-d="7"]'); await p.waitForTimeout(300); await p.click('[data-act="pwk"][data-d="7"]'); await p.waitForTimeout(400);

  // 4. CSV
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="profitCsv"]')]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8');
  ok(/"J-2001".*"30000\.00".*"11450\.00"/.test(csv) && /"Solar","TOTAL"/.test(csv) && /Interconnection/.test(csv), 'CSV has projects, per-business totals and cost columns');

  // 5. Email
  await p.click('[data-act="profitEmail"]'); await p.waitForTimeout(300);
  await p.fill('.modal input[name="to"]', 'owner@nexis.test'); await p.click('.modal [data-save]'); await p.waitForTimeout(700);
  const m = (p.mails || []).find(x => x.action === 'send_report');
  ok(!!m && m.to === 'owner@nexis.test', 'send_report called');
  ok(m && m.report.divisions.length === 3 && m.report.total.profit === 30850 && m.report.divisions.find(d => d.key === 'solar').groups.adders === 1200, 'report payload carries numbers per business and cost type');
  ok(m && !JSON.stringify(m).includes('<'), 'payload has no HTML (server builds the email)');

  // 6. Nav + alert
  ok(!!(await p.$('#nav a[href="#/profit"], nav a[href="#/profit"], a[href="#/profit"]')), 'Weekly profit in the menu');
  await go(p, '#/alerts'); ok(/Weekly profit ready.*\$30,850/.test((await p.textContent('#view')).replace(/\s+/g, ' ')), 'weekly alert with last week profit');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await p.close();

  // 7. Sales rep: no costs, no report
  const s = await session(b, 'sales');
  await go(s.p, '#/job/j1');
  ok(!(await s.p.$('#pcCard')) && !(await s.p.$('[data-act="tab"][data-v="financials"]')), 'sales rep sees no financials / cost card');
  await go(s.p, '#/profit');
  ok(/isn’t available|not available/i.test(await s.p.textContent('#view')), 'sales rep cannot open the profit report');
  ok(!(await s.p.$('a[href="#/profit"]')), 'no menu entry for sales');
  await go(s.p, '#/alerts'); ok(!/Weekly profit/.test(await s.p.textContent('#view')), 'no profit alert for sales');
  ok(!s.errs.length, 'no page errors (sales) ' + s.errs.join(' | '));
  await b.close();
})();
