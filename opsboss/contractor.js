/* Tasquill — Página del contratista: ver el work order, aceptarlo con firma, marcar inicio y terminado.
   No requiere cuenta: el acceso es el token secreto del link. Toda validación ocurre en el servidor. */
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
const root = $('#cwo'), V = window.TasquillCWO, CFG = window.OPSBOSS_CONFIG || {};
const token = new URLSearchParams(location.search).get('t') || '';
let sb, data;
const st = document.createElement('style'); st.textContent = V ? V.css : ''; document.head.appendChild(st);
const fail = (t, m) => { root.innerHTML = `<div class="pcard done"><div class="ic" style="background:#fef2f2;color:#dc2626">!</div><h2>${t}</h2><p class="muted">${m}</p></div>`; };
const ERR = { state: 'This work order was already updated. Reload the page.', name: 'Please enter your full name.', signature: 'Please sign in the box.', invalid: 'This link is no longer valid.' };

function actions() {
  const w = data.wo, c = data.company, s = w.status;
  if (s === 'declined') return `<div class="pcard done noprint"><h2>You declined this work order</h2><p class="muted">Thanks for letting us know. Questions? Call ${esc(c.name)} at ${esc(c.phone || '')}.</p></div>`;
  if (s === 'completed' || s === 'paid') return `<div class="pcard done noprint"><div class="ic">✓</div><h2>Work reported complete</h2><p class="muted">${esc(c.name)} will review the close-out and process your payment per the terms.</p></div>`;
  if (s === 'accepted' || s === 'in_progress') return `<div class="pcard noprint"><h2>${s === 'accepted' ? 'You accepted this work order' : 'Work in progress'}</h2>
    <p class="muted">${w.signedBy ? `Signed by <b>${esc(w.signedBy)}</b>. ` : ''}${s === 'accepted' ? 'Tap “Start work” when you arrive on site.' : 'When everything on the close-out list is done, report it here.'}</p>
    ${s === 'accepted' ? `<button class="btn primary bigbtn" id="startBtn">▶ Start work</button>` : ''}
    <label class="small b" style="display:block;margin-top:14px">Completion notes (what was done, anything we should know)<textarea class="inp" id="cnote" maxlength="2000" style="min-height:90px;margin-top:4px"></textarea></label>
    <button class="btn ok bigbtn" id="doneBtn" style="margin-top:10px">✓ Report work complete</button><div id="aerr"></div></div>`;
  return `<div class="pcard noprint" id="acceptCard"><h2>Accept this work order</h2>
    <p class="muted">By signing you agree to perform the work described above for the pay shown, under the terms listed.</p>
    <label class="small b">Full name<input class="inp" id="sname" maxlength="120" autocomplete="name" style="margin-top:4px"></label>
    <div class="row2" style="margin-top:12px;justify-content:space-between;align-items:center"><span class="small b">Signature</span><span class="small muted" id="sigHint" style="text-align:right">Signature required</span></div>
    <canvas class="sig" id="sig" style="margin-top:6px"></canvas>
    <div style="text-align:right"><button class="btn sm ghost" id="sigClear" type="button">Clear</button></div>
    <label class="small" style="display:flex;gap:8px;align-items:flex-start;margin-top:8px"><input type="checkbox" id="agree"><span>I accept the scope, schedule, pay and terms of this work order.</span></label>
    <button class="btn ok bigbtn" id="acceptBtn" style="margin-top:12px">✓ Accept and sign</button>
    <button class="btn ghost" id="declineBtn" style="width:100%;justify-content:center;margin-top:8px">I can’t take this job</button><div id="aerr"></div></div>`;
}

async function respond(action, extra = {}) {
  const { data: res, error } = await sb.rpc('opsboss_cwo_respond', { p_token: token, p_action: action, p_name: extra.name || null, p_signature: extra.sig || null, p_note: extra.note || null });
  if (error || res?.error) { const e = $('#aerr'); if (e) e.innerHTML = `<div class="err">${ERR[res?.error] || 'Something went wrong. Please try again or call us.'}</div>`; return false; }
  await load(); return true;
}

function wire() {
  const s = data.wo.status;
  if ($('#startBtn')) $('#startBtn').onclick = async e => { e.target.disabled = true; await respond('start'); };
  if ($('#doneBtn')) $('#doneBtn').onclick = async e => { const note = $('#cnote').value.trim(); if (note.length < 3) { $('#aerr').innerHTML = '<div class="err">Add a short note about the work done.</div>'; return; } e.target.disabled = true; if (!await respond('complete', { note })) e.target.disabled = false; };
  if (!['sent', 'viewed'].includes(s)) return;
  const cv = $('#sig'), ctx = cv.getContext('2d');
  const r0 = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = r0.width * d; cv.height = r0.height * d; ctx.scale(d, d); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0f172a';
  let drawing = false, has = false, last = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); $('#aerr').innerHTML = ''; });
  cv.addEventListener('pointermove', e => { if (!drawing) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p; if (!has) { has = true; $('#sigHint').textContent = '✓ Signed'; } });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => cv.addEventListener(ev, () => { drawing = false; }));
  $('#sigClear').onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); has = false; $('#sigHint').textContent = 'Signature required'; };
  $('#acceptBtn').onclick = async () => {
    const name = $('#sname').value.trim(), err = $('#aerr'); err.innerHTML = '';
    if (name.length < 2) { err.innerHTML = `<div class="err">${ERR.name}</div>`; return; }
    if (!has) { err.innerHTML = `<div class="err">${ERR.signature}</div>`; return; }
    if (!$('#agree').checked) { err.innerHTML = '<div class="err">Check the box to accept the work order.</div>'; return; }
    const out = document.createElement('canvas'); out.width = 600; out.height = 200; const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, 600, 200); o.drawImage(cv, 0, 0, 600, 200);
    const b = $('#acceptBtn'); b.disabled = true; b.textContent = 'Saving…';
    if (!await respond('accept', { name, sig: out.toDataURL('image/png') })) { b.disabled = false; b.textContent = '✓ Accept and sign'; }
  };
  $('#declineBtn').onclick = () => {
    const card = $('#acceptCard');
    card.innerHTML = `<h2>Decline this work order</h2><label class="small b">Reason (optional)<textarea class="inp" id="dreason" maxlength="1000" style="min-height:80px;margin-top:4px"></textarea></label><div class="row2" style="margin-top:10px"><button class="btn" id="dBack">Back</button><button class="btn danger" id="dGo">Decline</button></div><div id="aerr"></div>`;
    $('#dBack').onclick = render; $('#dGo').onclick = async e => { e.target.disabled = true; await respond('decline', { note: $('#dreason').value.trim() }); };
  };
}

function render() {
  const w = data.wo;
  root.innerHTML = `<div class="tbar noprint"><button class="btn sm" onclick="window.print()">⎙ Print / PDF</button></div>` + V.html(w, w, data.company) + actions();
  wire();
}
async function load() {
  const { data: d, error } = await sb.rpc('opsboss_cwo_get', { p_token: token });
  if (error) { fail('We couldn’t load the work order', 'Check your connection and try again.'); return; }
  if (d?.error) { fail('Invalid link', 'This link expired or the work order was cancelled. Ask the company that sent it for a new one.'); return; }
  data = d; tqBrand(d.company && d.company.color); document.title = `Work order ${d.wo.number || ''} — ${d.company.name || ''}`;
  render();
}
if (!/^[a-f0-9]{64}$/.test(token)) { fail('Invalid link', 'Open the full link we sent you by text or email.'); return; }
if (!window.supabase || !CFG.url || !V) { fail('Couldn’t load', 'Check your internet connection and reload the page.'); return; }
sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: false, autoRefreshToken: false } });
load();
})();
