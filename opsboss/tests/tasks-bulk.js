const { chromium } = require('playwright');
// Tasks: select all / per group / per row, then mark complete, assign, archive (hidden everywhere, restorable) and delete in bulk.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/tasks-bulk.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1360, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    d.tasks = [['b1', -3], ['b2', -1], ['b3', 0], ['b4', 2], ['b5', 5]].map(([id, n]) => ({ id, title: 'Bulk task ' + id, due: day(n), done: false, assignee: '', customerId: d.customers[0].id, link: null, createdAt: new Date().toISOString() }));
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  await p.evaluate(() => location.hash = '#/tasks'); await p.waitForSelector('.tk-bulk');
  const count = () => p.$$eval('.list-item .tk-sel:checked', x => x.length);
  ok(/Select all \(5\)/.test(await p.textContent('.tk-all')), 'select-all shows how many tasks');
  ok(!(await p.$('.tk-acts')), 'no bulk actions until something is selected');
  // one row
  await p.click('.tk-sel[data-id="b1"]'); await p.waitForSelector('.tk-acts');
  ok(/1 selected/.test(await p.textContent('.tk-bulk')) && await count() === 1, 'selecting one task shows the bulk bar');
  ok(await p.evaluate(() => !JSON.parse(localStorage.getItem('opsboss.v1')).tasks.find(t => t.id === 'b1').done), 'selecting does not complete the task');
  // select all
  await p.click('.tk-all input'); await p.waitForTimeout(150);
  ok(await count() === 5 && /5 selected/.test(await p.textContent('.tk-bulk')), 'select all selects every task');
  await p.click('.tk-all input'); await p.waitForTimeout(150);
  ok(await count() === 0 && !(await p.$('.tk-acts')), 'unchecking select all clears the selection');
  // group
  await p.click('[data-act-input="taskSelGroup"][data-g="Overdue"]'); await p.waitForTimeout(150);
  ok(await count() === 2, 'group checkbox selects only that group (2 overdue)');
  // assign
  const techId = (await DB()).techs[0].id;
  await p.click('[data-act="taskBulk"][data-op="assign"]'); await p.waitForSelector('.modal select');
  await p.selectOption('.modal select', techId); await p.click('.modal .btn.primary'); await p.waitForTimeout(300);
  let d = await DB();
  ok(d.tasks.filter(t => t.assignee === techId).map(t => t.id).sort().join() === 'b1,b2', 'assign sets the person on the selected tasks only');
  ok(await count() === 0, 'selection clears after an action');
  // complete
  await p.click('.tk-sel[data-id="b3"]'); await p.click('.tk-sel[data-id="b4"]'); await p.waitForTimeout(100);
  await p.click('[data-act="taskBulk"][data-op="done"]'); await p.waitForTimeout(300);
  d = await DB();
  ok(d.tasks.filter(t => t.done).map(t => t.id).sort().join() === 'b3,b4' && d.tasks.find(t => t.id === 'b3').doneAt, 'mark complete finishes the selected tasks');
  ok(/Completed/.test(await p.textContent('#main, main, body')), 'completed group shows them');
  // archive
  await p.click('.tk-sel[data-id="b1"]'); await p.click('.tk-sel[data-id="b5"]'); await p.waitForTimeout(100);
  await p.click('[data-act="taskBulk"][data-op="archive"]'); await p.waitForTimeout(300);
  d = await DB();
  ok(d.tasks.filter(t => t.archived).map(t => t.id).sort().join() === 'b1,b5' && d.tasks.filter(t => /^b\d$/.test(t.id)).length === 5, 'archive keeps the tasks but marks them archived');
  ok(!(await p.$('.tk-sel[data-id="b1"]')) && /Archived 2/.test(await p.textContent('.tk-tabs')), 'archived tasks leave the active list; tab shows 2');
  await p.evaluate(() => location.hash = '#/home'); await p.waitForTimeout(500);
  ok(!/Bulk task b1/.test(await p.textContent('body')), 'archived overdue task is not on Home');
  await p.evaluate(() => location.hash = '#/tasks'); await p.waitForSelector('.tk-tabs');
  await p.click('.tk-tab[data-v="archived"]'); await p.waitForTimeout(200);
  ok(await p.$('.tk-sel[data-id="b1"]') && await p.$('.tk-sel[data-id="b5"]') && !(await p.$('.tk-sel[data-id="b2"]')), 'Archived view lists only archived tasks');
  await p.click('[data-act="taskRestore"][data-id="b5"]'); await p.waitForTimeout(200);
  ok(!(await DB()).tasks.find(t => t.id === 'b5').archived, 'restore one task');
  await p.click('.tk-all input'); await p.waitForTimeout(100);
  ok(await p.$('[data-act="taskBulk"][data-op="restore"]') && !(await p.$('[data-act="taskBulk"][data-op="archive"]')), 'archived view offers Restore, not Archive');
  await p.click('[data-act="taskBulk"][data-op="restore"]'); await p.waitForTimeout(200);
  ok(!(await DB()).tasks.some(t => t.archived), 'bulk restore');
  // delete (asks first)
  await p.click('.tk-tab[data-v="active"]'); await p.waitForTimeout(200);
  await p.click('.tk-sel[data-id="b2"]'); await p.click('.tk-sel[data-id="b5"]'); await p.waitForTimeout(100);
  await p.click('[data-act="taskBulk"][data-op="delete"]'); await p.waitForSelector('#cfYes');
  ok(/Delete 2 tasks\?/.test(await p.textContent('.modal')), 'delete asks for confirmation with the count');
  await p.click('.modal [data-dismiss]'); await p.waitForTimeout(200);
  ok((await DB()).tasks.filter(t => /^b\d$/.test(t.id)).length === 5, 'cancel keeps the tasks');
  await p.click('[data-act="taskBulk"][data-op="delete"]'); await p.click('#cfYes'); await p.waitForTimeout(300);
  d = await DB();
  ok(d.tasks.filter(t => /^b\d$/.test(t.id)).map(t => t.id).join() === 'b1,b3,b4', 'confirm deletes only the selected tasks');
  // done checkbox still toggles a single task
  await p.click('.tk-done[data-id="b1"]'); await p.waitForTimeout(200);
  ok((await DB()).tasks.find(t => t.id === 'b1').done, 'the round check still completes one task');
  // phone width
  await p.setViewportSize({ width: 390, height: 844 }); await p.click('.tk-all input'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll on a phone with the bulk bar open');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
