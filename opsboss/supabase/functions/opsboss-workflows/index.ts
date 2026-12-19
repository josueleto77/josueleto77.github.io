// Tasquill — workflow engine that runs on the server, 24/7 (called by pg_cron every 5 minutes).
// It mirrors the in-app engine (app.js: wfTimers, wfCriteriaScan, wfAdvance, wfAction2) so workflows keep moving
// when nobody has Tasquill open: time-based triggers, "meets criteria" triggers, delays, if/then branches, goals,
// business hours for messages, and SMS/email through the company's HighLevel account.
// Steps it can't evaluate here exactly (e.g. "create invoice from job", lifetime value) are left for the app
// (enrollment.needsApp = true); the app runs them the next time someone opens Tasquill.
// Auth: header x-wf-token must match the token in opsboss_private.wf_cron (checked with opsboss_wf_cron_ok, service role only),
// or the service-role bearer (used by opsboss-ghl-webhook to run one company right after a reply / form / appointment).

import { Engine, rest } from './engine.ts';

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
type Rec = Record<string, any>;
const timingSafe = (a: string, b: string) => { let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = req.headers.get('x-wf-token') || '';
  // The HighLevel webhook (same project, service role) asks for an immediate run after writing events.
  const svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const internal = !!svc && bearer.length === svc.length && timingSafe(bearer, svc);
  const ok = internal || (token ? await rest('rpc/opsboss_wf_cron_ok', { method: 'POST', body: JSON.stringify({ p_token: token }) }).catch(() => false) : false);
  if (ok !== true) return json({ error: 'unauthorized' }, 401);
  const { company } = await req.json().catch(() => ({}));
  const ids: string[] = company ? [company] : (await rest(`opsboss_records?coll=eq.workflows&select=company_id&data->>active=eq.true`)).map((r: Rec) => r.company_id).filter((v: string, i: number, a: string[]) => a.indexOf(v) === i);
  const out: Rec = {};
  for (const cid of ids) {
    const t0 = Date.now();
    try { out[cid] = await new Engine(cid).run(); }
    catch (e) { out[cid] = { error: (e as Error).message }; }
    await rest('opsboss_wf_engine?on_conflict=company_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ company_id: cid, last_run: new Date().toISOString(), last_ms: Date.now() - t0, last_result: out[cid] }) }).catch(() => {});
  }
  return json({ ok: true, companies: out });
});
