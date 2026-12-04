const { chromium } = require('playwright');
// New job: job types per division (HVAC, solar, roofing), several at once; description and duration fill in.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/jobtypes.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  await p.evaluate(() => location.hash = '#/jobs'); await p.waitForTimeout(300);
  await p.click('[data-act=newJob]'); await p.waitForTimeout(300);
  await p.selectOption('.modal [name=division]', 'hvac'); await p.waitForTimeout(100);
  ok((await p.$$('.modal .jt')).length > 15 && await p.$('.modal .jt[data-jt="Mini-split install (ductless)"]'), 'HVAC job types listed');
  await p.click('.modal .jt[data-jt="Mini-split install (ductless)"]'); await p.click('.modal .jt[data-jt="Thermostat install"]');
  ok(await p.inputValue('.modal [name=title]') === 'Mini-split install (ductless) + Thermostat install', 'description built from the selected types');
  ok(await p.inputValue('.modal [name=duration]') === '11', 'duration = typical hours of the selected types');
  await p.selectOption('.modal [name=division]', 'solar'); await p.waitForTimeout(100);
  ok(await p.$('.modal .jt[data-jt="Battery storage install"]') && !(await p.$('.modal .jt.on')), 'switching to Solar shows solar types');
  await p.selectOption('.modal [name=division]', 'roofing'); await p.waitForTimeout(100);
  ok(await p.$('.modal .jt[data-jt="Full roof replacement (asphalt)"]'), 'roofing types listed');
  await p.click('.modal .jt[data-jt="Full roof replacement (asphalt)"]'); await p.click('.modal .jt[data-jt="Gutter install / repair"]'); await p.click('.modal .jt[data-jt="Gutter install / repair"]');
  ok(await p.inputValue('.modal [name=title]') === 'Full roof replacement (asphalt)', 'clicking again unselects');
  await p.click('.modal [data-save]'); await p.waitForTimeout(500);
  const j = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')).jobs[0]);
  ok(j.division === 'roofing' && j.jobTypes.join() === 'Full roof replacement (asphalt)' && j.title === 'Full roof replacement (asphalt)', 'job saved with its types');
  await p.click('[data-act=editJob]'); await p.waitForTimeout(300);
  ok(await p.$('.modal .jt.on[data-jt="Full roof replacement (asphalt)"]'), 'edit keeps the selection');
  await p.click('.modal .jt[data-jt="Ice dam removal"]');
  ok(await p.inputValue('.modal [name=title]') === 'Full roof replacement (asphalt) + Ice dam removal', 'adding a type on edit updates the description');
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(200);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fits a phone');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'JOB TYPE CHECKS FAILED' : 'JOB TYPE CHECKS PASSED');
  await b.close();
})();
