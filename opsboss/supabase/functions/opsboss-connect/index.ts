// Tasquill — conexiones personales con un clic: Google Drive, Gmail y Outlook.
// POST (sesión de Tasquill):
//   { action: 'status' }                         → estado de cada proveedor para quien llama
//   { action: 'connect', provider, ret? }        → URL de autorización (Google o Microsoft)
//   { action: 'disconnect', provider }           → revoca (Google) y borra los tokens
//   { action: 'send_email', to, subject, text, customerId? } → envía desde el Gmail u Outlook de la persona
//   { action: 'drive_upload', jobId }            → copia las fotos del proyecto a su Google Drive (carpeta Tasquill / proyecto)
// GET ?code=…&state=…  → regreso del proveedor; guarda los tokens cifrados y vuelve a la página de Integraciones.
// Secretos: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (Drive y Gmail), MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET (Outlook),
// TOKEN_ENC_KEY opcional (si no está, la llave de cifrado se deriva de la service role key).
// Los tokens se guardan cifrados (AES-256-GCM) en opsboss_integrations, que solo lee el service role.

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const SB_ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const G_ID = Deno.env.get('GOOGLE_CLIENT_ID') ?? '';
const G_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '';
const M_ID = Deno.env.get('MICROSOFT_CLIENT_ID') ?? '';
const M_SECRET = Deno.env.get('MICROSOFT_CLIENT_SECRET') ?? '';
const APP_URL = Deno.env.get('APP_URL') ?? 'https://tasquill.com/';
const REDIRECT = `${SB_URL}/functions/v1/opsboss-connect`;
const RETURN_TO = ['integrations', 'settings', 'home'];
const H = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, 'Content-Type': 'application/json' };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Rec = Record<string, any>;

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth', GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const MS_AUTH = 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', MS_TOKEN = 'https://login.microsoftonline.com/common/oauth2/v2.0/token';
const PROVIDERS: Record<string, { kind: 'google' | 'microsoft'; scopes: string[] }> = {
  gdrive: { kind: 'google', scopes: ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'] },
  gmail: { kind: 'google', scopes: ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send'] },
  outlook: { kind: 'microsoft', scopes: ['openid', 'email', 'offline_access', 'User.Read', 'Mail.Send'] },
};
const configured = (p: string) => PROVIDERS[p].kind === 'google' ? !!(G_ID && G_SECRET) : !!(M_ID && M_SECRET);

// ── Cifrado de tokens (AES-256-GCM, llave derivada con HKDF)
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let _key: CryptoKey | null = null;
async function encKey() {
  if (_key) return _key;
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(Deno.env.get('TOKEN_ENC_KEY') || SB_SERVICE), 'HKDF', false, ['deriveKey']);
  _key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('tasquill-tokens-v1'), info: new TextEncoder().encode('oauth') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return _key;
}
async function seal(o: Rec) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await encKey(), new TextEncoder().encode(JSON.stringify(o)))); return `v1:${b64(iv)}:${b64(ct)}`; }
async function unseal(s: string): Promise<Rec> { const [, iv, ct] = String(s).split(':'); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await encKey(), unb64(ct)))); }
const SECRET_FIELDS = ['refresh', 'access', 'accessExp'];

async function me(auth: string | null) {
  if (!auth?.startsWith('Bearer ')) return null;
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_ANON, Authorization: auth } });
  if (!u.ok) return null;
  const user = await u.json();
  const r = await fetch(`${SB_URL}/rest/v1/rpc/opsboss_my_access`, { method: 'POST', headers: { apikey: SB_ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
  const a = r.ok ? await r.json() : null;
  return a?.role && a?.company?.id ? { id: user.id as string, email: String(user.email || '').toLowerCase(), role: a.role as string, co: a.company.id as string, auth } : null;
}
const keyOf = (p: string, uid: string) => `conn:${p}:${uid}`;
async function cfgGet(co: string, p: string, uid: string): Promise<Rec | null> {
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_integrations?company_id=eq.${co}&key=eq.${encodeURIComponent(keyOf(p, uid))}&select=value`, { headers: H });
  const [row] = r.ok ? await r.json() : [];
  if (!row?.value) return null;
  const v = { ...row.value }; if (v.secret) { try { Object.assign(v, await unseal(v.secret)); } catch { return { ...v, broken: true }; } delete v.secret; }
  return v;
}
async function cfgSet(co: string, p: string, uid: string, v: Rec | null) {
  if (!v) { await fetch(`${SB_URL}/rest/v1/opsboss_integrations?company_id=eq.${co}&key=eq.${encodeURIComponent(keyOf(p, uid))}`, { method: 'DELETE', headers: H }); return; }
  const pub: Rec = {}, sec: Rec = {};
  for (const [k, x] of Object.entries(v)) { if (k === 'broken') continue; (SECRET_FIELDS.includes(k) ? sec : pub)[k] = x; }
  pub.secret = await seal(sec);
  const r = await fetch(`${SB_URL}/rest/v1/opsboss_integrations?on_conflict=company_id,key`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([{ company_id: co, key: keyOf(p, uid), value: pub, updated_at: new Date().toISOString() }]) });
  if (!r.ok) throw new Error('db ' + r.status);
}
async function sign(s: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(SB_SERVICE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function tokenCall(p: string, body: Record<string, string>) {
  const ms = PROVIDERS[p].kind === 'microsoft';
  const r = await fetch(ms ? MS_TOKEN : GOOGLE_TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: ms ? M_ID : G_ID, client_secret: ms ? M_SECRET : G_SECRET, ...(ms ? { scope: PROVIDERS[p].scopes.join(' ') } : {}), ...body }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${ms ? 'Microsoft' : 'Google'} token: ${d.error_description || d.error || r.status}`);
  return d;
}
async function access(co: string, p: string, uid: string, c: Rec) {
  if (c.access && Date.now() < (c.accessExp || 0) - 60_000) return c.access as string;
  if (!c.refresh) throw new Error('not_connected');
  const t = await tokenCall(p, { grant_type: 'refresh_token', refresh_token: c.refresh });
  c.access = t.access_token; c.accessExp = Date.now() + t.expires_in * 1000; if (t.refresh_token) c.refresh = t.refresh_token;
  await cfgSet(co, p, uid, c);
  return c.access as string;
}
const jwtBody = (t: string) => { try { return JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; } };
const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/i;
const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hdr = (s: string) => /[^\x20-\x7e]/.test(s) ? `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=` : s;
async function logRun(co: string, run: Rec) {
  await fetch(`${SB_URL}/rest/v1/opsboss_records?on_conflict=company_id,coll,id`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([{ company_id: co, coll: 'runs', id: run.id, data: run }]) }).catch(() => {});
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  try {
    // ── Regreso de Google / Microsoft
    if (req.method === 'GET') {
      const [p, uid, ts, ret0, sig] = String(url.searchParams.get('state') || '').split('.');
      const ret = RETURN_TO.includes(ret0) ? ret0 : 'integrations';
      const back = (s: string) => Response.redirect(`${APP_URL}#/${ret}?conn=${encodeURIComponent((PROVIDERS[p] ? p : 'x') + ':' + s)}`, 302);
      if (url.searchParams.get('error')) return back(url.searchParams.get('error')!.slice(0, 60));
      if (!PROVIDERS[p] || !uid || !sig || sig !== await sign([p, uid, ts, ret0].join('.')) || Date.now() - Number(ts) > 15 * 60_000) return back('invalid_state');
      const t = await tokenCall(p, { grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: REDIRECT });
      const info = jwtBody(t.id_token || '');
      const mr = await fetch(`${SB_URL}/rest/v1/opsboss_members?user_id=eq.${uid}&select=company_id`, { headers: H });
      const [mem] = mr.ok ? await mr.json() : [];
      if (!mem) return back('invalid_state');
      const prev = (await cfgGet(mem.company_id, p, uid)) || {};
      await cfgSet(mem.company_id, p, uid, { ...prev, broken: undefined, refresh: t.refresh_token || prev.refresh, access: t.access_token, accessExp: Date.now() + t.expires_in * 1000, email: String(info.email || info.preferred_username || '').toLowerCase(), connectedAt: new Date().toISOString() });
      return back('connected');
    }

    const who = await me(req.headers.get('Authorization'));
    if (!who) return json({ error: 'unauthorized' }, 401);
    const body = await req.json().catch(() => ({}));
    const co = who.co, action = String(body.action || '');

    if (action === 'status') {
      const out: Rec = {};
      for (const p of Object.keys(PROVIDERS)) {
        const c = await cfgGet(co, p, who.id);
        out[p] = { configured: configured(p), connected: !!(c?.refresh && !c.broken), email: c?.email || '', connectedAt: c?.connectedAt || '', ...(p === 'gdrive' && c?.folderId ? { folderUrl: `https://drive.google.com/drive/folders/${c.folderId}` } : {}), ...(c?.lastError ? { lastError: c.lastError } : {}) };
      }
      return json({ providers: out, redirectUri: REDIRECT });
    }

    const p = String(body.provider || (action === 'drive_upload' ? 'gdrive' : ''));
    if (action === 'send_email') {
      // Elige el buzón conectado: el que pidieron, o Gmail, o Outlook.
      const order = [String(body.via || ''), 'gmail', 'outlook'].filter((x) => x === 'gmail' || x === 'outlook');
      let via = '', c: Rec | null = null;
      for (const x of order) { c = await cfgGet(co, x, who.id); if (c?.refresh && !c.broken) { via = x; break; } }
      if (!via || !c) return json({ error: 'not_connected', message: 'Connect Gmail or Outlook in Integrations first.' }, 400);
      const to = String(body.to || '').trim(), subject = String(body.subject || '').trim().slice(0, 200), text = String(body.text || '').slice(0, 20000);
      if (!EMAIL_RE.test(to)) return json({ error: 'bad_request', message: 'That email address doesn’t look right.' }, 400);
      if (!subject || !text.trim()) return json({ error: 'bad_request', message: 'Write a subject and a message.' }, 400);
      // Límite: 60 correos por persona por hora.
      const since = new Date(Date.now() - 3600_000).toISOString();
      const rr = await fetch(`${SB_URL}/rest/v1/opsboss_records?company_id=eq.${co}&coll=eq.runs&data->>kind=eq.email.send&data->>by=eq.${encodeURIComponent(who.email)}&data->>ts=gte.${since}&select=id`, { headers: H });
      if (rr.ok && (await rr.json()).length >= 60) return json({ error: 'rate_limited', message: 'Email limit reached for this hour.' }, 429);
      const tok = await access(co, via, who.id, c);
      let r: Response;
      if (via === 'gmail') {
        const raw = [`To: ${to}`, `Subject: ${hdr(subject)}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit', '', text].join('\r\n');
        r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: b64url(raw) }) });
      } else {
        r = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { subject, body: { contentType: 'Text', content: text }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: true }) });
      }
      const run: Rec = { id: 'em-' + crypto.randomUUID().slice(0, 12), kind: 'email.send', system: via === 'gmail' ? 'Gmail' : 'Outlook', ts: new Date().toISOString(), by: who.email, status: r.ok ? 'ok' : 'error', attempts: 1, detail: `To ${to.replace(/^(.).*@/, '$1…@')} · ${subject.slice(0, 60)}` };
      if (!r.ok) { const e = await r.json().catch(() => ({})); run.detail += ` · ${r.status} ${e?.error?.message || ''}`.slice(0, 200); await logRun(co, run); return json({ error: 'send_failed', message: `${run.system} didn’t send it (${r.status}). Try reconnecting in Integrations.` }, 502); }
      await logRun(co, run);
      return json({ ok: true, via, from: c.email || '' });
    }

    if (!PROVIDERS[p]) return json({ error: 'unknown_provider' }, 400);
    if (action === 'disconnect') {
      const c = await cfgGet(co, p, who.id);
      if (c?.refresh && PROVIDERS[p].kind === 'google') await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(c.refresh), { method: 'POST' }).catch(() => {});
      await cfgSet(co, p, who.id, null);
      return json({ ok: true });
    }
    if (!configured(p)) return json({ error: 'not_configured', message: PROVIDERS[p].kind === 'google' ? 'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Supabase → Edge Functions → Secrets.' : 'Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Supabase → Edge Functions → Secrets.' }, 400);

    if (action === 'connect') {
      const ret = RETURN_TO.includes(String(body.ret || '')) ? String(body.ret) : 'integrations';
      const ts = String(Date.now()), state = [p, who.id, ts, ret, await sign([p, who.id, ts, ret].join('.'))].join('.');
      const ms = PROVIDERS[p].kind === 'microsoft';
      const q = new URLSearchParams({ client_id: ms ? M_ID : G_ID, redirect_uri: REDIRECT, response_type: 'code', scope: PROVIDERS[p].scopes.join(' '), login_hint: who.email, state, ...(ms ? { prompt: 'select_account', response_mode: 'query' } : { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' }) });
      return json({ url: (ms ? MS_AUTH : GOOGLE_AUTH) + '?' + q });
    }

    if (action === 'drive_upload') {
      const c = await cfgGet(co, 'gdrive', who.id);
      if (!c?.refresh || c.broken) return json({ error: 'not_connected', message: 'Connect Google Drive in Integrations first.' }, 400);
      // El proyecto se lee con la sesión de la persona: solo puede copiar lo que ya puede ver.
      const jr = await fetch(`${SB_URL}/rest/v1/opsboss_records?company_id=eq.${co}&coll=eq.jobs&id=eq.${encodeURIComponent(String(body.jobId || ''))}&select=data`, { headers: { apikey: SB_ANON, Authorization: who.auth } });
      const [jrow] = jr.ok ? await jr.json() : [];
      if (!jrow) return json({ error: 'not_found' }, 404);
      const job = jrow.data as Rec;
      const [cust] = await fetch(`${SB_URL}/rest/v1/opsboss_records?company_id=eq.${co}&coll=eq.customers&id=eq.${encodeURIComponent(job.customerId || '')}&select=data`, { headers: { apikey: SB_ANON, Authorization: who.auth } }).then((r) => r.ok ? r.json() : []);
      const tok = await access(co, 'gdrive', who.id, c);
      const g = async (method: string, path: string, b?: BodyInit, ct = 'application/json') => { const r = await fetch('https://www.googleapis.com' + path, { method, headers: { Authorization: `Bearer ${tok}`, ...(b ? { 'Content-Type': ct } : {}) }, body: b }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`Google Drive ${r.status}: ${d?.error?.message || ''}`); return d; };
      const folder = async (name: string, parent?: string) => (await g('POST', '/drive/v3/files?fields=id', JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parent ? { parents: [parent] } : {}) }))).id as string;
      const exists = async (id?: string) => { if (!id) return false; try { const f = await g('GET', `/drive/v3/files/${id}?fields=id,trashed`); return !f.trashed; } catch { return false; } };
      if (!(await exists(c.folderId))) { c.folderId = await folder('Tasquill'); c.jobs = {}; }
      c.jobs = c.jobs || {};
      let jf = c.jobs[job.id] as Rec | undefined;
      if (!jf || !(await exists(jf.id))) { jf = { id: await folder(`${job.number || 'Project'} · ${cust?.data?.name || ''}`.trim(), c.folderId), files: [] }; c.jobs[job.id] = jf; }
      const [coRow] = await fetch(`${SB_URL}/rest/v1/opsboss_companies?id=eq.${co}&select=is_home`, { headers: H }).then((r) => r.ok ? r.json() : []);
      const prefix = coRow?.is_home ? 'jobs/' : `${co}/`, shots = (job.reqPhotos || []).filter((s: Rec) => s.path && !s.pending && String(s.path).startsWith(prefix) && !jf!.files.includes(s.id + ':' + s.path)).slice(0, 40);
      let n = 0;
      for (const s of shots) {
        const f = await fetch(`${SB_URL}/storage/v1/object/opsboss-photos/${s.path.split('/').map(encodeURIComponent).join('/')}`, { headers: { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}` } });
        if (!f.ok) continue;
        const bnd = 'tq' + crypto.randomUUID().replace(/-/g, ''), meta = JSON.stringify({ name: `${String(s.label || 'Photo').slice(0, 80)} — ${String(s.takenAt || '').slice(0, 10)}.jpg`, parents: [jf.id] });
        const img = new Uint8Array(await f.arrayBuffer()), enc = new TextEncoder();
        const head = enc.encode(`--${bnd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${bnd}\r\nContent-Type: image/jpeg\r\n\r\n`), tail = enc.encode(`\r\n--${bnd}--`);
        const all = new Uint8Array(head.length + img.length + tail.length); all.set(head); all.set(img, head.length); all.set(tail, head.length + img.length);
        await g('POST', '/upload/drive/v3/files?uploadType=multipart&fields=id', all, `multipart/related; boundary=${bnd}`);
        jf.files.push(s.id + ':' + s.path); n++;
      }
      const remaining = (job.reqPhotos || []).filter((s: Rec) => s.path && !s.pending && String(s.path).startsWith(prefix) && !jf!.files.includes(s.id + ':' + s.path)).length;
      await cfgSet(co, 'gdrive', who.id, c);
      await logRun(co, { id: 'dr-' + crypto.randomUUID().slice(0, 12), kind: 'drive.upload', system: 'Google Drive', ts: new Date().toISOString(), by: who.email, status: 'ok', attempts: 1, detail: `${job.number}: ${n} photo${n === 1 ? '' : 's'} copied` });
      return json({ ok: true, uploaded: n, remaining, folderUrl: `https://drive.google.com/drive/folders/${jf.id}` });
    }
    return json({ error: 'unknown_action' }, 400);
  } catch (e) {
    return json({ error: 'server', message: (e as Error).message.slice(0, 300) }, 500);
  }
});
