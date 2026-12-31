/* Tasquill — Página pública para revisar y firmar un documento o contrato (sign.html?t=<token>).
   No requiere cuenta. La firma se guarda con nombre, IP y navegador (opsboss_doc_sign). */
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
const root = $('#dc'), CFG = window.OPSBOSS_CONFIG || {}, token = new URLSearchParams(location.search).get('t') || '';
const fDate = s => s ? new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
let sb, D;
// Same mini format as the app: "# " heading, "## " subheading, "- " bullet, **bold**, blank line = new paragraph.
function docRender(t) {
  const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return String(t || '').split(/\n{2,}/).map(b => { const L = b.split('\n');
    if (L.every(l => /^\s*[-•] /.test(l))) return '<ul>' + L.map(l => `<li>${inl(l.replace(/^\s*[-•] /, ''))}</li>`).join('') + '</ul>';
    if (/^## /.test(b)) return `<h3>${inl(b.slice(3))}</h3>`; if (/^# /.test(b)) return `<h2>${inl(b.slice(2))}</h2>`;
    return `<p>${L.map(inl).join('<br>')}</p>`; }).join('');
}
const fail = (t, m) => { root.innerHTML = `<div class="pcard"><div class="done"><div class="ic" style="background:#fef2f2;color:#dc2626">!</div><h2>${esc(t)}</h2><p class="muted">${esc(m)}</p></div></div>`; };
function render() {
  const d = D.doc, C = D.company, open = ['sent', 'viewed'].includes(d.status), expired = d.expires && new Date(d.expires + 'T23:59:59') < new Date();
  tqBrand(C.color);
  document.title = `${d.title || 'Document'} — ${C.name || ''}`;
  const st = d.status === 'signed' ? `<span class="st ok">✓ Signed by ${esc(d.signedBy)} · ${fDate(d.signedAt)}</span>` : d.status === 'declined' ? '<span class="st bad">Declined</span>' : expired ? '<span class="st bad">Expired</span>' : '<span class="st">Waiting for your signature</span>';
  root.innerHTML = `<div class="pcard"><div class="co">${C.logo ? `<img src="${esc(C.logo)}" alt="">` : ''}<div><b>${esc(C.name || '')}</b><div class="muted" style="font-size:12.5px">${esc([C.phone, C.email].filter(Boolean).join(' · '))}</div></div></div>
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h1 style="font-size:22px;margin:0">${esc(d.title || 'Document')}</h1>${st}</div>
    <p class="muted" style="font-size:13px;margin:4px 0 16px">${esc(d.number || '')}${D.customer && D.customer.name ? ' · Prepared for ' + esc(D.customer.name) : ''}${d.expires ? ' · Sign by ' + esc(d.expires) : ''}</p>
    <div class="doc">${docRender(d.body)}</div>
    ${d.status === 'signed' ? `<p style="margin-top:18px" class="muted">Signed electronically by <b>${esc(d.signedBy)}</b> on ${fDate(d.signedAt)}.</p><button class="btn noprint" onclick="print()">⎙ Print or save as PDF</button>` : ''}</div>
    ${open && !expired ? `<div class="pcard noprint"><h2 style="margin-top:0">Sign this document</h2><div class="fm">
      <label>Full name<input class="inp" id="sname" autocomplete="name" value="${esc((D.customer && D.customer.name) || '')}"></label>
      <div><div class="muted" style="font-size:13px;margin-bottom:6px">Sign with your finger or mouse:</div><canvas class="sig" id="sig"></canvas>
      <div style="display:flex;justify-content:space-between;margin-top:6px"><button class="btn sm ghost" id="sigClear">Clear</button><span class="muted" style="font-size:12.5px" id="sigHint">Signature required</span></div></div>
      <label class="chk"><input type="checkbox" id="agree"><span style="font-size:13.5px">I have read this document and agree to its terms. I understand my electronic signature is as valid as a handwritten one.</span></label>
      <button class="btn bigbtn" id="signBtn">✍ Sign</button><div id="er"></div>
      <div style="text-align:center"><button class="btn ghost sm" id="decBtn">Decline</button></div></div></div>` : ''}`;
  if (open && !expired) wire();
}
function wire() {
  const cv = $('#sig'), ctx = cv.getContext('2d');
  const r0 = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; cv.width = r0.width * dpr; cv.height = r0.height * dpr; ctx.scale(dpr, dpr);
  Object.assign(ctx, { lineWidth: 2.4, lineCap: 'round', lineJoin: 'round', strokeStyle: '#0f172a' });
  let drawing = false, has = false, last = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (!drawing) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p; if (!has) { has = true; $('#sigHint').textContent = '✓ Signed'; } });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => cv.addEventListener(ev, () => { drawing = false; }));
  $('#sigClear').onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); has = false; $('#sigHint').textContent = 'Signature required'; };
  $('#signBtn').onclick = async () => {
    const name = $('#sname').value.trim(), er = $('#er'); er.innerHTML = '';
    if (name.length < 2) { er.innerHTML = '<div class="err">Please enter your full name.</div>'; return; }
    if (!has) { er.innerHTML = '<div class="err">Please sign in the box.</div>'; return; }
    if (!$('#agree').checked) { er.innerHTML = '<div class="err">Check the box to accept the terms.</div>'; return; }
    const out = document.createElement('canvas'); out.width = 600; out.height = 200; const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, 600, 200); o.drawImage(cv, 0, 0, 600, 200);
    const b = $('#signBtn'); b.disabled = true; b.textContent = 'Signing…';
    const { data, error } = await sb.rpc('opsboss_doc_sign', { p_token: token, p_name: name, p_signature: out.toDataURL('image/png') });
    if (error || !data || data.error) { b.disabled = false; b.textContent = '✍ Sign'; er.innerHTML = `<div class="err">${esc({ already: 'This document was already signed.', closed: 'This document is no longer open for signing.', expired: 'This document has expired.', invalid: 'This link is no longer valid.' }[data && data.error] || 'Something went wrong. Please try again.')}</div>`; return; }
    await load(); window.scrollTo(0, 0);
  };
  $('#decBtn').onclick = async () => {
    const why = prompt('Tell us why you’re declining (optional):'); if (why === null) return;
    const { data } = await sb.rpc('opsboss_doc_decline', { p_token: token, p_reason: why });
    if (data && data.ok) await load();
  };
}
async function load() {
  if (!/^[a-f0-9]{64}$/.test(token)) { fail('Link not found', 'Check the link you were sent.'); return; }
  if (!window.supabase || !CFG.url) { fail('Unavailable', 'Please try again later.'); return; }
  sb = sb || window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc('opsboss_doc_get', { p_token: token });
  if (error || !data || data.error) { fail(data && data.error === 'void' ? 'Document cancelled' : 'Link not available', data && data.error === 'void' ? 'This document was cancelled. Contact us if you have questions.' : 'This link is no longer valid.'); return; }
  D = data; render();
}
load();
})();
