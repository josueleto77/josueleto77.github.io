const { chromium } = require('playwright');
// Mejoras fase 1: customer picker on leads (autofill + new customer), opportunity types, Proposals replacing Estimates,
// proposal color + extra services, big Call/Text buttons logged to the history, help assistant, mobile More + help button.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/phase1.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1360, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const go = async h => { await p.evaluate(x => location.hash = x, h); await p.waitForTimeout(400); };
  let d = await DB(); const c0 = d.customers.find(c => c.phone && c.email) || d.customers[0];

  // ── Leads: search an existing customer → details fill in
  await go('#/pipeline'); await p.click('.hs-add'); await p.waitForTimeout(150); await p.click('.hs-dd [data-act="newLead"]'); await p.waitForSelector('.modal .cp-host input');
  ok(!(await p.isVisible('.modal select[name="customerId"]')), 'raw customer dropdown is replaced by the search box');
  await p.fill('.modal .cp-host input', c0.name.split(' ')[0]); await p.waitForSelector('.modal .cp-it:not(.new)');
  await p.click('.modal .cp-it:not(.new)');
  ok(await p.$eval('.modal select[name="customerId"]', s => s.value) === c0.id || /Details filled in/.test(await p.textContent('.modal .cp-sum')), 'picking a contact links it');
  ok(/Details filled in from the contact/.test(await p.textContent('.modal .cp-sum')), 'contact card shows their details');
  ok(!(await p.isVisible('.modal [name="newName"]')), 'new-customer fields stay hidden for an existing contact');
  // opportunity type grouped by category
  const groups = await p.$$eval('.modal select[name="category"] optgroup', g => g.map(x => x.label));
  ok(['Solar', 'Roof', 'HVAC'].every(x => groups.some(g => g.includes(x))), 'opportunity types grouped: ' + groups.join(', '));
  const opts = await p.$$eval('.modal select[name="category"] option', o => o.map(x => x.textContent));
  ok(['Solar and EV Charger', 'Reroof with Plywood', 'Water Heater', 'Flat Roof', 'Heat Pumps'].every(x => opts.includes(x)), 'all the requested types are listed');
  await p.selectOption('.modal select[name="category"]', 'hvac:Heat Pumps'); await p.waitForTimeout(150);
  ok(await p.$eval('.modal [name="title"]', i => i.value) === c0.name + ' - Heat Pumps', 'choosing a type fills the title as Customer - Type');
  const div = await p.$('.modal [name="division"]');
  if (div) ok(await div.evaluate(s => s.value) === 'hvac', 'choosing a type sets the service');
  await p.click('.modal [data-dismiss], .modal .btn:has-text("Cancel")').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(300);

  // ── Leads: new customer is created and linked
  await go('#/pipeline'); await p.click('.hs-add'); await p.waitForTimeout(150); await p.click('.hs-dd [data-act="newLead"]'); await p.waitForSelector('.modal .cp-host input');
  await p.fill('.modal .cp-host input', 'Zelda Quill'); await p.waitForSelector('.modal .cp-it.new'); await p.click('.modal .cp-it.new');
  ok(await p.isVisible('.modal [name="newName"]') && await p.$eval('.modal [name="newName"]', i => i.value) === 'Zelda Quill', 'New customer fills the typed name');
  await p.fill('.modal [name="newPhone"]', '(617) 555-0199'); await p.fill('.modal [name="newEmail"]', 'zelda@example.com');
  await p.fill('.modal [name="newAddress"]', '12 Elm St, Worcester, 01608');
  await p.selectOption('.modal select[name="category"]', 'solar:Solar and Battery'); await p.waitForTimeout(150);
  await p.click('.modal .btn.primary'); await p.waitForTimeout(500);
  d = await DB(); const zc = d.customers.find(c => c.name === 'Zelda Quill'); const zl = zc && d.leads.find(l => l.customerId === zc.id);
  ok(zc && zc.email === 'zelda@example.com' && zc.phone && /Elm/.test(zc.address || '') && /Worcester/.test(zc.city || ''), 'contact created with phone, email and address');
  ok(zl && zl.category === 'solar:Solar and Battery' && zl.title === 'Zelda Quill - Solar and Battery' && !('newName' in zl), 'deal linked to the new contact with its type');

  // ── Proposals replace Estimates
  const nav = await p.textContent('#nav, nav, .sidebar').catch(() => '');
  ok(/Proposals/.test(nav) && !/Estimates/.test(nav) && !/Proposal builder/.test(nav), 'menu shows Proposals (no Estimates / builder entry)');
  await go('#/estimates');
  ok(/Proposals/.test(await p.textContent('.page-head h1')), 'Proposals page title');
  await p.click('.page-head [data-act="newEstimate"]'); await p.waitForTimeout(600);
  ok((await p.evaluate(() => location.hash)).startsWith('#/quote'), 'New proposal opens the builder');
  ok(await p.$('.cp-host input') && !(await p.isVisible('select[data-q="customerId"]').catch(() => false)), 'proposal uses the customer search');
  await p.fill('.cp-host input', zc.name.split(' ')[0]); await p.waitForSelector('.cp-it:not(.new)'); await p.click('.cp-it:not(.new)'); await p.waitForTimeout(400);
  ok(/Zelda/.test(await p.textContent('.cp-sum')), 'proposal customer filled in');
  const extras = await p.$$eval('[data-act="qbExtra"]', x => x.map(e => e.textContent.trim()));
  ok(['Battery', 'EV Charger', 'Electric Upgrade'].every(x => extras.some(e => e.includes(x))), 'extra services as tap chips: ' + extras.join(', '));
  await p.click('[data-act="qbExtra"][data-k="ev"]'); await p.waitForTimeout(300);
  ok(await p.$('[data-act="qbExtra"][data-k="ev"].on'), 'tapping EV Charger selects it');
  const sw = await p.$$('.qb-sw[data-act="qbColor"]'); ok(sw.length >= 4, 'proposal color swatches');
  await sw[1].click(); await p.waitForTimeout(300);
  ok(await p.$$eval('.qb-sw.on', x => x.length) === 1, 'one color selected');

  // ── Call / Text logged to the contact history
  const cc = (await DB()).customers.find(c => c.phone);
  await go('#/customer/' + cc.id);
  ok(await p.$('.ct-bar [data-act="ctCall"]') && await p.$('.ct-bar [data-act="ctText"]'), 'customer page has big Call and Text buttons');
  await p.click('[data-act="ctCall"]').catch(() => {}); await p.waitForTimeout(600);
  d = await DB(); let cl = d.customers.find(c => c.id === cc.id).log || [];
  ok(cl[0] && cl[0].kind === 'call', 'Call is saved to the history');
  await p.goto('http://localhost:8765/opsboss/?demo#/customer/' + cc.id).catch(() => {}); await p.waitForSelector('[data-act="ctText"]');
  await p.click('[data-act="ctText"]'); await p.waitForSelector('#ctMsg');
  await p.click('.ct-quick .chip'); ok((await p.$eval('#ctMsg', t => t.value)).length > 10, 'quick message fills the text');
  await p.click('#ctSend').catch(() => {}); await p.waitForTimeout(600);
  d = await DB(); cl = d.customers.find(c => c.id === cc.id).log || [];
  ok(cl[0] && cl[0].kind === 'sms' && cl[0].text.length > 10, 'Text is saved to the history');
  await p.goto('http://localhost:8765/opsboss/?demo#/home').catch(() => {}); await p.waitForTimeout(800);
  const ld = (await DB()).leads.find(l => l.customerId === cc.id);
  if (ld) { await go('#/deal/' + ld.id); ok(await p.$('.ct-bar'), 'deal page has Call and Text too'); }

  // ── Mobile: More top-left, bottom button opens the help assistant
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  m.on('pageerror', e => errs.push('mobile: ' + e.message));
  await m.goto('http://localhost:8765/opsboss/?demo#/home'); await m.waitForTimeout(1500);
  ok(await m.isVisible('#tabbar [href="#/apps"]') && await m.isVisible('#coHead'), 'phone shows the company header and the Apps tab (replaces More)');
  const mb = await m.$eval('#menuBtn', e => e.getBoundingClientRect().left); ok(mb < 80, 'More sits at the top-left');
  ok(!(await m.$('#tabbar [data-tab-more]')), 'More is no longer in the bottom bar');
  await m.click('#fab'); await m.waitForSelector('.hb-modal');
  ok(!(await m.isVisible('#fabMenu.open').catch(() => false)), 'bottom button no longer opens the + menu');
  ok(/Help/.test(await m.textContent('.hb-modal')), 'help assistant opens (AI off → built-in guide)');
  await m.fill('#hbQ', 'how do I text a customer'); await m.press('#hbQ', 'Enter'); await m.waitForTimeout(300);
  ok(/Send text/.test(await m.textContent('#hbLog')), 'built-in guide answers step by step');
  await m.click('#hbSug .chip'); await m.waitForTimeout(200);
  ok(await m.$$eval('#hbLog .hb-steps', x => x.length) >= 2, 'suggestion chips answer too');
  ok(!(await m.$('#tasAiBtn')), 'no Tas.ai button while AI is not connected');

  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
