const { chromium } = require('playwright');
// Photo packages per project (site survey / solar / HVAC), commission payments (date, method, reference, summary by
// rep) and commission plans: solar by EPC over the rep's baseline minus adders, HVAC by percentage. Demo mode. The sales-rep view ("My commissions") is covered in roles.js.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/commissions-photos.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 });
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1'));
    const t = d.techs[0], c = d.customers[0];
    d.jobs.unshift({ id: 'pj1', number: 'J-9001', customerId: c.id, division: 'solar', title: 'Solar 10 kW', techIds: [t.id], status: 'scheduled', start: new Date(Date.now() + 864e5).toISOString(), duration: 8, items: [{ id: 'i1', name: 'System', qty: 1, price: 30000, cost: 18000 }], checklist: [], photos: [], reqPhotos: [{ id: 'old1', reqId: 'x', label: 'Old photo', takenAt: new Date().toISOString(), data: '' }] });
    d.comp = d.comp || []; d.comp.push({ id: 'pj1', labor: {}, commissions: [{ id: 'k1', rep: 'Ann Rep', amount: 1500, status: 'approved', ruleName: 'Std', ruleFrom: '2026-01-01', payWhen: 'signed', approvedAt: new Date().toISOString() }, { id: 'k2', rep: 'Ann Rep', amount: 700, status: 'paid', paidAt: '2026-11-15', ruleName: 'Std', ruleFrom: '2026-01-01', payWhen: 'signed' }] });
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  // Photo packages
  await p.evaluate(() => location.hash = '#/photos/pj1'); await p.waitForTimeout(400);
  const tabs = await p.$$eval('[data-act=photoPack]', e => e.map(x => x.dataset.v));
  ok(['survey', 'solar', 'hvac'].every(k => tabs.includes(k)), `photo packages offered: ${tabs.join(', ')}`);
  ok(/Solar install Photo|Download Solar install PDF/.test(await p.textContent('#view')), 'solar project opens on the Solar install package');
  await p.click('[data-act=photoPack][data-v=survey]'); await p.waitForTimeout(300);
  ok(/Main electrical panel/.test(await p.textContent('#view')), 'site survey checklist shown');
  const inp = await p.$('[data-act-input=reqPhoto][data-pack=survey]');
  await inp.setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: PNG }); await p.waitForSelector('.pe-save'); await p.click('.pe-save'); await p.waitForTimeout(1500);
  let d = await DB(); let j = d.jobs.find(x => x.id === 'pj1');
  ok(j.reqPhotos.some(s => s.pack === 'survey' && s.label === 'Front of house (address visible)'), 'photo saved to the project in the Site survey package');
  await p.click('[data-act=photoPack][data-v=hvac]'); await p.waitForTimeout(300);
  ok(!(await p.$$('img[data-photo]')).length || !/Front of house/.test(await p.textContent('#view')), 'HVAC package does not show site survey photos');
  await p.click('[data-act=photoPack][data-v=survey]'); await p.waitForTimeout(300);
  ok(/1\/\d+/.test(await p.textContent('[data-act=photoPack][data-v=survey]')), 'survey tab counts its photos');
  await p.evaluate(() => location.hash = '#/wo/pj1'); await p.waitForTimeout(400);
  ok(/Site survey · 1 photo/.test(await p.textContent('#view')), 'work order shows photos by package');
  // Commissions
  await p.evaluate(() => location.hash = '#/commissions'); await p.waitForTimeout(400);
  const v = await p.textContent('#view');
  ok(/By sales rep/.test(v) && /Ann Rep/.test(v) && /\$1,500\.00/.test(v) && /\$700\.00/.test(v), 'summary by rep: earned, paid and owed');
  await p.click('[data-act=commPaid][data-c=k1]'); await p.waitForTimeout(300);
  ok(await p.$('.modal [name=payMethod]'), 'mark paid asks for date, method and reference');
  await p.selectOption('.modal [name=payMethod]', 'Check'); await p.fill('.modal [name=payRef]', '#1042'); await p.fill('.modal [name=paidAt]', '2026-12-01');
  await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  d = await DB(); let c = d.comp.find(x => x.id === 'pj1').commissions.find(x => x.id === 'k1');
  ok(c.status === 'paid' && c.payMethod === 'Check' && c.payRef === '#1042' && c.paidAt === '2026-12-01', 'commission marked paid with date, method and reference');
  ok(/Check · #1042/.test(await p.textContent('#view')), 'payment details shown in the list');
  // Solar commission by EPC (same numbers as a real HubSpot deal: 20,010 W sold at 4.02, $2,500 tree removal adder)
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1'));
    d.techs.push({ id: 'repA', name: 'Ann Rep', role: 'Sales', division: 'solar', color: '#333', email: '' });
    d.settings.commRules = [{ id: 'rs', name: 'Solar — EPC over rep baseline', division: 'solar', basis: 'epc', epc: 3.3, companyPct: 30, rate: 0, flat: 0, payWhen: 'signed', from: '2020-01-01', to: '' }, { id: 'rh', name: 'HVAC — % of contract', division: 'hvac', basis: 'contract', rate: 8, flat: 0, payWhen: 'signed', from: '2020-01-01', to: '' }];
    const c = d.customers[1];
    d.jobs.unshift({ id: 'sj', number: 'J-9100', customerId: c.id, division: 'solar', title: 'Solar 20 kW', techIds: [], status: 'scheduled', start: null, duration: 8, specs: { dcKw: 20.01 }, items: [{ id: 'a', name: 'Solar system', qty: 1, price: 80440, cost: 40000 }, { id: 'b', name: 'Tree removal', qty: 1, price: 2500, cost: 2500, group: 'adders' }], checklist: [], photos: [] });
    d.jobs.unshift({ id: 'hj', number: 'J-9101', customerId: c.id, division: 'hvac', title: 'Heat pump', techIds: [], status: 'scheduled', start: null, duration: 8, items: [{ id: 'h', name: 'Heat pump system', qty: 1, price: 10000, cost: 6000 }], checklist: [], photos: [] });
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const sim = async (id, fill) => { await p.evaluate(id => location.hash = '#/job/' + id, id); await p.waitForTimeout(300); await p.click('[data-act="tab"][data-v="financials"]'); await p.waitForTimeout(200); await p.click('[data-act="commSim"]'); await p.waitForTimeout(200); await p.fill('#cmRep', 'Ann Rep'); await p.dispatchEvent('#cmRep', 'input'); await p.waitForTimeout(150); if (fill) await fill(); await p.waitForTimeout(150); const v = await p.textContent('#cmOut .kpi .v'); await p.keyboard.press('Escape'); await p.waitForTimeout(150); return v; };
  let amt = await sim('sj', async () => { await p.fill('[data-cm=soldEpc]', '4.02'); await p.dispatchEvent('[data-cm=soldEpc]', 'input'); });
  ok(amt === '$11,907.20', `solar, new rep (3.30 baseline): (4.02 − 3.30) × 20,010 W − $2,500 adders = ${amt}`);
  await p.evaluate(() => location.hash = '#/commissions'); await p.waitForTimeout(300);
  ok(/Sales rep plans/.test(await p.textContent('#view')), 'commissions page has sales rep plans');
  await p.selectOption('[data-act-input=repTier][data-k=repA]', 'elite'); await p.waitForTimeout(200);
  amt = await sim('sj');
  ok(amt === '$17,910.20', `solar, Elite rep (3.00 baseline) = ${amt}`);
  amt = await sim('sj', async () => { await p.check('[data-cm=companyLead]'); });
  ok(amt === '$3,623.06', `company-generated lead: 30% of the EPC commission minus adders = ${amt}`);
  amt = await sim('hj');
  ok(amt === '$800.00', `HVAC default 8% of $10,000 = ${amt}`);
  await p.evaluate(() => location.hash = '#/commissions'); await p.waitForTimeout(300);
  await p.fill('[data-act-input=repPlan][data-k=repA][data-f=pct]', '10'); await p.dispatchEvent('[data-act-input=repPlan][data-k=repA][data-f=pct]', 'change'); await p.waitForTimeout(200);
  amt = await sim('hj');
  ok(amt === '$1,000.00', `HVAC with the rep’s own rate (10%) = ${amt}`);
  d = await DB(); ok(d.settings.repPlans && d.settings.repPlans.repA && d.settings.repPlans.repA.epc === 3 && d.settings.repPlans.repA.pct === 10, 'rep plan saved (baseline and HVAC %)');
  await p.evaluate(() => location.hash = '#/mycomm'); await p.waitForTimeout(300);
  ok(/isn’t available/.test(await p.textContent('#view')), 'My commissions is only for signed-in reps');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'COMMISSION/PHOTO CHECKS FAILED' : 'COMMISSION/PHOTO CHECKS PASSED');
  await b.close();
})();
