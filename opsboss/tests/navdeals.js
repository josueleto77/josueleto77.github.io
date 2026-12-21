const { chromium } = require('playwright');
// Navigation (one menu section open, Back inside the option, Dashboard on return) and deals
// (only the company's industry calculator, "Customer - Type" names, editable opportunity types).
// Run: serve the repo root on :8765 then `node opsboss/tests/navdeals.js`.
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(1500);
  const go = async h => { await p.evaluate(h => location.hash = h, h); await p.waitForTimeout(250); };
  const hash = () => p.evaluate(() => location.hash);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const mut = f => p.evaluate(f => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); new Function('d', f)(d); localStorage.setItem('opsboss.v1', JSON.stringify(d)); }, f);

  // ── Accordion menu ──
  await go('#/home');
  const groups = await p.$$('#nav details.nav-g');
  assert(groups.length >= 2, 'menu has collapsible sections');
  assert(await p.$$eval('#nav details.nav-g[open]', x => x.length) === 0, 'on the Dashboard every section is closed');
  await p.click('#nav details.nav-g:nth-of-type(1) > summary'); await p.waitForTimeout(150);
  await p.click('#nav details.nav-g:nth-of-type(2) > summary'); await p.waitForTimeout(150);
  assert(await p.$$eval('#nav details.nav-g[open]', x => x.length) === 1, 'opening a section closes the one that was open');

  // ── Back stays inside the option ──
  const d0 = await DB(); const inv = d0.invoices[0], cu = d0.customers[0];
  await go('#/invoices'); await go('#/invoice/' + inv.id);
  assert(!(await p.$eval('#backBtn', x => x.hidden)), 'Back button shows inside a record');
  assert(await p.$eval('#nav a.active', a => a.getAttribute('href')) === '#/invoices', 'menu keeps Invoices highlighted inside an invoice');
  await p.click('#backBtn'); await p.waitForTimeout(300);
  assert(await hash() === '#/invoices', 'Back from an invoice → Invoices list');
  await p.click('#backBtn'); await p.waitForTimeout(300);
  assert(await hash() === '#/home', 'Back from the list root → Dashboard');
  assert(await p.$eval('#backBtn', x => x.hidden), 'no Back button on the Dashboard');
  // Cross-section: Customers → customer, then jump to Invoices → invoice; Back never returns to Customers
  await go('#/customers'); await go('#/customer/' + cu.id); await go('#/invoices'); await go('#/invoice/' + inv.id);
  await p.click('#backBtn'); await p.waitForTimeout(300); assert(await hash() === '#/invoices', 'Back after switching section stays in the new section');
  await p.click('#backBtn'); await p.waitForTimeout(300); assert(await hash() === '#/home', '…and then goes to the Dashboard, not to Customers');
  // Browser / Android back follows the same rule
  await go('#/customers'); await go('#/invoices'); await go('#/invoice/' + inv.id);
  await p.goBack(); await p.waitForTimeout(500); assert(await hash() === '#/invoices', 'browser Back from the invoice → Invoices');
  await p.goBack(); await p.waitForTimeout(600); assert(await hash() === '#/home', 'browser Back from Invoices → Dashboard (skips Customers)');
  // Deep link into a record: Back goes to its list
  await p.evaluate(() => sessionStorage.setItem('tasquill.tab', '1'));
  await p.goto('http://localhost:8765/opsboss/?demo#/customer/' + cu.id); await p.reload(); await p.waitForTimeout(1500);
  await p.click('#backBtn'); await p.waitForTimeout(300); assert(await hash() === '#/customers', 'deep link to a customer: Back → Customers');

  // ── New tab / reopen → Dashboard; record links are kept ──
  const p2 = await b.newPage(); await p2.goto('http://localhost:8765/opsboss/?demo#/invoices'); await p2.waitForTimeout(1500);
  assert(await p2.evaluate(() => location.hash) === '#/home', 'opening the app in a new tab starts on the Dashboard');
  const p3 = await b.newPage(); await p3.goto('http://localhost:8765/opsboss/?demo#/invoice/' + inv.id); await p3.waitForTimeout(1500);
  assert(await p3.evaluate(() => location.hash) === '#/invoice/' + inv.id, 'a link to a specific record still opens that record');
  await p2.close(); await p3.close();

  // ── Coming back from the background → Dashboard, draft kept ──
  await go('#/customers'); await p.click('[data-act="newCustomer"]'); await p.waitForTimeout(300);
  await p.fill('#mform [name="name"]', 'Draft Person'); await p.waitForTimeout(100);
  const bgSwitch = async (ms) => p.evaluate(ms => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange'));
    const real = Date.now; Date.now = () => real() + ms;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange'));
    Date.now = real;
  }, ms);
  await bgSwitch(10000); await p.waitForTimeout(300);
  assert(await hash() === '#/customers' && await p.$('.modal'), 'a short switch (under a minute) changes nothing');
  await bgSwitch(5 * 60000); await p.waitForTimeout(500);
  assert(await hash() === '#/home' && !(await p.$('.modal')), 'back after 5 minutes → Dashboard, form closed');
  assert(await p.$$eval('#nav details.nav-g[open]', x => x.length) === 0, '…with the menu closed');
  await go('#/customers'); await p.click('[data-act="newCustomer"]'); await p.waitForTimeout(300);
  assert(await p.$('.draft-bar'), 'reopening the form offers the saved draft');
  await p.click('[data-draft="restore"]'); await p.waitForTimeout(100);
  assert(await p.inputValue('#mform [name="name"]') === 'Draft Person', 'Restore fills the form back in');
  await p.click('.modal [data-close]');

  // ── Deals: industry calculator ──
  await mut('d.settings.industries = ["solar"];'); await p.reload(); await p.waitForTimeout(1500);
  await go('#/leads'); await p.evaluate(() => document.querySelector('[data-act="newLead"]').click()); await p.waitForTimeout(400);
  const divs = await p.$$eval('#mform [name="division"] option', o => o.map(x => x.value));
  assert(divs.join() === 'solar', 'solar company: the deal only offers Solar');
  const cats = await p.$$eval('#mform [name="category"] optgroup', o => o.map(x => x.label));
  assert(cats.join() === 'Solar', 'solar company: only Solar opportunity types');
  assert(await p.$('.dl-box [data-dl="epc"]'), 'solar calculator (EPC / watts) shows');
  // Name = Customer - Type
  const cname = (await DB()).customers[0].name;
  await p.selectOption('#mform [name="category"]', 'solar:Solar System'); await p.waitForTimeout(100);
  await p.fill('.cp-box input', cname.slice(0, 5)); await p.waitForTimeout(200);
  await p.click('.cp-list .cp-it:not(.new)'); await p.waitForTimeout(200);
  assert(await p.inputValue('#mform [name="title"]') === `${cname} - Solar System`, 'opportunity name fills in as "Customer - Type"');
  await p.selectOption('#mform [name="category"]', 'solar:Solar Battery'); await p.waitForTimeout(100);
  assert(await p.inputValue('#mform [name="title"]') === `${cname} - Solar Battery`, 'changing the type updates the name');
  await p.fill('#mform [name="title"]', 'Big roof job'); await p.selectOption('#mform [name="category"]', 'solar:EV Charger'); await p.waitForTimeout(100);
  assert(await p.inputValue('#mform [name="title"]') === 'Big roof job', 'a name typed by hand is not overwritten');
  await p.click('.modal [data-close]');
  // Calculators page
  await go('#/tools'); const tabs = await p.$$eval('#view .tabs button', x => x.map(b => b.dataset.v));
  assert(tabs.join() === 'solar', 'Calculators page shows only Solar');
  // No industry → notice
  await mut('d.settings.industries = [];'); await p.reload(); await p.waitForTimeout(1500);
  await go('#/leads'); await p.evaluate(() => document.querySelector('[data-act="newLead"]').click()); await p.waitForTimeout(400);
  assert(await p.$('.dl-box .ind-warn') && !(await p.$('.dl-box [data-dl="epc"]')), 'no industry: the deal shows a notice instead of calculators');
  await p.click('.modal [data-close]');
  await go('#/tools'); assert(await p.$('#view .ind-warn') && !(await p.$('#view .tabs')), 'no industry: Calculators page shows the notice');
  // Settings: pick industries
  await go('#/settings');
  await p.check('[data-act-input="industry"][data-k="hvac"]'); await p.waitForTimeout(300);
  await p.check('[data-act-input="industry"][data-k="roofing"]'); await p.waitForTimeout(300);
  assert(JSON.stringify((await DB()).settings.industries) === '["hvac","roofing"]', 'Settings saves the company industries');
  await go('#/tools'); assert((await p.$$eval('#view .tabs button', x => x.map(b => b.dataset.v))).join() === 'roof,hvac', 'Calculators follow the chosen industries');
  // Opportunity types editable
  await go('#/pipelinesEdit');
  await p.fill('[data-act-input="oppTypes"][data-k="hvac"]', 'Mini split\nBoiler'); await p.dispatchEvent('[data-act-input="oppTypes"][data-k="hvac"]', 'change'); await p.waitForTimeout(300);
  assert(JSON.stringify((await DB()).settings.oppTypes.hvac) === '["Mini split","Boiler"]', 'opportunity types are saved from Settings › Pipelines');
  await go('#/leads'); await p.evaluate(() => document.querySelector('[data-act="newLead"]').click()); await p.waitForTimeout(400);
  const hv = await p.$$eval('#mform [name="category"] optgroup[label="HVAC"] option', o => o.map(x => x.textContent));
  assert(hv.join() === 'Mini split,Boiler', 'the deal form uses the edited types');
  await p.click('.modal [data-close]');

  assert(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
