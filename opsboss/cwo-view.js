/* Tasquill — documento del work order para contratistas.
   Lo usan la app (vista previa / imprimir) y la página del contratista (contractor.html).
   Solo pinta "pub": lo que la empresa decidió mostrar. Nunca precios del cliente ni márgenes. */
(() => {
'use strict';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const money2 = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fDate = d => d ? new Date(String(d).length === 10 ? d + 'T12:00' : d).toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' }) : '';
const fTime = t => { if (!/^\d{1,2}:\d{2}$/.test(t || '')) return ''; const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const https = u => /^(https:\/\/|data:image\/|blob:)[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';
const lineTotal = l => num(l.qty || 1) * num(l.rate);
const payTotal = p => (p && p.lines && p.lines.length ? p.lines.reduce((s, l) => s + lineTotal(l), 0) : num(p && p.total));
const STATUS = { draft: 'Draft', sent: 'Sent', viewed: 'Viewed', accepted: 'Accepted', declined: 'Declined', in_progress: 'In progress', completed: 'Completed', paid: 'Paid', cancelled: 'Cancelled' };

const sec = (title, body) => body ? `<section class="cwo-sec"><h3>${title}</h3>${body}</section>` : '';
const list = arr => (arr || []).filter(x => String(x || '').trim()).length ? `<ul class="cwo-list">${arr.filter(x => String(x || '').trim()).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
const para = t => String(t || '').trim() ? `<p class="cwo-p">${esc(t)}</p>` : '';

function html(pub, meta = {}, company = {}) {
  const p = pub || {}, pay = p.pay || {}, total = payTotal(pay), ret = num(pay.retainage), site = p.site || {}, k = p.contractor || {};
  const where = [site.address, site.city, site.zip].filter(Boolean).join(', ');
  const map = where ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}` : '';
  const logo = https(company.logo);
  const facts = [
    ['Start', [fDate(p.start), fTime(p.startTime)].filter(Boolean).join(' · ')],
    ['Finish by', fDate(p.due)],
    ['Est. duration', p.days ? `${p.days} day${num(p.days) === 1 ? '' : 's'}` : ''],
    ['Trade', p.trade],
    ['Project', [p.project && p.project.number, p.project && p.project.title].filter(Boolean).join(' · ')],
  ].filter(x => x[1]);
  const mats = (p.materials || []).filter(m => String(m.name || '').trim());
  const photos = (p.photos || []).filter(x => https(x.url));
  return `<div class="cwo-doc">
  <header class="cwo-top"><div class="cwo-brand">${logo ? `<img src="${esc(logo)}" alt="${esc(company.name || '')}">` : `<b>${esc(company.name || '')}</b>`}<div class="cwo-co">${esc([company.address, company.phone, company.license].filter(Boolean).join(' · '))}</div></div>
    <div class="cwo-num"><div class="cwo-kicker">Work order</div><div class="cwo-n">${esc(meta.number || '')}</div>${meta.status ? `<span class="cwo-st st-${esc(meta.status)}">${esc(STATUS[meta.status] || meta.status)}</span>` : ''}</div></header>
  <h1 class="cwo-title">${esc(p.title || 'Work order')}</h1>
  <div class="cwo-grid">
    <div class="cwo-box"><div class="cwo-l">Contractor</div><div class="b">${esc(k.company || k.name || '—')}</div>${k.company && k.name ? `<div>${esc(k.name)}</div>` : ''}<div class="cwo-m">${esc([k.phone, k.email].filter(Boolean).join(' · '))}</div></div>
    <div class="cwo-box"><div class="cwo-l">Job site</div><div class="b">${esc(where || '—')}</div>${map ? `<a class="cwo-m" href="${esc(map)}" target="_blank" rel="noopener">Open in Maps ↗</a>` : ''}${site.contactName || site.contactPhone ? `<div class="cwo-m">On-site contact: ${esc([site.contactName, site.contactPhone].filter(Boolean).join(' · '))}</div>` : ''}</div>
  </div>
  ${facts.length ? `<div class="cwo-facts">${facts.map(([l, v]) => `<div><div class="cwo-l">${l}</div><div class="b">${esc(v)}</div></div>`).join('')}</div>` : ''}
  ${sec('Scope of work', para(p.scope) + list(p.tasks))}
  ${photos.length ? sec(`Project photos (${photos.length})`, `<div class="cwo-photos">${photos.map(x => `<a href="${esc(https(x.url))}" target="_blank" rel="noopener"><img src="${esc(https(x.url))}" alt="${esc(x.label || '')}" loading="lazy"><span>${esc(x.label || '')}</span></a>`).join('')}</div>`) : ''}
  ${mats.length ? sec('Materials', `<div class="cwo-tw"><table class="cwo-t"><thead><tr><th>Item</th><th class="r">Qty</th><th>Supplied by</th><th class="hm">Notes</th></tr></thead><tbody>${mats.map(m => `<tr><td>${esc(m.name)}</td><td class="r">${esc([m.qty, m.unit].filter(x => x !== '' && x != null).join(' '))}</td><td>${m.by === 'contractor' ? 'Contractor' : 'Company'}</td><td class="hm">${esc(m.notes || '')}</td></tr>`).join('')}</tbody></table></div>`) : ''}
  ${sec('Pay', `${(pay.lines || []).length ? `<div class="cwo-tw"><table class="cwo-t"><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${pay.lines.map(l => `<tr><td>${esc(l.desc || '')}</td><td class="r">${esc([l.qty || 1, l.unit].filter(Boolean).join(' '))}</td><td class="r">${money2(l.rate)}</td><td class="r">${money2(lineTotal(l))}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="cwo-total"><span>Total pay</span><b>${money2(total)}</b></div>${ret ? `<div class="cwo-m r">${ret}% retainage (${money2(total * ret / 100)}) held until final sign-off</div>` : ''}${para(pay.terms)}`)}
  ${sec('Site access', para(p.access))}
  ${sec('Safety & permits', para(p.safety) + (p.permit ? `<p class="cwo-p"><b>Permit:</b> ${esc(p.permit)}</p>` : ''))}
  ${sec('Deliverables to close out', list(p.deliverables))}
  ${sec('Requirements', list(p.requirements))}
  ${sec('Notes', para(p.notes))}
  ${sec('Terms', para(p.terms))}
  <footer class="cwo-foot">${p.issuedBy ? `Issued by ${esc(p.issuedBy)}` : ''}${p.issuedAt ? ` · ${fDate(p.issuedAt)}` : ''}${meta.signedBy ? `<br>Accepted by <b>${esc(meta.signedBy)}</b>${meta.acceptedAt ? ' on ' + fDate(meta.acceptedAt) : ''}` : ''}</footer>
</div>`;
}

const CSS = `.cwo-doc{background:#fff;color:#0f172a;border-radius:16px;padding:28px;font-size:14px;line-height:1.5}
.cwo-top{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;border-bottom:3px solid #0f172a;padding-bottom:14px;flex-wrap:wrap}
.cwo-brand img{max-height:46px;max-width:200px;display:block}.cwo-brand b{font-size:20px}.cwo-co{color:#64748b;font-size:12px;margin-top:4px}
.cwo-num{text-align:right}.cwo-kicker{font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#64748b;font-weight:700}.cwo-n{font-size:22px;font-weight:800}
.cwo-st{display:inline-block;margin-top:4px;font-size:12px;font-weight:700;border-radius:99px;padding:2px 10px;background:var(--brand-soft,#eef2ff);color:var(--brand-ink,#4338ca)}
.cwo-st.st-accepted,.cwo-st.st-completed,.cwo-st.st-paid{background:#ecfdf5;color:#047857}.cwo-st.st-declined,.cwo-st.st-cancelled{background:#fef2f2;color:#b91c1c}.cwo-st.st-in_progress{background:#fffbeb;color:#b45309}
.cwo-title{font-size:24px;margin:18px 0 12px;letter-spacing:-.01em}
.cwo-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.cwo-box{background:#f8fafc;border:1px solid #e5e8ef;border-radius:12px;padding:12px 14px}
.cwo-l{font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:700;margin-bottom:2px}.cwo-m{font-size:12.5px;color:#475569;display:block;margin-top:2px}
.cwo-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:14px 0;border:1px solid #e5e8ef;border-radius:12px;padding:12px 14px}
.cwo-sec{margin-top:18px;break-inside:avoid}.cwo-sec h3{font-size:13px;text-transform:uppercase;letter-spacing:1.2px;margin:0 0 8px;border-bottom:1px solid #e5e8ef;padding-bottom:6px}
.cwo-p{white-space:pre-wrap;margin:0 0 8px}.cwo-list{margin:0;padding-left:20px}.cwo-list li{margin:3px 0}
.cwo-tw{overflow-x:auto}.cwo-t{width:100%;border-collapse:collapse}.cwo-t th,.cwo-t td{text-align:left;padding:7px 8px;border-bottom:1px solid #eef0f4;font-size:13px}.cwo-t th{background:#f8fafc;color:#64748b;font-size:12px}.cwo-t .r,.cwo-m.r{text-align:right}
.cwo-total{display:flex;justify-content:space-between;align-items:center;background:#0f172a;color:#fff;border-radius:10px;padding:10px 14px;margin:10px 0 4px;font-size:15px}.cwo-total b{font-size:19px}
.cwo-photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.cwo-photos a{display:block;color:#475569;text-decoration:none;font-size:12px}.cwo-photos img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px;display:block;background:#f1f5f9}
.cwo-foot{margin-top:22px;border-top:1px solid #e5e8ef;padding-top:10px;color:#64748b;font-size:12.5px}
@media (max-width:600px){.cwo-doc{padding:18px}.cwo-grid{grid-template-columns:1fr}.cwo-num{text-align:left}.cwo-t .hm{display:none}}
@media print{.cwo-doc{padding:0;border-radius:0}.cwo-photos{grid-template-columns:repeat(4,1fr)}}`;

window.TasquillCWO = { html, css: CSS, payTotal, lineTotal, STATUS };
})();
