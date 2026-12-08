/* Nexis Power — propuesta para el cliente. La usan OpsBoss (vista previa / PDF) y el portal de firma.
   Solo recibe datos “públicos” (sin costos, márgenes ni comisiones). */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };
  const m0 = v => (n(v) < 0 ? '-$' : '$') + Math.abs(Math.round(n(v))).toLocaleString('en-US');
  const m2 = v => (n(v) < 0 ? '-$' : '$') + Math.abs(n(v)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fD = s => { if (!s) return ''; const d = new Date(String(s).length === 10 ? s + 'T12:00' : s); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };
  // Solo URLs http(s) o rutas relativas; se codifican los caracteres que romperían url('…').
  const safeUrl = u => { u = String(u || '').trim(); if (!u || /^(javascript|data|vbscript):/i.test(u) || !/^(https?:\/\/|\.?\/?[\w-])/i.test(u)) return ''; return u.replace(/[\s'"()\\<>]/g, c => encodeURIComponent(c)); };
  const ICON = {
    solar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    roofing: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/></svg>',
    hvac: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M4.9 7l14.2 10M4.9 17L19.1 7"/><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/></svg>',
  };
  const CSS = `
.nxp{--nx:#0b2545;--nx2:#f5a524;--ink:#0f172a;--mut:#5b6476;--line:#e6e9f0;--soft:#f6f8fb;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#fff;line-height:1.5;max-width:900px;margin:0 auto;border-radius:18px;overflow:hidden;box-shadow:0 1px 3px rgba(15,23,42,.08)}
.nxp *{box-sizing:border-box}
.nxp-cover{background:var(--nx);color:#fff;padding:34px 38px 30px;position:relative}
.nxp-cover:after{content:"";position:absolute;left:0;right:0;bottom:0;height:5px;background:var(--nx2)}
.nxp-top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
.nxp-logo{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:.14em;font-size:19px}
.nxp-logo img{max-height:46px;max-width:200px}
.nxp-mark{width:38px;height:38px;border-radius:10px;background:var(--nx2);color:var(--nx);display:grid;place-items:center}
.nxp-mark svg{width:22px;height:22px}
.nxp-meta{text-align:right;font-size:12.5px;opacity:.85}
.nxp-cover h1{font-size:30px;line-height:1.15;margin:28px 0 6px;letter-spacing:-.01em;font-weight:800}
.nxp-cover .sub{opacity:.85;font-size:14.5px}
.nxp-for{margin-top:18px;display:flex;gap:28px;flex-wrap:wrap;font-size:13px}
.nxp-for b{display:block;font-size:15px}
.nxp-for span{opacity:.7;text-transform:uppercase;font-size:10.5px;letter-spacing:.09em}
.nxp-body{padding:30px 38px 34px}
.nxp h2{font-size:19px;margin:0 0 12px;letter-spacing:-.01em}
.nxp-sec{margin-top:30px}
.nxp-glance{display:grid;grid-template-columns:1.25fr 1fr;gap:16px}
.nxp-big{background:var(--soft);border-radius:14px;padding:20px 22px}
.nxp-big .l{font-size:12px;color:var(--mut);text-transform:uppercase;letter-spacing:.08em}
.nxp-big .v{font-size:38px;font-weight:800;letter-spacing:-.02em;color:var(--nx);line-height:1.1;margin-top:4px}
.nxp-big .s{color:var(--mut);font-size:13.5px;margin-top:6px}
.nxp-kv{display:grid;gap:8px}
.nxp-kv>div{display:flex;justify-content:space-between;gap:10px;border-bottom:1px dashed var(--line);padding:6px 0;font-size:14px}
.nxp-kv>div b{white-space:nowrap}
.nxp-kv .hl b{color:#047857}
.nxp-svcs{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:16px}
.nxp-svc{border:1px solid var(--line);border-radius:14px;padding:14px 16px;display:flex;gap:12px;align-items:center}
.nxp-ic{width:42px;height:42px;border-radius:12px;background:#fff7e6;color:#b45309;display:grid;place-items:center;flex:none}
.nxp-ic svg{width:24px;height:24px}
.nxp-svc .t{font-weight:700;font-size:14.5px}
.nxp-svc .p{color:var(--mut);font-size:13px}
.nxp-card{border:1px solid var(--line);border-radius:16px;padding:22px;margin-top:16px;break-inside:avoid}
.nxp-card-h{display:flex;gap:14px;align-items:center;margin-bottom:14px}
.nxp-card-h h3{margin:0;font-size:18px}
.nxp-card-h .p{color:var(--mut);font-size:13.5px}
.nxp-specs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px}
.nxp-spec{background:var(--soft);border-radius:12px;padding:11px 13px}
.nxp-spec .l{font-size:11px;color:var(--mut);text-transform:uppercase;letter-spacing:.07em}
.nxp-spec .v{font-weight:700;font-size:15px;margin-top:2px}
.nxp-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:22px}
.nxp-inc{list-style:none;margin:0;padding:0}
.nxp-inc li{position:relative;padding:5px 0 5px 26px;font-size:13.5px}
.nxp-inc li:before{content:"";position:absolute;left:0;top:8px;width:16px;height:16px;border-radius:50%;background:#dcfce7 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 8.2l2.2 2.2 4.8-5' fill='none' stroke='%23047857' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/16px no-repeat}
.nxp-h4{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--mut);margin:0 0 8px;font-weight:700}
.nxp-lines{width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed}
.nxp-lines td{white-space:normal;background:none;padding:7px 0;border-bottom:1px solid var(--line);vertical-align:top}
.nxp-lines td:last-child{text-align:right;white-space:nowrap;padding-left:12px;width:105px}
.nxp-lines tr.tot td{border-bottom:0;font-weight:800;font-size:15.5px;padding-top:10px}
.nxp-lines tr.neg td:last-child{color:#047857}
.nxp-save{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:16px}
.nxp-save>div{border-radius:12px;padding:12px 14px;background:#ecfdf5}
.nxp-save .l{font-size:11px;color:#047857;text-transform:uppercase;letter-spacing:.07em}
.nxp-save .v{font-weight:800;font-size:19px;color:#065f46}
.nxp-pay{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.nxp-po{border:1.5px solid var(--line);border-radius:14px;padding:16px}
.nxp-po.rec{border-color:var(--nx2);background:#fffbeb}
.nxp-po .t{font-weight:700}
.nxp-po .v{font-size:24px;font-weight:800;color:var(--nx);margin:4px 0 2px}
.nxp-po .s{font-size:12.5px;color:var(--mut)}
.nxp-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;counter-reset:st}
.nxp-steps>div{background:var(--soft);border-radius:12px;padding:12px 14px;font-size:13px;counter-increment:st}
.nxp-steps>div:before{content:counter(st);display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--nx);color:#fff;font-weight:700;font-size:12px;margin-bottom:6px}
.nxp-steps b{display:block;font-size:14px}
.nxp-why{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
.nxp-why>div{border-left:3px solid var(--nx2);padding:4px 0 4px 12px;font-size:13px;color:var(--mut)}
.nxp-why b{display:block;color:var(--ink);font-size:14px}
.nxp-note{background:var(--soft);border-radius:12px;padding:12px 14px;font-size:13.5px;white-space:pre-wrap}
.nxp-fine{font-size:11px;color:#8a93a5;margin-top:26px;line-height:1.55}
.nxp-foot{background:var(--soft);padding:16px 38px;font-size:12.5px;color:var(--mut);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
.nxp-foot b{color:var(--nx)}
@media(max-width:640px){.nxp-cover,.nxp-body{padding-left:20px;padding-right:20px}.nxp-foot{padding:14px 20px}.nxp-glance,.nxp-cols{grid-template-columns:minmax(0,1fr)}.nxp-specs,.nxp-save{grid-template-columns:repeat(2,minmax(0,1fr))}.nxp-card{padding:16px}.nxp-lines td{word-break:break-word}.nxp-cover h1{font-size:25px}.nxp-big .v{font-size:32px}.nxp-meta{text-align:left}}
.nxa{font-family:Georgia,"Times New Roman",serif;color:#111827;background:#fff;max-width:900px;margin:0 auto;padding:40px 46px;line-height:1.55;font-size:14px}
.nxa *{box-sizing:border-box}
.nxa-top{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;border-bottom:3px solid var(--nx,#0b2545);padding-bottom:14px;flex-wrap:wrap}
.nxa-co{font-family:Inter,system-ui,sans-serif;font-weight:800;letter-spacing:.14em;color:var(--nx,#0b2545);font-size:17px}
.nxa-co img{max-height:42px}
.nxa-meta{font-family:Inter,system-ui,sans-serif;font-size:12px;color:#5b6476;text-align:right}
.nxa h1{font-size:24px;margin:22px 0 4px;text-align:center;letter-spacing:.02em}
.nxa .sub{text-align:center;color:#5b6476;font-size:13px;margin-bottom:20px}
.nxa-parties{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:18px}
.nxa-parties>div{border:1px solid #e3e6ee;border-radius:10px;padding:12px 14px;font-size:13px}
.nxa-parties b{display:block;font-size:14.5px}
.nxa-lbl{font-family:Inter,system-ui,sans-serif;font-size:10.5px;text-transform:uppercase;letter-spacing:.09em;color:#6b7280;margin-bottom:3px}
.nxa table{width:100%;border-collapse:collapse;margin:6px 0 4px;table-layout:fixed}
.nxa td,.nxa th{padding:7px 8px;border-bottom:1px solid #e3e6ee;text-align:left;vertical-align:top;white-space:normal;background:none;font-size:13.5px}
.nxa th{font-family:Inter,system-ui,sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#6b7280}
.nxa td.r,.nxa th.r{text-align:right;width:120px}
.nxa tr.tot td{font-weight:700;border-bottom:2px solid #111827}
.nxa h2{font-size:15.5px;margin:20px 0 6px}
.nxa p{margin:0 0 8px}
.nxa-notice{border:1.5px solid #111827;padding:10px 14px;margin:12px 0;font-size:13px}
.nxa-sig{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:28px}
.nxa-sig>div{border-top:1.5px solid #111827;padding-top:6px;font-size:12.5px}
.nxa-sig .who{font-weight:700;font-size:14px}
.nxa-sig img{max-height:70px;display:block;margin-bottom:4px}
.nxa-stamp{font-family:Inter,system-ui,sans-serif;font-size:11.5px;color:#047857}
@media(max-width:640px){.nxa{padding:24px 18px}.nxa-parties,.nxa-sig{grid-template-columns:1fr}.nxa-meta{text-align:left}.nxa td.r,.nxa th.r{width:96px}}
@media print{.nxa{padding:0;max-width:none}.nxa h2{break-after:avoid}.nxa-sig{break-inside:avoid}}
@media print{.nxp{box-shadow:none;border-radius:0;max-width:none}.nxp-cover,.nxp-save>div,.nxp-spec,.nxp-big,.nxp-po.rec,.nxp-steps>div,.nxp-foot{-webkit-print-color-adjust:exact;print-color-adjust:exact}.nxp-card,.nxp-sec{break-inside:avoid}}`;
  const CSS2 = `
.nxp-cover.hero{background:linear-gradient(100deg,var(--nx) 0%,rgba(11,37,69,.86) 40%,rgba(11,37,69,.25) 72%,rgba(11,37,69,0) 100%),var(--hero) center/cover no-repeat,var(--nx);background:linear-gradient(100deg,var(--nx) 0%,color-mix(in srgb,var(--nx) 86%,transparent) 40%,color-mix(in srgb,var(--nx) 22%,transparent) 72%,transparent 100%),var(--hero) center/cover no-repeat,var(--nx);min-height:360px;display:flex;flex-direction:column}
.nxp-cover.hero h1,.nxp-cover.hero .sub,.nxp-cover.hero .nxp-for{max-width:520px;text-shadow:0 1px 12px rgba(0,0,0,.25)}
.nxp-cover.hero h1{margin-top:auto;padding-top:40px}
.nxp-cover.hero .nxp-meta,.nxp-cover.hero .nxp-logo{text-shadow:0 1px 8px rgba(0,0,0,.55)}
.nxp-lead{color:var(--mut);font-size:13.5px;margin:-6px 0 14px}
.nxp-eq{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}
.nxp-eqc{border:1px solid var(--line);border-radius:14px;overflow:hidden;background:#fff;break-inside:avoid}
.nxp-eqc .ph{aspect-ratio:4/3;background:var(--soft);display:flex;align-items:center;justify-content:center;color:var(--nx)}
.nxp-eqc .ph img{width:100%;height:100%;object-fit:cover;display:block}
.nxp-eqc .ph svg{width:44px;height:44px;opacity:.5}
.nxp-eqc .b{padding:10px 13px 12px}
.nxp-eqc .k{font-size:10.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--mut);font-weight:600}
.nxp-eqc .t{font-weight:700;font-size:14px;line-height:1.3;margin-top:2px}
.nxp-eqc .s{color:var(--mut);font-size:12.5px;margin-top:3px}
@media(max-width:640px){.nxp-cover.hero{background:linear-gradient(180deg,rgba(11,37,69,.7) 0,rgba(11,37,69,0) 115px,rgba(11,37,69,0) 140px,rgba(11,37,69,1) 205px),var(--hero) center top/100% auto no-repeat,var(--nx);background:linear-gradient(180deg,color-mix(in srgb,var(--nx) 70%,transparent) 0,transparent 115px,transparent 140px,var(--nx) 205px),var(--hero) center top/100% auto no-repeat,var(--nx);min-height:0}.nxp-cover.hero h1{padding-top:96px;margin-top:0}.nxp-eq{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}}
@media print{.nxp-eqc,.nxp-cover.hero{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
  function css() { if (document.getElementById('nxp-css')) return; const s = document.createElement('style'); s.id = 'nxp-css'; s.textContent = CSS + CSS2; document.head.appendChild(s); }

  // p: propuesta pública · o: { company, customer, number, date, validUntil, preparedBy, signed }
  function html(p, o) {
    css(); p = p || {}; o = o || {};
    const co = o.company || {}, cu = o.customer || {}, b = p.brand || {};
    const svcs = p.services || [];
    const style = `${b.color ? `--nx:${esc(b.color)};` : ''}${b.accent ? `--nx2:${esc(b.accent)};` : ''}`;
    const logo = b.logo ? `<img src="${esc(b.logo)}" alt="${esc(co.name || 'Nexis Power')}">` : `<span class="nxp-mark">${ICON.solar}</span><span>${esc((co.name || 'Nexis Power').toUpperCase())}</span>`;
    const names = svcs.map(s => s.short || s.title);
    const net = n(p.net || p.total);
    const glance = `<div class="nxp-glance">
      <div class="nxp-big"><div class="l">${n(p.rebate) ? 'Your estimated cost after incentives' : 'Your total investment'}</div><div class="v">${m0(net)}</div>
        <div class="s">${n(p.rebate) ? `Project price ${m0(p.total)} minus an estimated ${m0(p.rebate)} in rebates.` : 'One clear price — design, permits, equipment and installation included.'}${p.payFrom ? `<br>Or from <b>${m0(p.payFrom.amount)}/mo</b> with ${esc(p.payFrom.label)}.` : ''}</div></div>
      <div class="nxp-kv">
        ${svcs.map(s => `<div><span>${esc(s.short || s.title)}</span><b>${m0(s.price)}</b></div>`).join('')}
        ${n(p.discount) ? `<div class="hl"><span>${esc(p.discountLabel || 'Bundle savings')}</span><b>−${m0(p.discount)}</b></div>` : ''}
        <div><span><b>Project price</b></span><b>${m0(p.total)}</b></div>
        ${n(p.rebate) ? `<div class="hl"><span>Estimated rebates & incentives</span><b>−${m0(p.rebate)}</b></div>` : ''}
        ${n(p.deposit) ? `<div><span>Deposit to get started</span><b>${m0(p.deposit)}</b></div>` : ''}
      </div></div>
      ${svcs.length > 1 ? `<div class="nxp-svcs">${svcs.map(s => `<div class="nxp-svc"><div class="nxp-ic">${ICON[s.div] || ''}</div><div><div class="t">${esc(s.short || s.title)}</div><div class="p">${esc(s.headline || '')}</div></div></div>`).join('')}</div>` : ''}`;
    const card = s => `<div class="nxp-card"><div class="nxp-card-h"><div class="nxp-ic">${ICON[s.div] || ''}</div><div><h3>${esc(s.title)}</h3><div class="p">${esc(s.headline || '')}</div></div></div>
      ${(s.specs || []).length ? `<div class="nxp-specs">${s.specs.map(([l, v]) => `<div class="nxp-spec"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div></div>`).join('')}</div>` : ''}
      <div class="nxp-cols"><div><div class="nxp-h4">What’s included</div><ul class="nxp-inc">${(s.included || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>${s.warranty ? `<div class="nxp-h4" style="margin-top:14px">Warranty</div><div style="font-size:13.5px">${esc(s.warranty)}</div>` : ''}</div>
      <div><div class="nxp-h4">Price</div><table class="nxp-lines">${(s.lines || []).map(([l, v]) => `<tr class="${n(v) < 0 ? 'neg' : ''}"><td>${esc(l)}</td><td>${n(v) < 0 ? '−' + m0(-n(v)) : m0(v)}</td></tr>`).join('')}<tr class="tot"><td>${esc(s.short || s.title)} total</td><td>${m0(s.price)}</td></tr></table>
        ${s.rebate ? `<p style="font-size:12.5px;color:#047857;margin:10px 0 0">Estimated ${esc(s.rebate.label)}: <b>${m0(s.rebate.amount)}</b></p>` : ''}</div></div>
      ${s.savings ? `<div class="nxp-save">${s.savings.map(([l, v]) => `<div><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div></div>`).join('')}</div>` : ''}</div>`;
    const pays = (p.payments || []).length ? `<div class="nxp-sec"><h2>Ways to pay</h2><div class="nxp-pay">${p.payments.map((x, i) => `<div class="nxp-po ${x.rec ? 'rec' : ''}"><div class="t">${esc(x.title)}${x.rec ? ' · <span style="color:#b45309">Popular</span>' : ''}</div><div class="v">${esc(x.big)}</div><div class="s">${esc(x.sub || '')}</div></div>`).join('')}</div></div>` : '';
    const steps = (p.steps || []).length ? `<div class="nxp-sec"><h2>What happens next</h2><div class="nxp-steps">${p.steps.map(([t, d]) => `<div><b>${esc(t)}</b>${esc(d)}</div>`).join('')}</div></div>` : '';
    const why = (p.why || []).length ? `<div class="nxp-sec"><h2>Why ${esc(co.name || 'Nexis Power')}</h2><div class="nxp-why">${p.why.map(([t, d]) => `<div><b>${esc(t)}</b>${esc(d)}</div>`).join('')}</div></div>` : '';
    const hero = safeUrl(p.hero);
    const eqs = (p.equipment || []).filter(x => x && x.name);
    const equip = eqs.length ? `<div class="nxp-sec"><h2>Your equipment</h2><p class="nxp-lead">The products we’ll install in your home.</p><div class="nxp-eq">${eqs.map(x => { const u = safeUrl(x.img); return `<div class="nxp-eqc"><div class="ph">${u ? `<img src="${u}" alt="${esc(x.name)}">` : (ICON[x.div] || '')}</div><div class="b"><div class="k">${esc(x.label || '')}</div><div class="t">${esc(x.name)}</div>${x.spec ? `<div class="s">${esc(x.spec)}</div>` : ''}</div></div>`; }).join('')}</div></div>` : '';
    return `<div class="nxp" style="${style}">
      <div class="nxp-cover${hero ? ' hero' : ''}"${hero ? ` style="--hero:url('${hero}')"` : ''}><div class="nxp-top"><div class="nxp-logo">${logo}</div><div class="nxp-meta">Proposal ${esc(o.number || '')}<br>${fD(o.date)}${o.validUntil ? `<br>Valid until ${fD(o.validUntil)}` : ''}</div></div>
        <h1>${esc(p.headline || 'Your home energy proposal')}</h1><div class="sub">${esc(names.join(' · '))}</div>
        <div class="nxp-for"><div><span>Prepared for</span><b>${esc(cu.name || '')}</b>${esc([cu.address, [cu.city, cu.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '))}</div>${o.preparedBy ? `<div><span>Your advisor</span><b>${esc(o.preparedBy)}</b>${esc(co.phone || '')}</div>` : ''}</div></div>
      <div class="nxp-body">
        <div><h2>Your investment at a glance</h2>${glance}</div>
        <div class="nxp-sec"><h2>Your project</h2>${svcs.map(card).join('')}</div>
        ${equip}
        ${pays}${steps}${why}
        ${p.notes ? `<div class="nxp-sec"><h2>Notes from your advisor</h2><div class="nxp-note">${esc(p.notes)}</div></div>` : ''}
        <div class="nxp-fine">${(p.fine || []).map(esc).join(' ')}${co.terms ? ' ' + esc(co.terms) : ''}</div>
      </div>
      <div class="nxp-foot"><span><b>${esc(co.name || 'Nexis Power')}</b>${co.license ? ' · ' + esc(co.license) : ''}</span><span>${[co.phone, co.email, b.web || 'nexispower.com'].filter(Boolean).map(esc).join(' · ')}</span></div>
    </div>`;
  }

  // Contrato (Home Improvement Agreement) generado desde la propuesta. o.signed = { name, at, image? }
  function agreement(p, o) {
    css(); p = p || {}; o = o || {};
    const co = o.company || {}, cu = o.customer || {}, b = p.brand || {}, a = p.agreement || {}, sg = o.signed, csg = o.contractorSigned;
    const style = `${b.color ? `--nx:${esc(b.color)};` : ''}`;
    const addr = [cu.address, [cu.city, cu.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const svc = p.services || [], bal = Math.max(0, n(p.total) - n(p.deposit));
    return `<div class="nxa" style="${style}">
      <div class="nxa-top"><div class="nxa-co">${b.logo ? `<img src="${esc(b.logo)}" alt="${esc(co.name || '')}">` : esc((co.name || 'Nexis Power').toUpperCase())}</div>
        <div class="nxa-meta">${esc(co.address || '')}<br>${[co.phone, co.email].filter(Boolean).map(esc).join(' · ')}<br>${esc(co.license || '')}${a.hic ? ` · MA HIC Reg. #${esc(a.hic)}` : ''}</div></div>
      <h1>${esc(a.title || 'Home Improvement Agreement')}</h1>
      <div class="sub">Agreement for Proposal ${esc(o.number || '')} · ${fD(sg ? sg.at : o.date)}</div>
      <div class="nxa-parties"><div><div class="nxa-lbl">Contractor</div><b>${esc(co.name || '')}</b>${esc(co.address || '')}<br>${esc(co.phone || '')}${co.email ? ' · ' + esc(co.email) : ''}</div>
        <div><div class="nxa-lbl">Customer (Owner)</div><b>${esc(cu.name || '')}</b>${esc(addr)}<br>${[cu.phone, cu.email].filter(Boolean).map(esc).join(' · ')}</div></div>
      <div class="nxa-lbl">Project address</div><p><b>${esc(addr || 'As listed above')}</b></p>
      <h2>Work and contract price</h2>
      <table><thead><tr><th>Work</th><th class="r">Price</th></tr></thead><tbody>
        ${svc.map(x => `<tr><td><b>${esc(x.title)}</b><br><span style="color:#5b6476">${esc(x.headline || '')}</span></td><td class="r">${m2(x.price)}</td></tr>`).join('')}
        ${n(p.discount) ? `<tr><td>${esc(p.discountLabel || 'Discount')}</td><td class="r">−${m2(p.discount)}</td></tr>` : ''}
        <tr class="tot"><td>Contract price</td><td class="r">${m2(p.total)}</td></tr>
        ${n(p.deposit) ? `<tr><td>Deposit due at signing</td><td class="r">${m2(p.deposit)}</td></tr><tr><td>Balance due at substantial completion</td><td class="r">${m2(bal)}</td></tr>` : ''}
      </tbody></table>
      ${n(p.rebate) ? `<p style="font-size:12.5px;color:#5b6476">Estimated rebates of ${m0(p.rebate)} are not deducted from the contract price; they are paid by the program and are not guaranteed.</p>` : ''}
      ${(a.sections || []).map(([t, x], i) => `<h2>${i + 1}. ${esc(t)}</h2>${String(x || '').split(/\n{2,}/).map(par => /^NOTICE/i.test(par) ? `<div class="nxa-notice">${esc(par)}</div>` : `<p>${esc(par)}</p>`).join('')}`).join('')}
      <div class="nxa-sig">
        <div>${sg ? `${sg.image ? `<img src="${esc(sg.image)}" alt="Signature">` : ''}<div class="who">${esc(sg.name)}</div><div class="nxa-stamp">✓ Signed electronically ${fD(sg.at)}${sg.time ? ' · ' + esc(sg.time) : ''}</div>` : '<div style="height:44px"></div>'}<div>Customer (Owner) signature${sg ? '' : ' and date'}</div></div>
        <div>${csg ? `<div class="who">${esc(csg)}</div><div class="nxa-stamp">For ${esc(co.name || '')}</div>` : `<div class="who">${esc(co.name || '')}</div>`}<div>Contractor — authorized representative</div></div>
      </div></div>`;
  }
  window.NexisProposal = { html, agreement, money: m0, money2: m2 };
})();
