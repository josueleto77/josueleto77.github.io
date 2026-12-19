// Tasquill — envía la propuesta (estimado) al cliente por email, con la marca de la empresa y el link para firmar.
// Proveedor: Resend (https://resend.com). Secretos en Supabase → Edge Functions → Secrets:
//   RESEND_API_KEY (obligatorio) · EMAIL_FROM (opcional, solo para la empresa principal, p. ej. "Nexis Power <team@tasquill.com>").
// Las demás empresas envían como "<Empresa> <team@tasquill.com>" y las respuestas van al correo de quien envía.
// El dominio del remitente debe estar verificado en Resend.
// Acciones: status (¿está configurado?) · send (envía y devuelve el link del portal) · send_cwo (work order al contratista) · send_report (reporte semanal de ganancias, interno) ·
//   invite (owner/admin: crea la invitación y le manda al usuario el email con su link para crear la contraseña) ·
//   company / reinvite (super-admin de Tasquill: crea una empresa nueva o reenvía el link a su dueño).
// Autenticación: la sesión del usuario de Tasquill; técnicos y subcontratistas no envían propuestas.

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const SB_ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const RESEND = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM_ENV = Deno.env.get('EMAIL_FROM') ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const num = (v: unknown) => { const n = parseFloat(String(v)); return isFinite(n) ? n : 0; };
const money = (v: unknown) => (num(v) < 0 ? '-$' : '$') + Math.abs(Math.round(num(v))).toLocaleString('en-US');
// Direcciones de la app permitidas en los links de invitación (evita links hacia otro sitio).
const APP_BASES = ['https://tasquill.com/', 'https://josueleto77.github.io/opsboss/'];
const ROLE_NAMES: Record<string, string> = { owner: 'CEO / Owner', admin: 'Admin', ops_manager: 'Operations manager', sales_manager: 'Sales manager', sales: 'Sales rep', ops: 'Operations', scheduler: 'Scheduler', purchasing: 'Material organizer', finance: 'Accounting', marketing: 'Marketing', office: 'Office', tech: 'Field technician', sub: 'Contractor' };
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

async function rpc(name: string, auth: string, body: unknown = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: SB_ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const out = await r.json().catch(() => null);
  if (!r.ok) throw new Error(out?.message || `${name} ${r.status}`);
  return out;
}
async function record(co: string, coll: string, id: string) {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_records?company_id=eq.${co}&coll=eq.${encodeURIComponent(coll)}&id=eq.${encodeURIComponent(id)}&select=data`, { headers: { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}` } });
  const [row] = r.ok ? await r.json() : [];
  return row?.data ?? null;
}
async function caller(auth: string) {
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_ANON, Authorization: auth } });
  return r.ok ? await r.json() : null;
}
const clean = (v: unknown) => String(v ?? '').replace(/[<>"\r\n,;]/g, '').trim().slice(0, 80);
const fromAddr = (s: Record<string, unknown>, home: boolean) => (home && FROM_ENV) || `${clean(s?.company) || 'Tasquill'} <team@tasquill.com>`;

function inviteHtml(o: { company: string; first: string; role: string; link: string; by: string; color: string; logo: string }) {
  const { company, first, role, link, by, color, logo } = o;
  return `<!doctype html><html><body style="margin:0;background:#eef1f6;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:${color};padding:22px 28px;color:#ffffff;font-size:20px;font-weight:bold">${logo ? `<img src="${esc(logo)}" alt="${esc(company)}" height="34" style="display:block;max-height:34px">` : esc(company)}</td></tr>
<tr><td style="padding:28px">
<p style="font-size:17px;margin:0 0 12px">Hi ${esc(first)},</p>
<p style="font-size:15px;line-height:1.55;margin:0 0 12px">${by ? esc(by) + ' invited you' : 'You’re invited'} to join <b>${esc(company)}</b> on Tasquill as <b>${esc(role)}</b>.</p>
<p style="font-size:15px;line-height:1.55;margin:0 0 22px">Click the button, choose your password and your account opens right away.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:10px;background:${color}"><a href="${esc(link)}" style="display:inline-block;padding:14px 26px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Create my password</a></td></tr></table>
<p style="font-size:13px;color:#64748b;line-height:1.5;margin:22px 0 0">The link is personal, works once and expires in 14 days. If the button doesn’t work, copy this address into your browser:<br><a href="${esc(link)}" style="color:${color};word-break:break-all">${esc(link)}</a></p>
<p style="font-size:13px;color:#64748b;margin:16px 0 0">If you weren’t expecting this, you can ignore this email.</p>
</td></tr></table></td></tr></table></body></html>`;
}

function emailHtml(o: { s: any; e: any; c: any; link: string; message: string; rep: string }) {
  const { s, e, c, link, message, rep } = o;
  const pub = e.proposal?.pub || null, b = pub?.brand || {}, th = pub?.theme || null;
  const hex = (v: unknown, d: string) => /^#[0-9a-f]{3,8}$/i.test(String(v || '')) ? String(v) : d;
  const nx = hex(th ? th.accent : b.color, '#4f46e5'), dk = hex(th ? th.dark : b.color, '#14151c');
  const https = (u: unknown) => /^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';
  const logo = https(th ? th.logo : b.logo), brandName = (th && th.name) || s.company || '', hero = https(pub?.hero);
  const rows = pub ? (pub.services || []).map((x: any) => [x.short || x.title, x.price]) : (e.options || []).map((x: any) => [x.name, (x.items || []).reduce((a: number, i: any) => a + num(i.qty) * num(i.price), 0)]);
  const total = pub ? pub.total : Math.max(0, ...rows.map((r: any) => num(r[1])));
  const line = (l: string, v: string, st = '') => `<tr><td style="padding:7px 0;border-bottom:1px solid #e6e9f0;font-size:14px;color:#334155;${st}">${l}</td><td style="padding:7px 0;border-bottom:1px solid #e6e9f0;font-size:14px;text-align:right;white-space:nowrap;${st}">${v}</td></tr>`;
  const summary = [
    ...rows.map((r: any) => line(esc(r[0]), money(r[1]))),
    ...(pub && num(pub.discount) ? [line(esc(pub.discountLabel || 'Savings'), '−' + money(pub.discount), 'color:#047857')] : []),
    line('<b>Total</b>', `<b>${money(total)}</b>`, 'border-bottom:0;font-size:16px;color:#0f172a'),
    ...(pub && num(pub.rebate) ? [line('After estimated rebates', money(pub.net), 'border-bottom:0;color:#047857')] : []),
  ].join('');
  const msg = esc(message).replace(/\n/g, '<br>');
  return `<!doctype html><html><body style="margin:0;background:#eef1f6;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden">
${hero ? `<tr><td style="padding:0;line-height:0"><img src="${esc(hero)}" alt="" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>` : ''}
<tr><td style="padding:24px 30px 0;border-top:5px solid ${esc(nx)}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>${logo ? `<img src="${esc(logo)}" alt="${esc(brandName)}" style="max-height:40px;max-width:200px;display:block">` : `<span style="display:inline-block;background:${esc(nx)};color:#fff;font-weight:bold;font-size:15px;padding:7px 12px;border-radius:9px">${esc(brandName)}</span>`}</td>
<td align="right" style="font-size:11px;letter-spacing:1.5px;color:${esc(nx)};font-weight:bold;text-transform:uppercase">Proposal ${esc(e.number)}</td></tr></table>
<div style="color:${esc(dk)};font-size:26px;font-weight:bold;margin-top:20px;line-height:1.25">${esc(c?.name ? `${String(c.name).split(' ')[0]}, your proposal is ready` : 'Your proposal is ready')}</div>
<div style="color:#64748b;font-size:13px;margin-top:6px">${esc(pub?.headline || '')}${e.validUntil ? `${pub?.headline ? ' · ' : ''}Price held until ${esc(new Date(e.validUntil + 'T12:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }))}` : ''}</div></td></tr>
<tr><td style="padding:26px 30px 6px;font-size:15px;line-height:1.6">${msg}</td></tr>
<tr><td style="padding:10px 30px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fb;border-radius:12px;padding:14px 18px"><tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${summary}</table></td></tr></table></td></tr>
<tr><td align="center" style="padding:20px 30px 8px"><a href="${esc(link)}" style="display:inline-block;background:${esc(nx)};color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:15px 34px;border-radius:12px">Review &amp; sign your proposal</a></td></tr>
<tr><td align="center" style="padding:4px 30px 22px;font-size:12px;color:#64748b">Review every detail, then sign the agreement online in about a minute.<br>Or paste this link in your browser: <a href="${esc(link)}" style="color:#475569;word-break:break-all">${esc(link)}</a></td></tr>
<tr><td style="padding:16px 30px;border-top:1px solid #e6e9f0;font-size:14px">${rep ? `${esc(rep)}<br>` : ''}<span style="color:#64748b">${esc(s.company || '')}${s.phone ? ' · ' + esc(s.phone) : ''}</span></td></tr>
<tr><td style="background:#f6f8fb;padding:14px 30px;font-size:11.5px;color:#8a93a5">${esc(s.company || '')}${s.address ? ' · ' + esc(s.address) : ''}${s.license ? ' · ' + esc(s.license) : ''}<br>${b.web || s.website ? esc(b.web || s.website) + ' · ' : ''}Prepared for ${esc(c?.name || '')}</td></tr>
</table></td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);
    const acc = await rpc('opsboss_my_access', auth).catch(() => null);
    const { action, ...p } = await req.json().catch(() => ({}));

    // Super-admin de Tasquill: crear empresa y mandar la invitación a su dueño.
    if (action === 'company' || action === 'reinvite') {
      if (!acc?.superadmin) return json({ error: 'unauthorized' }, 403);
      const email = String(p.email || '').trim().toLowerCase(), ownerName = String(p.name || '').trim().slice(0, 120);
      if (!EMAIL.test(email)) return json({ error: 'bad_email' }, 400);
      const base = APP_BASES.includes(String(p.base || '')) ? String(p.base) : APP_BASES[0];
      let token = '', company = '', id = '';
      if (action === 'company') {
        const out = await rpc('opsboss_admin_create_company', auth, { p_name: String(p.company || ''), p_owner_email: email, p_owner_name: ownerName || null });
        token = out.token; id = out.id; company = String(p.company || '').trim();
      } else {
        const out = await rpc('opsboss_admin_reinvite', auth, { p_company: String(p.companyId || ''), p_email: email });
        token = out.token; id = String(p.companyId); company = String(out.name || '');
      }
      const link = `${base}?invite=${token}`;
      if (!RESEND) return json({ ok: false, error: 'not_configured', id, link });
      const u = await caller(auth), first = ownerName.split(/\s+/)[0] || 'there';
      const text = `Hi ${first},\n\nYour company ${company} now has its own Tasquill workspace, and you are its owner.\nOpen this link, choose your password and your account opens right away:\n${link}\n\nFrom there you can add your logo, invite your team and set up your pipelines and workflows.\nThe link is personal, works once and expires in 14 days.`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'Tasquill <team@tasquill.com>', to: [email], reply_to: u?.email || undefined, subject: `${company}: your Tasquill workspace is ready`, html: inviteHtml({ company, first, role: 'Owner', link, by: '', color: '#4f46e5', logo: '' }), text }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ ok: false, error: 'provider', message: out?.message || `Resend ${r.status}`, id, link });
      return json({ ok: true, id, link, to: email });
    }

    const role = acc?.role, co = acc?.company?.id, home = !!acc?.company?.home;
    if (!role || !co || role === 'sub' || role === 'tech') return json({ error: 'unauthorized' }, 401);
    const s = (await record(co, 'settings', 'main')) || {};

    if (action === 'status') return json({ ok: true, configured: !!RESEND, from: fromAddr(s, home) });

    if (action === 'invite') {
      if (!['owner', 'admin'].includes(role)) return json({ error: 'unauthorized' }, 403);
      const email = String(p.email || '').trim().toLowerCase(), name = String(p.name || '').trim().slice(0, 120), r0 = String(p.role || '');
      if (!EMAIL.test(email)) return json({ error: 'bad_email' }, 400);
      const base = APP_BASES.includes(String(p.base || '')) ? String(p.base) : APP_BASES[0];
      // La base de datos valida el rol y que quien invita sea owner/admin.
      const token = await rpc('opsboss_invite_create', auth, { p_email: email, p_role: r0, p_name: name || null });
      const link = `${base}?invite=${token}`;
      if (!RESEND) return json({ ok: false, error: 'not_configured', link });
      const u = await caller(auth), company = String(s.company || acc?.company?.name || 'your company');
      const hex = /^#[0-9a-f]{3,8}$/i.test(String(s.brandColor || s.color || '')) ? String(s.brandColor || s.color) : '#4f46e5';
      const logo = /^https:\/\/[^\s"'<>]+$/.test(String(s.logo || '')) ? String(s.logo) : '';
      const by = String(u?.user_metadata?.name || '').slice(0, 80), first = (name.split(/\s+/)[0] || 'there'), roleName = ROLE_NAMES[r0] || r0;
      const text = `Hi ${first},\n\n${by ? by + ' invited you' : 'You’re invited'} to join ${company} on Tasquill as ${roleName}.\nOpen this link, choose your password and your account opens right away:\n${link}\n\nThe link is personal, works once and expires in 14 days.`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromAddr(s, home), to: [email], reply_to: u?.email || s.email || undefined, subject: `${company}: create your Tasquill password`, html: inviteHtml({ company, first, role: roleName, link, by, color: hex, logo }), text }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ ok: false, error: 'provider', message: out?.message || `Resend ${r.status}`, link });
      return json({ ok: true, id: out.id, link, to: email });
    }

    if (action === 'send') {
      if (!RESEND) return json({ error: 'not_configured' }, 400);
      const to = String(p.to || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean), cc = String(p.cc || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
      if (!to.length || to.length > 3 || cc.length > 3 || ![...to, ...cc].every((x) => EMAIL.test(x))) return json({ error: 'bad_email' }, 400);
      const base = String(p.base || '');
      if (!/^https:\/\/[^\s"'<>]+\/portal\.html$/.test(base)) return json({ error: 'bad_base' }, 400);
      const e = await record(co, 'estimates', String(p.estimateId || ''));
      if (!e) return json({ error: 'missing' }, 404);
      if (['declined'].includes(e.status)) return json({ error: 'closed' }, 400);
      const c = await record(co, 'customers', String(e.customerId || ''));
      const token = await rpc('opsboss_portal_link', auth, { p_kind: 'estimate', p_id: e.id });
      const link = `${base}?t=${token}`;
      const u = await caller(auth);
      const rep = String(p.repName || '').slice(0, 80);
      const subject = String(p.subject || `Your proposal from ${s.company || 'us'}`).slice(0, 200);
      const message = String(p.message || '').slice(0, 5000);
      const html = emailHtml({ s, e, c, link, message, rep });
      const text = `${message}\n\nReview and sign your proposal: ${link}\n\n${rep ? rep + '\n' : ''}${s.company || ''} ${s.phone || ''}`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromAddr(s, home), to, cc: cc.length ? cc : undefined, reply_to: u?.email || s.email || undefined, subject, html, text }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: 'provider', message: out?.message || `Resend ${r.status}` }, 502);
      return json({ ok: true, id: out.id, link, to, from: fromAddr(s, home) });
    }
    // Reporte semanal de ganancias (interno): solo roles con acceso a dinero; el HTML se arma aquí con números, no con HTML del navegador.
    // Aviso interno de un workflow a una persona del equipo: el destinatario sale del registro del equipo, no del navegador.
    if (action === 'notify_team') {
      if (['sub'].includes(role)) return json({ error: 'forbidden' }, 403);
      if (!RESEND) return json({ error: 'not_configured' }, 400);
      const t = await record(co, 'techs', String(p.techId || ''));
      const to = String(t?.email || '').trim();
      if (!t || !EMAIL.test(to)) return json({ error: 'bad_email', message: 'That team member has no email on file' }, 400);
      const subject = String(p.subject || 'Tasquill notification').replace(/[\r\n]+/g, ' ').slice(0, 200), message = String(p.message || '').slice(0, 5000);
      const link = /^https:\/\/[^\s"'<>]+$/.test(String(p.link || '')) ? String(p.link) : '';
      const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1b2430">${esc(message).replace(/\n/g, '<br>')}${link ? `<p><a href="${esc(link)}">Open in Tasquill</a></p>` : ''}<p style="color:#64748b;font-size:12px;margin-top:18px">Internal notification from a ${esc(s.company || 'Tasquill')} workflow.</p></div>`;
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: fromAddr(s, home), to: [to], subject, html, text: message + (link ? `\n\n${link}` : '') }) });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: 'provider', message: out?.message || `Resend ${r.status}` }, 502);
      return json({ ok: true, id: out.id });
    }
    if (action === 'send_report') {
      if (!['owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'].includes(role)) return json({ error: 'forbidden' }, 403);
      if (!RESEND) return json({ error: 'not_configured' }, 400);
      const to = String(p.to || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
      if (!to.length || to.length > 5 || !to.every((x) => EMAIL.test(x))) return json({ error: 'bad_email' }, 400);
      const R = p.report || {}, wk = /^\d{4}-\d{2}-\d{2}$/.test(String(R.week)) ? String(R.week) : '', end = /^\d{4}-\d{2}-\d{2}$/.test(String(R.end)) ? String(R.end) : '';
      if (!wk) return json({ error: 'bad_report' }, 400);
      const pc = (a: unknown, b: unknown) => num(b) ? (num(a) / num(b) * 100).toFixed(1) + '%' : '—';
      const G = [['labor', 'Labor'], ['materials', 'Materials'], ['permits', 'Permits'], ['interconnection', 'Interconnection'], ['adders', 'Adders'], ['other', 'Other']];
      const td = (v: string, right = false, b = false) => `<td style="padding:6px 8px;border-bottom:1px solid #e6e9f0;font-size:13px;${right ? 'text-align:right;' : ''}${b ? 'font-weight:bold;' : ''}">${v}</td>`;
      const divs = (Array.isArray(R.divisions) ? R.divisions : []).slice(0, 10), projs = (Array.isArray(R.projects) ? R.projects : []).slice(0, 80), T = R.total || {};
      const fmt = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      const color = /^#[0-9a-f]{3,8}$/i.test(String(s.brandColor || '')) ? String(s.brandColor) : '#4f46e5';
      const summary = divs.map((d: any) => `<tr>${td(esc(d.name), false, true)}${td(money(d.revenue), true)}${td(money(d.cost), true)}${td(money(d.profit), true, true)}${td(pc(d.profit, d.revenue), true)}${td(String(Math.round(num(d.n))), true)}</tr>`).join('')
        + `<tr>${td('Company', false, true)}${td(money(T.revenue), true, true)}${td(money(T.cost), true, true)}${td(money(T.profit), true, true)}${td(pc(T.profit, T.revenue), true, true)}${td(String(Math.round(num(T.n))), true, true)}</tr>`;
      const costs = divs.map((d: any) => `<tr>${td(esc(d.name), false, true)}${G.map(([k]) => td(money(d.groups?.[k]), true)).join('')}</tr>`).join('');
      const plist = projs.map((x: any) => `<tr>${td(`${esc(x.number)} · ${esc(x.customer)}<br><span style="color:#64748b;font-size:12px">${esc(x.division)}</span>`)}${td(money(x.revenue), true)}${td(money(x.cost), true)}${td(money(x.profit), true, true)}${td(pc(x.profit, x.revenue), true)}</tr>`).join('');
      const head = (cols: string[]) => `<tr>${cols.map((c, i) => `<th style="padding:6px 8px;font-size:11px;color:#64748b;text-transform:uppercase;text-align:${i ? 'right' : 'left'};border-bottom:2px solid #e6e9f0">${c}</th>`).join('')}</tr>`;
      const note = esc(String(p.note || '').slice(0, 2000)).replace(/\n/g, '<br>');
      const html = `<!doctype html><html><body style="margin:0;background:#eef1f6;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:${color};padding:18px 26px;color:#ffffff"><div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:.85">${esc(s.company || '')} · internal</div><div style="font-size:20px;font-weight:bold;margin-top:4px">Weekly profit · ${esc(fmt(wk))}${end ? ' – ' + esc(fmt(end)) : ''}</div></td></tr>
${note ? `<tr><td style="padding:18px 26px 0;font-size:14px;line-height:1.55">${note}</td></tr>` : ''}
<tr><td style="padding:18px 26px 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${head(['Business', 'Sales', 'Cost', 'Profit', 'Margin', 'Projects'])}${summary}</table>
<p style="font-size:12px;color:#64748b;margin:8px 0 0">Profit on projects completed this week. Aggregate margin = total profit ÷ total sales.</p></td></tr>
<tr><td style="padding:14px 26px 6px"><div style="font-weight:bold;margin-bottom:6px">Cost by type</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${head(['Business', ...G.map((g) => g[1])])}${costs}</table></td></tr>
${plist ? `<tr><td style="padding:14px 26px 22px"><div style="font-weight:bold;margin-bottom:6px">Projects</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${head(['Project', 'Sale', 'Cost', 'Profit', 'Margin'])}${plist}</table></td></tr>` : '<tr><td style="padding:14px 26px 22px;color:#64748b;font-size:13px">No projects were completed this week.</td></tr>'}
<tr><td style="background:#f6f8fb;padding:12px 26px;font-size:11.5px;color:#8a93a5">Confidential — contains costs and margins. Sent from Tasquill.</td></tr>
</table></td></tr></table></body></html>`;
      const text = `Weekly profit ${wk}\n` + divs.map((d: any) => `${d.name}: sales ${money(d.revenue)}, cost ${money(d.cost)}, profit ${money(d.profit)} (${pc(d.profit, d.revenue)})`).join('\n') + `\nCompany: profit ${money(T.profit)} on ${money(T.revenue)} (${pc(T.profit, T.revenue)})`;
      const u = await caller(auth);
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromAddr(s, home), to, reply_to: u?.email || undefined, subject: `${clean(s.company) || 'Tasquill'} — weekly profit ${wk}`, html, text }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: 'provider', message: out?.message || `Resend ${r.status}` }, 502);
      return json({ ok: true, id: out.id, to });
    }
    // Work order para un contratista: email con el link privado para ver, aceptar y firmar.
    if (action === 'send_cwo') {
      if (!RESEND) return json({ error: 'not_configured' }, 400);
      const to = String(p.to || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean), cc = String(p.cc || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
      if (!to.length || to.length > 3 || cc.length > 3 || ![...to, ...cc].every((x) => EMAIL.test(x))) return json({ error: 'bad_email' }, 400);
      const base = String(p.base || '');
      if (!/^https:\/\/[^\s"'<>]+\/contractor\.html$/.test(base)) return json({ error: 'bad_base' }, 400);
      const w = await record(co, 'cwos', String(p.cwoId || ''));
      if (!w) return json({ error: 'missing' }, 404);
      if (w.status === 'cancelled') return json({ error: 'closed' }, 400);
      const token = await rpc('opsboss_portal_link', auth, { p_kind: 'cwo', p_id: w.id });
      const link = `${base}?t=${token}`;
      const u = await caller(auth), pub = w.pub || {};
      const color = /^#[0-9a-f]{3,8}$/i.test(String(s.brandColor || '')) ? String(s.brandColor) : '#4f46e5';
      const logo = /^https:\/\/[^\s"'<>]+$/.test(String(s.logo || '')) ? String(s.logo) : '';
      const subject = String(p.subject || `Work order ${w.number} — ${s.company || ''}`).slice(0, 200);
      const message = String(p.message || '').slice(0, 5000);
      const when = pub.start ? new Date(pub.start + 'T12:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : '';
      const where = [pub.site?.address, pub.site?.city].filter(Boolean).join(', ');
      const facts = [['Work', pub.title], ['Start', when], ['Location', where], ['Pay', pub.pay?.total ? money(pub.pay.total) : '']].filter((x) => x[1])
        .map(([l, v]) => `<tr><td style="padding:6px 0;font-size:13px;color:#64748b;width:90px">${l}</td><td style="padding:6px 0;font-size:14px;font-weight:bold">${esc(v)}</td></tr>`).join('');
      const html = `<!doctype html><html><body style="margin:0;background:#eef1f6;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:${color};padding:20px 28px;color:#ffffff;font-size:19px;font-weight:bold">${logo ? `<img src="${esc(logo)}" alt="${esc(s.company || '')}" height="34" style="display:block;max-height:34px">` : esc(s.company || '')}</td></tr>
<tr><td style="padding:26px 28px 8px"><div style="font-size:11px;letter-spacing:1.5px;color:${color};font-weight:bold;text-transform:uppercase">Work order ${esc(w.number)}</div>
<div style="font-size:15px;line-height:1.6;margin-top:12px">${esc(message).replace(/\n/g, '<br>')}</div></td></tr>
<tr><td style="padding:8px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fb;border-radius:12px;padding:12px 16px">${facts}</table></td></tr>
<tr><td align="center" style="padding:20px 28px 8px"><a href="${esc(link)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 30px;border-radius:12px">View &amp; accept the work order</a></td></tr>
<tr><td align="center" style="padding:4px 28px 22px;font-size:12px;color:#64748b">Scope, photos, materials and pay are in the link. Or paste it in your browser:<br><a href="${esc(link)}" style="color:#475569;word-break:break-all">${esc(link)}</a></td></tr>
<tr><td style="background:#f6f8fb;padding:14px 28px;font-size:11.5px;color:#8a93a5">${esc(s.company || '')}${s.phone ? ' · ' + esc(s.phone) : ''}${s.address ? ' · ' + esc(s.address) : ''}</td></tr>
</table></td></tr></table></body></html>`;
      const text = `${message}\n\nView and accept work order ${w.number}: ${link}\n\n${s.company || ''} ${s.phone || ''}`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromAddr(s, home), to, cc: cc.length ? cc : undefined, reply_to: u?.email || s.email || undefined, subject, html, text }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: 'provider', message: out?.message || `Resend ${r.status}`, link }, 502);
      return json({ ok: true, id: out.id, link, to, from: fromAddr(s, home) });
    }
    return json({ error: 'action' }, 400);
  } catch (err) {
    return json({ error: 'server', message: String((err as Error)?.message || err) }, 500);
  }
});
