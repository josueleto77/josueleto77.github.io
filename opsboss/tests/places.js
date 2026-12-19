const { chromium } = require('playwright');
// Google Maps address autocomplete (mocked Places function), "New deal" button and Leads under Marketing.
// Run: serve the repo root on :8765, then `node opsboss/tests/places.js`.
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); };

async function session(b, role) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role }) => {
    const day = n => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + n); return x; }, ymd = d => d.toISOString().slice(0, 10);
    const job = (id, number, division, price, cost, extra) => ({ coll: 'jobs', id, data: { id, number, customerId: 'c1', division, title: division + ' job', techIds: [], status: 'scheduled', items: [{ id: 'i' + id, name: 'Contract', qty: 1, price, cost }], checklist: [], photos: [], createdAt: '2026-10-01T10:00:00Z', ...extra } });
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', lang: 'en', taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', address: '', createdAt: '2026-01-01T10:00:00Z' } },
    ];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async n => {
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_my_access') return { data: { role, perms: null, techId: '', company: { id: HOME, name: 'Nexis Power', home: true, status: 'active' }, superadmin: false }, error: null };
        return { data: null, error: null }; },
      from: t => ({ select: () => q(t === 'opsboss_records' ? recs : []), upsert: async () => ({ error: null }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }), getPublicUrl: x => ({ data: { publicUrl: x } }), createSignedUrls: async ps => ({ data: ps.map(x => ({ signedUrl: x })) }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { HOME, role });
  await p.route('**/functions/v1/opsboss-places', r => { const body = JSON.parse(r.request().postData() || '{}'); (p.places = p.places || []).push(body);
    const out = body.action === 'status' ? { configured: true } : body.action === 'autocomplete' ? { suggestions: [{ placeId: 'ChIJ_test_place_1', text: '12 Main St, Quincy, MA, USA', main: '12 Main St', secondary: 'Quincy, MA, USA' }, { placeId: 'ChIJ_test_place_2', text: '12 Main St, Braintree, MA, USA', main: '12 Main St', secondary: 'Braintree, MA, USA' }] }
      : { place: { street: '12 Main St', city: 'Quincy', state: 'MA', zip: '02169', formatted: '12 Main St, Quincy, MA 02169, USA', lat: 42.25, lng: -71.0 } };
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) }); });
  await p.route('**/functions/v1/opsboss-email', r => { const body = JSON.parse(r.request().postData() || '{}'); (p.mails = p.mails || []).push(body); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }); });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}


(async () => {
  const b = await chromium.launch();
  const { p, errs } = await session(b, 'owner');
  // New deal + Leads under Marketing
  await go(p, '#/home'); ok(/New deal/.test(await p.textContent('#view')) && !/New lead/.test(await p.textContent('.page-head')), 'home button says New deal');
  const navTop = await p.$$eval('#nav > a', a => a.map(x => x.textContent.trim()));
  ok(!navTop.includes('Leads'), 'Leads is not in the top menu');
  const mk = await p.$eval('#nav [data-navg="marketing"]', d => d.textContent);
  ok(/Leads/.test(mk), 'Leads sits under Marketing');
  ok(/Deal/.test(await p.textContent('#newMenu')), 'Create menu says Deal');
  // Customer form: type an address, pick a suggestion, city/zip filled
  await go(p, '#/customer/c1'); await p.click('[data-act="editCustomer"]'); await p.waitForTimeout(300);
  await p.click('.modal input[name="address"]'); await p.keyboard.type('12 Main', { delay: 30 }); await p.waitForTimeout(700);
  const opts = await p.$$eval('#plDD .pl-opt', o => o.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  ok(opts.length === 2 && /12 Main St ?Quincy, MA, USA/.test(opts[0]), 'suggestions appear under the address field');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  const v = await p.evaluate(() => ['address', 'city', 'zip'].map(k => (document.querySelector(`.modal [name="${k}"]`) || {}).value));
  ok(v[0] === '12 Main St, MA' && v[1] === 'Quincy' && v[2] === '02169', 'street, city and ZIP filled: ' + v.join(' | '));
  ok(!(await p.$('#plDD')), 'dropdown closes after picking');
  ok(p.places.some(x => x.action === 'details' && x.placeId === 'ChIJ_test_place_1' && x.session), 'details fetched with the session token');
  await p.click('.modal [data-save]'); await p.waitForTimeout(400);
  ok(/12 Main St, MA/.test(await p.textContent('#view')), 'address saved on the customer');
  // A form with a single address field gets the full address
  await go(p, '#/home'); await p.click('[data-act="newLead"]'); await p.waitForTimeout(400);
  const a = await p.$('.modal input[name="address"]');
  if (a) { await a.click(); await p.keyboard.type('12 Main', { delay: 30 }); await p.waitForTimeout(700); await p.click('#plDD .pl-opt'); await p.waitForTimeout(500);
    ok((await a.inputValue()) === '12 Main St, Quincy, MA 02169', 'single address field gets street, city, state and ZIP'); }
  else ok(true, 'deal form has no address field');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  // Deal form documents: owner sees every type, a sales rep only the electric bill
  const docsFor = async pg => { await pg.evaluate(() => { const m = document.getElementById('modalRoot'); if (m) m.innerHTML = ''; }); await go(pg, '#/home'); await pg.click('[data-act="newLead"]'); await pg.waitForTimeout(500); return pg.$$eval('.ld-doc-l', x => x.map(e => e.textContent)); };
  const own = await docsFor(p); ok(own.length > 1 && own.includes('Utility bill'), 'owner: all document types (' + own.join(', ') + ')');
  const s = await session(b, 'sales'); const rep = await docsFor(s.p);
  ok(rep.join(',') === 'Electric bill', 'sales rep: only the electric bill (' + rep.join(', ') + ')');
  await b.close();
})();
