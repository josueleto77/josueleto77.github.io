const { chromium } = require('playwright'); const fs = require('fs');
// Pipeline phases (collapsible), stage rules (required fields on entry) and per-stage day limits.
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
  const phases = await p.$$eval('.kphase-h > span:first-child', e => e.map(x => x.textContent.trim()));
  ok(phases.length === 5, 'phases shown: ' + phases.join(' | '));
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow');
  ok(/stuck/.test(await p.textContent('.page-head')), 'permit 50 days (limit 21) counted as stuck');
  // fold
  await p.click('.kphase-h[data-ph="Permits & utility"]'); await p.waitForTimeout(300);
  ok(await p.$('.kphase.folded'), 'phase collapses');
  ok(/Permit Submitted/i.test(await p.textContent('.kphase.folded')), 'collapsed phase lists deals with their stage');
  await p.click('.kphase-h[data-ph="Permits & utility"]'); await p.waitForTimeout(300);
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
  ok(await p.$('[data-act-input=stagePhase]') && await p.$('[data-act=stageRules]'), 'editor has phase, days limit and required fields');
  const i = await p.$$eval('.card', cs => cs.findIndex(c => /Solar Pipeline/.test(c.querySelector('input')?.value || '')));
  await p.click('[data-act=stageRules][data-p="0"][data-s="3"]'); await p.waitForTimeout(200);
  await p.check('.modal input[value=surveyDate]'); await p.click('#srSave'); await p.waitForTimeout(300);
  d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok((d.settings.pipelines[0].rules || {}).visit?.[0] === 'surveyDate', 'rule saved from editor');
  await p.fill('[data-act-input=stagePhase][data-p="0"][data-s="0"]', 'Prospecting'); await p.press('[data-act-input=stagePhase][data-p="0"][data-s="0"]', 'Tab'); await p.waitForTimeout(200);
  d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  ok(d.settings.pipelines[0].phases.new === 'Prospecting', 'phase saved from editor');
  // lead modal enforcement
  await p.evaluate(() => location.hash = '#/pipeline'); await p.waitForTimeout(300);
  await p.click('[data-act="filt"][data-f="pipe"][data-v="solar"]'); await p.waitForTimeout(300);
  ok(await p.$('.kphase'), 'solar board grouped once a phase is set');
  ok(!errs.length, 'no page errors ' + errs.join('|'));
  await b.close(); })();
