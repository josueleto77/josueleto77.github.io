const { chromium } = require('playwright');
// Customer timeline (everything about a customer in one feed, filters, quick log) and the project progress bar.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/timeline.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const d0 = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const j = d0.jobs.find(x => x.division === 'solar' && x.status !== 'cancelled') || d0.jobs[0];
  // project progress bar
  await p.evaluate(id => location.hash = '#/job/' + id, j.id); await p.waitForTimeout(400);
  ok(await p.$('.pp .pp-step.cur') && /Step \d+ of \d+/.test(await p.textContent('.pp')), 'project shows a progress bar with the current step');
  const before = await p.$eval('.pp-top .b', e => e.textContent);
  await p.click('[data-act="tab"][data-v="workflow"]'); await p.waitForTimeout(250);
  const adv = await p.$('[data-act=stageAdvance]');
  ok(!!adv, 'workflow tab has the advance button');
  if (adv) { await adv.click(); await p.waitForTimeout(300); const r = await p.$('#excReason'); if (r) { await r.fill('test'); const go = await p.$('.modal .btn.primary'); if (go) await go.click(); await p.waitForTimeout(300); } }
  await p.evaluate(id => location.hash = '#/job/' + id, j.id); await p.waitForTimeout(300);
  const after = await p.$eval('.pp-top .b', e => e.textContent);
  ok(before !== after, `advancing moves the bar: “${before}” → “${after}”`);
  // customer timeline
  await p.evaluate(id => location.hash = '#/customer/' + id, j.customerId); await p.waitForTimeout(400);
  ok(/Timeline/.test(await p.textContent('.tabs')) && await p.$('.tl-item'), 'customer opens on the Timeline');
  ok(await p.$('#view .pp'), 'timeline shows the progress of the customer’s projects');
  const n0 = await p.$$eval('.tl-item', e => e.length);
  await p.selectOption('#tlForm [name=kind]', 'call'); await p.fill('#tlForm [name=text]', 'Called about the install date — prefers mornings'); await p.click('#tlForm button'); await p.waitForTimeout(300);
  ok(/prefers mornings/.test(await p.textContent('.tl')), 'logged call appears on the timeline');
  const d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok((d.customers.find(c => c.id === j.customerId).log || [])[0].kind === 'call', 'call saved on the customer');
  await p.click('[data-act=tlFilter][data-v=talk]'); await p.waitForTimeout(200);
  const cats = await p.$$eval('.tl-item', e => e.map(x => x.className));
  ok(cats.length && cats.every(c => /tl-talk/.test(c)), 'filter Notes & calls shows only those');
  await p.click('[data-act=tlFilter][data-v=all]'); await p.waitForTimeout(200);
  ok((await p.$$eval('.tl-item', e => e.length)) >= n0, 'All shows everything again');
  await p.click('[data-act=tab][data-v=overview]'); await p.waitForTimeout(200);
  ok(!(await p.$('.tl')) && /Jobs \(/.test(await p.textContent('#view')), 'other customer tabs still work');
  await p.setViewportSize({ width: 390, height: 800 }); await p.click('[data-act=tab][data-v=timeline]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'timeline fits a phone');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'TIMELINE CHECKS FAILED' : 'TIMELINE CHECKS PASSED');
  await b.close();
})();
