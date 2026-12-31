/* Tasquill — Página pública de enlace de pago (pay.html?k=<clave>).
   No requiere cuenta. El precio, la cantidad máxima y el cupón se vuelven a calcular en el servidor
   (opsboss_paylink_checkout); esta página solo muestra el resumen. Al terminar, el cliente va al portal de la factura
   para pagar con tarjeta (Stripe) o ver las instrucciones de pago de la empresa. */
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
const root = $('#pl'), CFG = window.OPSBOSS_CONFIG || {}, key = new URLSearchParams(location.search).get('k') || '';
const money = n => '$' + (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ERR = { name: 'Please enter your full name.', email: 'Please enter a valid email address.', phone: 'Please enter a valid phone number (10 digits).', coupon: 'That coupon code isn’t valid.', limit: 'Too many orders from this email today. Please call us.', invalid: 'This payment link is no longer available.' };
let sb, D, qty = 1, off = 0, code = '', busy = false;
const fail = (t, m) => { root.innerHTML = `<div class="done"><div class="ic" style="background:#fef2f2;color:#dc2626">!</div><h2>${esc(t)}</h2><p class="muted">${esc(m)}</p></div>`; };

function render() {
  const L = D.link, C = D.company, sub = L.price * qty, rate = Number(C.taxRate) || 0;
  const pre = Math.max(0, sub - off), total = L.tax ? pre * (1 + rate / 100) : pre;
  tqBrand(C.color);
  document.title = `${L.title} — ${C.name || 'Pay'}`;
  root.innerHTML = `<div class="co">${C.logo ? `<img src="${esc(C.logo)}" alt="">` : ''}<b>${esc(C.name || '')}</b></div>
    ${L.image ? `<img class="pl-img" src="${esc(L.image)}" alt="">` : ''}
    <h1 style="font-size:22px;margin:0 0 6px">${esc(L.title)}</h1>
    ${L.desc ? `<p class="muted" style="white-space:pre-line;margin:0 0 10px">${esc(L.desc)}</p>` : ''}
    <div style="font-size:20px;font-weight:800">${money(L.price)}${L.unit ? `<span class="muted" style="font-size:13px;font-weight:500"> / ${esc(L.unit)}</span>` : ''}</div>
    <div class="fm" style="margin-top:16px">
      ${L.qty ? `<label>Quantity<span class="qty"><button class="btn" id="qm" aria-label="Less">−</button><input class="inp" id="qty" type="number" min="1" max="${L.maxQty}" value="${qty}" inputmode="numeric"><button class="btn" id="qp" aria-label="More">＋</button></span></label>` : ''}
      <label>Full name<input class="inp" id="nm" autocomplete="name"></label>
      <label>Email<input class="inp" id="em" type="email" autocomplete="email"></label>
      <label>Phone <span class="muted" style="font-weight:400">(optional)</span><input class="inp" id="ph" type="tel" autocomplete="tel"></label>
      ${L.coupons ? `<label>Coupon code<span class="cp"><input class="inp" id="cp" value="${esc(code)}" autocomplete="off"><button class="btn" id="cpb">Apply</button></span><span class="small" id="cpm">${off ? `✓ ${money(off)} off` : ''}</span></label>` : ''}
    </div>
    <div class="pl-sum"><div><span>Subtotal</span><span>${money(sub)}</span></div>${off ? `<div><span>Discount</span><span>−${money(off)}</span></div>` : ''}
      ${L.tax && rate ? `<div><span>Sales tax (${rate}%)</span><span>${money(total - pre)}</span></div>` : ''}<div class="tot"><span>Total</span><span>${money(total)}</span></div></div>
    <div id="er" style="margin-top:12px"></div>
    <button class="btn bigbtn" id="go" style="margin-top:14px">${C.paymentsEnabled ? 'Continue to payment' : 'Place order'}</button>
    <p class="muted" style="font-size:12px;text-align:center;margin-top:10px">${C.paymentsEnabled ? 'You’ll pay securely by card or bank on the next page.' : 'You’ll see how to pay on the next page.'}</p>`;
  const keep = ['nm', 'em', 'ph'].map(i => [i, (window._pv || {})[i] || '']); keep.forEach(([i, v]) => { $('#' + i).value = v; });
  ['nm', 'em', 'ph'].forEach(i => $('#' + i).addEventListener('input', e => { window._pv = window._pv || {}; window._pv[i] = e.target.value; }));
  const setQ = n => { qty = Math.max(1, Math.min(L.maxQty, Math.round(+n || 1))); if (off) recheck(); else render(); };
  if (L.qty) { $('#qm').onclick = () => setQ(qty - 1); $('#qp').onclick = () => setQ(qty + 1); $('#qty').onchange = e => setQ(e.target.value); }
  if (L.coupons) $('#cpb').onclick = () => { code = $('#cp').value.trim(); recheck(true); };
  $('#go').onclick = checkout;
}
async function recheck(show) {
  if (!code) { off = 0; render(); return; }
  const { data } = await sb.rpc('opsboss_paylink_coupon', { p_key: key, p_code: code, p_qty: qty });
  off = data && data.ok ? Number(data.off) || 0 : 0;
  render();
  if (show && !off) $('#cpm').innerHTML = '<span style="color:#dc2626">That code isn’t valid for this purchase.</span>';
}
async function checkout() {
  if (busy) return;
  const nm = $('#nm').value.trim(), em = $('#em').value.trim(), ph = $('#ph').value.trim(), er = $('#er');
  er.innerHTML = '';
  if (nm.length < 2) { er.innerHTML = `<div class="err">${ERR.name}</div>`; return; }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { er.innerHTML = `<div class="err">${ERR.email}</div>`; return; }
  busy = true; const b = $('#go'); b.disabled = true; b.textContent = 'One moment…';
  const { data, error } = await sb.rpc('opsboss_paylink_checkout', { p_key: key, p_qty: qty, p_name: nm, p_email: em, p_phone: ph, p_coupon: off ? code : '' });
  busy = false;
  if (error || !data || data.error) { b.disabled = false; b.textContent = 'Try again'; er.innerHTML = `<div class="err">${esc(ERR[data && data.error] || 'Something went wrong. Please try again or call us.')}</div>`; return; }
  location.href = 'portal.html?t=' + encodeURIComponent(data.token);
}
async function load() {
  if (!/^[a-z0-9]{16,64}$/.test(key)) { fail('Link not found', 'Check the link you were sent.'); return; }
  if (!window.supabase || !CFG.url) { fail('Unavailable', 'Please try again later.'); return; }
  sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc('opsboss_paylink_info', { p_key: key });
  if (error || !data || data.error) { fail('Link not available', ERR.invalid); return; }
  D = data; D.link.price = Number(D.link.price) || 0; D.link.maxQty = Number(D.link.maxQty) || 10;
  render();
}
load();
})();
