const { chromium } = require('playwright');
// Today: one daily list (urgent first) with owner, due date and inline actions; filters; older tasks paginated;
// log a call and book a visit without retyping; project header with one main action, what's missing and the blocker.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/today.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1360, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  // fixtures: a fresh lead, a blocked project, a low-margin project and 60 old imported tasks
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const c = d.customers[0], c2 = d.customers[1], ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    d.leads.unshift({ id: 'tl1', customerId: c.id, title: 'Heat pump quote', stage: 'new', pipeline: 'hvac', division: 'hvac', value: 18000, source: 'Facebook', createdAt: new Date(Date.now() - 5 * 36e5).toISOString(), history: [] });
    d.jobs.unshift({ id: 'tj1', number: 'J-7001', customerId: c2.id, division: 'solar', title: 'Solar 8 kW', techIds: [], status: 'unscheduled', start: null, duration: 16, items: [{ id: 'a', name: 'Solar system', qty: 1, price: 30000, cost: 29000 }], checklist: [], photos: [], blockers: [{ id: 'b1', reason: 'Waiting on HOA approval', owner: 'Maria', followUp: ago(1), createdAt: new Date().toISOString() }] });
    for (let i = 0; i < 60; i++) d.tasks.push({ id: 'old' + i, title: 'HubSpot task ' + i, due: ago(40 + i), done: false, assignee: '', customerId: c.id, link: null, createdAt: new Date().toISOString() });
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(700);
  // Today
  const t0 = Date.now(); await p.evaluate(() => location.hash = '#/home'); await p.waitForSelector('.td-row'); const ms = Date.now() - t0;
  ok(/Home/.test(await p.textContent('#nav > a:nth-child(1)')) && /Inbox/.test(await p.textContent('#nav .nav-g summary')), 'menu starts with Home; Inbox is a collapsible group');
  const first = await p.textContent('.td-group .td-row');
  ok(/Overdue & urgent/.test(await p.textContent('.td-group .card-h')), 'urgent section comes first');
  const leadRow = await p.$('.td-row[data-td="lnew:tl1"]');
  ok(leadRow && /New lead/.test(await leadRow.textContent()) && /Not contacted yet · waiting 5 h/.test(await leadRow.textContent()), 'new lead shows as not contacted, with waiting time');
  const blk = await p.textContent('.td-row[data-td="blk:tj1:b1"]');
  ok(/Waiting on HOA approval/.test(blk) && /resolves: Maria/.test(blk) && /follow up/.test(blk), 'blocked project: reason, who resolves it, follow-up date');
  ok(await p.$('.td-row[data-td="mrg:tj1"]'), 'low-margin project listed for direction');
  ok(!(await p.$('.td-row[data-td^="task:old"]')), 'old imported tasks are not in the daily list');
  // log call + book visit, no retyping
  await p.click('.td-row[data-td="lnew:tl1"] [data-act=tdLog]'); await p.waitForTimeout(200);
  ok(/Log call/.test(await p.textContent('.modal h2')) && /Heat pump quote/.test(await p.textContent('.modal')), 'log call opens with the customer’s data');
  await p.selectOption('.modal [name=outcome]', 'Reached — interested'); await p.selectOption('.modal [name=next]', 'visit');
  await p.fill('.modal [name=date]', new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10)); await p.fill('.modal [name=note]', 'Wants 2 zones');
  await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  let d = await DB(); const l = d.leads.find(x => x.id === 'tl1');
  ok(/^Call · Reached — interested — Wants 2 zones/.test(l.history.find(h => /^Call/.test(h.text)).text) && d.appts.some(a => a.leadId === 'tl1' && a.status === 'booked'), 'call logged and visit booked');
  ok(!(await p.$('.td-row[data-td="lnew:tl1"]')), 'lead leaves “not contacted”');
  await p.click('[data-act=tdTab][data-v=week]'); await p.waitForTimeout(200);
  ok(await p.$('.td-row[data-td^="appt:"]'), 'the new visit shows in the next 7 days');
  // filters
  await p.selectOption('[data-act-input=tdDiv]', 'hvac'); await p.waitForTimeout(200);
  ok(!(await p.$('.td-row[data-td="blk:tj1:b1"]')), 'service filter hides solar items');
  await p.selectOption('[data-act-input=tdDiv]', 'all'); await p.waitForTimeout(200);
  await p.selectOption('[data-act-input=tdOwner]', 'Maria'); await p.waitForTimeout(200);
  ok((await p.$$('.td-row')).length >= 1 && (await p.$$eval('.td-row .td-meta', e => e.every(x => /Maria/.test(x.textContent)))), 'owner filter');
  await p.selectOption('[data-act-input=tdOwner]', ''); await p.waitForTimeout(200);
  // KPI drill-down
  await p.click('[data-act=tdKind][data-v=mrg]'); await p.waitForTimeout(200);
  ok((await p.$$eval('.td-row', e => e.every(x => x.dataset.td.startsWith('mrg:')))), 'margin KPI opens the projects behind the number');
  await p.click('.td-row[data-td="mrg:tj1"] [data-act=tdFin]'); await p.waitForTimeout(300);
  ok(/#\/job\/tj1/.test(await p.evaluate(() => location.hash)) && /Financials/.test(await p.textContent('.tabs .on')), 'from the margin item straight to the project costs');
  // older tasks, paginated
  await p.evaluate(() => location.hash = '#/home'); await p.waitForTimeout(300);
  await p.click('[data-act=tdKind][data-v=mrg]'); await p.waitForTimeout(150);
  await p.click('[data-act=tdTab][data-v=older]'); await p.waitForTimeout(200);
  ok((await p.$$('.td-row')).length === 25 && await p.$('[data-act=tdMore]'), 'older tasks: 25 at a time');
  await p.click('[data-act=tdMore]'); await p.waitForTimeout(200);
  ok((await p.$$('.td-row')).length === 50, 'show more loads the next 25');
  await p.click('.td-row [data-act=tdTaskDone]'); await p.waitForTimeout(300);
  d = await DB(); ok(d.tasks.filter(t => /^old/.test(t.id) && t.done).length === 1, 'task completed from Today');
  // project header
  await p.evaluate(() => location.hash = '#/job/tj1'); await p.waitForTimeout(300);
  await p.click('[data-act=tab][data-v=overview]'); await p.waitForTimeout(300);
  const hdr = await p.textContent('.proj-do');
  ok(/Resolve: Waiting on HOA approval/.test(hdr) && /Missing:/.test(hdr) && /Install date/.test(hdr), 'project header: main action is the blocker, and what is missing');
  ok(/Sales:/.test(await p.textContent('#view')) && /Ops:/.test(await p.textContent('#view')) && /Finance:/.test(await p.textContent('#view')), 'sales, ops and finance status shown separately, in words');
  await p.click('.proj-do-main [data-act=resolveBlocker]'); await p.waitForTimeout(300);
  ok(/Schedule install/.test(await p.textContent('.proj-do')), 'after resolving, the main action becomes Schedule install');
  // phone
  await p.setViewportSize({ width: 390, height: 800 }); await p.evaluate(() => location.hash = '#/home'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Today fits a phone');
  ok(ms < 3000, `Today renders in ${ms} ms`);
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'TODAY CHECKS FAILED' : 'TODAY CHECKS PASSED');
  await b.close();
})();
