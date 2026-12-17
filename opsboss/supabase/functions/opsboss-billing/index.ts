// Tasquill — planes y cobro (Stripe Billing con la cuenta de Stripe de Tasquill, no la de cada empresa).
// Desde la app (sesión de Tasquill):
//   { action: 'checkout', plan: 'starter'|'pro'|'business', interval: 'month'|'year' } → dueño: abre Stripe Checkout,
//        o cambia el plan de una suscripción que ya existe (con prorrateo).
//   { action: 'portal' }  → dueño/admin: portal de Stripe para cambiar tarjeta, ver facturas o cancelar.
//   { action: 'sync' }    → admin: ajusta la cantidad de usuarios extra en la suscripción después de invitar o quitar gente.
// Desde Stripe (webhook, header Stripe-Signature): actualiza plan, estado, gracia de 7 días y MRR de la empresa.
//   Eventos: checkout.session.completed, customer.subscription.created/updated/deleted, invoice.paid, invoice.payment_failed
// Secretos: TASQUILL_STRIPE_SECRET_KEY y TASQUILL_STRIPE_WEBHOOK_SECRET. Los precios y productos se crean solos en Stripe
// la primera vez (lookup_key tasquill_<plan>_<base|seat>_<month|year>).

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const SB_ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const STRIPE = Deno.env.get('TASQUILL_STRIPE_SECRET_KEY') ?? '';
const WH_SECRET = Deno.env.get('TASQUILL_STRIPE_WEBHOOK_SECRET') ?? '';
const APP_URL = (Deno.env.get('APP_URL') ?? 'https://tasquill.com/').replace(/\/?$/, '/');
const H = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, 'Content-Type': 'application/json' };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Rec = Record<string, any>;
const GRACE_DAYS = 7;

// Igual que opsboss_private.plan_info en la base de datos.
const PLANS: Record<string, { name: string; included: number; base: number; extra: number }> = {
  starter: { name: 'Starter', included: 3, base: 99, extra: 25 },
  pro: { name: 'Pro', included: 10, base: 249, extra: 20 },
  business: { name: 'Business', included: 25, base: 499, extra: 15 },
};
const yearly = (monthly: number) => monthly * 10; // anual = 2 meses gratis

// ── Stripe ──
function form(obj: Rec, prefix = '', out: string[] = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.join('&');
}
async function stripe(method: string, path: string, body?: Rec) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method, headers: { Authorization: `Bearer ${STRIPE}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' },
    body: body ? form(body) : undefined,
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out?.error?.message || `Stripe ${r.status}`), { code: out?.error?.code, status: r.status });
  return out;
}
const lookupKey = (plan: string, kind: 'base' | 'seat', interval: string) => `tasquill_${plan}_${kind}_${interval}`;
async function priceFor(plan: string, kind: 'base' | 'seat', interval: 'month' | 'year') {
  const key = lookupKey(plan, kind, interval);
  const found = await stripe('GET', `prices?active=true&lookup_keys[]=${key}&limit=1`);
  if (found.data?.[0]) return found.data[0].id as string;
  const P = PLANS[plan], productId = `tasquill_${plan}${kind === 'seat' ? '_seat' : ''}`;
  try { await stripe('GET', `products/${productId}`); }
  catch { await stripe('POST', 'products', { id: productId, name: kind === 'seat' ? `Tasquill ${P.name} — extra user` : `Tasquill ${P.name}`, metadata: { app: 'tasquill' } }); }
  const monthly = kind === 'seat' ? P.extra : P.base;
  const price = await stripe('POST', 'prices', { product: productId, currency: 'usd', unit_amount: (interval === 'year' ? yearly(monthly) : monthly) * 100, recurring: { interval }, lookup_key: key, nickname: `${P.name} ${kind} (${interval}ly)` });
  return price.id as string;
}
const parseKey = (k: string | null | undefined) => { const m = /^tasquill_(starter|pro|business)_(base|seat)_(month|year)$/.exec(k || ''); return m ? { plan: m[1], kind: m[2], interval: m[3] } : null; };

// ── Supabase ──
async function company(cid: string) {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_companies?id=eq.${cid}&select=*`, { headers: H });
  return r.ok ? (await r.json())[0] : null;
}
async function patchCompany(cid: string, patch: Rec) {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_companies?id=eq.${cid}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ ...patch, billing_updated_at: new Date().toISOString() }) });
  if (!r.ok) throw new Error(`db ${r.status} ${await r.text()}`);
}
async function access(auth: string | null) {
  if (!auth?.startsWith('Bearer ')) return null;
  const r = await fetch(`${SB_URL}/rest/v1/rpc/opsboss_my_access`, { method: 'POST', headers: { apikey: SB_ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
  const a = r.ok ? await r.json() : null;
  return a?.role && a?.company?.id ? a : null;
}
function emailFromJwt(auth: string) {
  try { const p = JSON.parse(atob(auth.split(' ')[1].split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return String(p.email || '').toLowerCase(); } catch { return ''; }
}
const extras = (b: Rec, plan: string) => Math.max(0, Number(b?.used || 0) - PLANS[plan].included);

// Pone la suscripción en el plan/intervalo dado, con la cantidad correcta de usuarios extra.
async function applyItems(subId: string, plan: string, interval: 'month' | 'year', extra: number) {
  const sub = await stripe('GET', `subscriptions/${subId}`);
  const items: Rec[] = sub.items?.data || [];
  const baseItem = items.find((i) => parseKey(i.price?.lookup_key)?.kind === 'base') || items.find((i) => !parseKey(i.price?.lookup_key)?.kind);
  const seatItem = items.find((i) => parseKey(i.price?.lookup_key)?.kind === 'seat');
  const upd: Rec[] = [];
  const basePrice = await priceFor(plan, 'base', interval);
  upd.push(baseItem ? { id: baseItem.id, price: basePrice, quantity: 1 } : { price: basePrice, quantity: 1 });
  if (extra > 0) { const seatPrice = await priceFor(plan, 'seat', interval); upd.push(seatItem ? { id: seatItem.id, price: seatPrice, quantity: extra } : { price: seatPrice, quantity: extra }); }
  else if (seatItem) upd.push({ id: seatItem.id, deleted: true });
  const same = baseItem && baseItem.price?.id === basePrice && ((extra === 0 && !seatItem) || (seatItem && seatItem.quantity === extra && parseKey(seatItem.price?.lookup_key)?.plan === plan && parseKey(seatItem.price?.lookup_key)?.interval === interval));
  if (same) return sub;
  const items_: Rec = {}; upd.forEach((x, i) => { items_[i] = x; });
  return await stripe('POST', `subscriptions/${subId}`, { items: items_, proration_behavior: 'create_prorations', metadata: { plan, interval } });
}
function mrrOf(sub: Rec) {
  return Math.round((sub.items?.data || []).reduce((s: number, i: Rec) => s + (i.price?.unit_amount || 0) * (i.quantity || 0) / (i.price?.recurring?.interval === 'year' ? 12 : 1), 0)) / 100;
}
function planOf(sub: Rec) {
  for (const i of sub.items?.data || []) { const k = parseKey(i.price?.lookup_key); if (k?.kind === 'base') return k; }
  return sub.metadata?.plan && PLANS[sub.metadata.plan] ? { plan: sub.metadata.plan, interval: sub.metadata.interval === 'year' ? 'year' : 'month' } : null;
}

// ── Webhook ──
const enc = new TextEncoder();
async function validSignature(raw: string, header: string | null) {
  if (!header || !WH_SECRET) return false;
  const parts = header.split(',').map((x) => x.split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(WH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${raw}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}
const graceFrom = (co: Rec) => co.grace_until && new Date(co.grace_until) > new Date() ? co.grace_until : new Date(Date.now() + GRACE_DAYS * 864e5).toISOString();

async function syncFromSubscription(sub: Rec, deleted = false) {
  const cid = sub.metadata?.company_id;
  if (!cid || !/^[0-9a-f-]{36}$/.test(cid)) return 'no company';
  const co = await company(cid);
  if (!co || co.is_home) return 'unknown company';
  if (co.stripe_subscription && co.stripe_subscription !== sub.id && !deleted && !['active', 'trialing', 'past_due'].includes(sub.status)) return 'old subscription';
  if (deleted || ['canceled', 'incomplete_expired'].includes(sub.status)) {
    if (co.stripe_subscription && co.stripe_subscription !== sub.id) return 'old subscription';
    await patchCompany(cid, { billing_status: 'canceled', grace_until: graceFrom(co), stripe_subscription: null, mrr: 0 });
    return 'canceled';
  }
  const p = planOf(sub);
  const patch: Rec = { stripe_subscription: sub.id, stripe_customer: sub.customer, mrr: mrrOf(sub) };
  if (p) { patch.plan = p.plan; patch.billing_interval = p.interval; }
  if (['active', 'trialing'].includes(sub.status)) { patch.billing_status = 'active'; patch.grace_until = null; }
  else if (['past_due', 'unpaid'].includes(sub.status)) { patch.billing_status = 'past_due'; patch.grace_until = graceFrom(co); }
  else return 'pending'; // incomplete: todavía no pagó la primera factura
  await patchCompany(cid, patch);
  return patch.billing_status;
}

async function webhook(req: Request) {
  const raw = await req.text();
  if (!(await validSignature(raw, req.headers.get('stripe-signature')))) return new Response('bad signature', { status: 400 });
  const ev = JSON.parse(raw), o = ev.data?.object ?? {};
  try {
    let out = 'ignored';
    if (ev.type === 'checkout.session.completed' && o.mode === 'subscription' && o.subscription) out = await syncFromSubscription(await stripe('GET', `subscriptions/${o.subscription}`));
    else if (['customer.subscription.created', 'customer.subscription.updated'].includes(ev.type)) out = await syncFromSubscription(o);
    else if (ev.type === 'customer.subscription.deleted') out = await syncFromSubscription(o, true);
    else if (['invoice.paid', 'invoice.payment_failed'].includes(ev.type) && o.subscription) out = await syncFromSubscription(await stripe('GET', `subscriptions/${o.subscription}`));
    return new Response(out, { status: 200 });
  } catch (e) {
    console.error('billing webhook', ev.type, (e as Error).message);
    return new Response('error', { status: 500 });
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (req.headers.get('stripe-signature')) return webhook(req);

  const auth = req.headers.get('Authorization');
  const acc = await access(auth);
  if (!acc) return json({ error: 'unauthorized' }, 401);
  const cid = acc.company.id as string, role = acc.role as string;
  if (acc.company.home) return json({ error: 'internal', message: 'This company has an internal plan with unlimited users.' }, 400);
  let body: Rec = {};
  try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }
  const action = String(body.action || '');
  if (action === 'status') return json({ ok: true, configured: !!STRIPE, billing: acc.billing, plans: PLANS });
  if (!STRIPE) return json({ error: 'not_configured', message: 'Online billing isn’t set up yet. Contact Tasquill to choose a plan.' }, 400);
  const co = await company(cid);
  if (!co) return json({ error: 'not_found' }, 404);

  try {
    if (action === 'checkout') {
      if (role !== 'owner') return json({ error: 'forbidden', message: 'Only an owner can change the plan.' }, 403);
      const plan = String(body.plan || ''), interval: 'month' | 'year' = body.interval === 'year' ? 'year' : 'month';
      if (!PLANS[plan]) return json({ error: 'bad_plan' }, 400);
      if (co.plan === 'enterprise') return json({ error: 'enterprise', message: 'Your company is on an Enterprise plan. Contact Tasquill to change it.' }, 400);
      const extra = extras(acc.billing, plan);
      if (co.stripe_subscription && ['active', 'past_due'].includes(co.billing_status)) {
        const sub = await applyItems(co.stripe_subscription, plan, interval, extra);
        await patchCompany(cid, { plan, billing_interval: interval, mrr: mrrOf(sub) });
        return json({ ok: true, updated: true, plan, interval });
      }
      let customer = co.stripe_customer as string | null;
      if (!customer) {
        const c = await stripe('POST', 'customers', { name: co.name, email: emailFromJwt(auth!) || undefined, metadata: { company_id: cid, app: 'tasquill' } });
        customer = c.id; await patchCompany(cid, { stripe_customer: customer });
      }
      const line_items: Rec = { 0: { price: await priceFor(plan, 'base', interval), quantity: 1 } };
      if (extra > 0) line_items[1] = { price: await priceFor(plan, 'seat', interval), quantity: extra };
      const meta = { company_id: cid, plan, interval };
      const s = await stripe('POST', 'checkout/sessions', {
        mode: 'subscription', customer, client_reference_id: cid, line_items, allow_promotion_codes: true,
        subscription_data: { metadata: meta }, metadata: meta,
        success_url: `${APP_URL}#/settings?billing=success`, cancel_url: `${APP_URL}#/settings?billing=cancel`,
      });
      return json({ ok: true, url: s.url });
    }
    if (action === 'portal') {
      if (!['owner', 'admin'].includes(role)) return json({ error: 'forbidden' }, 403);
      if (!co.stripe_customer) return json({ error: 'no_customer', message: 'Choose a plan first.' }, 400);
      const s = await stripe('POST', 'billing_portal/sessions', { customer: co.stripe_customer, return_url: `${APP_URL}#/settings` });
      return json({ ok: true, url: s.url });
    }
    if (action === 'sync') {
      if (!['owner', 'admin'].includes(role)) return json({ error: 'forbidden' }, 403);
      if (!co.stripe_subscription || !PLANS[co.plan] || !['active', 'past_due'].includes(co.billing_status)) return json({ ok: true, skipped: true });
      const extra = extras(acc.billing, co.plan);
      const sub = await applyItems(co.stripe_subscription, co.plan, co.billing_interval === 'year' ? 'year' : 'month', extra);
      await patchCompany(cid, { mrr: mrrOf(sub) });
      return json({ ok: true, extra });
    }
    return json({ error: 'unknown_action' }, 400);
  } catch (e) {
    const msg = (e as Error).message || String(e);
    if (/portal.*configuration|No configuration provided/i.test(msg)) return json({ error: 'portal_setup', message: 'The Stripe billing portal isn’t set up yet. Contact Tasquill.' }, 400);
    console.error('billing', action, msg);
    return json({ error: 'stripe', message: msg }, 502);
  }
});
