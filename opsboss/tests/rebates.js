const { chromium } = require('playwright');
// Rebates & incentives: suggested per project (HVAC: Mass Save + HEAT Loan; solar: SMART, ConnectedSolutions with a
// battery, tax credit), status flow with dates, late rebates (alert + one follow-up task), follow-up log, amounts owed
// to Nexis, turnaround per program, timeline and daily briefing.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/rebates.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 });
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const reload = async () => { await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600); };
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const c = d.customers[0], c2 = d.customers[1];
    d.jobs.unshift({ id: 'hv', number: 'J-8001', customerId: c.id, division: 'hvac', title: 'Whole-home heat pump', techIds: [], status: 'scheduled', start: null, duration: 16, items: [{ id: 'i', name: 'Heat pump system', qty: 1, price: 24000, cost: 15000 }], checklist: [], photos: [], financing: { mode: 'heat_loan', payer: 'Mass Save HEAT Loan', release: '' } });
    d.jobs.unshift({ id: 'so', number: 'J-8002', customerId: c2.id, division: 'solar', title: 'Solar 10 kW + battery', techIds: [], status: 'scheduled', start: null, duration: 16, items: [{ id: 'a', name: 'Solar system', qty: 1, price: 40000, cost: 22000 }, { id: 'b', name: 'Battery 13.5 kWh', qty: 1, price: 12000, cost: 8000 }], checklist: [], photos: [] });
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await reload();
  // suggested rebates
  await p.evaluate(() => location.hash = '#/job/hv'); await p.waitForTimeout(300);
  await p.click('[data-act="tab"][data-v="rebates"]'); await p.waitForTimeout(200);
  await p.click('[data-act=rebateSuggest]'); await p.waitForTimeout(300);
  let d = await DB(); let hv = d.jobs.find(j => j.id === 'hv');
  ok(hv.rebates.map(r => r.program).sort().join(',') === 'heat_loan,itc,ms_hp', 'HVAC with HEAT Loan financing: Mass Save rebate, HEAT Loan and tax credit suggested');
  await p.evaluate(() => location.hash = '#/job/so'); await p.waitForTimeout(300); await p.click('[data-act=rebateSuggest]'); await p.waitForTimeout(300);
  d = await DB(); const so = d.jobs.find(j => j.id === 'so');
  ok(['smart', 'connected', 'itc'].every(k => so.rebates.some(r => r.program === k)), 'solar with battery: SMART, ConnectedSolutions and tax credit suggested');
  // a late Mass Save rebate owed to Nexis
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const r = d.jobs.find(j => j.id === 'hv').rebates.find(x => x.program === 'ms_hp'); r.status = 'applied'; r.amount = 8500; r.appliedAt = new Date(Date.now() - 75 * 864e5).toISOString().slice(0, 10); localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await reload(); await p.waitForTimeout(5000);
  await p.evaluate(() => location.hash = '#/rebates'); await p.waitForTimeout(400);
  const v = await p.textContent('#view');
  ok(/75 of ~60 days · late/.test(v) && /Owed to Nexis\$8,500/.test(v), 'late rebate shows 75 of ~60 days; $8,500 owed to Nexis');
  d = await DB(); hv = d.jobs.find(j => j.id === 'hv'); const ms = hv.rebates.find(x => x.program === 'ms_hp');
  ok(d.tasks.some(t => t.id === ms.fuTaskId && /Follow up on Mass Save heat pump rebate/.test(t.title)), 'automatic follow-up task for the late rebate');
  await p.evaluate(() => location.hash = '#/alerts'); await p.waitForTimeout(300);
  ok(/Mass Save heat pump rebate for/.test(await p.textContent('#view')), 'late rebate in alerts');
  // follow-up and payment
  await p.evaluate(() => location.hash = '#/rebates'); await p.waitForTimeout(300);
  await p.click(`[data-act=rebateFollow][data-id="${ms.id}"]`); await p.waitForTimeout(200);
  await p.fill('.modal [name=text]', 'Mass Save says check mails next week'); await p.fill('.modal [name=ref]', 'MS-77812'); await p.click('.modal [data-save]'); await p.waitForTimeout(300);
  d = await DB(); let r2 = d.jobs.find(j => j.id === 'hv').rebates.find(x => x.id === ms.id);
  ok(r2.followUps[0].text.includes('check mails') && r2.ref === 'MS-77812' && d.tasks.find(t => t.id === ms.fuTaskId).done, 'follow-up logged, reference saved, task closed');
  await p.selectOption(`[data-act-input=rebateSt][data-id="${ms.id}"]`, 'paid'); await p.waitForTimeout(300);
  d = await DB(); r2 = d.jobs.find(j => j.id === 'hv').rebates.find(x => x.id === ms.id);
  ok(r2.status === 'paid' && r2.paidAt && r2.received === 8500, 'marked paid with date and amount received');
  ok(/Received in \d{4}\$8,500/.test(await p.textContent('#view')), 'received this year updates');
  // programs editor
  await p.click('[data-act=rebatePrograms]'); await p.waitForTimeout(200);
  await p.fill('[data-rp="0"][data-f="days"]', '45'); await p.click('#rpSave'); await p.waitForTimeout(200);
  d = await DB(); ok(d.settings.rebatePrograms[0].days === 45, 'program day limit editable');
  // timeline + briefing + money hub
  await p.evaluate(id => location.hash = '#/customer/' + id, d.jobs.find(j => j.id === 'hv').customerId); await p.waitForTimeout(300);
  ok(/Mass Save heat pump rebate paid/.test(await p.textContent('.tl')), 'rebate payment on the customer timeline');
  await p.evaluate(() => location.hash = '#/money'); await p.waitForTimeout(200);
  ok(/Rebates & incentives/.test(await p.textContent('#view')), 'Money hub links to rebates');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'REBATE CHECKS FAILED' : 'REBATE CHECKS PASSED');
  await b.close();
})();
