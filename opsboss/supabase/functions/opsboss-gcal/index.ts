// Tasquill — Google Calendar por persona.
// POST (sesión de Tasquill):
//   { action: 'status' }      → ¿configurado? ¿conectado? (y, para owner/admin/ops/office, quién del equipo está conectado)
//   { action: 'connect' }     → URL de autorización de Google para la persona que llama
//   { action: 'disconnect' }  → revoca y borra sus tokens
//   { action: 'sync' }        → copia a cada calendario conectado los proyectos agendados y las citas asignadas a esa
//                               persona (de 7 días atrás a 120 adelante): crea, actualiza o borra eventos. Idempotente.
//   { action: 'busy', from, to } → horas ocupadas en Google de cada persona conectada (sin contar los eventos de Tasquill)
// GET ?code=…&state=…  → regreso de Google; guarda el token y vuelve a la página donde la persona hizo clic en Connect.
// Secretos: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET; APP_URL opcional. Tokens cifrados en opsboss_integrations (key "gcal:<userId>"),
// que solo lee el service role. La persona se vincula a su ficha de equipo por correo (Team → Login email).

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const SB_ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const CID = Deno.env.get('GOOGLE_CLIENT_ID') ?? '';
const CSECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '';
const APP_URL = Deno.env.get('APP_URL') ?? 'https://tasquill.com/';
const REDIRECT = `${SB_URL}/functions/v1/opsboss-gcal`;
const TZ = 'America/New_York';
const RETURN_TO = ['settings', 'schedule', 'setup', 'home', 'mydocs', 'integrations'];
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.freebusy'];
const H = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, 'Content-Type': 'application/json' };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Rec = Record<string, any>;
// Tokens cifrados (AES-256-GCM, llave derivada con HKDF de TOKEN_ENC_KEY o de la service role key).
const _b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const _unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let _encKey: CryptoKey | null = null;
async function encKey() {
  if (_encKey) return _encKey;
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(Deno.env.get('TOKEN_ENC_KEY') || SB_SERVICE), 'HKDF', false, ['deriveKey']);
  _encKey = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('tasquill-tokens-v1'), info: new TextEncoder().encode('oauth') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return _encKey;
}
const SECRET_FIELDS = ['refresh', 'access', 'accessExp'];
async function sealCfg(v: Rec): Promise<Rec> {
  const pub: Rec = {}, sec: Rec = {};
  for (const [k, x] of Object.entries(v)) (SECRET_FIELDS.includes(k) ? sec : pub)[k] = x;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  pub.secret = `v1:${_b64(iv)}:${_b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await encKey(), new TextEncoder().encode(JSON.stringify(sec)))))}`;
  return pub;
}
async function openCfg(v: Rec | null): Promise<Rec | null> {
  if (!v || !v.secret) return v;
  const out = { ...v }; delete out.secret;
  try { const [, iv, ct] = String(v.secret).split(':'); Object.assign(out, JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: _unb64(iv) }, await encKey(), _unb64(ct))))); } catch { /* llave cambió: hay que reconectar */ }
  return out;
}

async function me(auth: string | null): Promise<{ id: string; email: string; role: string; co: string } | null> {
  if (!auth?.startsWith('Bearer ')) return null;
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_ANON, Authorization: auth } });
  if (!u.ok) return null;
  const user = await u.json();
  const r = await fetch(`${SB_URL}/rest/v1/rpc/opsboss_my_access`, { method: 'POST', headers: { apikey: SB_ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
  const a = r.ok ? await r.json() : null;
  return a?.role && a?.company?.id ? { id: user.id, email: String(user.email || '').toLowerCase(), role: a.role, co: a.company.id } : null;
}
// Todo queda dentro de la empresa (co) de la persona.
async function cfgList(co: string): Promise<Rec[]> {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_integrations?company_id=eq.${co}&key=like.gcal:*&select=key,value`, { headers: H });
  const list: Rec[] = r.ok ? await r.json() : [];
  return Promise.all(list.map(async (x) => ({ ...x, value: await openCfg(x.value) })));
}
async function cfgGet(co: string, uid: string): Promise<Rec | null> {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_integrations?company_id=eq.${co}&key=eq.gcal:${uid}&select=value`, { headers: H });
  const [row] = r.ok ? await r.json() : [];
  return openCfg(row?.value ?? null);
}
async function cfgSet(co: string, uid: string, v: Rec | null) {
  if (!v) { await fetch(`${SB_URL}/rest/v1/opsboss_integrations?company_id=eq.${co}&key=eq.gcal:${uid}`, { method: 'DELETE', headers: H }); return; }
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_integrations?on_conflict=company_id,key`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([{ company_id: co, key: 'gcal:' + uid, value: await sealCfg(v), updated_at: new Date().toISOString() }]) });
  if (!r.ok) throw new Error('db ' + r.status);
}
async function rows(co: string, coll: string, filter = '') {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_records?company_id=eq.${co}&coll=eq.${coll}${filter}&select=data`, { headers: H });
  return r.ok ? (await r.json()).map((x: Rec) => x.data) : [];
}
// Estado firmado para el regreso de Google (evita que alguien conecte un calendario a otra persona).
async function sign(s: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(SB_SERVICE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function token(body: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: CID, client_secret: CSECRET, ...body }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Google token: ' + (d.error_description || d.error || r.status));
  return d;
}
async function access(co: string, uid: string, c: Rec) {
  if (c.access && Date.now() < (c.accessExp || 0) - 60_000) return c.access;
  if (!c.refresh) throw new Error('not_connected');
  const t = await token({ grant_type: 'refresh_token', refresh_token: c.refresh });
  c.access = t.access_token; c.accessExp = Date.now() + t.expires_in * 1000;
  await cfgSet(co, uid, c);
  return c.access;
}
async function g(co: string, uid: string, c: Rec, method: string, path: string, body?: unknown) {
  const r = await fetch('https://www.googleapis.com/calendar/v3' + path, { method, headers: { Authorization: `Bearer ${await access(co, uid, c)}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 204 || (method === 'DELETE' && (r.status === 404 || r.status === 410))) return {};
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Google ${r.status}: ${d?.error?.message || ''}`), { status: r.status });
  return d;
}
const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });
async function hash(o: unknown) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(o))); return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join(''); }

// Eventos que debe tener el calendario de una persona.
function wanted(techId: string, jobs: Rec[], appts: Rec[], customers: Map<string, Rec>, company: string) {
  const from = Date.now() - 7 * 864e5, to = Date.now() + 120 * 864e5, out: Record<string, Rec> = {};
  for (const j of jobs) {
    if (!j.start || j.status === 'cancelled' || j.status === 'unscheduled' || !(j.techIds || []).includes(techId)) continue;
    const s = new Date(j.start), t = s.getTime(); if (isNaN(t) || t < from || t > to) continue;
    const c = customers.get(j.customerId) || {}, hrs = Math.max(0.5, Number(j.duration) || 2);
    const where = [c.address, c.city, c.zip].filter(Boolean).join(', ');
    const ev: Rec = { summary: `${j.number || ''} · ${c.name || ''} — ${j.title || 'Project'}`.replace(/^ · /, ''), location: where,
      description: [`${company} project${j.status === 'completed' ? ' (completed)' : ''}`, c.phone && `Customer phone: ${c.phone}`, (j.techIds || []).length > 1 && `Crew: ${(j.techIds || []).length} people`, `Open in Tasquill: ${APP_URL}#/wo/${j.id}`].filter(Boolean).join('\n'),
      extendedProperties: { private: { opsboss: 'job:' + j.id } }, reminders: { useDefault: true } };
    if (hrs <= 10) { ev.start = { dateTime: s.toISOString(), timeZone: TZ }; ev.end = { dateTime: new Date(t + hrs * 36e5).toISOString(), timeZone: TZ }; }
    else { const days = Math.ceil(hrs / 8); ev.start = { date: ymd(s) }; ev.end = { date: ymd(new Date(t + days * 864e5)) }; }
    out['job:' + j.id] = ev;
  }
  for (const a of appts) {
    if (!a.start || a.status === 'cancelled' || (a.assignee !== techId && a.techId !== techId)) continue;
    const s = new Date(a.start), t = s.getTime(); if (isNaN(t) || t < from || t > to) continue;
    const c = customers.get(a.customerId) || {};
    out['appt:' + a.id] = { summary: `Visit · ${c.name || a.title || 'Customer'}`, location: [c.address, c.city].filter(Boolean).join(', '),
      description: [a.title, c.phone && `Customer phone: ${c.phone}`].filter(Boolean).join('\n'),
      start: { dateTime: s.toISOString(), timeZone: TZ }, end: { dateTime: (a.end ? new Date(a.end) : new Date(t + 36e5)).toISOString(), timeZone: TZ },
      extendedProperties: { private: { opsboss: 'appt:' + a.id } }, reminders: { useDefault: true } };
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  try {
    // Regreso de Google
    if (req.method === 'GET') {
      // state = uid.ts.ret.sig — ret is the page the person clicked "Connect" on, so they land back there.
      const [uid, ts, ret0, sig] = String(url.searchParams.get('state') || '').split('.');
      const ret = RETURN_TO.includes(ret0) ? ret0 : 'settings';
      const back = (s: string) => Response.redirect(`${APP_URL}#/${ret}?gcal=${encodeURIComponent(s)}`, 302);
      if (url.searchParams.get('error')) return back(url.searchParams.get('error')!);
      if (!uid || !sig || sig !== await sign(uid + '.' + ts + '.' + ret0) || Date.now() - Number(ts) > 15 * 60_000) return back('invalid_state');
      const t = await token({ grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: REDIRECT });
      const info = JSON.parse(atob(String(t.id_token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/') || 'e30='));
      const mr = await fetch(`${SB_URL}/rest/v1/opsboss_members?user_id=eq.${uid}&select=company_id`, { headers: H });
      const [mem] = mr.ok ? await mr.json() : [];
      if (!mem) return back('invalid_state');
      const co = mem.company_id as string;
      const prev = (await cfgGet(co, uid)) || {};
      await cfgSet(co, uid, { ...prev, refresh: t.refresh_token || prev.refresh, access: t.access_token, accessExp: Date.now() + t.expires_in * 1000, googleEmail: info.email || '', connectedAt: new Date().toISOString(), map: prev.map || {} });
      return back('connected');
    }
    const who = await me(req.headers.get('Authorization'));
    if (!who) return json({ error: 'unauthorized' }, 401);
    const body = await req.json().catch(() => ({}));
    const co = who.co;
    const configured = !!(CID && CSECRET);

    if (body.action === 'status') {
      const mine = await cfgGet(co, who.id);
      const emails = [who.email, String(mine?.googleEmail || '').toLowerCase()].filter(Boolean);
      const linked = (await rows(co, 'techs')).some((t: Rec) => emails.includes(String(t.email || '').toLowerCase()));
      const out: Rec = { configured, connected: !!mine?.refresh, linked, googleEmail: mine?.googleEmail || '', lastSync: mine?.lastSync || '', lastError: mine?.lastError || '' };
      if (['owner', 'admin', 'ops', 'ops_manager', 'office', 'scheduler'].includes(who.role)) {
        const mem = await fetch(`${SB_URL}/rest/v1/opsboss_members?company_id=eq.${co}&select=user_id,email,name`, { headers: H }).then((r) => r.json());
        const conn = new Map((await cfgList(co)).map((x: Rec) => [x.key.slice(5), x.value]));
        out.team = mem.map((m: Rec) => ({ email: m.email, name: m.name, connected: !!conn.get(m.user_id)?.refresh, lastSync: conn.get(m.user_id)?.lastSync || '' }));
      }
      return json(out);
    }
    if (!configured) return json({ error: 'not_configured', message: 'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Supabase → Edge Functions → Secrets.' }, 400);

    if (body.action === 'connect') {
      const ret = RETURN_TO.includes(String(body.ret || '')) ? String(body.ret) : 'settings';
      const ts = String(Date.now()), state = `${who.id}.${ts}.${ret}.${await sign(who.id + '.' + ts + '.' + ret)}`;
      const q = new URLSearchParams({ client_id: CID, redirect_uri: REDIRECT, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', login_hint: who.email, state });
      return json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?' + q });
    }
    if (body.action === 'disconnect') {
      const c = await cfgGet(co, who.id);
      if (c?.refresh) await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(c.refresh), { method: 'POST' }).catch(() => {});
      await cfgSet(co, who.id, null);
      return json({ ok: true });
    }

    // Personas conectadas con su ficha de equipo.
    const list = await cfgList(co);
    const members: Rec[] = await fetch(`${SB_URL}/rest/v1/opsboss_members?company_id=eq.${co}&select=user_id,email`, { headers: H }).then((r) => r.json());
    const techs = await rows(co, 'techs');
    const people = list.filter((x: Rec) => x.value?.refresh).map((x: Rec) => {
      const uid = x.key.slice(5), m = members.find((y) => y.user_id === uid), ge = String(x.value?.googleEmail || '').toLowerCase(),
        t = techs.find((y: Rec) => { const e = String(y.email || '').toLowerCase(); return !!e && ((m && e === String(m.email || '').toLowerCase()) || e === ge); });
      return { uid, c: x.value as Rec, techId: t?.id || '', name: t?.name || m?.email || '' };
    }).filter((p) => p.techId);

    if (body.action === 'busy') {
      const from = new Date(body.from || Date.now()), to = new Date(body.to || Date.now() + 7 * 864e5), out: Record<string, Rec[]> = {};
      for (const p of people) {
        try {
          const fb = await g(co, p.uid, p.c, 'POST', '/freeBusy', { timeMin: from.toISOString(), timeMax: to.toISOString(), timeZone: TZ, items: [{ id: 'primary' }] });
          const ours = new Set(Object.values(p.c.map || {}).map((e: Rec) => e.start + '|' + e.end));
          out[p.techId] = (fb.calendars?.primary?.busy || []).filter((b: Rec) => !ours.has(b.start + '|' + b.end));
        } catch { /* una cuenta con error no frena a las demás */ }
      }
      return json({ busy: out });
    }

    if (body.action === 'sync') {
      const [jobs, appts, custs, settings] = await Promise.all([rows(co, 'jobs'), rows(co, 'appts'), rows(co, 'customers'), rows(co, 'settings', '&id=eq.main')]);
      const customers = new Map(custs.map((c: Rec) => [c.id, c])), company = settings[0]?.company || 'Tasquill';
      const report: Rec[] = [];
      for (const p of people) {
        let made = 0, changed = 0, removed = 0;
        try {
          const want = wanted(p.techId, jobs, appts, customers, company), map: Rec = p.c.map || {};
          for (const [k, ev] of Object.entries(want)) {
            const h = await hash(ev), cur = map[k];
            if (cur && cur.hash === h) continue;
            let res: Rec;
            if (cur?.id) {
              try { res = await g(co, p.uid, p.c, 'PUT', `/calendars/primary/events/${encodeURIComponent(cur.id)}`, ev); changed++; }
              catch (e) { if ((e as Rec).status !== 404 && (e as Rec).status !== 410) throw e; res = await g(co, p.uid, p.c, 'POST', '/calendars/primary/events', ev); made++; }
            } else {
              // Otra sincronización pudo crearlo: se busca por la marca de Tasquill antes de crear uno nuevo.
              const found = await g(co, p.uid, p.c, 'GET', `/calendars/primary/events?privateExtendedProperty=${encodeURIComponent('opsboss=' + k)}&maxResults=1&showDeleted=false`);
              const ex = (found.items || [])[0];
              if (ex) { res = await g(co, p.uid, p.c, 'PUT', `/calendars/primary/events/${encodeURIComponent(ex.id)}`, ev); changed++; }
              else { res = await g(co, p.uid, p.c, 'POST', '/calendars/primary/events', ev); made++; }
            }
            map[k] = { id: res.id, hash: h, start: res.start?.dateTime ? new Date(res.start.dateTime).toISOString().replace('.000Z', 'Z') : '', end: res.end?.dateTime ? new Date(res.end.dateTime).toISOString().replace('.000Z', 'Z') : '' };
          }
          for (const k of Object.keys(map)) if (!want[k]) { await g(co, p.uid, p.c, 'DELETE', `/calendars/primary/events/${encodeURIComponent(map[k].id)}`); delete map[k]; removed++; }
          const fresh = (await cfgGet(co, p.uid)) || p.c;
          await cfgSet(co, p.uid, { ...fresh, map, lastSync: new Date().toISOString(), lastError: '' });
          report.push({ name: p.name, made, changed, removed });
        } catch (e) {
          const fresh = (await cfgGet(co, p.uid)) || p.c;
          await cfgSet(co, p.uid, { ...fresh, lastError: String((e as Error).message || e).slice(0, 300) });
          report.push({ name: p.name, error: String((e as Error).message || e) });
        }
      }
      return json({ ok: true, people: report });
    }
    return json({ error: 'bad_action' }, 400);
  } catch (e) {
    return json({ error: 'failed', message: String((e as Error).message || e) }, 500);
  }
});
