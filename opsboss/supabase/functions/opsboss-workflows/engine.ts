// Workflow engine (server). Mirrors app.js — see index.ts for how it runs.
const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const GHL = 'https://services.leadconnectorhq.com';
const RESEND = Deno.env.get('RESEND_API_KEY') ?? '';
const DAY = 864e5;
const H = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, 'Content-Type': 'application/json' };
export class NeedsApp extends Error {}
type Rec = Record<string, any>;
const num = (x: unknown) => { const n = parseFloat(String(x ?? '').replace(/[$,]/g, '')); return Number.isFinite(n) ? n : 0; };
const uid = () => Math.random().toString(36).slice(2, 10);
const iso = (d: Date) => d.toISOString();
const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const money2 = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
  const t = await r.text(); const b = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(`${path.split('?')[0]} ${r.status}: ${t.slice(0, 200)}`);
  return b;
}

/* ─── Time zone helpers (company wall clock, default America/New_York) ─── */
function parts(d: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }).formatToParts(d).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}
function zoned(y: number, m: number, d: number, h: number, mi: number, tz: string) {
  let t = Date.UTC(y, m - 1, d, h, mi);
  for (let i = 0; i < 2; i++) { const p = parts(new Date(t), tz); const off = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - t; t = Date.UTC(y, m - 1, d, h, mi) - off; }
  return new Date(t);
}
const ymdTz = (d: Date, tz: string) => { const p = parts(d, tz); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };
const addDaysTz = (d: Date, n: number, tz: string) => { const p = parts(d, tz); return zoned(p.y, p.m, p.d + n, p.h, p.mi, tz); };
const startOfDay = (ymd: string, tz: string) => { const [y, m, d] = ymd.split('-').map(Number); return zoned(y, m, d, 0, 0, tz); };

/* ─── One company run ─── */
export class Engine {
  cid: string; tz = 'America/New_York'; now = new Date();
  db: Record<string, Rec[]> = {}; events: Rec[] = []; settings: Rec = {}; dirty = new Map<string, Rec>(); ghl: Rec = {};
  depth = 0; stats = { enrolled: 0, resumed: 0, actions: 0, sent: 0, deferred: 0, errors: 0 };
  constructor(cid: string) { this.cid = cid; }

  async load() {
    const colls = ['workflows', 'enrollments', 'leads', 'customers', 'jobs', 'estimates', 'invoices', 'plans', 'techs', 'settings', 'appts', 'calendars'];
    const rows: Rec[] = [];
    for (let from = 0; ; from += 1000) {
      const page = await rest(`opsboss_records?company_id=eq.${this.cid}&coll=in.(${colls.join(',')})&select=coll,id,data&order=coll,id`, { headers: { Range: `${from}-${from + 999}` } });
      rows.push(...page); if (page.length < 1000) break;
    }
    for (const c of colls) this.db[c] = [];
    for (const r of rows) { if (r.coll === 'settings') { if (r.id === 'main') this.settings = r.data || {}; continue; } (this.db[r.coll] = this.db[r.coll] || []).push(r.data); }
    if (this.settings.tz) this.tz = this.settings.tz;
    this.events = (await rest(`opsboss_records?company_id=eq.${this.cid}&coll=eq.wfevents&data->>done=eq.false&select=data&order=id&limit=500`).catch(() => [])).map((r: Rec) => r.data);
    const [g] = await rest(`opsboss_integrations?company_id=eq.${this.cid}&key=eq.ghl&select=value`).catch(() => []);
    this.ghl = g?.value || {};
  }
  mark(coll: string, rec: Rec) { this.dirty.set(coll + '\u0000' + rec.id, { company_id: this.cid, coll, id: rec.id, data: rec }); }
  add(coll: string, rec: Rec) { (this.db[coll] = this.db[coll] || []).unshift(rec); this.mark(coll, rec); }
  async lock(key: string) {
    const r = await rest('opsboss_locks?on_conflict=company_id,key', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ company_id: this.cid, key: key.slice(0, 200), user_id: null }) });
    return Array.isArray(r) && r.length > 0;
  }
  async flush() {
    const rows = [...this.dirty.values()]; this.dirty.clear();
    for (let i = 0; i < rows.length; i += 200) await rest('opsboss_records?on_conflict=company_id,coll,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200)) });
    return rows.length;
  }
  runLog(kind: string, detail: string, extra: Rec = {}) { this.add('runs', { id: 'r-' + uid(), kind, system: 'OpsBoss', ts: iso(new Date()), status: 'ok', detail, by: 'Workflow engine (server)', attempts: 1, ...extra }); }

  /* data helpers mirrored from app.js */
  byId = (coll: string, id: string) => (this.db[coll] || []).find(x => x.id === id);
  cust = (id: string) => this.byId('customers', id) || { name: '(no customer)' };
  tech = (id: string) => this.byId('techs', id);
  subtotal = (items: Rec[]) => (items || []).reduce((s, i) => s + num(i.qty) * num(i.price), 0);
  totalOf = (items: Rec[]) => this.subtotal(items) * (1 + num(this.settings.taxRate) / 100);
  invPaid = (inv: Rec) => (inv.payments || []).reduce((s: number, p: Rec) => s + num(p.amount), 0);
  invBal = (inv: Rec) => Math.max(0, this.totalOf(inv.items) - this.invPaid(inv));
  invStatus(inv: Rec) {
    if (inv.status === 'void') return 'void'; if (inv.status === 'draft') return 'draft';
    if (this.totalOf(inv.items) > 0 && this.invBal(inv) <= 0.009) return 'paid';
    if (inv.due && startOfDay(String(inv.due).slice(0, 10), this.tz) < startOfDay(ymdTz(this.now, this.tz), this.tz)) return 'overdue';
    if (this.invPaid(inv) > 0) return 'partial'; return 'sent';
  }
  mktStages() { const p = (this.settings.pipelines || []).find((x: Rec) => x.marketing); return (p ? p.stages : [['warm'], ['mcontacted'], ['mappt'], ['qualified'], ['notint']]).map((s: any[]) => s[0]); }
  leadPipe(l: Rec) {
    const keys = (this.settings.pipelines || []).map((p: Rec) => p.key || p.id).filter(Boolean);
    if (l.pipeline && (!keys.length || keys.includes(l.pipeline)) && !this.mktStages().includes(l.stage)) return l.pipeline;
    return this.mktStages().includes(l.stage) ? 'marketing' : (['solar', 'hvac', 'roofing'].includes(l.division) ? l.division : 'solar');
  }
  srcEN = (s: string) => ({ 'Referido': 'Referral', 'Puerta a puerta': 'Door to door', 'Sitio web': 'Website', 'Evento': 'Event', 'Cliente recurrente': 'Repeat customer' } as Rec)[s] || s || '';
  info(kind: string, rec: Rec) {
    const c = kind === 'customer' ? rec : this.cust(rec.customerId);
    const est = (e: Rec) => e.status === 'approved' ? this.totalOf(((e.options || [])[e.selected ?? 0] || (e.options || [])[0] || {}).items) : Math.max(0, ...(e.options || []).map((o: Rec) => this.totalOf(o.items)));
    const value = kind === 'lead' ? num(rec.value) : kind === 'estimate' ? est(rec) : kind === 'job' ? this.totalOf(rec.items) : kind === 'invoice' ? this.totalOf(rec.items) : kind === 'plan' ? num(rec.price) : this.ltv(rec.id);
    return { c, value, division: rec.division || null, balance: kind === 'invoice' ? this.invBal(rec) : 0 };
  }
  ltv = (id: string) => this.db.invoices.filter(i => i.customerId === id && i.status !== 'void').reduce((s, i) => s + this.invPaid(i), 0);
  fill(tpl: string, kind: string, rec: Rec) {
    const { c, value, division, balance } = this.info(kind, rec), s = this.settings, DIVN: Rec = { solar: 'Solar', hvac: 'HVAC', roofing: 'Roofing' };
    const v: Rec = { customer: c.name, first_name: String(c.name || '').split(' ')[0], phone: c.phone, email: c.email, title: rec.title || rec.name || '', number: rec.number || '', amount: money(value), balance: money2(balance), division: division ? DIVN[division] || division : '', company: s.company, company_phone: s.phone };
    Object.assign(v, this.apptVars(c || {}));
    Object.assign(v, { cliente: v.customer, nombre: v.first_name, telefono: v.phone, titulo: v.title, numero: v.number, monto: v.amount, saldo: v.balance, empresa: v.company, telefono_empresa: v.company_phone });
    return String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => v[k] ?? m);
  }
  // Fields the server can't compute exactly the way the app does → the app runs that step.
  needsApp(kind: string, key: string) { return ['blocked', 'opsStage'].includes(key) || (kind === 'job' && key === 'balance'); }
  fieldValue(kind: string, r: Rec, key: string): any {
    if (key.startsWith('customer.')) return this.fieldValue('customer', kind === 'customer' ? r : this.cust(r.customerId), key.slice(9));
    const d = (x: string) => x ? Math.floor((Date.now() - new Date(x).getTime()) / DAY) : 0;
    switch (key) {
      case 'value': return kind === 'job' ? this.subtotal(r.items) : this.info(kind, r).value;
      case 'balance': return kind === 'invoice' ? this.invBal(r) : 0;
      case 'daysInStage': return d(r.stageAt || r.createdAt);
      case 'daysOld': return d(r.createdAt);
      case 'daysSinceSent': return r.sentAt ? d(r.sentAt) : -1;
      case 'daysOverdue': return kind === 'invoice' && this.invStatus(r) === 'overdue' ? Math.floor((Date.now() - startOfDay(String(r.due).slice(0, 10), this.tz).getTime()) / DAY) : 0;
      case 'status': return kind === 'invoice' ? this.invStatus(r) : r.status;
      case 'owner': return r.owner || '';
      case 'pipeline': return this.leadPipe(r);
      case 'source': return this.srcEN(r.source || '');
      case 'tags': return (r.tags || []).join(', ');
      case 'smsOk': return !(r.consent && r.consent.sms === false);
      case 'emailOk': return !(r.consent && r.consent.email === false);
      case 'ltv': return this.ltv(r.id);
      default: return r[key];
    }
  }
  cond(kind: string, r: Rec, c: Rec) {
    if (this.needsApp(kind, c.field)) throw new NeedsApp(`condition on “${c.field}”`);
    const v = this.fieldValue(kind, r, c.field), x = c.value, S = (y: any) => String(y ?? '').toLowerCase(), E = (y: any) => y == null || y === '' || (Array.isArray(y) && !y.length);
    switch (c.op) {
      case 'is': return S(v) === S(x); case 'is_not': return S(v) !== S(x);
      case 'gt': return num(v) > num(x); case 'lt': return num(v) < num(x);
      case 'contains': return S(v).includes(S(x)); case 'empty': return E(v); case 'not_empty': return !E(v);
      case 'is_true': return !!v; case 'is_false': return !v; default: return true;
    }
  }
  groupsOk = (groups: Rec[][], kind: string, r: Rec) => !groups || !groups.length || groups.some(g => !g.length || g.every(c => this.cond(kind, r, c)));
  matches(wf: Rec, kind: string, rec: Rec, extra: Rec) {
    const t = wf.trigger, k = wf.cond || {}, info = this.info(kind, rec), low = (x: unknown) => String(x || '').trim().toLowerCase();
    if (t.type === 'customer.replied' && t.channel && t.channel !== 'any' && low(extra.channel) !== t.channel) return false;
    if (t.type === 'form.submitted' && t.form && !low(extra.form).includes(low(t.form))) return false;
    if (/^appointment\./.test(t.type) && t.calendar && !low(extra.calendar).includes(low(t.calendar))) return false;
    if (t.type === 'customer.tag' && t.tag && low(extra.tag) !== low(t.tag)) return false;
    if (t.type === 'webhook.inbound' && extra.hook !== wf.id) return false;
    if (t.stage && t.stage !== 'any' && extra.to !== t.stage) return false;
    if (t.status && t.status !== 'any' && extra.to !== t.status) return false;
    if (k.division && k.division !== 'any' && info.division !== k.division) return false;
    if (num(k.minValue) && info.value < num(k.minValue)) return false;
    if (k.source && k.source !== 'any' && this.srcEN(rec.source || info.c.source) !== this.srcEN(k.source)) return false;
    return true;
  }
  recOf = (kind: string, id: string) => this.byId(({ lead: 'leads', job: 'jobs', estimate: 'estimates', invoice: 'invoices', customer: 'customers', plan: 'plans', ticket: 'tickets' } as Rec)[kind], id);
  recLabel = (kind: string, r: Rec) => r ? `${r.number ? r.number + ' · ' : ''}${r.title || r.name || ''}${kind !== 'customer' && r.customerId ? ' — ' + this.cust(r.customerId).name : ''}` : '(deleted)';
  steps(wf: Rec) { return wf.steps || (wf.actions || []).map((a: Rec) => ({ id: uid(), type: 'action', action: a })); }
  lists(steps: Rec[], path: any[]) { const L = [steps]; for (let k = 1; 2 * k - 1 < path.length; k++) { const st = L[k - 1][path[2 * k - 2]]; L.push(((st && st.branch) || {})[path[2 * k - 1]] || []); } return L; }
  stepAt(steps: Rec[], path: any[]) { const L = this.lists(steps, path); return L[L.length - 1][path[path.length - 1]]; }
  next(steps: Rec[], path: any[]): any[] | null { const L = this.lists(steps, path), d = L.length - 1, idx = path[path.length - 1] + 1; if (idx < L[d].length) return [...path.slice(0, -1), idx]; if (d === 0) return null; return this.next(steps, path.slice(0, -2)); }
  enter(steps: Rec[], path: any[], key: string) { const st = this.stepAt(steps, path); return st.branch && (st.branch[key] || []).length ? [...path, key, 0] : this.next(steps, path); }
  delayUntil(dl: Rec) {
    if (dl.mode === 'until') { const [y, m, d] = String(dl.date || ymdTz(new Date(), this.tz)).split('-').map(Number), [h, mi] = String(dl.time || '09:00').split(':').map(Number); return y && m && d ? zoned(y, m, d, h || 0, mi || 0, this.tz) : new Date(); }
    if (dl.mode === 'hours') return this.nextOpen() || new Date();
    const ms = ({ minutes: 6e4, hours: 36e5, days: DAY, weeks: 7 * DAY } as Rec)[dl.unit || 'days'] || DAY;
    let t = new Date(Date.now() + num(dl.amount) * ms);
    const hasWd = dl.weekday !== undefined && dl.weekday !== '';
    if (hasWd) { for (let i = 0; i < 7 && parts(t, this.tz).wd !== +dl.weekday; i++) t = addDaysTz(t, 1, this.tz); }
    if (dl.time) { const [h, m] = String(dl.time).split(':').map(Number); const p = parts(t, this.tz); const t2 = zoned(p.y, p.m, p.d, h || 0, m || 0, this.tz); t = t2 < t && !hasWd ? addDaysTz(t2, 1, this.tz) : t2; }
    return t;
  }
  delayText(dl: Rec) { if (dl.mode === 'until') return `Wait until ${dl.date || '?'} at ${dl.time || '09:00'}`; if (dl.mode === 'hours') return 'Wait until business hours'; return `Wait ${num(dl.amount)} ${dl.unit || 'days'}${dl.weekday !== undefined && dl.weekday !== '' ? ', then until the next ' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][+dl.weekday] : ''}${dl.time ? ' at ' + dl.time : ''}`; }
  // Business hours (Settings → Workflows): messages wait for the next open window.
  hours() { const h = this.settings.wfHours || {}; return { from: h.from || '08:00', to: h.to || '20:00', days: Array.isArray(h.days) && h.days.length ? h.days.map(Number) : [1, 2, 3, 4, 5, 6] }; }
  nextOpen(from = new Date()) {
    const { from: f, to, days } = this.hours(), [fh, fm] = f.split(':').map(Number), [th, tm] = to.split(':').map(Number);
    for (let i = 0; i < 8; i++) {
      const p = parts(addDaysTz(from, i, this.tz), this.tz); if (!days.includes(p.wd)) continue;
      const open = zoned(p.y, p.m, p.d, fh, fm, this.tz), close = zoned(p.y, p.m, p.d, th, tm, this.tz);
      if (i === 0 && from >= open && from < close) return null; // open now
      if (from < open) return open;
    }
    return null;
  }
  enLog(en: Rec, text: string) { (en.log = en.log || []).push({ ts: iso(new Date()), text }); if (en.log.length > 60) en.log = en.log.slice(-60); en.updatedAt = iso(new Date()); }
  actionText(a: Rec) {
    const T: Rec = { task: `Task: "${a.title || ''}"`, message: `${a.channel === 'email' ? 'Email' : 'SMS'}: "${String(a.body || '').slice(0, 70)}"`, move_lead: `Move lead to ${a.stage}`, invoice_job: 'Create invoice from job', assign_tech: 'Assign technician', tag: `Tag customer “${a.tag}”`, note: 'Note in activity', notify: `Notify: ${a.text || ''}`, set_field: `Set ${a.field} = ${a.value}`, rotate_owner: 'Rotate owner', create_lead: 'Create deal', webhook: `Webhook ${a.url || ''}` };
    Object.assign(T, { untag: `Remove tag “${a.tag || ''}”`, wf_add: `Add to workflow “${(this.db.workflows.find(w => w.id === a.wf) || {}).name || '—'}”`, wf_remove: a.wf === 'all' ? 'Remove from every other workflow' : 'Remove from workflow', notify_team: `${a.channel === 'sms' ? 'Internal SMS' : 'Internal email'} to ${(this.tech(a.to) || {}).name || '—'}` });
    return T[a.type] || a.type;
  }
  kindOf(type: string) { return String(type || '').startsWith('criteria.') ? type.slice(9) : ({ 'lead.created': 'lead', 'lead.stage': 'lead', 'form.submitted': 'lead', 'appointment.booked': 'lead', 'appointment.noshow': 'lead', 'appointment.cancelled': 'lead', 'estimate.sent': 'estimate', 'estimate.approved': 'estimate', 'estimate.declined': 'estimate', 'job.created': 'job', 'job.status': 'job', 'invoice.sent': 'invoice', 'payment.received': 'invoice', 'invoice.paid': 'invoice', 'time.estimate_no_reply': 'estimate', 'time.lead_stale': 'lead', 'time.invoice_overdue': 'invoice', 'time.job_completed_ago': 'job', 'time.plan_visit_due': 'plan' } as Rec)[type] || 'customer'; }

  enroll(wf: Rec, kind: string, rec: Rec) {
    const E = this.db.enrollments;
    if (!wf.reenroll && E.some(e => e.wfId === wf.id && e.recId === rec.id)) return false;
    if (E.some(e => e.wfId === wf.id && e.recId === rec.id && ['active', 'waiting'].includes(e.status))) return false;
    const steps = this.steps(wf);
    const en: Rec = { id: 'en' + uid(), wfId: wf.id, wfName: wf.name, kind, recId: rec.id, recLabel: this.recLabel(kind, rec), status: 'active', path: steps.length ? [0] : null, enrolledAt: iso(new Date()), log: [], by: 'server' };
    this.enLog(en, `Enrolled (${wf.trigger.type}) — by the server`);
    this.add('enrollments', en); this.stats.enrolled++;
    this.advance(en);
    return true;
  }
  emit(event: string, kind: string, rec: Rec, extra: Rec = {}) {
    if (this.depth > 3) return; this.depth++;
    try { for (const wf of this.db.workflows) if (wf.active && wf.trigger?.type === event) { try { if (this.matches(wf, kind, rec, extra) && this.groupsOk(wf.filters, kind, rec)) this.enroll(wf, kind, rec); } catch (_) { /* conditions the server can't evaluate: the app will enroll */ } } }
    finally { this.depth--; }
  }
  advance(en: Rec) {
    const wf = this.db.workflows.find(w => w.id === en.wfId);
    if (!wf) { en.status = 'error'; this.enLog(en, 'Workflow deleted'); this.mark('enrollments', en); return; }
    const steps = this.steps(wf);
    try {
      for (let n = 0; n < 60; n++) {
        const rec = this.recOf(en.kind, en.recId);
        if (!rec) { en.status = 'error'; this.enLog(en, 'Record no longer exists'); return; }
        if (wf.goal && wf.goal.length && this.groupsOk(wf.goal, en.kind, rec)) { en.status = 'goal'; en.path = null; this.enLog(en, '🎯 Goal met — unenrolled'); return; }
        if (!en.path) { en.status = 'done'; this.enLog(en, 'Completed'); return; }
        const st = this.stepAt(steps, en.path);
        if (!st) { en.status = 'done'; en.path = null; this.enLog(en, 'Completed'); return; }
        const pk = en.path.join('.');
        if (st.type === 'delay') {
          if (en.waitKey !== pk) { en.waitKey = pk; en.waitUntil = iso(this.delayUntil(st.delay || {})); en.status = 'waiting'; this.enLog(en, `${this.delayText(st.delay || {})} → ${new Date(en.waitUntil).toLocaleString('en-US', { timeZone: this.tz })}`); if (Date.now() < new Date(en.waitUntil).getTime()) return; }
          if (Date.now() < new Date(en.waitUntil).getTime()) { en.status = 'waiting'; return; }
          en.waitKey = null; en.waitUntil = null; en.status = 'active'; en.path = this.next(steps, en.path); continue;
        }
        if (st.type === 'wait_reply') {
          const rk = pk + '#r';
          if (en.waitKey !== rk) { en.waitKey = rk; en.waitUntil = iso(this.delayUntil(st.wait || { amount: 1, unit: 'days' })); en.replyAfter = iso(new Date()); en.replied = false; en.status = 'waiting'; this.enLog(en, `Waiting for the customer to reply (until ${new Date(en.waitUntil).toLocaleString('en-US', { timeZone: this.tz })})`); return; }
          if (!en.replied && Date.now() < new Date(en.waitUntil).getTime()) { en.status = 'waiting'; return; }
          const yes = !!en.replied; en.waitKey = null; en.waitUntil = null; en.replied = false; en.status = 'active'; this.enLog(en, yes ? '💬 Customer replied → YES' : '⌛ No reply in time → NO'); en.path = this.enter(steps, en.path, yes ? 'yes' : 'no'); continue;
        }
        if (st.type === 'branch') { const yes = this.groupsOk((st.branch || {}).groups, en.kind, rec); this.enLog(en, `If/then “${st.branch.label || 'branch'}” → ${yes ? 'YES' : 'NO'}`); en.path = this.enter(steps, en.path, yes ? 'yes' : 'no'); continue; }
        const a = st.action || {};
        if (a.type === 'message' && wf.hoursOnly && en.waitKey !== pk + '#h') {
          const open = this.nextOpen();
          if (open) { en.waitKey = pk + '#h'; en.waitUntil = iso(open); en.status = 'waiting'; this.enLog(en, `Outside business hours — message waits until ${open.toLocaleString('en-US', { timeZone: this.tz })}`); return; }
        }
        if (en.waitKey === pk + '#h') { en.waitKey = null; en.waitUntil = null; }
        try { this.action(a, wf, en.kind, rec); this.stats.actions++; this.enLog(en, '✓ ' + this.actionText(a)); }
        catch (e) { if (e instanceof NeedsApp) throw e; this.stats.errors++; this.enLog(en, '✕ ' + this.actionText(a) + ': ' + (e as Error).message); }
        if (en.status === 'unenrolled') return;
        en.status = 'active'; en.path = this.next(steps, en.path);
      }
      this.enLog(en, 'Stopped: too many steps in one run');
    } catch (e) {
      if (!(e instanceof NeedsApp)) throw e;
      en.status = 'active'; en.needsApp = true; this.stats.deferred++; this.enLog(en, `Waiting for the Tasquill app to run the next step (${e.message})`);
    } finally { this.mark('enrollments', en); }
  }
  action(a: Rec, wf: Rec, kind: string, rec: Rec) {
    const now = new Date(), c = this.info(kind, rec).c, link = { kind, id: rec.id }, due = (d: number) => ymdTz(addDaysTz(now, d, this.tz), this.tz);
    const touch = (k: string, r: Rec) => this.mark(({ lead: 'leads', job: 'jobs', estimate: 'estimates', invoice: 'invoices', customer: 'customers', plan: 'plans' } as Rec)[k], r);
    switch (a.type) {
      case 'task': if (this.settings.noMarketingTasks && kind === 'lead' && this.leadPipe(rec) === 'marketing') return; this.add('tasks', { id: uid(), title: this.fill(a.title, kind, rec), due: due(num(a.days)), assignee: a.tech || (kind === 'job' ? (rec.techIds || [])[0] || '' : ''), done: false, customerId: c.id, link, wf: wf.name, createdAt: iso(now) }); return;
      case 'message': return this.message(a, wf, kind, rec, c, link, due);
      case 'move_lead': {
        if (!a.stage) return;
        const lead = kind === 'lead' ? rec : this.db.leads.find(l => l.customerId === c.id && (!rec.division || l.division === rec.division) && !['won', 'lost', 'notint', 'mwon'].includes(l.stage));
        if (lead && lead.stage !== a.stage) { lead.stage = a.stage; lead.stageAt = iso(now); this.mark('leads', lead); this.emit('lead.stage', 'lead', lead, { to: a.stage }); }
        return;
      }
      case 'invoice_job': if (kind === 'job' && !rec.invoiceId) throw new NeedsApp('create invoice from job'); return;
      case 'assign_tech': if (kind === 'job' && a.tech && !(rec.techIds || []).includes(a.tech)) { rec.techIds = [...(rec.techIds || []), a.tech]; touch('job', rec); } return;
      case 'tag': if (a.tag && c.id) { c.tags = c.tags || []; if (!c.tags.includes(a.tag)) { c.tags.push(a.tag); this.mark('customers', c); this.emit('customer.tag', 'customer', c, { tag: a.tag }); } } return;
      case 'untag': if (a.tag && c.id && (c.tags || []).length) { const t0 = String(a.tag).trim().toLowerCase(), n0 = c.tags.length; c.tags = c.tags.filter((x: string) => String(x).toLowerCase() !== t0); if (c.tags.length !== n0) this.mark('customers', c); } return;
      case 'wf_add': {
        const w = this.db.workflows.find(x => x.id === a.wf); if (!w || w.id === wf.id) throw new Error('pick another workflow'); if (!w.active) throw new Error('that workflow is off');
        const k2 = this.kindOf(w.trigger?.type), r2 = k2 === kind ? rec : k2 === 'customer' ? c : null;
        if (!r2 || !r2.id) throw new Error(`that workflow works on ${k2} records`);
        this.enroll(w, k2, r2); return;
      }
      case 'wf_remove': {
        const ids = new Set([rec.id, c.id].filter(Boolean));
        for (const e of this.db.enrollments) if (ids.has(e.recId) && ['active', 'waiting'].includes(e.status) && (a.wf === 'all' ? e.wfId !== wf.id : e.wfId === (a.wf || wf.id))) { e.status = 'unenrolled'; e.path = null; this.enLog(e, `Removed by workflow “${wf.name}”`); this.mark('enrollments', e); }
        return;
      }
      case 'notify_team': return this.notifyTeam(a, wf, kind, rec, c, link, due);
      case 'note': this.add('activity', { id: uid(), text: this.fill(a.text, kind, rec), ts: iso(now), by: 'Workflow engine' }); return;
      case 'notify': {
        const text = this.fill(a.text, kind, rec);
        this.add('alerts', { id: uid(), kind: 'wf.notice', sev: 'info', ts: iso(now), title: text, text: `Workflow “${wf.name}”${a.to ? ' · for ' + ((this.tech(a.to) || {}).name || '') : ''}`, link: { kind: ['lead', 'job', 'invoice'].includes(kind) ? kind : 'lead', id: rec.id }, readBy: [] });
        if (a.to) this.add('tasks', { id: uid(), title: text, due: due(0), assignee: a.to, done: false, customerId: c.id, link, wf: wf.name, createdAt: iso(now) });
        return;
      }
      case 'set_field': {
        const [k, f] = String(a.field || '').split('.'), target = k === 'customer' ? c : rec;
        if (!target || (k !== 'customer' && k !== kind)) return;
        let v: any = a.value;
        if (f === 'next' || f === 'nextDue') v = due(num(a.value));
        if (f === 'value') v = num(a.value);
        if (f === 'stage' && kind === 'lead') { if (rec.stage !== v) { rec.stage = v; rec.stageAt = iso(now); this.mark('leads', rec); this.emit('lead.stage', 'lead', rec, { to: v }); } return; }
        if (f === 'tag') { target.tags = target.tags || []; if (!target.tags.includes(v)) { target.tags.push(v); if (target === c) this.emit('customer.tag', 'customer', c, { tag: v }); } }
        else { target[f] = v; if (kind === 'job' && target === rec) (rec.history = rec.history || []).push({ ts: iso(now), text: `Workflow “${wf.name}” set ${f} = ${v}`, by: 'Workflow engine' }); }
        if (target === c) this.mark('customers', c); else touch(kind, rec);
        return;
      }
      case 'rotate_owner': {
        const people = (a.people || []).filter((id: string) => this.tech(id)); if (!people.length) return;
        wf.rr = ((wf.rr || 0) + 1) % people.length; this.mark('workflows', wf); const who = people[wf.rr];
        if (kind === 'job') { rec.owner = (this.tech(who) || {}).name; (rec.history = rec.history || []).push({ ts: iso(now), text: `Owner set to ${rec.owner} (workflow round robin)`, by: 'Workflow engine' }); } else rec.owner = who;
        touch(kind, rec); return;
      }
      case 'create_lead': {
        const P = (this.settings.pipelines || []).find((p: Rec) => (p.key || p.id) === a.pipeline) || {};
        const l: Rec = { id: uid(), customerId: c.id, title: this.fill(a.title || '{{title}}', kind, rec), division: P.division || rec.division || 'solar', pipeline: P.marketing ? '' : (a.pipeline || ''), stage: a.stage || P.entry || 'new', stageAt: iso(now), value: num(a.value), source: this.srcEN(rec.source || c.source || 'Repeat customer'), createdAt: iso(now), next: due(1), notes: `Created by workflow “${wf.name}”` };
        this.add('leads', l); this.emit('lead.created', 'lead', l); return;
      }
      case 'webhook': {
        if (!/^https:\/\//.test(a.url || '')) throw new Error('webhook URL must start with https://');
        if (!this.settings.outboundLive) { this.runLog('wf.webhook', `${wf.name}: webhook to ${a.url} prepared (test mode — not sent)`, { status: 'test' }); return; }
        const body = { workflow: wf.name, event: kind, record: { id: rec.id, number: rec.number || '', title: rec.title || rec.name || '', stage: rec.stage || rec.status || '', division: rec.division || '', value: this.info(kind, rec).value }, customer: { name: c.name, phone: c.phone, email: c.email, city: c.city }, sentAt: iso(now) };
        this.pending.push(fetch(a.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) })
          .then(x => this.runLog('wf.webhook', `${wf.name}: webhook to ${a.url}${x.ok ? '' : ' · HTTP ' + x.status}`, { system: 'Webhook', status: x.ok ? 'ok' : 'error' }))
          .catch(e => this.runLog('wf.webhook', `${wf.name}: webhook to ${a.url} · ${e.message}`, { system: 'Webhook', status: 'error' })));
        return;
      }
      default: throw new NeedsApp(`action “${a.type}”`);
    }
  }
  pending: Promise<unknown>[] = [];
  message(a: Rec, wf: Rec, kind: string, rec: Rec, c: Rec, link: Rec, due: (d: number) => string) {
    const ch = a.channel === 'email' ? 'email' : 'sms';
    const t: Rec = { id: uid(), type: 'message', channel: ch, body: this.fill(a.body, kind, rec), title: `${ch === 'email' ? 'Send email' : 'Send SMS'} to ${c.name}`, due: due(num(a.days)), assignee: '', done: false, customerId: c.id, link, wf: wf.name, createdAt: iso(new Date()) };
    this.add('tasks', t);
    if (!(this.ghl.token && this.ghl.locationId && this.ghl.autoSend) || num(a.days) || !c.id) return;
    if (!this.settings.outboundLive) { this.runLog('wf.message', `${wf.name}: ${ch.toUpperCase()} to ${c.name} prepared as a task (test mode — not sent)`, { status: 'test', retry: { taskId: t.id } }); return; }
    if (c.consent && c.consent[ch] === false) { this.runLog('wf.message', `${wf.name}: ${c.name} opted out of ${ch.toUpperCase()} — not sent`, { status: 'blocked' }); return; }
    this.pending.push(this.ghlSend(c, ch === 'email' ? 'Email' : 'SMS', t.body, this.settings.company || 'Message')
      .then(() => { t.done = true; t.doneAt = iso(new Date()); t.sentVia = 'highlevel'; this.mark('tasks', t); this.stats.sent++; this.runLog('wf.message', `${wf.name}: ${ch.toUpperCase()} to ${c.name}`, { system: 'HighLevel' }); })
      .catch(e => { this.stats.errors++; this.runLog('wf.message', `${wf.name}: ${ch.toUpperCase()} to ${c.name} · ${e.message}`, { system: 'HighLevel', status: 'error', retry: { taskId: t.id } }); }));
  }
  notifyTeam(a: Rec, wf: Rec, kind: string, rec: Rec, c: Rec, link: Rec, due: (d: number) => string) {
    const t = this.tech(a.to); if (!t) throw new Error('pick a team member');
    const body = this.fill(a.body || '', kind, rec), subject = this.fill(a.subject || `Tasquill: ${wf.name}`, kind, rec), ch = a.channel === 'sms' ? 'sms' : 'email';
    this.add('tasks', { id: uid(), title: `📣 ${body.slice(0, 90)}`, notes: body, due: due(0), assignee: t.id, done: false, customerId: c.id || '', link, wf: wf.name, createdAt: iso(new Date()) });
    if (!this.settings.outboundLive) { this.runLog('wf.notify', `${wf.name}: internal ${ch === 'sms' ? 'SMS' : 'email'} to ${t.name} not sent (test mode)`, { status: 'test' }); return; }
    if (ch === 'sms') {
      if (!(this.ghl.token && this.ghl.locationId) || !t.phone) { this.runLog('wf.notify', `${wf.name}: internal SMS to ${t.name} — ${t.phone ? 'HighLevel not connected' : 'no phone on file'}`, { status: 'error' }); return; }
      this.pending.push(this.ghlSend(t, 'SMS', body, subject, 'techs').then(() => { this.stats.sent++; this.runLog('wf.notify', `${wf.name}: internal SMS to ${t.name}`, { system: 'HighLevel' }); }).catch(e => { this.stats.errors++; this.runLog('wf.notify', `${wf.name}: internal SMS to ${t.name} · ${e.message}`, { status: 'error' }); }));
      return;
    }
    const to = String(t.email || '').trim(); if (!RESEND || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { this.runLog('wf.notify', `${wf.name}: internal email to ${t.name} — ${RESEND ? 'no email on file' : 'email not configured'}`, { status: 'error' }); return; }
    const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1b2430">${esc(body).replace(/\n/g, '<br>')}<p style="color:#5a6672;font-size:12px;margin-top:18px">Sent by the Tasquill workflow “${esc(wf.name)}” · ${esc(this.recLabel(kind, rec))}</p></div>`;
    this.pending.push(fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: `${String(this.settings.company || 'Tasquill').replace(/[<>"]/g, '').slice(0, 60)} <team@tasquill.com>`, to: [to], subject: subject.slice(0, 200), html, text: body }), signal: AbortSignal.timeout(10000) })
      .then(r => { if (!r.ok) throw new Error(`Resend ${r.status}`); this.stats.sent++; this.runLog('wf.notify', `${wf.name}: internal email to ${t.name}`, { system: 'Email' }); })
      .catch(e => { this.stats.errors++; this.runLog('wf.notify', `${wf.name}: internal email to ${t.name} · ${e.message}`, { status: 'error' }); }));
  }
  async ghlCall(path: string, init: RequestInit = {}) {
    const r = await fetch(`${GHL}${path}`, { ...init, headers: { Authorization: `Bearer ${this.ghl.token}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000) });
    const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b?.message || `HighLevel ${r.status}`); return b;
  }
  async ghlSend(c: Rec, type: string, text: string, subject: string, coll = 'customers') {
    const L = this.ghl.locationId;
    if (!c.ghlId) {
      const d10 = String(c.phone || '').replace(/\D/g, ''), phone = d10.length === 10 ? '+1' + d10 : d10.length === 11 && d10[0] === '1' ? '+' + d10 : d10 ? '+' + d10 : '', email = String(c.email || '').trim().toLowerCase();
      for (const q of [phone && `number=${encodeURIComponent(phone)}`, email && `email=${encodeURIComponent(email)}`].filter(Boolean)) { const d = await this.ghlCall(`/contacts/search/duplicate?locationId=${L}&${q}`); if (d.contact?.id) { c.ghlId = d.contact.id; break; } }
      if (!c.ghlId) {
        if (!phone && !email) throw new Error('no phone or email');
        const [firstName, ...rest] = String(c.name || '').trim().split(/\s+/);
        const d = await this.ghlCall('/contacts/', { method: 'POST', body: JSON.stringify({ locationId: L, firstName, lastName: rest.join(' '), name: c.name, phone: phone || undefined, email: email || undefined, address1: c.address || undefined, city: c.city || undefined, postalCode: c.zip || undefined, source: 'OpsBoss' }) });
        c.ghlId = d.contact?.id;
      }
      this.mark(coll, c);
    }
    const body: Rec = { type, contactId: c.ghlId };
    if (type === 'SMS') body.message = text.slice(0, 1600);
    else { body.subject = subject; body.html = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>'); body.message = text; }
    await this.ghlCall('/conversations/messages', { method: 'POST', body: JSON.stringify(body) });
  }

  /* Triggers checked every run */
  timers() {
    const now = Date.now(); const KIND: Rec = { 'time.estimate_no_reply': 'estimate', 'time.lead_stale': 'lead', 'time.invoice_overdue': 'invoice', 'time.job_completed_ago': 'job', 'time.plan_visit_due': 'plan', 'time.contact_date': 'customer', 'time.appt_before': 'customer' };
    const todo: [Rec, string, Rec, string, string?][] = [];
    for (const wf of this.db.workflows) {
      const type = wf.trigger?.type; if (!wf.active || !KIND[type]) continue;
      const days = num(wf.trigger.days) * DAY, since = new Date(wf.activatedAt || wf.createdAt).getTime() - DAY, local = (d: string) => startOfDay(String(d).slice(0, 10), this.tz).getTime();
      let cands: [Rec, number, string][] = [];
      if (type === 'time.estimate_no_reply') cands = this.db.estimates.filter(e => e.status === 'sent').map(e => [e, new Date(e.sentAt || e.createdAt).getTime() + days, 'x']);
      if (type === 'time.lead_stale') cands = this.db.leads.filter(l => !['won', 'lost', 'notint', 'mwon'].includes(l.stage)).map(l => [l, new Date(l.stageAt || l.createdAt).getTime() + days, l.stage]);
      if (type === 'time.invoice_overdue') cands = this.db.invoices.filter(i => this.invStatus(i) === 'overdue' && !i.disputed).map(i => [i, local(i.due) + days, i.due]);
      if (type === 'time.job_completed_ago') cands = this.db.jobs.filter(j => j.status === 'completed').map(j => [j, new Date(j.completedAt || j.start || j.createdAt).getTime() + days, 'x']);
      if (type === 'time.contact_date') cands = this.contactDates(wf, local);
      if (type === 'time.appt_before') cands = this.apptCands(wf);
      if (type === 'time.plan_visit_due') cands = this.db.plans.filter(p => p.status === 'active' && p.nextVisit).map(p => [p, local(p.nextVisit) - days, p.nextVisit]);
      for (const [rec, at, ver] of cands) {
        if (at > now || at < since) continue;
        const key = wf.id + ':' + ver; if (rec._wf && rec._wf[key]) continue;
        try { if (!this.matches(wf, KIND[type], rec, {}) || !this.groupsOk(wf.filters, KIND[type], rec)) continue; } catch (_) { continue; }
        todo.push([wf, KIND[type], rec, `wft:${key}:${rec.id}`, key]);
      }
    }
    return todo;
  }
  // Appointment reminders: one candidate per upcoming booked appointment, due N hours before it starts.
  apptCands(wf: Rec): [Rec, number, string][] {
    const t = wf.trigger || {}, h = Math.max(0, num(t.hours) || 24) * 3600e3, now = Date.now(), low = (x: unknown) => String(x ?? '').trim().toLowerCase();
    const calName = (id: string) => ((this.db.calendars || []).find((c: Rec) => c.id === id) || {}).name || '';
    return (this.db.appts || []).filter((a: Rec) => a.kind !== 'block' && ['booked', 'confirmed'].includes(a.status || 'booked') && a.start && new Date(a.start).getTime() > now && a.customerId
      && (!t.calendar || low(calName(a.calendarId)).includes(low(t.calendar))))
      .map((a: Rec) => [this.cust(a.customerId), new Date(a.start).getTime() - h, 'a' + a.id + a.start] as [Rec, number, string]).filter(([c]) => c && c.id);
  }
  apptVars(c: Rec) {
    const now = Date.now(), a = (this.db.appts || []).filter((x: Rec) => x.customerId === c.id && x.kind !== 'block' && !['cancelled', 'noshow'].includes(x.status) && x.start && new Date(x.start).getTime() > now - 3600e3)
      .sort((x: Rec, y: Rec) => new Date(x.start).getTime() - new Date(y.start).getTime())[0];
    if (!a) return { appointment_time: '', calendar: '' };
    const d = new Date(a.start), cal = ((this.db.calendars || []).find((k: Rec) => k.id === a.calendarId) || {}).name || a.title || 'appointment';
    return { appointment_time: `${d.toLocaleDateString('en-US', { timeZone: this.tz, weekday: 'long', month: 'long', day: 'numeric' })} at ${d.toLocaleTimeString('en-US', { timeZone: this.tz, hour: 'numeric', minute: '2-digit' })}`, calendar: cal };
  }
  contactDates(wf: Rec, local: (d: string) => number) {
    const t = wf.trigger || {}, days = (t.when === 'on' || !t.when ? 0 : num(t.days)) * (t.when === 'before' ? -1 : 1), out: [Rec, number, string][] = [], Y = parts(new Date(), this.tz).y;
    for (const c of this.db.customers) {
      const src = t.field === 'since' ? String(c.createdAt || '').slice(0, 10) : String(c.birthday || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(src)) continue;
      for (const y of [Y - 1, Y, Y + 1]) {
        if (t.field === 'since' && y <= +src.slice(0, 4)) continue;
        const md = src.slice(5) === '02-29' ? '02-28' : src.slice(5);
        out.push([c, local(`${y}-${md}`) + days * DAY, String(y)]);
      }
    }
    return out.filter(([, at]) => at >= Date.now() - 3 * DAY);
  }
  // Events written by webhooks (customer replied, form submitted, appointments, inbound webhook).
  async processEvents() {
    for (const ev of this.events) {
      if (!(await this.lock(`wfev:${ev.id}`))) continue;
      try {
        const rec = this.recOf(ev.kind, ev.recId);
        if (rec) {
          if (ev.type === 'customer.replied') {
            for (const en of this.db.enrollments.filter(e => e.status === 'waiting' && String(e.waitKey || '').endsWith('#r') && (!e.replyAfter || e.replyAfter <= ev.ts))) {
              const r2 = this.recOf(en.kind, en.recId); if (!r2 || (this.info(en.kind, r2).c || {}).id !== rec.id) continue;
              en.replied = true; this.stats.resumed++; this.advance(en);
            }
          }
          this.emit(ev.type, ev.kind, rec, ev.extra || {});
        }
      } catch (e) { this.stats.errors++; ev.error = (e as Error).message; }
      ev.done = true; ev.doneAt = iso(new Date()); this.mark('wfevents', ev);
    }
  }
  criteria() {
    const todo: [Rec, string, Rec, string][] = [], KIND: Rec = { 'criteria.lead': 'lead', 'criteria.job': 'job', 'criteria.estimate': 'estimate', 'criteria.invoice': 'invoice', 'criteria.customer': 'customer' };
    const COLL: Rec = { lead: 'leads', job: 'jobs', estimate: 'estimates', invoice: 'invoices', customer: 'customers' };
    for (const wf of this.db.workflows) {
      const kind = KIND[wf.trigger?.type]; if (!wf.active || !kind || !(wf.filters || []).some((g: Rec[]) => g.length)) continue;
      const since = new Date(wf.activatedAt || wf.createdAt).getTime() - (wf.includeExisting ? 1e13 : 0);
      for (const r of this.db[COLL[kind]] || []) {
        if (!wf.includeExisting && new Date(r.createdAt || 0).getTime() < since && !(r.stageAt && new Date(r.stageAt).getTime() >= since)) continue;
        try { if (!this.groupsOk(wf.filters, kind, r)) continue; } catch (_) { continue; }
        todo.push([wf, kind, r, `wf:${wf.id}:criteria:${r.id}`]);
      }
    }
    return todo;
  }
  // Records created outside the app (HighLevel webhook, imports) never ran the app's "created" triggers.
  created() {
    const todo: [Rec, string, Rec, string][] = [], EV: Rec = { 'lead.created': ['lead', 'leads'], 'customer.created': ['customer', 'customers'], 'job.created': ['job', 'jobs'] };
    for (const wf of this.db.workflows) {
      const ev = EV[wf.trigger?.type] as string[] | undefined; if (!wf.active || !ev) continue;
      const since = Math.max(new Date(wf.activatedAt || wf.createdAt).getTime(), Date.now() - DAY);
      for (const r of this.db[ev[1]]) {
        const at = new Date(r.createdAt || 0).getTime();
        if (r.createdBy || at < since || at > Date.now() - 3 * 6e4) continue; // created by a person in the app: the app already ran it
        if (this.db.enrollments.some(e => e.wfId === wf.id && e.recId === r.id)) continue;
        try { if (!this.matches(wf, ev[0], r, {}) || !this.groupsOk(wf.filters, ev[0], r)) continue; } catch (_) { continue; }
        todo.push([wf, ev[0], r, `wf:${wf.id}:created:${r.id}`]);
      }
    }
    return todo;
  }

  async run() {
    await this.load();
    if (!this.db.workflows.some(w => w.active)) { for (const ev of this.events) { ev.done = true; ev.doneAt = iso(new Date()); this.mark('wfevents', ev); } if (this.events.length) await this.flush(); return { skipped: 'no active workflows' }; }
    // 1) Resume enrollments whose wait is over (same lock key as the app, so they never run twice).
    for (const en of this.db.enrollments.filter(e => e.status === 'waiting' && e.waitUntil && new Date(e.waitUntil).getTime() <= Date.now())) {
      if (!(await this.lock(`enr:${en.id}:${en.waitKey}:${en.waitUntil}`))) continue;
      this.stats.resumed++; this.advance(en);
    }
    // 1b) Events from webhooks (replies resume "wait for a reply" steps, then their own triggers run).
    await this.processEvents();
    // 2) New enrollments from time, criteria and "created outside the app" triggers.
    for (const [wf, kind, rec, lockKey, mark] of [...this.timers(), ...this.criteria(), ...this.created()] as [Rec, string, Rec, string, string?][]) {
      if (!(await this.lock(lockKey))) continue;
      if (mark) { rec._wf = rec._wf || {}; rec._wf[mark] = iso(new Date()); this.mark(({ lead: 'leads', job: 'jobs', estimate: 'estimates', invoice: 'invoices', plan: 'plans', customer: 'customers' } as Rec)[kind], rec); }
      this.enroll(wf, kind, rec);
    }
    await Promise.allSettled(this.pending);
    const written = await this.flush();
    await rest(`opsboss_records?company_id=eq.${this.cid}&coll=eq.wfevents&data->>done=eq.true&data->>ts=lt.${iso(new Date(Date.now() - 7 * DAY))}`, { method: 'DELETE' }).catch(() => {});
    return { ...this.stats, written };
  }
}

