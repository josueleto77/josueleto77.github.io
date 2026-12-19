const { chromium } = require('playwright');
// Control (Nexis Power CRM): monthly close with reasons, warranty orders and visits per 100 jobs, failed-inspection corrections.
// Run: serve the repo root on :8765, then `node opsboss/tests/control.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };

async function session(b, role) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role }) => {
    const day = n => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + n); return x; }, ymd = d => d.toISOString().slice(0, 10);
    const job = (id, number, division, price, cost, extra) => ({ coll: 'jobs', id, data: { id, number, customerId: 'c1', division, title: division + ' job', techIds: [], status: 'scheduled', items: [{ id: 'i' + id, name: 'Contract', qty: 1, price, cost }], checklist: [], photos: [], createdAt: '2026-10-01T10:00:00Z', ...extra } });
    const mAgo = n => { const x = new Date(); x.setHours(12); x.setDate(15); x.setMonth(x.getMonth() - n); return ymd(x).slice(0, 7); };
    const M1 = mAgo(1), M2 = mAgo(2);
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', createdAt: '2026-01-01T10:00:00Z' } },
      { coll: 'techs', id: 'k1', data: { id: 'k1', name: 'Rafa Ortiz', role: 'Roofer', trade: 'roofer' } },
      job('j1', 'NP-1042', 'roofing', 20000, 14000, { status: 'completed', completedAt: day(-20).toISOString(), techIds: ['k1'], fin: { changeOrders: [], costs: [{ id: 'x1', category: 'Materials', amount: 14000, date: M1 + '-10', vendor: 'ABC' }], labor: [], remaining: 0, remainingSet: true } }),
      job('j2', 'J-2002', 'roofing', 10000, 7000, { status: 'completed', completedAt: day(-40).toISOString(), techIds: ['k1'], fin: { changeOrders: [], costs: [{ id: 'x2', category: 'Materials', amount: 7000, date: M2 + '-10', receipt: 'R1' }], labor: [], remaining: 0, remainingSet: true } }),
      { coll: 'invoices', id: 'v1', data: { id: 'v1', number: 'INV-3001', customerId: 'c1', jobId: 'j1', division: 'roofing', status: 'paid', items: [{ name: 'Roof', qty: 1, price: 20000 }], payments: [{ id: 'py1', amount: 20000, method: 'Check', date: M1 + '-20T12:00:00.000Z' }], due: M1 + '-25', createdAt: M1 + '-05T12:00:00.000Z' } },
      { coll: 'invoices', id: 'v2', data: { id: 'v2', number: 'INV-3002', customerId: 'c1', jobId: 'j2', division: 'roofing', status: 'paid', items: [{ name: 'Roof', qty: 1, price: 10000 }], payments: [{ id: 'py2', amount: 10000, method: 'Check', date: M2 + '-20T12:00:00.000Z' }], due: M2 + '-25', createdAt: M2 + '-05T12:00:00.000Z' } },
      { coll: 'bills', id: 'b1', data: { id: 'b1', vendor: 'Home Depot', number: 'HD-1', date: M2 + '-05', lines: [{ id: 'bl1', projectId: '', category: 'Materials', amount: 250 }] } },
      { coll: 'permits', id: 'pm1', data: { id: 'pm1', jobId: 'j1', type: 'Building', jurisdiction: 'Quincy', status: 'inspection' } },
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
  const txt = async (s = '#view') => (await p.textContent(s)).replace(/\s+/g, ' ');
  const M = await p.evaluate(() => { const m = n => { const x = new Date(); x.setHours(12); x.setDate(15); x.setMonth(x.getMonth() - n); return x.toISOString().slice(0, 7); }; return [m(1), m(2)]; });
  const lastToast = async () => (await p.$$eval('.toast', t => t.map(x => x.textContent).pop() || '').catch(() => ''));
  // 1. Monthly close
  await go(p, '#/close');
  const pick = async m => { await p.fill('[data-act-input="closePick"]', m); await p.dispatchEvent('[data-act-input="closePick"]', 'change'); await p.waitForTimeout(300); };
  await pick(M[1]); let t = await txt();
  ok(/⛔ Vendor bills assigned to projects/.test(t) && /Home Depot HD-1/.test(t), 'older month: bill line without project is blocking');
  await p.click('[data-act="closeMonth"]'); await p.waitForTimeout(300);
  ok(/Fix first: vendor bills assigned to projects/.test(await lastToast()), 'cannot close with a blocking item');
  await pick(M[0]); t = await txt();
  ok(/⚠ Costs with a receipt/.test(t) && /NP-1042 · Materials \$14,000\.00/.test(t), 'cost without receipt listed for review');
  ok(/Invoiced\$20,000\.00/.test(t) && /Collected\$20,000\.00/.test(t), 'month totals');
  await p.click('[data-act="closeMonth"]'); await p.waitForTimeout(300);
  await p.click('.modal [data-save]'); await p.waitForTimeout(200);
  ok(!!(await p.$('.modal')), 'a note is required when items are still to review');
  await p.fill('.modal textarea[name="reason"]', 'Receipt requested from ABC'); await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  t = await txt(); ok(/🔒 Closed/.test(t) && /Closed through/.test(t) && /Receipt requested from ABC/.test(t), 'month closed with the note in the log');
  // Closed period enforcement
  await go(p, '#/job/j1'); await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(400);
  await p.click('[data-act="addCost"]'); await p.waitForTimeout(300);
  await p.fill('.modal input[name="amount"]', '100'); await p.fill('.modal input[name="date"]', M[0] + '-12'); await p.click('.modal [data-save]'); await p.waitForTimeout(300);
  ok(/is closed/.test(await lastToast()) && !!(await p.$('.modal')), 'cost dated in the closed month is refused');
  await p.fill('.modal input[name="date"]', await p.evaluate(() => new Date().toISOString().slice(0, 10))); await p.click('.modal [data-save]'); await p.waitForTimeout(300);
  ok(!(await p.$('.modal')), 'same cost dated today is accepted');
  await go(p, '#/invoice/v1'); await p.click('[data-act="delPay"]'); await p.waitForTimeout(300);
  ok(/is closed/.test(await lastToast()) && !(await p.$('#cfYes')), 'payment in a closed month cannot be deleted');
  // Reopen (owner) with reason
  await go(p, '#/close'); await pick(M[0]);
  await p.click('[data-act="closeReopen"]'); await p.waitForTimeout(300);
  await p.fill('.modal textarea[name="reason"]', 'Vendor credit arrived late'); await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  t = await txt(); ok(/Reopened/.test(t) && /Vendor credit arrived late/.test(t) && !/🔒 Closed/.test(t), 'reopened with the reason logged');
  // 2. Warranty order
  await go(p, '#/job/j1'); await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(400);
  await p.click('[data-act="warAdd"]'); await p.waitForTimeout(300);
  await p.fill('.modal input[name="desc"]', 'Leak at chimney flashing'); await p.selectOption('.modal select[name="cause"]', 'material');
  await p.fill('.modal input[name="equipment"]', 'Step flashing'); await p.selectOption('.modal select[name="installer"]', 'Rafa Ortiz');
  await p.fill('.modal input[name="cost"]', '500'); await p.fill('.modal input[name="vendor"]', 'ABC Supply'); await p.fill('.modal input[name="claimed"]', '300'); await p.fill('.modal input[name="recovered"]', '300');
  await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  t = await txt('#warCard');
  ok(/NP-1042-W1 · Leak at chimney flashing/.test(t) && /net \$200\.00/.test(t), 'warranty order linked to the job: $500 − $300 recovered = $200 net');
  ok(/Margin before warranties \$5,900\.00/.test(t) && /After warranties \$5,700\.00/.test(t), 'margin after warranties');
  await go(p, '#/quality'); t = await txt();
  ok(/Second visits per 100 jobs50\.0/.test(t), '1 second visit over 2 finished jobs = 50 per 100');
  ok(/Rafa Ortiz2150\.0\$200\.00/.test(t), 'by installer: jobs, orders, visits/100, net cost');
  // 3. Failed inspection correction
  await go(p, '#/permits'); await p.selectOption('[data-act-input="permitSt"][data-id="pm1"]', 'rejected'); await p.waitForTimeout(500);
  ok(/Failed inspection · Building · NP-1042/.test(await txt('.modal')), 'marking the inspection failed opens the correction plan');
  await p.fill('.modal textarea[name="observation"]', 'Missing ice & water shield at eaves'); await p.fill('.modal textarea[name="photos"]', 'https://example.com/p1.jpg');
  await p.selectOption('.modal select[name="owner"]', 'Rafa Ortiz'); const rd = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 5); return d.toISOString().slice(0, 10); });
  await p.fill('.modal input[name="reinspect"]', rd); await p.fill('.modal input[name="hours"]', '6'); await p.fill('.modal input[name="materials"]', '180'); await p.fill('.modal input[name="blocked"]', '2000');
  await p.click('.modal [data-save]'); await p.waitForTimeout(500);
  ok(/Fix: Rafa Ortiz · reinspect/.test(await txt()), 'permit row shows owner and reinspection date');
  await go(p, '#/tasks'); t = await txt();
  ok(/Fix failed Building inspection on NP-1042/.test(t) && /Crew notice: Building inspection failed on NP-1042/.test(t) && /Finance: hold \$2,000\.00 on NP-1042/.test(t), 'owner, crew and finance notified');
  await go(p, '#/quality'); t = await txt();
  ok(/Missing ice & water shield at eaves/.test(t) && /6 h · \$180\.00/.test(t) && /\$2,000\.00/.test(t) && /photo 1/.test(t), 'open correction with rework and blocked amount');
  await go(p, '#/permits'); await p.selectOption('[data-act-input="permitSt"][data-id="pm1"]', 'passed'); await p.waitForTimeout(400);
  await go(p, '#/quality'); ok(/No open corrections ✓/.test(await txt()), 'passing the reinspection closes the correction');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  // Roles
  const s = await session(b, 'sales'); await go(s.p, '#/close');
  ok(/isn’t available/.test(await s.p.textContent('#view')), 'sales cannot open the monthly close');
  const f = await session(b, 'finance'); await go(f.p, '#/close');
  await f.p.fill('[data-act-input="closePick"]', M[0]); await f.p.dispatchEvent('[data-act-input="closePick"]', 'change'); await f.p.waitForTimeout(300);
  ok(!!(await f.p.$('[data-act="closeMonth"]')), 'finance can close a month');
  await b.close();
})();
