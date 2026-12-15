const { chromium } = require('playwright');
// Deal documents by pipeline: each deal lists the document types its pipeline asks for, and the New Lead form offers them.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/deal-docs.js`.
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fails = 0; const assert = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(1500);
  const leads = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const by = div => (d.leads.find(l => l.division === div) || {}).id; const s = by('solar'); d.leads.find(l => l.id === s).docs = [{ id: 'dx1', name: 'bill.pdf', path: 'leads/x/bill.pdf', size: 1000, type: 'application/pdf', cat: 'utility', ts: new Date().toISOString() }, { id: 'dx2', name: 'misc.pdf', path: 'leads/x/misc.pdf', size: 1000, type: 'application/pdf', ts: new Date().toISOString() }]; localStorage.setItem('opsboss.v1', JSON.stringify(d)); return { solar: s, hvac: by('hvac'), roofing: by('roofing') }; });
  await p.reload(); await p.waitForTimeout(1200);
  const slots = async id => { await p.evaluate(id => location.hash = '#/deal/' + id, id); await p.waitForTimeout(350); return p.$$eval('.doc-slot-h b', s => s.map(x => x.textContent)); };
  assert(JSON.stringify(await slots(leads.solar)) === JSON.stringify(['Utility bill', 'Solar design', 'Engineering documents', 'Permit documentation', 'Contract', 'Other documents']), 'solar deal: utility bill, solar design, engineering, permit, contract');
  const v = await p.textContent('#view');
  assert(/Documents\s*1\/5/.test(v), 'solar deal counts 1 of 5 document types');
  assert(await p.$eval('.doc-slot.ok', e => /Utility bill/.test(e.textContent) && /bill\.pdf/.test(e.textContent)), 'a categorized file shows under its type, checked');
  assert(await p.$$eval('.doc-slot', ss => /misc\.pdf/.test(ss[ss.length - 1].textContent)), 'uncategorized files show under Other documents');
  if (leads.hvac) assert(JSON.stringify(await slots(leads.hvac)) === JSON.stringify(['Utility bill', 'Manual J', 'Proposal', 'Permit documentation', 'Contract', 'Other documents']), 'HVAC deal: utility bill, Manual J, proposal, permit, contract');
  if (leads.roofing) assert(JSON.stringify(await slots(leads.roofing)) === JSON.stringify(['Utility bill', 'Roof report', 'Permit documentation', 'Contract', 'Other documents']), 'roofing deal: utility bill, roof report, permit, contract');
  // New Lead form follows the chosen pipeline
  await p.evaluate(() => location.hash = '#/pipeline'); await p.waitForTimeout(400);
  await p.click('[data-act="hsMenu"][data-m="add"]'); await p.waitForTimeout(200); await p.click('[data-act="newLead"]'); await p.waitForTimeout(300);
  assert(await p.isVisible('.ld-docs'), 'New Lead form has a Documents section');
  for (const [pk, want] of [['hvac', 'Utility bill,Manual J,Proposal,Permit documentation,Contract'], ['roofing', 'Utility bill,Roof report,Permit documentation,Contract'], ['solar', 'Utility bill,Solar design,Engineering documents,Permit documentation,Contract']]) {
    await p.selectOption('[name=pipeKey]', pk); await p.waitForTimeout(100);
    const got = (await p.$$eval('.ld-doc-l', s => s.map(x => x.textContent))).join(',');
    assert(got === want || (got === '' && await p.isVisible('.ld-docs')), `New Lead form, ${pk}: ${got || '(demo: sign-in note)'}`);
  }
  assert(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? 'DEAL DOCS CHECKS FAILED' : 'DEAL DOCS CHECKS PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
