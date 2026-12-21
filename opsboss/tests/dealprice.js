const { chromium } = require('playwright');
// Deal pricing: EPC × watts, adders, commission (company / self-generated), admin-only profit, rep and contractor plans.
// Run: serve the repo root on :8765, then `node opsboss/tests/dealprice.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };

async function session(b, role, X = {}) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role, X }) => {
    const day = n => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + n); return x; }, ymd = d => d.toISOString().slice(0, 10);
    const job = (id, number, division, price, cost, extra) => ({ coll: 'jobs', id, data: { id, number, customerId: 'c1', division, title: division + ' job', techIds: [], status: 'scheduled', items: [{ id: 'i' + id, name: 'Contract', qty: 1, price, cost }], checklist: [], photos: [], createdAt: '2026-10-01T10:00:00Z', ...extra } });
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', industries: ['solar', 'hvac', 'roofing'], taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', address: '', createdAt: '2026-01-01T10:00:00Z' } },
      ...(X.recs || []),
    ];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async n => {
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_my_access') return { data: { role, perms: null, techId: X.techId || '', company: { id: HOME, name: 'Nexis Power', home: true, status: 'active' }, superadmin: false }, error: null };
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
const openNew = async p => { await p.evaluate(() => { const m = document.getElementById('modalRoot'); if (m) m.innerHTML = ''; }); await go(p, '#/home'); await p.click('[data-act="newLead"]'); await p.waitForTimeout(500); };
const setv = (p, sel, v) => p.$eval(sel, (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
const sum = p => p.$eval('.dl-sum', e => e.textContent);

(async () => {
  const b = await chromium.launch();
  const { p, errs } = await session(b, 'owner');
  await openNew(p);
  ok(/New Deal/.test(await p.textContent('.modal-h')), 'modal title says New Deal');
  await setv(p, '[name=division]', 'solar');
  await setv(p, '[data-dl=epc]', '3.6'); await setv(p, '[data-dl=watts]', '8000');
  await p.click('[data-dl-add]'); await setv(p, '[data-dla=type]', 'tree'); await setv(p, '[data-dla=amount]', '500');
  await setv(p, '[data-dl=materials]', '10000');
  let s = await sum(p);
  ok(s.includes('$28,800.00') && s.includes('$28,300.00'), 'system cost 3.6 × 8000 = 28,800, total after adders 28,300');
  ok(s.includes('$3,600.00'), 'company deal at 3.60: 3000 + 3 × 200 = 3,600');
  ok(s.includes('$5,200.00') && s.includes('$9,500.00'), 'admin sees labor 0.65 × 8000 = 5,200 and profit 9,500');
  ok(await p.$eval('[name=value]', e => e.value) === '28300', 'amount follows the total after adders');
  await setv(p, '[data-dl=self]', '1'); s = await sum(p);
  ok(s.includes('$1,900.00'), 'self-generated: (3.60 − 3.30) × 8000 − 500 adders = 1,900');
  await setv(p, '[name=newName]', 'Dana Cruz'); await setv(p, '[name=title]', 'Solar 8 kW'); await p.click('[data-save]'); await p.waitForTimeout(600);
  ok(!(await p.$('#modalRoot .modal-h')), 'deal saved');
  await go(p, '#/pipeline'); const id = await p.$$eval('[data-id]', xs => { const x = xs.find(e => /Dana Cruz|Solar 8 kW/.test(e.textContent) && e.dataset.id); return x && x.dataset.id; });
  ok(!!id, 'deal created');
  if (id) { await go(p, '#/deal/' + id); const t = await p.textContent('#view');
    ok(t.includes('Pricing & commission') && t.includes('$28,300') && t.includes('$1,900') && t.includes('Project profit'), 'deal page shows pricing, commission and profit for admins');
    ok(t.includes('$11,200'), 'profit self-generated = 28,300 − 1,900 − 5,200 − 10,000 = 11,200'); }
  // HVAC: 10% of the amount
  await p.evaluate(() => { document.getElementById('modalRoot').innerHTML = ''; }); await openNew(p); await setv(p, '[name=division]', 'hvac'); await p.waitForTimeout(100); await setv(p, '[name=value]', '12000'); s = await sum(p);
  ok(s.includes('$1,200.00') && !(await p.$('#modalRoot [data-dl=epc]')), 'HVAC: 10% of 12,000 = 1,200, no EPC fields');
  // Invite: commission plan for sales, pay plan for contractors
  await p.evaluate(() => { document.getElementById('modalRoot').innerHTML = ''; }); await go(p, '#/team'); await p.click('[data-act="inviteUser"]'); await p.waitForTimeout(400);
  await setv(p, '#ivRole', 'sales');
  ok(await p.$eval('#ivComm', e => e.style.display !== 'none' && /Company deal base/.test(e.textContent)) && await p.$eval('[data-cp=coBase]', e => e.value) === '3000' && await p.$eval('[data-cp=roofPct]', e => e.value) === '10', 'sales invite shows the commission plan (3000 base, 10%)');
  await setv(p, '#ivRole', 'sub'); await setv(p, '#ivTrade', 'solar_elec');
  ok(await p.$eval('[data-pp=res]', e => e.value) === '0.65' && await p.$eval('[data-pp=com]', e => e.value) === '0.55', 'solar installer pay plan 0.65 residential / 0.55 commercial');
  await setv(p, '#ivTrade', 'roofer'); ok(await p.$eval('[data-pp=sq]', e => e.value) === '450', 'roofer pay plan $450 per square');
  await setv(p, '#ivTrade', 'hvac_elec'); ok(!!(await p.$('[data-pp=head]')) && !!(await p.$('[data-pp=cond]')), 'HVAC pay plan per head and per condenser');
  await p.click('[data-pp-add]'); ok((await p.$$('.pp-adders .dl-add')).length === 1, 'contractor adders can be added');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  // Sales rep: commission yes, profit / materials / labor no
  const r = await session(b, 'sales'); await openNew(r.p);
  await setv(r.p, '[data-dl=epc]', '3.5'); await setv(r.p, '[data-dl=watts]', '10000'); s = await sum(r.p);
  ok(s.includes('Your commission') && s.includes('$3,400.00'), 'rep sees their commission (3000 + 2 × 200)');
  ok(!/profit|Labor|Materials/i.test(s) && !(await r.p.$('[data-dl=materials]')), 'rep does not see profit, labor or materials');
  ok(!r.errs.length, 'no page errors (sales) ' + r.errs.join(' | '));
  // Contractor sees only their own pay plan on Home
  const plan = { id: 'pp_t9', techId: 't9', trade: 'solar_elec', res: 0.65, com: 0.55, adders: [{ name: 'Battery install', amount: 350 }] };
  const c = await session(b, 'sub', { techId: 't9', recs: [{ coll: 'techs', id: 't9', data: { id: 't9', name: 'Sol Crew', role: 'Subcontractor', division: 'solar', email: 'sol@x.test' } }, { coll: 'payplans', id: 'pp_t9', data: plan }] });
  await go(c.p, '#/home'); const ht = await c.p.textContent('#view');
  ok(/My pay plan/.test(ht) && ht.includes('$0.65 / W') && ht.includes('$0.55 / W') && ht.includes('Battery install') && ht.includes('$350'), 'contractor sees their pay plan on Home (0.65 / 0.55 $/W, adders)');
  ok(!c.errs.length, 'no page errors (contractor) ' + c.errs.join(' | '));
  await b.close();
})();
