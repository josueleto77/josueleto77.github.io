const { chromium } = require('playwright'); const fs = require('fs');
// Long pipelines in one row, stage rules (required fields on entry) and per-stage day limits.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/pipeline-phases.js`.
const S = __dirname + '/fixtures';
const pipes = fs.readFileSync(S + '/hubspot-pipelines.json', 'utf8');
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(800);
  await p.evaluate(pipes => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); d.settings.pipelines = JSON.parse(pipes);
    const mk = (id, st, days, c) => ({ id, customerId: d.customers[c].id, division: 'solar', title: 'Install ' + id, value: 30000, pipeline: 'hs_29151873', stage: st, stageAt: new Date(Date.now() - days * 864e5).toISOString(), createdAt: new Date(Date.now() - 60 * 864e5).toISOString(), via: 'hubspot', history: [] });
    d.leads.unshift(mk('n1', 'hs_66453547', 3, 0), mk('n2', 'hs_66428210', 50, 1), mk('n3', 'hs_66428205', 1, 2), mk('n4', 'hs_66453551', 2, 3));
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); }, pipes);
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(800);
  await p.evaluate(() => location.hash = '#/pipeline'); await p.waitForTimeout(300);
  await p.click('[data-act="filt"][data-f="pipe"][data-v="hs_29151873"]'); await p.waitForTimeout(300);
  const cols = await p.$$eval('.kanban > .kcol', c => c.length);
  ok(cols === 26 && await p.$('.kanban.hs') && !(await p.$('.kphase')), 'HubSpot-style board: all 26 stages open in one row');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page itself does not overflow (the board scrolls sideways)');
  ok(await p.evaluate(() => { const k = document.querySelector('.kanban'); return k.scrollWidth > k.clientWidth && getComputedStyle(k).overflowX === 'auto'; }), 'board scrolls horizontally');
  ok(/Total/.test(await p.textContent('.kcol-f')) && /Amount:/.test(await p.textContent('.kcard')), 'column totals at the bottom and HubSpot-style cards');
  ok(/stuck/.test(await p.textContent('.page-head')), 'permit 50 days (limit 21) counted as stuck');
  // rule: move n1 (Ready to Install) -> Install Scheduled requires date + crew
  await p.click('.kcard[data-lead="n1"]'); await p.waitForTimeout(300);
  await p.selectOption('.pv-drawer [data-act-input=pvStage]', 'hs_66453548'); await p.waitForTimeout(300);
  ok(/Move to “Install Scheduled”/.test(await p.textContent('.modal')), 'rule modal asks before moving');
  let d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok(d.leads.find(l => l.id === 'n1').stage === 'hs_66453547', 'not moved before fields are filled');
  await p.fill('.modal [name=installDate]', '2026-12-10'); await p.selectOption('.modal [name=crew]', { index: 1 });
  await p.click('.modal [data-save]'); await p.waitForTimeout(500);
  d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1'))); const n1 = d.leads.find(l => l.id === 'n1');
  ok(n1.stage === 'hs_66453548' && n1.f.installDate === '2026-12-10' && n1.f.crew, 'moved with install date and crew saved');
  ok(/Project details/.test(await p.textContent('.pv-drawer')), 'drawer shows project details');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // cancel path
  await p.click('.kcard[data-lead="n3"]'); await p.waitForTimeout(300);
  await p.selectOption('.pv-drawer [data-act-input=pvStage]', 'hs_66428206'); await p.waitForTimeout(300);
  await p.click('.modal [data-dismiss]'); await p.waitForTimeout(300);
  d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok(d.leads.find(l => l.id === 'n3').stage === 'hs_66428205', 'cancel keeps the stage');
  await p.keyboard.press('Escape');
  // editor
  await p.evaluate(() => location.hash = '#/pipelinesEdit'); await p.waitForTimeout(400);
  ok(await p.$('[data-act-input=stageSla]') && await p.$('[data-act=stageRules]'), 'editor has days limit and required fields');
  const i = await p.$$eval('.card', cs => cs.findIndex(c => /Solar Pipeline/.test(c.querySelector('input')?.value || '')));
  await p.click('[data-act=stageRules][data-p="0"][data-s="3"]'); await p.waitForTimeout(200);
  await p.check('.modal input[value=surveyDate]'); await p.click('#srSave'); await p.waitForTimeout(300);
  d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok((d.settings.pipelines[0].rules || {}).visit?.[0] === 'surveyDate', 'rule saved from editor');
  ok(!errs.length, 'no page errors ' + errs.join('|'));
  await b.close(); })();
