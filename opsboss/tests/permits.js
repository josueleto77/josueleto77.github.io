const { chromium } = require('playwright');
// Permits, interconnection & PTO: standard permits per service, day limits, late permits, automatic follow-up task,
// follow-up log, turnaround learned per town / utility, approval date and customer timeline.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/permits.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 });
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  await p.evaluate(ago3 => { const d = JSON.parse(localStorage.getItem('opsboss.v1'));
    const c = d.customers[0]; c.city = 'Lowell';
    d.jobs.unshift({ id: 'pj', number: 'J-7001', customerId: c.id, division: 'solar', title: 'Solar 9 kW', techIds: [], status: 'scheduled', start: null, duration: 8, items: [], checklist: [], photos: [], specs: { utility: 'National Grid' } });
    // three past Boston building permits that took 20 days
    for (let i = 0; i < 3; i++) d.permits.push({ id: 'bos' + i, jobId: d.jobs[1].id, type: 'Building', jurisdiction: 'Boston', status: 'approved', submitted: ago3[0], approvedAt: ago3[1] });
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); }, [ago(40), ago(20)]);
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(500);
  // standard permits
  await p.evaluate(() => location.hash = '#/job/pj'); await p.waitForTimeout(400);
  await p.click('[data-act=stdPermits]'); await p.waitForTimeout(300);
  let d = await DB(); let mine = d.permits.filter(x => x.jobId === 'pj');
  ok(mine.length === 4 && mine.some(x => x.type === 'Utility interconnection' && x.jurisdiction === 'National Grid') && mine.some(x => x.type === 'Building' && x.jurisdiction === 'Lowell'), 'standard solar permits added with town and utility: ' + mine.map(x => x.type).join(', '));
  await p.click('[data-act=stdPermits]'); await p.waitForTimeout(200); d = await DB();
  ok(d.permits.filter(x => x.jobId === 'pj').length === 4, 'adding again does not duplicate');
  // a late interconnection request
  await p.evaluate(a => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const x = d.permits.find(y => y.jobId === 'pj' && y.type === 'Utility interconnection'); x.status = 'submitted'; x.submitted = a; localStorage.setItem('opsboss.v1', JSON.stringify(d)); }, ago(45));
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(5500);
  await p.evaluate(() => location.hash = '#/permits'); await p.waitForTimeout(400);
  const v = await p.textContent('#view');
  ok(/Waiting on the town \/ utility/.test(v) && /45 of ~30 days · late/.test(v), 'late interconnection shows 45 of ~30 days');
  ok(/Waiting on us/.test(v) && /Building/.test(v), 'permits to submit listed under Waiting on us');
  d = await DB(); const ic = d.permits.find(x => x.jobId === 'pj' && x.type === 'Utility interconnection');
  const task = d.tasks.find(t => t.id === ic.fuTaskId);
  ok(task && /Follow up with National Grid/.test(task.title), 'automatic follow-up task created: ' + (task && task.title));
  await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(5500); d = await DB();
  ok(d.tasks.filter(t => /Follow up with National Grid/.test(t.title)).length === 1, 'only one follow-up task per submission');
  // turnaround learned per town
  await p.evaluate(() => location.hash = '#/permits'); await p.waitForTimeout(300);
  ok(/Boston/.test(await p.textContent('#view')) && /How long each town/.test(await p.textContent('#view')), 'turnaround table by town / utility');
  // follow-up log
  await p.click(`[data-act=permitFollow][data-id="${ic.id}"]`); await p.waitForTimeout(200);
  await p.fill('.modal [name=text]', 'Called National Grid, approval expected next week'); await p.fill('.modal [name=number]', 'NG-55821'); await p.click('.modal [data-save]'); await p.waitForTimeout(300);
  d = await DB(); const ic2 = d.permits.find(x => x.id === ic.id);
  ok(ic2.followUps && ic2.followUps[0].text.includes('approval expected') && ic2.number === 'NG-55821' && ic2.nextFollowUp, 'follow-up logged with next date and application number');
  ok(d.tasks.find(t => t.id === ic.fuTaskId).done, 'logging the follow-up completes the task');
  // approval date
  await p.selectOption(`[data-act-input=permitSt][data-id="${ic.id}"]`, 'approved'); await p.waitForTimeout(300);
  d = await DB(); ok(d.permits.find(x => x.id === ic.id).approvedAt === new Date().toISOString().slice(0, 10) || !!d.permits.find(x => x.id === ic.id).approvedAt, 'approval date recorded');
  // customer timeline
  await p.evaluate(id => location.hash = '#/customer/' + id, d.jobs.find(j => j.id === 'pj').customerId); await p.waitForTimeout(400);
  const tl = await p.textContent('.tl');
  ok(/Utility interconnection submitted/.test(tl) && /Utility interconnection approved/.test(tl) && /follow-up/.test(tl), 'permits show on the customer timeline');
  // Portals: utilities and towns
  await p.evaluate(() => location.hash = '#/permits'); await p.waitForTimeout(400);
  let pv = await p.textContent('#portalDir');
  ok(/Eversource \(MA\)/.test(pv) && /National Grid \(MA\)/.test(pv) && /Unitil/.test(pv) && /PowerClerk/.test(pv), 'portal directory lists Eversource, National Grid and Unitil with how to log in');
  ok(await p.$('a[href^="https://www.eversource.com/"]'), 'Eversource link present');
  ok(/Lowell/.test(pv) && await p.$('#portalDir a[href*="google.com/search"]'), 'towns on open permits without a link offer Find portal');
  await p.click('#portalDir [data-act=portalSave][data-name="Lowell"]'); await p.waitForTimeout(200);
  await p.fill('.modal [name=url]', 'https://lowellma.viewpointcloud.com'); await p.fill('.modal [name=login]', 'password: secret123'); await p.click('.modal [data-save]'); await p.waitForTimeout(200);
  ok(await p.$('.modal'), 'saving a password is refused');
  await p.fill('.modal [name=login]', 'Account under permits@ company email'); await p.click('.modal [data-save]'); await p.waitForTimeout(300);
  d = await DB(); ok((d.portals || []).some(x => x.name === 'Lowell' && /viewpointcloud/.test(x.url)), 'Lowell portal saved for the team');
  ok(await p.$('tr a[href="https://lowellma.viewpointcloud.com"]'), 'Lowell permits now show the Portal button');
  await p.fill('#portalQ', 'unitil'); await p.waitForTimeout(500);
  pv = await p.textContent('#portalDir'); ok(/Unitil/.test(pv) && !/Eversource \(MA\)/.test(pv), 'portal search filters');
  // Setup page
  await p.evaluate(() => location.hash = '#/setup'); await p.waitForTimeout(600);
  const su = await p.textContent('#view');
  ok(/essentials done/.test(su) && /Import from HubSpot/.test(su) && /Google Calendar/.test(su) && /HighLevel/.test(su) && /Commission plans/.test(su), 'Setup page lists every step with its status');
  await p.evaluate(() => location.hash = '#/home'); await p.waitForTimeout(400);
  ok(/Finish setting up your workspace/.test(await p.textContent('#view')) && await p.$('.hm-setup a[href="#/setup"]'), 'owner Home shows the setup reminder (Begin setup) while steps are missing');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'PERMIT CHECKS FAILED' : 'PERMIT CHECKS PASSED');
  await b.close();
})();
