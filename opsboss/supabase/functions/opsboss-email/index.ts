// OpsBoss — envía la propuesta (estimado) al cliente por email, con la marca de la empresa y el link para firmar.
// Proveedor: Resend (https://resend.com). Secretos en Supabase → Edge Functions → Secrets:
//   RESEND_API_KEY (obligatorio) · EMAIL_FROM (opcional, p. ej. "Nexis Power <proposals@lumiobuilders.com>").
// El dominio del remitente debe estar verificado en Resend.
// Acciones: status (¿está configurado?) · send (envía y devuelve el link del portal).
// Autenticación: la sesión del usuario de OpsBoss; técnicos y subcontratistas no envían propuestas.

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
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

async function rpc(name: string, auth: string, body: unknown = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: SB_ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const out = await r.json().catch(() => null);
  if (!r.ok) throw new Error(out?.message || `${name} ${r.status}`);
  return out;
}
async function record(coll: string, id: string) {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_records?coll=eq.${encodeURIComponent(coll)}&id=eq.${encodeURIComponent(id)}&select=data`, { headers: { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}` } });
  const [row] = r.ok ? await r.json() : [];
  return row?.data ?? null;
}
async function caller(auth: string) {
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_ANON, Authorization: auth } });
  return r.ok ? await r.json() : null;
}
const fromAddr = (s: Record<string, unknown>) => FROM_ENV || String(s?.emailFrom || '') || `${s?.company || 'Nexis Power'} <proposals@lumiobuilders.com>`;

function emailHtml(o: { s: any; e: any; c: any; link: string; message: string; rep: string }) {
  const { s, e, c, link, message, rep } = o;
  const pub = e.proposal?.pub || null, b = pub?.brand || {}, th = pub?.theme || null;
  const hex = (v: unknown, d: string) => /^#[0-9a-f]{3,8}$/i.test(String(v || '')) ? String(v) : d;
  const nx = hex(th ? th.accent : b.color, '#4f46e5'), dk = hex(th ? th.dark : b.color, '#14151c');
  const https = (u: unknown) => /^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';
  const logo = https(th ? th.logo : b.logo), brandName = (th && th.name) || s.company || 'Nexis Power', hero = https(pub?.hero);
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
<tr><td style="background:#f6f8fb;padding:14px 30px;font-size:11.5px;color:#8a93a5">${esc(s.company || '')}${s.address ? ' · ' + esc(s.address) : ''}${s.license ? ' · ' + esc(s.license) : ''}<br>${esc(b.web || 'nexispower.com')} · Prepared for ${esc(c?.name || '')}</td></tr>
</table></td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);
    const role = await rpc('opsboss_claim', auth).catch(() => null);
    if (!role || role === 'sub' || role === 'tech') return json({ error: 'unauthorized' }, 401);
    const s = (await record('settings', 'main')) || {};
    const { action, ...p } = await req.json().catch(() => ({}));

    if (action === 'status') return json({ ok: true, configured: !!RESEND, from: fromAddr(s) });

    if (action === 'send') {
      if (!RESEND) return json({ error: 'not_configured' }, 400);
      const to = String(p.to || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean), cc = String(p.cc || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
      if (!to.length || to.length > 3 || cc.length > 3 || ![...to, ...cc].every((x) => EMAIL.test(x))) return json({ error: 'bad_email' }, 400);
      const base = String(p.base || '');
      if (!/^https:\/\/[^\s"'<>]+\/portal\.html$/.test(base)) return json({ error: 'bad_base' }, 400);
      const e = await record('estimates', String(p.estimateId || ''));
      if (!e) return json({ error: 'missing' }, 404);
      if (['declined'].includes(e.status)) return json({ error: 'closed' }, 400);
      const c = await record('customers', String(e.customerId || ''));
      const token = await rpc('opsboss_portal_link', auth, { p_kind: 'estimate', p_id: e.id });
      const link = `${base}?t=${token}`;
      const u = await caller(auth);
      const rep = String(p.repName || '').slice(0, 80);
      const subject = String(p.subject || `Your proposal from ${s.company || 'Nexis Power'}`).slice(0, 200);
      const message = String(p.message || '').slice(0, 5000);
      const html = emailHtml({ s, e, c, link, message, rep });
      const text = `${message}\n\nReview and sign your proposal: ${link}\n\n${rep ? rep + '\n' : ''}${s.company || ''} ${s.phone || ''}`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromAddr(s), to, cc: cc.length ? cc : undefined, reply_to: u?.email || s.email || undefined, subject, html, text }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: 'provider', message: out?.message || `Resend ${r.status}` }, 502);
      return json({ ok: true, id: out.id, link, to, from: fromAddr(s) });
    }
    return json({ error: 'action' }, 400);
  } catch (err) {
    return json({ error: 'server', message: String((err as Error)?.message || err) }, 500);
  }
});
