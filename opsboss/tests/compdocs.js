const { chromium } = require('playwright');
// Company documents: folders (licenses, insurance, vehicles, contractor licenses, contractor insurance), required
// documents per technician / subcontractor, upload from "My documents" into the company folder, review, expirations.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/compdocs.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1360, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const in10 = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10), nextYear = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
  // folders
  await p.evaluate(() => location.hash = '#/compdocs'); await p.waitForTimeout(300);
  const f = await p.$$eval('[data-act=cdFolder]', e => e.map(x => x.textContent));
  ok(['Licenses', 'Insurance', 'Vehicles', 'Contractor licenses', 'Contractor insurance'].every(n => f.some(x => x.includes(n))), 'five company folders');
  ok(/Company documents/.test(await p.textContent('#nav')), 'Company documents in the menu');
  const v = await p.textContent('#view');
  ok(/Carlos Méndez/.test(v) && /Licenses · Missing/.test(v), 'team compliance shows what each technician is missing');
  // technician uploads from My documents
  await p.evaluate(() => location.hash = '#/mydocs'); await p.waitForTimeout(300);
  ok(/Required: upload Licenses, Insurance, Vehicles/.test(await p.textContent('#view')), 'technician sees the required documents');
  ok(/Google Calendar/.test(await p.textContent('#view')), 'technician can connect Google Calendar from My documents');
  await p.click('[data-act=cdUpload][data-f=licenses]'); await p.waitForTimeout(200);
  await p.fill('.modal [name=title]', 'MA Driver license'); await p.fill('.modal [name=number]', 'S12345678');
  await p.click('.modal [data-save]'); await p.waitForTimeout(200);
  ok(await p.$('.modal'), 'upload needs a file');
  await p.setInputFiles('#cdFile', { name: 'license.png', mimeType: 'image/png', buffer: PNG });
  await p.click('.modal [data-save]'); await p.waitForTimeout(200);
  ok(await p.$('.modal'), 'licenses need an expiration date');
  await p.fill('.modal [name=expires]', in10); await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  let d = await DB(); const doc = d.compdocs[0];
  ok(doc && doc.folder === 'licenses' && doc.techId === 't1' && doc.status === 'pending' && doc.expires === in10, 'document saved to the company Licenses folder, tagged to the technician, waiting for review');
  ok(/Waiting for review/.test(await p.textContent('#view')), 'technician sees it waiting for review');
  // office reviews
  await p.evaluate(() => location.hash = '#/home'); await p.waitForTimeout(300);
  for (let i = 0; i < 10 && await p.$('[data-act=tdMore]'); i++) { await p.click('[data-act=tdMore]'); await p.waitForTimeout(150); }
  ok(await p.$(`.td-row[data-td="cdrev:${doc.id}"]`) && await p.$('.td-row[data-td="cdmiss:t2"]'), 'Today: document to review and technicians missing documents');
  await p.evaluate(() => location.hash = '#/compdocs'); await p.waitForTimeout(300);
  await p.click('[data-act=cdFolder][data-v=licenses]'); await p.waitForTimeout(200);
  ok(/MA Driver license/.test(await p.textContent('.cd-row')) && /Expires in 10 days/.test(await p.textContent('.cd-row')), 'Licenses folder lists it with its expiration');
  await p.click(`[data-act=cdReview][data-id="${doc.id}"][data-s=rejected]`); await p.waitForTimeout(200);
  await p.fill('.modal [name=note]', 'Photo is blurry'); await p.click('.modal [data-save]'); await p.waitForTimeout(300);
  d = await DB(); ok(d.compdocs[0].status === 'rejected' && d.tasks.some(t => t.assignee === 't1' && /Upload again/.test(t.title)), 'rejected with a reason; the technician gets a task');
  await p.click(`[data-act=cdReview][data-id="${doc.id}"][data-s=approved]`); await p.waitForTimeout(300);
  d = await DB(); ok(d.compdocs[0].status === 'approved', 'approved');
  // subcontractor needs contractor documents
  await p.click('[data-act=cdFolder][data-v=""]'); await p.waitForTimeout(150);
  await p.selectOption('[data-act-input=cdKind][data-id=t4]', 'sub'); await p.waitForTimeout(300);
  ok(/Contractor insurance · Missing/.test(await p.textContent('#view')), 'subcontractor must upload contractor license and insurance');
  // required documents editable
  await p.click('[data-act=cdReqs]'); await p.waitForTimeout(200);
  await p.uncheck('[data-rq=tech][value=insurance]'); await p.click('#rqSave'); await p.waitForTimeout(200);
  d = await DB(); ok(!d.settings.docReqs.tech.includes('insurance'), 'required documents are editable');
  // company-level document from the office
  await p.click('[data-act=cdUpload]'); await p.waitForTimeout(200);
  await p.selectOption('.modal [name=folder]', 'contractor_insurance'); await p.fill('.modal [name=title]', 'Nexis Power GL certificate'); await p.fill('.modal [name=expires]', nextYear);
  await p.setInputFiles('#cdFile', { name: 'coi.pdf', mimeType: 'application/pdf', buffer: PNG }); await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  d = await DB(); ok(d.compdocs[0].techId === '' && d.compdocs[0].status === 'approved', 'office uploads company documents (approved directly)');
  await p.setViewportSize({ width: 390, height: 800 }); await p.evaluate(() => location.hash = '#/mydocs'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'My documents fits a phone');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  console.log(process.exitCode ? 'COMPANY DOCS CHECKS FAILED' : 'COMPANY DOCS CHECKS PASSED');
  await b.close();
})();
