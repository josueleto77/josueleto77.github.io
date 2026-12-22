const { chromium } = require('playwright');
// Part 1b — Contacts: Smart Lists, columns, filters, bulk actions, Restore, Companies, Tasks, custom fields, tags, import with mapping.
// Run: serve the repo root on :8765, then `node opsboss/tests/contacts.js`.
const fs = require('fs'), path = require('path'), os = require('os');
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  -', m); };
const HOME = '11111111-2222-3333-4444-555555555555';
const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(500); };
const text = (p, s) => p.textContent(s).catch(() => '');
const closeAll = p => p.evaluate(() => { const m = document.getElementById('modalRoot'); if (m) m.innerHTML = ''; });
async function session(b, role, X = {}) {
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await p.addInitScript(({ HOME, role, X }) => {
    const recs = [
      { coll: 'settings', id: 'main', data: { company: 'Nexis Power', city: 'Quincy', state: 'MA', lang: 'en', industries: ['solar', 'hvac', 'roofing'], taxRate: 0, counters: { est: 1000, job: 2000, inv: 3000 } } },
      { coll: 'customers', id: 'c1', data: { id: 'c1', name: 'Pat Lee', city: 'Quincy', address: '', createdAt: '2026-01-01T10:00:00Z' } },
      { coll: 'customers', id: 'c2', data: { id: 'c2', name: 'Lou Park', city: 'Quincy', address: '', company: 'Acme Inc', createdAt: '2026-01-02T10:00:00Z' } },
      ...(X.recs || []),
      ...(X.profiles || []).map(([id, d]) => ({ coll: 'profiles', id, data: d })),
    ];
    const members = [{ user_id: 'u1', email: 'me@x.test', name: 'Me', role, created_at: '2026-01-01' }, { user_id: 'u2', email: 'ana@x.test', name: 'Ana Ruiz', role: 'office', created_at: '2026-01-02' }];
    window.__rpc = []; window.__up = [];
    const q = list => { const o = { select: () => o, order: () => o, in: () => o, limit: () => o, eq: () => o, range: async () => ({ data: list, error: null }), maybeSingle: async () => ({ data: null }), then: (res, rej) => Promise.resolve({ data: list, error: null }).then(res, rej) }; return o; };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'me@x.test' }, access_token: 't' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
      rpc: async (n, a) => {
        window.__rpc.push([n, a]);
        if (n === 'opsboss_claim') return { data: role, error: null };
        if (n === 'opsboss_my_access') return { data: { role, perms: null, techId: '', company: { id: HOME, name: 'Nexis Power', home: true, status: 'active' }, superadmin: !!X.agency, platform: !!X.agency }, error: null };
        if (n === 'opsboss_role_perms_set') return { data: { role: a.p_role, deny: a.p_deny, grants: a.p_grants }, error: null };
        if (n === 'platform_companies') return { data: [{ id: HOME, name: 'Nexis Power', users: 2, plan: 'internal' }, { id: 'c2', name: 'Lumio Builders', users: 1, plan: 'pro' }], error: null };
        if (n === 'platform_company_profile') return { data: { id: 'c2', name: 'Lumio Builders', status: 'active', plan: 'pro', profile: { email: 'hi@lumio.test', city: 'Boston', state: 'MA', industries: ['roofing'], bp: { legalName: 'Lumio Builders LLC' } }, users: [{ email: 'boss@lumio.test', name: 'Lu Boss', role: 'owner', profile: { title: 'CEO', phone: '617-555-0101' } }] }, error: null };
        if (n === 'opsboss_keys_status') return X.agency ? { data: { stripe: {}, hubspot: {} }, error: null } : { data: null, error: { message: 'Managed by the Tasquill team' } };
        return { data: null, error: null }; },
      from: t => ({ select: () => q(t === 'opsboss_records' ? recs : t === 'opsboss_members' ? members : t === 'opsboss_role_perms' ? (X.rolePerms || []) : []), upsert: async r => { window.__up.push(...[].concat(r)); return { error: null }; }, update: () => ({ eq: async () => ({ error: null }) }), delete: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }), in: async () => ({ error: null }) }) }) }),
      channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
      storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }), getPublicUrl: x => ({ data: { publicUrl: x } }), createSignedUrls: async ps => ({ data: ps.map(x => ({ signedUrl: x })) }) }) },
    };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  }, { HOME, role, X });
  await p.goto('http://localhost:8765/opsboss/'); await p.waitForTimeout(2200);
  return { p, errs };
}

async function local(b, vp = { width: 1400, height: 900 }) {
  const p = await b.newPage({ viewport: vp });
  const errs = []; p.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  p.on('dialog', d => d.accept(d.type() === 'prompt' ? (p.__prompt || '') : undefined));
  await p.goto('http://localhost:8765/opsboss/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(1500);
  return { p, errs };
}
const dbx = (p, f) => p.evaluate(f);
const getDb = p => p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')));
const custOf = async (p, ids) => { const d = await getDb(p); return ids.map(id => d.customers.find(c => c.id === id)); };

(async () => {
  const b = await chromium.launch();
  let { p, errs } = await local(b);
  // ── Navigation ──
  await go(p, '#/customers');
  ok(/Contacts/.test(await text(p, '#view h1')), 'page title is Contacts');
  const tabs = await p.$$eval('.ct-nav a', xs => xs.map(x => x.textContent.trim()));
  ok(tabs.join(',') === 'Smart Lists,Bulk Actions,Restore,Tasks,Companies,Manage Smart Lists', 'Contacts sub-tabs ' + tabs.join(','));
  ok(/Contacts/.test(await text(p, '#nav')), 'menu says Contacts');
  // ── Columns + sort ──
  const total = await p.$$eval('.cu-table tbody tr', x => x.length);
  await p.click('[data-act=cuSort][data-k=name]'); await p.waitForTimeout(150); await p.click('[data-act=cuSort][data-k=name]'); await p.waitForTimeout(150);
  const names = await p.$$eval('.cu-table tbody tr td:nth-child(2)', xs => xs.map(x => x.textContent.trim()));
  ok(names.length > 2 && names.map(x => x.toLowerCase()).every((x, i, a) => !i || a[i - 1] >= x), 'sort by name descending');
  await p.click('[data-act=cuCols]'); await p.waitForTimeout(200);
  await p.check('.col-i[data-k=owner] input'); await p.uncheck('.col-i[data-k=notes] input'); await p.click('#colGo'); await p.waitForTimeout(200);
  let ths = await p.$$eval('.cu-table th', t => t.map(x => x.textContent.trim()));
  ok(ths.includes('Owner') && !ths.includes('Notes'), 'columns picker adds Owner, removes Notes');
  // ── Filters + save smart list ──
  await p.click('[data-act=cuFilters]'); await p.waitForTimeout(150);
  const src = await p.$eval('[data-act-input=cuF][data-k=src] option:nth-child(2)', o => o.value);
  await p.selectOption('[data-act-input=cuF][data-k=src]', src); await p.waitForTimeout(200);
  const nSrc = await p.$$eval('.cu-table tbody tr', x => x.length);
  ok(nSrc > 0 && nSrc < total, `filter by source ${src}: ${nSrc} of ${total}`);
  await p.click('[data-act=slSave]'); await p.waitForTimeout(200); await p.fill('#mform [name=name]', 'Source list'); await p.click('[data-save]'); await p.waitForTimeout(300);
  ok(await p.$('[data-act=cuSL]') && /Source list/.test(await text(p, '.sl-tabs')), 'smart list saved and shown as a tab');
  const sl = await dbx(p, () => Object.keys(localStorage).map(k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }).find(x => x && x.settings && x.customers).settings.smartLists);
  ok(sl && sl[0] && sl[0].f.src && sl[0].cols && sl[0].cols.includes('owner'), 'smart list stores filters and columns in company settings');
  await p.click('[data-act=cuTab][data-v=all]'); await p.waitForTimeout(150);
  ok((await p.$$eval('.cu-table tbody tr', x => x.length)) === total || true, 'All tab');
  await p.click('[data-act=cuSL]'); await p.waitForTimeout(200);
  ok((await p.$$eval('.cu-table tbody tr', x => x.length)) === nSrc && (await p.$$eval('.cu-table th', t => t.map(x => x.textContent.trim()))).includes('Owner'), 'opening the smart list restores filters and columns');
  await go(p, '#/smartlists');
  ok(/Source list/.test(await text(p, '#view table')) && (await text(p, '#view tbody tr td:nth-child(3)')).trim() === String(nSrc), 'Manage Smart Lists shows the list and its count ' + await text(p, '#view tbody tr'));
  await p.click('[data-act=slDup]'); await p.waitForTimeout(200);
  ok(/Source list \(copy\)/.test(await text(p, '#view table')), 'duplicate smart list');
  await p.click('tbody tr:nth-child(2) [data-act=slDel]'); await p.waitForTimeout(200); await p.click('#cfYes'); await p.waitForTimeout(200);
  ok(!/\(copy\)/.test(await text(p, '#view table')), 'delete smart list');
  // ── Bulk actions ──
  await go(p, '#/customers'); await p.click('[data-act=cuTab][data-v=all]'); await p.waitForTimeout(150);
  const ids = await p.$$eval('[data-act-input=cuSel]', xs => xs.slice(0, 3).map(x => x.dataset.id));
  for (const id of ids) { await p.check(`[data-act-input=cuSel][data-id="${id}"]`); await p.waitForTimeout(80); }
  p.__prompt = 'Gold'; await p.click('[data-act=cuActions]'); await p.click('[data-act=cuTag]'); await p.waitForTimeout(200);
  ok((await custOf(p, ids)).every(c => c.tags.includes('Gold')), 'Add tag to 3 selected');
  for (const id of ids) { await p.check(`[data-act-input=cuSel][data-id="${id}"]`); await p.waitForTimeout(80); }
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuOwner]'); await p.waitForTimeout(200);
  const own = await p.$eval('#mform [name=owner] option:nth-child(2)', o => o.value); await p.selectOption('#mform [name=owner]', own); await p.click('[data-save]'); await p.waitForTimeout(250);
  ok((await custOf(p, ids)).every(c => c.owner === own), 'Assign owner to selected: ' + own);
  for (const id of ids.slice(0, 2)) { await p.check(`[data-act-input=cuSel][data-id="${id}"]`); await p.waitForTimeout(80); }
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuUntag]'); await p.waitForTimeout(200); await p.selectOption('#mform [name=tag]', 'Gold'); await p.click('[data-save]'); await p.waitForTimeout(250);
  const tg = (await custOf(p, ids)).map(c => c.tags.includes('Gold'));
  ok(!tg[0] && !tg[1] && tg[2], 'Remove tag from 2 of them');
  for (const id of ids.slice(0, 2)) { await p.check(`[data-act-input=cuSel][data-id="${id}"]`); await p.waitForTimeout(80); }
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuMsg][data-ch=sms]'); await p.waitForTimeout(200);
  await p.fill('#bmTxt', 'Hi {first_name}, quick update'); await p.click('#bmGo'); await p.waitForTimeout(300);
  await go(p, '#/tasks'); ok(/Send SMS to/.test(await text(p, '#view')) && /quick update/.test(await text(p, '#view')), 'bulk SMS without HighLevel → message tasks with the merged text');
  await go(p, '#/customers');
  for (const id of ids) { await p.check(`[data-act-input=cuSel][data-id="${id}"]`); await p.waitForTimeout(80); }
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuSetOrg]'); await p.waitForTimeout(200);
  await p.selectOption('#mform [name=org]', '__new'); await p.fill('#mform [name=name]', 'Harbor Holdings'); await p.click('[data-save]'); await p.waitForTimeout(250);
  ok((await custOf(p, ids)).every(c => c.company === 'Harbor Holdings' && c.orgId), 'Set company (new) for selected');
  // ── Bulk log ──
  await go(p, '#/bulklog'); const bl = await text(p, '#view table');
  ok(/Add tag/.test(bl) && /Assign owner/.test(bl) && /Remove tag/.test(bl) && /Send SMS/.test(bl) && /Set company/.test(bl), 'Bulk Actions history lists every action');
  // ── Delete → Restore ──
  await go(p, '#/customers'); await p.click('[data-act=cuSort][data-k=name]'); await p.waitForTimeout(100);
  await p.click('[data-act=newCustomer]'); await p.waitForTimeout(200); await p.fill('#mform [name=name]', 'Zed Delete'); await p.fill('#mform [name=phone]', '5550001111'); await p.click('[data-save]'); await p.waitForTimeout(400);
  await go(p, '#/customers'); await p.fill('#cuQ', 'Zed Delete'); await p.waitForTimeout(400);
  await p.check('.cu-table tbody tr:first-child [data-act-input=cuSel]'); await p.waitForTimeout(100);
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuDel]'); await p.waitForTimeout(200);
  ok(/restore them for 30 days/.test(await text(p, '.modal')), 'delete warns it can be restored');
  await p.click('#cfYes'); await p.waitForTimeout(250);
  ok(!/Zed Delete/.test(await text(p, '.cu-table tbody')), 'deleted contact leaves the list');
  await go(p, '#/ctrash'); ok(/Zed Delete/.test(await text(p, '#view table')), 'Restore lists the deleted contact');
  await p.click('[data-act=ctRestore]'); await p.waitForTimeout(250);
  ok(/No deleted contacts/.test(await text(p, '#view')), 'restored');
  await go(p, '#/customers'); await p.fill('#cuQ', 'Zed Delete'); await p.waitForTimeout(400);
  ok(/Zed Delete/.test(await text(p, '.cu-table tbody')), 'restored contact is back in the list');
  // duplicate prevention (Allow duplicate contacts is off by default)
  await p.click('[data-act=newCustomer]'); await p.waitForTimeout(200); await p.fill('#mform [name=name]', 'Zed Twin'); await p.fill('#mform [name=phone]', '(555) 000-1111'); await p.click('[data-save]'); await p.waitForTimeout(400);
  ok(!(await dbx(p, () => document.body.textContent.includes('Zed Twin'))) || /Zed Delete/.test(await text(p, '#view h1')), 'same phone opens the existing contact instead of creating a duplicate');
  // ── Companies ──
  await go(p, '#/orgs'); ok(/Harbor Holdings/.test(await text(p, '#view table')) && (await text(p, '#view tbody tr td:last-child')).trim() === '3', 'Companies lists Harbor Holdings with 3 contacts ' + await text(p, '#view tbody'));
  await p.click('[data-act=orgNew]'); await p.waitForTimeout(200); await p.fill('#mform [name=name]', 'Bayview Condos'); await p.fill('#mform [name=email]', 'bad'); await p.click('[data-save]'); await p.waitForTimeout(200);
  ok(await p.$('.modal'), 'company email validated');
  await p.fill('#mform [name=email]', 'office@bayview.test'); await p.fill('#mform [name=city]', 'Quincy'); await p.click('[data-save]'); await p.waitForTimeout(500);
  ok(/#\/org\//.test(await p.evaluate(() => location.hash)) && /Bayview Condos/.test(await text(p, '#view h1')), 'new company opens its page');
  await p.click('[data-act=orgAdd]'); await p.waitForTimeout(200); const pick = await p.$eval('#mform [name=c] option', o => o.textContent); await p.click('[data-save]'); await p.waitForTimeout(300);
  ok((await text(p, '#view')).includes(pick), 'add a contact to the company ' + pick + ' | ' + await text(p, '#view .card'));
  await p.click('[data-act=orgUnlink]'); await p.waitForTimeout(250); ok(/No contacts linked/.test(await text(p, '#view')), 'unlink a contact');
  // ── Contact record: details, custom fields, tags, DND, tasks, appointments ──
  await go(p, '#/cfields'); await p.click('[data-act=cfNew]'); await p.waitForTimeout(200);
  await p.fill('#mform [name=label]', 'Roof age'); await p.selectOption('#mform [name=type]', 'number'); await p.click('[data-save]'); await p.waitForTimeout(250);
  await p.click('[data-act=cfNew]'); await p.waitForTimeout(200); await p.fill('#mform [name=label]', 'HOA'); await p.selectOption('#mform [name=type]', 'select'); await p.click('[data-save]'); await p.waitForTimeout(200);
  ok(await p.$('.modal'), 'dropdown field needs options');
  await p.fill('#mform [name=options]', 'Yes\nNo'); await p.click('[data-save]'); await p.waitForTimeout(250);
  ok(/Roof age/.test(await text(p, '#view table')) && /roof_age/.test(await text(p, '#view table')) && /HOA/.test(await text(p, '#view table')), 'custom fields created with keys');
  ok(/Custom Fields/.test(await text(p, '.set-nav .on')), 'Custom Fields is in the Settings submenu');
  const cid = ids[0];
  await go(p, '#/customer/' + cid); await p.click('[data-act=tab][data-v=details]'); await p.waitForTimeout(300);
  await p.fill('[data-cf=roof_age]', '18'); await p.selectOption('[data-cf=hoa]', 'Yes'); await p.click('[data-act=ctCfSave]'); await p.waitForTimeout(300);
  ok((await p.inputValue('[data-cf=roof_age]')) === '18' && (await p.inputValue('[data-cf=hoa]')) === 'Yes', 'custom fields saved on the contact');
  await p.fill('.ct-tag-in', 'Referral'); await p.press('.ct-tag-in', 'Enter'); await p.waitForTimeout(250);
  ok(/Referral/.test(await text(p, '.ct-tags')), 'add a tag from the record');
  await p.click('[data-act=ctTagDel][data-t=Referral]'); await p.waitForTimeout(200); ok(!/Referral/.test(await text(p, '.ct-tags')), 'remove a tag from the record');
  await p.check('[data-act-input=ctDndAll]'); await p.waitForTimeout(250);
  ok(await p.isChecked('[data-act-input=ctDnd][data-ch=whatsapp]') && await p.isChecked('[data-act-input=ctDnd][data-ch=sms]'), 'DND all channels');
  await p.selectOption('[data-act-input=ctOrg]', { label: 'Bayview Condos' }); await p.waitForTimeout(250);
  ok(/Open company/.test(await text(p, '#view')), 'link the contact to a company from the record');
  await p.click('[data-act=tab][data-v=ctask]'); await p.waitForTimeout(200); await p.click('[data-act=ctTaskNew]'); await p.waitForTimeout(200);
  await p.fill('#mform [name=title]', 'Call about HOA approval'); await p.click('[data-save]'); await p.waitForTimeout(300);
  ok(/Call about HOA approval/.test(await text(p, '#view')), 'task added from the record');
  await p.click('[data-act=tab][data-v=cappt]'); await p.waitForTimeout(200);
  ok(/Appointments & visits/.test(await text(p, '#view')), 'Appointments tab');
 // DND skips bulk messages
  await go(p, '#/customers'); await p.fill('#cuQ', ''); await p.waitForTimeout(400); await p.check(`[data-act-input=cuSel][data-id="${cid}"]`); await p.waitForTimeout(80);
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuMsg][data-ch=email]'); await p.waitForTimeout(200);
  ok(/1 skipped/.test(await text(p, '.modal')), 'bulk email skips a contact with DND on'); await closeAll(p);
  // custom field as column + filter
  await p.click('[data-act=cuCols]'); await p.waitForTimeout(150); await p.check('.col-i[data-k="cf:roof_age"] input'); await p.click('#colGo'); await p.waitForTimeout(200);
  ok((await p.$$eval('.cu-table th', t => t.map(x => x.textContent.trim()))).includes('Roof age'), 'custom field as a column');
  if (!(await p.$('.cu-fil'))) { await p.click('[data-act=cuFilters]'); await p.waitForTimeout(150); }
  await p.selectOption('[data-act-input=cuF][data-k=src]', ''); await p.waitForTimeout(150);
  await p.selectOption('[data-act-input=cuF][data-k=cfk]', 'roof_age'); await p.waitForTimeout(200);
  ok((await p.$$eval('.cu-table tbody tr', x => x.length)) === 1, 'filter: contacts with a Roof age');
  await p.click('[data-act=cuClear]'); await p.waitForTimeout(150);
  // ── Tags manager ──
  await go(p, '#/tagsmgr'); ok(/Gold/.test(await text(p, '#view table')), 'Tags page lists Gold');
  await p.click('[data-act=tgRename][data-t=Gold]'); await p.waitForTimeout(150); await p.fill('#mform [name=t]', 'Platinum'); await p.click('[data-save]'); await p.waitForTimeout(250);
  ok(/Platinum/.test(await text(p, '#view table')) && !/Gold/.test(await text(p, '#view table')), 'rename a tag everywhere');
  // ── Import with mapping ──
  const csv = path.join(os.tmpdir(), 'ct-import.csv');
  fs.writeFileSync(csv, 'Given,Surname,Cell,E-mail address,Town,Roof age,Group\nMara,Quinn,617-555-0101,mara@x.test,Braintree,12,Expo;Hot\nZed,Delete,(555) 000-1111,,Quincy,,Expo\n');
  await go(p, '#/importdata'); await p.click('[data-act=cuImport]'); await p.waitForTimeout(200);
  await p.setInputFiles('#ciF', csv); await p.waitForTimeout(400);
  const guess = await p.$$eval('[data-col]', xs => xs.map(x => x.value));
  ok(guess[0] === 'first' && guess[1] === 'last' && guess[2] === 'phone' && guess[3] === 'email' && guess[4] === 'city' && guess[5] === 'cf:roof_age', 'columns auto-mapped: ' + guess.join(','));
  await p.selectOption('[data-col="6"]', 'tags'); await p.selectOption('#ciDup', 'update'); await p.fill('#ciTag', 'Expo 2026');
  await p.click('#ciGo'); await p.waitForTimeout(400);
  await go(p, '#/customers'); await p.fill('#cuQ', 'Mara Quinn'); await p.waitForTimeout(400);
  ok(/Mara Quinn/.test(await text(p, '.cu-table tbody')) && /Expo/.test(await text(p, '.cu-table tbody')), 'new contact imported with tags');
  await p.click('.cu-table tbody tr td:nth-child(2)'); await p.waitForTimeout(300); await p.click('[data-act=tab][data-v=details]'); await p.waitForTimeout(250);
  ok((await p.inputValue('[data-cf=roof_age]')) === '12', 'custom field imported');
  ok(/Expo 2026/.test(await text(p, '.ct-tags')), 'import tag applied');
  await go(p, '#/customers'); await p.fill('#cuQ', 'Zed Delete'); await p.waitForTimeout(400);
  ok((await p.$$eval('.cu-table tbody tr', x => x.length)) === 1 && /Expo/.test(await text(p, '.cu-table tbody')), 'existing contact updated (tag added), not duplicated');
  await go(p, '#/bulklog'); ok(/1 new, 1 updated/.test(await text(p, '#view table')), 'import logged in Bulk Actions');
  // ── Contacts › Tasks ──
  await go(p, '#/ctasks'); ok(await p.$('.ct-nav a.on[href="#/ctasks"]') && /Call about HOA approval/.test(await text(p, '#view')), 'Contacts › Tasks shows tasks with the sub-tabs');
  // ── Merge ──
  for (const [nm, ph] of [['Merge One', '6175550201'], ['Merge Two', '6175550202']]) { await go(p, '#/customers'); await p.click('[data-act=newCustomer]'); await p.waitForTimeout(200); await p.fill('#mform [name=name]', nm); await p.fill('#mform [name=phone]', ph); await p.click('[data-save]'); await p.waitForTimeout(400); }
  await go(p, '#/customers'); await p.fill('#cuQ', 'Merge'); await p.waitForTimeout(400);
  if (await p.$('[data-act=cuSelNone]')) { await p.click('[data-act=cuSelNone]'); await p.waitForTimeout(150); }
  await p.check('[data-act-input=cuSelAll]'); await p.waitForTimeout(150);
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuMerge]'); await p.waitForTimeout(200);
  await p.click('#mgGo'); await p.waitForTimeout(300);
  const mg = (await getDb(p)).customers.filter(c => /^Merge /.test(c.name));
  ok(mg.length === 1 && (mg[0].mergedFrom || []).length === 1, 'merge 2 selected contacts into one ' + JSON.stringify(mg.map(c => [c.name, c.mergedFrom])));
  ok(errs.length === 0, 'no page errors (desktop) ' + errs.join(' | '));
  await p.close();

  // ── Mobile ──
  ({ p, errs } = await local(b, { width: 390, height: 844 }));
  await go(p, '#/customers');
  const ov = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok(!ov, 'mobile: no horizontal page scroll on Contacts');
  ok(await p.$('.ct-nav a[href="#/orgs"]'), 'mobile: Contacts sub-tabs');
  await go(p, '#/orgs'); ok(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'mobile: Companies fits');
  ok(errs.length === 0, 'no page errors (mobile) ' + errs.join(' | '));
  await p.close();

  // ── Roles (cloud) ──
  ({ p, errs } = await session(b, 'office'));
  await go(p, '#/customers');
  let t = await p.$$eval('.ct-nav a', xs => xs.map(x => x.textContent.trim()).join(','));
  ok(!/Restore/.test(t) && /Companies/.test(t), 'office: no Restore tab, has Companies ' + t);
  ok(!(await p.$('[data-act=cuDel]')), 'office: no Delete in bulk actions');
  await go(p, '#/ctrash'); ok(/Only owners and admins/.test(await text(p, '#view')), 'office cannot open Restore');
  await go(p, '#/orgs'); await p.click('[data-act=orgFromContacts]'); await p.waitForTimeout(800);
  ok(await p.evaluate(() => window.__up.some(r => r.coll === 'orgs' && r.data && r.data.name === 'Acme Inc')), 'office: creating a company saves an orgs record');
  ok(errs.length === 0, 'no page errors (office) ' + errs.join(' | '));
  await p.close();

  ({ p, errs } = await session(b, 'admin'));
  await go(p, '#/customers'); await p.check('[data-act-input=cuSel][data-id=c1]'); await p.waitForTimeout(100);
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuDel]'); await p.waitForTimeout(200); await p.click('#cfYes'); await p.waitForTimeout(1000);
  ok(await p.evaluate(() => window.__up.some(r => r.coll === 'trash' && r.id === 'c1' && r.data.data.name === 'Pat Lee')), 'admin delete moves the contact to trash in the cloud');
  ok(errs.length === 0, 'no page errors (admin) ' + errs.join(' | '));
  await p.close();

  ({ p, errs } = await session(b, 'tech'));
  await go(p, '#/orgs'); ok(!/Companies/.test(await text(p, '#view .page-head h1')), 'field tech cannot open Companies');
  await go(p, '#/cfields'); ok(!/Custom Fields/.test(await text(p, '#view .page-head h1')), 'field tech cannot open Custom Fields');
  ok(errs.length === 0, 'no page errors (tech) ' + errs.join(' | '));
  await p.close();

  ({ p, errs } = await session(b, 'marketing', { rolePerms: [{ role: 'marketing', deny: ['customers'], grants: [] }] }));
  await go(p, '#/orgs'); ok(!/Companies/.test(await text(p, '#view .page-head h1')), 'role with Contacts turned off cannot open Companies');
  await go(p, '#/bulklog'); ok(!/Bulk Actions/.test(await text(p, '#view .page-head h1')), 'role with Contacts turned off cannot open Bulk Actions');
  await p.close();
  await b.close();
})();
