const { chromium } = require('playwright');
// Proposal email + customer agreement: email modal (demo falls back to the email app), agreement built from the
// proposal with MA terms, and the portal flow "Sign Agreement" → contract → signature → signed copy.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/agreement.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  // Pricing: HIC number for the agreement
  await p.evaluate(() => location.hash = '#/quote'); await p.waitForTimeout(250);
  await p.click('[data-act=qbTab][data-t=pricing]'); await p.waitForTimeout(200);
  ok(/Customer agreement/.test(await p.textContent('#view')) && /Your right to cancel/.test(await p.inputValue('[data-k=terms]')), 'agreement terms editable in Pricing');
  await p.fill('[data-act-input=agrSet][data-k=hic]', '198765'); await p.dispatchEvent('[data-act-input=agrSet][data-k=hic]', 'change'); await p.waitForTimeout(100);
  await p.click('[data-act=qbTab][data-t=build]'); await p.waitForTimeout(200);
  // Build and save a solar + roof proposal
  await p.click('[data-act=qbSvc][data-k=roofing]'); await p.waitForTimeout(200); await p.fill('[data-q="roofing.sq"]', '24'); await p.waitForTimeout(100);
  const d0 = await DB(), cust = d0.customers.find(c => c.email) || d0.customers[0];
  await p.$eval('[data-q=customerId]', (s, v) => { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, cust.id); await p.waitForTimeout(200);
  await p.click('[data-act=qbSave]'); await p.waitForTimeout(400);
  let e = (await DB()).estimates.find(x => x.proposal);
  const ag = e.proposal.pub.agreement;
  ok(ag && ag.sections.length >= 8 && ag.hic === '198765', 'proposal carries its agreement with the HIC number');
  ok(ag.sections.some(([t, x]) => /right to cancel/i.test(t) && /three \(3\) business days/.test(x)) && !JSON.stringify(ag).includes('{total}'), 'right-to-cancel clause and placeholders filled in');
  ok(JSON.stringify(ag).includes(e.number), 'agreement references the proposal number');
  // Proposal page buttons
  let v = await p.textContent('#view');
  ok(/Email to customer/.test(v) && /Agreement/.test(v), 'proposal page has Email and Agreement buttons');
  // Agreement view
  await p.click(`a[href="#/agreement/${e.id}"]`); await p.waitForTimeout(300);
  v = await p.textContent('#view');
  ok(/Home Improvement Agreement/.test(v) && /MA HIC Reg\. #198765/.test(v) && /Contract price/.test(v) && /Waiting for signature/.test(v), 'agreement view shows parties, price and status');
  ok(/Deposit due at signing/.test(v) && /Balance due at substantial completion/.test(v), 'agreement has the payment schedule');
  // Email modal (demo → email app)
  await p.click('[data-act=propEmail]'); await p.waitForTimeout(300);
  ok((await p.inputValue('.modal [name=to]')) === (cust.email || ''), 'email prefilled with the customer address');
  ok(/proposal/i.test(await p.inputValue('.modal [name=subject]')) && /sign your agreement/.test(await p.inputValue('.modal [name=message]')), 'subject and friendly message prefilled');
  await p.fill('.modal [name=to]', 'test.customer@example.com');
  await p.click('.modal [data-save]'); await p.waitForTimeout(500);
  e = (await DB()).estimates.find(x => x.id === e.id);
  ok(e.status === 'sent' && e.emails && e.emails[0].to === 'test.customer@example.com', 'sending marks the proposal sent and logs the email');
  // Estimate page
  await p.evaluate(id => location.hash = '#/estimate/' + id, e.id); await p.waitForTimeout(300);
  ok(await p.$('[data-act=propEmail]') && await p.$(`a[href="#/agreement/${e.id}"]`), 'estimate page has Email proposal and Agreement');

  // ── Customer portal (server mocked) ──
  const d = await DB(), c = d.customers.find(x => x.id === e.customerId), s = d.settings;
  const state = { status: 'sent' };
  const payload = () => ({ kind: 'estimate', company: { name: s.company, phone: s.phone, email: s.email, address: s.address, license: s.license, terms: s.terms, apr: s.apr, term: s.term }, customer: c,
    depositToken: state.status === 'approved' ? 'b'.repeat(64) : null,
    record: { number: e.number, title: e.title, division: e.division, status: state.status, createdAt: e.createdAt, validUntil: e.validUntil, notes: e.notes, deposit: e.deposit, selected: state.status === 'approved' ? 0 : null, signedBy: state.name, signedAt: state.at,
      proposal: e.proposal.pub, options: e.options.map(o => ({ name: o.name, items: o.items.map(i => ({ name: i.name, qty: i.qty, price: i.price })) })) } });
  const q = await b.newPage({ viewport: { width: 390, height: 844 } }); q.on('pageerror', x => errs.push('portal: ' + x.message)); q.on('dialog', x => x.accept());
  await q.exposeFunction('__rpc', (name, args) => { if (name === 'opsboss_portal_get') return payload(); if (name === 'opsboss_portal_approve') { state.status = 'approved'; state.name = args.p_name; state.at = new Date().toISOString(); state.sig = args.p_signature; return { ok: true }; } return {}; });
  await q.route('**/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.supabase={createClient:()=>({rpc:async(n,a)=>({data:await window.__rpc(n,a)})})};` }));
  await q.route('**/config.js*', r => r.fulfill({ contentType: 'text/javascript', body: `window.OPSBOSS_CONFIG={url:'https://x.supabase.co',key:'k'};` }));
  await q.goto('http://localhost:8765/opsboss/portal.html?t=' + 'a'.repeat(64)); await q.waitForTimeout(700);
  ok(/Ready to move forward\?/.test(await q.textContent('body')) && await q.$('#toAgree'), 'proposal ends with a Sign Agreement button');
  ok(!(await q.$('#sig')), 'no signature pad until the agreement is opened');
  await q.click('#toAgree'); await q.waitForTimeout(300);
  let t = await q.textContent('body');
  ok(/Home Improvement Agreement/.test(t) && /NOTICE OF RIGHT TO CANCEL/.test(t) && /198765/.test(t), 'agreement opens with the contract terms');
  const w = await q.evaluate(() => document.documentElement.scrollWidth); ok(w <= 392, `agreement fits a phone (${w})`);
  if (process.env.SHOT) { await q.setViewportSize({ width: 1100, height: 900 }); await q.screenshot({ path: process.env.SHOT + '/agr.png', fullPage: true }); await q.setViewportSize({ width: 390, height: 844 }); }
  await q.click('#approveBtn'); await q.waitForTimeout(150);
  ok(/sign in the box|full name/i.test(await q.textContent('#aerr')), 'requires a signature');
  const box = await (await q.$('#sig')).boundingBox();
  await q.mouse.move(box.x + 30, box.y + 60); await q.mouse.down(); await q.mouse.move(box.x + 140, box.y + 90, { steps: 8 }); await q.mouse.move(box.x + 230, box.y + 50, { steps: 8 }); await q.mouse.up();
  await q.click('#approveBtn'); await q.waitForTimeout(150);
  ok(/accept the terms/.test(await q.textContent('#aerr')), 'requires accepting the terms');
  await q.check('#agree'); await q.click('#approveBtn'); await q.waitForTimeout(700);
  ok(state.status === 'approved' && /^data:image\/png;base64,/.test(state.sig || ''), 'signature sent to the server');
  t = await q.textContent('body');
  if (process.env.SHOT) await q.screenshot({ path: process.env.SHOT + '/agr_signed.png', fullPage: true });
  ok(/Agreement signed!/.test(t) && /Signed electronically/.test(t) && /Pay deposit/.test(t), 'signed copy shown with deposit button');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
