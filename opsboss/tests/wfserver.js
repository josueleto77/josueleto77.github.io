const { chromium } = require('playwright');
// Workflows 24/7: server engine status, app hand-off (needsApp), business hours.
// Run: serve the repo root on :8765, then `node opsboss/tests/wfserver.js`.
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
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', address: '', createdAt: '2026-01-01T10:00:00Z' } },
      ...(X.recs || []),
    ];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async n => {
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_wf_engine_status') return { data: X.engine || {}, error: null };
        if (n === 'opsboss_lock') return { data: true, error: null };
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

const ago = d => new Date(Date.now() - d * 864e5).toISOString();
const cust = { coll: 'customers', id: 'cu1', data: { id: 'cu1', name: 'Pat Lee', phone: '6175550100', createdAt: ago(40) } };
const stale = { coll: 'workflows', id: 'w1', data: { id: 'w1', name: 'Stale lead', active: true, activatedAt: ago(30), createdAt: ago(30), trigger: { type: 'time.lead_stale', days: 5 }, cond: {}, filters: [], steps: [{ id: 's1', type: 'action', action: { type: 'task', title: 'Revive {{title}}' } }] } };
const lead = { coll: 'leads', id: 'l1', data: { id: 'l1', customerId: 'cu1', title: 'Old solar deal', division: 'solar', stage: 'new', stageAt: ago(10), createdAt: ago(12), value: 1000 } };
const tasks = p => p.evaluate(() => JSON.stringify(window.__db ? window.__db.tasks : null));

(async () => {
  const b = await chromium.launch();
  // 1) Server engine running: banner, and the app does NOT run time triggers itself.
  const s1 = await session(b, 'owner', { engine: { lastRun: new Date().toISOString() }, recs: [cust, lead, stale] });
  await s1.p.waitForTimeout(2500); await go(s1.p, '#/workflows'); await s1.p.waitForTimeout(500);
  let t = await s1.p.textContent('#view');
  ok(/Running 24\/7 on the server/.test(t) && /last check/.test(t), 'Workflows page shows the server engine is running');
  ok(/Business hours/.test(t) && /Mon, Tue, Wed, Thu, Fri, Sat · 08:00–20:00/.test(t), 'default business hours shown');
  await go(s1.p, '#/tasks'); t = await s1.p.textContent('#view');
  ok(!/Revive Old solar deal/.test(t), 'with the server running, the app leaves the time trigger to the server');
  // Business hours editor
  await go(s1.p, '#/workflows'); await s1.p.click('[data-act="wfHoursEdit"]'); await s1.p.waitForTimeout(300);
  await s1.p.fill('#whFrom', '09:00'); await s1.p.fill('#whTo', '17:00'); await s1.p.uncheck('.modal .check input[value="6"]'); await s1.p.click('#whSave'); await s1.p.waitForTimeout(400);
  ok(/Mon, Tue, Wed, Thu, Fri · 09:00–17:00/.test(await s1.p.textContent('#view')), 'business hours can be changed');
  ok(!s1.errs.length, 'no page errors ' + s1.errs.join(' | '));

  // 2) No server yet: the app keeps running the time trigger itself (as before).
  const s2 = await session(b, 'owner', { engine: {}, recs: [cust, lead, stale] });
  await s2.p.waitForTimeout(2500); await go(s2.p, '#/workflows');
  ok(/Runs while Tasquill is open/.test(await s2.p.textContent('#view')), 'without the server the page says workflows run while the app is open');
  await go(s2.p, '#/tasks'); ok(/Revive Old solar deal/.test(await s2.p.textContent('#view')), 'without the server the app still runs the time trigger');

  // 3) Hand-off: a step the server left for the app (create invoice) runs when the app opens.
  const job = { coll: 'jobs', id: 'j1', data: { id: 'j1', number: 'P-2001', customerId: 'cu1', division: 'solar', title: 'Solar install', status: 'completed', items: [{ id: 'i1', name: 'Install', qty: 1, price: 20000, cost: 0 }], techIds: [], checklist: [], photos: [], createdAt: ago(5) } };
  const wf3 = { coll: 'workflows', id: 'w3', data: { id: 'w3', name: 'Done → invoice', active: true, activatedAt: ago(30), createdAt: ago(30), trigger: { type: 'job.status', status: 'completed' }, cond: {}, filters: [], steps: [{ id: 'a', type: 'action', action: { type: 'invoice_job' } }, { id: 'b', type: 'action', action: { type: 'task', title: 'Invoice sent for {{customer}}' } }] } };
  const en = { coll: 'enrollments', id: 'en9', data: { id: 'en9', wfId: 'w3', wfName: 'Done → invoice', kind: 'job', recId: 'j1', status: 'active', needsApp: true, path: [0], enrolledAt: ago(0.1), log: [{ ts: ago(0.1), text: 'Waiting for the Tasquill app' }] } };
  const s3 = await session(b, 'owner', { engine: { lastRun: new Date().toISOString() }, recs: [cust, job, wf3, en] });
  await s3.p.waitForTimeout(3000); await go(s3.p, '#/invoices'); t = await s3.p.textContent('#view');
  ok(/Pat Lee/.test(t) && /20,000/.test(t), 'the app created the invoice the server left for it');
  await go(s3.p, '#/tasks'); ok(/Invoice sent for Pat Lee/.test(await s3.p.textContent('#view')), 'and continued with the next step');

  // 4) Business hours only: a message outside hours waits instead of going out.
  const hrs = new Date().getHours(), closed = { from: hrs >= 2 ? '00:00' : '03:00', to: hrs >= 2 ? '01:00' : '04:00', days: [0, 1, 2, 3, 4, 5, 6] };
  const wf4 = { coll: 'workflows', id: 'w4', data: { id: 'w4', name: 'Speed to lead', active: true, hoursOnly: true, activatedAt: ago(30), createdAt: ago(30), trigger: { type: 'lead.created' }, cond: {}, filters: [], steps: [{ id: 'm', type: 'action', action: { type: 'message', channel: 'sms', body: 'Hi {{first_name}}' } }] } };
  const settings = { coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 }, wfHours: closed } };
  const s4 = await session(b, 'owner', { engine: { lastRun: new Date().toISOString() }, recs: [settings, cust, wf4] });
  await s4.p.waitForTimeout(2500); await go(s4.p, '#/home'); await s4.p.click('[data-act="newLead"]'); await s4.p.waitForTimeout(400);
  await s4.p.$eval('[name=title]', e => { e.value = 'Heat pump'; });
  await s4.p.$eval('[name=newName]', e => { e.value = 'Lou Diaz'; }); await s4.p.click('[data-save]'); await s4.p.waitForTimeout(600);
  await go(s4.p, '#/workflows'); await s4.p.click('[data-act="wfEdit"][data-id="w4"]').catch(() => {}); await s4.p.waitForTimeout(400);
  await s4.p.click('[data-act="tab"][data-t="wf"][data-v="history"]'); await s4.p.waitForTimeout(300); await s4.p.$$eval('#view details, #view [data-act]', x => x.forEach(e => { if (e.tagName === 'DETAILS') e.open = true; })); const page = await s4.p.content();
  ok(/Outside business hours — message waits until/.test(page) || (/Waiting/.test(page) && /Lou Diaz/.test(page)), 'SMS held until business hours open (' + (page.match(/Outside business hours[^<]*/) || ['no log'])[0] + ')');
  await go(s4.p, '#/tasks'); ok(!/Send SMS to Lou Diaz/.test(await s4.p.textContent('#view')), 'no SMS task created while closed');
  ok(!s3.errs.length && !s4.errs.length, 'no page errors ' + s3.errs.concat(s4.errs).join(' | '));
  await b.close();
})();
