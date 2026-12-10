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
  function htmlV1(p, o) {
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

  /* ───────── Proposal v2: documento por páginas (estilo PDF) ─────────
     Tema por cuenta: p.theme { name, logo, accent, dark }. Contenido de la empresa: p.co. Por servicio: product, stats,
     layers, why, mfg, work, incl, notIncl, warr. Todo es opcional: una propuesta vieja se ve igual de bien con menos secciones. */
  const CSS3 = `
.nxd{--ac:#4f46e5;--dk:#14151c;--hl:#f59e0b;--ink:#15171c;--mut:#5f6675;--line:#e3e6ec;--soft:#f5f6f8;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);line-height:1.5;max-width:880px;margin:0 auto;display:flex;flex-direction:column;gap:18px}
.nxd *{box-sizing:border-box}
.nxd-pg{background:#fff;border-radius:14px;box-shadow:0 1px 3px rgba(15,23,42,.08);padding:34px 40px 22px;display:flex;flex-direction:column;position:relative;overflow:hidden}
.nxd-mono{font-family:"JetBrains Mono","SF Mono",ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.12em;font-size:10.5px}
.nxd-hd{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:22px}
.nxd-hd .nxd-mono{color:var(--mut)}
.nxd-logo{display:flex;align-items:center;gap:9px;font-weight:800;font-size:20px;letter-spacing:-.01em;color:var(--dk)}
.nxd-logo img{max-height:38px;max-width:190px;display:block}
.nxd-logo .mk{width:30px;height:30px;border-radius:8px;background:var(--ac);display:grid;place-items:center;flex:none}
.nxd-logo .mk svg{width:18px;height:18px}
.nxd-ft{display:flex;justify-content:space-between;margin-top:auto;padding-top:22px;color:#9aa1ad}
.nxd-kick{color:var(--ac);font-weight:600}
.nxd-h1{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;border-bottom:2px solid var(--dk);padding-bottom:12px;margin:4px 0 20px;flex-wrap:wrap}
.nxd-h1 h2{font-size:30px;line-height:1.1;margin:0;letter-spacing:-.02em;font-weight:700}
.nxd-h1 .sub{color:var(--mut);font-size:12.5px}
.nxd h3{font-size:16px;margin:22px 0 10px;letter-spacing:-.01em}
.nxd p{margin:0 0 10px}
.nxd-cover{padding:0}
.nxd-cover .ph{height:330px;background:var(--dk) center/cover no-repeat;position:relative}
.nxd-cover .ph:before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.5),rgba(0,0,0,0) 40%)}
.nxd-cover .ph .nxd-hd{position:absolute;left:40px;right:40px;top:28px;margin:0}
.nxd-cover .ph .nxd-logo{color:#fff}
.nxd-cover .ph .nxd-mono{color:rgba(255,255,255,.85)}
.nxd-cover .bd{padding:28px 40px 22px;display:flex;flex-direction:column;flex:1}
.nxd-bar{width:44px;height:4px;background:var(--ac);margin-bottom:14px}
.nxd-cover h1{font-size:40px;line-height:1.05;margin:8px 0 6px;letter-spacing:-.02em}
.nxd-cover .addr{color:#3b4150;font-size:14px}
.nxd-cover .tag{color:var(--mut);font-size:12.5px;margin-top:6px}
.nxd-sum{background:var(--dk);color:#fff;border-radius:6px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:22px 0}
.nxd-sum>div{padding:16px 18px}
.nxd-sum>div+div{border-left:1px solid rgba(255,255,255,.14)}
.nxd-sum .nxd-mono{color:var(--hl);font-size:9.5px}
.nxd-sum b{display:block;font-size:24px;letter-spacing:-.01em;margin-top:4px;line-height:1.15}
.nxd-sum small{color:rgba(255,255,255,.65);font-size:11.5px}
.nxd-meta{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:16px;font-size:13.5px}
.nxd-meta .nxd-mono{color:var(--ac);font-size:9.5px;margin-bottom:3px}
.nxd-inside{border-top:1px solid var(--line);margin-top:22px;padding-top:12px;color:var(--mut);font-size:12px}
.nxd-2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:22px}
.nxd-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:14px 0}
.nxd-tile{border-left:3px solid var(--ac);background:#fff;box-shadow:0 0 0 1px var(--line) inset;padding:11px 13px;border-radius:3px}
.nxd-tile .nxd-mono{color:var(--mut);font-size:9.5px}
.nxd-tile b{display:block;font-size:19px;margin-top:3px;letter-spacing:-.01em}
.nxd-tile small{color:var(--mut);font-size:11.5px;display:block;line-height:1.35}
.nxd-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.nxd-box{border:1px solid var(--line);border-radius:6px;padding:13px 15px;font-size:12.5px}
.nxd-box .nxd-mono{color:var(--mut);font-size:9.5px;margin-bottom:5px}
.nxd-photo img{width:100%;border-radius:4px;display:block;aspect-ratio:1/1.05;object-fit:cover}
.nxd-cap{color:var(--mut);margin-top:6px;font-size:9.5px}
.nxd-revs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.nxd-rev{border:1px solid var(--line);border-radius:6px;padding:14px 16px;font-size:12.5px}
.nxd-rev .st{color:var(--hl);letter-spacing:3px;font-size:12px}
.nxd-rev .q{margin:6px 0 10px}
.nxd-rev .w{font-size:11.5px;color:var(--mut)}
.nxd-rev .w b{color:var(--ink)}
.nxd-prod{border:1px solid var(--line);border-radius:6px;padding:16px;display:grid;grid-template-columns:150px minmax(0,1fr);gap:16px;align-items:center}
.nxd-prod .lg{display:flex;align-items:center;gap:10px}
.nxd-prod .lg img{max-width:54px;max-height:54px}
.nxd-prod .lg .nxd-mono{color:var(--ac);font-size:9.5px}
.nxd-prod .lg .nxd-mono+div{font-size:12px;font-weight:600}
.nxd-prod h4{margin:0 0 4px;font-size:15.5px}
.nxd-prod p{font-size:12.5px;color:#3b4150;margin:0}
.nxd-prodph{margin-top:12px}
.nxd-prodph img{width:100%;max-height:300px;object-fit:cover;border-radius:6px;display:block}
.nxd-layers{border:1px solid var(--line);border-radius:6px;overflow:hidden}
.nxd-layers>div{display:grid;grid-template-columns:28px 150px minmax(0,1fr);gap:10px;padding:9px 14px;font-size:12.5px;border-top:1px solid var(--line)}
.nxd-layers>div:first-child{border-top:0}
.nxd-layers .n{color:var(--ac)}
.nxd-layers b{font-weight:600}
.nxd-layers span:last-child{color:#3b4150}
.nxd-note{color:var(--mut);font-size:11.5px;margin-top:8px}
.nxd-dark{background:var(--dk);color:#fff;border-radius:6px;padding:20px 22px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px;align-items:center}
.nxd-dark .nxd-mono{color:var(--hl);font-size:9.5px}
.nxd-dark h4{font-size:18px;margin:6px 0 8px;line-height:1.25}
.nxd-dark p{font-size:12.5px;color:rgba(255,255,255,.78)}
.nxd-dark ul{margin:8px 0 0;padding:0;list-style:none;font-size:12px}
.nxd-dark li{padding:3px 0 3px 18px;position:relative}
.nxd-dark li:before{content:"";position:absolute;left:0;top:9px;width:7px;height:7px;background:var(--ac)}
.nxd-dark img{max-width:90px;max-height:90px}
.nxd-big{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}
.nxd-big>div{border:1px solid var(--line);border-radius:6px;padding:12px 15px}
.nxd-big b{display:block;color:var(--ac);font-size:22px;letter-spacing:-.01em;line-height:1.15}
.nxd-big .t{font-weight:600;font-size:12.5px;margin:2px 0}
.nxd-big small{color:var(--mut);font-size:11.5px;display:block;line-height:1.4}
.nxd-fine{color:var(--mut);font-size:10.5px;margin-top:12px;line-height:1.45}
.nxd-price{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.nxd-price>div{border:1px solid var(--line);border-radius:6px;padding:16px 18px}
.nxd-price>div.k{background:var(--dk);color:#fff;border-color:var(--dk)}
.nxd-price .nxd-mono{font-size:9.5px;color:var(--mut)}
.nxd-price .k .nxd-mono{color:var(--hl)}
.nxd-price b{display:block;font-size:32px;letter-spacing:-.02em;margin:4px 0 2px;line-height:1.1}
.nxd-price small{font-size:12px;color:var(--mut)}
.nxd-price .k small{color:rgba(255,255,255,.7)}
.nxd-lines{width:100%;border-collapse:collapse;font-size:13px;table-layout:fixed}
.nxd-lines td{padding:10px 4px;border-bottom:1px solid var(--line);vertical-align:top}
.nxd-lines td:last-child{text-align:right;width:120px;font-variant-numeric:tabular-nums}
.nxd-lines td small{display:block;color:var(--mut);font-size:11.5px}
.nxd-lines tr.neg td:last-child{color:#047857}
.nxd-lines tr.tot td{font-weight:700;border-bottom:2px solid var(--dk);font-size:14px}
.nxd-lines tr.sub td{color:var(--mut)}
.nxd-pays{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
.nxd-pays>div{border:1px solid var(--line);border-radius:6px;padding:12px 14px;font-size:12px}
.nxd-pays>div.rec{border-color:var(--ac);box-shadow:0 0 0 1px var(--ac) inset}
.nxd-pays b{display:block;font-size:20px;margin:3px 0}
.nxd-pays .t{font-weight:600;font-size:12.5px}
.nxd-pays .s{color:var(--mut)}
.nxd-war{border:1px solid var(--line);border-radius:6px;padding:18px 20px;margin-bottom:12px}
.nxd-war .nxd-mono{color:var(--ac);font-size:9.5px}
.nxd-war h4{font-size:16px;margin:4px 0 6px}
.nxd-war p{font-size:12.5px;color:#3b4150}
.nxd-war.hasyr{display:grid;grid-template-columns:minmax(0,1fr) 96px;gap:16px}
.nxd-yr{text-align:center;align-self:start;border-left:1px solid var(--line);padding-left:12px}
.nxd-yr b{display:block;font-size:40px;color:var(--ac);line-height:1}
.nxd-chk{list-style:none;padding:0;margin:8px 0 0;font-size:12.5px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 18px}
.nxd-chk.one{grid-template-columns:1fr}
.nxd-chk li{padding-left:20px;position:relative}
.nxd-chk li:before{content:"";position:absolute;left:2px;top:5px;width:8px;height:8px;border:2px solid var(--ac);border-radius:2px}
.nxd-inc{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.nxd-inc>div{border:1px solid var(--line);border-radius:6px;padding:13px 15px}
.nxd-inc .nxd-mono{color:var(--ac);font-size:9.5px;margin-bottom:6px}
.nxd-steps{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:24px}
.nxd-step{display:grid;grid-template-columns:40px minmax(0,1fr);gap:8px;padding:10px 0;border-bottom:1px solid var(--line);font-size:12.5px}
.nxd-step .n{color:var(--ac);font-size:18px;font-weight:700}
.nxd-step b{display:block;font-size:14px}
.nxd-wt{border:1px solid var(--line);border-radius:6px;padding:12px 14px;font-size:12px}
.nxd-wt>div{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px dashed var(--line)}
.nxd-wt>div:last-child{border:0}
.nxd-wt b{text-align:right}
.nxd-cta{background:var(--dk);color:#fff;border-radius:6px;padding:20px 22px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;align-items:center;margin-top:18px}
.nxd-cta h4{margin:0 0 4px;font-size:18px}
.nxd-cta p{margin:0;color:rgba(255,255,255,.75);font-size:12.5px}
.nxd-cta .nxd-mono{color:var(--hl);font-size:9.5px;text-align:right}
.nxd-cta b{display:block;font-size:18px;text-align:right}
.nxd-eq{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin-top:12px}
.nxd-eq>div{border:1px solid var(--line);border-radius:6px;overflow:hidden;font-size:12px}
.nxd-eq .im{aspect-ratio:4/3;background:var(--soft) center/cover no-repeat}
.nxd-eq .b{padding:8px 10px}
.nxd-eq .nxd-mono{color:var(--mut);font-size:9px}
.nxd-eq strong{display:block;font-size:12.5px;line-height:1.3}
.nxd-save{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}
.nxd-save>div{background:#ecfdf5;border-radius:6px;padding:10px 13px}
.nxd-save .nxd-mono{color:#047857;font-size:9px}
.nxd-save b{display:block;font-size:19px;color:#065f46}
.nxd-notes{background:var(--soft);border-radius:6px;padding:12px 14px;font-size:12.5px;white-space:pre-wrap;margin-top:12px}
@media(max-width:700px){.nxd{gap:12px}.nxd-lines td:last-child{width:98px;font-size:12px}.nxd-lines td{overflow-wrap:anywhere}.nxd-pg{padding:22px 18px 16px;border-radius:10px}.nxd-cover{padding:0}.nxd-cover .ph{height:230px}.nxd-cover .ph .nxd-hd{left:18px;right:18px;top:16px}.nxd-cover .bd{padding:20px 18px 16px}.nxd-cover h1{font-size:30px}.nxd-h1 h2{font-size:24px}
.nxd-sum{grid-template-columns:1fr}.nxd-sum>div+div{border-left:0;border-top:1px solid rgba(255,255,255,.14)}.nxd-meta,.nxd-2,.nxd-revs,.nxd-inc,.nxd-steps,.nxd-price,.nxd-big,.nxd-chk{grid-template-columns:minmax(0,1fr)}.nxd-3,.nxd-save{grid-template-columns:repeat(2,minmax(0,1fr))}
.nxd-prod{grid-template-columns:1fr}.nxd-layers>div{grid-template-columns:24px minmax(0,1fr)}.nxd-layers span:last-child{grid-column:2}.nxd-dark,.nxd-cta{grid-template-columns:1fr}.nxd-dark img{display:none}.nxd-cta .nxd-mono,.nxd-cta b{text-align:left}.nxd-war.hasyr{grid-template-columns:1fr}.nxd-yr{border:0;padding:0;text-align:left}.nxd-hd .nxd-mono{display:none}.nxd-ft .nxd-mono:first-child{display:none}}
@media print{@page{size:letter;margin:.35in}.nxd{max-width:none;gap:0}.nxd-pg{box-shadow:none;border-radius:0;break-after:page;page-break-after:always;padding:0 4px;min-height:10.2in}.nxd-pg:last-child{break-after:auto;page-break-after:auto}.nxd-cover .ph{margin:0 -4px}.nxd-sum,.nxd-dark,.nxd-cta,.nxd-price .k,.nxd-cover .ph,.nxd-save>div,.nxd-tile,.nxd-eq .im,.nxd-bar,.nxd-logo .mk,.nxd-dark li:before{-webkit-print-color-adjust:exact;print-color-adjust:exact}.nxd-layers,.nxd-war,.nxd-inc>div,.nxd-rev,.nxd-big>div{break-inside:avoid}}`;
  const LOGO_MK = '<svg viewBox="0 0 32 32"><path d="M9 22V10h6.5a4 4 0 0 1 0 8H12" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="22" cy="21" r="3" fill="#fbbf24"/></svg>';
  const DIVL = { solar: 'Solar', roofing: 'Roofing', hvac: 'Heat pump' };
  const bg = u => { u = safeUrl(u); return u ? `background-image:url('${u}')` : ''; };
  function html(p, o) {
    css(); p = p || {}; o = o || {};
    if (!document.getElementById('nxd-css')) { const s = document.createElement('style'); s.id = 'nxd-css'; s.textContent = CSS3; document.head.appendChild(s); }
    const co = o.company || {}, cu = o.customer || {}, th = p.theme || {}, b = p.brand || {}, C = p.co || {};
    const svcs = p.services || [], one = svcs.length === 1 ? svcs[0] : null;
    const ac = th.accent || b.color, dk = th.dark;
    const style = `${ac ? `--ac:${esc(ac)};` : ''}${dk ? `--dk:${esc(dk)};` : ''}${th.highlight ? `--hl:${esc(th.highlight)};` : ''}`;
    const coName = co.name || th.name || 'OpsBoss';
    const tlogo = safeUrl(th.logo);
    const logo = tlogo ? `<span class="nxd-logo"><img src="${tlogo}" alt="${esc(th.name || coName)}"></span>` : `<span class="nxd-logo"><span class="mk">${LOGO_MK}</span>${esc(th.name || 'OpsBoss')}</span>`;
    const kind = one ? `${(DIVL[one.div] || 'Project').toUpperCase()} PROPOSAL` : 'HOME PROJECT PROPOSAL';
    const ref = o.number || '';
    const addr = [cu.address, [cu.city, cu.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const rep = p.rep || {}, repName = o.preparedBy || rep.name || `Your ${coName} advisor`;
    const pages = []; let sec = 0;
    const H1 = (kick, title, sub) => { sec++; return `<div class="nxd-mono nxd-kick">${String(sec).padStart(2, '0')} · ${esc(kick)}</div><div class="nxd-h1"><h2>${esc(title)}</h2>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`; };
    const tile = ([l, v, s]) => `<div class="nxd-tile"><div class="nxd-mono">${esc(l)}</div><b>${esc(v)}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`;
    const chk = (xs, cls = '') => (xs || []).length ? `<ul class="nxd-chk ${cls}">${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    const net = n(p.net || p.total);
    // Portada
    const glance = one && (one.glance || []).length ? one.glance : [['Your project', svcs.map(s => s.short || s.title).join(' + ') || '—', `${svcs.length} service${svcs.length === 1 ? '' : 's'}`], ...(n(p.rebate) ? [['After incentives', m0(net), `est. ${m0(p.rebate)} in rebates`]] : [['Deposit', m0(p.deposit), 'to get started']]), ['Your price', m0(p.total), 'installed']];
    const tagline = one ? `Your custom ${(DIVL[one.div] || '').toLowerCase()} proposal${one.product && one.product.brand ? ' · ' + [one.product.brand, one.product.name].filter(Boolean).join(' ') : ''}` : `Your custom proposal · ${svcs.map(s => s.short || s.title).join(' · ')}`;
    const inside = ['why ' + coName, ...svcs.map(s => 'your ' + (s.noun || (s.short || '').toLowerCase())), ...svcs.filter(s => s.why).map(s => 'why ' + (s.product && s.product.brand || 'the brand')), 'your investment', 'your warranties', 'everything included', 'what happens next and the fine print'];
    pages.push(`<div class="nxd-pg nxd-cover"><div class="ph" style="${bg(p.hero)}"><div class="nxd-hd">${logo}<span class="nxd-mono">${esc(kind)}</span></div></div><div class="bd">
      <div class="nxd-bar"></div><div class="nxd-mono nxd-kick">${esc(one ? (one.coverKick || one.title) : 'Home upgrade')} · Proposal ${esc(ref)}</div>
      <h1>${esc(cu.name || 'Your proposal')}</h1><div class="addr">${esc(addr)}</div><div class="tag">${esc(tagline)}</div>
      <div class="nxd-sum">${glance.slice(0, 3).map(([l, v, s]) => `<div><div class="nxd-mono">${esc(l)}</div><b>${esc(v)}</b><small>${esc(s || '')}</small></div>`).join('')}</div>
      <div class="nxd-meta"><div><div class="nxd-mono">Prepared by</div><b>${esc(repName)}</b><br>${esc(coName)}${rep.email || co.email ? `<br>${esc(rep.email || co.email)}` : ''}${rep.phone || co.phone ? `<br>${esc(rep.phone || co.phone)}` : ''}</div><div><div class="nxd-mono">Date</div><b>${fD(o.date) || '—'}</b></div><div><div class="nxd-mono">Valid until</div><b>${fD(o.validUntil) || '—'}</b></div></div>
      <div class="nxd-inside">Inside: ${esc(inside.join(', '))}. Questions? Reply to your proposal email or contact ${esc(repName)} directly.</div></div></div>`);
    // Why us
    if (C.intro || (C.stats || []).length) {
      const revs = (C.reviews || []).filter(r => r && r[0]);
      pages.push(`<div class="nxd-pg">${H1('Why ' + coName, C.headline || 'One licensed team, start to finish', C.place)}
        <div class="nxd-2"><div>${C.intro ? `<p style="font-size:13.5px">${esc(C.intro)}</p>` : ''}${(C.stats || []).length ? `<div class="nxd-tiles">${C.stats.slice(0, 4).map(tile).join('')}</div>` : ''}${C.creds || C.lic ? `<div class="nxd-box"><div class="nxd-mono">Credentials</div>${C.creds ? `<b>${esc(C.creds)}</b>` : ''}${C.lic ? `<div style="margin-top:4px">${esc(C.lic)}</div>` : ''}</div>` : ''}</div>
        <div class="nxd-photo">${safeUrl(C.photo) ? `<img src="${safeUrl(C.photo)}" alt="">${C.photoCap ? `<div class="nxd-mono nxd-cap">${esc(C.photoCap)}</div>` : ''}` : ''}</div></div>
        ${revs.length ? `<h3>What homeowners say</h3><div class="nxd-revs">${revs.slice(0, 4).map(([q, w, where, t]) => `<div class="nxd-rev"><div class="st">★★★★★</div><div class="q">“${esc(String(q).replace(/^[“"\s]+|[”"\s]+$/g, ''))}”</div><div class="w"><b>${esc(w || '')}</b>${where ? ' · ' + esc(where) : ''}${t ? ' · ' + esc(t) : ''}</div></div>`).join('')}</div>` : ''}</div>`);
    }
    // Por servicio
    const eqAll = p.equipment || [];
    svcs.forEach(s => {
      const pr = s.product || {}, eq = eqAll.filter(x => x.div === s.div && x.name);
      pages.push(`<div class="nxd-pg">${H1('Your ' + (s.noun || (s.short || '').toLowerCase()), s.pageTitle || s.title, addr)}
        ${pr.name ? `<div class="nxd-prod"><div class="lg">${safeUrl(pr.logo) ? `<img src="${safeUrl(pr.logo)}" alt="${esc(pr.brand || '')}">` : ''}<div><div class="nxd-mono">${esc(pr.kind || '')}</div><div>${esc(pr.brand || '')}</div></div></div><div><h4>${esc([pr.brand, pr.name].filter(Boolean).join(' '))}</h4>${pr.desc ? `<p>${esc(pr.desc)}</p>` : ''}</div></div>` : `<p>${esc(s.headline || '')}</p>`}
        ${safeUrl(pr.photo) && safeUrl(pr.photo) !== safeUrl(p.hero) ? `<div class="nxd-prodph"><img src="${safeUrl(pr.photo)}" alt="${esc(pr.name || '')}"></div>` : ''}
        ${(s.stats || []).length ? `<div class="nxd-tiles nxd-3">${s.stats.slice(0, 6).map(tile).join('')}</div>` : (s.specs || []).length ? `<div class="nxd-tiles nxd-3">${s.specs.map(([l, v]) => tile([l, v])).join('')}</div>` : ''}
        ${eq.length ? `<h3>Your equipment</h3><div class="nxd-eq">${eq.map(x => `<div><div class="im" style="${bg(x.img)}"></div><div class="b"><div class="nxd-mono">${esc(x.label || '')}</div><strong>${esc(x.name)}</strong>${x.spec ? `<span style="color:var(--mut)">${esc(x.spec)}</span>` : ''}</div></div>`).join('')}</div>` : ''}
        ${(s.layers || []).length ? `<h3>${esc(s.layersTitle || 'How it’s built')}</h3><div class="nxd-layers">${s.layers.map(([t, d], i) => `<div><span class="nxd-mono n">${String(i + 1).padStart(2, '0')}</span><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}</div>${s.layersNote ? `<div class="nxd-note">${esc(s.layersNote)}</div>` : ''}` : ''}
        ${s.savings ? `<div class="nxd-save">${s.savings.map(([l, v]) => `<div><div class="nxd-mono">${esc(l)}</div><b>${esc(v)}</b></div>`).join('')}</div>` : ''}</div>`);
      const w = s.why;
      if (w && (w.head || (w.tiles || []).length)) pages.push(`<div class="nxd-pg">${H1('Why ' + (pr.brand || w.brand || ''), w.title || ('Why ' + (pr.name || pr.brand || '')), w.sub)}
        ${w.head ? `<div class="nxd-dark"><div>${w.kicker ? `<div class="nxd-mono">${esc(w.kicker)}</div>` : ''}<h4>${esc(w.head)}</h4>${w.body ? `<p>${esc(w.body)}</p>` : ''}${(w.bullets || []).length ? `<ul>${w.bullets.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>${safeUrl(pr.logo) ? `<img src="${safeUrl(pr.logo)}" alt="">` : ''}</div>` : ''}
        ${(w.tiles || []).length ? `<div class="nxd-big">${w.tiles.map(([bg_, t, x]) => `<div><b>${esc(bg_)}</b><div class="t">${esc(t)}</div><small>${esc(x || '')}</small></div>`).join('')}</div>` : ''}
        ${w.foot ? `<div class="nxd-fine">${esc(w.foot)}</div>` : ''}</div>`);
    });
    // Inversión
    const sched = (p.schedule || []).length ? p.schedule : [['Deposit, due at signing', n(p.deposit)], ['Balance, due on completion', Math.max(0, n(p.total) - n(p.deposit))]].filter(x => x[1] > 0);
    const lines = svcs.flatMap(s => (s.lines || []).map(([l, v, d], i) => `<tr class="${n(v) < 0 ? 'neg' : ''}"><td>${esc(l)}${d || (!i && s.lineSub) ? `<small>${esc(d || s.lineSub)}</small>` : ''}</td><td>${n(v) < 0 ? '−' + m2(-n(v)) : m2(v)}</td></tr>`));
    pages.push(`<div class="nxd-pg">${H1('Your investment', 'Your investment', 'One price · no hidden fees')}
      <div class="nxd-price"><div><div class="nxd-mono">${n(p.rebate) ? 'Project price' : 'Total price'}</div><b>${m0(p.total)}</b><small>installed</small></div><div class="k"><div class="nxd-mono">${n(p.rebate) ? 'Your cost after incentives' : 'Your price'}</div><b>${m0(net)}</b><small>${n(p.deposit) ? `${m0(p.deposit)} down · balance on completion` : 'due on completion'}${p.payFrom ? ` · or from ${m0(p.payFrom.amount)}/mo` : ''}</small></div></div>
      <h3>What your price covers</h3><table class="nxd-lines">${lines.join('')}
        ${n(p.discount) ? `<tr class="neg"><td>${esc(p.discountLabel || 'Bundle savings')}</td><td>−${m2(p.discount)}</td></tr>` : ''}
        <tr class="tot"><td>Total contract price</td><td>${m2(p.total)}</td></tr>
        ${n(p.rebate) ? `<tr class="sub"><td>Estimated rebates & incentives (paid to you after install)</td><td>−${m2(p.rebate)}</td></tr><tr class="sub"><td><b>Estimated net cost</b></td><td><b>${m2(net)}</b></td></tr>` : ''}</table>
      ${sched.length ? `<h3>Payment schedule</h3><table class="nxd-lines">${sched.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${m2(v)}</td></tr>`).join('')}</table>` : ''}
      ${(p.payments || []).length > 1 ? `<h3>Ways to pay</h3><div class="nxd-pays">${p.payments.map(x => `<div class="${x.rec ? 'rec' : ''}"><div class="t">${esc(x.title)}</div><b>${esc(x.big)}</b><div class="s">${esc(x.sub || '')}</div></div>`).join('')}</div>` : ''}
      ${p.payNote ? `<div class="nxd-note">${esc(p.payNote)}</div>` : ''}</div>`);
    // Garantías
    const wsv = svcs.filter(s => s.mfg || s.work || s.warranty);
    if (wsv.length) pages.push(`<div class="nxd-pg">${H1('Your warranties', 'Covered twice over', svcs.map(s => s.product && s.product.brand).filter(Boolean).concat(coName).join(' + '))}
      ${wsv.map(s => `${s.mfg ? `<div class="nxd-war"><div class="nxd-mono">Manufacturer warranty${s.mfg.brand ? ' · ' + esc(s.mfg.brand) : ''}</div><h4>${esc(s.mfg.title || '')}</h4>${s.mfg.body ? `<p>${esc(s.mfg.body)}</p>` : ''}${chk(s.mfg.bullets, 'one')}</div>` : s.warranty ? `<div class="nxd-war"><div class="nxd-mono">${esc(s.short || '')} warranty</div><p>${esc(s.warranty)}</p></div>` : ''}
        ${s.work ? `<div class="nxd-war ${s.work.years ? 'hasyr' : ''}"><div><div class="nxd-mono">${esc(coName)} workmanship warranty${svcs.length > 1 ? ' · ' + esc(s.short || '') : ''}</div><h4>${esc(s.work.title || 'If our installation fails, we fix it')}</h4>${s.work.body ? `<p>${esc(s.work.body)}</p>` : ''}${chk(s.work.bullets)}</div>${s.work.years ? `<div class="nxd-yr"><b>${esc(s.work.years)}</b><span class="nxd-mono">Years</span></div>` : ''}</div>` : ''}`).join('')}
      ${wsv.some(s => s.work && s.work.fine) ? `<div class="nxd-fine">${esc(wsv.find(s => s.work && s.work.fine).work.fine)}</div>` : ''}</div>`);
    // Todo incluido
    const isv = svcs.filter(s => (s.incl || []).length || (s.included || []).length);
    if (isv.length) pages.push(`<div class="nxd-pg">${H1('Everything included', svcs.length === 1 ? `Everything in your new ${s1noun(one)}` : 'Everything in your project', 'Included in the price')}
      <p style="font-size:13px;color:#3b4150">This is the full scope of what ${esc(coName)} does for you between signing and the final walkthrough.</p>
      ${isv.map(s => `${svcs.length > 1 ? `<h3>${esc(s.title)}</h3>` : ''}<div class="nxd-inc">${((s.incl || []).length ? s.incl : [['What’s included', s.included]]).map(([t, xs]) => `<div><div class="nxd-mono">${esc(t)}</div>${chk(xs, 'one')}</div>`).join('')}</div>${s.notIncl ? `<div class="nxd-fine">${esc(s.notIncl)}</div>` : ''}`).join('')}</div>`);
    // Próximos pasos
    const warrRows = svcs.flatMap(s => s.warr || []);
    pages.push(`<div class="nxd-pg">${H1('Next steps', 'What happens next', n(p.deposit) ? 'Your deposit holds your date and price' : '')}
      <div class="nxd-steps"><div>${(p.steps || []).map(([t, d], i) => `<div class="nxd-step"><span class="n">${String(i + 1).padStart(2, '0')}</span><div><b>${esc(t)}</b>${esc(d)}</div></div>`).join('')}</div>
      <div>${warrRows.length ? `<div class="nxd-wt"><div class="nxd-mono" style="color:var(--ac);border:0">Your warranties</div>${warrRows.map(([l, v]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}<div style="color:var(--mut);font-size:10.5px">Conditions apply. See your warranty documents.</div></div>` : ''}
        <div class="nxd-box" style="margin-top:12px"><div class="nxd-mono" style="color:var(--ac)">Your contact</div><b>${esc(repName)}</b><br>${[rep.email || co.email, rep.phone || co.phone].filter(Boolean).map(esc).join('<br>')}${b.web ? `<br>${esc(b.web)}` : ''}<br><span style="color:var(--mut)">Reference ${esc(ref)}</span></div></div></div>
      ${p.notes ? `<h3>Notes from your advisor</h3><div class="nxd-notes">${esc(p.notes)}</div>` : ''}
      <div class="nxd-cta"><div><h4>Ready to move forward?</h4><p>Review and e-sign your agreement online${n(p.deposit) ? '; your deposit holds your install date and pricing' : ''}. Questions? Contact ${esc(repName)}.</p></div>${o.validUntil ? `<div><div class="nxd-mono">Price held until</div><b>${fD(o.validUntil)}</b></div>` : ''}</div>
      <div class="nxd-fine">${(p.fine || []).map(esc).join(' ')}${co.terms ? ' ' + esc(co.terms) : ''}</div></div>`);
    const N = pages.length;
    return `<div class="nxd" style="${style}">${pages.map((pg, i) => i ? pg.replace('<div class="nxd-pg">', `<div class="nxd-pg"><div class="nxd-hd">${logo}<span class="nxd-mono">${esc(kind)}${ref ? ' · ' + esc(ref) : ''}</span></div>`).replace(/<\/div>$/, `<div class="nxd-ft nxd-mono"><span>Ref ${esc(ref)} · ${esc(coName)}</span><span>${String(i + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')}</span></div></div>`) : pg.replace(/<\/div><\/div>$/, `<div class="nxd-ft nxd-mono"><span>Ref ${esc(ref)} · ${esc(coName)}</span><span>01 / ${String(N).padStart(2, '0')}</span></div></div></div>`)).join('')}</div>`;
  }
  const s1noun = s => s ? (s.noun || (s.short || '').toLowerCase()) : 'project';

  window.NexisProposal = { html, htmlV1, agreement, money: m0, money2: m2 };
})();
