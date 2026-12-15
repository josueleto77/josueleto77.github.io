const { chromium } = require('playwright');
// Invite link → choose password → the account opens automatically (no second sign-in).
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/invite-join.js`.
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const TOKEN = 'c'.repeat(64);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 850 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    let user = null; window.__signin = null;
    const rows = [{ coll: 'settings', id: 'main', data: { company: 'Nexis Power', counters: {}, wfSeeded: true } }];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: user ? list : [], error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: user ? list : [], error: null, count: user ? list.length : 0 }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: user ? { user, access_token: 't' } : null } }), getUser: async () => ({ data: { user } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}),
        signInWithPassword: async c => { window.__signin = c; user = { id: 'u9', email: c.email }; return { data: { user }, error: null }; } },
      rpc: async n => ({ data: n === 'opsboss_invite_info' ? { email: 'rita@example.com', role: 'sub', name: 'Rita Roofer' } : n === 'opsboss_claim' ? (user ? 'sub' : null) : n === 'opsboss_my_access' ? { role: 'sub', perms: null, techId: null } : null, error: null }),
      from: t => ({ select: () => q(t === 'opsboss_records' ? rows : []), upsert: async () => ({ error: null }), delete: () => ({ eq: () => ({ in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), createSignedUrls: async () => ({ data: [] }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  });
  let accept = null;
  await p.route('**/functions/v1/opsboss-accept-invite', r => { accept = JSON.parse(r.request().postData() || '{}'); r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'rita@example.com', existing: false }) }); });
  await p.goto('http://localhost:8765/opsboss/?invite=' + TOKEN); await p.waitForTimeout(1200);
  assert(/You’re invited as/.test(await p.textContent('#auth')) && /Contractor/.test(await p.textContent('#auth')), 'invite page shows the role');
  await p.fill('#jForm [name=password]', 'S3cure-pass!'); await p.click('#jSubmit'); await p.waitForTimeout(1500);
  assert(accept && accept.token === TOKEN && accept.password === 'S3cure-pass!', 'password sent with the invite token');
  const st = await p.evaluate(() => ({ signin: window.__signin, authHidden: document.getElementById('auth').hidden, url: location.search }));
  assert(st.signin && st.signin.email === 'rita@example.com', 'signs in automatically with the new password');
  assert(st.authHidden && !/invite=/.test(st.url), 'account opens (login screen closed, invite removed from the address)');
  assert(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})();
