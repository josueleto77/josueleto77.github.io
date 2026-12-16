// Tasquill — webhook de Stripe: registra en la factura los pagos hechos desde el portal.
// Stripe no envía JWT, por eso verify_jwt = false; la autenticidad se valida con la firma Stripe-Signature.
// Cada empresa usa su propia URL de webhook: …/opsboss-stripe-webhook?c=<company_id> y su propio secreto de firma
// (Settings → Integrations, tabla opsboss_integrations "stripe"). La empresa principal puede usar STRIPE_WEBHOOK_SECRET.
// Eventos a suscribir en Stripe: checkout.session.completed, checkout.session.async_payment_succeeded

const ENV_SECRET = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const enc = new TextEncoder();

async function validSignature(raw: string, header: string | null, WH_SECRET: string) {
  if (!header || !WH_SECRET) return false;
  const parts = header.split(',').map((x) => x.split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(WH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${raw}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const raw = await req.text();
  const H = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, 'Content-Type': 'application/json' };
  let cid = new URL(req.url).searchParams.get('c') ?? '';
  if (cid && !/^[0-9a-f-]{36}$/.test(cid)) return new Response('bad company', { status: 400 });
  if (!cid) { // URL antigua sin ?c=: es la empresa principal
    const h = await fetch(`${SB_URL}/rest/v1/opsboss_companies?is_home=eq.true&select=id`, { headers: H });
    cid = (h.ok ? (await h.json())[0]?.id : '') ?? '';
  }
  const cr = await fetch(`${SB_URL}/rest/v1/opsboss_companies?id=eq.${cid}&select=is_home,status,opsboss_integrations(key,value)`, { headers: H });
  const [co] = cr.ok ? await cr.json() : [];
  if (!co) return new Response('unknown company', { status: 400 });
  const own = (co.opsboss_integrations ?? []).find((x: { key: string }) => x.key === 'stripe')?.value?.webhookSecret;
  const secret = own || (co.is_home ? ENV_SECRET : '');
  if (!(await validSignature(raw, req.headers.get('stripe-signature'), secret))) return new Response('bad signature', { status: 400 });

  const event = JSON.parse(raw);
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) return new Response('ignored', { status: 200 });

  const s = event.data?.object ?? {};
  const invoiceId = s.metadata?.invoice_id;
  if (s.metadata?.company_id && s.metadata.company_id !== cid) return new Response('wrong company', { status: 400 });
  if (!invoiceId || s.payment_status !== 'paid') return new Response('pending', { status: 200 });

  const r = await fetch(`${SB_URL}/rest/v1/rpc/opsboss_portal_record_payment`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ p_company: cid, p_invoice_id: invoiceId, p_amount: (s.amount_total ?? 0) / 100, p_ref: s.id, p_method: 'Online payment (Stripe)' }),
  });
  if (!r.ok) { console.error('record payment', r.status, await r.text()); return new Response('db error', { status: 500 }); }
  return new Response('ok', { status: 200 });
});
