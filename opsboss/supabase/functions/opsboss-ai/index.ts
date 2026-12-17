// Tasquill — asistente de IA (Claude) con aprobación humana.
// POST (sesión de Tasquill; no disponible para subcontratistas):
//   { action: 'summarize', jobId }                       → resumen del expediente, riesgos, próximas acciones, datos faltantes
//   { action: 'extract', jobId, kind, mediaType, data }  → extrae datos de un documento (PDF o foto) para revisión
//   { action: 'draft', jobId, kind, lang?, instruction? } → borrador de mensaje al cliente (no se envía)
//   { action: 'briefing', role, signals[] }              → resumen del día: prioridades ordenadas y borradores de
//                                                          seguimiento para aprobar. Las señales las arma la app con lo que
//                                                          la persona ya puede ver (solo nombre de pila, etapa, días, montos).
// La IA solo propone: nada se guarda ni se envía sin que una persona lo apruebe en Tasquill.
// Datos mínimos: el servidor arma el contexto; nunca envía teléfono, correo, dirección, notas de acceso,
// firmas, fotos ni tarifas/comisiones individuales. Los montos solo van para roles con acceso a finanzas.
// Requiere: secreto ANTHROPIC_API_KEY y Settings → AI assistant activado por un admin.

import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const SB_ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const API_KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = 'claude-opus-5-5';
const H = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, 'Content-Type': 'application/json' };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Rec = Record<string, any>;
const MONEY_ROLES = ['owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'];
const n = (v: unknown) => { const x = parseFloat(String(v ?? '')); return isFinite(x) ? x : 0; };
const sum = (a: Rec[] | undefined, f: (x: Rec) => number) => (a || []).reduce((s, x) => s + f(x), 0);
const round = (x: number) => Math.round(x * 100) / 100;

const SPEC_FIELDS: Record<string, string[][]> = {
  solar: [['utility', 'Utility'], ['usageKwh', 'Annual usage (kWh)'], ['dcKw', 'System size DC (kW)'], ['acKw', 'System size AC (kW)'], ['productionKwh', 'Est. production (kWh/yr)'], ['designRev', 'Design / revision'], ['modules', 'Modules (model × qty)'], ['inverters', 'Inverters'], ['batteries', 'Batteries'], ['icApp', 'Interconnection application #'], ['permitApp', 'Permit application #']],
  hvac: [['existingHeat', 'Existing heating system'], ['zones', 'Zones'], ['manualJ', 'Manual J/S'], ['indoorModel', 'Indoor model'], ['outdoorModel', 'Outdoor model'], ['ahri', 'AHRI #'], ['capacity', 'Capacity (BTU / tons)'], ['electricalScope', 'Electrical scope'], ['commissioning', 'Commissioning tests'], ['heatLoan', 'HEAT Loan #'], ['rebate', 'Rebate program / amount'], ['rebatePayee', 'Rebate beneficiary']],
  roofing: [['measureReport', 'Measurement report'], ['squares', 'Squares'], ['waste', 'Waste (%)'], ['manufacturer', 'Manufacturer'], ['roofSystem', 'Roof system'], ['ventilation', 'Ventilation'], ['flashing', 'Flashing'], ['disposal', 'Disposal'], ['decking', 'Decking (sheets replaced)'], ['extrasPrice', 'Extras unit price ($)']],
};
const EXTRA_FIELDS: Record<string, string[][]> = {
  equipment: [['equip.type', 'Equipment type'], ['equip.brand', 'Brand'], ['equip.model', 'Model'], ['equip.serial', 'Serial number']],
  permit: [['permit.type', 'Permit type'], ['permit.number', 'Permit #'], ['permit.jurisdiction', 'Jurisdiction / utility'], ['permit.status', 'Status'], ['permit.date', 'Date (YYYY-MM-DD)']],
  vendor_bill: [['bill.vendor', 'Vendor'], ['bill.number', 'Bill #'], ['bill.date', 'Date (YYYY-MM-DD)'], ['bill.total', 'Total ($)'], ['bill.category', 'Cost category']],
};

async function rows(co: string, coll: string, filter = '') {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_records?company_id=eq.${co}&coll=eq.${coll}${filter}&select=data`, { headers: H });
  return r.ok ? (await r.json()).map((x: { data: Rec }) => x.data) : [];
}
async function whoami(auth: string | null) {
  if (!auth?.startsWith('Bearer ')) return null;
  const r = await fetch(`${SB_URL}/rest/v1/rpc/opsboss_my_access`, { method: 'POST', headers: { apikey: SB_ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
  const a = r.ok ? await r.json() : null;
  return a?.role && a?.company?.id ? { role: a.role as string, co: a.company.id as string, aiQuota: (a.billing?.aiQuota ?? null) as number | null } : null;
}
function emailFromJwt(auth: string) {
  try { const p = JSON.parse(atob(auth.split(' ')[1].split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return String(p.email || '').toLowerCase(); } catch { return ''; }
}
async function logRun(co: string, run: Rec) {
  await fetch(`${SB_URL}/rest/v1/opsboss_records?on_conflict=company_id,coll,id`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([{ company_id: co, coll: 'runs', id: run.id, data: run }]) }).catch(() => {});
}

// Contexto mínimo del proyecto, armado en el servidor según el rol.
async function projectContext(co: string, jobId: string, role: string) {
  const [job] = await rows(co, 'jobs', `&id=eq.${encodeURIComponent(jobId)}`);
  if (!job) return null;
  const [cust] = await rows(co, 'customers', `&id=eq.${encodeURIComponent(job.customerId || '')}`);
  const money = MONEY_ROLES.includes(role);
  const f = job.fin || {};
  const [permits, invoices, tasks, tickets, bills, pos] = await Promise.all([
    rows(co, 'permits', `&data->>jobId=eq.${encodeURIComponent(jobId)}`),
    money ? rows(co, 'invoices', `&data->>jobId=eq.${encodeURIComponent(jobId)}`) : Promise.resolve([]),
    rows(co, 'tasks', `&data->link->>id=eq.${encodeURIComponent(jobId)}`),
    rows(co, 'tickets', `&data->>customerId=eq.${encodeURIComponent(job.customerId || '')}`),
    money ? rows(co, 'bills') : Promise.resolve([]),
    money ? rows(co, 'pos', `&data->>projectId=eq.${encodeURIComponent(jobId)}`) : Promise.resolve([]),
  ]);
  const stage = job.ops?.stage || '';
  const openStageTasks = ((job.ops?.tasks || {})[stage] || []).filter((t: Rec) => !t.done).map((t: Rec) => t.t);
  const ctx: Rec = {
    today: new Date().toISOString().slice(0, 10),
    project: {
      number: job.number, title: job.title, service: job.division, job_status: job.status, operations_stage: stage, closed: !!job.ops?.closed,
      open_tasks_in_stage: openStageTasks,
      blockers: (job.blockers || []).filter((b: Rec) => !b.resolvedAt).map((b: Rec) => ({ reason: b.reason, owner: b.owner || '', follow_up: b.followUp || '' })),
      depends_on_other_projects: (job.dependsOn || []).length,
      next_action: job.nextAction || '', next_action_due: job.nextDue || '', scheduled_start: job.start || '', expected_install: job.expectedInstall || '', completed_at: job.completedAt || '',
      financing: { mode: job.financing?.mode || '', payer: job.financing?.payer || '', release_documents: job.financing?.release || '' },
      technical_specs: job.specs || {},
      scope_items: (job.items || []).map((i: Rec) => i.name),
      change_orders: (f.changeOrders || []).map((c: Rec) => ({ number: c.number, description: c.desc, status: c.status, ...(money ? { price: n(c.price) } : {}) })),
      installed_equipment: (job.installedEquip || []).map((e: Rec) => ({ type: e.type, brand: e.brand || '', model: e.model || '', serial_recorded: !!e.serial })),
      field_problems_open: (job.issues || []).filter((i: Rec) => !i.resolvedAt).map((i: Rec) => i.text),
      required_photos_taken: (job.reqPhotos || []).length,
      customer_signoff: !!job.signoff,
      recent_history: (job.history || []).slice(0, 25).map((h: Rec) => `${String(h.ts).slice(0, 10)} ${h.text}`),
    },
    customer: { first_name: String(cust?.name || '').split(/\s+/)[0] || 'the customer', city: cust?.city || '', language: cust?.lang || '', previous_service_tickets: tickets.map((t: Rec) => ({ number: t.number, title: t.title, status: t.status })) },
    permits: permits.map((p: Rec) => ({ type: p.type, status: p.status, submitted: p.submitted || '' })),
    open_tasks: tasks.filter((t: Rec) => !t.done).map((t: Rec) => ({ title: t.title, due: t.due })),
  };
  if (money) {
    const base = f.budget ? n(f.budget.price) : sum(job.items, (i) => n(i.qty) * n(i.price));
    const coPrice = sum((f.changeOrders || []).filter((c: Rec) => c.status === 'approved'), (c) => n(c.price));
    const billLines = bills.flatMap((b: Rec) => (b.lines || []).filter((l: Rec) => l.projectId === jobId));
    const actual = sum(billLines, (l) => n(l.amount)) + sum(f.costs, (c) => n(c.amount)) + n(f.laborCost) + n(f.commPaid);
    const committed = sum(pos.filter((p: Rec) => p.status === 'approved'), (p) => Math.max(0, n(p.amount) - sum(bills.flatMap((b: Rec) => b.lines || []).filter((l: Rec) => l.poId === p.id), (l) => n(l.amount)))) + n(f.commOpen);
    const revenue = base + coPrice, projected = actual + committed + n(f.remaining);
    ctx.finance = {
      approved_contract_value: round(revenue), actual_cost: round(actual), pending_commitments: round(committed), projected_cost: round(projected),
      projected_gross_profit: round(revenue - projected), projected_margin_pct: revenue ? round((revenue - projected) / revenue * 100) : 0,
      invoices: invoices.filter((i: Rec) => !['void', 'draft'].includes(i.status)).map((i: Rec) => ({ number: i.number, status: i.status, due: i.due, disputed: !!i.disputed, amount: round(sum(i.items, (x) => n(x.qty) * n(x.price))), paid: round(sum(i.payments, (p) => n(p.amount))) })),
    };
  }
  return { job, ctx };
}

const SYSTEM = (company: string) => `You are the operations assistant inside Tasquill for ${company || 'the company'}, a home-services contractor (solar, batteries, HVAC/heat pumps, roofing).
You prepare drafts for the team; a person reviews and decides. Rules:
- Use only the facts in the data you are given. If something is unknown or missing, say so plainly instead of guessing.
- Never commit to prices, scope changes, discounts, payments, dates or promises to the customer. When a next step involves any of these, mark it as needing approval.
- Keep it short and practical. Plain language, no filler.`;

const SUMMARY_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['headline', 'summary', 'sales', 'operations', 'finance', 'risks', 'next_actions', 'missing_info'],
  properties: {
    headline: { type: 'string' }, summary: { type: 'string' }, sales: { type: 'string' }, operations: { type: 'string' }, finance: { type: 'string' },
    risks: { type: 'array', items: { type: 'string' } },
    next_actions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['action', 'who', 'why', 'needs_approval'], properties: { action: { type: 'string' }, who: { type: 'string' }, why: { type: 'string' }, needs_approval: { type: 'boolean' } } } },
    missing_info: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['item', 'why'], properties: { item: { type: 'string' }, why: { type: 'string' } } } },
  },
};
const EXTRACT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['document_type', 'fields', 'notes'],
  properties: {
    document_type: { type: 'string' },
    fields: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value', 'confidence', 'quote'], properties: { key: { type: 'string' }, value: { type: 'string' }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] }, quote: { type: 'string' } } } },
    notes: { type: 'string' },
  },
};
const DRAFT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['subject', 'sms', 'email', 'needs_approval', 'notes_for_staff'],
  properties: { subject: { type: 'string' }, sms: { type: 'string' }, email: { type: 'string' }, needs_approval: { type: 'array', items: { type: 'string' } }, notes_for_staff: { type: 'string' } },
};
const BRIEF_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['headline', 'summary', 'priorities', 'drafts'],
  properties: {
    headline: { type: 'string' }, summary: { type: 'string' },
    priorities: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['signal_id', 'title', 'why', 'action'], properties: { signal_id: { type: 'string' }, title: { type: 'string' }, why: { type: 'string' }, action: { type: 'string' } } } },
    drafts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['signal_id', 'channel', 'text'], properties: { signal_id: { type: 'string' }, channel: { type: 'string', enum: ['sms', 'email'] }, text: { type: 'string' } } } },
  },
};
// Limpia las señales que manda la app: solo campos conocidos, textos cortos, sin datos de contacto.
function cleanSignals(raw: unknown): Rec[] {
  if (!Array.isArray(raw)) return [];
  const s = (v: unknown, max = 160) => String(v ?? '').replace(/\S+@\S+/g, '[email]').replace(/(?<!\d)(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g, '[number]').slice(0, max);
  return raw.slice(0, 30).map((x: Rec, i) => ({
    signal_id: s(x.id || 's' + i, 20), type: s(x.type, 40), title: s(x.title), first_name: s(x.firstName, 40), language: s(x.lang, 5),
    stage: s(x.stage, 80), days: n(x.days), value: x.value != null ? n(x.value) : undefined, detail: s(x.detail, 240), customer_message_ok: !!x.canMessage,
  }));
}
const DRAFT_KINDS: Record<string, string> = {
  status_update: 'a friendly project status update: where the project is, what happens next, and what (if anything) we need from the customer',
  payment_reminder: 'a polite payment reminder for any open balance; do not threaten, do not offer discounts or new terms',
  schedule_confirmation: 'a confirmation of the next scheduled visit or installation, with what the customer should prepare',
  custom: 'the message described in the staff instruction',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const auth = req.headers.get('Authorization');
  const me = await whoami(auth);
  if (!me || me.role === 'sub') return json({ error: 'unauthorized' }, 401);
  const role = me.role, co = me.co;
  if (!API_KEY) return json({ error: 'not_configured', message: 'Add the ANTHROPIC_API_KEY secret in Supabase → Edge Functions → Secrets.' }, 400);
  const [settings] = await rows(co, 'settings', '&id=eq.main');
  if (!settings?.aiEnabled) return json({ error: 'disabled', message: 'An admin must turn on the AI assistant in Settings.' }, 400);
  const email = emailFromJwt(auth!);
  // Límite simple de uso por persona: 40 solicitudes por hora.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const recent = await rows(co, 'runs', `&data->>by=eq.${encodeURIComponent(email)}&data->>system=eq.Claude&data->>ts=gte.${since}`);
  if (recent.length >= 40) return json({ error: 'rate_limited', message: 'AI limit reached for this hour. Try again later.' }, 429);
  // Límite mensual según el plan (Starter 50, Pro 200, Business 600; Enterprise e interno sin límite).
  if (me.aiQuota != null) {
    const month = new Date(); month.setUTCDate(1); month.setUTCHours(0, 0, 0, 0);
    const c = await fetch(`${SB_URL}/rest/v1/opsboss_records?company_id=eq.${co}&coll=eq.runs&data->>system=eq.Claude&data->>ts=gte.${month.toISOString()}&select=id`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } });
    const used = Number((c.headers.get('content-range') || '').split('/')[1] || 0);
    if (used >= me.aiQuota) return json({ error: 'quota', message: `Your plan includes ${me.aiQuota} AI requests a month and they’re used up. Upgrade in Settings → Plan & billing for more.` }, 429);
  }

  let body: Rec = {};
  try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }
  const { action, jobId } = body;
  if (!['summarize', 'extract', 'draft', 'briefing'].includes(action)) return json({ error: 'unknown_action' }, 400);
  const client = new Anthropic({ apiKey: API_KEY });
  let schema: Rec, content: Anthropic.Beta.Messages.BetaContentBlockParam[], effort: 'low' | 'medium' | 'high' = 'medium';

  // Resumen del día: no usa un proyecto, usa las señales de la persona.
  let job: Rec = { number: 'briefing' }, ctx: Rec = {};
  if (action === 'briefing') {
    const signals = cleanSignals(body.signals);
    const who = String(body.role || role);
    schema = BRIEF_SCHEMA; effort = 'low';
    content = [{ type: 'text', text: `<today>${new Date().toISOString().slice(0, 10)}</today>\n<user_role>${who}</user_role>\n<signals>\n${JSON.stringify(signals, null, 1)}\n</signals>\n\nWrite this person's morning briefing. headline: one sentence on the most important thing today. summary: two or three sentences. priorities: the 3-8 signals that matter most for this role today, most important first, using each signal's exact signal_id; title short, why one sentence from the facts, action the concrete next step. drafts: a short friendly follow-up text (SMS under 300 characters, no links) only for signals with customer_message_ok=true where reaching out today makes sense, addressed by first name, in the signal's language (en default, es = Spanish, pt = Portuguese), signed "${settings.company || 'the team'}". Never promise prices, discounts, dates or terms that are not in the data. Use only the signals given.` }];
  } else {
  const pc = jobId ? await projectContext(co, String(jobId), role) : null;
  if (!pc) return json({ error: 'not_found' }, 404);
  job = pc.job; ctx = pc.ctx;
  }
  const data = `<project_data>\n${JSON.stringify(ctx, null, 1)}\n</project_data>`;
  if (action === 'briefing') { /* ya armado */ } else if (action === 'summarize') {
    schema = SUMMARY_SCHEMA;
    content = [{ type: 'text', text: `${data}\n\nSummarize this project for the team. "sales", "operations" and "finance" are one or two sentences each about that status${ctx.finance ? '' : ' (finance figures are not available to this user — say only what the data shows)'}. List real risks only. Next actions: the 3-6 most useful, each with who should do it (a role, e.g. "Operations", "Finance", "Sales rep") and needs_approval=true when it touches price, scope, payment, dates or a customer commitment. Missing info: required data that is empty or absent for this service and stage (permits, specs, serial numbers, photos, financing documents, sign-off) and why it matters.` }];
  } else if (action === 'extract') {
    const kind = String(body.kind || 'specs');
    const mediaType = String(body.mediaType || '');
    const b64 = String(body.data || '');
    if (!b64 || b64.length > 9_000_000) return json({ error: 'file', message: 'Upload a PDF or photo up to about 6 MB.' }, 400);
    if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mediaType)) return json({ error: 'file', message: 'Only PDF, JPG, PNG, WEBP or GIF.' }, 400);
    const fields = [...(SPEC_FIELDS[job.division] || []), ...(EXTRA_FIELDS[kind] || [])];
    schema = EXTRACT_SCHEMA; effort = 'high';
    const doc: Anthropic.Beta.Messages.BetaContentBlockParam = mediaType === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } }
      : { type: 'image', source: { type: 'base64', media_type: mediaType as 'image/jpeg', data: b64 } };
    content = [doc, { type: 'text', text: `This document belongs to project ${job.number} (${job.division}). Extract only values that appear in the document for these fields (key — label):\n${fields.map(([k, l]) => `${k} — ${l}`).join('\n')}\n\nFor each value found: use the exact key above, the value as written (numbers without units or thousands separators when the label asks for a number), your confidence, and a short quote from the document where you read it. Skip fields that are not in the document — never guess. In "notes", mention anything important that doesn't fit a field (e.g. expiry dates, conditions, mismatches with the project title).` }];
  } else {
    const kind = DRAFT_KINDS[body.kind] ? String(body.kind) : 'status_update';
    const lang = String(body.lang || ctx.customer.language || 'en');
    schema = DRAFT_SCHEMA;
    content = [{ type: 'text', text: `${data}\n\nWrite ${DRAFT_KINDS[kind]} to ${ctx.customer.first_name}, in ${lang === 'es' ? 'Spanish' : lang === 'pt' ? 'Portuguese' : 'English'}.${kind === 'custom' ? `\nStaff instruction: ${String(body.instruction || '').slice(0, 1000)}` : ''}\nGive a short SMS (under 320 characters, no links) and a slightly longer email (plain text, signed "${settings.company || 'The'} team"). Do not state prices, dates, discounts or commitments that are not explicitly in the data; if the message would need one, leave a clear placeholder like [confirm date] and list it in needs_approval. notes_for_staff: anything the sender should check first.` }];
  }

  const started = new Date().toISOString();
  const run: Rec = { id: 'ai-' + crypto.randomUUID().slice(0, 12), kind: 'ai.' + action, system: 'Claude', ts: started, by: email, status: 'ok', attempts: 1 };
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort, format: { type: 'json_schema', schema } },
      system: SYSTEM(settings.company),
      messages: [{ role: 'user', content }],
    });
    run.detail = `${action} · ${job.number} · ${response.usage.input_tokens} in / ${response.usage.output_tokens} out tokens · ${response.model}`;
    if (response.stop_reason === 'refusal') {
      run.status = 'warning'; run.detail += ' · declined'; await logRun(co, run);
      return json({ error: 'refused', message: 'The AI declined this request. Try rephrasing or do it manually.' }, 422);
    }
    if (response.stop_reason === 'max_tokens') {
      run.status = 'error'; run.detail += ' · output cut off'; await logRun(co, run);
      return json({ error: 'too_long', message: 'The answer was too long. Try a shorter document.' }, 422);
    }
    const text = response.content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.Beta.Messages.BetaTextBlock).text).join('');
    let result: Rec;
    try { result = JSON.parse(text); } catch { run.status = 'error'; run.detail += ' · unreadable answer'; await logRun(co, run); return json({ error: 'parse', message: 'The AI answer could not be read. Try again.' }, 502); }
    if (action === 'briefing') {
      const ids = new Set(cleanSignals(body.signals).map((x) => x.signal_id));
      result.priorities = (result.priorities || []).filter((x: Rec) => ids.has(x.signal_id));
      result.drafts = (result.drafts || []).filter((x: Rec) => ids.has(x.signal_id));
    }
    if (action === 'extract') {
      const allowed = new Map([...(SPEC_FIELDS[job.division] || []), ...(EXTRA_FIELDS[String(body.kind)] || [])].map(([k, l]) => [k, l]));
      result.fields = (result.fields || []).filter((x: Rec) => allowed.has(x.key)).map((x: Rec) => ({ ...x, label: allowed.get(x.key) }));
    }
    await logRun(co, run);
    return json({ ok: true, action, jobId, model: response.model, generatedAt: started, result });
  } catch (e) {
    run.status = 'error';
    if (e instanceof Anthropic.RateLimitError) run.detail = 'Claude rate limit';
    else if (e instanceof Anthropic.AuthenticationError) run.detail = 'Invalid ANTHROPIC_API_KEY';
    else if (e instanceof Anthropic.APIError) run.detail = `Claude API error ${e.status}`;
    else run.detail = (e as Error).message.slice(0, 300);
    await logRun(co, run);
    return json({ error: 'ai', message: run.detail }, 502);
  }
});
