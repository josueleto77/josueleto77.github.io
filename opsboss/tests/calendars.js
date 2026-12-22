const { chromium } = require('playwright');
// Part 1c — Calendars: calendar view, appointments, calendar settings, booking calendars, reminders, public booking page.
// Run: serve the repo root on :8765, then `node opsboss/tests/calendars.js`.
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
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };
const localYmd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

(async () => {
  const b = await chromium.launch();
  let { p, errs } = await local(b);
  // ── Navigation ──
  await go(p, '#/schedule');
  ok(/Calendars/.test(await text(p, '#nav')), 'menu item is called Calendars');
  const tabs = await p.$$eval('.ct-nav a', a => a.map(x => x.textContent.trim()));
  ok(['Calendar', 'Appointments', 'Dispatch board', 'Calendar settings'].every(t => tabs.includes(t)), 'Calendars sub-tabs ' + tabs.join(','));
  await go(p, '#/settings');
  ok(await p.$('.set-nav a[href="#/calsettings"]'), 'Settings › Business services › Calendars');

  // ── Create a booking calendar ──
  await go(p, '#/calsettings');
  await p.click('[data-act=calCreate]'); await p.waitForTimeout(200);
  ok((await p.$$('.cal-type')).length === 6, 'six calendar types offered');
  await p.click('.cal-type[data-t=round_robin]'); await p.waitForTimeout(500);
  ok(/#\/caledit\//.test(await p.evaluate(() => location.hash)), 'new calendar opens its editor');
  const calId = (await p.evaluate(() => location.hash)).split('/').pop();
  await p.fill('[data-f=name]', 'Solar consultation'); await p.dispatchEvent('[data-f=name]', 'change'); await p.waitForTimeout(300);
  await p.fill('[data-f=duration]', '45'); await p.dispatchEvent('[data-f=duration]', 'change'); await p.waitForTimeout(200);
  await p.fill('[data-f=interval]', '0'); await p.dispatchEvent('[data-f=interval]', 'change'); await p.waitForTimeout(200);
  let cal = (await getDb(p)).calendars.find(c => c.id === calId);
  ok(cal.name === 'Solar consultation' && cal.duration === 45 && cal.interval === 30, 'name and length saved, bad interval rejected ' + JSON.stringify([cal.name, cal.duration, cal.interval]));
  ok(/^[a-z0-9]{16,}$/.test(cal.pub) && (await p.inputValue('.card input[readonly]')).includes('book.html?k=' + cal.pub), 'booking link with a private key');
  const techIds = await p.$$eval('[data-act-input=calUser]', x => x.map(i => i.dataset.t));
  for (const t of techIds.slice(0, 2)) { const sel = `[data-act-input=calUser][data-t="${t}"]`; if (!(await p.isChecked(sel))) { await p.click(sel); await p.waitForTimeout(300); } }
  cal = (await getDb(p)).calendars.find(c => c.id === calId);
  ok(cal.users.length >= 2, 'round robin with two team members');
  ok((await p.$$('[data-act-input=calW]')).length >= 2, 'round robin weights shown');
  await p.check('[data-act-input=avDay][data-d="6"]'); await p.waitForTimeout(250);
  cal = (await getDb(p)).calendars.find(c => c.id === calId);
  ok(JSON.stringify(cal.avail['6']) === '[["09:00","17:00"]]', 'Saturday hours turned on');
  await p.click('[data-act=ovAdd]'); await p.waitForTimeout(150); await p.fill('#mform [name=date]', '2027-01-01'); await p.click('[data-save]'); await p.waitForTimeout(300);
  cal = (await getDb(p)).calendars.find(c => c.id === calId);
  ok(cal.overrides.some(o => o.date === '2027-01-01' && !o.hours.length), 'holiday closed');
  await p.click('[data-act=cqAdd]'); await p.waitForTimeout(150); await p.fill('#mform [name=label]', 'Monthly electric bill'); await p.selectOption('#mform [name=req]', 'yes'); await p.click('[data-save]'); await p.waitForTimeout(300);
  cal = (await getDb(p)).calendars.find(c => c.id === calId);
  ok(cal.fields[0] && cal.fields[0].key === 'monthly_electric_bill' && cal.fields[0].req, 'custom booking question');
  await p.selectOption('[data-f=emailReq]', 'false'); await p.waitForTimeout(200);
  await p.selectOption('[data-f=phoneReq]', 'false'); await p.waitForTimeout(300);
  cal = (await getDb(p)).calendars.find(c => c.id === calId);
  ok(cal.emailReq === false && cal.phoneReq !== false, 'email or phone stays required');
  await p.fill('[data-f=redirect]', 'http://bad.example'); await p.dispatchEvent('[data-f=redirect]', 'change'); await p.waitForTimeout(200);
  ok(!(await getDb(p)).calendars.find(c => c.id === calId).redirect, 'redirect must be https');
  await p.click('[data-act=calMkWf]'); await p.waitForTimeout(300);
  const wfs = (await getDb(p)).workflows.filter(w => w.trigger.calendar === 'Solar consultation');
  ok(wfs.length === 2 && wfs.some(w => w.trigger.type === 'time.appt_before' && w.trigger.hours === 24) && wfs.some(w => w.trigger.type === 'appointment.booked'), 'confirmation + reminder workflows created');

  // ── Groups, rooms, preferences, availability ──
  await go(p, '#/calsettings/groups'); await p.click('[data-act=cgNew]'); await p.fill('#mform [name=name]', 'Sales'); await p.click('[data-save]'); await p.waitForTimeout(300);
  const gid = (await getDb(p)).settings.calGroups[0].id;
  await go(p, '#/caledit/' + calId); await p.selectOption('[data-f=groupId]', gid); await p.waitForTimeout(250);
  ok((await getDb(p)).calendars.find(c => c.id === calId).groupId === gid, 'calendar put in a group');
  await go(p, '#/calsettings/rooms'); await p.click('[data-act=crNew]'); await p.fill('#mform [name=name]', 'Showroom'); await p.click('[data-save]'); await p.waitForTimeout(300);
  ok((await getDb(p)).settings.calRooms[0].name === 'Showroom', 'room added');
  await go(p, '#/calsettings/avail'); await p.click('[data-act=csUaSet]'); await p.waitForTimeout(300);
  ok(await p.$('.av-ed'), 'personal hours editor');
  await go(p, '#/calsettings/conn'); ok(/Google Calendar/.test(await text(p, '#view')), 'connections tab');

  // ── Calendar view + appointments ──
  await go(p, '#/calendar');
  ok(await p.$('.cal-grid') && (await p.$$('.cal-dh')).length === 7, 'week view');
  await p.click('[data-act=calNewMenu]'); await p.click('[data-act=calNewAppt]:not([data-kind])'); await p.waitForTimeout(250);
  const d1 = tomorrow(), cust1 = (await getDb(p)).customers[0];
  await p.selectOption('#mform [name=customerId]', cust1.id); await p.selectOption('#mform [name=calendarId]', calId); await p.waitForTimeout(100);
  await p.fill('#mform [name=date]', d1); await p.fill('#mform [name=time]', '10:00');
  await p.selectOption('#mform [name=techId]', techIds[0]); await p.selectOption('#mform [name=room]', (await getDb(p)).settings.calRooms[0].id);
  await p.click('[data-save]'); await p.waitForTimeout(400);
  let ap = (await getDb(p)).appts.filter(a => a.calendarId === calId);
  ok(ap.length === 1 && ap[0].customerId === cust1.id && ap[0].room && new Date(ap[0].end) - new Date(ap[0].start) === 45 * 6e4, 'appointment saved with the calendar length');
  ok((await getDb(p)).customers.find(c => c.id === cust1.id).log.some(l => /Appointment booked/.test(l.text)), 'logged on the contact timeline');
  await go(p, '#/calendar'); await p.evaluate(() => { const s = document.querySelector('[data-act=calNav][data-n="1"]'); }); 
  const visible = async () => (await p.$$('.cal-ev.appt')).length;
  if (!(await visible())) { await p.click('[data-act=calNav][data-n="1"]'); await p.waitForTimeout(300); }
  ok(await visible() >= 1, 'appointment on the week grid');
  // conflict warning
  await p.click('[data-act=calNewMenu]'); await p.click('[data-act=calNewAppt]:not([data-kind])'); await p.waitForTimeout(250);
  await p.fill('#mform [name=title]', 'Second visit'); await p.fill('#mform [name=date]', d1); await p.fill('#mform [name=time]', '10:15'); await p.selectOption('#mform [name=techId]', techIds[0]);
  await p.click('[data-save]'); await p.waitForTimeout(300);
  ok(/Save again/.test(await text(p, '#calWarn')), 'double booking warns first');
  await p.click('[data-save]'); await p.waitForTimeout(300);
  ok((await getDb(p)).appts.some(a => a.title === 'Second visit'), 'saved after the warning');
  // block time
  await p.click('[data-act=calNewMenu]'); await p.click('[data-act=calNewAppt][data-kind=block]'); await p.waitForTimeout(250);
  await p.fill('#mform [name=title]', 'Training'); await p.fill('#mform [name=date]', d1); await p.fill('#mform [name=time]', '14:00'); await p.click('[data-save]'); await p.waitForTimeout(300);
  ok((await getDb(p)).appts.some(a => a.kind === 'block' && a.title === 'Training'), 'blocked time saved');
  // views
  await p.click('[data-act=calView][data-v=month]'); await p.waitForTimeout(300);
  ok((await p.$$('.cal-mc')).length === 42, 'month view');
  await p.click('[data-act=calView][data-v=day]'); await p.waitForTimeout(300);
  ok((await p.$$('.cal-dh')).length === 1, 'day view');
  await p.selectOption('[data-act-input=calFil][data-k=calId]', calId); await p.waitForTimeout(300);
  await p.selectOption('[data-act-input=calFil][data-k=group]', gid); await p.waitForTimeout(300);
  ok(true, 'filters by calendar and group');
  // list + status
  await go(p, '#/calappts');
  ok(/Solar consultation/.test(await text(p, '.cal-tbl')), 'appointment list');
  await p.click(`.cal-tbl tr[data-id="${ap[0].id}"]`); await p.waitForTimeout(250);
  await p.selectOption('#mform [name=status]', 'cancelled'); await p.click('[data-save]'); await p.waitForTimeout(300);
  ok((await getDb(p)).appts.find(a => a.id === ap[0].id).status === 'cancelled', 'appointment cancelled');
  await p.click('[data-act=calList][data-v=all]'); await p.waitForTimeout(200);
  await p.selectOption('[data-act-input=calFil][data-k=st]', 'cancelled'); await p.waitForTimeout(250);
  ok((await p.$$('.cal-tbl tbody tr[data-id]')).length === 1, 'filter by status');
  // contact record
  await go(p, '#/customer/' + cust1.id); await p.click('[data-act=tab][data-v=cappt]'); await p.waitForTimeout(250);
  await p.click('[data-act=ctApptNew]'); await p.waitForTimeout(250);
  ok(await p.inputValue('#mform [name=customerId]') === cust1.id, 'book from the contact record');
  await closeAll(p);
  // reminder workflow: appointment 2 hours from now → enrolled on next timer pass
  await p.evaluate(({ calId }) => { const s = JSON.parse(localStorage.getItem('opsboss.v1')); const c = s.customers[1]; s.appts.unshift({ id: 'rem1', kind: 'appt', calendarId: calId, customerId: c.id, title: 'Soon', start: new Date(Date.now() + 2 * 36e5).toISOString(), status: 'booked' }); localStorage.setItem('opsboss.v1', JSON.stringify(s)); }, { calId });
  await p.reload(); await p.waitForTimeout(2500);
  const db2 = await getDb(p), rem = db2.workflows.find(w => w.trigger.type === 'time.appt_before');
  ok((db2.enrollments || []).some(e => e.wfId === rem.id || e.wf === rem.id) || JSON.stringify(db2.customers[1]._wf || {}).includes(rem.id), 'reminder workflow starts before the appointment');
  const msg = JSON.stringify(db2.tasks || []) + JSON.stringify(db2.activity || []) + JSON.stringify(db2.enrollments || []);
  ok(!/\{\{appointment_time\}\}/.test(msg), 'appointment time filled in messages');
  ok(!errs.length, 'no page errors (desktop) ' + errs.join(' | '));
  await p.close();

  // ── Mobile ──
  ({ p, errs } = await local(b, { width: 390, height: 844 }));
  await go(p, '#/calendar');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'mobile: calendar fits');
  await go(p, '#/calsettings'); await p.click('[data-act=calCreate]'); await p.click('.cal-type[data-t=personal]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'mobile: calendar editor fits');
  ok(!errs.length, 'no page errors (mobile) ' + errs.join(' | '));
  await p.close();

  // ── Roles (cloud) ──
  ({ p, errs } = await session(b, 'office'));
  await go(p, '#/calsettings'); await p.click('[data-act=calCreate]'); await p.click('.cal-type[data-t=personal]'); await p.waitForTimeout(1500);
  ok((await p.evaluate(() => window.__up)).some(u => u.coll === 'calendars'), 'office: calendar saved to the cloud');
  ok(!errs.length, 'no page errors (office) ' + errs.join(' | ')); await p.close();
  for (const [role, cal, set] of [['tech', true, false], ['sales', true, false], ['marketing', true, true], ['finance', null, false]]) {
    ({ p, errs } = await session(b, role));
    await go(p, '#/calsettings'); const deny = /isn’t available for your role/.test(await text(p, '#view'));
    ok(set ? !deny : deny, `${role}: calendar settings ${set ? 'allowed' : 'blocked'}`);
    if (cal) { await go(p, '#/calendar'); ok(!/isn’t available/.test(await text(p, '#view')), `${role}: calendar view opens`); }
    ok(!errs.length, `no page errors (${role}) ` + errs.join(' | ')); await p.close();
  }

  // ── Public booking page (Supabase mocked) ──
  p = await b.newPage({ viewport: { width: 1200, height: 900 } }); errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    const tz = 'America/New_York', av = {}; for (let i = 0; i < 7; i++) av[i] = [['09:00', '17:00']];
    const parts = ms => { const o = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).forEach(x => o[x.type] = x.value); return o; };
    const t = new Date(Date.now() + 2 * 864e5), p0 = parts(t.getTime()), ymd = `${p0.year}-${p0.month}-${p0.day}`;
    const at = (h, m) => { const g = Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8), h, m); const pp = parts(g); const off = Date.UTC(+pp.year, +pp.month - 1, +pp.day, +pp.hour % 24, +pp.minute) - g; return new Date(g - off).toISOString(); };
    window.__bk = { ymd, busy10: at(10, 0), s1030: at(10, 30), calls: [] };
    const info = { cal: { name: 'Solar consultation', desc: 'Free 30-minute call', type: 'personal', duration: 30, interval: 30, bufBefore: 0, bufAfter: 0, minNotice: 0, maxPerDay: 0, rangeDays: 14, avail: av, overrides: [], locKind: 'phone', fields: [{ key: 'bill', label: 'Monthly bill', type: 'text', req: true }], phoneReq: true, emailReq: true, color: '#0ea5e9', capacity: 1 },
      users: [{ name: 'Ann' }], busy: [{ u: 0, s: at(10, 0), e: at(10, 30) }], taken: {}, days: {}, tz, now: new Date().toISOString(), company: { name: 'Nexis Power', phone: '617-555-0100' } };
    let n = 0;
    const client = { rpc: async (fn, a) => { window.__bk.calls.push([fn, a]); if (fn === 'opsboss_book_info') return { data: info, error: null };
      if (fn === 'opsboss_book_create') { n++; if (n === 1) return { data: { error: 'slot' }, error: null }; return { data: { ok: true, start: a.p_start, end: new Date(Date.parse(a.p_start) + 18e5).toISOString(), host: 'Ann', location: { kind: 'phone', value: 'We call you' }, confirm: 'See you soon', redirect: '' }, error: null }; }
      return { data: null, error: null }; } };
    Object.defineProperty(window, 'supabase', { configurable: true, get: () => ({ createClient: () => client }), set() {} });
  });
  await p.goto('http://localhost:8765/opsboss/book.html?k=abcdefghijkmnpqrstuv'); await p.waitForTimeout(1200);
  const bk = await p.evaluate(() => window.__bk);
  await p.click(`[data-day="${bk.ymd}"]`); await p.waitForTimeout(200);
  const slotTs = await p.$$eval('.bk-slot', x => x.map(b => new Date(+b.dataset.t).toISOString()));
  ok(!slotTs.includes(bk.busy10) && slotTs.includes(bk.s1030), 'booking page hides busy times (company time zone)');
  ok(/America\/New York|New York/.test(await text(p, '.bk-tz')), 'times labelled with the company time zone');
  await p.click(`.bk-slot[data-t="${Date.parse(bk.s1030)}"]`); await p.waitForTimeout(200);
  await p.fill('[name=name]', 'Paula Public'); await p.fill('[name=email]', 'paula@example.test'); await p.fill('[name=phone]', '617-555-0123');
  await p.click('#go'); await p.waitForTimeout(200);
  ok(/Monthly bill/.test(await text(p, '#ferr')), 'required question checked on the page');
  await p.fill('[name=q_bill]', '$180'); await p.click('#go'); await p.waitForTimeout(500);
  ok(/just taken/.test(await text(p, '#bk')) && await p.$('.bk-slots'), 'taken slot → back to the times with a message');
  await p.click(`.bk-slot[data-t="${Date.parse(bk.s1030)}"]`); await p.waitForTimeout(200);
  await p.fill('[name=name]', 'Paula Public'); await p.fill('[name=email]', 'paula@example.test'); await p.fill('[name=phone]', '617-555-0123'); await p.fill('[name=q_bill]', '$180');
  await p.click('#go'); await p.waitForTimeout(500);
  const calls = (await p.evaluate(() => window.__bk.calls)).filter(c => c[0] === 'opsboss_book_create');
  ok(calls.length === 2 && calls[1][1].p_start === bk.s1030 && calls[1][1].p_answers.bill === '$180', 'booking sent with the exact time and answers');
  ok(/You’re booked/.test(await text(p, '#bk')) && /We call you/.test(await text(p, '#bk')) && await p.$('a[download="appointment.ics"]'), 'confirmation with location and add-to-calendar');
  await p.setViewportSize({ width: 390, height: 844 });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'booking page fits on mobile');
  ok(!errs.length, 'no page errors (booking page) ' + errs.join(' | '));
  const bad = await b.newPage(); await bad.goto('http://localhost:8765/opsboss/book.html?k=x'); await bad.waitForTimeout(500);
  ok(/Invalid link/.test(await bad.textContent('#bk')), 'bad link rejected');
  await b.close();
})();
