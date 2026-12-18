const { chromium } = require('playwright');
// Proposal builder: solar / roofing / HVAC pricing with Command Center formulas, bundle discount,
// branded customer proposal, saved as an estimate with its signing link.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/proposal.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1360, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(600);
  const DB = () => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
  const sum = () => p.textContent('#qbNums');
  await p.evaluate(() => location.hash = '#/quote'); await p.waitForTimeout(300);
  ok(/Proposals/.test(await p.textContent('#nav')) && !/Estimates|Proposal builder/.test(await p.textContent('#nav')), 'Proposals in the menu (Estimates and the separate builder entry are gone)');
  // Solar: 20 × 440 W at $3.50/W = $30,800; rep commission (3.50 − 3.10) × 8,800 = $3,520
  let s = await sum();
  ok(/\$30,800/.test(s), 'solar 8.8 kW at $3.50/W = $30,800');
  ok(/\$3,520\.00/.test(s), 'solar commission = (sell − $3.10 floor) × watts');
  await p.fill('[data-q="solar.ppw"]', '3.0'); await p.waitForTimeout(100);
  ok(/below the \$3\.10\/W floor/.test(await sum()), 'warns when price per watt is under the floor');
  await p.click('[data-act=qbSet][data-v="3.5"]'); await p.waitForTimeout(150);
  // Adders: ground mount $0.75/W on 8.8 kW = $6,600 and warning under 9 kW
  await p.click('.qb-svc details summary'); await p.check('[data-q="solar.adders.ground"]'); await p.waitForTimeout(200);
  s = await sum(); ok(/\$37,400/.test(s) && /9 kW/.test(s), 'ground mount adds $0.75/W and warns under 9 kW');
  await p.uncheck('[data-q="solar.adders.ground"]'); await p.waitForTimeout(200);
  // Roofing: 29.1 sq × 1.10 = 32.01 sq × $700 = $22,407; 35.7% net → 10% tier = $2,240.70
  await p.click('[data-act=qbSvc][data-k=roofing]'); await p.waitForTimeout(200);
  await p.fill('[data-q="roofing.sq"]', '29.1'); await p.waitForTimeout(150);
  s = await sum();
  ok(/\$22,407/.test(s), 'roof 29.1 sq + 10% waste at $700/sq = $22,407');
  ok(/\$2,240\.70/.test(s) && /10% tier/.test(s), 'roof commission tier 10% at 35% net margin');
  ok(/Bundle savings\s*−\$500/.test(s) && /\$52,707/.test(s), 'bundle discount $500 for a second service');
  // HVAC: Mitsubishi premium, 2 wall units on one multi-zone; price = COGS / (1 − 40% − 10%)
  await p.click('[data-act=qbSvc][data-k=hvac]'); await p.waitForTimeout(200);
  const hv = await p.evaluate(() => { const v = document.querySelector('#view').textContent; return v; });
  ok(/MXZ-2D20NLHZ|MUZ|MXZ/.test(hv) && /serves Living room, Primary bedroom/.test(hv), 'HVAC picks a Mitsubishi multi-zone for the two rooms');
  s = await sum();
  ok(/Bundle savings\s*−\$1,000/.test(s), 'bundle discount caps at $1,000');
  ok(/Est\. rebates/.test(s), 'Mass Save rebate shown for HVAC');
  // add a ducted air handler → its own outdoor unit
  await p.click('[data-act=qbRowAdd][data-t=a]'); await p.waitForTimeout(250);
  ok((await p.$$('.qb-row.od')).length === 2, 'ducted air handler gets its own outdoor unit');
  // save without customer
  await p.click('[data-act=qbSave]'); await p.waitForTimeout(200);
  ok(!(await DB()).estimates.some(e => e.proposal), 'needs a customer before saving');
  const cid = (await DB()).customers[0].id;
  await p.$eval('[data-q=customerId]', (s, v) => { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, cid); await p.waitForTimeout(250);
  await p.fill('[data-q=discount]', '250'); await p.fill('[data-q=notes]', 'Price includes the tree trimming we discussed.'); await p.waitForTimeout(150);
  const tot = await p.textContent('.qb-tot b');
  // Preview modal
  await p.click('[data-act=qbPreview]'); await p.waitForTimeout(300);
  let m = await p.textContent('.modal');
  ok(/HOME PROJECT PROPOSAL/i.test(m) && /Your investment/.test(m) && /Why Nexis Power/.test(m) && /What happens next/.test(m), 'branded customer preview (multi-page proposal)');
  ok(!/\bcommission\b/i.test(m) && !/margin/i.test(m) && !/COGS/.test(m), 'customer view hides commission and margin');
  await p.click('#qbPvSave'); await p.waitForTimeout(400);
  const d = await DB(), e = d.estimates.find(x => x.proposal);
  ok(e && e.customerId === cid, 'proposal saved as an estimate for the customer');
  const total = e.options[0].items.reduce((a, i) => a + i.qty * i.price, 0);
  ok(Math.abs(total - Number(tot.replace(/[$,]/g, ''))) < 1, `estimate total matches the builder (${tot})`);
  ok(e.proposal.internal.comm > 0 && !JSON.stringify(e.proposal.pub).match(/"comm"|cogs|margin|\bcommission\b/i), 'internal numbers kept out of the customer data');
  ok(e.deposit > 0 && Math.abs(total * e.deposit / 100 - 2000) < 1, 'deposit = $2,000 (largest service deposit)');
  const url = await p.evaluate(() => location.hash);
  ok(url === '#/proposal/' + e.id, 'opens the customer proposal after saving');
  const v = await p.textContent('#view');
  ok(/Everything in your project/.test(v) && /Ways to pay/.test(v) && /What happens next/.test(v) && /nexispower\.com/.test(v), 'proposal has included, payment options, next steps and website');
  ok(/HEAT Loan/.test(v) && /Mass Save/.test(v), 'HVAC shows HEAT Loan and Mass Save rebate');
  ok(/tree trimming/.test(v), 'advisor note on the proposal');
  // Cover photo + “Your equipment” with photos matching the brand
  const ph = await p.evaluate(async () => {
    const u = el => { const m = el && getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/); return m ? m[1] : ''; };
    const loads = src => new Promise(r => { const m = new Image(); m.onload = () => r(m.naturalWidth > 0); m.onerror = () => r(false); m.src = src; });
    const hero = u(document.querySelector('.nxd-cover .ph')), eq = [...document.querySelectorAll('.nxd-eq>div')];
    const srcs = [...eq.map(c => u(c.querySelector('.im'))).filter(Boolean), ...[...document.querySelectorAll('.nxd img')].map(i => i.src)];
    const ok = await Promise.all(srcs.map(loads));
    return { heroOk: hero ? await loads(hero) : false, hero, cards: eq.map(c => c.textContent), loaded: ok.filter(Boolean).length, total: srcs.length, gafLogo: !!document.querySelector('.nxd-prod img[src*="logo-gaf"]') };
  });
  ok(ph.heroOk && /solar-cover/.test(ph.hero), 'cover shows the solar house photo (first service)');
  ok(/Your equipment/.test(v) && ph.cards.some(t => /Solar panels/.test(t) && /JA Solar/.test(t)) && ph.cards.some(t => /Inverters/.test(t)) && /GAF Timberline HDZ®/.test(v) && ph.gafLogo, 'equipment lists the panel and inverter; roof shows the real GAF product and logo');
  ok(ph.cards.some(t => /Indoor · Wall unit/.test(t) && /Mitsubishi/.test(t)) && ph.cards.some(t => /Outdoor unit/.test(t) && /Mitsubishi/.test(t)), 'equipment lists the Mitsubishi indoor and outdoor units');
  ok(ph.total >= 5 && ph.loaded === ph.total, `proposal photos load (${ph.loaded}/${ph.total})`);
  ok(/Why Timberline HDZ®/.test(v) && /Why Enphase/.test(v) && /Why Mitsubishi Electric/.test(v) && /Covered twice over/.test(v), 'brand pages and warranties for each product');
  ok((await p.$$('.nxd-pg')).length >= 10 && /01 \/ \d\d/.test(v), `multi-page document with page numbers (${(await p.$$('.nxd-pg')).length} pages)`);
  ok(/^https?:\/\//.test(e.proposal.pub.hero) && e.proposal.pub.equipment.every(x => !x.img || /^https?:\/\//.test(x.img)), 'photo URLs are absolute so the portal can load them');
  // Estimate page links back
  await p.evaluate(id => location.hash = '#/estimate/' + id, e.id); await p.waitForTimeout(300);
  ok(await p.$('a[href="#/proposal/' + e.id + '"]') && await p.$('a[href="#/quote/' + e.id + '"]'), 'estimate links to the proposal and pricing');
  await p.click('[data-act=previewEst]'); await p.waitForTimeout(300);
  ok((await p.evaluate(() => location.hash)) === '#/proposal/' + e.id, 'Preview opens the branded proposal');
  // Edit pricing re-opens the inputs
  await p.evaluate(id => location.hash = '#/quote/' + id, e.id); await p.waitForTimeout(300);
  ok((await p.inputValue('[data-q="roofing.sq"]')) === '29.1' && await p.$('[data-q="hvac.rows.2.type"]'), 'editing restores every input');
  await p.fill('[data-q="roofing.sq"]', '30'); await p.waitForTimeout(100);
  await p.click('[data-act=qbSave]'); await p.waitForTimeout(300);
  const d2 = await DB(); ok(d2.estimates.filter(x => x.proposal).length === 1 && /30 sq/.test(d2.estimates.find(x => x.id === e.id).title), 'update keeps the same estimate');
  // From a deal
  const lead = d2.leads.find(l => l.division === 'roofing' && !['won', 'lost'].includes(l.stage));
  if (lead) { await p.evaluate(id => location.hash = '#/quote?lead=' + id, lead.id); await p.waitForTimeout(300);
    ok((await p.inputValue('[data-q=customerId]')) === lead.customerId && await p.$('[data-q="roofing.sq"]') && !(await p.$('[data-q="solar.ppw"]')), 'deal opens the builder with its customer and service'); }
  // Pricing settings
  await p.evaluate(() => location.hash = '#/quote'); await p.waitForTimeout(200);
  await p.click('[data-act=qbTab][data-t=pricing]'); await p.waitForTimeout(200);
  await p.fill('[data-p="solar.floor"]', '3.2'); await p.dispatchEvent('[data-p="solar.floor"]', 'change'); await p.waitForTimeout(150);
  ok((await DB()).settings.pricing.solar.floor === 3.2, 'admin changes the solar floor');
  // Account branding: own name and colors on every proposal
  ok(/Proposal branding/.test(await p.textContent('#view')) && /Product library/.test(await p.textContent('#view')), 'pricing has proposal branding, company profile and product library');
  await p.fill('[data-p="theme.name"]', 'Acme Roofing'); await p.dispatchEvent('[data-p="theme.name"]', 'change');
  await p.fill('[data-p="theme.accent"]', '#e85d04'); await p.dispatchEvent('[data-p="theme.accent"]', 'change'); await p.waitForTimeout(200);
  await p.click('[data-act=pvPreview]'); await p.waitForTimeout(400);
  const br = await p.evaluate(() => { const d = document.querySelector('.modal .nxd'); return { name: d.querySelector('.nxd-logo').textContent, ac: getComputedStyle(d).getPropertyValue('--ac').trim(), gaf: /Why Timberline/.test(d.textContent) }; });
  ok(br.name.includes('Acme Roofing') && br.ac === '#e85d04' && br.gaf, 'account brand name and color show on the sample proposal');
  await p.click('.modal [data-dismiss]'); await p.waitForTimeout(150);
  // Brand photo library: a Mitsubishi outdoor photo replaces the generic one
  ok(/Proposal photos/.test(await p.textContent('#view')) && await p.$('[data-ph-up="hvac.Midea.w"]'), 'pricing has a photo library with per-brand slots');
  await p.click('details:has([data-k="hvac.Mitsubishi.out"]) summary');
  await p.fill('[data-k="hvac.Mitsubishi.out"]', 'img/proposal/eq-panel.jpg'); await p.dispatchEvent('[data-k="hvac.Mitsubishi.out"]', 'change'); await p.waitForTimeout(150);
  ok((await DB()).settings.pricing.photos['hvac.Mitsubishi.out'] === 'img/proposal/eq-panel.jpg', 'admin sets a brand photo');
  await p.evaluate(() => location.hash = '#/quote'); await p.waitForTimeout(200);
  const ids = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')).estimates.find(x => x.proposal).id);
  await p.evaluate(id => location.hash = '#/quote/' + id, ids); await p.waitForTimeout(300);
  await p.click('[data-act=qbSave]'); await p.waitForTimeout(300);
  const eq2 = (await DB()).estimates.find(x => x.id === ids).proposal.pub.equipment;
  ok(eq2.some(x => /Outdoor/.test(x.label) && /eq-panel\.jpg$/.test(x.img)) && eq2.some(x => /Indoor/.test(x.label) && /eq-indoor\.jpg$/.test(x.img)), 'saved proposal uses the brand photo, generic photo for the rest');
  await p.evaluate(() => location.hash = '#/quote'); await p.waitForTimeout(200); await p.click('[data-act=qbTab][data-t=pricing]'); await p.waitForTimeout(200);
  await p.click('[data-act=qbTab][data-t=build]'); await p.click('[data-act=qbNew]'); await p.waitForTimeout(250);
  ok(/\$2,640\.00/.test(await sum()), 'new floor applies to the rep commission');
  // Mobile layout
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(200);
  const w = await p.evaluate(() => document.documentElement.scrollWidth); ok(w <= 392, `builder fits a phone (scrollWidth ${w})`);
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
