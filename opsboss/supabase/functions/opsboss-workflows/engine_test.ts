// Run: deno test --no-lock --allow-env opsboss/supabase/functions/opsboss-workflows/engine_test.ts
// In-memory PostgREST + HighLevel stubs; checks the server engine does what the app's engine does.
import { Engine } from './engine.ts';

type Rec = Record<string, any>;
const CID = 'c-1', DAY = 864e5, ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
let store: Map<string, Rec>, locks: Set<string>, ghlSent: Rec[], ghlCalls: string[];
const key = (c: string, id: string) => c + '|' + id;
function reset(recs: [string, Rec][], settings: Rec = {}) {
  store = new Map(); locks = new Set(); ghlSent = []; ghlCalls = [];
  store.set(key('settings', 'main'), { coll: 'settings', id: 'main', data: { company: 'Nexis Power', outboundLive: true, taxRate: 0, ...settings } });
  for (const [c, d] of recs) store.set(key(c, d.id), { coll: c, id: d.id, data: structuredClone(d) });
}
const all = (c: string) => [...store.values()].filter(r => r.coll === c).map(r => r.data);
const resp = (b: unknown, s = 200) => new Response(b === undefined ? '' : JSON.stringify(b), { status: s });
globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = String(input), method = init.method || 'GET', body = init.body ? JSON.parse(String(init.body)) : null;
  if (url.includes('leadconnectorhq')) {
    ghlCalls.push(url);
    if (url.includes('/contacts/search/duplicate')) return resp({ contact: { id: 'ghl-1' } });
    if (url.includes('/conversations/messages')) { ghlSent.push(body); return resp({ messageId: 'm1' }); }
    return resp({});
  }
  if (url.includes('/rest/v1/opsboss_integrations')) return resp([{ value: { token: 'tok', locationId: 'L1', autoSend: true } }]);
  if (url.includes('/rest/v1/opsboss_locks')) { const k = body.key; if (locks.has(k)) return resp([]); locks.add(k); return resp([body]); }
  if (url.includes('/rest/v1/opsboss_records') && method === 'GET') { const range = (init.headers as Rec)?.Range || '0-999'; const colls = decodeURIComponent(url).match(/coll=in\.\(([^)]*)\)/)?.[1].split(',') || []; return resp(range.startsWith('0-') ? [...store.values()].filter(r => colls.includes(r.coll)) : []); }
  if (url.includes('/rest/v1/opsboss_records') && method === 'POST') { for (const r of body) store.set(key(r.coll, r.id), { coll: r.coll, id: r.id, data: r.data }); return resp(undefined, 201); }
  throw new Error('unexpected fetch ' + url);
}) as typeof fetch;
const ok = (c: unknown, m: string) => { if (!c) throw new Error('FAIL: ' + m); console.log('ok  -', m); };

const lead = (id: string, extra: Rec = {}) => ({ id, customerId: 'cu1', title: 'Solar 8 kW', division: 'solar', stage: 'new', stageAt: ago(1), value: 30000, source: 'Website', createdAt: ago(1), createdBy: 'rep@x.test', ...extra });
const cust = { id: 'cu1', name: 'Pat Lee', phone: '6175550100', email: 'pat@x.test' };

Deno.test('resume after delay: SMS through HighLevel, branch, move stage, cascade to another workflow', async () => {
  const wf1 = { id: 'w1', name: 'Follow up', active: true, activatedAt: ago(30), trigger: { type: 'lead.created' }, steps: [
    { type: 'delay', delay: { amount: 1, unit: 'days' } },
    { type: 'action', action: { type: 'message', channel: 'sms', body: 'Hi {{first_name}}, this is {{company}}' } },
    { type: 'branch', branch: { label: 'Still new', groups: [[{ field: 'stage', op: 'is', value: 'new' }]], yes: [{ type: 'action', action: { type: 'move_lead', stage: 'contacted' } }], no: [] } },
  ] };
  const wf2 = { id: 'w2', name: 'Contacted → task', active: true, activatedAt: ago(30), trigger: { type: 'lead.stage', stage: 'contacted' }, steps: [{ type: 'action', action: { type: 'task', title: 'Book visit for {{customer}}' } }] };
  const en = { id: 'en1', wfId: 'w1', kind: 'lead', recId: 'l1', status: 'waiting', path: [0], waitKey: '0', waitUntil: ago(0.01), log: [] };
  reset([['customers', cust], ['leads', lead('l1')], ['workflows', wf1], ['workflows', wf2], ['enrollments', en]]);
  const r: Rec = await new Engine(CID).run();
  ok(r.resumed === 1, 'waiting enrollment resumed');
  ok(ghlSent.length === 1 && ghlSent[0].message === 'Hi Pat, this is Nexis Power' && ghlSent[0].contactId === 'ghl-1', 'SMS sent through HighLevel with variables filled');
  ok(all('tasks').some(t => t.type === 'message' && t.done && t.sentVia === 'highlevel'), 'message task marked sent');
  ok(all('leads')[0].stage === 'contacted', 'branch YES moved the lead to Contacted');
  ok(all('tasks').some(t => t.title === 'Book visit for Pat Lee'), 'stage change started the second workflow');
  ok(all('enrollments').find(e => e.id === 'en1').status === 'done', 'first enrollment completed');
  ok(all('customers')[0].ghlId === 'ghl-1', 'HighLevel contact id saved on the customer');
  const again: Rec = await new Engine(CID).run();
  ok(again.resumed === 0 && ghlSent.length === 1, 'second run does nothing (no double send)');
});

Deno.test('time trigger: stale lead enrolls once; test mode does not send', async () => {
  const wf = { id: 'w3', name: 'Stale lead', active: true, activatedAt: ago(30), trigger: { type: 'time.lead_stale', days: 5 }, steps: [{ type: 'action', action: { type: 'task', title: 'Revive {{title}}' } }, { type: 'action', action: { type: 'message', channel: 'sms', body: 'Hi' } }] };
  reset([['customers', cust], ['leads', lead('l2', { stageAt: ago(10) })], ['leads', lead('l3', { stageAt: ago(2) })], ['workflows', wf]], { outboundLive: false });
  const r: Rec = await new Engine(CID).run();
  ok(r.enrolled === 1 && all('tasks').some(t => t.title === 'Revive Solar 8 kW'), 'only the lead stuck 10 days enrolls');
  ok(ghlSent.length === 0 && all('runs').some(x => x.status === 'test'), 'test mode: message prepared, not sent');
  ok(all('leads').find(l => l.id === 'l2')._wf['w3:new'], 'lead marked so the app won\'t enroll it again');
  const r2: Rec = await new Engine(CID).run();
  ok(r2.enrolled === 0, 'not enrolled twice');
});

Deno.test('steps the server cannot run are left for the app', async () => {
  const wf = { id: 'w4', name: 'Done → invoice', active: true, activatedAt: ago(30), trigger: { type: 'time.job_completed_ago', days: 0 }, steps: [{ type: 'action', action: { type: 'invoice_job' } }, { type: 'action', action: { type: 'task', title: 'After invoice' } }] };
  reset([['customers', cust], ['jobs', { id: 'j1', customerId: 'cu1', status: 'completed', completedAt: ago(0.5), items: [], techIds: [], createdAt: ago(5) }], ['workflows', wf]]);
  await new Engine(CID).run();
  const en = all('enrollments')[0];
  ok(en && en.needsApp && en.status === 'active' && en.path.join() === '0', 'enrollment waits for the app on "create invoice"');
  ok(!all('tasks').length, 'later steps did not run out of order');
});

Deno.test('business hours: message waits for the next open window', async () => {
  const today = new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short' });
  const tomorrow = (['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(today) + 1) % 7;
  const wf = { id: 'w5', name: 'Speed to lead', active: true, hoursOnly: true, activatedAt: ago(30), trigger: { type: 'lead.created' }, steps: [{ type: 'action', action: { type: 'message', channel: 'sms', body: 'Hi' } }] };
  reset([['customers', cust], ['leads', lead('l5', { createdBy: undefined, createdAt: ago(0.01) })], ['workflows', wf]], { wfHours: { from: '09:00', to: '17:00', days: [tomorrow] } });
  await new Engine(CID).run();
  const en = all('enrollments')[0];
  ok(en && en.status === 'waiting' && en.waitKey === '0#h', 'lead created outside the app is enrolled and the SMS waits');
  const w = new Date(en.waitUntil), hNY = w.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit' });
  ok(hNY === '09:00' && ghlSent.length === 0, 'waits until 09:00 New York time, nothing sent yet (' + w.toISOString() + ')');
});

Deno.test('delays with a time of day use the company time zone; leads created in the app are left to the app', async () => {
  const wf = { id: 'w6', name: 'Next morning', active: true, activatedAt: ago(30), trigger: { type: 'lead.created' }, steps: [{ type: 'delay', delay: { amount: 1, unit: 'days', time: '09:30' } }, { type: 'action', action: { type: 'task', title: 'x' } }] };
  reset([['customers', cust], ['leads', lead('l6', { createdBy: undefined, createdAt: ago(0.01) })], ['leads', lead('l7', { createdAt: ago(0.01) })], ['workflows', wf]]);
  await new Engine(CID).run();
  const E = all('enrollments');
  ok(E.length === 1 && E[0].recId === 'l6', 'only the lead created outside the app is enrolled by the server');
  ok(new Date(E[0].waitUntil).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit' }) === '09:30', 'delay "1 day at 09:30" lands at 09:30 New York time');
});
