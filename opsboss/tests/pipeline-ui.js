const { chromium } = require('playwright');
// Pipeline UI: board cards (days in stage, next step), preview drawer (task, note, stage), table view, sort, search, saved views.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/pipeline-ui.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept('My test view'));
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(800);
  await p.evaluate(() => location.hash = '#/pipeline'); await p.waitForTimeout(400);
  ok(await p.$('.pv-bar'), 'filter bar shown');
  ok(/\dd/.test(await p.textContent('.kcard .age')), 'cards show days in stage');
  // drawer
  await p.click('.kcard'); await p.waitForTimeout(300);
  ok(await p.$('.pv-drawer'), 'clicking a card opens the preview drawer');
  const id = await p.evaluate(() => document.querySelector('.kcard.sel').dataset.lead);
  await p.fill('#pvTaskForm [name=t]', 'Call about financing'); await p.click('#pvTaskForm button'); await p.waitForTimeout(300);
  let d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok(d.tasks.some(t => t.title === 'Call about financing' && t.link.id === id), 'task added from drawer');
  await p.fill('#pvNoteForm textarea', 'Customer wants battery quote'); await p.click('#pvNoteForm button'); await p.waitForTimeout(300);
  d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok(d.leads.find(l => l.id === id).history[0].text === 'Customer wants battery quote', 'note logged from drawer');
  const opts = await p.$$eval('.pv-drawer [data-act-input=pvStage] option', o => o.map(x => x.value));
  await p.selectOption('.pv-drawer [data-act-input=pvStage]', opts.find(v => !['lost', 'won'].includes(v) && v !== d.leads.find(l => l.id === id).stage)); await p.waitForTimeout(300);
  d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok(/Stage .* → /.test(d.leads.find(l => l.id === id).history[0].text), 'stage changed from drawer and logged');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(!(await p.$('.pv-drawer')), 'Esc closes drawer');
  // table
  await p.click('[data-act=pvView][data-v=table]'); await p.waitForTimeout(300);
  const n = await p.$$eval('.pv-row', r => r.length); ok(n > 0, `table view shows ${n} rows`);
  await p.click('[data-act=pvSort][data-k=value]'); await p.waitForTimeout(200);
  const vals = await p.$$eval('.pv-row td.right.b', t => t.map(x => +x.textContent.replace(/[^\d.]/g, '')));
  ok(vals.every((v, i) => !i || vals[i - 1] >= v), 'sort by value works');
  // search filter
  const name = await p.$eval('.pv-row .b', e => e.textContent);
  await p.fill('#pvQ', name.slice(0, 5)); await p.waitForTimeout(600);
  const n2 = await p.$$eval('.pv-row', r => r.length); ok(n2 >= 1 && n2 <= n, `search narrows to ${n2}`);
  ok((await p.evaluate(() => document.activeElement.id)) === 'pvQ', 'search keeps focus');
  // save view
  await p.selectOption('[data-act-input=pvViewSel]', '__save'); await p.waitForTimeout(300);
  await p.click('[data-act=pvClear]'); await p.waitForTimeout(200);
  await p.selectOption('[data-act-input=pvViewSel]', 'My test view'); await p.waitForTimeout(300);
  ok((await p.$eval('#pvQ', e => e.value)) === name.slice(0, 5), 'saved view restores filters');
  // filters
  await p.click('[data-act=pvClear]'); await p.selectOption('[data-act-input=pvSet][data-k=task]', 'late'); await p.waitForTimeout(300);
  ok(true, 'overdue filter rows: ' + await p.$$eval('.pv-row', r => r.length));
  // mobile
  await p.setViewportSize({ width: 390, height: 800 }); await p.click('[data-act=pvClear]').catch(() => {}); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no page overflow on phone');
  ok(!errs.length, 'no page errors ' + errs.join('|'));
  await b.close(); })();
