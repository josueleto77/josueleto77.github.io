/* Tasquill — Página pública de reservas (book.html?k=<clave del calendario>).
   No requiere cuenta. La página solo calcula qué horas mostrar; el servidor (opsboss_book_create) vuelve a revisar
   cada regla antes de reservar, así que nadie puede saltarse horarios, límites ni choques. */
(() => {
// Color de marca de la empresa en toda la página (botones, enlaces, burbujas, selecciones).
function tqBrand(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return;
  const h = document.documentElement; h.style.setProperty('--brand', color); h.style.setProperty('--acc', color); h.classList.add('cbrand');
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = color;
}
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const root = $('#bk'), CFG = window.OPSBOSS_CONFIG || {}, qs = new URLSearchParams(location.search), key = qs.get('k') || '';
if (qs.get('embed') === '1') document.body.classList.add('embed');
let sb, D, day = '', slot = null, busyNow = false;
const fail = (t, m) => { root.innerHTML = `<div class="done"><div class="ic" style="background:#fef2f2;color:#dc2626">!</div><h2>${esc(t)}</h2><p class="muted">${esc(m)}</p></div>`; };
const ERR = { slot: 'That time was just taken or is no longer available. Please pick another time.', full: 'That time is full. Please pick another time.', name: 'Please enter your full name.', email: 'Please enter a valid email address.', phone: 'Please enter a valid phone number (10 digits).', limit: 'You already have several bookings today. Please call us to book more.', too_long: 'Your answers are too long.', invalid: 'This booking page is no longer available.' };
const LOC = { address: 'In person', phone: 'Phone call', video: 'Video meeting', custom: '' };

// ── Zona horaria de la empresa ──
const parts = (ms, tz) => { const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(new Date(ms)).forEach(x => p[x.type] = x.value); return p; };
const offset = (ms, tz) => { const p = parts(ms, tz); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(ms / 6e4) * 6e4; };
const zoned = (ymd, mins, tz) => { const [y, m, d] = ymd.split('-').map(Number), guess = Date.UTC(y, m - 1, d, Math.floor(mins / 60), mins % 60); let t = guess - offset(guess, tz); t = guess - offset(t, tz); return t; };
const ymdIn = (ms, tz) => { const p = parts(ms, tz); return `${p.year}-${p.month}-${p.day}`; };
const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
const fmtT = (ms, tz) => new Date(ms).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
const fmtD = (ms, tz, o = { weekday: 'long', month: 'long', day: 'numeric' }) => new Date(ms).toLocaleDateString('en-US', { timeZone: tz, ...o });
const addDay = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); };
const dow = ymd => new Date(ymd + 'T12:00:00Z').getUTCDay();

function windows(av, ov, ymd) { // [[startMin, endMin]] for that date; null = no rules (always free)
  if (!av || typeof av !== 'object') return null;
  const o = (Array.isArray(ov) ? ov : []).find(x => x.date === ymd);
  const w = o ? o.hours || [] : av[dow(ymd)] || [];
  return w.map(x => [hm(x[0]), hm(x[1])]).filter(x => x[0] != null && x[1] != null && x[1] > x[0]);
}
const fits = (w, s, e) => w === null || w.some(([a, b]) => s >= a && e <= b);
function slotsFor(ymd) {
  const c = D.cal, tz = D.tz, now = Date.now(), min = now + c.minNotice * 36e5, max = now + c.rangeDays * 864e5, dur = c.duration, step = Math.max(5, c.interval || dur), out = [];
  if (c.maxPerDay > 0 && (D.days[ymd] || 0) >= c.maxPerDay) return out;
  const cand = [];
  if (c.type === 'event') { const t = Date.parse(c.eventAt || ''); if (t && ymdIn(t, tz) === ymd) cand.push(t); }
  else (windows(c.avail, c.overrides, ymd) || []).forEach(([a, b]) => { for (let m = a; m + dur <= b; m += step) cand.push(zoned(ymd, m, tz)); });
  for (const t of cand) {
    if (t < min || t > max) continue;
    const e = t + dur * 6e4, bs = t - c.bufBefore * 6e4, be = e + c.bufAfter * 6e4, iso = new Date(t).toISOString();
    if (c.type === 'class' || c.type === 'event') { if ((D.taken[iso] || 0) < c.capacity) out.push({ t, left: c.capacity - (D.taken[iso] || 0) }); continue; }
    const lm = (() => { const p = parts(t, tz); return +p.hour * 60 + +p.minute; })();
    const free = i => fits(windows(D.users[i].avail, D.users[i].overrides, ymd), lm, lm + dur) && !D.busy.some(b => b.u === i && Date.parse(b.s) < be && Date.parse(b.e) > bs);
    let ok;
    if (!D.users.length) ok = !D.busy.some(b => b.u === -1 && Date.parse(b.s) < be && Date.parse(b.e) > bs);
    else if (c.type === 'collective') ok = D.users.every((_, i) => free(i));
    else ok = D.users.some((_, i) => free(i));
    if (ok) out.push({ t });
  }
  return out;
}
function render() {
  const c = D.cal, tz = D.tz, co = D.company;
  const today = ymdIn(Date.now(), tz), list = [];
  for (let i = 0; i <= Math.min(c.rangeDays, 180) && list.length < 60; i++) { const d = addDay(today, i), s = slotsFor(d); if (s.length) list.push([d, s]); }
  if (!day || !list.some(x => x[0] === day)) day = list.length ? list[0][0] : '';
  const cur = (list.find(x => x[0] === day) || [, []])[1];
  const side = `<div class="bk-side">${/^https:\/\//.test(co.logo || '') ? `<img class="bk-logo" src="${esc(co.logo)}" alt="${esc(co.name)}">` : ''}<div class="bk-co">${esc(co.name)}</div><h1>${esc(c.name || 'Book an appointment')}</h1>${c.desc ? `<p class="muted" style="white-space:pre-line">${esc(c.desc)}</p>` : ''}
    <div class="bk-meta"><span>⏱ ${c.duration} minutes</span>${LOC[c.locKind] ? `<span>📍 ${LOC[c.locKind]}</span>` : ''}${D.users.length && c.type === 'personal' ? `<span>👤 With ${esc(D.users[0].name)}</span>` : ''}${slot ? `<span><b>📅 ${esc(fmtD(slot.t, tz))}, ${esc(fmtT(slot.t, tz))}</b></span>` : ''}</div></div>`;
  let main;
  if (slot) {
    const f = (c.fields || []).map(q => { const nm = `q_${esc(q.key)}`, rq = q.req ? 'required' : '', lb = `${esc(q.label)}${q.req ? ' *' : ''}`;
      if (q.type === 'checkbox') return `<label class="chk"><input type="checkbox" name="${nm}" ${rq}> ${lb}</label>`;
      if (q.type === 'select') return `<label>${lb}<select class="inp" name="${nm}" ${rq}><option value="">Choose…</option>${(q.options || []).map(o => `<option>${esc(o)}</option>`).join('')}</select></label>`;
      if (q.type === 'textarea') return `<label>${lb}<textarea class="inp" name="${nm}" maxlength="1000" ${rq}></textarea></label>`;
      return `<label>${lb}<input class="inp" name="${nm}" maxlength="300" ${rq}></label>`; }).join('');
    main = `<div><button class="btn sm ghost" id="back" type="button">← Change time</button><h2 style="margin:12px 0">Your details</h2>
      <form class="bk-form" id="bf" novalidate><label>Full name *<input class="inp" name="name" autocomplete="name" maxlength="120" required></label>
      <label>Email${c.emailReq ? ' *' : ''}<input class="inp" name="email" type="email" autocomplete="email" maxlength="200" ${c.emailReq ? 'required' : ''}></label>
      <label>Mobile phone${c.phoneReq ? ' *' : ''}<input class="inp" name="phone" type="tel" autocomplete="tel" maxlength="40" ${c.phoneReq ? 'required' : ''}></label>
      ${f}<label>Anything we should know? (optional)<textarea class="inp" name="notes" maxlength="2000"></textarea></label>
      <p class="muted" style="font-size:12px;margin:0">By booking you agree that ${esc(co.name)} can contact you about this appointment by phone, text or email.</p>
      <div id="ferr"></div><button class="btn primary bigbtn" id="go" type="submit">Book ${esc(fmtT(slot.t, tz))}</button></form></div>`;
  } else if (!list.length) main = `<div class="done"><h2>No open times right now</h2><p class="muted">Please check back soon${co.phone ? ` or call us at ${esc(co.phone)}` : ''}.</p></div>`;
  else main = `<div><h2 style="margin:0 0 10px">Pick a day</h2><div class="bk-days" role="listbox" aria-label="Days">${list.map(([d]) => `<button class="bk-day ${d === day ? 'on' : ''}" data-day="${d}" role="option" aria-selected="${d === day}"><span>${esc(fmtD(zoned(d, 720, tz), tz, { weekday: 'short' }))}</span><b>${+d.slice(8)}</b><span>${esc(fmtD(zoned(d, 720, tz), tz, { month: 'short' }))}</span></button>`).join('')}</div>
    <h2 style="margin:18px 0 0;font-size:16px">${esc(fmtD(zoned(day, 720, tz), tz))}</h2><div class="bk-slots">${cur.map(s => `<button class="bk-slot" data-t="${s.t}">${esc(fmtT(s.t, tz))}${s.left ? `<small>${s.left} seat${s.left > 1 ? 's' : ''} left</small>` : ''}</button>`).join('')}</div>
    <p class="bk-tz">Times are in ${esc(tz.replace(/_/g, ' '))} time.</p></div>`;
  root.innerHTML = `<div class="bk">${side}${main}</div>`;
  root.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { day = b.dataset.day; render(); });
  root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { slot = { t: +b.dataset.t }; render(); const n = root.querySelector('[name=name]'); if (n) n.focus(); });
  const bk = $('#back'); if (bk) bk.onclick = () => { slot = null; render(); };
  const bf = $('#bf'); if (bf) bf.onsubmit = submit;
}
async function submit(e) {
  e.preventDefault(); if (busyNow) return;
  const f = e.target, v = n => (f.elements[n] ? f.elements[n].value.trim() : ''), err = m => { $('#ferr').innerHTML = `<div class="err" role="alert">${esc(m)}</div>`; };
  const c = D.cal, ans = {};
  if (v('name').length < 2) return err(ERR.name);
  if ((c.emailReq || v('email')) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('email'))) return err(ERR.email);
  if ((c.phoneReq || v('phone')) && v('phone').replace(/\D/g, '').length < 10) return err(ERR.phone);
  for (const q of c.fields || []) { const el = f.elements['q_' + q.key], val = el ? (el.type === 'checkbox' ? (el.checked ? 'Yes' : '') : el.value.trim()) : ''; if (q.req && !val) return err(`Please answer: ${q.label}`); if (val) ans[q.key] = val; }
  busyNow = true; const go = $('#go'); go.disabled = true; go.textContent = 'Booking…';
  const { data: r, error } = await sb.rpc('opsboss_book_create', { p_key: key, p_start: new Date(slot.t).toISOString(), p_name: v('name'), p_email: v('email'), p_phone: v('phone'), p_answers: ans, p_notes: v('notes') });
  busyNow = false;
  if (error || !r) { go.disabled = false; go.textContent = 'Try again'; return err('We couldn’t reach the server. Check your connection and try again.'); }
  if (r.error) {
    if (r.error === 'slot' || r.error === 'full') { await load(true); slot = null; render(); const t = root.querySelector('.bk-slots'); if (t) t.insertAdjacentHTML('beforebegin', `<div class="err" role="alert" style="margin-top:12px">${esc(ERR[r.error])}</div>`); return; }
    go.disabled = false; go.textContent = `Book ${fmtT(slot.t, D.tz)}`; return err(r.error === 'field' ? `Please answer: ${r.field}` : ERR[r.error] || 'Something went wrong. Please try again.');
  }
  done(r);
}
function done(r) {
  const tz = D.tz, s = Date.parse(r.start), e = Date.parse(r.end), loc = r.location || {}, c = D.cal;
  const g = t => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${c.name} — ${D.company.name}`)}&dates=${g(s)}/${g(e)}&details=${encodeURIComponent(loc.value || '')}`;
  const ics = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tasquill//Booking//EN', 'BEGIN:VEVENT', `UID:${g(s)}-${Math.random().toString(36).slice(2)}@tasquill`, `DTSTAMP:${g(Date.now())}`, `DTSTART:${g(s)}`, `DTEND:${g(e)}`, `SUMMARY:${(c.name + ' — ' + D.company.name).replace(/[,;\n]/g, ' ')}`, `LOCATION:${String(loc.value || '').replace(/[,;\n]/g, ' ')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
  root.innerHTML = `<div class="done"><div class="ic">✓</div><h2>You’re booked</h2><p><b>${esc(fmtD(s, tz))} · ${esc(fmtT(s, tz))} – ${esc(fmtT(e, tz))}</b></p><p class="muted">${esc(c.name)}${r.host ? ` with ${esc(r.host)}` : ''} · ${esc(D.company.name)}</p>
    ${loc.kind ? `<p>${esc(LOC[loc.kind] || 'Location')}${loc.value ? `: ${/^https:\/\//.test(loc.value) ? `<a href="${esc(loc.value)}" target="_blank" rel="noopener">${esc(loc.value)}</a>` : esc(loc.value)}` : ''}</p>` : ''}
    ${r.confirm ? `<p style="white-space:pre-line">${esc(r.confirm)}</p>` : ''}
    <div class="row" style="justify-content:center;gap:8px;flex-wrap:wrap;margin-top:12px"><a class="btn" href="${gcal}" target="_blank" rel="noopener">Add to Google Calendar</a><a class="btn" href="${ics}" download="appointment.ics">Add to Apple / Outlook</a></div>
    ${D.company.phone ? `<p class="muted" style="margin-top:14px">Need to change it? Call ${esc(D.company.name)} at ${esc(D.company.phone)}.</p>` : ''}</div>`;
  if (/^https:\/\//.test(r.redirect || '')) setTimeout(() => { (window.top || window).location.href = r.redirect; }, 4000);
}
async function load(quiet) {
  const { data: d, error } = await sb.rpc('opsboss_book_info', { p_key: key });
  if (error) { if (!quiet) fail('We couldn’t load the booking page', 'Check your connection and try again.'); return; }
  if (!d || d.error) { fail('This booking page isn’t available', 'The link may have changed. Please contact the business for a new one.'); return; }
  D = d; D.users = d.users || []; D.busy = d.busy || []; D.taken = d.taken || {}; D.days = d.days || {};
  document.title = `${d.cal.name || 'Book'} — ${d.company.name || ''}`;
  tqBrand(d.company.color || d.cal.color);
}
if (!/^[a-z0-9]{16,64}$/.test(key)) { fail('Invalid link', 'Open the full booking link the business shared with you.'); return; }
if (!window.supabase || !CFG.url) { fail('Couldn’t load', 'Check your internet connection and reload the page.'); return; }
sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: false, autoRefreshToken: false } });
load().then(() => { if (D) render(); });
})();
