const { chromium } = require('playwright');
// Leads → Marketing Leads, Closed Won → service deal, no marketing tasks option, brand color, Operations › Tasks, bulk actions.
// Run: serve the repo root on :8765, then `node opsboss/tests/routing.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(450); };
const getDb = p => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
const setDb = async (p, f) => { await p.evaluate(f); await p.reload(); await p.waitForTimeout(1300); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1360, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(1500);
  // ── Marketing Leads: Closed Won creates the service deal ──
  await setDb(p, () => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); d.settings.pipelines = null; d.leads.unshift({ id: 'mk1', customerId: d.customers[0].id, division: 'hvac', title: 'Heat pump inquiry', value: 12000, stage: 'warm', pipeline: 'marketing', createdAt: new Date().toISOString(), source: 'Meta' }); localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await go(p, '#/pipeline'); await p.selectOption('.hs-pipe', 'marketing'); await p.dispatchEvent('.hs-pipe', 'change'); await p.waitForTimeout(400);
  if (await p.$('[data-act=pvView][data-v=board]')) { await p.click('[data-act=pvView][data-v=board]'); await p.waitForTimeout(300); }
  ok(/Closed Won/.test(await p.textContent('#view')), 'Marketing Leads has a Closed Won stage');
  await p.selectOption('[data-act-input=pvStageSel][data-id=mk1]', 'mwon'); await p.dispatchEvent('[data-act-input=pvStageSel][data-id=mk1]', 'change'); await p.waitForTimeout(500);
  let d = await getDb(p); const deal = d.leads.find(l => l.fromLeadId === 'mk1'), mk = d.leads.find(l => l.id === 'mk1');
  ok(deal && deal.pipeline === 'hvac' && deal.stage === 'new' && deal.value === 12000 && mk.dealId === deal.id && mk.stage === 'mwon', 'Closed Won → deal in the HVAC pipeline, linked to the lead ' + JSON.stringify(deal && [deal.pipeline, deal.stage]));
  await p.reload(); await p.waitForTimeout(1300); d = await getDb(p);
  ok(d.leads.filter(l => l.fromLeadId === 'mk1').length === 1, 'deal created only once');
  // Saved pipelines (like Nexis) get the stage added, and a lead closed elsewhere gets its deal on next open.
  await setDb(p, () => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); d.settings.pipelines = [{ key: 'solar', name: 'Solar Pipeline', division: 'solar', builtin: true, stages: [['hs_a', 'Contract Signed', '', 'a'], ['won', 'Won', 'won']] }, { key: 'hvac', name: 'HVAC Pipeline', division: 'hvac', builtin: true, stages: [['hs_q', 'Qualifying', '', 'q'], ['won', 'Closed Won', 'won']] }, { key: 'marketing', name: 'Marketing Leads', builtin: true, marketing: true, division: '', stages: [['warm', 'Warm Leads'], ['qualified', 'Qualified'], ['notint', 'Not Interested']] }];
    d.leads.unshift({ id: 'mk2', customerId: d.customers[0].id, division: 'solar', title: 'Solar', value: 30000, stage: 'warm', pipeline: 'marketing', createdAt: new Date().toISOString() }); localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  d = await getDb(p); const mkp = d.settings.pipelines.find(x => x.marketing);
  ok(mkp.stages.map(s => s[0]).join(',') === 'warm,qualified,mwon,notint', 'Closed Won added before Not Interested in saved pipelines ' + mkp.stages.map(s => s[0]));
  await setDb(p, () => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); d.leads.find(l => l.id === 'mk2').stage = 'mwon'; localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  d = await getDb(p); const d2 = d.leads.find(l => l.fromLeadId === 'mk2');
  ok(d2 && d2.pipeline === 'solar' && d2.stage === 'hs_a', 'lead closed elsewhere → deal in Solar at its first stage (Contract Signed)');
  // ── No tasks for marketing leads ──
  await go(p, '#/pipelinesEdit');
  ok(await p.$('#leadRouting'), 'pipelines settings explain how leads come in');
  await p.selectOption('[data-act-input=mktTasks]', '0'); await p.dispatchEvent('[data-act-input=mktTasks]', 'change'); await p.waitForTimeout(200);
  ok((await getDb(p)).settings.noMarketingTasks === true, 'marketing lead tasks turned off');
  // ── Brand color ──
  await setDb(p, () => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); d.settings.brandColor = '#0e9f6e'; localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  ok(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() === '#0e9f6e' && document.documentElement.classList.contains('cbrand')), 'brand color drives the whole palette');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.create-btn')).backgroundColor === 'rgb(14, 159, 110)'), 'Create button uses the brand color');
  ok(await p.evaluate(() => { const b = [...document.querySelectorAll('#nav a .badge, .icon-btn .cnt, .bell-n')].filter(x => x.offsetParent); return b.length > 0 && b.every(x => getComputedStyle(x).backgroundColor === 'rgb(14, 159, 110)'); }), 'bubbles (menu counters, notifications) use the brand color');
  // ── Operations › Tasks ──
  ok(await p.evaluate(() => { const g = [...document.querySelectorAll('#nav details, #nav .nav-group, #nav [data-g]')].find(x => /Operations/.test(x.textContent)); return !!g && !!g.querySelector('a[href="#/tasks"]'); }), 'Operations group in the menu has Tasks');
  await go(p, '#/tasks');
  ok(await p.$('.tk-row2 .tk-check') && !(await p.$('.tk-row2 .tk-done')), 'task rows: one round done button');
  await p.click('.tk-row2 .tk-check'); await p.waitForTimeout(300);
  ok((await getDb(p)).tasks.some(t => t.done), 'round button completes the task');
  await p.click('.tk-row2 .tk-title'); await p.waitForTimeout(200);
  ok(await p.$('#mform [name=title]'), 'title opens the task editor'); await p.evaluate(() => { document.getElementById('modalRoot').innerHTML = ''; });
  // ── Bulk: deals and projects ──
  await go(p, '#/pipeline'); await p.selectOption('.hs-pipe', 'solar'); await p.dispatchEvent('.hs-pipe', 'change'); await p.waitForTimeout(300); await p.click('.bk-hint button'); await p.waitForTimeout(300);
  await p.click('[data-act-input=bkAll][data-k=deal]'); await p.waitForTimeout(300);
  const nd = await p.$$eval('[data-act-input=bkOne][data-k=deal]:checked', x => x.length);
  ok(nd > 0 && /selected/.test(await p.textContent('.bk-bar')), 'select all deals at once (' + nd + ')');
  await p.click('[data-act=dealBulk][data-op=owner]'); await p.waitForTimeout(200);
  const tid = await p.$eval('#mform [name=owner] option:nth-child(2)', o => o.value); await p.selectOption('#mform [name=owner]', tid); await p.click('[data-save]'); await p.waitForTimeout(400);
  d = await getDb(p); ok(d.leads.filter(l => l.owner === tid).length >= nd, 'bulk assign owner');
  await go(p, '#/jobs'); await p.click('[data-act-input=bkAll][data-k=job]'); await p.waitForTimeout(300);
  const nj = await p.$$eval('[data-act-input=bkOne][data-k=job]:checked', x => x.length);
  ok(nj > 0 && (await p.evaluate(() => location.hash)) === '#/jobs', 'select all projects without opening one (' + nj + ')');
  await p.click('[data-act=jobBulk][data-op=status]'); await p.waitForTimeout(200); await p.selectOption('#mform [name=status]', 'scheduled'); await p.click('[data-save]'); await p.waitForTimeout(400);
  ok((await getDb(p)).jobs.filter(j => j.status === 'scheduled').length >= nj, 'bulk change project status');
  await go(p, '#/customers'); await p.click('[data-act-input=cuSelAll]'); await p.waitForTimeout(300);
  d = await getDb(p); ok(new RegExp(`${d.customers.length} selected`).test(await p.textContent('#view')), 'contacts: header box selects every contact in the list (' + d.customers.length + ')');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
