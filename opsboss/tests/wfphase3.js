const { chromium } = require('playwright');
// Workflows phase 3: new triggers (reply, form, appointment, tag, inbound webhook, contact date) and steps
// (wait until date / business hours, wait for a reply, add/remove workflow, remove tag, internal notification).
// Run: serve the repo root on :8765 then `node opsboss/tests/wfphase3.js`.
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(1500);
  const go = async h => { await p.evaluate(h => location.hash = h, h); await p.waitForTimeout(250); };
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const mut = f => p.evaluate(f => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); new Function('d', f)(d); localStorage.setItem('opsboss.v1', JSON.stringify(d)); }, f);
  const reload = async () => { await p.reload(); await p.waitForTimeout(2000); };

  // editor: new triggers are offered, with their settings
  await go('#/workflows'); await p.click('[data-act="wfNew"]'); await p.waitForTimeout(300);
  const opts = await p.$$eval('[data-wf="trigger.type"] option', o => o.map(x => x.value));
  assert(['customer.replied', 'form.submitted', 'appointment.booked', 'appointment.noshow', 'customer.tag', 'webhook.inbound', 'time.contact_date'].every(x => opts.includes(x)), 'new triggers are in the list');
  await p.selectOption('[data-wf="trigger.type"]', 'time.contact_date'); await p.waitForTimeout(150);
  assert(await p.$('[data-wf="trigger.field"]') && !(await p.$('[data-wf="trigger.days"]')), 'contact date: pick the date, "on the day" hides N days');
  await p.selectOption('[data-wf="trigger.when"]', 'before'); await p.waitForTimeout(150);
  assert(await p.$('[data-wf="trigger.days"]'), '"N days before" shows the days box');
  await p.selectOption('[data-wf="trigger.type"]', 'webhook.inbound'); await p.waitForTimeout(150);
  assert(/Save the workflow first/.test(await p.textContent('#view')), 'inbound webhook asks to save first for its URL');
  await p.selectOption('[data-wf="trigger.type"]', 'customer.tag'); await p.waitForTimeout(150);
  await p.fill('[data-wf="trigger.tag"]', 'VIP'); await p.press('[data-wf="trigger.tag"]', 'Tab');
  await p.fill('[data-wf="name"]', 'VIP welcome'); await p.press('[data-wf="name"]', 'Tab');
  // steps: wait for reply → REPLIED/NO REPLY columns, delay modes, new actions
  await p.click('[data-wfx="ins"][data-p="steps"][data-i="0"]'); await p.waitForTimeout(150); await p.click('.modal [data-k="wait_reply"]'); await p.waitForTimeout(200);
  const view = await p.textContent('#view');
  assert(/Wait for a reply/.test(view) && /REPLIED/.test(view) && /NO REPLY/.test(view), 'wait-for-reply node with REPLIED / NO REPLY paths');
  await p.click('[data-wfx="ins"][data-p="steps.0.branch.no"][data-i="0"]'); await p.waitForTimeout(150); await p.click('.modal [data-k="action"]'); await p.waitForTimeout(200);
  await p.selectOption('[data-wf="steps.0.branch.no.0.action.type"]', 'notify_team'); await p.waitForTimeout(150);
  assert(await p.$('[data-wf="steps.0.branch.no.0.action.to"]') && await p.$('[data-wf="steps.0.branch.no.0.action.subject"]'), 'internal notification: person, subject and message');
  await p.selectOption('[data-wf="steps.0.branch.no.0.action.to"]', { index: 1 }); await p.fill('[data-wf="steps.0.branch.no.0.action.body"]', 'Call {{customer}}'); await p.press('[data-wf="steps.0.branch.no.0.action.body"]', 'Tab');
  await p.click('[data-wfx="ins"][data-p="steps"][data-i="1"]'); await p.waitForTimeout(150); await p.click('.modal [data-k="delay"]'); await p.waitForTimeout(200);
  await p.selectOption('[data-wf="steps.1.delay.mode"]', 'hours'); await p.waitForTimeout(150);
  assert(/Wait until business hours/.test(await p.textContent('#view')), 'delay can wait until business hours');
  await p.selectOption('[data-wf="steps.1.delay.mode"]', 'until'); await p.waitForTimeout(150);
  assert(await p.$('[data-wf="steps.1.delay.date"]'), 'delay can wait until a date');
  await p.selectOption('[data-wf="steps.1.delay.mode"]', ''); await p.waitForTimeout(150);
  await p.fill('[data-wf="steps.1.delay.amount"]', '0'); await p.press('[data-wf="steps.1.delay.amount"]', 'Tab');
  await p.click('[data-wfx="ins"][data-p="steps"][data-i="2"]'); await p.waitForTimeout(150); await p.click('.modal [data-k="action"]'); await p.waitForTimeout(200);
  await p.selectOption('[data-wf="steps.2.action.type"]', 'untag'); await p.waitForTimeout(150);
  await p.fill('[data-wf="steps.2.action.tag"]', 'cold'); await p.press('[data-wf="steps.2.action.tag"]', 'Tab');
  await p.click('[data-act="wfTest"]'); await p.waitForTimeout(150); await p.click('#wtGo'); await p.waitForTimeout(150);
  assert(/Wait up to 1 days for a reply/.test(await p.textContent('#wtOut')), 'test preview shows the wait-for-reply step');
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  await p.click('[data-act="wfSave2"]'); await p.waitForTimeout(400);
  let d = await DB(); const vip = d.workflows.find(w => w.name === 'VIP welcome');
  assert(vip && vip.trigger.tag === 'VIP' && vip.steps[0].type === 'wait_reply' && vip.steps[0].branch.no[0].action.type === 'notify_team' && vip.steps[2].action.type === 'untag', 'saved trigger, wait-for-reply with nested notification, untag');
  // tag added in the app → enrolls; waits for a reply
  const c0 = d.customers[0];
  await mut(`d.customers[0].tags = ['cold'];`); await reload();
  const tagVia = async (id, tag) => { await go('#/customers'); await p.check(`[data-act-input="cuSel"][data-id="${id}"]`); await p.waitForTimeout(150); await p.click('[data-act="cuActions"]'); await p.waitForTimeout(100); p.once('dialog', dg => dg.accept(tag)); await p.click('[data-act="cuTag"]'); await p.waitForTimeout(400); };
  p.removeAllListeners('dialog'); p.on('dialog', dg => { if (dg.type() !== 'prompt') dg.accept(); });
  await tagVia(c0.id, 'VIP');
  d = await DB(); const en = (d.enrollments || []).find(e => e.wfId === vip.id && e.recId === c0.id);
  assert(en && en.status === 'waiting' && en.waitKey === '0#r', 'adding the tag enrolled the customer; it waits for a reply');
  // the app resumes a timed-out wait on NO REPLY: internal task, then untag
  await mut(`const e = d.enrollments.find(x => x.id === '${en.id}'); e.waitUntil = new Date(Date.now() - 60000).toISOString();`); await reload();
  await p.waitForTimeout(1500);
  d = await DB(); const en2 = d.enrollments.find(e => e.id === en.id);
  assert(en2.log.some(x => /No reply in time/.test(x.text)) && d.tasks.some(t => /^📣 Call /.test(t.title)), 'timeout → NO REPLY path created the internal notification task');
  assert(en2.status === 'done' && !d.customers.find(c => c.id === c0.id).tags.includes('cold'), 'then removed the "cold" tag and finished');
  // birthday field on the customer
  await go('#/customer/' + c0.id); await p.click('[data-act="editCustomer"]').catch(() => {}); await p.waitForTimeout(200);
  assert(await p.$('.modal [name="birthday"]'), 'customer form has a Birthday field');
  await p.keyboard.press('Escape');
  // remove from workflow + add to workflow actions run in the app
  await mut(`const c = d.customers.find(x => x.id === '${c0.id}');
    d.workflows.push({ id: 'wA', name: 'A', active: true, trigger: { type: 'customer.created' }, steps: [{ id: 's1', type: 'delay', delay: { amount: 3, unit: 'days' } }] },
      { id: 'wB', name: 'B', active: true, trigger: { type: 'customer.tag', tag: 'X2' }, steps: [{ id: 's2', type: 'action', action: { type: 'wf_remove', wf: 'wA' } }, { id: 's3', type: 'action', action: { type: 'wf_add', wf: 'wC' } }] },
      { id: 'wC', name: 'C', active: true, trigger: { type: 'customer.created' }, steps: [{ id: 's4', type: 'action', action: { type: 'task', title: 'From C' } }] });
    d.enrollments.unshift({ id: 'enA', wfId: 'wA', kind: 'customer', recId: c.id, status: 'waiting', path: [0], waitKey: '0', waitUntil: new Date(Date.now() + 3 * 864e5).toISOString(), log: [] });`);
  await reload(); await tagVia(c0.id, 'X2');
  d = await DB();
  assert(d.enrollments.find(e => e.id === 'enA').status === 'unenrolled', '"remove from workflow" stopped workflow A');
  assert(d.tasks.some(t => t.title === 'From C'), '"add to workflow" started workflow C');
  assert(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(process.exitCode ? 'PHASE3 CHECKS FAILED' : 'PHASE3 CHECKS PASSED');
  await b.close();
})();
