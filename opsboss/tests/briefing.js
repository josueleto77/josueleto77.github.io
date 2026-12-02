const { chromium } = require('playwright');
// Daily briefing on Home: priorities built from the day's signals and follow-up messages ready to approve
// (rules-based in demo mode; the AI version is covered in roles.js with a mocked function).
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/briefing.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 });
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const c = d.customers[2]; c.lang = 'es';
    d.leads.unshift({ id: 'bl1', customerId: c.id, division: 'solar', title: 'Solar 12 kW', value: 42000, stage: 'new', pipeline: 'solar', createdAt: new Date(Date.now() - 3 * 864e5).toISOString(), stageAt: new Date(Date.now() - 3 * 864e5).toISOString(), source: 'Website', history: [] });
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(900);
  await p.evaluate(() => location.hash = '#/home'); await p.waitForTimeout(600);
  ok(await p.$('#briefCard') && /Today’s briefing/.test(await p.textContent('#briefCard')), 'Home shows today’s briefing');
  const txt = await p.textContent('#briefCard');
  ok(/need/.test(txt) && (await p.$$('.brief-list li')).length >= 3, 'briefing lists the day’s priorities');
  ok(/new lead not contacted/.test(txt), 'a new lead not contacted for 3 days is a priority');
  const drafts = await p.$$('.brief-draft');
  ok(drafts.length >= 1, `follow-up messages ready to approve: ${drafts.length}`);
  const dr = await p.$$eval('[data-brief-text]', t => t.map(x => ({ id: x.dataset.briefText, v: x.value })));
  const es = dr.find(x => /^Hola/.test(x.v));
  ok(!!es, 'message written in the customer’s language (Spanish)');
  // edit and approve
  await p.fill(`[data-brief-text="${es.id}"]`, es.v + ' Gracias!');
  await p.click(`[data-act=briefApprove][data-id="${es.id}"]`); await p.waitForTimeout(300);
  const d = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const t = d.tasks.find(x => x.wf === 'Daily briefing');
  ok(t && t.type === 'message' && /Gracias!$/.test(t.body), 'approved (edited) message becomes a Send SMS task');
  ok(d.customers.some(c => (c.log || []).some(l => /Approved follow-up/.test(l.text))), 'approval logged on the customer timeline');
  ok(!(await p.$(`[data-brief-text="${es.id}"]`)), 'approved draft leaves the list');
  const left = await p.$$('[data-act=briefSkip]');
  if (left.length) { const id = await left[0].getAttribute('data-id'); await left[0].click(); await p.waitForTimeout(200); ok(!(await p.$(`[data-brief-text="${id}"]`)), 'skip hides a draft'); }
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(900);
  await p.evaluate(() => location.hash = '#/home'); await p.waitForTimeout(600);
  ok(!(await p.$(`[data-brief-text="${es.id}"]`)), 'approved items stay done after reload (same day)');
  await p.click('[data-act=briefRefresh]'); await p.waitForTimeout(600);
  ok(await p.$('#briefCard .brief-list'), 'refresh rebuilds the briefing');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'BRIEFING CHECKS FAILED' : 'BRIEFING CHECKS PASSED');
  await b.close();
})();
