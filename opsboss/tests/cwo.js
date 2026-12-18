const { chromium } = require('playwright');
// Contractor work orders: created inside Invoices, sent with a private link, accepted/signed by the contractor.
// Run: serve the repo root on :8765, then `node opsboss/tests/cwo.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };

// Signed-in owner (mocked Supabase) with one project that has photos and items.
async function cloudSession(b) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.addInitScript(({ HOME }) => {
    window.__rpc = []; window.__up = []; window.__signed = [];
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', phone: '555-0100', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'jobs', id: 'j1', data: { id: 'j1', number: 'J-2001', customerId: 'c1', division: 'roofing', title: 'Re-roof', techIds: [], status: 'scheduled', start: '2026-12-28T12:30:00Z', duration: 16, items: [{ id: 'i1', name: 'GAF Timberline HDZ shingles', qty: 28, unit: 'sq', price: 600, cost: 180 }, { id: 'i2', name: 'Ice & water shield', qty: 4, unit: 'roll', price: 120, cost: 60 }], checklist: [], photos: [], reqPhotos: [{ id: 's1', pack: 'roofing', reqId: 'front', label: 'Front elevation', path: 'jobs/j1/a.jpg', takenAt: '2026-12-01T10:00:00Z' }, { id: 's2', pack: 'roofing', reqId: 'deck', label: 'Decking', path: 'jobs/j1/b.jpg', takenAt: '2026-12-01T10:00:00Z' }], createdAt: '2026-12-01T10:00:00Z' } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', phone: '617-555-0199', email: 'pat@example.test', address: '12 Elm St', city: 'Quincy', zip: '02169', createdAt: '2026-12-01T10:00:00Z' } },
      { coll: 'techs', id: 'k1', data: { id: 'k1', name: 'Rafa Ortiz', company: 'Ortiz Roofing LLC', email: 'rafa@ortiz.test', phone: '508-555-0123', contractor: true, role: 'Subcontractor' } },
    ];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async (n, a) => { window.__rpc.push([n, a]);
        if (n === 'opsboss_claim') return { data: 'owner', error: null };
        if (n === 'opsboss_my_access') return { data: { role: 'owner', perms: null, techId: '', company: { id: HOME, name: 'Nexis Power', home: true, status: 'active' }, superadmin: false }, error: null };
        if (n === 'opsboss_portal_link') return { data: 'a'.repeat(64), error: null };
        return { data: null, error: null }; },
      from: t => ({ select: () => q(t === 'opsboss_records' ? recs : []), upsert: async rows => { (window.__ups = window.__ups || []).push(...(Array.isArray(rows) ? rows : [rows])); return { error: null }; }, delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async path => { window.__up.push(path); return { error: null }; }, remove: async () => ({ error: null }), getPublicUrl: path => ({ data: { publicUrl: 'https://cdn.test/' + path } }),
        createSignedUrls: async (paths, ttl) => { window.__signed.push(ttl); return { data: paths.map(x => ({ signedUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=#' + x })) }; } }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { HOME });
  await p.route('**/functions/v1/opsboss-connect', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ providers: { gmail: { configured: true, connected: false }, outlook: { configured: false, connected: false }, gdrive: { configured: true, connected: false } } }) }));
  await p.route('**/functions/v1/opsboss-email', r => { const body = JSON.parse(r.request().postData() || '{}'); (p.mails = p.mails || []).push(body); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body.action === 'status' ? { ok: true, configured: true, from: 'Nexis Power <team@tasquill.com>' } : { ok: true, link: 'x' }) }); });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}

(async () => {
  const b = await chromium.launch();
  /* ── 1. App: crear, editar, ver y enviar ── */
  const { p, errs } = await cloudSession(b);
  await go(p, '#/invoices');
  ok(await p.$('[data-act="tab"][data-t="invw"][data-v="cwo"]'), 'Invoices has a “Contractor work orders” tab');
  ok(await p.$('.page-head [data-act="newInvoice"]'), 'Invoices itself is unchanged (＋ Invoice still there)');
  await p.click('[data-act="tab"][data-v="cwo"]'); await p.waitForTimeout(400);
  ok(/No work orders yet/.test(await p.textContent('#view')), 'empty list explains what a work order is');
  // from the project
  await go(p, '#/job/j1');
  ok(await p.$('.cwo-jobcard [data-act="cwoNew"]'), 'project page has a “＋ Work order” button');
  await p.click('.cwo-jobcard [data-act="cwoNew"]'); await p.waitForTimeout(900);
  ok(/^#\/cwo\//.test(await p.evaluate(() => location.hash)), 'opens the new work order');
  const v = await p.textContent('#view');
  ok(/WO-1001/.test(v) && /Re-roof — Pat Lee/.test(await p.inputValue('[data-k="title"]')), 'number and title prefilled from the project');
  ok(await p.inputValue('[data-k="trade"]') === 'Roofing' && await p.inputValue('[data-k="start"]') === '2026-12-28', 'trade and start date prefilled');
  const lis = (await p.$$eval('[data-act-input="cwoLi"]', a => a.map(x => x.value))).join(' | ');
  ok(/Magnet sweep/.test(lis) && /certificate of insurance/i.test(lis), 'roofing close-out list and requirements prefilled');
  // contractor from the team
  await p.selectOption('[data-act-input="cwoWho"]', 'k1'); await p.waitForTimeout(500);
  ok(await p.inputValue('[data-k="contractor.company"]') === 'Ortiz Roofing LLC' && await p.inputValue('[data-k="contractor.email"]') === 'rafa@ortiz.test', 'picking a subcontractor fills company, email and phone');
  // send blocked until scope and pay exist
  await p.click('[data-act="cwoSend"]'); await p.waitForTimeout(400);
  const miss = await p.textContent('.modal');
  ok(/scope of work/.test(miss) && /pay/.test(miss), 'cannot send without scope and pay');
  await p.click('.modal [data-dismiss]'); await p.waitForTimeout(200);
  await p.fill('[data-k="scope"]', 'Tear off 2 layers, replace bad decking, install GAF system per manufacturer specs.'); await p.dispatchEvent('[data-k="scope"]', 'change');
  await p.fill('#add-tasks', 'Protect landscaping with tarps'); await p.click('[data-act="cwoLiAdd"][data-k="tasks"]'); await p.waitForTimeout(300);
  ok(await p.$('[data-act-input="cwoLi"][data-k="tasks"]'), 'task added to the checklist');
  await p.fill('[data-act-input="cwoPay"][data-f="qty"]', '28'); await p.dispatchEvent('[data-act-input="cwoPay"][data-f="qty"]', 'change'); await p.waitForTimeout(200);
  await p.fill('[data-act-input="cwoPay"][data-f="unit"]', 'sq'); await p.dispatchEvent('[data-act-input="cwoPay"][data-f="unit"]', 'change');
  await p.fill('[data-act-input="cwoPay"][data-f="rate"]', '95'); await p.dispatchEvent('[data-act-input="cwoPay"][data-f="rate"]', 'change'); await p.waitForTimeout(300);
  await p.click('[data-act="cwoPayAdd"]'); await p.waitForTimeout(200);
  await p.fill('[data-act-input="cwoPay"][data-i="1"][data-f="desc"]', 'Decking replacement (per sheet)'); await p.dispatchEvent('[data-act-input="cwoPay"][data-i="1"][data-f="desc"]', 'change');
  await p.fill('[data-act-input="cwoPay"][data-i="1"][data-f="qty"]', '4'); await p.dispatchEvent('[data-act-input="cwoPay"][data-i="1"][data-f="qty"]', 'change'); await p.waitForTimeout(200);
  await p.fill('[data-act-input="cwoPay"][data-i="1"][data-f="rate"]', '45'); await p.dispatchEvent('[data-act-input="cwoPay"][data-i="1"][data-f="rate"]', 'change'); await p.waitForTimeout(300);
  ok(/\$2,840\.00/.test(await p.textContent('.calc-out')), 'pay total = 28 sq × $95 + 4 × $45 = $2,840');
  ok(/internal only/.test(await p.textContent('#view')), 'share of project price shown as internal only');
  // materials from the project
  await p.click('[data-act="cwoMatImport"]'); await p.waitForTimeout(300);
  ok(await p.inputValue('[data-act-input="cwoMat"][data-i="0"][data-f="name"]') === 'GAF Timberline HDZ shingles', 'materials imported from the project');
  await p.selectOption('[data-act-input="cwoMat"][data-i="1"][data-f="by"]', 'contractor'); await p.waitForTimeout(200);
  // photos
  ok((await p.$$('#cwoPick .cwo-ph')).length === 2, 'project photos are offered to include');
  await p.click('#cwoPick .cwo-ph[data-p="s1"]'); await p.waitForTimeout(200);
  ok(await p.$('#cwoPick .cwo-ph.on[data-p="s1"]') && !(await p.$('#cwoPick .cwo-ph.on[data-p="s2"]')), 'photo selected with one tap');
  await p.fill('[data-k="access"]', 'Lockbox on side door: 4417. Dog in backyard.'); await p.dispatchEvent('[data-k="access"]', 'change');
  // contractor view (no customer price, no margins)
  await p.click('[data-act="cwoPreview"]'); await p.waitForTimeout(800);
  const pv = await p.textContent('.cwo-prev');
  ok(/Tear off 2 layers/.test(pv) && /Protect landscaping/.test(pv) && /\$2,840\.00/.test(pv) && /Lockbox/.test(pv) && /Front elevation/.test(pv), 'contractor view shows scope, tasks, pay, access and the chosen photo');
  ok(/Contractor/.test(pv) && /Ortiz Roofing LLC/.test(pv) && /12 Elm St, Quincy/.test(pv), 'contractor view shows contractor and job site');
  ok(!/\$600|\$120|16,800|Project price|margin/i.test(pv) && !/>Decking</.test(await p.innerHTML('.cwo-prev')), 'contractor never sees customer prices, costs or margins (or unchosen photos)');
  ok(!/617-555-0199/.test(pv), 'homeowner phone stays private unless added');
  await p.click('.modal [data-dismiss]'); await p.waitForTimeout(200);
  // send
  await p.click('[data-act="cwoSend"]'); await p.waitForTimeout(1500);
  const sm = await p.$('.modal'); const smt = sm ? await sm.textContent() : '';
  ok(/contractor\.html\?t=a{64}/.test(await p.inputValue('.modal input[readonly]')), 'send creates the private contractor link');
  ok(/90 days/.test(smt) && await p.$('.modal a[href^="sms:"]'), 'share modal: link lasts 90 days, Text it button');
  const w = await p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /opsboss/.test(k) && localStorage.getItem(k).includes('"cwos"')) || '{}') || '{}'));
  const sent = await p.evaluate(() => window.__ups.filter(r => r.coll === 'cwos').pop());
  ok(sent && sent.data.status === 'sent' && sent.data.pub && sent.data.pub.pay.total === 2840, 'work order saved as sent with the contractor snapshot');
  ok(sent && !JSON.stringify(sent.data.pub).match(/"price"|"cost"|internal/) && sent.data.pub.photos.length === 1, 'snapshot has no prices/costs/internal notes and only the chosen photo');
  ok(await p.evaluate(() => window.__signed.includes(90 * 86400)), 'photo links are signed for 90 days');
  const po = await p.evaluate(() => window.__ups.filter(r => r.coll === 'pos').pop());
  ok(po && po.data.category === 'Subcontract' && po.data.amount === 2840 && po.data.projectId === 'j1' && po.data.cwoId, 'a Subcontract purchase order is created so the cost counts in the project');
  await p.click('#cwoMail'); await p.waitForTimeout(1200);
  const mail = (p.mails || []).find(m => m.action === 'send_cwo');
  ok(mail && mail.to === 'rafa@ortiz.test' && /contractor\.html$/.test(mail.base), 'emailed to the contractor (branded email)');
  ok(/Emailed to rafa@ortiz\.test/.test(await p.textContent('#view')), 'activity log records the email');
  await go(p, '#/invoices');
  ok(/WO-1001/.test(await p.textContent('#view')) && /Sent/.test(await p.textContent('#view')), 'list shows the work order as Sent');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await p.close();

  /* ── 2. Página del contratista ── */
  const c = await b.newPage({ viewport: { width: 390, height: 844 } });
  const cerr = []; c.on('pageerror', e => cerr.push(e.message));
  await c.addInitScript(() => {
    const st = { status: 'viewed' }; window.__calls = [];
    const wo = () => ({ number: 'WO-1001', title: 'Re-roof — Pat Lee', trade: 'Roofing', contractor: { name: 'Rafa Ortiz', company: 'Ortiz Roofing LLC' }, site: { address: '12 Elm St', city: 'Quincy' }, start: '2026-12-28', startTime: '07:30', scope: 'Tear off 2 layers', tasks: ['Protect landscaping'], materials: [{ name: 'Shingles', qty: 28, unit: 'sq', by: 'company' }], photos: [], pay: { lines: [{ desc: 'Labor', qty: 28, unit: 'sq', rate: 95 }], total: 2660, retainage: 10, terms: 'Net 15' }, deliverables: ['After photos'], terms: 'Terms here', ...st });
    const client = { rpc: async (n, a) => { window.__calls.push([n, a]);
      if (n === 'opsboss_cwo_get') return { data: { company: { name: 'Nexis Power', phone: '555-0100' }, wo: wo() }, error: null };
      if (n === 'opsboss_cwo_respond') { if (a.p_action === 'accept') { st.status = 'accepted'; st.signedBy = a.p_name; } if (a.p_action === 'start') st.status = 'in_progress'; if (a.p_action === 'complete') st.status = 'completed'; return { data: { ok: true }, error: null }; }
      return { data: null, error: null }; } };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  });
  await c.goto('http://localhost:8765/opsboss/contractor.html?t=' + 'b'.repeat(64)); await c.waitForTimeout(1200);
  const ct = await c.textContent('body');
  ok(/WO-1001/.test(ct) && /Tear off 2 layers/.test(ct) && /\$2,660\.00/.test(ct) && /10% retainage/.test(ct), 'contractor page shows the work order, pay and retainage');
  ok(await c.$('#acceptBtn') && await c.$('#declineBtn'), 'accept and decline buttons');
  const sw = await c.evaluate(() => document.documentElement.scrollWidth);
  ok(sw <= 392, 'fits a phone screen (no sideways scroll) ' + sw);
  await c.fill('#sname', 'Rafa Ortiz'); await c.click('#acceptBtn'); await c.waitForTimeout(300);
  ok(/sign in the box/.test(await c.textContent('#aerr')), 'signature required before accepting');
  const box = await (await c.$('#sig')).boundingBox();
  await c.mouse.move(box.x + 30, box.y + 60); await c.mouse.down(); await c.mouse.move(box.x + 160, box.y + 90, { steps: 8 }); await c.mouse.move(box.x + 260, box.y + 50, { steps: 8 }); await c.mouse.up();
  await c.click('#acceptBtn'); await c.waitForTimeout(300);
  ok(/Check the box/.test(await c.textContent('#aerr')), 'must tick “I accept” box');
  await c.check('#agree'); await c.click('#acceptBtn'); await c.waitForTimeout(800);
  const acc = await c.evaluate(() => window.__calls.find(x => x[1] && x[1].p_action === 'accept'));
  ok(acc && acc[1].p_name === 'Rafa Ortiz' && /^data:image\/png;base64,/.test(acc[1].p_signature), 'accept sends name and PNG signature');
  ok(/You accepted this work order/.test(await c.textContent('body')) && await c.$('#startBtn'), 'after accepting: Start work');
  await c.click('#startBtn'); await c.waitForTimeout(800);
  await c.click('#doneBtn'); await c.waitForTimeout(300);
  ok(/short note/.test(await c.textContent('#aerr')), 'completion needs a note');
  await c.fill('#cnote', 'Roof done, yard swept, photos sent.'); await c.click('#doneBtn'); await c.waitForTimeout(800);
  ok(/Work reported complete/.test(await c.textContent('body')), 'contractor reports the work complete');
  ok(cerr.length === 0, 'contractor page: no page errors ' + cerr.join(' | '));
  // bad link
  await c.goto('http://localhost:8765/opsboss/contractor.html?t=nope'); await c.waitForTimeout(600);
  ok(/Invalid link/.test(await c.textContent('body')), 'bad link → Invalid link');
  await b.close();
})();
