const { chromium } = require('playwright');
// Pricing & collections (Nexis Power CRM): target-margin price with approval, progress billing with retention, 3-way match, bank fee, change orders.
// Run: serve the repo root on :8765, then `node opsboss/tests/pricing.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };

async function session(b, role, home = false) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role, home }) => {
    const day = n => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + n); return x; }, ymd = d => d.toISOString().slice(0, 10);
    const job = (id, number, division, price, cost, extra) => ({ coll: 'jobs', id, data: { id, number, customerId: 'c1', division, title: division + ' job', techIds: [], status: 'scheduled', items: [{ id: 'i' + id, name: 'Contract', qty: 1, price, cost }], checklist: [], photos: [], createdAt: '2026-10-01T10:00:00Z', ...extra } });
    const est = (id, number, createdBy) => ({ coll: 'estimates', id, data: { id, number, customerId: 'c1', division: 'roofing', title: 'Roof', status: 'draft', createdBy, createdAt: day(-1).toISOString(), validUntil: ymd(day(30)), deposit: 0, notes: '', selected: 0, options: [{ id: 'op' + id, name: 'Option A', items: [{ id: 'it' + id, name: 'Roof replacement', qty: 1, price: 10000, cost: 8000 }] }] } });
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', taxRate: 0, apr: 7.99, term: 120, pricing: { target: 35, min: 25 }, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', createdAt: '2026-10-01T10:00:00Z' } },
      est('e1', 'E-1001', 'rep@x.test'), est('e2', 'E-1002', 'me@x.test'),
      job('j1', 'NP-1042', 'roofing', 20000, 14000, { status: 'inprogress', orders: [{ id: 'o1', code: 'ROOF', price: 20000 }], fin: { changeOrders: [], costs: [], labor: [], remaining: 0 } }),
      { coll: 'invoices', id: 'v1', data: { id: 'v1', number: 'INV-3001', customerId: 'c1', jobId: 'j1', division: 'roofing', status: 'sent', items: [{ name: 'Progress', qty: 1, price: 8000 }], progress: { lines: { o1: 8000 }, ret: 0, retBy: {} }, alloc: { o1: 8000 }, payments: [], due: ymd(day(15)), createdAt: day(-20).toISOString() } },
      { coll: 'invoices', id: 'v2', data: { id: 'v2', number: 'INV-3002', customerId: 'c1', jobId: 'j1', division: 'roofing', status: 'sent', items: [{ name: 'Extra', qty: 1, price: 1000 }], payments: [], due: ymd(day(15)), createdAt: day(-2).toISOString() } },
      { coll: 'pos', id: 'po1', data: { id: 'po1', number: 'PO-1001', projectId: 'j1', vendor: 'CED Greentech', category: 'Equipment', qty: 30, unit: 'panels', unitPrice: 300, amount: 9000, recvQty: 28, status: 'approved' } },
      { coll: 'bills', id: 'b1', data: { id: 'b1', vendor: 'CED Greentech', number: 'B-9', date: ymd(day(-1)), lines: [{ id: 'bl1', projectId: 'j1', poId: 'po1', category: 'Equipment', amount: 9000 }] } },
    ];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async n => {
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_my_access') return { data: { role, perms: null, techId: '', company: { id: HOME, name: 'Acme Roofing', home, status: 'active' }, superadmin: false }, error: null };
        return { data: null, error: null }; },
      from: t => ({ select: () => q(t === 'opsboss_records' ? recs : []), upsert: async () => ({ error: null }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }), getPublicUrl: x => ({ data: { publicUrl: x } }), createSignedUrls: async ps => ({ data: ps.map(x => ({ signedUrl: x })) }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { HOME, role, home });
  await p.route('**/functions/v1/opsboss-email', r => { const body = JSON.parse(r.request().postData() || '{}'); (p.mails = p.mails || []).push(body); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }); });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}


(async () => {
  const b = await chromium.launch();
  const { p, errs } = await session(b, 'owner');
  const txt = async (s = '#view') => (await p.textContent(s)).replace(/\s+/g, ' ');
  // 1. Target margin + approval
  await go(p, '#/estimate/e1'); let t = await txt('#mgCard');
  ok(/Below minimum 25% — needs approval/.test(t) && /Margin20\.00%/.test(t), 'E-1001 at 20% flagged below the 25% minimum');
  ok(/Price at 35% target\$12,307\.69/.test(t), 'target price = $8,000 ÷ (1 − 35%) = $12,307.69');
  await p.click('[data-act="sendEst"]'); await p.waitForTimeout(300);
  ok(/Margin approval needed/.test(await txt('body')), 'sending blocked below the minimum');
  await p.click('.modal [data-dismiss]'); await p.waitForTimeout(200);
  await p.click('#mgCard [data-act="mgApprove"]'); await p.waitForTimeout(300);
  ok(/Exception approved by me@x\.test/.test(await txt('#mgCard')), 'owner (not the author) approves the exception');
  await go(p, '#/estimate/e2'); t = await txt('#mgCard');
  ok(!(await p.$('#mgCard [data-act="mgApprove"]')) && /another approver must sign off/.test(t), 'author cannot approve their own exception');
  await p.click('#mgCard [data-act="mgTarget"]'); await p.waitForTimeout(300);
  ok(/✓ Margin OK/.test(await txt('#mgCard')) && /Margin35\.00%/.test(await txt('#mgCard')), 'set prices to target → 35%, OK to send');
  // 2. Progress billing with retention ($20k line, 60% → $12k, $8k billed → $4k)
  await go(p, '#/job/j1'); await p.click('[data-act="tab"][data-v="billing"]'); await p.waitForTimeout(400);
  const pi = await p.$('#progCard input[data-act-input="progPct"]'); await pi.fill('60'); await pi.dispatchEvent('change'); await p.waitForTimeout(300);
  t = await txt('#progCard');
  ok(/NP-1042-ROOF\$20,000\.00\$12,000\.00\$8,000\.00\$4,000\.00/.test(t), '60% of $20,000 = $12,000 earned − $8,000 billed = $4,000 to bill');
  const ri = await p.$('[data-act-input="progRet"]'); await ri.fill('10'); await ri.dispatchEvent('change'); await p.waitForTimeout(300);
  ok(/retention 10% \$400\.00 = invoice \$3,600\.00/.test(await txt('#progCard')), 'retention 10% → invoice $3,600');
  await p.click('[data-act="progInvoice"]'); await p.waitForTimeout(600);
  t = (await p.$$eval('#view input', x => x.map(i => i.value))).join(' | ');
  ok(/progress to 60%/.test(t) && /Retention 10% withheld/.test(t) && /Subtotal\$3,600\.00/.test(await txt()), 'progress invoice lines with retention');
  ok(/✓ Complete/.test(await txt('#allocCard')), 'progress invoice is already split across orders');
  await go(p, '#/job/j1'); await p.click('[data-act="tab"][data-v="billing"]'); await p.waitForTimeout(400);
  t = await txt('#progCard');
  ok(/\$12,000\.00\$12,000\.00\$0\.00/.test(t) && /retention held \$400\.00/.test(t), 'nothing left to bill; $400 retention held');
  await p.click('[data-act="progRelease"]'); await p.waitForTimeout(300); await p.click('#cfYes'); await p.waitForTimeout(600);
  ok(/Retention release — NP-1042/.test((await p.$$eval('#view input', x => x.map(i => i.value))).join(' ')) && /Allocated \$400\.00 of \$400\.00/.test(await txt('#allocCard')), 'retention release invoice $400, split to the order');
  // 3. Three-way match
  await go(p, '#/purchasing'); t = await txt();
  ok(/30 ordered · 28 received · 30 billed → 2 panels disputed \(\$600\.00\)/.test(t), '3-way match: 30 ordered, 28 received, 30 billed → 2 disputed');
  await go(p, '#/alerts'); ok(/PO-1001 · CED Greentech: 2 panels billed but not received/.test(await txt()), 'alert to hold the disputed amount');
  await go(p, '#/purchasing'); await p.click('[data-act="poRecv"][data-id="po1"]').catch(() => {}); await p.waitForTimeout(300);
  if (await p.$('.modal input[name="q"]')) { await p.fill('.modal input[name="q"]', '2'); await p.click('.modal [data-save]'); await p.waitForTimeout(400); }
  ok(/30 ordered · 30 received · 30 billed ✓/.test(await txt()), 'receiving the last 2 clears the dispute');
  // 4. Bank fee: gross / fee / net, customer balance not affected
  await go(p, '#/invoice/v2'); await p.click('[data-act="recordPay"], [data-act="payInv"], [data-act="addPay"]').catch(() => {}); await p.waitForTimeout(300);
  if (!(await p.$('.modal input[name="fee"]'))) { const btn = await p.$$eval('#view button', bs => bs.map(x => x.dataset.act).filter(Boolean)); console.log('BTNS', btn.join(',')); }
  await p.fill('.modal input[name="fee"]', '30'); await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  t = await txt();
  ok(/Gross \$1,000\.00 − fee \$30\.00 = net deposited \$970\.00/.test(t), 'payment shows gross / fee / net');
  ok(/Paid/.test(t) && !/Balance due\s*\$30/.test(t), 'customer is credited the full $1,000');
  await go(p, '#/job/j1'); await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(400);
  ok(/Bank \/ processor fee withheld on INV-3002/.test(await txt()), 'fee booked as a project cost, not to the customer');
  // 5. Change order: 8 sheets × $95 / $60
  await p.click('[data-act="addCO"]'); await p.waitForTimeout(300);
  await p.fill('.modal input[name="desc"]', 'Replace rotten plywood'); await p.fill('.modal input[name="qty"]', '8'); await p.fill('.modal input[name="unit"]', 'sheets');
  await p.fill('.modal input[name="unitPrice"]', '95'); await p.fill('.modal input[name="unitCost"]', '60'); await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  t = await txt(); ok(/8 sheets × \$95\.00 price \/ \$60\.00 cost/.test(t) && /Price \$760\.00 · est\. cost \$480\.00 · margin effect \$280\.00/.test(t), 'change order 8 × $95 / $60 = $760 / $480 / $280');
  t = await txt(); ok(/CO-1 · Replace rotten plywood 36\.84% margin/.test(t), 'change order margin shown (36.84%)');
  await p.click('[data-act="addCO"]'); await p.waitForTimeout(300);
  await p.fill('.modal input[name="desc"]', 'Cheap extra'); await p.fill('.modal input[name="price"]', '100'); await p.fill('.modal input[name="cost"]', '90'); await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  t = await txt(); ok(/Cheap extra 10\.00% margin · below 25% min/.test(t), 'change order below the minimum flagged');
  const ap = await p.$$('[data-act="coSet"][data-s="approved"]'); await ap[ap.length - 1].click(); await p.waitForTimeout(300);
  ok(/CO-2 · Cheap extra[^]*?pending/.test(await txt()), 'creator cannot approve their own below-minimum change order');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  // Nexis (home company): proposals are quoted outside Tasquill; margin rules live in Finance
  const h = await session(b, 'owner', true); await go(h.p, '#/estimate/e1');
  ok(/isn’t available/.test(await h.p.textContent('#view')), 'home company has no in-app proposals (change orders carry the margin rule)');
  await go(h.p, '#/finance'); ok(/Margin rules \(min 25%\)/.test(await h.p.textContent('#view')), 'margin rules editable from Finance');
  // Sales: sees the status, not the numbers
  const s = await session(b, 'sales'); await go(s.p, '#/estimate/e1');
  const st = (await s.p.textContent('#mgCard').catch(() => '')).replace(/\s+/g, ' ');
  ok(/needs approval/.test(st) && !/\$8,000/.test(st), 'sales sees the approval status but no cost');
  await b.close();
})();
