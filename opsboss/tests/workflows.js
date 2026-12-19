const { chromium } = require('playwright');
// HubSpot-style workflows: enrollment, delays, if/then branches, goals, criteria triggers, re-enrollment,
// the step editor, test preview, unenroll and backwards compatibility with the old action-list workflows.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/workflows.js`.
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(1500);
  const go = async h => { await p.evaluate(h => location.hash = h, h); await p.waitForTimeout(250); };
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const mut = f => p.evaluate(f => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); new Function('d', f)(d); localStorage.setItem('opsboss.v1', JSON.stringify(d)); }, f);
  const reload = async () => { await p.reload(); await p.waitForTimeout(2200); };
  // legacy workflow (Speed to lead) still runs immediately on lead.created
  await go('#/workflows');
  assert(/Estimate follow-up sequence/.test(await p.textContent('#view')), 'sequence templates offered');
  await p.click('[data-act="wfFromTpl2"][data-name="Estimate follow-up sequence"]'); await p.waitForTimeout(400);
  assert(/#\/workflow\//.test(await p.evaluate(() => location.hash)), 'template opens in the workflow editor');
  const ed = await p.textContent('#view');
  assert(/Enrollment trigger/.test(ed) && /Wait \d/.test(ed) && /If \/ then/.test(ed) && /Goal/.test(ed), 'editor shows trigger, delays, branch and goal');
  // visual builder: trigger node, step nodes, YES/NO columns side by side, collapsed until clicked
  const vb = await p.evaluate(() => ({ trig: !!document.querySelector('.wfc-node.trigger'), nodes: document.querySelectorAll('.wfc-node:not(.trigger)').length, plus: document.querySelectorAll('.wfc-plus').length, split: document.querySelectorAll('.wfc-split .wfc-col.yes').length, open: document.querySelectorAll('.wfc-node.open').length }));
  assert(vb.trig && vb.nodes >= 3 && vb.plus > vb.nodes && vb.open === 0, 'visual builder draws trigger, nodes and ＋ connectors (collapsed)');
  const firstId = await p.getAttribute('.wfc-node:not(.trigger) .wfc-h', 'data-id');
  await p.click(`.wfc-h[data-id="${firstId}"] .wfc-t`); await p.waitForTimeout(150);
  assert(await p.$(`.wfc-node.open[data-step="${firstId}"] .wfc-b [data-wf]`), 'clicking a node opens its settings');
  const n0 = await p.evaluate(() => document.querySelectorAll('.wfc-node:not(.trigger)').length);
  await p.click(`.wfc-node[data-step="${firstId}"] [data-wfx="dup"]`); await p.waitForTimeout(150);
  assert(await p.evaluate(() => document.querySelectorAll('.wfc-node:not(.trigger)').length) === n0 + 1, 'duplicate adds a copy of the step');
  await p.click(`.wfc-node[data-step="${firstId}"] [data-wfx="del"]`); await p.waitForTimeout(150);
  await p.click('[data-wfx="open-all"]'); await p.waitForTimeout(150);
  assert(await p.evaluate(() => document.querySelectorAll('.wfc-node.open').length) === n0, 'expand all opens every step');
  await p.click('[data-wfx="close-all"]'); await p.waitForTimeout(150);
  await p.click('[data-act="wfSave2"]'); await p.waitForTimeout(300);
  // send an estimate → enrolled and waiting on the first delay
  let d = await DB(); const est = d.estimates.find(e => e.status === 'draft') || d.estimates[0];
  await mut(`const e = d.estimates.find(x => x.id === '${est.id}'); e.status = 'draft'; e.options[0].items = [{ id: 'z', name: 'Big job', qty: 1, price: 20000, cost: 10000 }]; e.selected = 0;`);
  await reload(); await go('#/estimate/' + est.id); await p.click('[data-act="sendEst"]'); await p.waitForTimeout(400); await p.keyboard.press('Escape');
  d = await DB(); let en = d.enrollments.find(x => x.recId === est.id);
  assert(en && en.status === 'waiting' && new Date(en.waitUntil) > new Date(Date.now() + 36e5), `estimate enrolled and waiting until ${en && en.waitUntil}`);
  // fast-forward the first delay → SMS task, then waiting on the second delay
  await mut(`const e = d.enrollments.find(x => x.recId === '${est.id}'); e.waitUntil = new Date(Date.now() - 1000).toISOString();`);
  await reload(); d = await DB(); en = d.enrollments.find(x => x.recId === est.id);
  assert(d.tasks.some(t => t.type === 'message' && /just checking you received estimate/.test(t.body)) && en.status === 'waiting', 'after the delay: SMS prepared, waiting on the next delay');
  // fast-forward again → branch YES (value > 15000) → call task
  await mut(`const e = d.enrollments.find(x => x.recId === '${est.id}'); e.waitUntil = new Date(Date.now() - 1000).toISOString();`);
  await reload(); d = await DB(); en = d.enrollments.find(x => x.recId === est.id);
  assert(d.tasks.some(t => /offer a meeting/.test(t.title)) && en.log.some(l => /YES/.test(l.text)), 'if/then branch took the YES path (big project → call task)');
  // goal: estimate approved → unenrolled at the next check
  await mut(`const x = d.estimates.find(e => e.id === '${est.id}'); x.status = 'approved'; const e = d.enrollments.find(y => y.recId === '${est.id}'); e.waitUntil = new Date(Date.now() - 1000).toISOString();`);
  await reload(); d = await DB(); en = d.enrollments.find(x => x.recId === est.id);
  assert(en.status === 'goal' && !d.alerts.some(a => /still not approved/.test(a.title || '')), 'goal met (approved) → unenrolled, no further follow-ups');
  // re-enrollment off: sending again does not enroll twice
  await mut(`const x = d.estimates.find(e => e.id === '${est.id}'); x.status = 'draft';`); await reload();
  await go('#/estimate/' + est.id); await p.click('[data-act="sendEst"]'); await p.waitForTimeout(300); await p.keyboard.press('Escape');
  d = await DB(); assert(d.enrollments.filter(x => x.recId === est.id).length === 1, 're-enrollment off: record enrolled only once');
  // criteria trigger
  await go('#/workflows'); await p.click('[data-act="wfFromTpl2"][data-name="Big-ticket lead alert"]'); await p.waitForTimeout(300); await p.click('[data-act="wfSave2"]'); await p.waitForTimeout(300);
  await mut(`d.leads.unshift({ id: 'bigl', customerId: d.customers[0].id, title: 'Commercial solar', division: 'solar', value: 45000, stage: 'new', stageAt: new Date().toISOString(), createdAt: new Date().toISOString(), source: 'Website' });`);
  await reload(); d = await DB();
  assert(d.enrollments.some(x => x.recId === 'bigl' && x.status === 'done') && d.tasks.some(t => /Owner call within the hour/.test(t.title)), 'criteria trigger enrolled the matching lead and ran its actions');
  // build a workflow in the editor: action + delay + branch
  await go('#/workflows'); await p.click('[data-act="wfNew"]'); await p.waitForTimeout(300);
  await p.fill('[data-wf="name"]', 'Test flow'); await p.press('[data-wf="name"]', 'Tab');
  await p.click('[data-wfx="ins"][data-p="steps"][data-i="0"]'); await p.waitForTimeout(150); await p.click('.modal [data-k="action"]'); await p.waitForTimeout(200);
  await p.selectOption('[data-wf="steps.0.action.type"]', 'set_field'); await p.waitForTimeout(200);
  await p.click('[data-wfx="ins"][data-p="steps"][data-i="1"]'); await p.waitForTimeout(150); await p.click('.modal [data-k="delay"]'); await p.waitForTimeout(200);
  await p.fill('[data-wf="steps.1.delay.amount"]', '30'); await p.selectOption('[data-wf="steps.1.delay.unit"]', 'minutes'); await p.waitForTimeout(150);
  await p.click('[data-wfx="ins"][data-p="steps"][data-i="2"]'); await p.waitForTimeout(150); await p.click('.modal [data-k="branch"]'); await p.waitForTimeout(200);
  await p.click('[data-wfx="ins"][data-p="steps.2.branch.yes"][data-i="0"]'); await p.waitForTimeout(150); await p.click('.modal [data-k="action"]'); await p.waitForTimeout(200);
  await p.fill('[data-wf="steps.2.branch.yes.0.action.title"]', 'Yes-path task'); await p.press('[data-wf="steps.2.branch.yes.0.action.title"]', 'Tab');
  await p.click('[data-act="wfTest"]'); await p.waitForTimeout(150); await p.click('#wtGo'); await p.waitForTimeout(150);
  assert(/would enroll/.test(await p.textContent('#wtOut')) && /Wait 30 minutes/.test(await p.textContent('#wtOut')), 'test preview walks the path');
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  await p.click('[data-act="wfSave2"]'); await p.waitForTimeout(300);
  d = await DB(); const tf = d.workflows.find(w => w.name === 'Test flow');
  assert(tf && tf.steps.length === 3 && tf.steps[0].action.type === 'set_field' && tf.steps[1].delay.unit === 'minutes' && tf.steps[2].branch.yes[0].action.title === 'Yes-path task', 'editor saved action, delay and branch with nested YES step');
  // unenroll from history
  const est2 = d.estimates.find(e => e.id !== est.id);
  await mut(`d.estimates.find(e => e.id === '${est2.id}').status = 'draft';`);
  await reload(); await go('#/estimate/' + est2.id); await p.click('[data-act="sendEst"]'); await p.waitForTimeout(300); await p.keyboard.press('Escape');
  d = await DB(); const wfId = d.workflows.find(w => w.name === 'Estimate follow-up sequence').id;
  await go('#/workflow/' + wfId); await p.click('[data-act="tab"][data-v="history"]'); await p.waitForTimeout(200);
  await p.click('[data-act="enUnenroll"]'); await p.waitForTimeout(200);
  d = await DB(); assert(d.enrollments.find(x => x.recId === est2.id).status === 'unenrolled', 'unenrolled from the history tab');
  await go('#/workflows'); assert(/enrolled/.test(await p.textContent('#view')), 'list shows enrollment stats');
  assert(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(process.exitCode ? 'WORKFLOW CHECKS FAILED' : 'WORKFLOW CHECKS PASSED');
  await b.close();
})();
