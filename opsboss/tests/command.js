const { chromium } = require('playwright');
// Command center (Nexis Power CRM pág. 1): 5 decisions, 13-week cash, unbilled, blocked collections, margin at risk, capacity, profitability.
// Run: serve the repo root on :8765, then `node opsboss/tests/command.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };

async function session(b, role) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role }) => {
    const day = n => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + n); return x; }, ymd = d => d.toISOString().slice(0, 10);
    const job = (id, number, division, price, cost, extra) => ({ coll: 'jobs', id, data: { id, number, customerId: 'c1', division, title: division + ' job', techIds: [], status: 'scheduled', items: [{ id: 'i' + id, name: 'Contract', qty: 1, price, cost }], checklist: [], photos: [], createdAt: '2026-10-01T10:00:00Z', ...extra } });
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'settings', id: 'private', data: { cashPlan: { opening: 1000, asOf: ymd(day(0)), probOverdue: 100, entries: [] } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', createdAt: '2026-10-01T10:00:00Z' } },
      { coll: 'customers', id: 'c2', data: { id: 'c2', name: 'Ana Ruiz', city: 'Braintree', createdAt: '2026-10-01T10:00:00Z' } },
      { coll: 'techs', id: 'k1', data: { id: 'k1', name: 'Rafa Ortiz', role: 'Roofer', trade: 'roofer' } },
      job('j1', 'J-2001', 'solar', 10000, 6000, { financing: { mode: 'loan', payer: 'Sunrise Bank' } }),
      job('j2', 'J-2002', 'hvac', 5000, 3000, { status: 'completed', completedAt: day(-3).toISOString(), customerId: 'c2', signoff: { name: 'Ana', at: day(-3).toISOString() } }),
      job('j3', 'NP-1042', 'roofing', 50000, 34000, { status: 'inprogress', owner: 'Rafa Ortiz', fin: { changeOrders: [], costs: [{ id: 'x1', category: 'Materials', amount: 22000, date: '2026-11-01' }], labor: [], remaining: 5000, remainingSet: true, budget: { price: 50000, cost: 34000, lockedAt: '2026-10-02T10:00:00Z', byCat: { Materials: 20000, Subcontract: 14000 } } } }),
      job('j4', 'J-2004', 'roofing', 12000, 7000, { techIds: ['k1'], start: day((7 - (new Date().getDay() + 6) % 7) + 1).toISOString(), duration: 16 }),
      job('j5', 'J-2005', 'roofing', 9000, 5000, { expectedInstall: ymd(day((7 - (new Date().getDay() + 6) % 7) + 2)) }),
      { coll: 'invoices', id: 'v1', data: { id: 'v1', number: 'INV-3001', customerId: 'c1', jobId: 'j1', division: 'solar', status: 'sent', items: [{ name: 'Solar', qty: 1, price: 10000 }], payments: [], due: ymd(day(15)), createdAt: day(-1).toISOString() } },
      { coll: 'invoices', id: 'v2', data: { id: 'v2', number: 'INV-3002', customerId: 'c2', division: 'hvac', status: 'sent', items: [{ name: 'Service', qty: 1, price: 2000 }], payments: [], due: ymd(day(-20)), createdAt: day(-50).toISOString() } },
      { coll: 'bills', id: 'b1', data: { id: 'b1', vendor: 'ABC Supply', number: 'B-77', date: ymd(day(-20)), due: ymd(day(6)), lines: [{ id: 'bl1', projectId: 'j4', category: 'Materials', amount: 8000 }] } },
      { coll: 'pos', id: 'po1', data: { id: 'po1', number: 'PO-9', projectId: 'j3', vendor: 'Ortiz Roofing', category: 'Subcontract', amount: 9000, status: 'approved' } },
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
  await go(p, '#/command'); await p.waitForTimeout(400);
  const txt = async () => (await p.textContent('#view')).replace(/\s+/g, ' ');
  let t = await txt();
  ok(/Command center/.test(t) && /Today’s 5 decisions/.test(t), 'command center opens with the 5 decisions');
  ok((await p.$$('.cc-dec')).length === 5, 'exactly five decisions');
  const dec = await p.$$eval('.cc-dec', d => d.map(x => x.textContent.replace(/\s+/g, ' ')));
  ok(/Cash goes negative/.test(dec[0]) && /\$5,000/.test(dec[0]) && /Finance/.test(dec[0]), 'first decision: cash deficit, $5,000, owner Finance');
  ok(dec.every(d => /owner .+ · due /.test(d)), 'every decision has amount, owner and due date');
  ok(dec.some(d => /NP-1042 margin down \$2,000/.test(d) && /Rafa Ortiz/.test(d)), 'margin decision with the project owner');
  ok(dec.some(d => /Ana Ruiz owes \$2,000/.test(d)), 'collection decision');
  // Cash 13 weeks
  ok((await p.$$('.cc-cash tbody tr')).length === 13, '13 weeks of cash');
  t = await txt();
  ok(/First negative week: .* minimum needed to cover it: \$5,000/.test(t), 'first negative week and minimum needed');
  ok(/largest outflows that week: J-2004 \$8,000/.test(t), 'shows which project causes the deficit');
  ok(/Opening balance \$1,000/.test(t), 'opening balance from private settings');
  const balances = await p.$$eval('.cc-cash tbody tr td:last-child', x => x.map(c => c.textContent.trim()));
  ok(balances[0] === '$3,000' && balances[1] === '-$5,000', 'week balances: $3,000 then -$5,000 ' + balances.slice(0, 4).join(','));
  // Adverse scenario
  const inWeek = async () => p.$$eval('.cc-cash tbody tr', rs => rs.map(r => r.children[1].textContent.trim()));
  const before = await inWeek();
  await p.check('[data-act-input="ccAdv"]'); await p.waitForTimeout(400);
  const after = await inWeek();
  ok(before[2] === '$10,000' && after[2] === '$0' && after[4] === '$10,000', 'adverse: financier invoice moves 14 days later ' + before.slice(0, 5) + ' | ' + after.slice(0, 5));
  t = await txt();
  await p.uncheck('[data-act-input="ccAdv"]'); await p.waitForTimeout(300);
  // Opening balance update
  await p.click('[data-act="ccOpening"]'); await p.waitForTimeout(300);
  await p.fill('.modal input[name="opening"]', '9000'); await p.click('.modal [data-save]'); await p.waitForTimeout(500);
  t = await txt();
  ok(/Opening balance \$9,000/.test(t) && !/First negative week/.test(t), 'new opening balance removes the deficit');
  await p.click('[data-act="ccEntry"]'); await p.waitForTimeout(300);
  await p.selectOption('.modal select[name="dir"]', 'out'); await p.fill('.modal input[name="amount"]', '6000'); await p.fill('.modal input[name="note"]', 'Payroll');
  await p.click('.modal [data-save]'); await p.waitForTimeout(500);
  t = await txt();
  ok(/Planned entries.*Payroll/.test(t), 'planned outflow listed');
  // Unbilled + collections
  ok(/J-2002 · Ana Ruiz.*\$5,000/.test(t), 'unbilled: completed J-2002 $5,000');
  await p.click('.card:has(h3:text("Blocked collections")) [data-act="ccContact"]'); await p.waitForTimeout(300);
  await p.fill('.modal textarea[name="note"]', 'Called, promised Friday'); await p.fill('.modal input[name="missing"]', 'Lien waiver'); await p.fill('.modal input[name="owner"]', 'Joi');
  await p.click('.modal [data-save]'); await p.waitForTimeout(500);
  t = await txt();
  ok(/Last contact: .*Called, promised Friday.*missing Lien waiver.*next: Joi/.test(t), 'collection follow-up recorded with missing doc and owner');
  // Margin at risk (PDF example: $50k contract, $34k budget → forecast $36k)
  const mr = (await p.textContent('.cc-mr tbody')).replace(/\s+/g, ' ');
  ok(/NP-1042.*\$16,00032\.00%\$16,00032\.00%\$14,00028\.00%\$2,000Rafa Ortiz/.test(mr), 'margin at risk: original 32% → forecast 28%, $2,000 at risk');
  await p.click('.cc-mr [data-act="ccWhy"]'); await p.waitForTimeout(300);
  const why = (await p.textContent('.modal')).replace(/\s+/g, ' ');
  ok(/Materials\$20,000\$22,000\$2,000/.test(why) && /Rafa Ortiz/.test(why), 'why: Materials over by $2,000, reviewer shown');
  await p.click('.modal [data-dismiss]'); await p.waitForTimeout(200);
  // Capacity
  const cap = (await p.textContent('.cc-cap')).replace(/\s+/g, ' ');
  ok(/Roofer/.test(cap) && /16 h \+ 8 tent\./.test(cap), 'capacity: roofer 16 h confirmed + 8 h tentative next week');
  // Profitability filters
  await p.selectOption('[data-act-input="ccPer"]', 'all'); await p.waitForTimeout(300);
  await p.selectOption('[data-act-input="ccDim"]', 'city'); await p.waitForTimeout(300);
  t = await txt();
  ok(/Municipality/.test(t) && /Quincy/.test(t) && /Braintree/.test(t), 'profitability by municipality');
  await p.selectOption('[data-act-input="ccSvc"]', 'hvac'); await p.waitForTimeout(300);
  t = await txt();
  ok(/Braintree/.test(t) && !/Quincy/.test(t) && /Aggregate1\$5,000\$2,00040\.00%/.test(t), 'service filter + aggregate margin = profit ÷ sales');
  ok(!!(await p.$('a[href="#/command"]')), 'Command center in the menu');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await p.close();
  // Sales: no access
  const s = await session(b, 'sales');
  await go(s.p, '#/command');
  ok(/isn’t available|not available/i.test(await s.p.textContent('#view')), 'sales cannot open the command center');
  ok(!(await s.p.$('a[href="#/command"]')), 'no menu entry for sales');
  await s.p.close();
  // Ops: sees it, but not the private cash balance
  const o = await session(b, 'ops');
  await go(o.p, '#/command');
  const ot = (await o.p.textContent('#view')).replace(/\s+/g, ' ');
  ok(/Command center/.test(ot) && /visible to owner and finance only/.test(ot) && !(await o.p.$('[data-act="ccOpening"]')), 'ops sees the board without the private cash balance');
  ok(!o.errs.length, 'no page errors (ops) ' + o.errs.join(' | '));
  await b.close();
})();
