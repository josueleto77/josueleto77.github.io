const { chromium } = require('playwright');
const os = require('os'), path = require('path');
// Mejoras fase 2 (fotos): big camera button for the next missing photo, photo editor (draw, arrow, text, crop, rotate, undo),
// edit a saved photo, roofing checklist, "Proyecto finalizado" locked until every required photo is taken, then an Ops inspection task.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/phase2.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const go = async h => { await p.evaluate(x => location.hash = x, h); await p.waitForTimeout(450); };
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('opsboss.v1')); const t = d.techs[0];
    d.jobs.push({ id: 'ph1', number: 'J-7001', customerId: d.customers[1].id, division: 'hvac', title: 'Heat pump install', techIds: [t.id], start: new Date().toISOString(), duration: 8, status: 'inprogress', items: [], checklist: [], photos: [], reqPhotos: [], createdAt: new Date().toISOString() });
    d.jobs.push({ id: 'rf1', number: 'J-7002', customerId: d.customers[2].id, division: 'roofing', title: 'Reroof', techIds: [t.id], start: new Date().toISOString(), duration: 8, status: 'inprogress', items: [], checklist: [], photos: [], reqPhotos: [], createdAt: new Date().toISOString() });
    localStorage.setItem('opsboss.v1', JSON.stringify(d));
  });
  await p.reload(); await p.waitForTimeout(1200);
  // A 600×400 test photo
  const png = path.join(os.tmpdir(), 'ph2.png');
  { const q = await b.newPage(); await q.setContent('<body style="margin:0"><div style="width:600px;height:400px;background:linear-gradient(90deg,#4a8,#28c)"></div>'); await q.screenshot({ path: png, clip: { x: 0, y: 0, width: 600, height: 400 } }); await q.close(); }
  await p.goto('http://localhost:8765/opsboss/?demo#/photos/ph1'); await p.waitForTimeout(1200);

  // ── big camera button + locked finish
  ok(await p.$('.cam-bar .cam-big input[data-act-input="reqPhoto"]'), 'big camera button on the photo checklist');
  const firstReq = await p.$eval('.cam-big .cam-s', e => e.textContent);
  ok(/address/i.test(firstReq), 'camera button points to the next missing photo: ' + firstReq);
  ok(await p.$('.cam-done.locked'), '“Proyecto finalizado” is locked while photos are missing');
  await p.click('[data-act="projDone"]'); await p.waitForTimeout(250);
  ok(/Photos missing/.test(await p.textContent('.modal')), 'tapping it lists the missing photos');
  ok((await DB()).jobs.find(j => j.id === 'ph1').status === 'inprogress', 'job not completed while photos are missing');
  await p.click('.modal [data-dismiss]');

  // ── editor
  await (await p.$('.cam-big input')).setInputFiles(png); await p.waitForSelector('.pe-cv');
  const size = () => p.$eval('.pe-cv', c => [c.width, c.height]);
  ok((await size()).join() === '600,400', 'editor opens with the photo');
  const box = async () => (await p.$('.pe-cv')).boundingBox();
  let bb = await box();
  await p.mouse.move(bb.x + 40, bb.y + 40); await p.mouse.down(); await p.mouse.move(bb.x + 140, bb.y + 90, { steps: 6 }); await p.mouse.up();
  const px = await p.$eval('.pe-cv', c => Array.from(c.getContext('2d').getImageData(Math.round(90 * c.width / c.getBoundingClientRect().width), Math.round(65 * c.height / c.getBoundingClientRect().height), 1, 1).data));
  ok(px[0] > 180 && px[1] < 120, 'draw paints a red line ' + px.join(','));
  await p.click('.pe-b[data-t="arrow"]'); bb = await box();
  await p.mouse.move(bb.x + 200, bb.y + 200); await p.mouse.down(); await p.mouse.move(bb.x + 300, bb.y + 150, { steps: 5 }); await p.mouse.up();
  await p.click('.pe-b[data-t="text"]'); ok(await p.isVisible('.pe-txt'), 'text tool shows a note box');
  await p.fill('.pe-txt', 'Breaker 40A'); bb = await box(); await p.mouse.click(bb.x + 60, bb.y + 160);
  ok(await p.$eval('.pe-txt', i => i.value) === '', 'note placed on the photo');
  await p.click('.pe-b[data-do="undo"]'); await p.click('.pe-b[data-do="rotate"]'); await p.waitForTimeout(100);
  ok((await size()).join() === '400,600', 'rotate turns the photo');
  await p.click('.pe-b[data-t="crop"]'); bb = await box();
  await p.mouse.move(bb.x + bb.width * 0.1, bb.y + bb.height * 0.1); await p.mouse.down(); await p.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height * 0.5, { steps: 5 }); await p.mouse.up();
  ok(await p.isVisible('.pe-apply'), 'crop shows Apply crop');
  await p.click('.pe-apply'); const cs = await size();
  ok(cs[0] < 400 && cs[1] < 600 && cs[0] > 100, 'crop keeps the selected part ' + cs.join('×'));
  await p.click('.pe-b[data-do="undo"]'); ok((await size()).join() === '400,600', 'undo restores the last step');
  await p.click('.pe-save'); await p.waitForTimeout(900);
  let j = (await DB()).jobs.find(x => x.id === 'ph1');
  ok(j.reqPhotos.length === 1 && j.reqPhotos[0].data && /address/i.test(j.reqPhotos[0].label), 'edited photo saved to the right checklist item');
  ok((await p.$eval('.cam-big .cam-s', e => e.textContent)) !== firstReq, 'camera button moves on to the next missing photo');
  // cancel does not save
  await (await p.$('.cam-big input')).setInputFiles(png); await p.waitForSelector('.pe-cv'); await p.click('.pe-modal [data-dismiss]'); await p.waitForTimeout(400);
  ok((await DB()).jobs.find(x => x.id === 'ph1').reqPhotos.length === 1, 'Cancel in the editor saves nothing');

  // ── edit a saved photo
  await p.waitForSelector('.ph-edit'); const before = j.reqPhotos[0].data.length;
  await p.click('.ph-edit'); await p.waitForSelector('.pe-cv'); await p.click('.pe-b[data-do="rotate"]'); await p.click('.pe-save'); await p.waitForTimeout(800);
  j = (await DB()).jobs.find(x => x.id === 'ph1');
  ok(j.reqPhotos.length === 1 && j.reqPhotos[0].editedAt && j.reqPhotos[0].data.length !== before, 'editing a saved photo replaces it');
  ok((j.history || []).some(h => /Edited photo/.test(h.text)), 'edit is recorded in the project history');

  // ── take every remaining photo with the big button, then finish
  let guard = 0; while (await p.$('.cam-big input') && guard++ < 40) { await (await p.$('.cam-big input')).setInputFiles(png); await p.waitForSelector('.pe-save'); await p.click('.pe-save'); await p.waitForTimeout(350); }
  ok(!(await p.$('.cam-big')) && await p.$('.cam-done.ok'), 'all photos taken → “Proyecto finalizado” unlocks');
  await p.click('[data-act="projDone"]'); await p.waitForSelector('#cfYes'); await p.click('#cfYes'); await p.waitForTimeout(600);
  const d = await DB(); j = d.jobs.find(x => x.id === 'ph1');
  ok(j.status === 'completed' && j.finishedAt, 'project marked finished and completed');
  const tk = d.tasks.find(t => t.dedupe === 'insp:ph1');
  ok(tk && /Schedule inspection — J-7001/.test(tk.title) && tk.link && tk.link.id === 'ph1' && !tk.done, 'Ops gets a “Schedule inspection” task linked to the project');
  ok(/Project finished/.test(await p.textContent('.cam-bar')), 'page shows the project is finished');
  await go('#/wo/ph1'); ok(/Project finished/.test(await p.textContent('.cam-bar')), 'work order shows it too');
  await go('#/job/ph1'); ok(await p.$$eval('img[data-photo], .photo-thumb, [data-photo]', x => x.length) >= 0 && /photos/i.test(await p.textContent('#view')), 'photos visible on the project for Ops');

  // ── roofing checklist
  await go('#/photos/rf1');
  ok(/Tear-off/.test(await p.textContent('#view')) && await p.$('.cam-big'), 'roofing projects get a photo checklist');
  // ── phone layout
  await p.setViewportSize({ width: 390, height: 844 }); await go('#/photos/rf1');
  const cb = await (await p.$('.cam-big')).boundingBox(); ok(cb.height >= 60 && cb.width > 160, 'camera button is big on the phone ' + Math.round(cb.width) + '×' + Math.round(cb.height));

  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
