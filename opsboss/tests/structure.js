const { chromium } = require('playwright');
// Structure (Nexis Power CRM pág. 2): service orders, invoice split, close block, cost lines, shared costs, entity, parallel statuses.
// Run: serve the repo root on :8765, then `node opsboss/tests/structure.js`.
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
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', createdAt: '2026-10-01T10:00:00Z' } },
      job('j3', 'NP-1042', 'roofing', 50000, 34000, { status: 'inprogress', ops: { stage: 'handoff' }, financing: { mode: 'loan', payer: 'Sunrise Bank' }, fin: { changeOrders: [], costs: [], labor: [{ id: 'l1', hours: 30, rate: 50 }], remaining: 0 } }),
      job('j4', 'J-2004', 'roofing', 25000, 15000, { status: 'inprogress', fin: { changeOrders: [], costs: [], labor: [{ id: 'l2', hours: 10, rate: 50 }], remaining: 0 } }),
      { coll: 'invoices', id: 'v1', data: { id: 'v1', number: 'INV-3001', customerId: 'c1', jobId: 'j3', division: 'roofing', status: 'sent', items: [{ name: 'Deposit', qty: 1, price: 1000 }], payments: [], due: ymd(day(15)), createdAt: day(-1).toISOString() } },
      { coll: 'permits', id: 'pm1', data: { id: 'pm1', jobId: 'j3', type: 'Building', status: 'submitted' } },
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
  const txt = async () => (await p.textContent('#view')).replace(/\s+/g, ' ');
  const fin = async () => { await go(p, '#/job/j3'); await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(500); };
  const fill = async (sel, v) => { await p.fill(sel, String(v)); };
  await fin();
  ok(!!(await p.$('#soCard')), 'Financials shows the service orders card');
  // Orders ROOF 15k + SOL 30k + ELEC 5k = 50k
  for (const [code, amt] of [['ROOF', 15000], ['SOL', 30000], ['ELEC', 5000]]) {
    await p.click('[data-act="soAdd"]'); await p.waitForTimeout(300);
    await p.selectOption('.modal select[name="code"]', code); await fill('.modal input[name="price"]', amt);
    await p.click('.modal [data-save]'); await p.waitForTimeout(400);
    if (code === 'SOL') ok(/Orders add up to \$45,000\.00 but the contract is \$50,000\.00/.test(await txt()), 'warns while orders do not add up to the contract');
  }
  let t = await txt();
  ok(/NP-1042-ROOF/.test(t) && /NP-1042-SOL/.test(t) && /NP-1042-ELEC/.test(t), 'orders named NP-1042-ROOF / SOL / ELEC');
  ok(/✓ Orders add up to the contract \(\$50,000\.00\)/.test(t), 'orders add up to the $50,000 contract');
  ok(/1 invoice is not split across orders/.test(t) && /INV-3001/.test(t), 'unsplit invoice flagged');
  // Close blocked
  await go(p, '#/job/j3'); await p.click('[data-act="tab"][data-v="workflow"]'); await p.waitForTimeout(400); const sb = await p.$('[data-act="stageAdvance"]');
  if (sb) { await sb.click(); await p.waitForTimeout(400); ok(/Cannot close the project yet/.test(await p.textContent('.modal')) , 'close blocked while the invoice is not split'); await p.click('.modal [data-dismiss]'); await p.waitForTimeout(200); }
  else ok(false, 'close button found');
  // Invoice allocation
  await go(p, '#/invoice/v1'); ok(!!(await p.$('#allocCard')), 'invoice page shows the split card');
  const ins = await p.$$('#allocCard input[data-act-input="invAlloc"]');
  await ins[0].fill('600'); await ins[0].dispatchEvent('change'); await p.waitForTimeout(300);
  ok(/Missing \$400\.00/.test(await p.textContent('#allocCard')), 'partial split shows missing $400');
  const ins2 = await p.$$('#allocCard input[data-act-input="invAlloc"]');
  await ins2[1].fill('400'); await ins2[1].dispatchEvent('change'); await p.waitForTimeout(300);
  ok(/✓ Complete/.test(await p.textContent('#allocCard')), '$600 + $400 = complete');
  await p.click('[data-act="allocProp"]'); await p.waitForTimeout(300);
  const vals = await p.$$eval('#allocCard input[data-act-input="invAlloc"]', x => x.map(i => i.value));
  ok(vals.join(',') === '300,600,100', 'split by order value 30/60/10: ' + vals.join(','));
  // Now closing is allowed
  await go(p, '#/job/j3'); await p.click('[data-act="tab"][data-v="workflow"]'); await p.waitForTimeout(400);
  await p.click('[data-act="stageAdvance"]'); await p.waitForTimeout(400);
  ok(!/Cannot close the project yet/.test((await p.textContent('body'))), 'close no longer blocked once the invoice is split');
  for (const m of await p.$$('.modal-bg')) await m.evaluate(x => x.remove());
  await fin(); t = await txt();
  ok(!/not split across orders/.test(t), 'no allocation warning after the split');
  ok(/\$300\.00/.test(await p.textContent('#soCard')), 'ROOF invoiced $300');
  // Cost line qty × rate on an order
  await p.click('[data-act="addCost"]'); await p.waitForTimeout(300);
  await p.selectOption('.modal select[name="category"]', 'Materials');
  const opt = await p.$$eval('.modal select[name="orderId"] option', o => o.map(x => [x.value, x.textContent]));
  await p.selectOption('.modal select[name="orderId"]', opt.find(o => /ROOF/.test(o[1]))[0]);
  await fill('.modal input[name="qty"]', 8); await fill('.modal input[name="unit"]', 'sheet'); await fill('.modal input[name="rate"]', 60);
  await fill('.modal input[name="vendor"]', 'ABC Supply'); await fill('.modal input[name="receipt"]', 'R-123');
  await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  const roofRow = (await p.$$eval('#soCard tbody tr', r => r.map(x => x.textContent.replace(/\s+/g, ' ')))).find(r => /ROOF/.test(r));
  ok(/\$480\.00/.test(roofRow), 'cost 8 sheet × $60 = $480 charged to ROOF: ' + roofRow);
  t = await txt(); ok(/8 sheet × \$60/.test(t) || /8 × \$60/.test(t), 'cost list shows qty × rate');
  ok(/R-123/.test(t), 'cost list shows the receipt');
  // Shared cost by contract value (50k / 25k)
  await go(p, '#/finance'); await p.click('[data-act="sharedCost"]'); await p.waitForTimeout(300);
  await p.fill('#scDesc', 'Dumpster'); await p.fill('#scAmt', '600'); await p.selectOption('#scBasis', 'value');
  await p.check('.scPick[value="j3"]'); await p.check('.scPick[value="j4"]'); await p.waitForTimeout(200);
  ok(/NP-1042: \$400\.00/.test(await p.textContent('#scPrev')) && /J-2004: \$200\.00/.test(await p.textContent('#scPrev')), 'preview $400 / $200 by contract value');
  await p.selectOption('#scBasis', 'hours'); await p.waitForTimeout(200);
  ok(/NP-1042: \$450\.00/.test(await p.textContent('#scPrev')), 'by crew hours 30/10 → $450');
  await p.selectOption('#scBasis', 'value'); await p.click('#scSave'); await p.waitForTimeout(400);
  const shared = await p.evaluate(() => null);
  await go(p, '#/job/j4'); await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(400);
  ok(/Shared: Dumpster · \$600\.00 split by contract value/.test(await txt()), 'shared cost documented with its basis');
  // Pills: permits + financing; entity
  await go(p, '#/job/j3'); await p.click('[data-act="tab"][data-v="overview"]'); await p.waitForTimeout(400); t = await txt();
  if (!/Permits: 1 open/.test(t)) console.log('PILLS', (t.match(/.{200}Ops:.{50}/) || [t.slice(0, 600)])[0]);
  ok(/Permits: 1 open/.test(t) && /Financing: pending · Sunrise Bank/.test(t), 'parallel permit and financing statuses');
  ok(!/Nexis Power Roofing LLC/.test(t), 'no entity pill with one entity');
  // Customer fields
  await go(p, '#/customer/c1'); const eb = await p.$('[data-act="editCustomer"]');
  if (eb) { await eb.click(); await p.waitForTimeout(300); ok(!!(await p.$('.modal select[name="utility"]')) && !!(await p.$('.modal select[name="commPref"]')), 'customer form has utility and contact preference'); await p.click('.modal [data-dismiss]'); }
  else ok(false, 'customer edit button');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  // Sales: no orders card
  const s = await session(b, 'sales');
  await go(s.p, '#/job/j3'); const tab = await s.p.$('[data-act="tab"][data-v="financials"]'); if (tab) { await tab.click(); await s.p.waitForTimeout(400); }
  ok(!(await s.p.$('#soCard')), 'sales does not see service-order money');
  await b.close();
})();
