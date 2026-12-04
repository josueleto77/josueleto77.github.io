const { chromium } = require('playwright');
// Deal record page (HubSpot-style, simpler): open from the board / panel / table, summary + actions, About fields,
// stage bar, next step, activity composer (note, call, task), associated contact, tasks, estimates and projects.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/deal.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(800);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  await p.evaluate(() => location.hash = '#/pipeline'); await p.waitForTimeout(400);
  const id = await p.$eval('.kcard', e => e.dataset.lead);
  // name opens the record; the rest of the card opens the preview
  await p.click(`.kcard[data-lead="${id}"] .kc-name a`); await p.waitForTimeout(400);
  ok((await p.evaluate(() => location.hash)) === '#/deal/' + id, 'clicking the deal name opens its record');
  const v = await p.textContent('#view');
  ok(await p.$('.deal-grid') && /About this deal/.test(v) && /Recent activity/.test(v) && /Contact/.test(v) && /Open tasks/.test(v), 'record shows summary, about, activity and associated boxes');
  ok((await p.$$('.deal-act')).length === 5, 'quick actions: note, call, text, email, task');
  ok(await p.$('.dsb .dsb-step.cur'), 'stage bar highlights the current stage');
  // log a note and a call
  await p.click('.deal-act[data-k=note]'); await p.waitForTimeout(200);
  ok(/Activity/.test(await p.textContent('.tabs .on')), 'an action opens the Activity tab with the composer');
  await p.fill('#dealForm textarea', 'Customer wants to add a battery'); await p.click('#dealForm button.primary'); await p.waitForTimeout(300);
  ok(/Customer wants to add a battery/.test(await p.textContent('.tl')), 'note appears in the activity');
  await p.click('.deal-ktabs [data-k=call]'); await p.waitForTimeout(150);
  await p.fill('#dealForm textarea', 'Left voicemail'); await p.click('#dealForm button.primary'); await p.waitForTimeout(300);
  let d = await DB(); let l = d.leads.find(x => x.id === id);
  ok(l.history[0].text === 'Call · Left voicemail' && (d.customers.find(c => c.id === l.customerId).log || [])[0].kind === 'call', 'call logged on the deal and the customer');
  // task
  await p.click('.deal-ktabs [data-k=task]'); await p.waitForTimeout(150);
  await p.fill('#dealForm textarea', 'Send battery quote'); await p.click('#dealForm button.primary'); await p.waitForTimeout(300);
  ok(/Send battery quote/.test(await p.textContent('.deal-grid > .deal-side:last-child')), 'task shows in Open tasks');
  await p.click('.deal-grid > .deal-side:last-child [data-act=dealTaskDone]'); await p.waitForTimeout(300);
  d = await DB(); ok(d.tasks.some(t => t.title === 'Send battery quote' && t.done), 'task completed from the record');
  // About fields
  await p.fill(`[data-act-input=dealField][data-k=value]`, '45678'); await p.dispatchEvent(`[data-act-input=dealField][data-k=value]`, 'change'); await p.waitForTimeout(300);
  d = await DB(); l = d.leads.find(x => x.id === id);
  ok(l.value === 45678 && /Amount →/.test(l.history[0].text), 'amount edited and recorded');
  ok(/\$45,678/.test(await p.textContent('.deal-amt')), 'summary shows the new amount');
  // stage bar
  const next = await p.$$eval('.dsb .dsb-step', s => { const i = s.findIndex(x => x.classList.contains('cur')); return (s[i + 1] || s[0]).dataset.to; });
  await p.click(`.dsb [data-to="${next}"]`); await p.waitForTimeout(300);
  const mod = await p.$('.modal'); if (mod) { const inputs = await p.$$('.modal [name]'); for (const i of inputs) { const t = await i.getAttribute('type'); if (t === 'date') await i.fill('2026-12-20'); else if (t === 'number') await i.fill('1'); else if ((await i.evaluate(e => e.tagName)) === 'SELECT') await i.selectOption({ index: 1 }).catch(() => {}); else await i.fill('x'); } await p.click('.modal [data-save]'); await p.waitForTimeout(300); }
  d = await DB(); ok(d.leads.find(x => x.id === id).stage === next, 'clicking a stage moves the deal');
  // overview: next step and highlights
  await p.click('[data-act=tab][data-v=overview]'); await p.waitForTimeout(200);
  ok(/Next step/.test(await p.textContent('.deal-next')) && /Last activity/.test(await p.textContent('.deal-hl')), 'overview shows next step and highlights');
  // back, preview panel → open record, table link
  await p.click('[data-act=dealBack]'); await p.waitForTimeout(300);
  ok((await p.evaluate(() => location.hash)) === '#/pipeline' && await p.$('.kanban'), 'back to the pipeline');
  await p.click(`.kcard[data-lead="${id}"] .kc-row`); await p.waitForTimeout(300);
  ok(await p.$('.pv-drawer [data-act=dealOpen]'), 'preview panel has Open record');
  await p.click('.pv-drawer [data-act=dealOpen]'); await p.waitForTimeout(300);
  ok((await p.evaluate(() => location.hash)) === '#/deal/' + id && !(await p.$('.pv-drawer')), 'Open record leaves the panel and opens the record');
  // customer timeline links to the deal
  await p.evaluate(cid => location.hash = '#/customer/' + cid, l.customerId); await p.waitForTimeout(400);
  ok(await p.$(`.tl a[href="#/deal/${id}"]`), 'customer timeline links to the deal record');
  // phone
  await p.setViewportSize({ width: 390, height: 800 }); await p.evaluate(i => location.hash = '#/deal/' + i, id); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'record fits a phone');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'DEAL CHECKS FAILED' : 'DEAL CHECKS PASSED');
  await b.close();
})();
