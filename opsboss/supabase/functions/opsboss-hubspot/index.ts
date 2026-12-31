// Tasquill — importación desde HubSpot (solo lectura en HubSpot).
// POST (sesión de Tasquill, roles owner/admin):
//   { action: 'status' }                 → ¿hay token? cuántos deals ya importados
//   { action: 'import', after?: string } → importa una página de deals (50) con sus contactos/empresas,
//                                          notas y tareas abiertas. Devuelve { next } hasta terminar.
// Cada deal entra como lead en el pipeline copiado de HubSpot (clave "hs_<pipelineId>", etapas "hs_<stageId>"
// o won/lost). IDs estables (hs-d-<id>, hs-c-<id>, hs-t-<id>): repetir la importación actualiza, no duplica.
// Token: el de cada empresa (Settings → Integrations) o, para la empresa principal, el secreto HUBSPOT_TOKEN (Private App con lectura de contactos,
// empresas, deals, owners, notas y tareas). No escribe nada en HubSpot.

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const SB_ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const HS_ENV_TOKEN = Deno.env.get('HUBSPOT_TOKEN') ?? '';
const HS = 'https://api.hubapi.com';
const H = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, 'Content-Type': 'application/json' };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Rec = Record<string, any>;
type W = { coll: string; id: string; data: unknown };

// Pipelines que no se importan (Recruiting and Onboarding).
const SKIP_PIPES = new Set(['25396038']);
// Servicio de cada pipeline de HubSpot.
// Pipelines de HubSpot que en Tasquill viven dentro de un pipeline propio: Contracted Installations → Solar, HVAC Pipeline → HVAC.
const PIPE_KEY: Record<string, string> = { default: 'solar', '878178127': 'hvac' };
const PIPE_DIV: Record<string, string> = { default: 'solar', '29151873': 'solar', '8165027': 'roofing', '70702005': 'solar', '808691794': 'solar', '878178127': 'hvac', '945694268': '', '13362984': '' };

const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '').slice(-10);
const low = (s: unknown) => String(s ?? '').trim().toLowerCase();
const strip = (h: unknown) => String(h ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\n{3,}/g, '\n\n').trim();
const ymd = (s: unknown) => (s ? new Date(String(s)).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : '');

async function whoami(auth: string | null) {
  if (!auth?.startsWith('Bearer ')) return null;
  const r = await fetch(`${SB_URL}/rest/v1/rpc/opsboss_my_access`, { method: 'POST', headers: { apikey: SB_ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
  const a = r.ok ? await r.json() : null;
  return a?.role && a?.company?.id ? { role: a.role as string, cid: a.company.id as string, home: !!a.company.home } : null;
}
// Token de HubSpot de la empresa (Settings → Integrations); la empresa principal puede usar el secreto HUBSPOT_TOKEN.
async function tokenFor(me: { cid: string; home: boolean }) {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_integrations?company_id=eq.${me.cid}&key=eq.hubspot&select=value`, { headers: H });
  const [row] = r.ok ? await r.json() : [];
  return String(row?.value?.token || (me.home ? HS_ENV_TOKEN : ''));
}
// Herramientas atadas a una empresa y a su token.
function mk(company: string, HS_TOKEN: string) {
  async function rows(coll: string, filter = '', select = 'data') {
    const r = await fetch(`${SB_URL}/rest/v1/opsboss_records?company_id=eq.${company}&coll=eq.${coll}${filter}&select=${select}`, { headers: H });
    return r.ok ? (await r.json()).map((x: Rec) => (select === 'data' ? x.data : x)) : [];
  }
  async function upsert(items: W[]) {
    for (let i = 0; i < items.length; i += 200) {
      const r = await fetch(`${SB_URL}/rest/v1/opsboss_records?on_conflict=company_id,coll,id`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify(items.slice(i, i + 200).map((x) => ({ ...x, company_id: company }))) });
      if (!r.ok) throw new Error('db ' + r.status + ' ' + (await r.text()));
    }
  }
  async function hs(path: string, body?: unknown): Promise<Rec> {
    for (let tries = 0; ; tries++) {
      const r = await fetch(HS + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${HS_TOKEN}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      if (r.status === 429 && tries < 4) { await new Promise((ok) => setTimeout(ok, 1100 * (tries + 1))); continue; }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`HubSpot ${r.status}: ${d.message || d.category || ''}`);
      return d;
    }
  }
  async function batchRead(type: string, ids: string[], properties: string[]) {
    const out: Rec[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100); if (!part.length) continue;
      const d = await hs(`/crm/v3/objects/${type}/batch/read`, { inputs: part.map((id) => ({ id })), properties });
      out.push(...(d.results || []));
    }
    return out;
  }
  async function assoc(from: string, to: string, ids: string[]) {
    const map = new Map<string, string[]>();
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100); if (!part.length) continue;
      const d = await hs(`/crm/v4/associations/${from}/${to}/batch/read`, { inputs: part.map((id) => ({ id })) });
      for (const r of d.results || []) map.set(String(r.from.id), (r.to || []).map((t: Rec) => String(t.toObjectId)));
    }
    return map;
  }
  async function owners() {
    const m = new Map<string, string>(); let after = '';
    for (let i = 0; i < 10; i++) {
      const d = await hs(`/crm/v3/owners?limit=100&archived=false${after ? '&after=' + after : ''}`);
      for (const o of d.results || []) m.set(String(o.id), `${o.firstName || ''} ${o.lastName || ''}`.trim() || o.email || '');
      after = d.paging?.next?.after || ''; if (!after) break;
    }
    return m;
  }
  return { rows, upsert, hs, batchRead, assoc, owners };
}
// Clave de etapa en Tasquill: la que quedó guardada en Settings → pipelines (hs_<stageId>, won o lost).
function stageKeyMap(settings: Rec) {
  const m = new Map<string, string>();
  for (const p of settings?.pipelines || []) for (const s of p.stages || []) if (s[3]) m.set(String(s[3]), s[0]);
  return m;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const me = await whoami(req.headers.get('Authorization'));
    if (!me) return json({ error: 'unauthorized' }, 401);
    if (!['owner', 'admin'].includes(me.role)) return json({ error: 'forbidden', message: 'Only owner or admin can import from HubSpot.' }, 403);
    const body = await req.json().catch(() => ({}));
    const HS_TOKEN = await tokenFor(me);
    const { rows, upsert, hs, batchRead, assoc, owners } = mk(me.cid, HS_TOKEN);
    // Los IDs de pipelines de HubSpot de abajo son de la empresa principal.
    const skipPipes = me.home ? SKIP_PIPES : new Set<string>(), pipeDiv: Record<string, string> = me.home ? PIPE_DIV : {};
    const done = (await rows('leads', '&id=like.hs-d-*', 'id')).length;
    if (body.action === 'status') return json({ configured: !!HS_TOKEN, imported: done });
    if (body.action !== 'import') return json({ error: 'bad_action' }, 400);
    if (!HS_TOKEN) return json({ error: 'not_configured', message: 'Add your HubSpot private app token in Settings → Integrations first.' }, 400);

    const [settings] = await rows('settings', '&id=eq.main');
    const stageKey = stageKeyMap(settings);
    const ownerName = await owners();
    const techs = await rows('techs');
    const techOf = (oid: string) => { const n = low(ownerName.get(oid)); return n ? (techs.find((t: Rec) => low(t.name) === n)?.id || '') : ''; };

    // Una página de deals.
    const props = ['dealname', 'amount', 'pipeline', 'dealstage', 'createdate', 'closedate', 'hs_lastmodifieddate', 'hubspot_owner_id', 'description', 'dealtype'];
    const page = await hs(`/crm/v3/objects/deals?limit=50&archived=false&properties=${props.join(',')}${body.after ? '&after=' + encodeURIComponent(body.after) : ''}`);
    const deals = (page.results || []).filter((d: Rec) => !skipPipes.has(String(d.properties.pipeline)));
    const ids = deals.map((d: Rec) => String(d.id));
    const [dc, dco, dn, dt] = await Promise.all([assoc('deals', 'contacts', ids), assoc('deals', 'companies', ids), assoc('deals', 'notes', ids), assoc('deals', 'tasks', ids)]);
    const cIds = [...new Set([...dc.values()].flat())], coIds = [...new Set(ids.filter((id) => !(dc.get(id) || []).length).flatMap((id) => dco.get(id) || []))];
    const nIds = [...new Set([...dn.values()].flatMap((x) => x.slice(0, 40)))], tIds = [...new Set([...dt.values()].flat())];
    const [contacts, companies, notes, tasks] = await Promise.all([
      batchRead('contacts', cIds, ['firstname', 'lastname', 'email', 'phone', 'mobilephone', 'address', 'city', 'state', 'zip', 'hs_language', 'createdate', 'hs_lead_status']),
      batchRead('companies', coIds, ['name', 'phone', 'address', 'city', 'state', 'zip', 'domain', 'createdate']),
      batchRead('notes', nIds, ['hs_note_body', 'hs_timestamp', 'hubspot_owner_id']),
      batchRead('tasks', tIds, ['hs_task_subject', 'hs_task_body', 'hs_timestamp', 'hs_task_status', 'hubspot_owner_id', 'hs_task_priority']),
    ]);
    const C = new Map(contacts.map((x: Rec) => [String(x.id), x.properties])), CO = new Map(companies.map((x: Rec) => [String(x.id), x.properties]));
    const N = new Map(notes.map((x: Rec) => [String(x.id), x.properties])), T = new Map(tasks.map((x: Rec) => [String(x.id), x.properties]));

    // Clientes existentes (para no duplicar por HubSpot ID, teléfono o correo).
    const customers: Rec[] = await rows('customers');
    const byHs = new Map(customers.filter((c) => c.hubspotId).map((c) => [String(c.hubspotId), c]));
    const byPhone = new Map(customers.filter((c) => digits(c.phone).length === 10).map((c) => [digits(c.phone), c]));
    const byEmail = new Map(customers.filter((c) => c.email).map((c) => [low(c.email), c]));
    const existingLeads = new Map((await rows('leads', '&id=like.hs-d-*')).map((l: Rec) => [l.id, l]));
    const writes: W[] = [];
    const touched = new Set<string>();
    const customerFor = (kind: 'c' | 'co', id: string, p: Rec) => {
      const key = kind + id;
      const name = kind === 'c' ? (`${p.firstname || ''} ${p.lastname || ''}`.trim() || p.email || 'HubSpot contact') : (p.name || 'HubSpot company');
      const phone = p.phone || p.mobilephone || '', email = low(p.email);
      let c = byHs.get(key) || (digits(phone).length === 10 && byPhone.get(digits(phone))) || (email && byEmail.get(email));
      if (!c) {
        c = { id: `hs-${kind}-${id}`, name, phone, email, address: p.address || '', city: p.city || '', state: p.state || 'MA', zip: p.zip || '', source: 'HubSpot', tags: [], createdAt: p.createdate || new Date().toISOString(), notes: '', property: {}, equipment: [], lang: low(p.hs_language).startsWith('es') ? 'es' : '', consent: { sms: true, email: true, call: true } };
        customers.push(c);
      }
      if (!c.hubspotId) c.hubspotId = key;
      if (!c.phone && phone) c.phone = phone; if (!c.email && email) c.email = email; if (!c.address && p.address) { c.address = p.address; c.city = c.city || p.city || ''; c.zip = c.zip || p.zip || ''; }
      byHs.set(key, c); if (digits(c.phone).length === 10) byPhone.set(digits(c.phone), c); if (c.email) byEmail.set(low(c.email), c);
      if (!touched.has(c.id)) { touched.add(c.id); writes.push({ coll: 'customers', id: c.id, data: c }); }
      return c;
    };

    let made = 0, updated = 0, taskN = 0;
    for (const d of deals) {
      const p = d.properties, did = String(d.id);
      const cid = (dc.get(did) || []).find((x) => C.has(x)), coid = (dco.get(did) || []).find((x) => CO.has(x));
      const cust = cid ? customerFor('c', cid, C.get(cid)!) : coid ? customerFor('co', coid, CO.get(coid)!) : customerFor('co', 'deal' + did, { name: p.dealname || 'HubSpot deal' });
      const pipeKey = (me.home && PIPE_KEY[String(p.pipeline)]) || 'hs_' + p.pipeline, stage = stageKey.get(String(p.dealstage)) || 'hs_' + p.dealstage;
      const history = (dn.get(did) || []).map((nid) => N.get(nid)).filter(Boolean).map((n: Rec) => ({ ts: n.hs_timestamp, by: ownerName.get(String(n.hubspot_owner_id)) || 'HubSpot', text: strip(n.hs_note_body).slice(0, 4000) })).filter((h) => h.text)
        .sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
      const id = 'hs-d-' + did, prev = existingLeads.get(id) as Rec | undefined;
      const lead: Rec = {
        ...(prev || {}), id, customerId: cust.id, division: pipeDiv[String(p.pipeline)] ?? 'solar', title: p.dealname || 'HubSpot deal', value: Number(p.amount) || 0,
        pipeline: pipeKey, stage, stageAt: p.hs_lastmodifieddate || p.createdate, createdAt: p.createdate, closeDate: ymd(p.closedate), owner: techOf(String(p.hubspot_owner_id)),
        ownerName: ownerName.get(String(p.hubspot_owner_id)) || '', source: 'HubSpot', via: 'hubspot', hubspotId: did, wfFired: true,
        notes: strip(p.description), history: [...history, { ts: new Date().toISOString(), by: 'HubSpot import', text: `Imported from HubSpot (${p.dealtype || 'deal'})` }, ...((prev?.history || []).filter((h: Rec) => h.by !== 'HubSpot import' && !history.some((x) => x.ts === h.ts && x.text === h.text)))].slice(0, 120),
      };
      // Si alguien movió el lead en Tasquill después de importarlo, se respeta su etapa.
      if (prev && prev.importedStage && prev.stage !== prev.importedStage) lead.stage = prev.stage;
      lead.importedStage = stage;
      prev ? updated++ : made++;
      writes.push({ coll: 'leads', id, data: lead });
      for (const tid of dt.get(did) || []) {
        const t = T.get(tid); if (!t || t.hs_task_status === 'COMPLETED') continue;
        writes.push({ coll: 'tasks', id: 'hs-t-' + tid, data: { id: 'hs-t-' + tid, title: t.hs_task_subject || 'HubSpot task', notes: [strip(t.hs_task_body), ownerName.get(String(t.hubspot_owner_id)) && 'HubSpot owner: ' + ownerName.get(String(t.hubspot_owner_id))].filter(Boolean).join('\n'), due: ymd(t.hs_timestamp), assignee: techOf(String(t.hubspot_owner_id)), done: false, customerId: cust.id, link: { kind: 'lead', id }, wf: 'HubSpot', createdAt: t.hs_timestamp || new Date().toISOString(), hubspotId: tid } });
        taskN++;
      }
    }
    await upsert(writes);
    const next = page.paging?.next?.after || null;
    if (!next) {
      const rid = 'hs-import-' + Date.now();
      await upsert([{ coll: 'runs', id: rid, data: { id: rid, kind: 'hubspot.import', system: 'HubSpot', ts: new Date().toISOString(), status: 'ok', detail: `HubSpot import finished · ${done + made} deals in Tasquill` } }]);
    }
    return json({ ok: true, next, deals: deals.length, made, updated, customers: touched.size, tasks: taskN });
  } catch (e) {
    return json({ error: 'failed', message: String((e as Error).message || e) }, 500);
  }
});
