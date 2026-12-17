/* Tasquill — CRM de operaciones para Solar, Roofing y HVAC.
   App de una sola página, sin dependencias. Los datos se guardan en localStorage del navegador. */
(() => {
'use strict';

/* ───────────── Utilidades ───────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const money = n => (n < 0 ? '-$' : '$') + Math.abs(Number(n || 0)).toLocaleString('en-US', { maximumFractionDigits: 0 });
const money2 = n => (n < 0 ? '-$' : '$') + Math.abs(Number(n || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kmoney = n => Math.abs(n) >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : Math.abs(n) >= 1e4 ? '$' + (n / 1e3).toFixed(1) + 'k' : money(n);
const pct = n => (isFinite(n) ? Math.round(n * 100) : 0) + '%';
const pct2 = n => (isFinite(n) ? (Math.round(n * 10000) / 100).toFixed(2) : '0.00') + '%';
const DAY = 864e5;
const sod = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const sameDay = (a, b) => a && b && sod(a).getTime() === sod(b).getTime();
const iso = d => new Date(d).toISOString();
const ymd = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const hm = d => { const x = new Date(d); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
const fDate = d => d ? new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fDay = d => new Date(d).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
const fTime = d => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const ago = d => { const s = (Date.now() - new Date(d)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min'; if (s < 86400) return Math.floor(s / 3600) + ' h'; return Math.floor(s / 86400) + ' d'; };
const weekStart = d => { const x = sod(d); const w = (x.getDay() + 6) % 7; return addDays(x, -w); };
const initials = n => String(n || '?').split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase();
const parseLocal = (dateStr, timeStr = '08:00') => { const [y, m, d] = dateStr.split('-').map(Number); const [h, mi] = timeStr.split(':').map(Number); return new Date(y, m - 1, d, h || 0, mi || 0); };

/* ───────────── Constantes de negocio ───────────── */
const DIV = {
  solar: { name: 'Solar', icon: '☀', color: '#f59e0b' },
  roofing: { name: 'Roofing', icon: '⌂', color: '#b45309' },
  hvac: { name: 'HVAC', icon: '❄', color: '#0ea5e9' },
};
const divPill = d => d && DIV[d] ? `<span class="pill"><span class="div-dot d-${d}"></span>${DIV[d].name}</span>` : '';
const JOB_ST = { unscheduled: ['Unscheduled', 'warn'], scheduled: ['Scheduled', 'info'], enroute: ['On the way', 'brand'], inprogress: ['In progress', 'brand'], completed: ['Completed', 'ok'], cancelled: ['Cancelled', 'bad'] };
const JOB_FLOW = ['unscheduled', 'scheduled', 'enroute', 'inprogress', 'completed'];
const EST_ST = { draft: ['Draft', ''], sent: ['Sent', 'info'], approved: ['Approved', 'ok'], declined: ['Declined', 'bad'] };
const INV_ST = { draft: ['Draft', ''], sent: ['Sent', 'info'], partial: ['Partially paid', 'warn'], paid: ['Paid', 'ok'], overdue: ['Overdue', 'bad'], void: ['Void', ''] };
// Un pipeline de ventas por servicio. Las claves de etapa son compartidas (new, visit, proposal, won, lost…)
// para que automatizaciones, HighLevel y reportes funcionen igual en los tres; cada servicio tiene sus propias etapas y nombres.
const SERVICE_PIPES_DEFAULT = {
  solar: [['new', 'New lead'], ['contacted', 'Contacting'], ['qualified', 'Qualified (bill received)'], ['visit', 'Site survey scheduled'], ['design', 'Design'], ['proposal', 'Proposal sent'], ['financing', 'Financing approval'], ['negotiation', 'Negotiation'], ['won', 'Contract signed'], ['nurture', 'Long-term follow-up'], ['lost', 'Lost']],
  hvac: [['new', 'New lead'], ['contacted', 'Contacting'], ['qualified', 'Qualified'], ['visit', 'Home assessment scheduled'], ['proposal', 'Proposal sent'], ['rebate', 'Rebate / HEAT Loan'], ['negotiation', 'Negotiation'], ['won', 'Contract signed'], ['nurture', 'Long-term follow-up'], ['lost', 'Lost']],
  roofing: [['new', 'New lead'], ['contacted', 'Contacting'], ['visit', 'Inspection scheduled'], ['measured', 'Measured / scoped'], ['proposal', 'Estimate sent'], ['insurance', 'Insurance claim'], ['negotiation', 'Negotiation'], ['won', 'Contract signed'], ['nurture', 'Long-term follow-up'], ['lost', 'Lost']],
};
const SERVICE_PIPES = JSON.parse(JSON.stringify(SERVICE_PIPES_DEFAULT));
// Todas las etapas de venta (para reportes y automatizaciones), con nombre genérico.
const STAGES = [['new', 'New lead'], ['contacted', 'Contacting'], ['qualified', 'Qualified'], ['visit', 'Visit / inspection scheduled'], ['design', 'Design'], ['measured', 'Measured / scoped'], ['proposal', 'Proposal sent'], ['financing', 'Financing approval'], ['rebate', 'Rebate / HEAT Loan'], ['insurance', 'Insurance claim'], ['negotiation', 'Negotiation'], ['won', 'Contract signed'], ['nurture', 'Long-term follow-up'], ['lost', 'Lost']];
const STAGES_DEFAULT = STAGES.map(x => [...x]);
// Pipeline de marketing (leads que entran desde HighLevel). Las claves de etapa son únicas entre pipelines.
const MKT_STAGES_DEFAULT = [['warm', 'Warm Leads'], ['mcontacted', 'Contacted'], ['mappt', 'Appointment Set'], ['qualified', 'Qualified'], ['notint', 'Not Interested']];
const MKT_STAGES = MKT_STAGES_DEFAULT.map(x => [...x]);
const PIPELINES = { solar: { name: 'Solar Pipeline', stages: SERVICE_PIPES.solar, entry: 'new', division: 'solar' }, hvac: { name: 'HVAC Pipeline', stages: SERVICE_PIPES.hvac, entry: 'new', division: 'hvac' }, roofing: { name: 'Roofing Pipeline', stages: SERVICE_PIPES.roofing, entry: 'new', division: 'roofing' }, marketing: { name: 'Marketing Leads', stages: MKT_STAGES, entry: 'warm', marketing: true } }; // reconstruido por applyPipelines()
const CLOSED = ['won', 'lost', 'notint'];
// Marketing si está en una etapa de marketing; si no, el pipeline de su servicio.
const pipeOf = (stage, division) => MKT_STAGES.some(x => x[0] === stage) ? 'marketing' : (SERVICE_PIPES[division] ? division : 'solar');
const leadPipe = l => (l.pipeline && PIPELINES[l.pipeline] && !MKT_STAGES.some(x => x[0] === l.stage)) ? l.pipeline : pipeOf(l.stage, l.division);
const stageName = (k, division) => ((SERVICE_PIPES[division] || []).find(x => x[0] === k) || [...STAGES, ...MKT_STAGES].find(x => x[0] === k) || [k, k])[1];
const ALL_STAGES = [...STAGES.map(([k, v]) => [k, 'Sales · ' + v]), ...MKT_STAGES.map(([k, v]) => [k, 'Marketing · ' + v])];
const stageOptionsFor = division => [...(SERVICE_PIPES[division] || STAGES).map(([k, v]) => [k, `${DIV[division] ? DIV[division].name : 'Sales'} · ${v}`]), ...MKT_STAGES.map(([k, v]) => [k, 'Marketing · ' + v])];
const SOURCES = ['HighLevel', 'Google', 'Referral', 'Facebook/Instagram', 'Door to door', 'Website', 'Yelp', 'Event', 'Repeat customer'];
// Valores antiguos (en español) que se migran a inglés al cargar
const SOURCE_EN = { 'Referido': 'Referral', 'Puerta a puerta': 'Door to door', 'Sitio web': 'Website', 'Evento': 'Event', 'Cliente recurrente': 'Repeat customer' };
const srcEN = s => SOURCE_EN[s] || s || '';
const PAY_METHODS = ['Card', 'ACH / Bank transfer', 'Check', 'Cash', 'Financing', 'Zelle'];
const PERMIT_TYPES = ['Building', 'Electrical', 'Roofing', 'Mechanical', 'Utility interconnection', 'PTO (Permission to Operate)', 'HOA'];
const PERMIT_TYPE_EN = { 'Construcción': 'Building', 'Eléctrico': 'Electrical', 'Techado': 'Roofing', 'Mecánico': 'Mechanical', 'Interconexión (utility)': 'Utility interconnection', 'PTO (permiso para operar)': 'PTO (Permission to Operate)' };
const PERMIT_ST = { todo: ['To submit', 'warn'], submitted: ['Submitted', 'info'], approved: ['Approved', 'ok'], inspection: ['Inspection scheduled', 'brand'], passed: ['Inspection passed', 'ok'], rejected: ['Rejected / corrections', 'bad'] };
const CHECKLISTS = {
  solar: ['Site survey and roof photos', 'Utility bill review', 'System design and layout', 'Contract signed', 'Building / electrical permit', 'Interconnection application', 'Equipment order', 'Racking and panel install', 'Inverter / microinverters and conduit', 'City inspection', 'Utility PTO', 'Monitoring activation and customer handoff'],
  roofing: ['Roof inspection and measurement', 'Damage photos (before)', 'Insurance claim / adjuster (if applicable)', 'Roofing permit', 'Material and dumpster delivery', 'Tear-off of existing roof', 'Deck inspection and wood replacement', 'Underlayment, ice & water, flashing', 'Shingle / metal install', 'Magnet sweep cleanup and photos (after)', 'Final inspection', 'Warranty registration'],
  hvac: ['System diagnosis', 'Refrigerant pressure check', 'Coil cleaning', 'Filter change', 'Capacitor and contactor check', 'Thermostat test', 'Supply/return temperature reading', 'Condensate drain check', 'Customer recommendations', 'Photos and customer signature'],
};
const STORE_KEY = 'opsboss.v1';

/* ───────────── Datos ───────────── */
let db;
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function seed() {
  const R = rng(42), pick = a => a[Math.floor(R() * a.length)], now = new Date(), ws = weekStart(now);
  const d = {
    settings: { lang: 'en', company: 'Nexis Power', phone: '(555) 210-4400', email: 'office@nexispower.com', address: '1200 Energy Way, Suite 4', license: 'Lic. #C-10 / C-39 / C-20', taxRate: 0, apr: 7.99, term: 120, counters: { est: 1040, job: 2100, inv: 3050 }, terms: 'Payment due within 15 days. Workmanship warranty per contract.' },
    techs: [], customers: [], leads: [], estimates: [], jobs: [], invoices: [], plans: [], permits: [], pricebook: [], activity: [],
  };
  d.techs = [
    { id: 't1', name: 'Carlos Méndez', role: 'Solar install lead', division: 'solar', color: '#f59e0b', phone: '(555) 301-1101' },
    { id: 't2', name: 'Andrea Ruiz', role: 'Solar electrician', division: 'solar', color: '#eab308', phone: '(555) 301-1102' },
    { id: 't3', name: 'Mike Johnson', role: 'Roofing foreman', division: 'roofing', color: '#b45309', phone: '(555) 301-1103' },
    { id: 't4', name: 'Luis Herrera', role: 'Roofer', division: 'roofing', color: '#a16207', phone: '(555) 301-1104' },
    { id: 't5', name: 'Sara Kim', role: 'HVAC technician', division: 'hvac', color: '#0ea5e9', phone: '(555) 301-1105' },
    { id: 't6', name: 'Diego Torres', role: 'HVAC technician', division: 'hvac', color: '#06b6d4', phone: '(555) 301-1106' },
  ];
  d.pricebook = [
    ['solar', '410W monocrystalline solar panel (installed)', 'panel', 820, 430], ['solar', 'Microinverter', 'each', 260, 160], ['solar', '7.6kW string inverter', 'each', 2900, 1800], ['solar', '13.5 kWh battery', 'each', 13500, 9200], ['solar', 'Racking and mounting per panel', 'panel', 95, 45], ['solar', '200A main panel upgrade', 'job', 3200, 1400], ['solar', 'Permits and engineering', 'job', 1200, 600], ['solar', 'Monitoring and app', 'job', 0, 0],
    ['roofing', 'Architectural asphalt shingle (per square)', 'square', 520, 260], ['roofing', 'Standing seam metal roof (per square)', 'square', 1150, 620], ['roofing', 'Tear-off and disposal (per square)', 'square', 95, 40], ['roofing', 'Plywood replacement (sheet)', 'sheet', 85, 38], ['roofing', 'Ice & water shield (roll)', 'roll', 140, 70], ['roofing', 'Ridge vent (linear ft)', 'ft', 12, 5], ['roofing', 'Chimney flashing', 'each', 450, 120], ['roofing', 'Leak repair', 'job', 650, 180], ['roofing', 'Seamless gutters (linear ft)', 'ft', 14, 6],
    ['hvac', 'Diagnostic visit', 'visit', 89, 20], ['hvac', 'AC + heating maintenance', 'visit', 179, 45], ['hvac', 'Dual run capacitor', 'each', 245, 35], ['hvac', 'R-454B refrigerant recharge (lb)', 'lb', 140, 45], ['hvac', 'Smart thermostat installed', 'each', 395, 160], ['hvac', '3 ton 16 SEER2 heat pump (installed)', 'system', 11800, 6900], ['hvac', '4 ton 18 SEER2 split system (installed)', 'system', 15400, 8900], ['hvac', 'Ductless mini-split, 1 zone', 'system', 5200, 2700], ['hvac', 'Duct cleaning', 'job', 550, 150], ['hvac', 'Blower motor', 'each', 690, 220],
  ].map(([division, name, unit, price, cost]) => ({ id: uid(), division, name, unit, price, cost }));
  const people = ['María González', 'James Carter', 'Rosa Martínez', 'Kevin Nguyen', 'Patricia Lopez', 'Robert Williams', 'Elena Vargas', 'David Chen', 'Lucía Fernández', 'Thomas Brown', 'Gabriela Soto', 'Brian Miller', 'Ana Castillo', 'Steven Davis', 'Valeria Rojas', 'Mark Wilson', 'Isabel Moreno', 'Jason Lee'];
  const streets = ['Oak St', 'Maple Ave', 'Sunset Blvd', 'Pine Rd', 'Cedar Ln', 'Willow Dr', 'Elm St', 'Lakeview Ct', 'Highland Ave', 'River Rd'];
  const cities = ['Riverside', 'Corona', 'Ontario', 'Fontana', 'Moreno Valley', 'Rancho Cucamonga'];
  d.customers = people.map((name, i) => ({
    id: 'c' + (i + 1), name, phone: `(555) ${400 + i}-${String(1000 + i * 37).slice(-4)}`, email: name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '.') + '@mail.com',
    address: `${100 + Math.floor(R() * 8900)} ${pick(streets)}`, city: pick(cities), zip: String(91700 + Math.floor(R() * 200)),
    source: pick(SOURCES), tags: [], createdAt: iso(addDays(now, -Math.floor(R() * 400) - 20)), notes: '',
    property: { roofType: pick(['Asphalt shingle', 'Clay tile', 'Metal', 'Flat / TPO']), roofAge: 5 + Math.floor(R() * 20), sqft: 1400 + Math.floor(R() * 2200), utility: pick(['SCE', 'SDG&E', 'PG&E', 'IID']), avgBill: 120 + Math.floor(R() * 260), stories: R() > .7 ? 2 : 1 },
    equipment: [],
  }));
  const C = d.customers;
  C[2].equipment.push({ id: uid(), type: 'Heat pump', brand: 'Carrier', model: '25VNA4', serial: 'CR2291XK', installed: ymd(addDays(now, -900)), warranty: ymd(addDays(now, 2700)) });
  C[5].equipment.push({ id: uid(), type: 'Solar system 8.2 kW', brand: 'REC / Enphase', model: 'Alpha Pure 410 / IQ8+', serial: 'SYS-55102', installed: ymd(addDays(now, -400)), warranty: ymd(addDays(now, 8700)) });
  C[0].equipment.push({ id: uid(), type: 'AC split 3 ton', brand: 'Trane', model: 'XR16', serial: 'TR88123', installed: ymd(addDays(now, -3200)), warranty: ymd(addDays(now, -100)) });

  const leadDefs = [
    [6, 'solar', 'Solar system + battery', 34000, 'new'], [7, 'roofing', 'Hail damage roof replacement', 18500, 'new'], [8, 'hvac', 'AC not cooling', 450, 'contacted'],
    [9, 'solar', '10 kW solar quote', 29500, 'contacted'], [10, 'roofing', 'Roof leak inspection', 900, 'visit'], [11, 'hvac', 'Full system replacement', 15400, 'visit'],
    [12, 'solar', 'Commercial warehouse solar', 96000, 'proposal'], [13, 'roofing', 'New metal roof', 31000, 'proposal'], [14, 'hvac', 'Garage mini-split', 5200, 'won'],
    [15, 'solar', 'Panels for new home', 24000, 'lost'], [16, 'roofing', 'Gutters and fascia', 3200, 'new'], [17, 'hvac', 'Maintenance plan', 199, 'contacted'],
  ];
  d.leads = leadDefs.map(([ci, division, title, value, stage], i) => ({ id: uid(), customerId: C[ci].id, division, title, value, stage, source: C[ci].source, createdAt: iso(addDays(now, -i * 2 - 1)), next: ymd(addDays(now, (i % 5) - 1)), notes: '' }));

  const mkItems = (division, list) => list.map(([idx, qty]) => { const p = d.pricebook.filter(x => x.division === division)[idx]; return { id: uid(), name: p.name, qty, price: p.price, cost: p.cost }; });
  const estDefs = [
    [0, 'solar', '8.2 kW solar system', 'sent', [[[0, 20], [1, 20], [4, 20], [6, 1]], [[0, 20], [1, 20], [4, 20], [6, 1], [3, 1]]], -3],
    [1, 'roofing', '24-square roof replacement', 'approved', [[[0, 24], [2, 24], [4, 3]], [[1, 24], [2, 24], [4, 3]]], -12],
    [2, 'hvac', 'Heat pump replacement', 'approved', [[[5, 1], [4, 1]], [[6, 1], [4, 1]]], -20],
    [3, 'solar', '6 kW solar + 200A panel', 'draft', [[[0, 15], [1, 15], [4, 15], [5, 1], [6, 1]]], -1],
    [4, 'roofing', 'Leak repair and flashing', 'sent', [[[7, 1], [6, 1]]], -6],
    [5, 'hvac', 'Thermostat + maintenance', 'declined', [[[4, 1], [1, 1]]], -25],
    [6, 'solar', '11 kW solar with battery', 'sent', [[[0, 27], [2, 1], [4, 27], [6, 1]], [[0, 27], [2, 1], [4, 27], [6, 1], [3, 1]]], -9],
    [7, 'hvac', 'Mini-split, 1 zone', 'approved', [[[7, 1]]], -15],
  ];
  const optNames = ['Good', 'Better', 'Best'];
  d.estimates = estDefs.map(([ci, division, title, status, opts, off]) => ({
    id: uid(), number: 'E-' + (++d.settings.counters.est), customerId: C[ci].id, division, title, status, createdAt: iso(addDays(now, off)), validUntil: ymd(addDays(now, off + 30)),
    options: opts.map((items, k) => ({ id: uid(), name: optNames[k], items: mkItems(division, items) })), selected: status === 'approved' ? 0 : null, notes: '', deposit: division === 'solar' ? 10 : division === 'roofing' ? 30 : 0,
  }));
  d.estimates.forEach(e => { if (e.status === 'approved') e.selected = e.options.length - 1; });

  const jobDefs = [
    [1, 'roofing', 'Roof replacement — Carter', ['t3', 't4'], 0, 7, 9, 'inprogress'], [2, 'hvac', 'Heat pump install', ['t5'], 0, 8, 6, 'completed'],
    [0, 'hvac', 'Annual AC maintenance', ['t6'], 0, 13, 1.5, 'scheduled'], [5, 'solar', 'Panel cleaning and inspection', ['t2'], 1, 9, 2, 'scheduled'],
    [8, 'hvac', 'Diagnosis: AC not cooling', ['t6'], 1, 10, 1.5, 'scheduled'], [7, 'hvac', 'Mini-split install', ['t5'], 1, 8, 7, 'scheduled'],
    [9, 'solar', 'Site survey 10 kW', ['t1'], 2, 9, 2, 'scheduled'], [10, 'roofing', 'Roof leak inspection', ['t3'], 2, 14, 1.5, 'scheduled'],
    [11, 'hvac', 'System replacement assessment', ['t5'], 3, 11, 2, 'scheduled'], [12, 'solar', 'Solar install 8.2 kW', ['t1', 't2'], 3, 7, 9, 'scheduled'],
    [13, 'roofing', 'Gutter install', ['t4'], 4, 8, 5, 'scheduled'], [14, 'hvac', 'Membership maintenance', ['t6'], 4, 9, 1.5, 'scheduled'],
    [3, 'solar', 'City solar inspection', ['t2'], -2, 10, 2, 'completed'], [4, 'roofing', 'Leak repair', ['t4'], -1, 9, 3, 'completed'],
    [15, 'hvac', 'Capacitor replacement', ['t5'], -1, 15, 1, 'completed'], [16, 'roofing', 'New roof estimate', [], null, 0, 1.5, 'unscheduled'],
    [17, 'hvac', 'Heating check', [], null, 0, 1.5, 'unscheduled'], [6, 'solar', 'Design and permits 11 kW', [], null, 0, 3, 'unscheduled'],
  ];
  const todayIdx = (now.getDay() + 6) % 7;
  d.jobs = jobDefs.map(([ci, division, title, techIds, dayOff, hour, dur, status]) => {
    let start = null;
    if (dayOff !== null) { const base = addDays(sod(now), dayOff); base.setHours(hour, 0, 0, 0); start = iso(base); }
    const pb = d.pricebook.filter(x => x.division === division);
    const items = division === 'hvac' ? [{ id: uid(), name: pb[1].name, qty: 1, price: pb[1].price, cost: pb[1].cost }] : division === 'roofing' ? [{ id: uid(), name: pb[7].name, qty: 1, price: pb[7].price, cost: pb[7].cost }] : [{ id: uid(), name: pb[6].name, qty: 1, price: pb[6].price, cost: pb[6].cost }];
    const cl = CHECKLISTS[division].map(t => ({ id: uid(), t, done: status === 'completed' }));
    return { id: uid(), number: 'J-' + (++d.settings.counters.job), customerId: C[ci].id, division, title, techIds, start, duration: dur, status, items, checklist: cl, notes: '', photos: [], estimateId: null, createdAt: iso(addDays(now, -5)) };
  });
  void todayIdx; void ws;
  // vincular trabajos con estimados aprobados
  const appr = d.estimates.filter(e => e.status === 'approved');
  appr.forEach(e => { const j = d.jobs.find(j => j.customerId === e.customerId && j.division === e.division); if (j) { j.estimateId = e.id; j.items = e.options[e.selected].items.map(x => ({ ...x, id: uid() })); } });
  d.jobs[0].checklist.forEach((c, i) => c.done = i < 6);

  // facturas históricas (6 meses) para reportes
  const invDefs = [];
  for (let m = 5; m >= 0; m--) {
    const n = 4 + Math.floor(R() * 3);
    for (let k = 0; k < n; k++) {
      const division = pick(['solar', 'roofing', 'hvac', 'hvac']);
      const amt = division === 'solar' ? 18000 + R() * 20000 : division === 'roofing' ? 6000 + R() * 18000 : 180 + R() * 9000;
      const dt = new Date(now.getFullYear(), now.getMonth() - m, 1 + Math.floor(R() * 26));
      if (dt > now) continue;
      invDefs.push({ division, amt: Math.round(amt), dt, ci: Math.floor(R() * C.length) });
    }
  }
  d.invoices = invDefs.map(({ division, amt, dt, ci }, i) => {
    const age = (now - dt) / DAY;
    const paidFull = age > 45 || R() > 0.35;
    const inv = { id: uid(), number: 'F-' + (++d.settings.counters.inv), customerId: C[ci].id, jobId: null, division, items: [{ id: uid(), name: division === 'solar' ? 'Solar system installed' : division === 'roofing' ? 'Roofing work' : 'HVAC service', qty: 1, price: amt, cost: Math.round(amt * (0.5 + R() * 0.15)) }], status: 'sent', createdAt: iso(dt), due: ymd(addDays(dt, 15)), payments: [] };
    if (paidFull) inv.payments.push({ id: uid(), amount: amt, date: iso(addDays(dt, Math.min(age, 3 + Math.floor(R() * 12)))), method: pick(PAY_METHODS) });
    else if (R() > 0.5) inv.payments.push({ id: uid(), amount: Math.round(amt * 0.3), date: iso(addDays(dt, 1)), method: 'Card' });
    void i; return inv;
  });
  // factura del trabajo completado de HVAC
  const doneJob = d.jobs[1];
  d.invoices.push({ id: uid(), number: 'F-' + (++d.settings.counters.inv), customerId: doneJob.customerId, jobId: doneJob.id, division: 'hvac', items: doneJob.items.map(x => ({ ...x, id: uid() })), status: 'draft', createdAt: iso(now), due: ymd(addDays(now, 15)), payments: [] });
  doneJob.invoiceId = d.invoices[d.invoices.length - 1].id;

  d.plans = [
    [0, 'HVAC Comfort Annual', 19, 'month'], [2, 'HVAC Comfort Annual', 19, 'month'], [14, 'HVAC Comfort Premium', 29, 'month'], [5, 'Solar Care (cleaning + monitoring)', 249, 'year'], [11, 'HVAC Comfort Annual', 199, 'year'], [1, 'Roof Shield (annual inspection)', 149, 'year'],
  ].map(([ci, name, price, interval], i) => ({ id: uid(), customerId: C[ci].id, name, price, interval, division: name.includes('HVAC') ? 'hvac' : name.includes('Solar') ? 'solar' : 'roofing', status: 'active', startDate: ymd(addDays(now, -200 - i * 30)), nextVisit: ymd(addDays(now, i * 9 - 6)), visitsPerYear: name.includes('Premium') ? 3 : 2 }));

  const solarJob = d.jobs.find(j => j.title.startsWith('Solar install'));
  const roofJob = d.jobs[0];
  d.permits = [
    { id: uid(), jobId: solarJob.id, type: 'Electrical', jurisdiction: 'City of ' + C[12].city, number: 'BE-26-4471', status: 'approved', submitted: ymd(addDays(now, -18)), updated: ymd(addDays(now, -4)), notes: '' },
    { id: uid(), jobId: solarJob.id, type: 'Utility interconnection', jurisdiction: C[12].property.utility, number: 'NEM-88123', status: 'submitted', submitted: ymd(addDays(now, -10)), updated: ymd(addDays(now, -10)), notes: 'NEM 3.0 / net billing' },
    { id: uid(), jobId: roofJob.id, type: 'Roofing', jurisdiction: 'City of ' + C[1].city, number: 'RF-26-1029', status: 'inspection', submitted: ymd(addDays(now, -9)), updated: ymd(addDays(now, -1)), notes: 'Deck inspection tomorrow' },
    { id: uid(), jobId: d.jobs[17].id, type: 'Building', jurisdiction: 'City of ' + C[6].city, number: '', status: 'todo', submitted: '', updated: ymd(now), notes: 'Missing structural engineering letter' },
    { id: uid(), jobId: d.jobs[12].id, type: 'PTO (Permission to Operate)', jurisdiction: C[3].property.utility, number: 'PTO-55621', status: 'submitted', submitted: ymd(addDays(now, -2)), updated: ymd(addDays(now, -2)), notes: '' },
  ];
  d.activity = [
    ['Payment received from ' + C[4].name, -0.1], ['Estimate ' + d.estimates[0].number + ' sent to ' + C[0].name, -0.3], ['New lead: ' + C[6].name + ' (Solar)', -0.6], ['Job completed: Heat pump install', -1], ['Permit RF-26-1029 inspection scheduled', -1.4],
  ].map(([text, off]) => ({ id: uid(), text, ts: iso(new Date(Date.now() + off * DAY)) }));
  d.workflows = wfTemplates().slice(0, 6).map(t => ({ id: uid(), ...t, active: true, activatedAt: iso(now), createdAt: iso(now), runs: 0, lastRun: null }));
  d.tasks = [
    { id: uid(), title: 'Call ' + C[6].name + ' — Solar system + battery', due: ymd(now), assignee: '', done: false, customerId: C[6].id, link: { kind: 'customer', id: C[6].id }, wf: d.workflows[0].name, createdAt: iso(now) },
    { id: uid(), type: 'message', channel: 'sms', title: 'Send SMS to ' + C[0].name, body: 'Hi ' + C[0].name.split(' ')[0] + ', did you get a chance to review estimate ' + d.estimates[0].number + ' from ' + d.settings.company + '? Happy to answer any questions or walk you through financing options.', due: ymd(now), assignee: '', done: false, customerId: C[0].id, link: { kind: 'estimate', id: d.estimates[0].id }, wf: d.workflows[1].name, createdAt: iso(now) },
    { id: uid(), title: 'Schedule site survey — ' + C[12].name, due: ymd(addDays(now, -1)), assignee: 't1', done: false, customerId: C[12].id, link: { kind: 'customer', id: C[12].id }, wf: d.workflows[2].name, createdAt: iso(addDays(now, -2)) },
    { id: uid(), title: 'Confirm shingle delivery with supplier', due: ymd(addDays(now, 2)), assignee: 't3', done: false, customerId: C[1].id, link: { kind: 'customer', id: C[1].id }, createdAt: iso(now) },
  ];
  return d;
}

function normalize(d) {
  ['customers', 'leads', 'estimates', 'jobs', 'invoices', 'plans', 'permits', 'pricebook', 'techs', 'activity', 'tasks', 'pos', 'bills', 'ledger', 'exceptions', 'runs', 'alerts', 'appts', 'tickets', 'warranties', 'comp', 'enrollments'].forEach(k => d[k] = d[k] || []);
  migrateComp(d);
  if (!d.workflows) d.workflows = wfTemplates().slice(0, 6).map(t => wfFromTemplate(t));
  if (d.settings && migrateEn(d)) d._migrated = true;
  return d;
}
function load() {
  try { const raw = localStorage.getItem(STORE_KEY); if (raw) { const d = normalize(JSON.parse(raw)); if (d._migrated) { delete d._migrated; localStorage.setItem(STORE_KEY, JSON.stringify(d)); } return d; } } catch (e) { /* sin acceso */ }
  return seed();
}
function save() {
  leadTaskIdx = null;
  if (cloud.on) { setSync('saving'); clearTimeout(cloud.timer); cloud.timer = setTimeout(sync, 450); return; }
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch (e) { toast('Could not save locally (storage full or blocked).'); }
}
function log(text) { db.activity.unshift({ id: uid(), text, ts: iso(new Date()), by: cloud.user ? cloud.user.email : undefined }); db.activity = db.activity.slice(0, 200); }
function blankDb() { const d = seed(); return { ...d, techs: [], customers: [], leads: [], estimates: [], jobs: [], invoices: [], plans: [], permits: [], activity: [], tasks: [], workflows: d.workflows.map(w => ({ ...w, runs: 0, lastRun: null })) }; }

/* ───────────── Migración de datos a inglés (una sola vez) ───────────── */
const ROOF_EN = { 'Teja asfáltica': 'Asphalt shingle', 'Teja de barro': 'Clay tile', 'Teja de concreto': 'Concrete tile', 'Plano / TPO': 'Flat / TPO', 'Madera': 'Wood shake' };
const PAY_EN = { 'Tarjeta': 'Card', 'ACH / Transferencia': 'ACH / Bank transfer', 'Efectivo': 'Cash', 'Financiamiento': 'Financing', 'Pago en línea (Stripe)': 'Online payment (Stripe)', 'Tarjeta (en línea)': 'Card (online)' };
const ROLE_EN = { 'Líder instalación solar': 'Solar install lead', 'Electricista solar': 'Solar electrician', 'Capataz de techado': 'Roofing foreman', 'Techador': 'Roofer', 'Técnica HVAC': 'HVAC technician', 'Técnico HVAC': 'HVAC technician' };
const PLAN_EN = { 'Confort Anual HVAC': 'HVAC Comfort Annual', 'Confort Premium HVAC': 'HVAC Comfort Premium', 'Solar Care (limpieza + monitoreo)': 'Solar Care (cleaning + monitoring)', 'Roof Shield (inspección anual)': 'Roof Shield (annual inspection)' };
const UNIT_EN = { unidad: 'each', trabajo: 'job', hoja: 'sheet', rollo: 'roll', pie: 'ft', visita: 'visit', sistema: 'system' };
const PB_EN = {
  'Panel solar 410W monocristalino (instalado)': '410W monocrystalline solar panel (installed)', 'Microinversor': 'Microinverter', 'Inversor string 7.6kW': '7.6kW string inverter', 'Batería 13.5 kWh': '13.5 kWh battery', 'Racking y montaje por panel': 'Racking and mounting per panel', 'Actualización de panel eléctrico 200A': '200A main panel upgrade', 'Permisos e ingeniería': 'Permits and engineering', 'Monitoreo y app': 'Monitoring and app',
  'Teja asfáltica arquitectónica (por square)': 'Architectural asphalt shingle (per square)', 'Techo de metal standing seam (por square)': 'Standing seam metal roof (per square)', 'Remoción y disposición (por square)': 'Tear-off and disposal (per square)', 'Reemplazo de plywood (hoja)': 'Plywood replacement (sheet)', 'Ice & water shield (rollo)': 'Ice & water shield (roll)', 'Ventilación de cumbrera (pie lineal)': 'Ridge vent (linear ft)', 'Flashing de chimenea': 'Chimney flashing', 'Reparación de fuga': 'Leak repair', 'Canaletas seamless (pie lineal)': 'Seamless gutters (linear ft)',
  'Visita de diagnóstico': 'Diagnostic visit', 'Mantenimiento AC + calefacción': 'AC + heating maintenance', 'Capacitor dual': 'Dual run capacitor', 'Recarga de refrigerante R-454B (lb)': 'R-454B refrigerant recharge (lb)', 'Termostato inteligente instalado': 'Smart thermostat installed', 'Bomba de calor 3 ton 16 SEER2 (instalada)': '3 ton 16 SEER2 heat pump (installed)', 'Sistema split 4 ton 18 SEER2 (instalado)': '4 ton 18 SEER2 split system (installed)', 'Mini-split ductless 1 zona': 'Ductless mini-split, 1 zone', 'Limpieza de ductos': 'Duct cleaning', 'Motor de ventilador': 'Blower motor',
};
const CHECK_ES = {
  solar: ['Site survey y fotos del techo', 'Revisión de factura eléctrica', 'Diseño y layout del sistema', 'Contrato firmado', 'Permiso de construcción / eléctrico', 'Solicitud de interconexión', 'Pedido de equipos', 'Instalación de racking y paneles', 'Inversor / microinversores y conduit', 'Inspección de la ciudad', 'PTO de la utility', 'Activación del monitoreo y entrega al cliente'],
  roofing: ['Inspección y medición del techo', 'Fotos de daños (antes)', 'Reclamo de seguro / ajustador (si aplica)', 'Permiso de techado', 'Entrega de materiales y dumpster', 'Remoción del techo existente', 'Inspección de deck y reemplazo de madera', 'Underlayment, ice & water, flashing', 'Instalación de tejas / metal', 'Limpieza con imán y fotos (después)', 'Inspección final', 'Registro de garantía'],
  hvac: ['Diagnóstico del sistema', 'Revisión de presión de refrigerante', 'Limpieza de serpentines', 'Cambio de filtro', 'Revisión de capacitores y contactores', 'Prueba de termostato', 'Medición de temperatura de suministro/retorno', 'Revisión de drenaje de condensado', 'Recomendaciones al cliente', 'Fotos y firma del cliente'],
};
const OPT_EN = { 'Bueno': 'Good', 'Mejor': 'Better', 'Óptimo': 'Best' };
const TERMS_ES = 'Pago debido a 15 días. Garantía de mano de obra según contrato.';
// Traduce los valores por defecto que venían en español. Devuelve true si cambió algo.
function migrateEn(d) {
  if (!d || !d.settings || d.settings.lang === 'en') return false;
  const tr = (map, v) => (v != null && map[v]) || v, tpls = wfTemplates();
  d.customers.forEach(c => { c.source = srcEN(c.source); if (c.property) c.property.roofType = tr(ROOF_EN, c.property.roofType); });
  d.leads.forEach(l => { l.source = srcEN(l.source); });
  d.permits.forEach(p => { p.type = tr(PERMIT_TYPE_EN, p.type); });
  d.pricebook.forEach(p => { p.name = tr(PB_EN, p.name); p.unit = tr(UNIT_EN, p.unit); });
  d.techs.forEach(t => { t.role = tr(ROLE_EN, t.role); });
  d.plans.forEach(p => { p.name = tr(PLAN_EN, p.name); });
  d.invoices.forEach(i => (i.payments || []).forEach(p => { p.method = tr(PAY_EN, p.method); }));
  d.jobs.forEach(j => (j.checklist || []).forEach(c => { const k = (CHECK_ES[j.division] || []).indexOf(c.t); if (k >= 0) c.t = CHECKLISTS[j.division][k]; }));
  d.estimates.forEach(e => (e.options || []).forEach(o => { o.name = tr(OPT_EN, o.name); }));
  const TASK_ES = [[/^Enviar SMS a /, 'Send SMS to '], [/^Enviar email a /, 'Send email to '], [/^Llamar para cobrar /, 'Collections call for '], [/^Llamar a /, 'Call '], [/^Dar seguimiento al estimado (\S+) de /, 'Follow up on estimate $1 for '], [/^Agendar site survey — /, 'Schedule site survey — '], [/^Diseño y paquete de permisos — /, 'Design and permit package — '], [/^Enviar solicitud de interconexión — /, 'Submit interconnection application — '], [/^Solicitar permiso de techado — /, 'Apply for roofing permit — '], [/^Ordenar materiales y dumpster — /, 'Order materials and dumpster — '], [/^Agendar visita de membresía — /, 'Schedule membership visit — '], [/^Reactivar lead estancado: /, 'Revive stale lead: '], [/^Confirmar entrega de tejas con proveedor$/, 'Confirm shingle delivery with supplier']];
  d.tasks.forEach(t => { for (const [re, en] of TASK_ES) t.title = String(t.title || '').replace(re, en); if (t.wf) { const k = WF_TEMPLATE_ES.indexOf(t.wf); if (k >= 0) t.wf = tpls[k].name; } });
  d.workflows.forEach(w => { const k = WF_TEMPLATE_ES.indexOf(w.name); if (k >= 0) { const t = tpls[k]; Object.assign(w, { name: t.name, trigger: { ...t.trigger, days: w.trigger.days ?? t.trigger.days }, cond: { ...t.cond }, actions: JSON.parse(JSON.stringify(t.actions)) }); } else if (w.cond && w.cond.source) w.cond.source = srcEN(w.cond.source); });
  if (d.settings.terms === TERMS_ES) d.settings.terms = 'Payment due within 15 days. Workmanship warranty per contract.';
  d.settings.lang = 'en';
  return true;
}

/* ───────────── Nube (Supabase) ───────────── */
const CFG = window.OPSBOSS_CONFIG || {};
const COLLS = ['customers', 'leads', 'estimates', 'comp', 'jobs', 'invoices', 'plans', 'permits', 'portals', 'pricebook', 'techs', 'activity', 'workflows', 'tasks', 'pos', 'bills', 'ledger', 'exceptions', 'runs', 'alerts', 'appts', 'tickets', 'warranties', 'enrollments', 'compdocs'];
const TABLE = 'opsboss_records';
// Marca de la app (Tasquill): pluma con check de tarea.
const LOGO_GLYPH = '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><path d="M51 9C36 11 24 21 20 37l-2 8 8-2c15-4 24-16 25-34z" fill="#fff"/><path d="M48 12 21 43" stroke="#6d4ae6" stroke-width="2.4" stroke-linecap="round"/><path d="M30 24l6 1M26 30l6 1M36 19l5 0.5" stroke="#6d4ae6" stroke-width="2" stroke-linecap="round"/><path d="M19 45l-5 6" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><circle cx="47" cy="49" r="6.5" fill="#fbbf24"/></svg>';
const ROLE_LABEL = { owner: 'CEO / Owner', admin: 'Admin (direction)', ops_manager: 'Operations manager', sales_manager: 'Sales manager', sales: 'Sales rep', ops: 'Operations', scheduler: 'Scheduler', purchasing: 'Material organizer', finance: 'Accounting', marketing: 'Marketing', office: 'Office', tech: 'Field technician', sub: 'Contractor' };
// Oficio de técnicos y contratistas (electricista solar, de HVAC o roofer).
const TRADES = [['solar_elec', 'Solar electrician', 'solar'], ['hvac_elec', 'HVAC electrician', 'hvac'], ['roofer', 'Roofer', 'roofing'], ['laborer', 'Laborer / helper', '']];
const tradeName = k => (TRADES.find(t => t[0] === k) || [])[1] || '';
// Rol "base" para tableros y listas: los roles nuevos se comportan como uno existente.
const ROLE_PERSONA = { ops_manager: 'ops', scheduler: 'ops', sales_manager: 'sales', marketing: 'sales' };
const cloud = { on: false, sb: null, user: null, role: null, company: null, superadmin: false, shadow: new Map(), timer: null, busy: false, again: false, pendingRender: false };
const canon = v => JSON.stringify(v, (k, val) => val && typeof val === 'object' && !Array.isArray(val) ? Object.keys(val).sort().reduce((o, key) => (o[key] = val[key], o), {}) : val);
const SEP = '\u0001';
const PRIVATE_SETTINGS = ['commRules', 'techRates', 'repPlans'];
function snapshot() {
  const m = new Map();
  COLLS.forEach(c => { if (c === 'comp' && !canRates()) return; (db[c] || []).forEach(r => { if (r && r.id) m.set(c + SEP + r.id, canon(r)); }); });
  if (db.settings) {
    const main = { ...db.settings }; PRIVATE_SETTINGS.forEach(k => delete main[k]); m.set('settings' + SEP + 'main', canon(main));
    if (canRates()) { const pv = {}; PRIVATE_SETTINGS.forEach(k => { if (db.settings[k] !== undefined) pv[k] = db.settings[k]; }); m.set('settings' + SEP + 'private', canon(pv)); }
  }
  return m;
}
function setSync(st, msg) {
  const el = $('#syncStatus'); if (!el) return;
  const txt = { ok: 'Synced', saving: 'Saving…', error: 'Sync error', local: 'Local mode', offline: 'Offline' }[st];
  el.className = 'sync ' + st; el.textContent = txt; el.title = msg || txt;
}
async function sync() {
  if (!cloud.on) return;
  if (cloud.busy) { cloud.again = true; return; }
  cloud.busy = true; setSync('saving');
  try {
    const cur = snapshot(), ups = [], dels = {}, rejected = [];
    for (const [k, v] of cur) if (cloud.shadow.get(k) !== v) { const [coll, id] = k.split(SEP); ups.push({ coll, id, data: JSON.parse(v), _k: k, _v: v }); }
    for (const k of cloud.shadow.keys()) if (!cur.has(k)) { const [coll, id] = k.split(SEP); (dels[coll] = dels[coll] || []).push(id); }
    for (let i = 0; i < ups.length; i += 200) {
      const chunk = ups.slice(i, i + 200);
      const { error } = await cloud.sb.from(TABLE).upsert(chunk.map(({ coll, id, data }) => withCo({ coll, id, data })));
      if (error) {
        if (!permErr(error)) throw error;
        for (const u of chunk) {
          const { error: e1 } = await cloud.sb.from(TABLE).upsert([withCo({ coll: u.coll, id: u.id, data: u.data })]);
          if (e1 && !permErr(e1)) throw e1;
          cloud.shadow.set(u._k, u._v); if (e1) rejected.push(u);
        }
      } else chunk.forEach(u => cloud.shadow.set(u._k, u._v));
      if (chunk.some(u => u.coll === 'jobs' || u.coll === 'appts')) gcalSoon();
    }
    for (const [coll, ids] of Object.entries(dels)) for (let i = 0; i < ids.length; i += 200) {
      const part = ids.slice(i, i + 200);
      const { error } = await coEq(cloud.sb.from(TABLE).delete()).eq('coll', coll).in('id', part);
      if (error) throw error;
      part.forEach(id => cloud.shadow.delete(coll + SEP + id));
    }
    setSync('ok');
    if (rejected.length) rejectedRows(rejected);
  } catch (e) {
    console.error('Tasquill sync', e);
    setSync(navigator.onLine === false ? 'offline' : 'error', e.message || String(e));
    clearTimeout(cloud.timer); cloud.timer = setTimeout(sync, 5000);
  } finally {
    cloud.busy = false;
    if (cloud.again) { cloud.again = false; sync(); }
  }
}
// Empresa activa: cada fila lleva su company_id y los archivos de otras empresas van en una carpeta con su id.
const withCo = r => (cloud.company ? { company_id: cloud.company.id, ...r } : r);
const coEq = q => (cloud.company ? q.eq('company_id', cloud.company.id) : q);
const cpath = p => (cloud.on && cloud.company && !cloud.company.home ? cloud.company.id + '/' : '') + p;
// Textos de ejemplo escritos para la empresa principal: en otras empresas llevan su propio nombre.
const coSwap = v => { const n = cloud.on && cloud.company && !cloud.company.home && db && db.settings ? String(db.settings.company || 'Contractor') : ''; if (!n) return v; return JSON.parse(JSON.stringify(v).replace(/Nexis Power/g, n.replace(/["\\]/g, '')).replace(/nexispower\.com/g, String(db.settings.website || '').replace(/["\\]/g, ''))); };
const permErr = e => e && (e.code === '42501' || /row-level security|permission denied|not allowed/i.test(e.message || ''));
// El servidor rechazó cambios que este rol no puede hacer: se avisa y se recarga la versión del servidor.
async function rejectedRows(list) {
  const names = { jobs: 'projects', customers: 'customers', settings: 'settings', pos: 'purchase orders', bills: 'vendor bills', ledger: 'accounting', comp: 'rates & commissions', permits: 'permits', techs: 'team', pricebook: 'price book', invoices: 'invoices', estimates: 'estimates', leads: 'leads' };
  toast(cloud.billing && cloud.billing.writable === false ? 'Not saved — your Tasquill account is read-only until a plan is active (Settings → Plan & billing).' : `Not saved — your role (${ROLE_LABEL[cloud.role] || cloud.role}) can’t change ${[...new Set(list.map(u => names[u.coll] || u.coll))].join(', ')}`);
  for (const u of list) {
    const { data } = await cloud.sb.from(TABLE).select('coll,id,data').eq('coll', u.coll).eq('id', u.id).maybeSingle();
    if (u.coll === 'settings') continue;
    if (data) { cloud.shadow.set(u._k, canon(data.data)); const arr = db[u.coll]; if (arr) { const i = arr.findIndex(x => x.id === u.id); if (i >= 0) arr[i] = data.data; else arr.unshift(data.data); } }
    else { cloud.shadow.delete(u._k); if (db[u.coll]) db[u.coll] = db[u.coll].filter(x => x.id !== u.id); }
  }
  remoteRender();
}
async function cloudLoad() {
  const page = from => cloud.sb.from(TABLE).select('coll,id,data', from ? undefined : { count: 'exact' }).order('coll').order('id').range(from, from + 999);
  const first = await page(0); if (first.error) throw first.error;
  const rows = [...first.data];
  if (first.data.length === 1000) {
    if (first.count > 1000) {
      // Se conoce el total: el resto de las páginas se piden a la vez (de 6 en 6).
      const froms = []; for (let f = 1000; f < first.count; f += 1000) froms.push(f);
      for (let i = 0; i < froms.length; i += 6) { const res = await Promise.all(froms.slice(i, i + 6).map(page)); for (const r of res) { if (r.error) throw r.error; rows.push(...r.data); } }
    }
    // Por si entraron registros mientras se cargaba (o no vino el total): se sigue hasta una página incompleta.
    for (let from = Math.max(1000, Math.ceil((first.count || 0) / 1000) * 1000); ; from += 1000) { const r = await page(from); if (r.error) throw r.error; rows.push(...r.data); if (r.data.length < 1000) break; }
  }
  { const seen = new Set(); for (let i = rows.length - 1; i >= 0; i--) { const k = rows[i].coll + SEP + rows[i].id; if (seen.has(k)) rows.splice(i, 1); else seen.add(k); } }
  const d = { settings: null }; COLLS.forEach(c => d[c] = []);
  let priv = null;
  rows.forEach(r => { if (r.coll === 'settings') { if (r.id === 'private') priv = r.data; else d.settings = r.data; } else if (d[r.coll]) d[r.coll].push(r.data); });
  if (priv && d.settings) Object.assign(d.settings, priv);
  const by = k => (a, b) => String(b[k] || '').localeCompare(String(a[k] || ''));
  ['customers', 'leads', 'estimates', 'jobs', 'invoices'].forEach(c => d[c].sort(by('createdAt')));
  d.activity.sort(by('ts'));
  d.pricebook.sort((a, b) => a.division.localeCompare(b.division) || a.name.localeCompare(b.name));
  d.techs.sort((a, b) => a.name.localeCompare(b.name));
  return { d, count: rows.length };
}
function applyRemote(p) {
  const rec = p.eventType === 'DELETE' ? p.old : p.new; if (!rec || !rec.coll) return;
  const { coll, id } = rec, key = coll + SEP + id;
  if (p.eventType === 'DELETE') {
    if (!cloud.shadow.has(key)) return;
    cloud.shadow.delete(key);
    if (coll !== 'settings' && db[coll]) db[coll] = db[coll].filter(x => x.id !== id);
  } else {
    const v = canon(p.new.data); if (cloud.shadow.get(key) === v) return;
    cloud.shadow.set(key, v);
    if (coll === 'settings') { if (id === 'private') db.settings = { ...(db.settings || {}), ...p.new.data }; else { const keep = {}; PRIVATE_SETTINGS.forEach(k => { if (db.settings && db.settings[k] !== undefined) keep[k] = db.settings[k]; }); db.settings = { ...p.new.data, ...keep }; } }
    else if (db[coll]) { const i = db[coll].findIndex(x => x.id === id); if (i >= 0) db[coll][i] = p.new.data; else db[coll].unshift(p.new.data); }
  }
  remoteRender();
  clearTimeout(cloud.pp); cloud.pp = setTimeout(() => { processPortal(); processGhlLeads(); }, 800);
}
function remoteRender() {
  clearTimeout(cloud.rrT); cloud.rrT = setTimeout(remoteRenderNow, 400);
}
function remoteRenderNow() {
  const busy = $('#modalRoot').children.length || (document.activeElement && document.activeElement.closest('#view') && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
  if (busy) { clearTimeout(cloud.rr); cloud.rr = setTimeout(remoteRenderNow, 1500); return; }
  render();
}
function subscribe() {
  if (cloud.channel) cloud.sb.removeChannel(cloud.channel);
  cloud.channel = cloud.sb.channel('opsboss-records')
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, ...(cloud.company ? { filter: 'company_id=eq.' + cloud.company.id } : {}) }, applyRemote)
    .subscribe(st => { if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') setSync('error', 'Live updates disconnected; reload to see teammates’ changes.'); });
}


/* ───────────── Cálculos ───────────── */
// Índice id → posición, verificado en cada lectura: si la lista cambió (alta, baja o reemplazo) se reconstruye.
const byIdIndex = coll => { let arr = null, map = null; const build = a => { arr = a; map = new Map(); a.forEach((x, i) => x && map.set(x.id, i)); };
  return id => { const a = db[coll] || []; if (a !== arr) build(a); let i = map.get(id); if (i === undefined || !a[i] || a[i].id !== id) { build(a); i = map.get(id); } return i === undefined ? undefined : a[i]; }; };
const custById = byIdIndex('customers'), techById = byIdIndex('techs');
const cust = id => (id && custById(id)) || { name: '(deleted customer)', id: '' };
const tech = id => (id ? techById(id) : undefined);
const subtotal = items => (items || []).reduce((s, i) => s + num(i.qty) * num(i.price), 0);
const costOf = items => (items || []).reduce((s, i) => s + num(i.qty) * num(i.cost), 0);
const taxOf = items => subtotal(items) * num(db.settings.taxRate) / 100;
const totalOf = items => subtotal(items) + taxOf(items);
const invTotal = inv => totalOf(inv.items);
const invPaid = inv => (inv.payments || []).reduce((s, p) => s + num(p.amount), 0);
const invBal = inv => Math.max(0, invTotal(inv) - invPaid(inv));
const invStatus = inv => {
  if (inv.status === 'void') return 'void';
  if (inv.status === 'draft') return 'draft';
  if (invTotal(inv) > 0 && invBal(inv) <= 0.009) return 'paid';
  if (sod(parseLocal(inv.due)) < sod(new Date())) return 'overdue';
  if (invPaid(inv) > 0) return 'partial';
  return 'sent';
};
const estTotal = (e, k) => { const o = e.options[k ?? (e.selected ?? 0)] || e.options[0]; return o ? totalOf(o.items) : 0; };
const estMax = e => Math.max(0, ...e.options.map(o => totalOf(o.items)));
const monthly = (P, apr, n) => { const r = apr / 1200; return r ? P * r / (1 - Math.pow(1 + r, -n)) : P / n; };
const jobEnd = j => j.start ? new Date(new Date(j.start).getTime() + num(j.duration) * 36e5) : null;
const divOK = x => state.div === 'all' || x.division === state.div;
const custLTV = id => db.invoices.filter(i => i.customerId === id && i.status !== 'void').reduce((s, i) => s + invPaid(i), 0);
const custBal = id => db.invoices.filter(i => i.customerId === id && !['void', 'draft'].includes(i.status)).reduce((s, i) => s + invBal(i), 0);
const allPayments = () => db.invoices.flatMap(i => (i.payments || []).map(p => ({ ...p, division: i.division, inv: i })));
const nextNum = k => { const p = { est: 'E-', job: 'J-', inv: 'INV-' }[k], coll = { est: 'estimates', job: 'jobs', inv: 'invoices' }[k]; const max = Math.max(db.settings.counters[k] || 0, ...db[coll].map(x => parseInt(String(x.number || '').replace(/\D/g, ''), 10) || 0)); db.settings.counters[k] = max + 1; return p + (max + 1); };

/* ───────────── Estado UI ───────────── */
const state = { div: 'all', week: weekStart(new Date()), tabs: {}, filters: {} };
try { state.div = localStorage.getItem('opsboss.div') || 'all'; } catch (e) { /* ignore */ }

/* ───────────── UI: toast, modal ───────────── */
function toast(msg) { const r = $('#toastRoot'); while (r.children.length >= 3) r.firstChild.remove(); const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; r.appendChild(t); setTimeout(() => t.remove(), 3200); }
function modal({ title, body, foot = '', wide = false, onMount }) {
  const root = $('#modalRoot');
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><div class="modal-h"><h2>${title}</h2><button class="icon-btn" data-close aria-label="Close">✕</button></div><div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ''}</div>`;
  root.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  bg.querySelector('[data-close]').onclick = close;
  $$('[data-dismiss]', bg).forEach(b => b.onclick = close);
  const f = bg.querySelector('input,select,textarea'); if (f) setTimeout(() => f.focus(), 30);
  onMount && onMount(bg, close);
  return { el: bg, close };
}
function field(f) {
  const v = f.value ?? '';
  const cls = f.full ? 'f full' : 'f';
  if (f.type === 'select') return `<label class="${cls}">${f.label}<select name="${f.k}">${f.options.map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('')}</select></label>`;
  if (f.type === 'html') return f.html;
  if (f.type === 'textarea') return `<label class="${cls}">${f.label}<textarea name="${f.k}">${esc(v)}</textarea></label>`;
  return `<label class="${cls}">${f.label}<input name="${f.k}" type="${f.type || 'text'}" value="${esc(v)}" ${f.step ? `step="${f.step}"` : ''} ${f.required ? 'required' : ''} ${f.list ? `list="${f.list}"` : ''} placeholder="${esc(f.ph || '')}"></label>`;
}
function form({ title, fields, onSave, saveLabel = 'Save', cancelLabel = 'Cancel', extraFoot = '', wide, mount }) {
  return modal({
    title, wide,
    body: `<form class="form" id="mform">${fields.map(field).join('')}<button type="submit" hidden></button></form>`,
    foot: `${extraFoot}<button class="btn" data-dismiss>${cancelLabel}</button><button class="btn primary" data-save>${saveLabel}</button>`,
    onMount(bg, close) {
      const submit = e => {
        e && e.preventDefault();
        const vals = {}; $$('[name]', bg).forEach(i => vals[i.name] = i.type === 'number' ? num(i.value) : i.value.trim());
        for (const f of fields) if (f.required && !vals[f.k]) { toast(`"${f.label}" is required`); return; }
        if (onSave(vals, bg) !== false) { close(); save(); render(); }
      };
      $('#mform', bg).addEventListener('submit', submit);
      $('[data-save]', bg).onclick = submit;
      mount && mount(bg);
    },
  });
}
const custOptions = () => [...db.customers].sort((a, b) => a.name.localeCompare(b.name)).map(c => [c.id, c.name]);
const divOptions = () => Object.entries(DIV).map(([k, v]) => [k, v.name]);
const techOptions = () => [['', '— Unassigned —'], ...db.techs.map(t => [t.id, t.name])];
const confirmDlg = (msg, yes) => { return modal({ title: 'Confirm', body: `<p>${msg}</p>`, foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="cfYes">Confirm</button>`, onMount(bg, close) { $('#cfYes', bg).onclick = () => { close(); yes(); save(); render(); }; } }); };

/* ───────────── Navegación ───────────── */
const NAV = [
  ['sec', 'Operations'], ['mywork', '★', 'My Work'], ['alerts', '🔔', 'Alerts'], ['dashboard', '◧', 'Dashboard'], ['boards', '▥', 'Team dashboards'], ['tasks', '☑', 'Tasks'], ['field', '📱', 'Field work orders'], ['schedule', '▦', 'Schedule & Dispatch'], ['pipeline', '⇶', 'Pipelines'], ['customers', '☺', 'Customers'],
  ['sec', 'Sales & Jobs'], ['quote', '✦', 'Proposal builder'], ['estimates', '✎', 'Estimates'], ['jobs', '⚒', 'Projects'], ['mycomm', '$', 'My commissions'], ['invoices', '$', 'Invoices & Payments'], ['plans', '↻', 'Memberships'], ['service', '🛠', 'Service & warranties'],
  ['sec', 'Projects'], ['permits', '⚑', 'Permits & Inspections'], ['rebates', '🏷', 'Rebates & incentives'], ['tools', '∑', 'Calculators'],
  ['sec', 'Business'], ['finance', '◔', 'Finance'], ['accounting', '⚖', 'Accounting (QuickBooks)'], ['exceptions', '⚠', 'Exceptions'], ['purchasing', '⛟', 'Purchasing & Bills'], ['commissions', '%', 'Commissions'], ['workflows', '⚡', 'Workflows'], ['companies', '🏢', 'Companies'], ['runs', '⟳', 'Automation log'], ['audit', '🛡', 'Audit log'], ['reports', '▤', 'Reports'], ['pricebook', '☰', 'Price Book'], ['team', '◎', 'Team'], ['setup', '✓', 'Setup'], ['settings', '⚙', 'Settings'],
];
const ROUTES = {};
// Páginas por rol (el servidor aplica los mismos límites a los datos).
const ROLE_ALLOW = { sub: ['mywork', 'alerts', 'tasks', 'field', 'wo', 'photos', 'schedule'],
  // Roles de oficina con menú corto: solo lo que usan en su trabajo.
  sales_manager: ['home', 'mywork', 'alerts', 'tasks', 'pipeline', 'deal', 'customers', 'customer', 'quote', 'proposal', 'estimates', 'estimate', 'schedule', 'jobs', 'job', 'photos', 'team', 'workflows', 'workflow', 'runs', 'duplicates', 'settings'],
  marketing: ['home', 'alerts', 'tasks', 'pipeline', 'deal', 'customers', 'customer', 'workflows', 'workflow', 'runs', 'settings'],
  scheduler: ['home', 'mywork', 'alerts', 'tasks', 'schedule', 'jobs', 'job', 'wo', 'photos', 'field', 'permits', 'customers', 'customer', 'service', 'ticket', 'team', 'runs', 'settings'] };
const ROLE_DENY = {
  tech: ['finance', 'accounting', 'exceptions', 'purchasing', 'commissions', 'runs', 'reports', 'audit', 'money', 'rebates', 'quote', 'proposal'],
  sales: ['accounting', 'exceptions', 'purchasing', 'commissions', 'runs', 'finance', 'audit', 'workflows', 'boards', 'duplicates', 'field', 'wo', 'photos', 'money'],
  office: ['accounting', 'exceptions', 'commissions', 'runs', 'audit'],
  ops: ['accounting', 'commissions', 'audit'], purchasing: ['accounting', 'commissions', 'audit'],
  ops_manager: ['accounting', 'commissions', 'audit'],
};
const routeAllowed = r => { if (r === 'companies') return cloud.on && cloud.superadmin; if (r === 'mydocs') return !cloud.on || ['tech', 'sub'].includes(cloud.role); if (r === 'compdocs') return !cloud.on || ['owner', 'admin', 'ops', 'ops_manager', 'office', 'finance'].includes(cloud.role); if (r === 'setup') return !cloud.on || ['owner', 'admin'].includes(cloud.role); if (r === 'mycomm') return cloud.on ? cloud.role === 'sales' || (!!cloud.techId && !['tech', 'sub'].includes(cloud.role)) : false; if (!cloud.on || !cloud.role) return true; const a = roleAllowList(); if (a) return a.includes(r); return !(ROLE_DENY[cloud.role] || []).includes(r); };
function render() {
  leadTaskIdx = null;
  const [route, id] = (location.hash.slice(2).split('?')[0] || 'home').split('/');
  applyPipelines(); renderNav(); renderBell();
  const fn = !routeAllowed(route || 'home') ? () => head('Not available', '') + `<div class="card"><div class="empty">This page isn’t available for your role (${esc(ROLE_LABEL[cloud.role] || cloud.role)}). Ask an admin if you need access.</div></div>` : (ROUTES[route] || ROUTES.dashboard);
  $('#view').innerHTML = fn(id) || '';
  billingBanner();
  const after = ROUTES[route + ':after']; after && after(id);
}
window.addEventListener('hashchange', () => { $('#sidebar').classList.remove('open'); render(); window.scrollTo(0, 0); });

/* ───────────── Componentes ───────────── */
const pill = (map, k) => map[k] ? `<span class="pill ${map[k][1]}">${map[k][0]}</span>` : '';
const avatar = t => t ? `<span class="avatar" style="background:${t.color}" title="${esc(t.name)}">${initials(t.name)}</span>` : '';
const head = (title, sub, actions = '') => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="row">${actions}</div></div>`;
const kpi = (l, v, s = '') => `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
const custLink = id => { const c = cust(id); return `<a href="#/customer/${c.id}" onclick="event.stopPropagation()">${esc(c.name)}</a>`; };
function itemsTable(items, editable, ctx) {
  const rows = items.map((it, i) => editable ? `<tr><td><input data-li="${ctx}" data-i="${i}" data-f="name" value="${esc(it.name)}"></td><td style="width:80px"><input data-li="${ctx}" data-i="${i}" data-f="qty" type="number" step="any" value="${it.qty}"></td><td style="width:120px"><input data-li="${ctx}" data-i="${i}" data-f="price" type="number" step="any" value="${it.price}"></td><td class="right b" style="width:110px">${money2(num(it.qty) * num(it.price))}</td><td style="width:36px"><button class="btn ghost sm danger" data-act="liDel" data-ctx="${ctx}" data-i="${i}" title="Remove">✕</button></td></tr>`
    : `<tr><td>${esc(it.name)}</td><td class="right">${it.qty}</td><td class="right">${money2(it.price)}</td><td class="right b">${money2(num(it.qty) * num(it.price))}</td></tr>`).join('');
  const sub = subtotal(items), tax = taxOf(items), cost = costOf(items);
  return `<div class="table-wrap"><table class="line-items"><thead><tr><th>Item</th><th class="right">Qty</th><th class="right">Price</th><th class="right">Total</th>${editable ? '<th></th>' : ''}</tr></thead><tbody>${rows || `<tr><td colspan="5" class="muted">No line items yet.</td></tr>`}</tbody></table></div>
  ${editable ? `<div class="row mt"><button class="btn sm" data-act="liAdd" data-ctx="${ctx}">＋ Line</button><button class="btn sm" data-act="liBook" data-ctx="${ctx}">☰ From price book</button></div>` : ''}
  <div style="display:flex;justify-content:flex-end;margin-top:12px"><table style="width:auto;min-width:260px"><tr><td class="muted">Subtotal</td><td class="right">${money2(sub)}</td></tr>${num(db.settings.taxRate) ? `<tr><td class="muted">Tax (${db.settings.taxRate}%)</td><td class="right">${money2(tax)}</td></tr>` : ''}<tr><td class="b">Total</td><td class="right b" style="font-size:17px">${money2(sub + tax)}</td></tr>${editable && sub ? `<tr class="no-print"><td class="muted small">Gross margin</td><td class="right small ${sub - cost >= 0 ? 'up' : 'down'}">${money(sub - cost)} · ${pct((sub - cost) / sub)}</td></tr>` : ''}</table></div>`;
}
// contexto de líneas editables: "est:<id>:<opt>" | "job:<id>" | "inv:<id>"
function liTarget(ctx) {
  const [k, id, o] = ctx.split(':');
  if (k === 'est') return db.estimates.find(e => e.id === id).options[+o].items;
  if (k === 'job') return db.jobs.find(j => j.id === id).items;
  if (k === 'inv') return db.invoices.find(i => i.id === id).items;
}
function bookPicker(division, onPick, group) {
  const inDiv = db.pricebook.filter(p => !division || p.division === division), grouped = group ? inDiv.filter(p => itemGroup({ name: p.name, pbId: p.id, unit: p.unit }) === group) : inDiv;
  const list = grouped.length ? grouped : inDiv; // si no hay artículos de ese grupo, muestra todo el servicio
  modal({
    title: 'Add from price book', wide: true,
    body: `<input class="inp" id="pbq" placeholder="Search items…"><div class="table-wrap mt"><table><thead><tr><th>Item</th><th>Division</th><th>Unit</th><th class="right">Price</th><th></th></tr></thead><tbody id="pbl"></tbody></table></div>`,
    onMount(bg, close) {
      const draw = q => { $('#pbl', bg).innerHTML = list.filter(p => p.name.toLowerCase().includes(q.toLowerCase())).map(p => `<tr><td>${esc(p.name)}</td><td>${divPill(p.division)}</td><td>${esc(p.unit)}</td><td class="right">${money2(p.price)}</td><td class="right"><button class="btn sm primary" data-pb="${p.id}">Add</button></td></tr>`).join(''); };
      draw('');
      $('#pbq', bg).oninput = e => draw(e.target.value);
      bg.addEventListener('click', e => { const b = e.target.closest('[data-pb]'); if (!b) return; const p = db.pricebook.find(x => x.id === b.dataset.pb); onPick({ id: uid(), name: p.name, qty: 1, price: p.price, cost: p.cost, unit: p.unit || '', pbId: p.id, cat: p.category || '' }); toast('Added: ' + p.name); save(); render(); });
    },
  });
}

/* ───────────── PANEL ───────────── */
ROUTES.dashboard = () => {
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1), pmStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const pays = allPayments().filter(divOK);
  const mRev = pays.filter(p => new Date(p.date) >= mStart).reduce((s, p) => s + num(p.amount), 0);
  const pmRev = pays.filter(p => new Date(p.date) >= pmStart && new Date(p.date) < mStart).reduce((s, p) => s + num(p.amount), 0);
  const invs = db.invoices.filter(divOK).filter(i => !['void', 'draft'].includes(i.status));
  const ar = invs.reduce((s, i) => s + invBal(i), 0), overdue = invs.filter(i => invStatus(i) === 'overdue');
  const leads = db.leads.filter(divOK), openLeads = leads.filter(l => !CLOSED.includes(l.stage));
  const ests = db.estimates.filter(divOK), sentEst = ests.filter(e => e.status === 'sent');
  const pipe = openLeads.reduce((s, l) => s + num(l.value), 0) + sentEst.reduce((s, e) => s + estMax(e), 0);
  const decided = ests.filter(e => ['approved', 'declined'].includes(e.status)), close = decided.length ? ests.filter(e => e.status === 'approved').length / decided.length : 0;
  const todays = db.jobs.filter(divOK).filter(j => j.start && sameDay(j.start, now) && j.status !== 'cancelled').sort((a, b) => new Date(a.start) - new Date(b.start));
  const mrr = db.plans.filter(divOK).filter(p => p.status === 'active').reduce((s, p) => s + (p.interval === 'month' ? p.price : p.price / 12), 0);
  const delta = pmRev ? (mRev - pmRev) / pmRev : 0;
  // gráfico 6 meses
  const months = []; for (let m = 5; m >= 0; m--) { const s = new Date(now.getFullYear(), now.getMonth() - m, 1), e = new Date(now.getFullYear(), now.getMonth() - m + 1, 1); const by = {}; Object.keys(DIV).forEach(k => by[k] = allPayments().filter(p => p.division === k && new Date(p.date) >= s && new Date(p.date) < e).reduce((a, p) => a + num(p.amount), 0)); months.push({ label: s.toLocaleDateString('en-US', { month: 'short' }), by }); }
  const keys = state.div === 'all' ? Object.keys(DIV) : [state.div];
  const maxM = Math.max(1, ...months.map(m => keys.reduce((s, k) => s + m.by[k], 0)));
  const bars = months.map(m => { const tot = keys.reduce((s, k) => s + m.by[k], 0); return `<div class="bar" title="${m.label}: ${money(tot)}"><div class="small b">${kmoney(tot)}</div><div class="stack" style="height:${tot / maxM * 130}px">${keys.map(k => `<div style="height:${tot ? m.by[k] / tot * 100 : 0}%;background:${DIV[k].color}"></div>`).join('')}</div><div class="lbl">${m.label}</div></div>`; }).join('');
  const attention = [
    ...(db.tasks || []).filter(t => !t.done && t.due <= ymd(new Date())).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4).map(t => `<div class="list-item"><span class="pill ${t.due < ymd(new Date()) ? 'bad' : 'warn'}">${t.due < ymd(new Date()) ? 'Task overdue' : 'Task today'}</span><div style="flex:1"><a href="#/tasks">${esc(t.title)}</a></div></div>`),
    ...overdue.slice(0, 4).map(i => `<div class="list-item"><span class="pill bad">Overdue</span><div style="flex:1"><a href="#/invoice/${i.id}">${i.number}</a> · ${esc(cust(i.customerId).name)}</div><b>${money(invBal(i))}</b></div>`),
    ...db.jobs.filter(divOK).filter(j => j.status === 'unscheduled').slice(0, 3).map(j => `<div class="list-item"><span class="pill warn">Unscheduled</span><div style="flex:1"><a href="#/job/${j.id}">${esc(j.title)}</a></div>${divPill(j.division)}</div>`),
    ...db.permits.filter(p => ['todo', 'rejected'].includes(p.status)).slice(0, 3).map(p => `<div class="list-item">${pill(PERMIT_ST, p.status)}<div style="flex:1"><a href="#/permits">${esc(p.type)}</a> · ${esc(p.jurisdiction)}</div></div>`),
    ...sentEst.filter(e => (Date.now() - new Date(e.createdAt)) / DAY > 5).slice(0, 3).map(e => `<div class="list-item"><span class="pill info">Follow up</span><div style="flex:1"><a href="#/estimate/${e.id}">${e.number}</a> · ${esc(cust(e.customerId).name)}</div><b>${money(estMax(e))}</b></div>`),
  ];
  const srcCount = {}; leads.forEach(l => srcCount[l.source] = (srcCount[l.source] || 0) + 1); const srcMax = Math.max(1, ...Object.values(srcCount));
  return head(`${now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening'} 👋`, `${now.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })} · ${todays.length} jobs today · ${state.div === 'all' ? 'all divisions' : DIV[state.div].name}`, `<a class="btn" href="#/schedule">View schedule</a><button class="btn primary" data-act="newJob">＋ Job</button>`) + `
  <div class="grid g4">
    ${kpi('Collected this month', money(mRev), `<span class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${pct(Math.abs(delta))}</span> vs. last month`)}
    ${kpi('Accounts receivable', money(ar), `${overdue.length} overdue invoices · ${money(overdue.reduce((s, i) => s + invBal(i), 0))}`)}
    ${kpi('Open pipeline', kmoney(pipe), `${openLeads.length} leads · ${sentEst.length} estimates sent`)}
    ${kpi('Close rate', pct(close), `Recurring revenue: ${money(mrr)}/mo`)}
  </div>
  <div class="grid g-2-1 mt">
    <div class="card"><div class="card-h"><h3>Revenue collected — last 6 months</h3><div class="legend">${keys.map(k => `<span><span class="div-dot d-${k}"></span>${DIV[k].name}</span>`).join('')}</div></div><div class="card-b"><div class="bars">${bars}</div></div></div>
    <div class="card"><div class="card-h"><h3>Today’s jobs</h3><a href="#/schedule" class="small">Dispatch →</a></div><div class="card-b">${todays.length ? todays.map(j => `<div class="list-item click" data-go="#/job/${j.id}" style="cursor:pointer"><div style="width:62px" class="small b">${fTime(j.start)}</div><div style="flex:1;min-width:0"><div class="b" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(j.title)}</div><div class="small muted">${esc(cust(j.customerId).name)} · ${esc(cust(j.customerId).city || '')}</div></div><div class="row">${j.techIds.map(t => avatar(tech(t))).join('')}</div></div>`).join('') : '<div class="empty">No jobs today.</div>'}</div></div>
  </div>
  <div class="grid g3 mt">
    <div class="card"><div class="card-h"><h3>Needs attention</h3></div><div class="card-b">${attention.join('') || '<div class="empty">All caught up ✓</div>'}</div></div>
    <div class="card"><div class="card-h"><h3>Lead sources</h3></div><div class="card-b">${Object.entries(srcCount).sort((a, b) => b[1] - a[1]).map(([s, n]) => `<div style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><span>${esc(srcEN(s))}</span><b>${n}</b></div><div class="progress"><div style="width:${n / srcMax * 100}%"></div></div></div>`).join('') || '<div class="empty">No leads yet.</div>'}</div></div>
    <div class="card"><div class="card-h"><h3>Recent activity</h3></div><div class="card-b"><div class="timeline">${db.activity.slice(0, 7).map(a => `<div class="ev"><div>${esc(a.text)}</div><div class="small muted">${ago(a.ts)}${/^\d/.test(ago(a.ts)) ? ' ago' : ''}</div></div>`).join('')}</div></div></div>
  </div>`;
};

/* ───────────── AGENDA / DESPACHO ───────────── */
ROUTES.schedule = () => {
  const ws = state.week, days = [...Array(7)].map((_, i) => addDays(ws, i));
  const techs = db.techs.filter(t => state.div === 'all' || t.division === state.div);
  const jobs = db.jobs.filter(divOK).filter(j => j.status !== 'cancelled');
  const chip = j => { const c = cust(j.customerId); return `<div class="jchip ${j.division} ${j.status === 'completed' ? 'done' : ''}" draggable="true" data-job="${j.id}" data-go="#/job/${j.id}" title="${esc(j.title)} — ${esc(c.name)}"><b>${j.start ? fTime(j.start) + ' · ' : ''}${esc(j.title)}</b>${esc(c.name)} · ${num(j.duration)}h${j.status === 'completed' ? ' ✓' : ''}</div>`; };
  const unsched = jobs.filter(j => j.status === 'unscheduled' || !j.start);
  let grid = `<div class="bh">Technician</div>` + days.map(d => `<div class="bh ${sameDay(d, new Date()) ? 'today' : ''}">${fDay(d)}</div>`).join('');
  techs.forEach(t => {
    const hrs = jobs.filter(j => j.start && j.techIds.includes(t.id) && new Date(j.start) >= ws && new Date(j.start) < addDays(ws, 7)).reduce((s, j) => s + num(j.duration), 0);
    grid += `<div class="tech">${avatar(t)}<div style="min-width:0"><div class="b small">${esc(t.name)}</div><div class="small muted">${hrs}h / 40h</div></div></div>`;
    days.forEach(d => {
      const list = jobs.filter(j => j.start && j.techIds.includes(t.id) && sameDay(j.start, d)).sort((a, b) => new Date(a.start) - new Date(b.start));
      grid += `<div class="cell ${sameDay(d, new Date()) ? 'today' : ''}" data-drop="${t.id}|${ymd(d)}">${list.map(chip).join('')}${list.length ? `<a class="small muted" href="${routeUrl(list)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Open route in Google Maps">↗ route</a>` : ''}</div>`;
    });
  });
  return head('Schedule & Dispatch', 'Drag jobs between technicians and days. Drop on "Unscheduled" to unschedule.', `<button class="btn" data-act="wk" data-n="-7">‹</button><button class="btn" data-act="wk" data-n="0">Today</button><button class="btn" data-act="wk" data-n="7">›</button><button class="btn primary" data-act="newJob">＋ Job</button>`) + `
  <div class="card mb"><div class="card-h"><h3>Unscheduled (${unsched.length})</h3><span class="small muted">Week of ${fDate(ws)}</span></div><div class="card-b"><div class="tray" data-drop="unscheduled">${unsched.map(chip).join('') || '<span class="muted small">No jobs waiting to be scheduled.</span>'}</div></div></div>
  <div class="board" style="grid-template-columns:190px repeat(7,minmax(150px,1fr))">${grid}</div>`;
};
function routeUrl(jobs) { const addrs = jobs.map(j => { const c = cust(j.customerId); return encodeURIComponent(`${c.address || ''}, ${c.city || ''}`); }); return 'https://www.google.com/maps/dir/' + addrs.join('/'); }
ROUTES['schedule:after'] = () => {
  $$('[draggable][data-job]').forEach(el => el.addEventListener('dragstart', e => { const from = el.closest('[data-drop]')?.dataset.drop.split('|')[0] || ''; e.dataTransfer.setData('text/plain', el.dataset.job + '|' + from); e.dataTransfer.effectAllowed = 'move'; }));
  $$('[data-drop]').forEach(cell => {
    cell.addEventListener('dragover', e => { e.preventDefault(); cell.classList.add('over'); });
    cell.addEventListener('dragleave', () => cell.classList.remove('over'));
    cell.addEventListener('drop', e => {
      e.preventDefault(); cell.classList.remove('over');
      const [jid, from] = e.dataTransfer.getData('text/plain').split('|'); const j = db.jobs.find(x => x.id === jid); if (!j) return;
      const target = cell.dataset.drop;
      if (target === 'unscheduled') { j.start = null; j.techIds = []; j.status = 'unscheduled'; log(`${j.number} unscheduled`); }
      else {
        const [tid, day] = target.split('|');
        const time = j.start ? hm(j.start) : '08:00', oldStart = j.start;
        j.start = iso(parseLocal(day, time));
        if (oldStart && oldStart !== j.start) { projInit(j); hist(j, `Rescheduled from ${fDay(oldStart)} ${fTime(oldStart)} to ${fDay(j.start)} ${fTime(j.start)}`); j.reschedules = (j.reschedules || 0) + 1; }
        if (!j.techIds.includes(tid)) { if (from && j.techIds.includes(from)) j.techIds = j.techIds.map(x => x === from ? tid : x); else if (j.techIds.length) j.techIds[0] = tid; else j.techIds = [tid]; }
        if (j.status === 'unscheduled') j.status = 'scheduled';
        log(`${j.number} assigned to ${tech(tid).name} on ${fDay(j.start)}`);
        toast(`Scheduled: ${fDay(j.start)} ${fTime(j.start)} · ${tech(tid).name}`);
      }
      save(); render();
    });
  });
};

/* ───────────── PIPELINE ───────────── */
ROUTES.pipeline = () => {
  let pk = state.filters.pipe; if (!PIPELINES[pk]) pk = state.div !== 'all' && PIPELINES[state.div] ? state.div : 'solar'; const P = PIPELINES[pk];
  const leads = db.leads.filter(l => pk === 'marketing' || !P.division ? divOK(l) : true).filter(l => leadPipe(l) === pk);
  const known = new Set(P.stages.map(s => s[0])), odd = leads.filter(l => !known.has(l.stage));
  const colsDef = odd.length ? [...P.stages, ['__other', 'Other stage']] : P.stages;
  const cols = colsDef.map(([k, label]) => {
    const list = k === '__other' ? odd : leads.filter(l => l.stage === k);
    return `<div class="kcol" data-stage="${k}"><div class="kcol-h"><span class="kl" title="${esc(label)}">${label} <span class="muted">${list.length}</span></span><span class="sum">${kmoney(list.reduce((s, l) => s + num(l.value), 0))}</span></div><div class="kcol-b">${list.map(l => { const c = cust(l.customerId); const late = l.next && parseLocal(l.next) < sod(new Date()) && !CLOSED.includes(l.stage); return `<div class="kcard" draggable="true" data-lead="${l.id}"><div class="t">${esc(l.title)}</div><div class="small">${esc(c.name)}</div><div class="m"><span>${P.division ? '' : divPill(l.division)}</span><b>${money(l.value)}</b></div><div class="m"><span>${esc(srcEN(l.source))}</span><span class="${late ? 'down b' : ''}">${l.next ? '⏱ ' + new Date(l.next + 'T12:00').toLocaleDateString('en-US', l.next.slice(0, 4) === String(new Date().getFullYear()) ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: '2-digit' }) : ''}</span></div></div>`; }).join('')}</div></div>`;
  }).join('');
  const open = leads.filter(l => !CLOSED.includes(l.stage));
  const tabs = `<div class="tabs">${Object.entries(PIPELINES).map(([k, v]) => `<button data-act="filt" data-f="pipe" data-v="${k}" class="${pk === k ? 'on' : ''}">${v.division ? `<span class="div-dot d-${v.division}"></span> ` : ''}${v.name} <span class="muted">${db.leads.filter(l => k === 'marketing' || !v.division ? divOK(l) : true).filter(l => leadPipe(l) === k && !CLOSED.includes(l.stage)).length}</span></button>`).join('')}</div>`;
  return head(P.name, pk === 'marketing' ? `${open.length} open marketing leads · new HighLevel leads land in Warm Leads` : `${open.length} open opportunities · ${money(open.reduce((s, l) => s + num(l.value), 0))} in play`, `${canEditSettings() ? '<a class="btn" href="#/pipelinesEdit">⚙ Edit pipelines</a>' : ''}<button class="btn primary" data-act="newLead" data-pipe="${pk}">＋ New Lead</button>`) + tabs + `<div class="kanban fit${colsDef.length > 13 ? ' two' : ''}" style="--n:${colsDef.length > 13 ? Math.ceil(colsDef.length / 2) : colsDef.length}">${cols}</div>`;
};
ROUTES['pipeline:after'] = () => {
  $$('[data-lead]').forEach(el => {
    el.addEventListener('dragstart', e => e.dataTransfer.setData('text/plain', el.dataset.lead));
    el.addEventListener('click', () => leadModal(db.leads.find(l => l.id === el.dataset.lead)));
  });
  $$('[data-stage]').forEach(col => {
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
    col.addEventListener('dragleave', () => col.classList.remove('over'));
    col.addEventListener('drop', e => { e.preventDefault(); col.classList.remove('over'); const l = db.leads.find(x => x.id === e.dataTransfer.getData('text/plain')); if (!l || l.stage === col.dataset.stage || col.dataset.stage === '__other') return; if (col.dataset.stage === 'lost') { const r = prompt('Why was this lead lost? (required)'); if (!r || !r.trim()) return; l.lostReason = r.trim(); } l.stage = col.dataset.stage; l.stageAt = iso(new Date()); log(`Lead "${l.title}" → ${leadStageName(l)}`); emit('lead.stage', 'lead', l, { to: l.stage }); save(); render(); });
  });
};
function leadModal(l, pipe) {
  const isNew = !l;
  l = l || { owner: isSales() ? cloud.techId : '', id: uid(), pipeline: PIPELINES[pipe] && !PIPELINES[pipe].marketing ? pipe : '', stage: (PIPELINES[pipe] || PIPELINES.solar).entry, createdAt: iso(new Date()), division: PIPELINES[pipe] && PIPELINES[pipe].division ? PIPELINES[pipe].division : (state.div !== 'all' ? state.div : 'solar'), value: 0, source: 'Google', next: ymd(addDays(new Date(), 1)) };
  const m = form({
    title: isNew ? 'New Lead' : 'Lead: ' + esc(l.title),
    fields: [
      { k: 'customerId', label: 'Customer', type: 'select', options: [['__new', '＋ New customer…'], ...custOptions()], value: l.customerId || '__new' },
      { k: 'newName', label: 'Name (if new)', value: '' }, { k: 'newPhone', label: 'Phone (if new)', value: '' },
      { k: 'title', label: 'Opportunity', value: l.title, required: true, ph: 'e.g. 8 kW solar system' },
      { k: 'division', label: 'Division', type: 'select', options: divOptions(), value: l.division },
      { k: 'value', label: 'Estimated value ($)', type: 'number', value: l.value },
      { k: 'pipeKey', label: 'Pipeline', type: 'select', options: Object.entries(PIPELINES).map(([k, v]) => [k, v.name]), value: leadPipe(l) },
      { k: 'stage', label: 'Stage', type: 'select', options: stageOptionsForPipe(leadPipe(l)), value: l.stage },
      { k: 'source', label: 'Lead source', type: 'select', options: SOURCES, value: srcEN(l.source) },
      { k: 'next', label: 'Next follow-up', type: 'date', value: l.next },
      { k: 'notes', label: 'Notes', type: 'textarea', full: true, value: l.notes },
    ],
    extraFoot: isNew ? '' : `<button class="btn danger" id="ldDel" style="margin-right:auto">Delete</button>${leadPipe(l) === 'marketing' ? `<button class="btn" id="ldToSales">→ Move to ${DIV[l.division] ? DIV[l.division].name : 'Sales'} Pipeline</button>` : ''}<button class="btn" id="ldEst">→ Create estimate</button>`,
    onSave(v, bg) {
      if (v.customerId === '__new') { if (!v.newName) { toast('Enter the new customer\'s name'); return false; } const c = newCustomer({ name: v.newName, phone: v.newPhone, source: v.source }); v.customerId = c.id; }
      delete v.newName; delete v.newPhone;
      const pk2 = v.pipeKey; delete v.pipeKey; v.pipeline = PIPELINES[pk2] && !PIPELINES[pk2].marketing ? pk2 : (l.pipeline || '');
      const prevStage = l.stage; const needNow = v.stage !== prevStage ? stageNeeds({ ...l, ...v }, v.stage) : []; if (needNow.length) { toast(`“${esc(stageOptionsForPipe(pk2).find(x => x[0] === v.stage)?.[1] || v.stage)}” needs: ${needNow.map(k => STAGE_FIELDS[k][0]).join(', ')}. Move it from the board or the deal panel to fill them in.`); return false; } if (v.stage === 'lost' && prevStage !== 'lost') { const r = prompt('Why was this lead lost? (required)'); if (!r || !r.trim()) { toast('A lost reason is required'); return false; } l.lostReason = r.trim(); } Object.assign(l, v);
      if (isNew) { l.stageAt = l.createdAt; db.leads.unshift(l); log(`New lead: ${cust(l.customerId).name} (${DIV[l.division].name})`); toast('Lead created'); emit('lead.created', 'lead', l);
        const pend = bg && $$('[data-ld-cat]', bg).flatMap(i => [...i.files].map(f => [i.dataset.ldCat, f]));
        if (pend && pend.length) setTimeout(async () => { for (const cat of [...new Set(pend.map(x => x[0]))]) await docUploadFiles('lead', l, pend.filter(x => x[0] === cat).map(x => x[1]), cat); }, 0); }
      else if (prevStage !== l.stage) { l.stageAt = iso(new Date()); emit('lead.stage', 'lead', l, { to: l.stage }); }
    },
  });
  const dSel = $('[name=division]', m.el), sSel = $('[name=stage]', m.el);
  const pSel = $('[name=pipeKey]', m.el);
  // Nuevo deal: se pueden adjuntar los documentos de su pipeline desde aquí; se suben al guardar.
  const docBox = isNew ? document.createElement('div') : null;
  const drawDocBox = () => {
    if (!docBox) return;
    const P = PIPELINES[pSel && pSel.value], div = (P && P.division) || (dSel && dSel.value) || 'solar';
    docBox.innerHTML = `<div class="ld-docs-h">Documents <span class="muted small">optional — you can also add them later from the deal</span></div>${cloud.on ? dealDocTypes(div).map(t => `<div class="ld-doc"><span class="ld-doc-l">${DEAL_DOC_LABEL[t]}</span><label class="btn sm ghost doc-up">⬆ Choose<input type="file" multiple hidden data-ld-cat="${t}" accept="${DOC_ACCEPT}"></label><span class="ld-doc-f small muted">No file</span></div>`).join('') : '<div class="small muted">Sign in to upload documents (demo mode keeps no files).</div>'}`;
  };
  if (docBox) {
    docBox.className = 'f full ld-docs'; $('#mform', m.el).insertBefore(docBox, $('#mform button[type=submit]', m.el)); drawDocBox();
    docBox.addEventListener('change', e => { const i = e.target.closest('[data-ld-cat]'); if (!i) return; const f = i.closest('.ld-doc').querySelector('.ld-doc-f'); f.textContent = [...i.files].map(x => x.name).join(', ') || 'No file'; f.classList.toggle('muted', !i.files.length); i.closest('.ld-doc').classList.toggle('ok', !!i.files.length); });
  }
  const fillStages = () => { const cur = sSel.value, opts = stageOptionsForPipe(pSel.value); sSel.innerHTML = opts.map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(v)}</option>`).join(''); if (!opts.some(o => o[0] === cur)) sSel.value = opts[0][0]; };
  if (pSel && sSel) pSel.onchange = () => { const P = PIPELINES[pSel.value]; if (P && P.division && dSel) dSel.value = P.division; fillStages(); drawDocBox(); };
  if (dSel && pSel) dSel.onchange = () => { const cur = PIPELINES[pSel.value]; if (cur && cur.division && cur.division !== dSel.value && PIPELINES[dSel.value]) { pSel.value = dSel.value; fillStages(); } drawDocBox(); };
  if (!isNew) {
    $('#ldDel', m.el).onclick = () => { m.close(); confirmDlg('Delete this lead?', () => { db.leads = db.leads.filter(x => x.id !== l.id); }); };
    const toSales = $('#ldToSales', m.el);
    if (toSales) toSales.onclick = () => { m.close(); l.stage = 'new'; l.pipeline = l.pipeline && PIPELINES[l.pipeline] && !PIPELINES[l.pipeline].marketing ? l.pipeline : ''; l.stageAt = iso(new Date()); const pn = PIPELINES[leadPipe(l)].name; log(`Lead "${l.title}" moved to ${pn}`); emit('lead.stage', 'lead', l, { to: 'new' }); save(); state.filters.pipe = leadPipe(l); render(); toast('Moved to ' + pn); };
    $('#ldEst', m.el).onclick = () => { m.close(); const e = createEstimate({ customerId: l.customerId, division: l.division, title: l.title }); l.stage = 'proposal'; l.estimateId = e.id; save(); location.hash = '#/estimate/' + e.id; };
  }
}

/* ───────────── CLIENTES ───────────── */
function newCustomer(v) {
  const c = { id: uid(), name: v.name, phone: v.phone || '', email: v.email || '', address: v.address || '', city: v.city || '', zip: v.zip || '', source: v.source || 'Google', tags: [], createdAt: iso(new Date()), notes: v.notes || '', property: { roofType: '', roofAge: '', sqft: '', utility: '', avgBill: '', stories: 1 }, equipment: [] };
  db.customers.unshift(c); log('New customer: ' + c.name); emit('customer.created', 'customer', c); return c;
}
function customerModal(c) {
  const isNew = !c; c = c || {};
  form({
    title: isNew ? 'New customer' : 'Edit customer',
    fields: [
      { k: 'name', label: 'Full name', value: c.name, required: true }, { k: 'phone', label: 'Phone', type: 'tel', value: c.phone },
      { k: 'email', label: 'Email', type: 'email', value: c.email }, { k: 'source', label: 'Lead source', type: 'select', options: SOURCES, value: srcEN(c.source) },
      { k: 'address', label: 'Address', value: c.address, full: true }, { k: 'city', label: 'City', value: c.city }, { k: 'zip', label: 'ZIP code', value: c.zip },
      { k: 'notes', label: 'Notes', type: 'textarea', full: true, value: c.notes },
    ],
    onSave(v) { if (isNew) { const n = newCustomer(v); toast('Customer created'); setTimeout(() => location.hash = '#/customer/' + n.id); } else Object.assign(c, v); },
  });
}
ROUTES.customers = () => {
  const q = (state.filters.cq || '').toLowerCase();
  // Una sola pasada por proyectos, leads, estimados y facturas (antes: una por cliente).
  const divs = new Map(), ltv = new Map(), bal = new Map();
  for (const x of [...db.jobs, ...db.leads, ...db.estimates, ...db.invoices]) { if (!x.customerId || !x.division) continue; (divs.get(x.customerId) || divs.set(x.customerId, new Set()).get(x.customerId)).add(x.division); }
  db.invoices.forEach(i => { if (!i.customerId || i.status === 'void') return; ltv.set(i.customerId, (ltv.get(i.customerId) || 0) + invPaid(i)); if (i.status !== 'draft') bal.set(i.customerId, (bal.get(i.customerId) || 0) + invBal(i)); });
  const divsOf = id => [...(divs.get(id) || [])];
  const all = db.customers.filter(c => !q || [c.name, c.phone, c.email, c.address, c.city].join(' ').toLowerCase().includes(q)).filter(c => state.div === 'all' || (divs.get(c.id) || new Set()).has(state.div));
  const rows = state.filters.custAll ? all : all.slice(0, 200);
  const dupN = duplicateGroups().length;
  return head('Customers', `${db.customers.length} customers total`, `${dupN ? `<a class="btn" href="#/duplicates">⚠ ${dupN} possible duplicate${dupN > 1 ? 's' : ''}</a>` : ''}<button class="btn" data-act="exportCsv" data-what="customers">⇩ CSV</button><button class="btn primary" data-act="newCustomer">＋ Customer</button>`) + `
  <div class="card"><div class="toolbar"><input id="cq" placeholder="Search by name, phone, address…" value="${esc(state.filters.cq || '')}" style="flex:1;min-width:200px"></div>
  <div class="table-wrap"><table><thead><tr><th>Customer</th><th>Contact</th><th>Address</th><th>Divisions</th><th class="right">Lifetime value</th><th class="right">Balance</th></tr></thead><tbody>
  ${rows.map(c => { const b = bal.get(c.id) || 0; return `<tr class="click" data-go="#/customer/${c.id}"><td><div class="row"><span class="avatar" style="background:#6366f1">${initials(c.name)}</span><div><div class="b">${esc(c.name)}</div><div class="small muted">${esc(srcEN(c.source))}</div></div></div></td><td><div>${esc(c.phone)}</div><div class="small muted">${esc(c.email)}</div></td><td>${esc(c.address)}<div class="small muted">${esc(c.city)} ${esc(c.zip)}</div></td><td><div class="row">${divsOf(c.id).map(divPill).join('')}</div></td><td class="right">${money(ltv.get(c.id) || 0)}</td><td class="right ${b ? 'b down' : 'muted'}">${b ? money(b) : '—'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">No results</td></tr>'}
  </tbody></table></div>${rows.length < all.length ? `<div style="padding:12px"><span class="small muted">Showing ${rows.length} of ${all.length} — search to narrow it down.</span> <button class="btn sm" data-act="filt" data-f="custAll" data-v="1">Show all</button></div>` : ''}</div>`;
};
ROUTES['customers:after'] = () => { const i = $('#cq'); if (!i) return; i.oninput = () => { state.filters.cq = i.value; const pos = i.selectionStart; render(); const n = $('#cq'); n.focus(); n.setSelectionRange(pos, pos); }; };

ROUTES.customer = id => {
  const c = db.customers.find(x => x.id === id); if (!c) return '<div class="empty">Customer not found</div>';
  const tab = state.tabs.cust || 'overview';
  const jobs = db.jobs.filter(j => j.customerId === id), ests = db.estimates.filter(e => e.customerId === id), invs = db.invoices.filter(i => i.customerId === id), leads = db.leads.filter(l => l.customerId === id), plans = db.plans.filter(p => p.customerId === id);
  const addr = encodeURIComponent(`${c.address}, ${c.city} ${c.zip}`);
  const p = c.property || {};
  let body = '';
  if (tab === 'overview') body = `
    <div class="grid g2">
      <div class="card"><div class="card-h"><h3>Jobs (${jobs.length})</h3><button class="btn sm" data-act="newJob" data-cust="${c.id}">＋</button></div><div class="card-b">${jobs.map(j => `<div class="list-item click" data-go="#/job/${j.id}" style="cursor:pointer"><div style="flex:1"><div class="b">${j.number} · ${esc(j.title)}</div><div class="small muted">${j.start ? fDate(j.start) : 'No date'}</div></div>${divPill(j.division)} ${pill(JOB_ST, j.status)}</div>`).join('') || '<div class="muted">No jobs</div>'}</div></div>
      <div class="card"><div class="card-h"><h3>Estimates (${ests.length})</h3><button class="btn sm" data-act="newEstimate" data-cust="${c.id}">＋</button></div><div class="card-b">${ests.map(e => `<div class="list-item click" data-go="#/estimate/${e.id}" style="cursor:pointer"><div style="flex:1"><div class="b">${e.number} · ${esc(e.title)}</div><div class="small muted">${fDate(e.createdAt)}</div></div><b>${money(e.status === 'approved' ? estTotal(e) : estMax(e))}</b> ${pill(EST_ST, e.status)}</div>`).join('') || '<div class="muted">No estimates</div>'}</div></div>
      <div class="card"><div class="card-h"><h3>Invoices (${invs.length})</h3><button class="btn sm" data-act="newInvoice" data-cust="${c.id}">＋</button></div><div class="card-b">${invs.map(i => `<div class="list-item click" data-go="#/invoice/${i.id}" style="cursor:pointer"><div style="flex:1"><div class="b">${i.number}</div><div class="small muted">${fDate(i.createdAt)}</div></div><b>${money(invTotal(i))}</b> ${pill(INV_ST, invStatus(i))}</div>`).join('') || '<div class="muted">No invoices</div>'}</div></div>
      <div class="card"><div class="card-h"><h3>Leads & memberships</h3><button class="btn sm" data-act="newPlan" data-cust="${c.id}">＋ Membership</button></div><div class="card-b">${leads.map(l => `<div class="list-item"><div style="flex:1">${esc(l.title)}</div>${divPill(l.division)}<span class="pill">${leadStageName(l)}</span></div>`).join('')}${plans.map(pl => `<div class="list-item"><div style="flex:1"><b>${esc(pl.name)}</b><div class="small muted">Next visit ${fDate(parseLocal(pl.nextVisit))}</div></div><span class="pill ok">${money(pl.price)}/${pl.interval === 'month' ? 'mo' : 'yr'}</span></div>`).join('') || (leads.length ? '' : '<div class="muted">Nothing yet</div>')}</div></div>
    </div>`;
  if (tab === 'property') body = `
    <div class="card mb"><div class="card-h"><h3>Properties (${(c.properties || []).length + 1})</h3><button class="btn sm" data-act="addProperty" data-id="${c.id}">＋ Property</button></div><div class="card-b"><div class="list-item"><div style="flex:1"><b>Main</b> · ${esc([c.address, c.city, c.zip].filter(Boolean).join(', '))}</div></div>${(c.properties || []).map(pp => `<div class="list-item"><div style="flex:1"><b>${esc(pp.label || 'Property')}</b> · ${esc([pp.address, pp.city, pp.zip].filter(Boolean).join(', '))}${pp.access ? `<div class="small muted">Access: ${esc(pp.access)}</div>` : ''}</div><span class="small muted">${db.jobs.filter(j => j.propertyId === pp.id).length} projects</span></div>`).join('')}</div></div>
    <div class="grid g2">
      <div class="card"><div class="card-h"><h3>Property</h3><button class="btn sm" data-act="editProperty" data-id="${c.id}">Edit</button></div><div class="card-b"><div class="calc-out">
        <div><div class="l">Roof type</div><div class="b">${esc(p.roofType || '—')}</div></div><div><div class="l">Roof age</div><div class="b">${p.roofAge ? p.roofAge + ' years' : '—'}</div></div>
        <div><div class="l">Living area</div><div class="b">${p.sqft ? Number(p.sqft).toLocaleString() + ' ft²' : '—'}</div></div><div><div class="l">Stories</div><div class="b">${esc(p.stories || '—')}</div></div>
        <div><div class="l">Utility</div><div class="b">${esc(p.utility || '—')}</div></div><div><div class="l">Average bill</div><div class="b">${p.avgBill ? money(p.avgBill) + '/mo' : '—'}</div></div>
      </div>${p.roofAge >= 15 ? `<p class="small"><span class="pill warn">Opportunity</span> ${p.roofAge}-year-old roof: good candidate for replacement before going solar.</p>` : ''}${p.avgBill >= 200 ? `<p class="small"><span class="pill brand">Opportunity</span> High bill (${money(p.avgBill)}/mo): strong candidate for solar + battery.</p>` : ''}</div></div>
      <div class="card"><div class="card-h"><h3>Installed equipment</h3><button class="btn sm" data-act="addEquip" data-id="${c.id}">＋ Equipment</button></div><div class="card-b">${(c.equipment || []).map(eq => { const exp = eq.warranty && parseLocal(eq.warranty) < new Date(); return `<div class="list-item"><div style="flex:1"><div class="b">${esc(eq.type)} — ${esc(eq.brand)}</div><div class="small muted">Model ${esc(eq.model)} · S/N ${esc(eq.serial)} · Installed ${fDate(parseLocal(eq.installed))}</div></div><span class="pill ${exp ? 'bad' : 'ok'}">${exp ? 'Warranty expired' : 'Warranty until ' + fDate(parseLocal(eq.warranty))}</span><button class="btn ghost sm danger" data-act="delEquip" data-id="${c.id}" data-eq="${eq.id}">✕</button></div>`; }).join('') || '<div class="muted">Track HVAC units, inverters, panels or batteries to follow up on warranties.</div>'}</div></div>
    </div>`;
  if (tab === 'conv') body = `<div class="card"><div class="card-b" id="ghlConv"><span class="muted small">Loading conversation from HighLevel…</span></div></div>`;
  if (tab === 'notes') body = `<div class="card"><div class="card-b"><label class="f">Internal notes<textarea id="custNotes" style="min-height:200px">${esc(c.notes)}</textarea></label><div class="row mt"><button class="btn primary" data-act="saveNotes" data-id="${c.id}">Save notes</button></div></div></div>`;
  return `<div class="small muted mb"><a href="#/customers">Customers</a> / ${esc(c.name)}</div>` + head(esc(c.name), `${esc(c.address)}, ${esc(c.city)} ${esc(c.zip)} · Customer since ${fDate(c.createdAt)} · ${esc(srcEN(c.source))}`,
    `<a class="btn" href="tel:${esc(c.phone)}">✆ Call</a><a class="btn" href="sms:${esc(c.phone)}">✉ SMS</a><a class="btn" href="mailto:${esc(c.email)}">@ Email</a><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${addr}">⌖ Map</a><button class="btn" data-act="editCustomer" data-id="${c.id}">Edit</button><button class="btn primary" data-act="newEstimate" data-cust="${c.id}">＋ Estimate</button>`) + `
  <div class="grid g4 mb">${kpi('Lifetime value', money(custLTV(id)))}${kpi('Balance due', money(custBal(id)))}${kpi('Jobs', jobs.length, jobs.filter(j => j.status === 'completed').length + ' completed')}${kpi('Contact', `<span style="font-size:15px">${esc(c.phone)}</span>`, esc(c.email))}</div>
  <div class="tabs">${[['overview', 'Overview'], ['conv', '💬 Conversation'], ['property', 'Property & equipment'], ['notes', 'Notes']].map(([k, v]) => `<button data-act="tab" data-t="cust" data-v="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>${body}`;
};

/* ───────────── ESTIMADOS ───────────── */
function createEstimate({ customerId, division, title, items }) {
  const e = { id: uid(), number: nextNum('est'), customerId, division: division || 'solar', title: title || 'New estimate', status: 'draft', createdAt: iso(new Date()), validUntil: ymd(addDays(new Date(), 30)), options: [{ id: uid(), name: 'Good', items: items || [] }], selected: null, notes: '', deposit: division === 'roofing' ? 30 : division === 'solar' ? 10 : 0 };
  db.estimates.unshift(e); log(`Estimate ${e.number} created for ${cust(customerId).name}`); return e;
}
function newEstimateModal(customerId) {
  form({ title: 'New estimate', fields: [{ k: 'customerId', label: 'Customer', type: 'select', options: custOptions(), value: customerId }, { k: 'division', label: 'Division', type: 'select', options: divOptions(), value: state.div !== 'all' ? state.div : 'solar' }, { k: 'title', label: 'Title', full: true, required: true, ph: 'e.g. 28-square roof replacement' }], saveLabel: 'Create', onSave(v) { const e = createEstimate(v); setTimeout(() => location.hash = '#/estimate/' + e.id); } });
}
ROUTES.estimates = () => {
  const f = state.filters.est || 'all';
  const list = db.estimates.filter(divOK).filter(e => f === 'all' || e.status === f);
  const all = db.estimates.filter(divOK);
  const sum = s => all.filter(e => e.status === s).reduce((a, e) => a + (s === 'approved' ? estTotal(e) : estMax(e)), 0);
  return head('Estimates', 'Good / Better / Best proposals with financing', `<button class="btn primary" data-act="newEstimate">＋ Estimate</button>`) + `
  <div class="grid g4 mb">${kpi('Drafts', all.filter(e => e.status === 'draft').length, money(sum('draft')))}${kpi('Sent', all.filter(e => e.status === 'sent').length, money(sum('sent')) + ' pending')}${kpi('Approved', all.filter(e => e.status === 'approved').length, money(sum('approved')))}${kpi('Declined', all.filter(e => e.status === 'declined').length, money(sum('declined')))}</div>
  <div class="card"><div class="toolbar">${[['all', 'All'], ...Object.entries(EST_ST).map(([k, v]) => [k, v[0]])].map(([k, v]) => `<button class="btn sm ${f === k ? 'primary' : ''}" data-act="filt" data-f="est" data-v="${k}">${v}</button>`).join('')}</div>
  <div class="table-wrap"><table><thead><tr><th>#</th><th>Customer</th><th>Title</th><th>Division</th><th>Options</th><th>Date</th><th class="right">Amount</th><th>Status</th></tr></thead><tbody>
  ${list.map(e => `<tr class="click" data-go="#/estimate/${e.id}"><td class="b">${e.number}</td><td>${custLink(e.customerId)}</td><td>${esc(e.title)}</td><td>${divPill(e.division)}</td><td>${e.options.length}</td><td>${fDate(e.createdAt)}</td><td class="right b">${e.options.length > 1 && e.status !== 'approved' ? money(Math.min(...e.options.map(o => totalOf(o.items)))) + '–' : ''}${money(e.status === 'approved' ? estTotal(e) : estMax(e))}</td><td>${pill(EST_ST, e.status)}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No estimates</td></tr>'}
  </tbody></table></div></div>`;
};
ROUTES.estimate = id => {
  const e = db.estimates.find(x => x.id === id); if (!e) return '<div class="empty">Estimate not found</div>';
  const k = Math.min(state.tabs['opt' + id] ?? (e.selected ?? 0), e.options.length - 1), opt = e.options[k];
  const tot = totalOf(opt.items), mo = monthly(tot, num(db.settings.apr), num(db.settings.term));
  const editable = e.status !== 'approved';
  const c = cust(e.customerId);
  return `<div class="small muted mb"><a href="#/estimates">Estimates</a> / ${e.number}</div>` + head(`${e.number} · ${esc(e.title)}`, `${custLink(e.customerId)} · ${divPill(e.division)} · Created ${fDate(e.createdAt)} · Valid until ${fDate(parseLocal(e.validUntil))}`,
    `${pill(EST_ST, e.status)}<button class="btn" data-act="previewEst" data-id="${e.id}">⎙ Preview / PDF</button>${e.status !== 'declined' ? `<button class="btn primary" data-act="portalLink" data-kind="estimate" data-id="${e.id}">🔗 Send signing link</button>` : ''}${e.status === 'draft' ? `<button class="btn" data-act="sendEst" data-id="${e.id}">Mark as sent</button>` : ''}${['sent', 'draft'].includes(e.status) ? `<button class="btn ok" data-act="approveEst" data-id="${e.id}" data-k="${k}">✓ Approve "${esc(opt.name)}"</button><button class="btn danger" data-act="declineEst" data-id="${e.id}">Decline</button>` : ''}${e.status === 'approved' ? `<span class="small muted">Approved option: <b>${esc(e.options[e.selected].name)}</b>${e.signedBy ? ` · ✍ signed online by <b>${esc(e.signedBy)}</b>` : ''}</span>` : ''}${e.status === 'declined' && e.declineReason ? `<span class="small muted">Reason: ${esc(e.declineReason)}</span>` : ''}${e.status === 'declined' ? `<button class="btn" data-act="reopenEst" data-id="${e.id}">Reopen</button>` : ''}`) + `
  <div id="portalInfo" class="mb" hidden></div>
  <div class="opt-tabs">${e.options.map((o, i) => `<button data-act="optTab" data-id="${e.id}" data-k="${i}" class="${i === k ? 'on' : ''}"><div class="b">${esc(o.name)} ${e.selected === i ? '✓' : ''}</div><div class="small muted">${money(totalOf(o.items))} · ${o.items.length} items</div></button>`).join('')}${editable && e.options.length < 3 ? `<button data-act="addOpt" data-id="${e.id}"><div class="b">＋ Option</div><div class="small muted">Duplicates the current one</div></button>` : ''}</div>
  <div class="grid g-2-1">
    <div class="card"><div class="card-h"><h3>${editable ? `<input class="inp" style="width:220px;padding:6px 9px" data-act-input="optName" data-id="${e.id}" data-k="${k}" value="${esc(opt.name)}">` : esc(opt.name)}</h3>${editable && e.options.length > 1 ? `<button class="btn sm danger" data-act="delOpt" data-id="${e.id}" data-k="${k}">Delete option</button>` : ''}</div><div class="card-b">${itemsTable(opt.items, editable, `est:${e.id}:${k}`)}</div></div>
    <div>
      <div class="card"><div class="card-h"><h3>Financing</h3></div><div class="card-b"><div class="kpi" style="padding:0"><div class="l">Estimated monthly payment</div><div class="v">${money(mo)}<span class="small muted">/mo</span></div><div class="s">${db.settings.term} months · ${db.settings.apr}% APR · on ${money(tot)}</div></div><p class="small muted">Set rate and term in Settings. Subject to credit approval.</p></div></div>
      <div class="card mt"><div class="card-h"><h3>Terms</h3></div><div class="card-b form" style="grid-template-columns:1fr">
        <label class="f">Deposit on approval (%)<input type="number" class="inp" data-act-input="estDeposit" data-id="${e.id}" value="${e.deposit || 0}" ${editable ? '' : 'disabled'}></label>
        <label class="f">Valid until<input type="date" class="inp" data-act-input="estValid" data-id="${e.id}" value="${e.validUntil}" ${editable ? '' : 'disabled'}></label>
        <label class="f">Notes for the customer<textarea class="inp" data-act-input="estNotes" data-id="${e.id}" ${editable ? '' : 'disabled'}>${esc(e.notes)}</textarea></label>
        ${num(e.deposit) ? `<div class="small">Deposit: <b>${money(tot * num(e.deposit) / 100)}</b></div>` : ''}
      </div></div>
      <div class="card mt"><div class="card-h"><h3>Customer</h3></div><div class="card-b"><div class="b">${esc(c.name)}</div><div class="small muted">${esc(c.address)}, ${esc(c.city)}<br>${esc(c.phone)} · ${esc(c.email)}</div>${db.jobs.filter(j => j.estimateId === e.id).map(j => `<div class="mt"><a class="btn sm" href="#/job/${j.id}">→ Job ${j.number}</a></div>`).join('')}<div class="mt"><button class="btn sm danger" data-act="delEst" data-id="${e.id}">Delete estimate</button></div></div></div>
    </div>
  </div>`;
};
function docHTML({ kind, number, date, extraMeta = '', customerId, items, notes, footer = '', bodyHTML }) {
  const s = db.settings, c = cust(customerId);
  return `<div class="doc"><div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap"><div><div style="display:flex;align-items:center;gap:10px"><div class="logo">${esc(String(s.company || 'N').trim().charAt(0).toUpperCase())}</div><div><div style="font-weight:800;font-size:20px">${esc(s.company)}</div><div style="color:#64748b;font-size:12px">${esc(s.license)}</div></div></div><div style="color:#64748b;font-size:12.5px;margin-top:8px">${esc(s.address)}<br>${esc(s.phone)} · ${esc(s.email)}</div></div>
  <div style="text-align:right"><div style="font-size:22px;font-weight:800;letter-spacing:.02em">${kind}</div><div style="color:#64748b">${number}</div><div style="font-size:12.5px;margin-top:6px">${date}${extraMeta}</div></div></div>
  <div style="margin:22px 0;padding:14px;background:#f8fafc;border-radius:10px"><div style="font-size:11px;text-transform:uppercase;color:#64748b;letter-spacing:.06em">Prepared for</div><div style="font-weight:700">${esc(c.name)}</div><div style="font-size:12.5px;color:#475569">${esc(c.address)}, ${esc(c.city)} ${esc(c.zip)}<br>${esc(c.phone)} · ${esc(c.email)}</div></div>
  ${bodyHTML ?? itemsTable(items, false)}${notes ? `<div style="margin-top:16px;font-size:12.5px;color:#475569;white-space:pre-wrap"><b>Notes:</b> ${esc(notes)}</div>` : ''}${footer}<div style="margin-top:24px;font-size:11.5px;color:#94a3b8">${esc(s.terms)}</div></div>`;
}
function previewEstimate(e) {
  const blocks = e.options.map((o, i) => `<h3 style="margin:20px 0 8px">Option ${i + 1}: ${esc(o.name)} — ${money2(totalOf(o.items))} <span style="font-weight:400;color:#64748b;font-size:13px">· or ${money(monthly(totalOf(o.items), num(db.settings.apr), num(db.settings.term)))}/mo financed</span></h3>${itemsTable(o.items, false)}`).join('');
  const html = docHTML({ kind: 'ESTIMATE', number: e.number, date: 'Date: ' + fDate(e.createdAt), extraMeta: `<br>Valid until: ${fDate(parseLocal(e.validUntil))}`, customerId: e.customerId, items: [], notes: e.notes, bodyHTML: `<h2 style="margin:0">${esc(e.title)}</h2>${blocks}` });
  modal({ title: 'Customer view', wide: true, body: html + `<div style="margin-top:20px;display:flex;gap:40px;flex-wrap:wrap"><div style="flex:1;min-width:200px;border-top:1px solid #cbd5e1;padding-top:6px;font-size:12px;color:#64748b">Customer signature</div><div style="width:160px;border-top:1px solid #cbd5e1;padding-top:6px;font-size:12px;color:#64748b">Date</div></div>`, foot: `<button class="btn" data-dismiss>Close</button><button class="btn primary" onclick="window.print()">⎙ Print / PDF</button>` });
}

function jobFromEstimate(e) {
  const k = e.selected ?? 0, items = e.options[k].items.map(x => ({ ...x, id: uid() }));
  const j = { id: uid(), number: nextNum('job'), customerId: e.customerId, division: e.division, title: e.title, techIds: [], start: null, duration: e.division === 'hvac' ? 6 : 8, status: 'unscheduled', items, checklist: CHECKLISTS[e.division].map(t => ({ id: uid(), t, done: false })), photos: [], notes: e.notes, estimateId: e.id, createdAt: iso(new Date()) };
  projInit(j); j.fin.budget = { price: subtotal(items), cost: costOf(items), byCat: { Materials: costOf(items) }, lockedAt: iso(new Date()), by: me(), fromEstimate: e.number };
  j.financing.mode = e.financing || 'cash'; hist(j, `Project created from ${e.number} (${e.options[k].name}) — original budget ${money2(subtotal(items))} price / ${money2(costOf(items))} cost`);
  db.jobs.unshift(j); e.jobId = j.id;
  const lead = db.leads.find(l => l.estimateId === e.id || (l.customerId === e.customerId && l.division === e.division && !CLOSED.includes(l.stage)));
  if (lead && lead.stage !== 'won') { lead.stage = 'won'; lead.stageAt = iso(new Date()); emit('lead.stage', 'lead', lead, { to: 'won' }); }
  return j;
}

/* ───────────── PORTAL DEL CLIENTE ───────────── */
const portalUrl = token => location.origin + location.pathname.replace(/[^/]*$/, '') + 'portal.html?t=' + token;
const portalSeen = new Set();
// Procesa lo que el cliente hizo en el portal (firmas, rechazos, pagos). Un candado en el servidor
// evita que dos personas del equipo creen el mismo trabajo.
async function processPortal() {
  if (!cloud.on || cloud.portalBusy) return; cloud.portalBusy = true;
  let changed = false;
  try {
    for (const e of db.estimates) {
      if (e.status === 'approved' && e.approvedVia === 'portal' && !e.jobId && !portalSeen.has('a' + e.id)) {
        portalSeen.add('a' + e.id);
        const { data: mine } = await cloud.sb.rpc('opsboss_lock', { p_key: 'est-approved:' + e.id });
        if (!mine) continue;
        const j = jobFromEstimate(e);
        log(`✍ ${cust(e.customerId).name} signed and approved estimate ${e.number} online — ${money(estTotal(e))}`);
        emit('estimate.approved', 'estimate', e); emit('job.created', 'job', j);
        toast(`✍ ${cust(e.customerId).name} approved ${e.number} online. Job ${j.number} created.`); changed = true;
      }
      if (e.status === 'declined' && e.declinedVia === 'portal' && !e.declineSeen && !portalSeen.has('d' + e.id)) {
        portalSeen.add('d' + e.id);
        const { data: mine } = await cloud.sb.rpc('opsboss_lock', { p_key: 'est-declined:' + e.id });
        e.declineSeen = true; changed = true;
        if (!mine) continue;
        log(`${cust(e.customerId).name} declined estimate ${e.number} online${e.declineReason ? ': ' + e.declineReason : ''}`);
        emit('estimate.declined', 'estimate', e); toast(`${cust(e.customerId).name} declined ${e.number}`);
      }
    }
    for (const i of db.invoices) for (const pay of i.payments || []) {
      if (!pay.online || pay.seen || portalSeen.has('p' + pay.id)) continue;
      portalSeen.add('p' + pay.id);
      const { data: mine } = await cloud.sb.rpc('opsboss_lock', { p_key: 'pay:' + (pay.ref || pay.id) });
      pay.seen = true; changed = true;
      if (!mine) continue;
      log(`💳 Online payment of ${money2(pay.amount)} — ${cust(i.customerId).name} (${i.number})`);
      toast(`💳 ${cust(i.customerId).name} paid ${money2(pay.amount)} online`);
      emit('payment.received', 'invoice', i); if (invBal(i) <= 0.009) emit('invoice.paid', 'invoice', i);
    }
  } catch (err) { console.error('portal', err); }
  finally { cloud.portalBusy = false; }
  if (changed) { save(); remoteRender(); }
}
async function portalInfo(kind, id) {
  const box = $('#portalInfo'); if (!box || !cloud.on) return;
  const [{ data: links }, { data: evs }] = await Promise.all([
    cloud.sb.from('opsboss_portal_links').select('token,view_count,first_viewed_at,last_viewed_at,created_at,revoked').eq('kind', kind).eq('record_id', id).order('created_at', { ascending: false }),
    cloud.sb.from('opsboss_portal_events').select('id,event,signer_name,option_index,amount,reason,ip,created_at').eq('kind', kind).eq('record_id', id).order('created_at', { ascending: false }),
  ]);
  if (!$('#portalInfo') || (!links?.length && !evs?.length)) return;
  const views = (links || []).reduce((a, l) => a + l.view_count, 0), lastView = (links || []).map(l => l.last_viewed_at).filter(Boolean).sort().pop();
  const evTxt = { approved: '✍ Signed and approved', declined: '✕ Declined', paid: '💳 Paid online' };
  box.hidden = false;
  box.innerHTML = `<div class="card"><div class="card-b row" style="gap:16px;justify-content:space-between"><div class="row" style="gap:16px"><span class="pill ${views ? 'brand' : ''}">👁 ${views ? `Viewed ${views} ${views === 1 ? 'time' : 'times'} · last ${ago(lastView)}${/^\d/.test(ago(lastView)) ? ' ago' : ''}` : 'Customer has not opened the link yet'}</span>${(evs || []).map(ev => `<span class="small">${evTxt[ev.event] || ev.event}${ev.signer_name ? ' — ' + esc(ev.signer_name) : ''}${ev.amount ? ' · ' + money2(ev.amount) : ''} · ${fDate(ev.created_at)}${ev.event === 'approved' ? ` <button class="btn sm" data-act="viewSig" data-ev="${ev.id}">View signature</button>` : ''}</span>`).join('')}</div>${links?.length ? `<button class="btn sm" data-act="portalCopy" data-url="${esc(portalUrl(links[0].token))}">Copy link</button>` : ''}</div></div>`;
}
ROUTES['estimate:after'] = id => portalInfo('estimate', id);
ROUTES['invoice:after'] = id => portalInfo('invoice', id);

/* ───────────── HighLevel ───────────── */
const ghlOn = () => cloud.on && cloud.ghl && cloud.ghl.connected;
async function ghlCall(action, payload = {}) {
  const { data: { session } } = await cloud.sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/opsboss-ghl`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session ? session.access_token : ''}` }, body: JSON.stringify({ action, ...payload }) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error(out.message || out.error || 'HighLevel error ' + r.status);
  return out;
}
async function ghlLoadConfig() { if (!cloud.on) return; try { const { data } = await cloud.sb.rpc('opsboss_ghl_config'); cloud.ghl = data || {}; } catch (e) { cloud.ghl = {}; } }
// Vincula un cliente de Tasquill con su contacto de HighLevel (busca por teléfono/email; si no existe, lo crea).
async function ghlEnsure(c) {
  if (c.ghlId) return c.ghlId;
  const out = await ghlCall('link', { customer: { name: c.name, phone: c.phone, email: c.email, address: c.address, city: c.city, zip: c.zip } });
  c.ghlId = out.contactId; save();
  if (out.created) log(`HighLevel contact created for ${c.name}`);
  return c.ghlId;
}
async function ghlSend(c, type, text, subject) {
  const ch = type === 'Email' ? 'email' : 'sms';
  if (c.consent && c.consent[ch] === false) throw new Error(`${c.name} opted out of ${ch.toUpperCase()}`);
  const id = await ghlEnsure(c);
  await ghlCall('send', { contactId: id, type, message: text, subject });
  log(`${type === 'Email' ? '@ Email' : '✉ SMS'} sent to ${c.name} via HighLevel`);
}
const ghlContactUrl = id => `https://app.gohighlevel.com/v2/location/${cloud.ghl && cloud.ghl.locationId}/contacts/detail/${id}`;
ROUTES['customer:after'] = async id => {
  const box = $('#ghlConv'); if (!box) return;
  const c = byId('customers', id);
  if (!ghlOn()) { box.innerHTML = `<div class="empty">Connect HighLevel in <a href="#/settings">Settings</a> to see SMS, calls and emails here.</div>`; return; }
  if (!c.phone && !c.email) { box.innerHTML = '<div class="empty">Add a phone or email to this customer to link HighLevel.</div>'; return; }
  try {
    const cid = await ghlEnsure(c);
    const h = await ghlCall('history', { contactId: cid, limit: 60 });
    if (!$('#ghlConv')) return;
    const msgs = (h.messages || []).slice().reverse();
    const bubble = m => {
      const out = m.direction === 'outbound', when = new Date(m.date).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      if (m.type === 'call') return `<div class="list-item"><span class="pill ${m.callStatus === 'completed' ? 'ok' : 'warn'}">📞 ${out ? 'Outbound' : 'Inbound'} call</span><div style="flex:1" class="small">${m.duration ? Math.round(m.duration / 60) + ' min' : ''} ${esc(m.callStatus || m.status || '')}</div><span class="small muted">${when}</span></div>`;
      return `<div style="display:flex;justify-content:${out ? 'flex-end' : 'flex-start'};margin:6px 0"><div style="max-width:78%;background:${out ? 'var(--brand)' : 'var(--panel-2)'};color:${out ? '#fff' : 'var(--text)'};border:1px solid var(--border);border-radius:12px;padding:8px 11px"><div class="small" style="white-space:pre-wrap">${m.type === 'email' ? '<b>@ ' + esc(m.subject || 'Email') + '</b><br>' : ''}${esc(m.body || '(' + m.type + ')')}</div><div style="font-size:11px;opacity:.7;margin-top:3px">${when}${m.status ? ' · ' + esc(m.status) : ''}</div></div></div>`;
    };
    box.innerHTML = `<div class="row mb" style="justify-content:space-between"><span class="small muted">Last ${msgs.length} messages from HighLevel</span><div class="row"><a class="btn sm" href="${esc(ghlContactUrl(cid))}" target="_blank" rel="noopener">📞 Call / open in HighLevel ↗</a><button class="btn sm" data-act="ghlRefresh" data-id="${c.id}">↻</button></div></div>
      <div style="max-height:420px;overflow:auto;padding:4px 2px" id="ghlMsgs">${msgs.map(bubble).join('') || '<div class="empty">No conversation yet.</div>'}</div>
      <div class="row mt" style="align-items:flex-end"><textarea class="inp" id="ghlText" placeholder="Write an SMS…" style="flex:1;min-height:60px"></textarea><button class="btn primary" data-act="ghlSendSms" data-id="${c.id}">Send SMS</button></div>`;
    const ml = $('#ghlMsgs'); if (ml) ml.scrollTop = ml.scrollHeight;
  } catch (e) { if ($('#ghlConv')) $('#ghlConv').innerHTML = `<div class="auth-msg bad">HighLevel: ${esc(e.message)}</div>`; }
};
// Leads que llegan desde HighLevel: disparan los workflows de "lead creado" una sola vez.
async function processGhlLeads() {
  if (!cloud.on) return;
  for (const l of db.leads) {
    if (l.via !== 'highlevel' || l.wfFired || portalSeen.has('g' + l.id)) continue;
    portalSeen.add('g' + l.id);
    const { data: mine } = await cloud.sb.rpc('opsboss_lock', { p_key: 'ghl-lead:' + l.id });
    l.wfFired = true;
    if (mine) { toast(`📥 New marketing lead: ${cust(l.customerId).name}`); emit('lead.created', 'lead', l); }
    save();
  }
}

/* ───────────── PROJECT PHOTOS (financier / QA checklists) ───────────── */
// Una línea por foto requerida. Las que empiezan con "?" son opcionales. Editables en Settings.
const PHOTO_DEFAULTS = {
  solar: [
    'Front of house with address number visible',
    'Utility meter close-up (meter number readable)',
    'Main service panel — door closed with label',
    'Main service panel — dead front removed (breakers & bus)',
    'Main panel rating label (bus bar & main breaker)',
    'Roof — each array plane before install',
    '? Attic / rafters at array location',
    'Attachments and flashing before modules',
    'Racking and rails installed',
    'Grounding / bonding (lugs, WEEB, ground wire)',
    'Each array — full view with all modules visible',
    'Module spec label (model & wattage)',
    'Module serial numbers / layout map',
    'Inverter or microinverter label & serials',
    'Junction box / combiner — open, wiring visible',
    'Conduit run from array to point of interconnection',
    'AC disconnect with labels',
    'Point of interconnection (PV breaker or line-side tap)',
    'Production meter / CTs installed',
    'NEC placards & warning labels',
    '? Battery — installed unit, label and serial',
    'Monitoring gateway installed',
    'Commissioning screen — system producing / online',
    'Final — house with completed system',
    'Site cleanup',
  ],
  hvac: [
    'Front of house with address number visible',
    'Old outdoor unit before removal (data plate)',
    'Old indoor unit / furnace before removal (data plate)',
    'New outdoor unit installed — full view',
    'New outdoor unit data plate (model & serial)',
    'New indoor unit / air handler / furnace installed',
    'New indoor unit data plate (model & serial)',
    'Line set and insulation',
    'Condensate drain and safety switch',
    'Electrical disconnect and whip',
    'Pad / mounting and clearances',
    'Refrigerant charge — gauge readings',
    'Supply and return temperature readings',
    'Filter installed',
    'Thermostat installed and running',
    '? Permit sticker / job card',
    'Site cleanup',
  ],
  roofing: [],
};
const pslug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
function photoReqs(division) {
  const lines = (db.settings.photoReqs && db.settings.photoReqs[division]) || PHOTO_DEFAULTS[division] || [];
  const seen = new Set();
  return lines.map(l => { const t = String(l).trim(), opt = t.startsWith('?'), label = t.replace(/^\?\s*/, ''); return { id: pslug(label), label, required: !opt }; })
    .filter(r => r.label && !seen.has(r.id) && seen.add(r.id));
}
function photoStatus(j, pack) {
  const pk = pack || (PHOTO_PACKS[j.division] ? j.division : 'solar'), reqs = photoReqs(pk), shots = (j.reqPhotos || []).filter(s => shotPack(j, s) === pk);
  const has = r => shots.some(s => s.reqId === r.id);
  return { reqs, shots, done: reqs.filter(has).length, total: reqs.length, required: reqs.filter(r => r.required).length, requiredDone: reqs.filter(r => r.required && has(r)).length, missing: reqs.filter(r => r.required && !has(r)) };
}
// Reduce la foto y le imprime número de trabajo, requisito, dirección y fecha/hora.
function stampPhoto(file, lines, max = 1600) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height)), w = Math.round(img.width * s), h = Math.round(img.height * s);
        const fs = Math.max(14, Math.round(w / 55)), band = Math.round(fs * 1.5 * lines.length + fs * 0.6);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
        g.drawImage(img, 0, 0, w, h);
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, h - band, w, band);
        g.fillStyle = '#fff'; g.font = `600 ${fs}px Inter, Arial, sans-serif`; g.textBaseline = 'top';
        lines.forEach((t, i) => g.fillText(t, Math.round(fs * 0.6), h - band + Math.round(fs * 0.35) + i * Math.round(fs * 1.5), w - fs));
        cv.toBlob(b => b ? res(b) : rej(new Error('Could not process photo')), 'image/jpeg', 0.82);
      };
      img.onerror = () => rej(new Error('Unsupported image'));
      img.src = r.result;
    };
    r.onerror = () => rej(new Error('Could not read photo'));
    r.readAsDataURL(file);
  });
}
const blobToDataUrl = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
async function savePhoto(j, req, file, pack) {
  const c = cust(j.customerId), when = new Date();
  const blob = await stampPhoto(file, [`${j.number} · ${PHOTO_PACKS[pack || j.division] || ''} · ${req.label}`, `${[c.address, c.city].filter(Boolean).join(', ')} · ${when.toLocaleString('en-US')}`], cloud.on ? 1600 : 1000);
  pack = pack || (PHOTO_PACKS[j.division] ? j.division : 'solar');
  const shot = { id: uid(), pack, reqId: req.id, label: req.label, takenAt: iso(when), by: cloud.user ? cloud.user.email : 'local' };
  if (cloud.on) {
    const path = cpath(`jobs/${j.id}/${pack}-${req.id}-${shot.id}.jpg`);
    shot.path = path;
    let err = null;
    if (navigator.onLine === false) err = new Error('offline');
    else { try { const { error } = await cloud.sb.storage.from('opsboss-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false }); err = error; } catch (e) { err = e; } }
    if (err) { shot.pending = true; await uqPut({ id: shot.id, jobId: j.id, path, blob, label: req.label, error: navigator.onLine === false ? '' : (err.message || String(err)), ts: iso(when) }); uqRefresh(); toast('📶 Saved on this phone — it will upload when the connection is back'); }
  } else shot.data = await blobToDataUrl(blob);
  (j.reqPhotos = j.reqPhotos || []).push(shot);
  log(`📷 ${req.label} — ${j.number}`);
  save();
  return shot;
}
const photoUrlCache = new Map();
async function photoUrls(shots) {
  const out = {}, need = [];
  if (shots.some(s => s.pending)) { try { const all = await uqAll(); shots.filter(s => s.pending).forEach(s => { const it = all.find(x => x.id === s.id); if (it) out[s.id] = URL.createObjectURL(it.blob); }); } catch (e) { /* sin cola */ } }
  for (const s of shots) {
    if (s.data) out[s.id] = s.data;
    else if (s.path && !s.pending) { const c = photoUrlCache.get(s.path); if (c && c.exp > Date.now()) out[s.id] = c.url; else need.push(s); }
  }
  if (need.length && cloud.on) {
    const { data } = await cloud.sb.storage.from('opsboss-photos').createSignedUrls(need.map(s => s.path), 3600);
    (data || []).forEach((d, i) => { if (d.signedUrl) { photoUrlCache.set(need[i].path, { url: d.signedUrl, exp: Date.now() + 50 * 60 * 1000 }); out[need[i].id] = d.signedUrl; } });
  }
  return out;
}
const photoProgress = st => `<div class="progress" style="height:10px"><div style="width:${st.total ? st.done / st.total * 100 : 0}%;background:${st.missing.length ? 'var(--warn)' : 'var(--ok)'}"></div></div>`;

ROUTES.field = () => {
  const q = (state.filters.fq || '').toLowerCase(), today = new Date();
  const jobs = db.jobs.filter(divOK).filter(j => j.status !== 'cancelled')
    .filter(j => !q || [j.number, j.title, cust(j.customerId).name, cust(j.customerId).address].join(' ').toLowerCase().includes(q))
    .map(j => ({ j, st: photoStatus(j), rank: j.status === 'inprogress' ? 0 : j.start && sameDay(j.start, today) ? 1 : j.status === 'completed' ? 4 : 2 }))
    .sort((a, b) => a.rank - b.rank || (a.st.missing.length ? 0 : 1) - (b.st.missing.length ? 0 : 1));
  return head('Field work orders', 'Tap a job to open its work order: scope, tasks, photos, hours, materials, serials and customer sign-off.') + uqBar() + `
  <div class="card mb"><div class="toolbar"><input id="fq" placeholder="Search job #, customer, address…" value="${esc(state.filters.fq || '')}" style="flex:1;min-width:200px"></div></div>
  <div class="grid g3">${jobs.map(({ j, st }) => { const c = cust(j.customerId); return `<div class="card click" data-go="#/wo/${j.id}" style="cursor:pointer"><div class="card-b">
    <div class="row" style="justify-content:space-between"><b>${j.number}</b>${pill(JOB_ST, j.status)}</div>
    <div class="b mt">${esc(j.title)}</div><div class="small muted">${esc(c.name)} · ${esc([c.address, c.city].filter(Boolean).join(', '))}</div>
    <div class="row mt" style="justify-content:space-between">${divPill(j.division)}<span class="small ${st.missing.length ? 'down b' : 'up b'}">${st.missing.length ? `${st.missing.length} required missing` : '✓ All required photos'}</span></div>
    <div class="mt">${photoProgress(st)}<div class="small muted mt">${st.done}/${st.total} photos</div></div>
  </div></div>`; }).join('') || '<div class="card"><div class="empty">No jobs with a photo checklist yet. Solar and HVAC jobs get one automatically.</div></div>'}</div>`;
};
ROUTES['field:after'] = () => { const i = $('#fq'); if (!i) return; i.oninput = () => { state.filters.fq = i.value; const pos = i.selectionStart; render(); const n = $('#fq'); n.focus(); n.setSelectionRange(pos, pos); }; };

ROUTES.photos = id => {
  const j = db.jobs.find(x => x.id === id); if (!j) return '<div class="empty">Job not found</div>';
  const c = cust(j.customerId), pack = photoPackOf(j), st = photoStatus(j, pack), known = new Set(st.reqs.map(r => r.id));
  const thumbs = list => list.map(s => `<div style="position:relative"><img data-photo="${s.id}" alt="${esc(s.label)}" style="width:112px;height:84px;object-fit:cover;border-radius:8px;border:1px solid var(--border);background:var(--panel-2)"><button class="btn sm" style="position:absolute;top:3px;right:3px;padding:0 6px" data-act="delReqPhoto" data-job="${j.id}" data-shot="${s.id}" title="Delete photo">✕</button></div>`).join('');
  const other = st.shots.filter(s => !known.has(s.reqId));
  return `<div class="small muted mb"><a href="#/field">Field Photos</a> / ${j.number}</div>` + head(`📷 ${j.number} · ${esc(j.title)}`, `${esc(c.name)} · ${esc([c.address, c.city].filter(Boolean).join(', '))} · ${divPill(j.division)}`,
    `<a class="btn" href="#/job/${j.id}">Job details</a><button class="btn primary" data-act="photoPdf" data-id="${j.id}" data-pack="${pack}">⇩ Download ${PHOTO_PACKS[pack]} PDF</button>`) + photoPackTabs(j, pack) + `
  <div class="card mb"><div class="card-b"><div class="row" style="justify-content:space-between;margin-bottom:8px"><b>${st.done}/${st.total} photos · ${st.requiredDone}/${st.required} required</b><span class="small ${st.missing.length ? 'down b' : 'up b'}">${st.missing.length ? `${st.missing.length} required photos missing — the job can’t be completed yet` : '✓ Ready for the financier'}</span></div>${photoProgress(st)}</div></div>
  <div class="card">${st.reqs.map((r, i) => { const mine = st.shots.filter(s => s.reqId === r.id); return `<div class="list-item" style="padding:12px 16px;align-items:flex-start;flex-wrap:wrap">
    <div style="width:28px" class="b ${mine.length ? 'up' : r.required ? 'down' : 'muted'}">${mine.length ? '✓' : i + 1}</div>
    <div style="flex:1;min-width:200px"><div class="b">${esc(r.label)}</div><div class="small">${r.required ? '<span class="pill warn" style="font-size:11px">Required</span>' : '<span class="pill" style="font-size:11px">Optional</span>'} ${mine.length ? `<span class="muted">${mine.length} photo${mine.length > 1 ? 's' : ''}</span>` : ''}</div><div class="row mt">${thumbs(mine)}</div></div>
    <label class="btn ${mine.length ? '' : 'primary'}" style="align-self:center">📷 ${mine.length ? 'Add another' : 'Take photo'}<input type="file" accept="image/*" capture="environment" hidden data-act-input="reqPhoto" data-job="${j.id}" data-pack="${pack}" data-req="${r.id}"></label>
  </div>`; }).join('') || '<div class="empty">No checklist for this photo package yet. Add one in Settings → Required photos.</div>'}</div>
  ${other.length ? `<div class="card mt"><div class="card-h"><h3>Other photos</h3><span class="small muted">From items no longer on the checklist</span></div><div class="card-b"><div class="row">${thumbs(other)}</div></div></div>` : ''}`;
};
ROUTES['photos:after'] = async id => {
  const j = db.jobs.find(x => x.id === id); if (!j || !(j.reqPhotos || []).length) return;
  const urls = await photoUrls(j.reqPhotos);
  $$('img[data-photo]').forEach(im => { const u = urls[im.dataset.photo]; if (u) { im.src = u; im.onclick = () => window.open(u, '_blank'); im.style.cursor = 'zoom-in'; } });
};
function loadScript(src) { return new Promise((res, rej) => { if ([...document.scripts].some(s => s.src === src)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); }); }
async function imageForPdf(url, max = 1400) {
  const blob = await (await fetch(url)).blob(), data = await blobToDataUrl(blob);
  return await new Promise((res, rej) => { const im = new Image(); im.onload = () => { const s = Math.min(1, max / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * s); cv.height = Math.round(im.height * s); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); res({ data: cv.toDataURL('image/jpeg', 0.78), w: cv.width, h: cv.height }); }; im.onerror = rej; im.src = data; });
}
async function photoPdf(j, pack) {
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'pt', format: 'letter' }), _t = doc.text.bind(doc), pt = x => String(x ?? '').replace(/[—–]/g, '-').replace(/·/g, '|').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x00-\xFF]/g, ''), W = 612, H = 792, M = 40, c = cust(j.customerId), st = photoStatus(j, pack), s = db.settings;
  doc.text = (t, ...a) => _t(Array.isArray(t) ? t.map(pt) : pt(t), ...a);
  // Portada
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.text(s.company || 'Tasquill', M, 70);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(100); doc.text([s.license || '', [s.address, s.phone, s.email].filter(Boolean).join(' · ')], M, 88);
  doc.setTextColor(20); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(`${PHOTO_PACKS[pack || j.division] || 'Project'} Photo Report`, M, 140);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11);
  const info = [['Job', `${j.number} — ${j.title}`], ['Division', DIV[j.division] ? DIV[j.division].name : ''], ['Customer', c.name], ['Address', [c.address, c.city, c.zip].filter(Boolean).join(', ')], ['Install date', j.start ? fDate(j.start) : '—'], ['Generated', new Date().toLocaleString('en-US')], ['Photos', `${st.done}/${st.total} items · ${st.requiredDone}/${st.required} required`]];
  info.forEach(([k, v], i) => { doc.setFont('helvetica', 'bold'); doc.text(k, M, 170 + i * 18); doc.setFont('helvetica', 'normal'); doc.text(String(v || ''), M + 90, 170 + i * 18, { maxWidth: W - M * 2 - 90 }); });
  let y = 170 + info.length * 18 + 20;
  doc.setFont('helvetica', 'bold'); doc.setTextColor(st.missing.length ? 200 : 5, st.missing.length ? 40 : 150, st.missing.length ? 40 : 105);
  doc.text(st.missing.length ? `INCOMPLETE — ${st.missing.length} required photo(s) missing (marked MISSING below)` : 'COMPLETE — all required photos included', M, y);
  doc.setTextColor(20); y += 26;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Checklist', M, y); y += 16; doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  st.reqs.forEach((r, i) => {
    if (y > H - M) { doc.addPage(); y = M + 10; }
    const n = st.shots.filter(x => x.reqId === r.id).length, miss = r.required && !n;
    doc.setTextColor(miss ? 200 : 20, miss ? 40 : 20, miss ? 40 : 20);
    doc.text(`${n ? '[x]' : r.required ? '[  ]' : '[ - ]'} ${i + 1}. ${r.label}${n > 1 ? ` (${n} photos)` : ''}${r.required ? '' : ' (optional)'}${miss ? '  — MISSING' : ''}`, M + 6, y, { maxWidth: W - M * 2 - 6 });
    y += 13;
  });
  doc.setTextColor(20);
  // Fotos: 2 por página
  const urls = await photoUrls(st.shots), order = st.reqs.flatMap(r => st.shots.filter(x => x.reqId === r.id)).concat(st.shots.filter(x => !st.reqs.some(r => r.id === x.reqId)));
  const slotH = (H - M * 2 - 30) / 2;
  for (let i = 0; i < order.length; i++) {
    if (i % 2 === 0) doc.addPage();
    const shot = order[i], top = M + (i % 2) * (slotH + 30), ri = st.reqs.findIndex(r => r.id === shot.reqId);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(20);
    doc.text(`${ri >= 0 ? ri + 1 + '. ' : ''}${shot.label}`, M, top + 10, { maxWidth: W - M * 2 });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(110);
    doc.text(`${new Date(shot.takenAt).toLocaleString('en-US')} · ${shot.by || ''}`, M, top + 24);
    try {
      const im = await imageForPdf(urls[shot.id]); const boxW = W - M * 2, boxH = slotH - 40, sc = Math.min(boxW / im.w, boxH / im.h);
      doc.addImage(im.data, 'JPEG', M + (boxW - im.w * sc) / 2, top + 32, im.w * sc, im.h * sc);
    } catch (e) { doc.setTextColor(200, 40, 40); doc.text('Photo could not be loaded', M, top + 50); }
  }
  doc.save(`${j.number}-${pack || j.division}-photos.pdf`);
  log(`⇩ Photo report PDF downloaded — ${j.number}`);
}

/* ───────────── PROJECT FILE: service workflows, statuses, financials ───────────── */
const COST_CATS = ['Materials', 'Equipment', 'Own labor', 'Subcontract', 'Design & engineering', 'Permits', 'Electrical', 'Rentals', 'Disposal', 'Commissions', 'Financing fees', 'Warranty', 'Other'];
const FIN_MODES = [['cash', 'Cash'], ['loan', 'Loan'], ['lease', 'Lease'], ['ppa', 'PPA']];
const SERVICE_FLOW = {
  solar: [['visit', 'Site visit', ['Site survey and roof photos', 'Utility bill / usage collected']], ['design', 'Design', ['System design and layout', 'Design approved by customer']], ['permits', 'Permits & interconnection', ['Building / electrical permit approved', 'Interconnection application approved']], ['procurement', 'Procurement', ['Equipment ordered', 'Equipment delivered']], ['install', 'Installation', ['Racking and modules installed', 'Inverters / batteries and conduit']], ['inspection', 'Inspection', ['City inspection passed']], ['pto', 'PTO', ['Utility PTO received']], ['handoff', 'Handoff', ['Monitoring activated', 'Customer handoff and warranty documents']]],
  hvac: [['assessment', 'Assessment', ['Existing system documented', 'Load calculation (Manual J/S when applicable)']], ['design', 'Design', ['Equipment selected (AHRI match)']], ['program', 'Program validation', ['Rebate / HEAT Loan eligibility confirmed']], ['permits', 'Permits & procurement', ['Permit pulled', 'Equipment ordered']], ['install', 'Installation', ['Indoor and outdoor units installed', 'Electrical scope complete']], ['commissioning', 'Commissioning', ['Startup tests recorded']], ['docs', 'Documentation & handoff', ['Rebate / program paperwork submitted', 'Customer handoff']]],
  roofing: [['inspection', 'Inspection', ['Roof inspection photos']], ['measure', 'Measurement & scope', ['Measurement report', 'Scope and extras agreed']], ['schedule', 'Scheduling & materials', ['Materials ordered', 'Dumpster scheduled']], ['tearoff', 'Tear-off', ['Tear-off complete']], ['decking', 'Decking review', ['Decking inspected / replaced']], ['install', 'Installation', ['Underlayment and flashing', 'Shingles / metal installed']], ['cleanup', 'Cleanup & inspection', ['Magnet sweep and cleanup', 'Final inspection']], ['handoff', 'Handoff', ['Warranty registered']]],
};
const SPEC_FIELDS = {
  solar: [['utility', 'Utility'], ['usageKwh', 'Annual usage (kWh)', 'number'], ['dcKw', 'System size DC (kW)', 'number'], ['acKw', 'System size AC (kW)', 'number'], ['productionKwh', 'Est. production (kWh/yr)', 'number'], ['designRev', 'Design / revision'], ['modules', 'Modules (model × qty)'], ['inverters', 'Inverters'], ['batteries', 'Batteries'], ['icApp', 'Interconnection application #'], ['permitApp', 'Permit application #']],
  hvac: [['existingHeat', 'Existing heating system'], ['zones', 'Zones', 'number'], ['manualJ', 'Manual J/S'], ['indoorModel', 'Indoor model'], ['outdoorModel', 'Outdoor model'], ['ahri', 'AHRI #'], ['capacity', 'Capacity (BTU / tons)'], ['electricalScope', 'Electrical scope'], ['commissioning', 'Commissioning tests'], ['heatLoan', 'HEAT Loan #'], ['rebate', 'Rebate program / amount'], ['rebatePayee', 'Rebate beneficiary']],
  roofing: [['measureReport', 'Measurement report'], ['squares', 'Squares', 'number'], ['waste', 'Waste (%)', 'number'], ['manufacturer', 'Manufacturer'], ['roofSystem', 'Roof system'], ['ventilation', 'Ventilation'], ['flashing', 'Flashing'], ['disposal', 'Disposal'], ['decking', 'Decking (sheets replaced)'], ['extrasPrice', 'Extras unit price ($)', 'number']],
};
const MONEY_ROLES = ['owner', 'admin', 'finance', 'ops', 'ops_manager', 'purchasing'];
const canMoney = () => !cloud.on || MONEY_ROLES.includes(cloud.role);
const canRates = () => !cloud.on || ['owner', 'admin', 'finance'].includes(cloud.role);
const canApprove = () => !cloud.on || ['owner', 'admin', 'finance'].includes(cloud.role);
const me = () => (cloud.user && cloud.user.email) || 'local';
const sumBy = (arr, f) => (arr || []).reduce((s, x) => s + num(f(x)), 0);
const flowOf = j => SERVICE_FLOW[j.division] || [];

function projInit(j) {
  if (!j.ops) { const f = flowOf(j); j.ops = { stage: f.length ? f[0][0] : '', tasks: {}, exceptions: [] }; }
  j.ops.tasks = j.ops.tasks || {}; j.ops.exceptions = j.ops.exceptions || [];
  for (const [k, , ts] of flowOf(j)) if (!j.ops.tasks[k]) j.ops.tasks[k] = ts.map(t => ({ id: uid(), t, done: false, owner: '' }));
  j.fin = j.fin || {}; j.fin.changeOrders = j.fin.changeOrders || []; j.fin.costs = j.fin.costs || []; j.fin.labor = j.fin.labor || []; if (j.fin.remaining == null) j.fin.remaining = 0;
  j.blockers = j.blockers || []; j.dependsOn = j.dependsOn || []; j.specs = j.specs || {}; j.financing = j.financing || { mode: 'cash', payer: '', release: '' }; j.history = j.history || [];
  return j;
}
function hist(j, text) { (j.history = j.history || []).unshift({ ts: iso(new Date()), by: me(), text }); j.history = j.history.slice(0, 300); }
const stageIdx = j => flowOf(j).findIndex(s => s[0] === (j.ops && j.ops.stage));
const stageLabel = (j, k = j.ops && j.ops.stage) => (flowOf(j).find(s => s[0] === k) || [k, j.ops && j.ops.closed ? 'Closed' : '—'])[1];
function blockersOf(j) {
  projInit(j);
  const open = j.blockers.filter(b => !b.resolvedAt).map(b => ({ ...b, kind: 'blocker' }));
  const deps = j.dependsOn.map(d => { const o = db.jobs.find(x => x.id === d.projectId); if (!o) return null; projInit(o); const met = o.status === 'completed' || o.ops.closed || (d.stage ? flowOf(o).findIndex(s => s[0] === o.ops.stage) > flowOf(o).findIndex(s => s[0] === d.stage) : false); return met ? null : { kind: 'dep', reason: `Waiting on ${o.number} (${DIV[o.division] ? DIV[o.division].name : ''})${d.stage ? ' to finish ' + stageLabel(o, d.stage) : ''}`, owner: (o.owner || ''), id: d.projectId }; }).filter(Boolean);
  return [...open, ...deps];
}
// Finanzas del proyecto (montos antes de impuestos; los impuestos se muestran aparte)
const projInvoices = j => db.invoices.filter(i => i.status !== 'void' && (i.jobId === j.id || (j.estimateId && i.estimateId === j.estimateId && !i.jobId)));
const billLines = j => (db.bills || []).flatMap(b => (b.lines || []).filter(l => l.projectId === j.id).map(l => ({ ...l, bill: b })));
const poBilled = po => sumBy((db.bills || []).flatMap(b => b.lines || []).filter(l => l.poId === po.id), l => l.amount);
// Tarifas por entrada de mano de obra y comisiones viven en "comp" (solo owner/admin/finance las leen).
// Los demás roles usan los totales que calcula el servidor (fin.laborCost, fin.commPaid, fin.commOpen).
function compOf(j, create) { db.comp = db.comp || []; let c = db.comp.find(x => x.id === j.id); if (!c && create) { c = { id: j.id, labor: {}, commissions: [] }; db.comp.push(c); } if (c) { c.labor = c.labor || {}; c.commissions = c.commissions || []; } return c; }
function laborRateOf(j, l) { const c = compOf(j); return c && c.labor[l.id] != null ? num(c.labor[l.id]) : techRate(tech(l.techId)); }
function laborCostOf(j) { const f = j.fin; if (canRates()) return sumBy(f.labor, l => num(l.hours) * laborRateOf(j, l)); return f.laborCost != null ? num(f.laborCost) : sumBy(f.labor, l => num(l.hours) * num(db.settings.laborRate || 45)); }
const commsOf = j => canRates() ? ((compOf(j) || {}).commissions || []) : [];
function migrateComp(d) {
  d.comp = d.comp || [];
  (d.jobs || []).forEach(j => { const f = j.fin; if (!f) return; const has = (f.commissions && f.commissions.length) || (f.labor || []).some(l => l.rate != null); if (!has) { delete f.commissions; return; } let c = d.comp.find(x => x.id === j.id); if (!c) { c = { id: j.id, labor: {}, commissions: [] }; d.comp.push(c); } (f.labor || []).forEach(l => { if (l.rate != null) { if (c.labor[l.id] == null) c.labor[l.id] = num(l.rate); delete l.rate; } }); if (f.commissions) { if (!c.commissions.length) c.commissions = f.commissions; delete f.commissions; } });
  (d.tickets || []).forEach(t => (t.time || []).forEach(x => { delete x.rate; }));
}
function finOf(j) {
  projInit(j);
  const f = j.fin, base = f.budget ? f.budget.price : subtotal(j.items), baseCost = f.budget ? f.budget.cost : costOf(j.items);
  const coApproved = f.changeOrders.filter(c => c.status === 'approved');
  const coPrice = sumBy(coApproved, c => c.price), coCost = sumBy(coApproved, c => c.cost);
  const revenue = base + coPrice;
  const lines = billLines(j), labor = laborCostOf(j);
  const actual = sumBy(lines, l => l.amount) + sumBy(f.costs, c => c.amount) + labor;
  const paidOut = sumBy(lines.filter(l => l.bill.paidAt), l => l.amount) + sumBy(f.costs.filter(c => c.paid), c => c.amount) + labor;
  const pos = (db.pos || []).filter(p => p.projectId === j.id && p.status === 'approved');
  const committed = sumBy(pos, p => Math.max(0, num(p.amount) - poBilled(p)));
  const comms = commsOf(j).filter(c => c.status !== 'void'), commPaid = canRates() ? sumBy(comms.filter(c => c.status === 'paid'), c => c.amount) : num(f.commPaid), commOpen = canRates() ? sumBy(comms.filter(c => c.status === 'approved'), c => c.amount) : num(f.commOpen);
  const remaining = f.remainingSet ? num(f.remaining) : Math.max(0, baseCost + coCost - actual - committed);
  const projected = actual + commPaid + committed + commOpen + remaining;
  const gross = revenue - projected, pct = revenue ? gross / revenue : 0;
  const invs = projInvoices(j), sent = invs.filter(i => i.status !== 'draft');
  const billed = sumBy(sent, i => subtotal(i.items)), tax = sumBy(sent, i => taxOf(i.items)), collected = sumBy(invs, i => invPaid(i)), ar = sumBy(sent, i => invBal(i));
  const byCat = {}; for (const c of COST_CATS) byCat[c] = 0;
  lines.forEach(l => byCat[l.category || 'Other'] = num(byCat[l.category || 'Other']) + num(l.amount));
  f.costs.forEach(c => byCat[c.category || 'Other'] = num(byCat[c.category || 'Other']) + num(c.amount));
  byCat['Own labor'] += labor;
  pos.forEach(p => { byCat['__c_' + (p.category || 'Other')] = num(byCat['__c_' + (p.category || 'Other')]) + Math.max(0, num(p.amount) - poBilled(p)); });
  byCat.Commissions += commPaid; if (commOpen) byCat.__c_Commissions = num(byCat.__c_Commissions) + commOpen;
  return { base, baseCost, coPrice, coCost, revenue, revisedCost: baseCost + coCost, actual: actual + commPaid, paidOut: paidOut + commPaid, committed: committed + commOpen, remaining, remainingAuto: !f.remainingSet, projected, gross, pct, billed, tax, collected, ar, unbilled: Math.max(0, revenue - billed), byCat, invs };
}
function finStatus(j) {
  const F = finOf(j), invs = F.invs;
  if (invs.some(i => i.disputed && invBal(i) > 0.009)) return ['Disputed', 'bad'];
  if (invs.some(i => invStatus(i) === 'overdue')) return ['Overdue balance', 'bad'];
  if (!F.billed) return invs.some(i => i.kind === 'deposit') ? ['Deposit pending', 'warn'] : ['Not invoiced', ''];
  if (F.ar > 0.009) return F.billed + 0.009 < F.revenue ? ['Partially invoiced · balance due', 'warn'] : ['Invoiced · balance due', 'warn'];
  if (F.billed + 0.009 < F.revenue) return ['Partially invoiced', 'info'];
  return (j.status === 'completed' || j.ops.closed) ? ['Financially closed', 'ok'] : ['Fully invoiced & paid', 'ok'];
}
function salesStatusOf(j) {
  const e = j.estimateId && db.estimates.find(x => x.id === j.estimateId);
  if (e && e.status === 'approved') return ['Contract signed', 'ok'];
  const l = db.leads.find(x => x.customerId === j.customerId && x.division === j.division);
  return l ? [leadStageName(l), l.stage === 'won' ? 'ok' : 'info'] : ['Direct job', ''];
}
const projAddress = j => { const c = cust(j.customerId), p = (c.properties || []).find(x => x.id === j.propertyId); return p ? [p.address, p.city, p.zip].filter(Boolean).join(', ') : [c.address, c.city, c.zip].filter(Boolean).join(', '); };
const ownerName = j => j.owner || (j.techIds && j.techIds[0] && tech(j.techIds[0]) ? tech(j.techIds[0]).name : '');

function projSummary(j) {
  projInit(j);
  const F = finOf(j), bl = blockersOf(j), fs = finStatus(j), ss = salesStatusOf(j);
  const cell = (l, v) => `<div><div class="l">${l}</div><div class="b" style="font-size:14px">${v}</div></div>`;
  return `<div class="card mb"><div class="card-b">
    <div class="row mb" style="gap:6px"><span class="pill ${ss[1]}">Sales: ${esc(ss[0])}</span><span class="pill brand">Ops: ${esc(stageLabel(j))}</span><span class="pill ${fs[1]}">Finance: ${esc(fs[0])}</span>${bl.length ? `<span class="pill bad">⛔ Blocked (${bl.length})</span>` : ''}</div>
    <div class="calc-out" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      ${cell('Address', esc(projAddress(j)) || '—')}${cell('Service', DIV[j.division] ? DIV[j.division].name : '—')}${cell('Owner', esc(ownerName(j)) || '<span class="muted">Unassigned</span>')}
      ${cell('Next action', j.nextAction ? esc(j.nextAction) : '<span class="muted">—</span>')}${cell('Due', j.nextDue ? `<span class="${parseLocal(j.nextDue) < sod(new Date()) ? 'down' : ''}">${fDate(parseLocal(j.nextDue))}</span>` : '—')}${cell('Expected install', j.expectedInstall ? fDate(parseLocal(j.expectedInstall)) : (j.start ? fDate(j.start) : '—'))}
      ${canMoney() ? cell('Balance due', `<span class="${F.ar ? 'down' : ''}">${money2(F.ar)}</span>`) + cell('Projected margin', `<span class="${F.gross < 0 ? 'down' : 'up'}">${money(F.gross)} · ${pct2(F.pct)}</span>`) : ''}
    </div>
    ${bl.length ? `<div class="mt">${bl.map(b => `<div class="list-item"><span class="pill bad">⛔</span><div style="flex:1"><div class="b small">${esc(b.reason)}</div><div class="small muted">${b.owner ? 'Owner: ' + esc(b.owner) + ' · ' : ''}${b.followUp ? 'Follow up ' + fDate(parseLocal(b.followUp)) : ''}</div></div>${b.kind === 'blocker' ? `<button class="btn sm" data-act="resolveBlocker" data-id="${j.id}" data-b="${b.id}">Resolve</button>` : `<a class="btn sm" href="#/job/${b.id}">Open</a>`}</div>`).join('')}</div>` : ''}
    ${j.ai && j.ai.summary ? `<div class="mt small" style="border-left:3px solid var(--brand);padding:4px 10px"><b>✨ ${esc(j.ai.summary.r.headline)}</b><div class="muted">${esc(j.ai.summary.r.summary)}</div><div class="muted">AI summary · reviewed by ${esc(j.ai.summary.savedBy || '')} ${fDate(j.ai.summary.savedAt)} · <a href="#" data-act="aiOpen" data-id="${j.id}">open</a></div></div>` : ''}
    <div class="row mt"><button class="btn sm" data-act="projNext" data-id="${j.id}">✎ Next action</button><button class="btn sm" data-act="addBlocker" data-id="${j.id}">⛔ Add blocker</button><button class="btn sm" data-act="addDep" data-id="${j.id}">⇢ Depends on…</button>${cloud.role !== 'sub' ? `<button class="btn sm" data-act="aiOpen" data-id="${j.id}">✨ AI</button>` : ''}<a class="btn sm" href="#/sheet/${j.id}">🗂 Project sheet</a><a class="btn sm" href="#/wo/${j.id}">📱 Work order</a><button class="btn sm" data-act="projPortal" data-id="${j.id}">🌐 Customer portal</button><button class="btn sm" data-act="handoverPdf" data-id="${j.id}">⇩ Handover</button></div>
  </div></div>`;
}
const PROJ_TABS = [['overview', 'Overview'], ['scope', 'Scope & materials'], ['workflow', 'Workflow'], ['specs', 'Specs & financing'], ['docs', 'Documents'], ['rebates', 'Rebates'], ['financials', 'Financials'], ['billing', 'Billing'], ['history', 'History']];
function projTabs(j, tab) { return `<div class="tabs">${PROJ_TABS.filter(([k]) => canMoney() || !['financials', 'billing'].includes(k)).map(([k, v]) => `<button data-act="tab" data-t="proj" data-v="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>`; }

function projWorkflow(j) {
  const f = flowOf(j), cur = stageIdx(j);
  if (!f.length) return '<div class="card"><div class="empty">No workflow template for this service.</div></div>';
  return `<div class="card mb"><div class="card-b"><div class="steps">${f.map(([k, l], i) => `<div class="${i <= cur || j.ops.closed ? 'on' : ''}">${l}</div>`).join('')}</div></div></div>
  <div class="grid g2">${f.map(([k, l], i) => { const ts = j.ops.tasks[k] || [], done = ts.filter(t => t.done).length; return `<div class="card" style="${i === cur ? 'outline:2px solid var(--brand)' : i < cur ? 'opacity:.75' : ''}"><div class="card-h"><h3>${i + 1}. ${l}</h3><span class="small ${done === ts.length ? 'up' : 'muted'}">${done}/${ts.length}</span></div><div class="card-b">
    ${ts.map(t => `<label class="check"><input type="checkbox" data-act-input="opsTask" data-id="${j.id}" data-s="${k}" data-t="${t.id}" ${t.done ? 'checked' : ''}><span style="flex:1;${t.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(t.t)}</span><span class="small muted">${esc(t.owner || '')}</span></label>`).join('')}
    <div class="row mt"><button class="btn sm ghost" data-act="opsAddTask" data-id="${j.id}" data-s="${k}">＋ Task</button>${i === cur ? `<button class="btn sm primary" data-act="stageAdvance" data-id="${j.id}">${i === f.length - 1 ? '✓ Close project' : 'Advance to ' + esc(f[i + 1][1]) + ' →'}</button>` : ''}</div>
  </div></div>`; }).join('')}</div>
  ${j.ops.exceptions.length ? `<div class="card mt"><div class="card-h"><h3>Authorized exceptions</h3></div><div class="card-b">${j.ops.exceptions.map(x => `<div class="list-item small"><div style="flex:1"><b>${esc(x.stage)}</b> — ${esc(x.reason)}</div><span class="muted">${esc(x.by)} · ${fDate(x.ts)}</span></div>`).join('')}</div></div>` : ''}`;
}
function projSpecs(j) {
  const fields = SPEC_FIELDS[j.division] || [], s = j.specs, fz = j.financing;
  return `<div class="grid g2"><div class="card"><div class="card-h"><h3>${DIV[j.division] ? DIV[j.division].name : ''} specs</h3></div><div class="card-b form">${fields.map(([k, l, t]) => `<label class="f">${l}<input class="inp" ${t === 'number' ? 'type="number" step="any"' : ''} data-act-input="projSpec" data-id="${j.id}" data-k="${k}" value="${esc(s[k] ?? '')}"></label>`).join('') || '<div class="muted">No fields for this service.</div>'}</div></div>
  <div class="card"><div class="card-h"><h3>Financing & payer</h3></div><div class="card-b form" style="grid-template-columns:1fr">
    <label class="f">Mode<select class="inp" data-act-input="projFinancing" data-id="${j.id}" data-k="mode">${FIN_MODES.map(([k, v]) => `<option value="${k}" ${fz.mode === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="f">Who pays us (financier / customer / program)<input class="inp" data-act-input="projFinancing" data-id="${j.id}" data-k="payer" value="${esc(fz.payer || '')}"></label>
    <label class="f">Documents that release each disbursement<textarea class="inp" data-act-input="projFinancing" data-id="${j.id}" data-k="release" placeholder="e.g. M1 40% at signed contract + permit · M2 50% at install photos · M3 10% at PTO">${esc(fz.release || '')}</textarea></label>
    <label class="f">Property<select class="inp" data-act-input="projProp" data-id="${j.id}"><option value="">Customer address</option>${(cust(j.customerId).properties || []).map(p => `<option value="${p.id}" ${j.propertyId === p.id ? 'selected' : ''}>${esc(p.label || p.address)}</option>`).join('')}</select></label>
    <label class="f">Expected install<input class="inp" type="date" data-act-input="projField" data-id="${j.id}" data-k="expectedInstall" value="${esc(j.expectedInstall || '')}"></label>
    <label class="f">Project owner<input class="inp" list="ownerList" data-act-input="projField" data-id="${j.id}" data-k="owner" value="${esc(j.owner || '')}"><datalist id="ownerList">${db.techs.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist></label>
  </div></div></div>`;
}
function projFinancials(j) {
  const F = finOf(j), f = j.fin, row = (l, v, cls = '', hint = '') => `<tr><td>${l}${hint ? `<div class="small muted">${hint}</div>` : ''}</td><td class="right b ${cls}">${v}</td></tr>`;
  const pos = (db.pos || []).filter(p => p.projectId === j.id), lines = billLines(j);
  return `<div class="grid g-2-1"><div>
    <div class="card"><div class="card-h"><h3>Profitability</h3>${f.budget ? `<span class="small muted">Original budget locked ${fDate(f.budget.lockedAt)}</span>` : `<button class="btn sm primary" data-act="lockBudget" data-id="${j.id}">🔒 Lock original budget</button>`}</div><div class="table-wrap"><table>
      ${row('Original contract', money2(F.base))}${row('+ Approved change orders', money2(F.coPrice))}${row('Approved contract value (expected revenue)', money2(F.revenue), '', `Taxes collected for remittance shown separately: ${money2(F.tax)}`)}
      ${row('Actual cost', money2(F.actual), '', `Paid so far ${money2(F.paidOut)}`)}${row('+ Pending commitments', money2(F.committed), '', 'Approved POs / subcontracts not yet billed')}
      <tr><td>+ Remaining cost estimate <div class="small muted">${F.remainingAuto ? 'Auto: revised budget cost − actual − committed. Type a number to override.' : 'Work left with no commitment yet'}</div></td><td class="right"><input class="inp" type="number" step="any" style="width:130px;text-align:right" data-act-input="finRemaining" data-id="${j.id}" value="${Math.round(F.remaining * 100) / 100}"></td></tr>
      ${row('Projected final cost', money2(F.projected))}${row('Projected gross profit', `${money2(F.gross)} · ${pct2(F.pct)}`, F.gross < 0 ? 'down' : 'up')}
      ${row('Revised budget cost', money2(F.revisedCost), '', 'Original budget + approved change-order costs')}
    </table></div></div>
    <div class="card mt"><div class="card-h"><h3>Budget vs actual by category</h3></div><div class="table-wrap"><table><thead><tr><th>Category</th><th class="right">Budget</th><th class="right">Actual</th><th class="right">Committed</th><th class="right">Variance</th></tr></thead><tbody>
      ${COST_CATS.map(c => { const b = num((f.budget && f.budget.byCat || {})[c]), a = num(F.byCat[c]), cm = num(F.byCat['__c_' + c]); return b || a || cm ? `<tr><td>${c}</td><td class="right">${money(b)}</td><td class="right">${money(a)}</td><td class="right">${money(cm)}</td><td class="right ${b - a - cm < 0 ? 'down b' : 'up'}">${money(b - a - cm)}</td></tr>` : ''; }).join('')}
    </tbody></table></div><div class="card-b small muted">Budget split comes from the locked original budget; edit it with "Budget split".<button class="btn sm" style="margin-left:8px" data-act="budgetSplit" data-id="${j.id}">Budget split</button></div></div>
    <div class="card mt"><div class="card-h"><h3>Change orders (${f.changeOrders.length})</h3><button class="btn sm" data-act="addCO" data-id="${j.id}">＋ Change order</button></div><div class="card-b">${f.changeOrders.map(c => `<div class="list-item"><div style="flex:1"><div class="b">${esc(c.number)} · ${esc(c.desc)}</div><div class="small muted">Price ${money2(c.price)} · est. cost ${money2(c.cost)} · margin effect ${money2(num(c.price) - num(c.cost))}${c.evidence ? ' · ' + esc(c.evidence) : ''}${c.approvedBy ? ' · approved by ' + esc(c.approvedBy) : ''}</div></div><span class="pill ${c.status === 'approved' ? 'ok' : c.status === 'rejected' ? 'bad' : 'warn'}">${c.status}</span>${c.status === 'pending' && canApprove() ? `<button class="btn sm ok" data-act="coSet" data-id="${j.id}" data-c="${c.id}" data-s="approved">Approve</button><button class="btn sm" data-act="coSet" data-id="${j.id}" data-c="${c.id}" data-s="rejected">Reject</button>` : ''}</div>`).join('') || '<span class="muted small">No change orders.</span>'}</div></div>
  </div><div>
    <div class="card"><div class="card-h"><h3>Purchase orders (${pos.length})</h3><button class="btn sm" data-act="newPO" data-job="${j.id}">＋ PO</button></div><div class="card-b">${pos.map(p => `<div class="list-item"><div style="flex:1"><div class="b small">${esc(p.number)} · ${esc(p.vendor)}</div><div class="small muted">${esc(p.category)} · ${money2(p.amount)} · billed ${money2(poBilled(p))}</div></div><span class="pill ${p.status === 'approved' ? 'ok' : p.status === 'pending' ? 'warn' : ''}">${p.status}</span></div>`).join('') || '<span class="muted small">No POs.</span>'}</div></div>
    <div class="card mt"><div class="card-h"><h3>Costs</h3><div class="row"><button class="btn sm" data-act="addCost" data-id="${j.id}">＋ Cost</button>${canRates() ? `<button class="btn sm" data-act="addLabor" data-id="${j.id}">＋ Labor</button>` : ''}</div></div><div class="card-b">
      ${lines.map(l => `<div class="list-item small"><div style="flex:1">${esc(l.bill.vendor)} ${esc(l.bill.number || '')} · ${esc(l.category)}</div><b>${money2(l.amount)}</b></div>`).join('')}
      ${f.costs.map(c => `<div class="list-item small"><div style="flex:1">${esc(c.vendor || 'Direct')} · ${esc(c.category)}${c.note ? ' · ' + esc(c.note) : ''}<div class="muted">${fDate(parseLocal(c.date))} · by ${esc(c.by || '')}</div></div><b>${money2(c.amount)}</b><button class="btn ghost sm danger" data-act="delCost" data-id="${j.id}" data-c="${c.id}">✕</button></div>`).join('')}
      ${canRates() ? f.labor.map(l => `<div class="list-item small"><div style="flex:1">Labor · ${esc((tech(l.techId) || {}).name || l.who || '')} · ${l.hours}h × ${money2(laborRateOf(j, l))}</div><b>${money2(num(l.hours) * laborRateOf(j, l))}</b></div>`).join('') : (f.labor.length ? `<div class="small muted">Labor: ${f.labor.reduce((s, l) => s + num(l.hours), 0)}h logged (rates restricted)</div>` : '')}
      ${!lines.length && !f.costs.length && !f.labor.length ? '<span class="muted small">No costs yet. Vendor bills from Purchasing land here automatically.</span>' : ''}
    </div></div>
    ${(() => { const o = overheadOf(j, F); return `<div class="card mt"><div class="card-h"><h3>After overhead</h3></div><div class="card-b"><div class="calc-out"><div><div class="l">Allocated overhead</div><div class="b">${money2(o.amount)}</div></div><div><div class="l">Result after overhead</div><div class="b ${o.after < 0 ? 'down' : 'up'}">${money2(o.after)}</div></div></div><p class="small muted">Rule: ${esc(o.rule)}. Change it in Settings → Overhead allocation rule.</p></div></div>`; })()}
    ${canRates() ? `<div class="card mt"><div class="card-h"><h3>Commissions</h3><button class="btn sm" data-act="commSim" data-id="${j.id}">Simulate / approve</button></div><div class="card-b">${commsOf(j).map(c => `<div class="list-item small"><div style="flex:1">${esc(c.rep)} · ${esc(c.ruleName)}<div class="muted">${esc(c.trace || '')}</div></div><b>${money2(c.amount)}</b><span class="pill ${c.status === 'paid' ? 'ok' : c.status === 'void' ? '' : 'info'}">${c.status}</span></div>`).join('') || '<span class="muted small">No commission yet. Simulate it before approving.</span>'}</div></div>` : ''}
  </div></div>`;
}
function projBilling(j) {
  const F = finOf(j), fs = finStatus(j);
  return `<div class="grid g4 mb">${kpi('Contract value', money2(F.revenue))}${kpi('Invoiced', money2(F.billed), `Unbilled ${money2(F.unbilled)}`)}${kpi('Collected', money2(F.collected))}${kpi('Balance due', money2(F.ar), `<span class="pill ${fs[1]}">${esc(fs[0])}</span>`)}</div>
  <div class="card"><div class="card-h"><h3>Invoices & disbursements</h3><button class="btn sm ok" data-act="invoiceJob" data-id="${j.id}">$ Invoice</button></div><div class="table-wrap"><table><thead><tr><th>#</th><th>Type</th><th>Issued</th><th>Due</th><th class="right">Amount</th><th class="right">Paid</th><th class="right">Balance</th><th>Status</th><th></th></tr></thead><tbody>
  ${F.invs.map(i => `<tr class="click" data-go="#/invoice/${i.id}"><td class="b">${i.number}</td><td>${i.kind === 'deposit' ? 'Deposit' : i.milestone ? esc(i.milestone) : 'Invoice'}${i.payer ? `<div class="small muted">Payer: ${esc(i.payer)}</div>` : ''}</td><td>${fDate(i.createdAt)}</td><td>${fDate(parseLocal(i.due))}</td><td class="right">${money2(invTotal(i))}</td><td class="right">${money2(invPaid(i))}</td><td class="right b">${money2(invBal(i))}</td><td>${pill(INV_ST, invStatus(i))}${i.disputed ? ' <span class="pill bad">Disputed</span>' : ''}</td><td><button class="btn sm ghost" data-act="toggleDispute" data-inv="${i.id}">${i.disputed ? 'Clear dispute' : 'Dispute'}</button></td></tr>`).join('') || '<tr><td colspan="9" class="empty">No invoices yet.</td></tr>'}
  </tbody></table></div></div>`;
}
function projHistory(j) {
  return `<div class="card"><div class="card-h"><h3>Change log</h3></div><div class="card-b"><div class="timeline">${(j.history || []).map(h => `<div class="ev"><div>${esc(h.text)}</div><div class="small muted">${esc(h.by || '')} · ${new Date(h.ts).toLocaleString('en-US')}</div></div>`).join('') || '<div class="muted">No changes recorded yet.</div>'}</div></div></div><div id="srvAudit"></div>`;
}

/* ───────────── MY WORK ───────────── */
ROUTES.mywork = () => {
  const today = ymd(new Date()), myName = (db.techs.find(t => (t.email || '').toLowerCase() === me().toLowerCase()) || {}).name;
  const mine = t => !myName || !t.assignee || (tech(t.assignee) || {}).name === myName;
  const tasks = (db.tasks || []).filter(t => !t.done && t.due <= today && mine(t)).sort((a, b) => a.due.localeCompare(b.due));
  const soon = addDays(new Date(), 7);
  const installs = db.jobs.filter(j => j.status !== 'cancelled' && j.status !== 'completed' && ((j.start && new Date(j.start) <= soon && new Date(j.start) >= sod(new Date())) || (j.expectedInstall && parseLocal(j.expectedInstall) <= soon && parseLocal(j.expectedInstall) >= sod(new Date())))).sort((a, b) => String(a.start || a.expectedInstall).localeCompare(String(b.start || b.expectedInstall)));
  const blocked = db.jobs.filter(j => j.status !== 'cancelled' && !(j.ops && j.ops.closed)).map(j => ({ j, b: blockersOf(j) })).filter(x => x.b.length);
  const due = db.jobs.filter(j => j.nextDue && j.nextDue <= today && j.status !== 'cancelled');
  const card = (title, body, n) => `<div class="card"><div class="card-h"><h3>${title} <span class="muted small">${n}</span></h3></div><div class="card-b">${body || '<div class="muted small">Nothing here ✓</div>'}</div></div>`;
  const jl = j => `<div class="list-item click" data-go="#/job/${j.id}" style="cursor:pointer"><div style="flex:1;min-width:0"><div class="b">${j.number} · ${esc(j.title)}</div><div class="small muted">${esc(cust(j.customerId).name)} · ${esc(stageLabel(projInit(j)))}</div></div>${divPill(j.division)}</div>`;
  return head('My Work', `${tasks.length} tasks due · ${blocked.length} blocked projects · ${installs.length} installs in the next 7 days`, `<a class="btn" href="#/tasks">All tasks</a>`) + `<div class="grid g2">
    ${card('Tasks due today & overdue', tasks.slice(0, 12).map(t => `<div class="list-item"><span class="pill ${t.due < today ? 'bad' : 'warn'}">${t.due < today ? 'Overdue' : 'Today'}</span><div style="flex:1"><a href="#/tasks">${esc(t.title)}</a></div></div>`).join(''), tasks.length)}
    ${card('Next actions due', due.map(j => `<div class="list-item click" data-go="#/job/${j.id}" style="cursor:pointer"><div style="flex:1"><div class="b small">${j.number} · ${esc(j.nextAction || '')}</div><div class="small muted">${esc(cust(j.customerId).name)}</div></div><span class="small down">${fDate(parseLocal(j.nextDue))}</span></div>`).join(''), due.length)}
    ${card('Upcoming installs (7 days)', installs.map(jl).join(''), installs.length)}
    ${card('Blocked projects', blocked.map(({ j, b }) => `<div class="list-item click" data-go="#/job/${j.id}" style="cursor:pointer"><span class="pill bad">⛔</span><div style="flex:1;min-width:0"><div class="b small">${j.number} · ${esc(j.title)}</div><div class="small muted">${esc(b[0].reason)}${b.length > 1 ? ` (+${b.length - 1})` : ''}</div></div></div>`).join(''), blocked.length)}
  </div>`;
};

/* ───────────── PURCHASING: POs & vendor bills ───────────── */
const projOptions = () => db.jobs.filter(j => j.status !== 'cancelled').map(j => [j.id, `${j.number} · ${j.title} (${cust(j.customerId).name})`]);
ROUTES.purchasing = () => {
  const tab = state.tabs.purch || 'pos', pos = db.pos || [], bills = db.bills || [];
  const unassigned = bills.flatMap(b => (b.lines || []).filter(l => !l.projectId).map(l => ({ ...l, bill: b })));
  return head('Purchasing & Vendor Bills', 'Commitments (POs / subcontracts) and vendor bills split across projects', `<button class="btn" data-act="newPO">＋ PO</button><button class="btn primary" data-act="newBill">＋ Vendor bill</button>`) +
  `<div class="tabs">${[['pos', `Purchase orders (${pos.length})`], ['bills', `Vendor bills (${bills.length})`], ['unassigned', `Costs without project (${unassigned.length})`]].map(([k, v]) => `<button data-act="tab" data-t="purch" data-v="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>` +
  (tab === 'pos' ? `<div class="card"><div class="table-wrap"><table><thead><tr><th>#</th><th>Vendor</th><th>Project</th><th>Category</th><th class="right">Amount</th><th class="right">Billed</th><th class="right">Open</th><th>Status</th><th></th></tr></thead><tbody>${pos.map(p => { const j = db.jobs.find(x => x.id === p.projectId); return `<tr><td class="b">${esc(p.number)}</td><td>${esc(p.vendor)}<div class="small muted">${esc(p.desc || '')}</div><div class="small">${p.receivedAt ? `<span class="up">✓ Received ${fDate(p.receivedAt)}</span>` : p.expected ? `<span class="${p.expected < ymd(new Date()) && p.status === 'approved' ? 'down b' : 'muted'}">Expected ${fDate(parseLocal(p.expected))}</span>` : ''}${!p.receivedAt && p.status === 'approved' ? ` <button class="btn sm ghost" data-act="poRecv" data-id="${p.id}">Mark received</button>` : ''}</div></td><td>${j ? `<a href="#/job/${j.id}">${j.number}</a>` : '—'}</td><td>${esc(p.category)}</td><td class="right">${money2(p.amount)}</td><td class="right">${money2(poBilled(p))}</td><td class="right b">${money2(Math.max(0, num(p.amount) - poBilled(p)))}</td><td><span class="pill ${p.status === 'approved' ? 'ok' : p.status === 'pending' ? 'warn' : ''}">${p.status}</span>${p.approvedBy ? `<div class="small muted">${esc(p.approvedBy)}</div>` : ''}</td><td class="right">${p.status === 'pending' && canApprove() ? `<button class="btn sm ok" data-act="poSet" data-id="${p.id}" data-s="approved">Approve</button>` : ''}${p.status !== 'cancelled' ? `<button class="btn sm ghost" data-act="poSet" data-id="${p.id}" data-s="cancelled">Cancel</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="9" class="empty">No purchase orders.</td></tr>'}</tbody></table></div></div>`
  : tab === 'bills' ? `<div class="card"><div class="table-wrap"><table><thead><tr><th>Vendor</th><th>Bill #</th><th>Date</th><th>Split</th><th class="right">Total</th><th>Paid</th><th></th></tr></thead><tbody>${bills.map(b => `<tr><td class="b">${esc(b.vendor)}</td><td>${esc(b.number || '')}${b.attachment ? `<div class="small"><a href="${esc(b.attachment)}" target="_blank" rel="noopener">receipt ↗</a></div>` : ''}</td><td>${fDate(parseLocal(b.date))}</td><td class="small">${(b.lines || []).map(l => { const j = db.jobs.find(x => x.id === l.projectId); return `${j ? j.number : '<span class="down">No project</span>'} · ${esc(l.category)} · ${money2(l.amount)}`; }).join('<br>')}</td><td class="right b">${money2(sumBy(b.lines, l => l.amount))}</td><td>${b.paidAt ? `<span class="pill ok">Paid ${fDate(b.paidAt)}</span>` : `<button class="btn sm" data-act="billPaid" data-id="${b.id}">Mark paid</button>`}</td><td><button class="btn ghost sm danger" data-act="delBill" data-id="${b.id}">✕</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">No vendor bills.</td></tr>'}</tbody></table></div></div>`
  : `<div class="card"><div class="card-b">${unassigned.map(l => `<div class="list-item"><span class="pill warn">Exception</span><div style="flex:1">${esc(l.bill.vendor)} ${esc(l.bill.number || '')} · ${esc(l.category)}</div><b>${money2(l.amount)}</b><button class="btn sm" data-act="editBill" data-id="${l.bill.id}">Assign</button></div>`).join('') || '<div class="empty">Every cost is assigned to a project ✓</div>'}</div></div>`);
};
function poModal(projectId) {
  form({ title: 'New purchase order / subcontract', fields: [{ k: 'projectId', label: 'Project', type: 'select', options: projOptions(), value: projectId, full: true }, { k: 'vendor', label: 'Vendor / subcontractor', required: true }, { k: 'category', label: 'Category', type: 'select', options: COST_CATS, value: 'Materials' }, { k: 'amount', label: 'Amount ($)', type: 'number', step: '0.01', required: true }, { k: 'expected', label: 'Expected delivery / start', type: 'date' }, { k: 'desc', label: 'Description', full: true }],
    saveLabel: canApprove() ? 'Create & approve' : 'Submit for approval',
    onSave(v) {
      const j = db.jobs.find(x => x.id === v.projectId); if (!j) { toast('Pick a project'); return false; }
      const F = finOf(j), after = F.gross - num(v.amount);
      const po = { id: uid(), number: 'PO-' + (1000 + (db.pos || []).length + 1), ...v, amount: num(v.amount), status: canApprove() ? 'approved' : 'pending', date: ymd(new Date()), createdBy: me(), approvedBy: canApprove() ? me() : '' };
      (db.pos = db.pos || []).unshift(po); projInit(j); hist(j, `${po.number} ${po.status} — ${po.vendor} ${money2(po.amount)} (${po.category})`);
      if (po.status === 'pending') db.tasks.unshift({ id: uid(), title: `Approve ${po.number}: ${po.vendor} ${money2(po.amount)} on ${j.number} (margin if added as new cost: ${money(after)})`, due: ymd(new Date()), done: false, assignee: '', customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'Approvals', createdAt: iso(new Date()) });
      toast(`${po.number} ${po.status === 'approved' ? 'approved' : 'sent for approval'}`);
    } });
}
function billModal(bill) {
  const isNew = !bill, d = JSON.parse(JSON.stringify(bill || { vendor: '', number: '', date: ymd(new Date()), attachment: '', lines: [{ projectId: '', category: 'Materials', amount: 0, poId: '' }] }));
  const pOpts = [['', '— No project (exception) —'], ...projOptions()];
  const draw = () => { $('#billEd').innerHTML = `<div class="form"><label class="f">Vendor<input class="inp" data-b="vendor" value="${esc(d.vendor)}"></label><label class="f">Bill #<input class="inp" data-b="number" value="${esc(d.number)}"></label><label class="f">Date<input class="inp" type="date" data-b="date" value="${esc(d.date)}"></label><label class="f">Receipt link (optional)<input class="inp" data-b="attachment" value="${esc(d.attachment || '')}" placeholder="https://…"></label></div>
    <h4 style="margin:16px 0 6px">Split across projects <span class="small muted" style="font-weight:400">(negative amount = credit / return)</span></h4>
    ${d.lines.map((l, i) => `<div class="row mb" style="align-items:flex-end;flex-wrap:wrap"><label class="f" style="flex:2;min-width:200px">Project<select class="inp" data-l="${i}" data-f="projectId">${pOpts.map(([v, t]) => `<option value="${v}" ${l.projectId === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><label class="f" style="flex:1;min-width:130px">Category<select class="inp" data-l="${i}" data-f="category">${COST_CATS.map(c => `<option ${l.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="f" style="width:120px">Amount<input class="inp" type="number" step="0.01" data-l="${i}" data-f="amount" value="${num(l.amount)}"></label><label class="f" style="flex:1;min-width:140px">Against PO<select class="inp" data-l="${i}" data-f="poId"><option value="">—</option>${(db.pos || []).filter(p => p.status === 'approved' && (!l.projectId || p.projectId === l.projectId)).map(p => `<option value="${p.id}" ${l.poId === p.id ? 'selected' : ''}>${esc(p.number)} · ${esc(p.vendor)} (open ${money(Math.max(0, num(p.amount) - poBilled(p)))})</option>`).join('')}</select></label><button class="btn ghost sm danger" data-rm="${i}">✕</button></div>`).join('')}
    <div class="row"><button class="btn sm" id="addLine">＋ Line</button><span class="b" style="margin-left:auto">Total ${money2(sumBy(d.lines, l => l.amount))}</span></div>`; };
  modal({ title: isNew ? 'New vendor bill' : 'Edit vendor bill', wide: true, body: '<div id="billEd"></div>', foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="billSave">Save bill</button>', onMount(bg, close) {
    bg.addEventListener('input', e => { const el = e.target; if (el.dataset.b) d[el.dataset.b] = el.value; if (el.dataset.l !== undefined && el.tagName === 'INPUT') d.lines[+el.dataset.l][el.dataset.f] = num(el.value); });
    bg.addEventListener('change', e => { const el = e.target; if (el.dataset.l !== undefined && el.tagName === 'SELECT') { d.lines[+el.dataset.l][el.dataset.f] = el.value; if (el.dataset.f === 'projectId') { d.lines[+el.dataset.l].poId = ''; draw(); } else if (el.dataset.f === 'poId' && el.value) { const p = db.pos.find(x => x.id === el.value); d.lines[+el.dataset.l].category = p.category; d.lines[+el.dataset.l].projectId = p.projectId; if (!num(d.lines[+el.dataset.l].amount)) d.lines[+el.dataset.l].amount = Math.max(0, num(p.amount) - poBilled(p)); if (!d.vendor) d.vendor = p.vendor; draw(); } } });
    bg.addEventListener('click', e => { if (e.target.closest('#addLine')) { d.lines.push({ projectId: '', category: 'Materials', amount: 0, poId: '' }); draw(); } const rm = e.target.closest('[data-rm]'); if (rm) { d.lines.splice(+rm.dataset.rm, 1); draw(); } });
    $('#billSave', bg).onclick = () => {
      if (!d.vendor.trim() || !d.lines.length) { toast('Vendor and at least one line are required'); return; }
      const dup = (db.bills || []).find(b => b.id !== d.id && b.vendor.trim().toLowerCase() === d.vendor.trim().toLowerCase() && d.number && b.number === d.number);
      if (dup) { toast(`Possible duplicate: ${dup.vendor} bill ${dup.number} already exists`); return; }
      d.lines.forEach(l => { l.id = l.id || uid(); l.amount = num(l.amount); });
      if (isNew) { d.id = uid(); d.createdBy = me(); d.createdAt = iso(new Date()); (db.bills = db.bills || []).unshift(d); } else Object.assign(bill, d);
      new Set(d.lines.map(l => l.projectId).filter(Boolean)).forEach(pid => { const j = db.jobs.find(x => x.id === pid); if (j) { projInit(j); hist(j, `Vendor bill ${d.vendor} ${d.number || ''}: ${money2(sumBy(d.lines.filter(l => l.projectId === pid), l => l.amount))}`); } });
      close(); save(); render(); toast('Vendor bill saved');
    };
    draw();
  } });
}

/* ───────────── FINANCE DASHBOARD ───────────── */
ROUTES.finance = () => {
  const projects = db.jobs.filter(divOK).filter(j => j.status !== 'cancelled').map(j => ({ j, F: finOf(j), fs: finStatus(j) }));
  const tot = k => sumBy(projects, x => x.F[k]);
  const losses = projects.filter(x => x.F.gross < 0), doneUnbilled = projects.filter(x => (x.j.status === 'completed' || (x.j.ops && x.j.ops.closed)) && x.F.unbilled > 0.009);
  const pays = allPayments(), wk = d => { const s = weekStart(d); return ymd(s); };
  const weeks = {}; for (let i = -4; i <= 4; i++) weeks[ymd(addDays(weekStart(new Date()), i * 7))] = { in: 0, out: 0 };
  pays.forEach(p => { const k = wk(p.date); if (weeks[k]) weeks[k].in += num(p.amount); });
  (db.bills || []).filter(b => b.paidAt).forEach(b => { const k = wk(b.paidAt); if (weeks[k]) weeks[k].out += sumBy(b.lines, l => l.amount); });
  db.invoices.filter(i => !['void', 'draft'].includes(i.status) && invBal(i) > 0).forEach(i => { const k = wk(parseLocal(i.due)); if (weeks[k] && parseLocal(i.due) >= sod(new Date())) weeks[k].expected = num(weeks[k].expected) + invBal(i); });
  return head('Finance', 'Project profitability, receivables and cash. Open projects are provisional.') + `
  <div class="grid g4 mb">${kpi('Contract value (open + closed)', kmoney(tot('revenue')))}${kpi('Projected gross profit', kmoney(tot('gross')), pct(tot('gross') / Math.max(1, tot('revenue'))))}${kpi('Balance due (A/R)', kmoney(tot('ar')))}${kpi('Pending commitments', kmoney(tot('committed')))}</div>
  <div class="grid g2 mb">
    <div class="card"><div class="card-h"><h3>Needs attention</h3></div><div class="card-b">${[...losses.map(x => `<div class="list-item click" data-go="#/job/${x.j.id}" style="cursor:pointer"><span class="pill bad">Loss</span><div style="flex:1">${x.j.number} · ${esc(x.j.title)}</div><b class="down">${money(x.F.gross)}</b></div>`), ...doneUnbilled.map(x => `<div class="list-item click" data-go="#/job/${x.j.id}" style="cursor:pointer"><span class="pill warn">Done, not invoiced</span><div style="flex:1">${x.j.number} · ${esc(x.j.title)}</div><b>${money(x.F.unbilled)}</b></div>`)].join('') || '<div class="muted small">Nothing urgent ✓</div>'}</div></div>
    <div class="card"><div class="card-h"><h3>Cash by week</h3></div><div class="table-wrap"><table><thead><tr><th>Week of</th><th class="right">Collected</th><th class="right">Paid out</th><th class="right">Net</th><th class="right">Expected in</th></tr></thead><tbody>${Object.entries(weeks).map(([k, v]) => `<tr${k === ymd(weekStart(new Date())) ? ' style="font-weight:700"' : ''}><td>${fDate(parseLocal(k))}</td><td class="right">${money(v.in)}</td><td class="right">${money(v.out)}</td><td class="right ${v.in - v.out < 0 ? 'down' : ''}">${money(v.in - v.out)}</td><td class="right muted">${v.expected ? money(v.expected) : ''}</td></tr>`).join('')}</tbody></table></div></div>
  </div>
  <div class="card"><div class="card-h"><h3>Projects</h3></div><div class="table-wrap"><table><thead><tr><th>Project</th><th>Ops</th><th>Finance</th><th class="right">Contract</th><th class="right">Projected cost</th><th class="right">Gross</th><th class="right">Invoiced</th><th class="right">Collected</th><th class="right">Balance</th></tr></thead><tbody>
  ${projects.map(({ j, F, fs }) => `<tr class="click" data-go="#/job/${j.id}"><td><div class="b">${j.number} · ${esc(j.title)}</div><div class="small muted">${esc(cust(j.customerId).name)} · ${DIV[j.division] ? DIV[j.division].name : ''}</div></td><td class="small">${esc(stageLabel(j))}</td><td><span class="pill ${fs[1]}">${esc(fs[0])}</span></td><td class="right">${money(F.revenue)}</td><td class="right">${money(F.projected)}</td><td class="right b ${F.gross < 0 ? 'down' : 'up'}">${money(F.gross)}<div class="small">${pct2(F.pct)}</div></td><td class="right">${money(F.billed)}</td><td class="right">${money(F.collected)}</td><td class="right b">${money(F.ar)}</td></tr>`).join('')}
  </tbody></table></div></div>`;
};

/* ───────────── DUPLICATES & MERGE ───────────── */
function duplicateGroups() {
  const norm = { phone: c => String(c.phone || '').replace(/\D/g, '').slice(-10), email: c => String(c.email || '').trim().toLowerCase(), address: c => String(c.address || '').toLowerCase().replace(/[^a-z0-9]/g, '') + '|' + String(c.zip || ''), source: c => c.ghlId || '' };
  const seen = new Map(), groups = [];
  for (const [k, f] of Object.entries(norm)) {
    const m = new Map(); db.customers.forEach(c => { const v = f(c); if (v && v.length > 4 && v !== '|') (m.get(v) || m.set(v, []).get(v)).push(c); });
    m.forEach((list, v) => { if (list.length > 1) { const key = list.map(c => c.id).sort().join(','); if (!seen.has(key)) { seen.set(key, 1); groups.push({ by: k, list }); } } });
  }
  return groups;
}
ROUTES.duplicates = () => {
  const g = duplicateGroups();
  return head('Possible duplicates', 'Matched by phone, email, address or source ID. Merging keeps all history, projects and documents.') + `<div class="grid g2">${g.map(({ by, list }) => `<div class="card"><div class="card-h"><h3>Same ${by}</h3><span class="small muted">${list.length} records</span></div><div class="card-b">${list.map(c => `<div class="list-item"><div style="flex:1"><a href="#/customer/${c.id}" class="b">${esc(c.name)}</a><div class="small muted">${esc(c.phone)} · ${esc(c.email)} · ${esc(c.address)} · since ${fDate(c.createdAt)}</div></div><button class="btn sm" data-act="mergeKeep" data-keep="${c.id}" data-all="${list.map(x => x.id).join(',')}">Keep this one</button></div>`).join('')}</div></div>`).join('') || '<div class="card"><div class="empty">No duplicates found ✓</div></div>'}</div>`;
};
function mergeCustomers(keepId, ids) {
  const keep = db.customers.find(c => c.id === keepId); if (!keep) return;
  for (const id of ids) { if (id === keepId) continue; const o = db.customers.find(c => c.id === id); if (!o) continue;
    for (const coll of ['leads', 'estimates', 'jobs', 'invoices', 'plans', 'tasks']) (db[coll] || []).forEach(r => { if (r.customerId === id) r.customerId = keepId; });
    for (const k of ['phone', 'email', 'address', 'city', 'zip', 'ghlId']) if (!keep[k] && o[k]) keep[k] = o[k];
    keep.equipment = [...(keep.equipment || []), ...(o.equipment || [])]; keep.properties = [...(keep.properties || []), ...(o.properties || [])];
    keep.tags = [...new Set([...(keep.tags || []), ...(o.tags || [])])];
    keep.notes = [keep.notes, o.notes ? `— merged from ${o.name} (${fDate(o.createdAt)}) —\n${o.notes}` : ''].filter(Boolean).join('\n');
    (keep.mergedFrom = keep.mergedFrom || []).push({ id: o.id, name: o.name, phone: o.phone, email: o.email, at: iso(new Date()), by: me() });
    db.customers = db.customers.filter(c => c.id !== id);
    log(`Merged customer ${o.name} into ${keep.name}`);
  }
}

ROUTES.job = id => {
  const j = db.jobs.find(x => x.id === id); if (!j) return '<div class="empty">Project not found</div>';
  projInit(j);
  let tab = state.tabs.proj || 'overview'; if (!canMoney() && ['financials', 'billing'].includes(tab)) tab = 'overview';
  if (tab === 'overview') { const html = jobOverview(id); const cut = html.indexOf('<div class="card mb"><div class="card-b"><div class="steps">'); return cut > 0 ? html.slice(0, cut) + projSummary(j) + projTabs(j, tab) + html.slice(cut) : html; }
  return `<div class="small muted mb"><a href="#/jobs">Projects</a> / ${j.number}</div>` + head(`${j.number} · ${esc(j.title)}`, `${custLink(j.customerId)} · ${divPill(j.division)}`, pill(JOB_ST, j.status)) + projSummary(j) + projTabs(j, tab) +
    ({ rebates: projRebates, docs: j2 => docsCard('job', j2), scope: projScope, workflow: projWorkflow, specs: projSpecs, financials: projFinancials, billing: projBilling, history: projHistory }[tab] || projWorkflow)(j);
};

/* ───────────── TRABAJOS ───────────── */
// Tipos de trabajo por división (selección múltiple en "New job"): [nombre, horas típicas]
const JOB_TYPES = {
  hvac: [['Heat pump install (ducted)', 16], ['Mini-split install (ductless)', 10], ['Central AC install', 12], ['Furnace install', 10], ['Boiler install', 16], ['Water heater install', 4], ['Heat pump water heater', 5], ['Air handler replacement', 8], ['AC maintenance / tune-up', 1.5], ['Heating maintenance / tune-up', 1.5], ['Heat pump maintenance', 1.5], ['AC repair', 2], ['Heating repair', 2], ['No heat / no cool (emergency)', 2], ['Ductwork install / repair', 8], ['Duct cleaning', 3], ['Thermostat install', 1], ['Indoor air quality (filter, UV, humidifier)', 2], ['Refrigerant leak check / recharge', 2], ['Mass Save energy assessment', 2], ['Estimate / site visit', 1], ['Warranty service', 2], ['Inspection', 1]],
  solar: [['Site survey', 2], ['Solar PV install', 16], ['Battery storage install', 8], ['EV charger install', 4], ['Main panel upgrade (MPU)', 8], ['Electrical service upgrade', 8], ['System expansion (add panels)', 8], ['Panel removal & reinstall (R&R)', 16], ['Inverter / microinverter replacement', 3], ['Critter guard install', 4], ['Panel cleaning', 2], ['Monitoring setup / repair', 1], ['Production issue / troubleshooting', 2], ['Roof work before solar', 8], ['Tree removal coordination', 1], ['Permit / utility inspection', 2], ['Meter swap / PTO', 1], ['Warranty service', 2]],
  roofing: [['Roof inspection', 1.5], ['Measurement / estimate', 1.5], ['Full roof replacement (asphalt)', 16], ['Metal roof install', 24], ['Flat roof (EPDM / TPO)', 12], ['Roof repair / leak repair', 4], ['Storm / insurance damage repair', 8], ['Flashing repair', 3], ['Chimney flashing / repair', 4], ['Skylight install / repair', 4], ['Decking replacement', 6], ['Ventilation (ridge vent, attic fans)', 4], ['Gutter install / repair', 4], ['Gutter guards', 3], ['Fascia / soffit repair', 4], ['Siding repair', 4], ['Ice dam removal', 3], ['Emergency tarp', 2], ['Warranty service', 2]],
};
const jobTypesOf = d => (db.settings.jobTypes && db.settings.jobTypes[d]) || JOB_TYPES[d] || [];
const jtChips = (d, sel = []) => `<div class="jt-chips">${jobTypesOf(d).map(([n]) => `<button type="button" class="jt ${sel.includes(n) ? 'on' : ''}" data-jt="${esc(n)}">${sel.includes(n) ? '✓ ' : ''}${esc(n)}</button>`).join('')}</div>`;
function jobModal(j, preset = {}) {
  const isNew = !j; j = j || {};
  const st = j.start ? new Date(j.start) : null;
  form({
    title: isNew ? 'New job' : 'Edit job ' + j.number,
    fields: [
      { k: 'customerId', label: 'Customer', type: 'select', options: custOptions(), value: j.customerId || preset.customerId },
      { k: 'division', label: 'Division', type: 'select', options: divOptions(), value: j.division || preset.division || (state.div !== 'all' ? state.div : 'hvac') },
      { type: 'html', html: `<div class="f full"><span>Job type <span class="muted small">· select one or more</span></span><div id="jtBox">${jtChips(j.division || preset.division || (state.div !== 'all' ? state.div : 'hvac'), j.jobTypes || preset.jobTypes || [])}</div></div>` },
      { k: 'title', label: 'Job description', full: true, required: true, value: j.title || preset.title, ph: 'Pick job types above or type a description' },
      { k: 'date', label: 'Date', type: 'date', value: st ? ymd(st) : (preset.date || '') }, { k: 'time', label: 'Time', type: 'time', value: st ? hm(st) : '08:00' },
      { k: 'duration', label: 'Duration (hours)', type: 'number', step: '0.5', value: j.duration ?? 2 },
      { k: 'tech1', label: 'Lead technician', type: 'select', options: techOptions(), value: (j.techIds || [])[0] || '' },
      { k: 'tech2', label: 'Additional technician', type: 'select', options: techOptions(), value: (j.techIds || [])[1] || '' },
      { k: 'notes', label: 'Instructions / notes', type: 'textarea', full: true, value: j.notes },
    ],
    mount(bg) {
      const box = $('#jtBox', bg), title = $('[name=title]', bg), dur = $('[name=duration]', bg), div = $('[name=division]', bg);
      let autoTitle = !title.value || (j.jobTypes || []).join(' + ') === title.value, autoDur = isNew;
      title.addEventListener('input', () => autoTitle = !title.value); dur.addEventListener('input', () => autoDur = false);
      const sync = () => { const sel = $$('.jt.on', box).map(b => b.dataset.jt); if (autoTitle) title.value = sel.join(' + ');
        if (autoDur && sel.length) { const h = jobTypesOf(div.value).filter(([n]) => sel.includes(n)).reduce((a, [, x]) => a + (x || 0), 0); dur.value = Math.min(40, h || 2); } };
      box.addEventListener('click', e => { const b = e.target.closest('.jt'); if (!b) return; b.classList.toggle('on'); b.textContent = (b.classList.contains('on') ? '✓ ' : '') + b.dataset.jt; sync(); });
      div.addEventListener('change', () => { box.innerHTML = jtChips(div.value); sync(); });
    },
    onSave(v, bg) {
      const techIds = [v.tech1, v.tech2].filter((x, i, a) => x && a.indexOf(x) === i);
      const start = v.date ? iso(parseLocal(v.date, v.time)) : null;
      const jobTypes = $$('#jtBox .jt.on', bg).map(b => b.dataset.jt);
      const data = { customerId: v.customerId, division: v.division, title: v.title, jobTypes, duration: v.duration, techIds, start, notes: v.notes };
      if (isNew) {
        const nj = { id: uid(), number: nextNum('job'), ...data, status: start ? 'scheduled' : 'unscheduled', items: preset.items || [], checklist: CHECKLISTS[v.division].map(t => ({ id: uid(), t, done: false })), photos: [], estimateId: preset.estimateId || null, createdAt: iso(new Date()) };
        db.jobs.unshift(nj); log(`Job ${nj.number} created: ${nj.title}`); toast('Job created'); emit('job.created', 'job', nj); setTimeout(() => location.hash = '#/job/' + nj.id);
      } else { if (j.start && start && j.start !== start) { projInit(j); hist(j, `Rescheduled from ${fDay(j.start)} ${fTime(j.start)} to ${fDay(start)} ${fTime(start)}`); j.reschedules = (j.reschedules || 0) + 1; } Object.assign(j, data); if (!start) j.status = 'unscheduled'; else if (j.status === 'unscheduled') j.status = 'scheduled'; }
    },
  });
}
ROUTES.jobs = () => {
  const f = state.filters.job || 'open';
  const all = db.jobs.filter(divOK);
  const list = all.filter(j => f === 'all' ? true : f === 'open' ? !['completed', 'cancelled'].includes(j.status) : j.status === f).sort((a, b) => (a.start ? new Date(a.start) : 9e15) - (b.start ? new Date(b.start) : 9e15));
  return head('Projects', `${all.filter(j => !['completed', 'cancelled'].includes(j.status)).length} open projects`, `<button class="btn" data-act="exportCsv" data-what="jobs">⇩ CSV</button><button class="btn primary" data-act="newJob">＋ Job</button>`) + `
  <div class="card"><div class="toolbar">${[['open', 'Open'], ['all', 'All'], ...Object.entries(JOB_ST).map(([k, v]) => [k, v[0]])].map(([k, v]) => `<button class="btn sm ${f === k ? 'primary' : ''}" data-act="filt" data-f="job" data-v="${k}">${v} <span class="muted">${k === 'all' ? all.length : k === 'open' ? all.filter(j => !['completed', 'cancelled'].includes(j.status)).length : all.filter(j => j.status === k).length}</span></button>`).join('')}</div>
  <div class="table-wrap"><table><thead><tr><th>#</th><th>Job</th><th>Customer</th><th>Scheduled</th><th>Crew</th><th>Progress</th><th class="right">Amount</th><th>Status</th></tr></thead><tbody>
  ${list.map(j => { const done = j.checklist.filter(c => c.done).length; return `<tr class="click" data-go="#/job/${j.id}"><td class="b">${j.number}</td><td><div class="b">${esc(j.title)}</div>${divPill(j.division)}</td><td>${custLink(j.customerId)}<div class="small muted">${esc(cust(j.customerId).city || '')}</div></td><td>${j.start ? fDay(j.start) + '<div class="small muted">' + fTime(j.start) + ' · ' + j.duration + 'h</div>' : '<span class="muted">—</span>'}</td><td><div class="row">${j.techIds.map(t => avatar(tech(t))).join('') || '<span class="muted small">Unassigned</span>'}</div></td><td style="min-width:110px"><div class="progress"><div style="width:${j.checklist.length ? done / j.checklist.length * 100 : 0}%"></div></div><div class="small muted">${done}/${j.checklist.length}</div></td><td class="right">${money(totalOf(j.items))}</td><td>${pill(JOB_ST, j.status)}</td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">No jobs</td></tr>'}
  </tbody></table></div></div>`;
};
function jobOverview(id) {
  const j = db.jobs.find(x => x.id === id); if (!j) return '<div class="empty">Project not found</div>';
  const c = cust(j.customerId), idx = JOB_FLOW.indexOf(j.status), next = JOB_FLOW[idx + 1];
  const nextLabel = { scheduled: 'Schedule', enroute: '🚚 On the way', inprogress: '▶ Start job', completed: '✓ Complete' }[next];
  const inv = j.invoiceId && db.invoices.find(i => i.id === j.invoiceId);
  const permits = db.permits.filter(p => p.jobId === j.id);
  const done = j.checklist.filter(x => x.done).length;
  return `<div class="small muted mb"><a href="#/jobs">Projects</a> / ${j.number}</div>` + head(`${j.number} · ${esc(j.title)}`, `${custLink(j.customerId)} · ${divPill(j.division)} · ${j.start ? fDay(j.start) + ' ' + fTime(j.start) + '–' + fTime(jobEnd(j)) : 'Unscheduled'}`,
    `${pill(JOB_ST, j.status)}<button class="btn" data-act="editJob" data-id="${j.id}">Edit</button>${next && j.status !== 'cancelled' ? (next === 'scheduled' ? `<button class="btn primary" data-act="editJob" data-id="${j.id}">Schedule</button>` : `<button class="btn primary" data-act="jobStatus" data-id="${j.id}" data-s="${next}">${nextLabel}</button>`) : ''}${inv ? `<a class="btn" href="#/invoice/${inv.id}">Invoice ${inv.number}</a>` : `<button class="btn ok" data-act="invoiceJob" data-id="${j.id}">$ Invoice</button>`}`) + `
  <div class="card mb"><div class="card-b"><div class="steps">${JOB_FLOW.map((s, i) => `<div class="${i <= idx ? 'on' : ''}">${JOB_ST[s][0]}</div>`).join('')}</div></div></div>
  <div class="grid g-2-1">
    <div>
      <div class="card"><div class="card-h"><h3>Job line items</h3>${j.estimateId ? `<a class="small" href="#/estimate/${j.estimateId}">From estimate →</a>` : ''}</div><div class="card-b">${itemsTable(j.items, !inv, `job:${j.id}`)}</div></div>
      <div class="card mt"><div class="card-h"><h3>Checklist ${DIV[j.division].name} (${done}/${j.checklist.length})</h3><button class="btn sm" data-act="addCheck" data-id="${j.id}">＋ Task</button></div><div class="card-b"><div class="progress mb"><div style="width:${j.checklist.length ? done / j.checklist.length * 100 : 0}%"></div></div>${j.checklist.map(x => `<label class="check"><input type="checkbox" data-act-input="check" data-id="${j.id}" data-c="${x.id}" ${x.done ? 'checked' : ''}><span style="${x.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(x.t)}</span></label>`).join('')}</div></div>
      ${(() => { const st = photoStatus(j); return st.total ? `<div class="card mt"><div class="card-h"><h3>📷 Required photos (${st.done}/${st.total})</h3><div class="row"><button class="btn sm" data-act="photoPdf" data-id="${j.id}">⇩ PDF</button><a class="btn sm primary" href="#/photos/${j.id}">Open photo checklist</a></div></div><div class="card-b">${photoProgress(st)}<div class="small mt ${st.missing.length ? 'down' : 'up'}">${st.missing.length ? `${st.missing.length} required photo${st.missing.length > 1 ? 's' : ''} missing: ${st.missing.slice(0, 3).map(r => esc(r.label)).join(' · ')}${st.missing.length > 3 ? '…' : ''}` : '✓ All required photos taken'}</div></div></div>` : ''; })()}
      <div class="card mt"><div class="card-h"><h3>Other photos (${j.photos.length})</h3><label class="btn sm">＋ Upload photos<input type="file" accept="image/*" multiple hidden data-act-input="photos" data-id="${j.id}"></label></div><div class="card-b"><div class="row">${j.photos.map((p, i) => `<div style="position:relative"><img src="${p}" alt="Photo ${i + 1}" style="width:120px;height:90px;object-fit:cover;border-radius:8px;border:1px solid var(--border)"><button class="btn sm" style="position:absolute;top:4px;right:4px;padding:1px 6px" data-act="delPhoto" data-id="${j.id}" data-i="${i}">✕</button></div>`).join('') || '<span class="muted small">Upload before/after photos, damage, equipment and nameplates.</span>'}</div></div></div>
    </div>
    <div>
      <div class="card"><div class="card-h"><h3>Customer & location</h3></div><div class="card-b"><div class="b">${esc(c.name)}</div><div class="small muted">${esc(c.address)}, ${esc(c.city)} ${esc(c.zip)}</div><div class="row mt"><a class="btn sm" href="tel:${esc(c.phone)}">✆ Call</a><a class="btn sm" href="sms:${esc(c.phone)}?body=${encodeURIComponent(`Hi ${c.name}, your ${db.settings.company} technician is on the way.`)}">✉ "On the way"</a><a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.address + ', ' + c.city)}">⌖ Navigate</a></div></div></div>
      <div class="card mt"><div class="card-h"><h3>Assigned crew</h3></div><div class="card-b">${j.techIds.map(t => { const x = tech(t); return x ? `<div class="list-item">${avatar(x)}<div><div class="b">${esc(x.name)}</div><div class="small muted">${esc(x.role)}</div></div></div>` : ''; }).join('') || '<span class="muted">Unassigned</span>'}</div></div>
      ${j.division !== 'hvac' || permits.length ? `<div class="card mt"><div class="card-h"><h3>Permits</h3><div class="row" style="gap:6px"><button class="btn sm" data-act="stdPermits" data-job="${j.id}" title="Add the standard permits for this service">＋ Standard</button><button class="btn sm" data-act="newPermit" data-job="${j.id}">＋</button></div></div><div class="card-b">${permits.map(p => `<div class="list-item"><div style="flex:1"><div class="b">${esc(p.type)}</div><div class="small muted">${esc(p.jurisdiction)} ${p.number ? '· ' + esc(p.number) : ''}</div></div>${pill(PERMIT_ST, p.status)}</div>`).join('') || '<span class="muted small">No permits recorded.</span>'}</div></div>` : ''}
      <div class="card mt"><div class="card-h"><h3>Notes</h3></div><div class="card-b"><textarea class="inp" style="min-height:110px" data-act-input="jobNotes" data-id="${j.id}" placeholder="Internal notes, gate codes, pets…">${esc(j.notes)}</textarea></div></div>
      <div class="row mt"><button class="btn sm danger" data-act="cancelJob" data-id="${j.id}">${j.status === 'cancelled' ? 'Reactivate' : 'Cancel job'}</button><button class="btn sm danger" data-act="delJob" data-id="${j.id}">Delete</button></div>
    </div>
  </div>`;
};
function compressImage(file) {
  return new Promise(res => { const r = new FileReader(); r.onload = () => { const img = new Image(); img.onload = () => { const s = Math.min(1, 900 / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = img.width * s; cv.height = img.height * s; cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/jpeg', 0.7)); }; img.onerror = () => res(null); img.src = r.result; }; r.readAsDataURL(file); });
}

/* ───────────── FACTURAS ───────────── */
function createInvoice({ customerId, jobId, division, items, note }) {
  const inv = { id: uid(), number: nextNum('inv'), customerId, jobId: jobId || null, division: division || 'hvac', items: items || [], status: 'draft', createdAt: iso(new Date()), due: ymd(addDays(new Date(), 15)), payments: [], notes: note || '' };
  db.invoices.unshift(inv); log(`Invoice ${inv.number} created for ${cust(customerId).name}`); return inv;
}
ROUTES.invoices = () => {
  const f = state.filters.inv || 'all';
  const all = db.invoices.filter(divOK);
  const list = all.filter(i => f === 'all' || invStatus(i) === f).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const open = all.filter(i => ['sent', 'partial', 'overdue'].includes(invStatus(i)));
  const aging = [0, 0, 0, 0]; open.forEach(i => { const d = (Date.now() - parseLocal(i.due, '00:00')) / DAY; aging[d <= 30 ? 0 : d <= 60 ? 1 : d <= 90 ? 2 : 3] += invBal(i); });
  const m30 = allPayments().filter(divOK).filter(p => (Date.now() - new Date(p.date)) / DAY <= 30).reduce((s, p) => s + num(p.amount), 0);
  return head('Invoices & Payments', 'Invoice, collect and track your receivables', `<button class="btn" data-act="exportCsv" data-what="invoices">⇩ CSV</button><button class="btn primary" data-act="newInvoice">＋ Invoice</button>`) + `
  <div class="grid g4 mb">${kpi('Receivable', money(open.reduce((s, i) => s + invBal(i), 0)), open.length + ' open invoices')}${kpi('Overdue', money(all.filter(i => invStatus(i) === 'overdue').reduce((s, i) => s + invBal(i), 0)), all.filter(i => invStatus(i) === 'overdue').length + ' invoices')}${kpi('Collected (30 days)', money(m30))}${kpi('Aging', `<span style="font-size:13px;font-weight:600">0-30: ${kmoney(aging[0])} · 31-60: ${kmoney(aging[1])}<br>61-90: ${kmoney(aging[2])} · 90+: ${kmoney(aging[3])}</span>`)}</div>
  <div class="card"><div class="toolbar">${[['all', 'All'], ...Object.entries(INV_ST).map(([k, v]) => [k, v[0]])].map(([k, v]) => `<button class="btn sm ${f === k ? 'primary' : ''}" data-act="filt" data-f="inv" data-v="${k}">${v}</button>`).join('')}</div>
  <div class="table-wrap"><table><thead><tr><th>#</th><th>Customer</th><th>Division</th><th>Issued</th><th>Due</th><th class="right">Total</th><th class="right">Balance</th><th>Status</th></tr></thead><tbody>
  ${list.map(i => `<tr class="click" data-go="#/invoice/${i.id}"><td class="b">${i.number}</td><td>${custLink(i.customerId)}</td><td>${divPill(i.division)}</td><td>${fDate(i.createdAt)}</td><td>${fDate(parseLocal(i.due))}</td><td class="right">${money2(invTotal(i))}</td><td class="right b">${invBal(i) ? money2(invBal(i)) : '—'}</td><td>${pill(INV_ST, invStatus(i))}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No invoices</td></tr>'}
  </tbody></table></div></div>`;
};
ROUTES.invoice = id => {
  const i = db.invoices.find(x => x.id === id); if (!i) return '<div class="empty">Invoice not found</div>';
  const st = invStatus(i), editable = !i.payments.length && st !== 'void';
  return `<div class="small muted mb"><a href="#/invoices">Invoices</a> / ${i.number}</div>` + head(`${i.kind === 'deposit' ? 'Deposit' : 'Invoice'} ${i.number}`, `${custLink(i.customerId)} · ${divPill(i.division)} · Issued ${fDate(i.createdAt)} · Due ${fDate(parseLocal(i.due))}`,
    `${pill(INV_ST, st)}<button class="btn" data-act="previewInv" data-id="${i.id}">⎙ Preview / PDF</button>${!['paid', 'void'].includes(st) ? `<button class="btn primary" data-act="portalLink" data-kind="invoice" data-id="${i.id}">🔗 Payment link</button>` : ''}${st === 'draft' ? `<button class="btn primary" data-act="sendInv" data-id="${i.id}">Send invoice</button>` : ''}${!['paid', 'void'].includes(st) ? `<button class="btn ok" data-act="payInv" data-id="${i.id}">$ Record payment</button>` : ''}${st === 'overdue' ? `<button class="btn" data-act="remindInv" data-id="${i.id}">✉ Reminder</button>` : ''}`) + `
  <div id="portalInfo" class="mb" hidden></div>
  <div class="grid g-2-1">
    <div class="card"><div class="card-h"><h3>Line items</h3>${i.jobId ? `<a class="small" href="#/job/${i.jobId}">Job →</a>` : ''}</div><div class="card-b">${itemsTable(i.items, editable, `inv:${i.id}`)}</div></div>
    <div>
      <div class="card"><div class="card-b"><div class="calc-out"><div><div class="l">Total</div><div class="v">${money2(invTotal(i))}</div></div><div><div class="l">Balance</div><div class="v ${invBal(i) ? 'down' : 'up'}">${money2(invBal(i))}</div></div></div>
      <label class="f mt">Due date<input type="date" class="inp" data-act-input="invDue" data-id="${i.id}" value="${i.due}"></label></div></div>
      <div class="card mt"><div class="card-h"><h3>Payments (${i.payments.length})</h3></div><div class="card-b">${i.payments.map(p => `<div class="list-item"><div style="flex:1"><div class="b">${money2(p.amount)}</div><div class="small muted">${fDate(p.date)} · ${esc(p.method)}${p.ref ? ' · ' + esc(p.ref) : ''}</div></div><button class="btn ghost sm danger" data-act="delPay" data-id="${i.id}" data-p="${p.id}">✕</button></div>`).join('') || '<span class="muted small">No payments recorded.</span>'}</div></div>
      <div class="row mt">${st !== 'void' ? `<button class="btn sm danger" data-act="voidInv" data-id="${i.id}">Void invoice</button>` : ''}</div>
    </div>
  </div>`;
};
function payModal(i) {
  form({ title: `Record payment — ${i.number}`, fields: [{ k: 'amount', label: 'Amount ($)', type: 'number', step: '0.01', value: invBal(i).toFixed(2), required: true }, { k: 'method', label: 'Method', type: 'select', options: PAY_METHODS, value: 'Card' }, { k: 'date', label: 'Date', type: 'date', value: ymd(new Date()) }, { k: 'ref', label: 'Reference / check #', value: '' }], saveLabel: 'Record payment',
    onSave(v) { if (v.amount <= 0) { toast('Invalid amount'); return false; } i.payments.push({ id: uid(), amount: v.amount, method: v.method, date: iso(parseLocal(v.date, '12:00')), ref: v.ref }); if (i.status === 'draft') i.status = 'sent'; log(`Payment of ${money2(v.amount)} received from ${cust(i.customerId).name} (${i.number})`); toast('Payment recorded ✓'); emit('payment.received', 'invoice', i); if (invBal(i) <= 0.009) emit('invoice.paid', 'invoice', i); } });
}

/* ───────────── MEMBRESÍAS ───────────── */
ROUTES.plans = () => {
  const list = db.plans.filter(divOK);
  const active = list.filter(p => p.status === 'active');
  const mrr = active.reduce((s, p) => s + (p.interval === 'month' ? p.price : p.price / 12), 0);
  const due = active.filter(p => parseLocal(p.nextVisit) <= addDays(new Date(), 14));
  return head('Memberships & Maintenance', 'Recurring revenue from HVAC maintenance, Solar Care and Roof Shield plans', `<button class="btn primary" data-act="newPlan">＋ Membership</button>`) + `
  <div class="grid g4 mb">${kpi('Active members', active.length)}${kpi('Monthly recurring revenue', money(mrr))}${kpi('Projected annual revenue', money(mrr * 12))}${kpi('Upcoming visits (14 days)', due.length)}</div>
  <div class="card"><div class="table-wrap"><table><thead><tr><th>Customer</th><th>Plan</th><th>Division</th><th>Price</th><th>Since</th><th>Next visit</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(p => { const late = parseLocal(p.nextVisit) < sod(new Date()); return `<tr><td>${custLink(p.customerId)}</td><td class="b">${esc(p.name)}<div class="small muted">${p.visitsPerYear} visits/year</div></td><td>${divPill(p.division)}</td><td>${money(p.price)}/${p.interval === 'month' ? 'mo' : 'yr'}</td><td>${fDate(parseLocal(p.startDate))}</td><td class="${late && p.status === 'active' ? 'down b' : ''}">${fDate(parseLocal(p.nextVisit))}</td><td>${p.status === 'active' ? '<span class="pill ok">Active</span>' : '<span class="pill">Cancelled</span>'}</td><td class="right"><div class="row" style="justify-content:flex-end">${p.status === 'active' ? `<button class="btn sm primary" data-act="planVisit" data-id="${p.id}">Schedule visit</button>` : ''}<button class="btn sm" data-act="togglePlan" data-id="${p.id}">${p.status === 'active' ? 'Cancel' : 'Reactivate'}</button></div></td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">No memberships</td></tr>'}
  </tbody></table></div></div>`;
};

/* ───────────── PERMISOS ───────────── */
ROUTES.permits = () => {
  const list = db.permits.filter(p => { const j = db.jobs.find(x => x.id === p.jobId); return !j || divOK(j); });
  return head('Permits & Inspections', 'Building, electrical, roofing, utility interconnection and PTO', `<button class="btn primary" data-act="newPermit">＋ Permit</button>`) + `
  <div class="grid g4 mb">${Object.entries(PERMIT_ST).slice(0, 4).map(([k, v]) => kpi(v[0], list.filter(p => p.status === k).length)).join('')}</div>
  <div class="card"><div class="table-wrap"><table><thead><tr><th>Type</th><th>Job</th><th>Jurisdiction</th><th>Permit #</th><th>Submitted</th><th>Days</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(p => { const j = db.jobs.find(x => x.id === p.jobId); const days = p.submitted ? Math.floor((Date.now() - parseLocal(p.submitted, '00:00')) / DAY) : '—'; return `<tr><td class="b">${esc(p.type)}</td><td>${j ? `<a href="#/job/${j.id}">${j.number}</a> · ${esc(cust(j.customerId).name)}` : '—'}</td><td>${esc(p.jurisdiction)}</td><td>${esc(p.number || '—')}</td><td>${p.submitted ? fDate(parseLocal(p.submitted)) : '—'}</td><td>${days}</td><td><select class="inp" style="padding:5px 8px;width:auto" data-act-input="permitSt" data-id="${p.id}">${Object.entries(PERMIT_ST).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></td><td class="right"><button class="btn sm" data-act="editPermit" data-id="${p.id}">Edit</button></td></tr>${p.notes ? `<tr><td></td><td colspan="7" class="small muted" style="padding-top:0">↳ ${esc(p.notes)}</td></tr>` : ''}`; }).join('') || '<tr><td colspan="8" class="empty">No permits</td></tr>'}
  </tbody></table></div></div>`;
};
function permitModal(p, jobId) {
  const isNew = !p; p = p || { status: 'todo', jobId };
  form({ title: isNew ? 'New permit' : 'Edit permit', fields: [
    { k: 'jobId', label: 'Job', type: 'select', options: db.jobs.map(j => [j.id, `${j.number} · ${j.title} (${cust(j.customerId).name})`]), value: p.jobId, full: true },
    { k: 'type', label: 'Type', type: 'select', options: PERMIT_TYPES, value: p.type }, { k: 'jurisdiction', label: 'Jurisdiction / utility', value: p.jurisdiction, required: true },
    { k: 'number', label: 'Permit #', value: p.number }, { k: 'status', label: 'Status', type: 'select', options: Object.entries(PERMIT_ST).map(([k, v]) => [k, v[0]]), value: p.status },
    { k: 'submitted', label: 'Submitted on', type: 'date', value: p.submitted }, { k: 'notes', label: 'Notes', type: 'textarea', full: true, value: p.notes },
  ], extraFoot: isNew ? '' : '<button class="btn danger" id="pmDel" style="margin-right:auto">Delete</button>',
  onSave(v) { v.updated = ymd(new Date()); if (['approved', 'passed'].includes(v.status) && !(p && p.approvedAt)) v.approvedAt = ymd(new Date()); if (isNew) { db.permits.unshift({ id: uid(), ...v }); log(`${v.type} permit added`); } else Object.assign(p, v); } });
  if (!isNew) $('#pmDel').onclick = () => { $('.modal-bg:last-child').remove(); confirmDlg('Delete this permit?', () => { db.permits = db.permits.filter(x => x.id !== p.id); }); };
}

/* ───────────── CALCULADORAS ───────────── */
ROUTES.tools = () => {
  const tab = state.tabs.tools || 'solar';
  const t = state.tools = state.tools || { solar: { kwh: 1100, sun: 5.2, offset: 100, watts: 410, ppw: 3.1, rate: 0.32, esc: 3, incentive: 0, battery: 0 }, roof: { area: 2200, pitch: 6, waste: 12, material: 0, tearoff: 1, layers: 1 }, hvac: { sqft: 2000, zone: 30, ceiling: 8, insul: 1, people: 4 } };
  let body = '';
  if (tab === 'solar') {
    const s = t.solar, annual = s.kwh * 12 * s.offset / 100, kw = annual / (s.sun * 365 * 0.8), panels = Math.ceil(kw * 1000 / s.watts), sysKw = panels * s.watts / 1000;
    const prod = sysKw * s.sun * 365 * 0.8, gross = sysKw * 1000 * s.ppw + (s.battery ? 13500 * s.battery : 0), net = gross * (1 - s.incentive / 100);
    let sav = 0, y1 = Math.min(prod, s.kwh * 12) * s.rate, payback = null, cum = 0; for (let y = 0; y < 25; y++) { const v = Math.min(prod * Math.pow(0.995, y), s.kwh * 12) * s.rate * Math.pow(1 + s.esc / 100, y); sav += v; cum += v; if (payback === null && cum >= net) payback = y + 1; }
    body = calcCard('Solar system sizing', [
      ['solar.kwh', 'Monthly usage (kWh)', s.kwh], ['solar.rate', 'Utility rate ($/kWh)', s.rate, '0.01'], ['solar.sun', 'Peak sun hours / day', s.sun, '0.1'], ['solar.offset', 'Target offset (%)', s.offset],
      ['solar.watts', 'Panel wattage (W)', s.watts], ['solar.ppw', 'Price per watt ($/W)', s.ppw, '0.05'], ['solar.esc', 'Annual rate increase (%)', s.esc, '0.5'], ['solar.incentive', 'Incentives / rebates (%)', s.incentive], ['solar.battery', '13.5 kWh batteries (qty)', s.battery],
    ], [['System size', sysKw.toFixed(2) + ' kW'], ['Panels', panels + ' × ' + s.watts + 'W'], ['Annual production', Math.round(prod).toLocaleString() + ' kWh'], ['Gross price', money(gross)], ['Net cost', money(net)], ['Year 1 savings', money(y1)], ['25-year savings', money(sav)], ['Payback', payback ? payback + ' years' : '> 25 years']],
    'The residential federal tax credit (25D) ended for systems installed after 12/31/2025. Use "Incentives" for state or utility programs, or the commercial credit (48E) where it applies.', `data-act="calcEst" data-k="solar" data-panels="${panels}" data-bat="${s.battery}"`);
  }
  if (tab === 'roof') {
    const r = t.roof, factor = Math.sqrt(1 + Math.pow(r.pitch / 12, 2)), surface = r.area * factor, sq = surface / 100 * (1 + r.waste / 100), sqR = Math.ceil(sq * 3) / 3;
    const mats = [['Architectural asphalt shingle', 0], ['Standing seam metal', 1]], matPb = db.pricebook.filter(p => p.division === 'roofing');
    const unitP = matPb[r.material ? 1 : 0]?.price || 520, tear = r.tearoff ? (matPb[2]?.price || 95) * Math.ceil(surface / 100) * r.layers : 0;
    const total = unitP * sqR + tear + Math.ceil(surface / 100 / 10) * (matPb[4]?.price || 140);
    body = calcCard('Roof measurement', [
      ['roof.area', 'Footprint area (ft²)', r.area], ['roof.pitch', 'Pitch (x/12)', r.pitch, '1'], ['roof.waste', 'Waste (%)', r.waste], ['roof.material', 'Material (0 = asphalt, 1 = metal)', r.material, '1'], ['roof.tearoff', 'Tear-off (1 = yes, 0 = no)', r.tearoff, '1'], ['roof.layers', 'Layers to remove', r.layers, '1'],
    ], [['Pitch factor', factor.toFixed(3)], ['Actual roof surface', Math.round(surface).toLocaleString() + ' ft²'], ['Squares (with waste)', sqR.toFixed(1)], ['Shingle bundles', r.material ? 'N/A' : Math.ceil(sqR * 3)], ['Underlayment rolls', Math.ceil(surface / 1000)], ['Material', mats[r.material ? 1 : 0][0]], ['Estimated price', money(total)], ['Price per square', money(total / Math.max(sqR, 1))]],
    'Pitches of 8/12 or steeper and 2-story roofs usually need a safety surcharge. Verify measurements with a drone or aerial report.', `data-act="calcEst" data-k="roof" data-sq="${sqR.toFixed(1)}" data-tear="${r.tearoff ? Math.ceil(surface / 100) * r.layers : 0}" data-mat="${r.material ? 1 : 0}" data-ice="${Math.ceil(surface / 100 / 10)}"`);
  }
  if (tab === 'hvac') {
    const h = t.hvac, mult = [1.15, 1, 0.9][h.insul] ?? 1, btu = h.sqft * h.zone * (h.ceiling / 8) * mult + Math.max(0, h.people - 2) * 600, tons = Math.max(1.5, Math.round(btu / 12000 * 2) / 2);
    body = calcCard('Approximate load calculation', [
      ['hvac.sqft', 'Conditioned area (ft²)', h.sqft], ['hvac.zone', 'BTU per ft² (climate: 20 cold – 35 very hot)', h.zone], ['hvac.ceiling', 'Ceiling height (ft)', h.ceiling], ['hvac.insul', 'Insulation (0 poor, 1 average, 2 good)', h.insul, '1'], ['hvac.people', 'Occupants', h.people],
    ], [['Estimated load', Math.round(btu).toLocaleString() + ' BTU/h'], ['Recommended size', tons + ' tons'], ['Good', `${tons} ton · 14.3 SEER2`], ['Better', `${tons} ton · 16 SEER2 heat pump`], ['Best', `${tons} ton · 18+ SEER2 inverter`], ['Approx. CFM', Math.round(tons * 400) + ' CFM']],
    'Quick estimate for sales. Run a full Manual J calculation for the final design.', `data-act="calcEst" data-k="hvac" data-tons="${tons}"`);
  }
  return head('Calculators', 'Field tools to quote faster — turn any result into an estimate with one click') + `<div class="tabs">${[['solar', '☀ Solar'], ['roof', '⌂ Roofing'], ['hvac', '❄ HVAC']].map(([k, v]) => `<button data-act="tab" data-t="tools" data-v="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>${body}`;
};
function calcCard(title, inputs, outputs, note, estAttrs) {
  return `<div class="grid g2"><div class="card"><div class="card-h"><h3>${title}</h3></div><div class="card-b form">${inputs.map(([k, l, v, step]) => `<label class="f">${l}<input type="number" step="${step || 'any'}" value="${v}" data-act-input="calc" data-k="${k}"></label>`).join('')}</div></div>
  <div class="card"><div class="card-h"><h3>Result</h3></div><div class="card-b"><div class="calc-out">${outputs.map(([l, v]) => `<div><div class="l">${l}</div><div class="v">${v}</div></div>`).join('')}</div><p class="small muted">${note}</p><button class="btn primary" ${estAttrs}>→ Create estimate from this result</button></div></div></div>`;
}

/* ───────────── REPORTES ───────────── */
ROUTES.reports = () => {
  const range = state.filters.range || 90, since = Date.now() - range * DAY;
  const pays = allPayments().filter(p => new Date(p.date) >= since);
  const byDiv = Object.keys(DIV).map(k => { const inv = db.invoices.filter(i => i.division === k && new Date(i.createdAt) >= since && i.status !== 'void'); const rev = inv.reduce((s, i) => s + subtotal(i.items), 0), cost = inv.reduce((s, i) => s + costOf(i.items), 0); return { k, collected: pays.filter(p => p.division === k).reduce((s, p) => s + num(p.amount), 0), billed: rev, margin: rev ? (rev - cost) / rev : 0, count: inv.length, avg: inv.length ? rev / inv.length : 0 }; });
  const maxB = Math.max(1, ...byDiv.map(d => d.billed));
  const techRows = db.techs.map(t => { const js = db.jobs.filter(j => j.techIds.includes(t.id) && j.status === 'completed' && j.start && new Date(j.start) >= since); return { t, n: js.length, hrs: js.reduce((s, j) => s + num(j.duration), 0), rev: js.reduce((s, j) => s + subtotal(j.items) / Math.max(1, j.techIds.length), 0) }; });
  const srcRows = SOURCES.map(s => { const ls = db.leads.filter(l => l.source === s); const won = ls.filter(l => l.stage === 'won'); return { s, n: ls.length, won: won.length, val: won.reduce((a, l) => a + num(l.value), 0) }; }).filter(r => r.n);
  const ests = db.estimates.filter(e => new Date(e.createdAt) >= since);
  return head('Reports', 'Performance by division, technician and lead source', `<select class="inp" style="width:auto" data-act-input="range">${[[30, 'Last 30 days'], [90, 'Last 90 days'], [180, 'Last 6 months'], [365, 'Last year']].map(([v, l]) => `<option value="${v}" ${+range === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`) + `
  <div class="grid g4 mb">${kpi('Collected', money(pays.reduce((s, p) => s + num(p.amount), 0)))}${kpi('Billed', money(byDiv.reduce((s, d) => s + d.billed, 0)))}${kpi('Estimates created', ests.length, pct(ests.filter(e => e.status === 'approved').length / Math.max(1, ests.length)) + ' approved')}${kpi('Average ticket', money(byDiv.reduce((s, d) => s + d.billed, 0) / Math.max(1, byDiv.reduce((s, d) => s + d.count, 0))))}</div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h3>By division</h3></div><div class="card-b">${byDiv.map(d => `<div class="mb"><div class="row" style="justify-content:space-between"><span>${divPill(d.k)}</span><span class="small muted">${d.count} invoices · avg ticket ${money(d.avg)} · margin ${pct(d.margin)}</span></div><div class="progress mt" style="height:12px"><div style="width:${d.billed / maxB * 100}%;background:${DIV[d.k].color}"></div></div><div class="row small mt" style="justify-content:space-between"><span>Billed <b>${money(d.billed)}</b></span><span>Collected <b>${money(d.collected)}</b></span></div></div>`).join('')}</div></div>
    <div class="card"><div class="card-h"><h3>Technician performance</h3></div><div class="table-wrap"><table><thead><tr><th>Technician</th><th class="right">Jobs</th><th class="right">Hours</th><th class="right">Revenue</th></tr></thead><tbody>${techRows.map(r => `<tr><td><div class="row">${avatar(r.t)} ${esc(r.t.name)}</div></td><td class="right">${r.n}</td><td class="right">${r.hrs}</td><td class="right b">${money(r.rev)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h3>Lead source ROI</h3></div><div class="table-wrap"><table><thead><tr><th>Source</th><th class="right">Leads</th><th class="right">Won</th><th class="right">Conversion</th><th class="right">Won value</th></tr></thead><tbody>${srcRows.map(r => `<tr><td>${esc(r.s)}</td><td class="right">${r.n}</td><td class="right">${r.won}</td><td class="right">${pct(r.won / r.n)}</td><td class="right b">${money(r.val)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h3>Estimate funnel</h3></div><div class="card-b">${Object.entries(EST_ST).map(([k, v]) => { const n = ests.filter(e => e.status === k).length; return `<div class="mb"><div class="row" style="justify-content:space-between"><span>${v[0]}</span><b>${n} · ${money(ests.filter(e => e.status === k).reduce((s, e) => s + (k === 'approved' ? estTotal(e) : estMax(e)), 0))}</b></div><div class="progress"><div style="width:${n / Math.max(1, ests.length) * 100}%"></div></div></div>`; }).join('')}</div></div>
  </div>`;
};

/* ───────────── LISTA DE PRECIOS ───────────── */
ROUTES.pricebook = () => {
  const list = db.pricebook.filter(divOK);
  return head('Price Book', 'Standard services and materials with cost and margin', `<button class="btn primary" data-act="newPb">＋ Item</button>`) + `
  <div class="card"><div class="table-wrap"><table><thead><tr><th>Item</th><th>Division</th><th>Unit</th><th class="right">Cost</th><th class="right">Price</th><th class="right">Margin</th><th></th></tr></thead><tbody>
  ${list.map(p => `<tr class="click" data-act="editPb" data-id="${p.id}"><td class="b">${esc(p.name)}</td><td>${divPill(p.division)}</td><td>${esc(p.unit)}</td><td class="right">${money2(p.cost)}</td><td class="right b">${money2(p.price)}</td><td class="right ${p.price && (p.price - p.cost) / p.price < 0.3 ? 'down' : 'up'}">${p.price ? pct((p.price - p.cost) / p.price) : '—'}</td><td class="right muted">Edit</td></tr>`).join('')}
  </tbody></table></div></div>`;
};
function pbModal(p) {
  const isNew = !p; p = p || { division: state.div !== 'all' ? state.div : 'hvac', unit: 'each', price: 0, cost: 0 };
  form({ title: isNew ? 'New item' : 'Edit item', fields: [{ k: 'name', label: 'Name', value: p.name, required: true, full: true }, { k: 'division', label: 'Division', type: 'select', options: divOptions(), value: p.division }, { k: 'unit', label: 'Unit', value: p.unit }, { k: 'cost', label: 'Cost ($)', type: 'number', step: '0.01', value: p.cost }, { k: 'price', label: 'Price ($)', type: 'number', step: '0.01', value: p.price }],
    extraFoot: isNew ? '' : '<button class="btn danger" id="pbDel" style="margin-right:auto">Delete</button>',
    onSave(v) { if (isNew) db.pricebook.unshift({ id: uid(), ...v }); else Object.assign(p, v); } });
  if (!isNew) $('#pbDel').onclick = () => { $('.modal-bg:last-child').remove(); confirmDlg('Delete this item?', () => { db.pricebook = db.pricebook.filter(x => x.id !== p.id); }); };
}

/* ───────────── EQUIPO ───────────── */
ROUTES.team = () => {
  const ws = weekStart(new Date());
  return head('Team', 'People, app access and this week’s workload', `${canAdmin() && cloud.on ? '<button class="btn" data-act="inviteUser">✉ Invite user</button>' : ''}<button class="btn primary" data-act="newTech">＋ Team member</button>`) + `<div class="grid g3">${db.techs.filter(t => state.div === 'all' || t.division === state.div).map(t => {
    const wk = db.jobs.filter(j => j.techIds.includes(t.id) && j.start && new Date(j.start) >= ws && new Date(j.start) < addDays(ws, 7)), hrs = wk.reduce((s, j) => s + num(j.duration), 0);
    const today = db.jobs.filter(j => j.techIds.includes(t.id) && j.start && sameDay(j.start, new Date()));
    const cur = today.find(j => ['enroute', 'inprogress'].includes(j.status));
    return `<div class="card"><div class="card-b"><div class="row">${avatar(t).replace('width:28px', '')}<div style="flex:1"><div class="b">${esc(t.name)}</div><div class="small muted">${esc(t.role)}${t.trade ? ' · ' + esc(tradeName(t.trade)) : ''}</div></div>${divPill(t.division)}</div>
    <div class="mt small">${cur ? `<span class="pill brand">${JOB_ST[cur.status][0]}</span> ${esc(cur.title)}` : today.length ? `<span class="pill info">${today.length} jobs today</span>` : '<span class="pill">Available</span>'}</div>
    <div class="mt"><div class="row small" style="justify-content:space-between"><span>Weekly utilization</span><b>${hrs}h / 40h</b></div><div class="progress"><div style="width:${Math.min(100, hrs / 40 * 100)}%;background:${hrs > 40 ? 'var(--bad)' : t.color}"></div></div></div>
    <div class="mt team-acc" data-access-for="${t.id}"><span class="small muted">${cloud.on ? 'Checking app access…' : ''}</span></div>
    <div class="row mt"><a class="btn sm" href="tel:${esc(t.phone)}">✆ ${esc(t.phone)}</a><button class="btn sm" data-act="editTech" data-id="${t.id}">Edit</button></div></div></div>`;
  }).join('')}</div>`;
};
function techModal(t) {
  const isNew = !t; t = t || { color: '#6366f1', division: 'hvac' };
  form({ title: isNew ? 'New team member' : 'Edit team member', fields: [{ k: 'name', label: 'Name', value: t.name, required: true }, { k: 'role', label: 'Role', value: t.role }, { k: 'trade', label: 'Trade (field crew)', type: 'select', options: [['', '—'], ...TRADES.map(x => [x[0], x[1]])], value: t.trade || '' }, { k: 'division', label: 'Division', type: 'select', options: divOptions(), value: t.division }, { k: 'phone', label: 'Phone', value: t.phone }, { k: 'email', label: 'Login email (links them to their work orders)', type: 'email', value: t.email }, { k: 'color', label: 'Schedule color', type: 'color', value: t.color }, ...(canRates() ? [{ k: 'rate', label: 'Loaded hourly cost ($/h · private)', type: 'number', step: '0.01', value: (db.settings.techRates || {})[t.id] ?? '' }] : [])],
    extraFoot: isNew ? '' : '<button class="btn danger" id="tDel" style="margin-right:auto">Delete</button>',
    onSave(v) { const rate = v.rate; delete v.rate; v.email = String(v.email || '').trim().toLowerCase(); let id = t.id; if (isNew) { id = uid(); db.techs.push({ id, ...v }); } else Object.assign(t, v); if (canRates() && rate !== undefined && rate !== '' && num(rate) > 0) { db.settings.techRates = { ...(db.settings.techRates || {}), [id]: num(rate) }; } } });
  if (!isNew) $('#tDel').onclick = () => { $('.modal-bg:last-child').remove(); confirmDlg('Delete this technician? Their jobs will become unassigned.', () => { db.techs = db.techs.filter(x => x.id !== t.id); db.jobs.forEach(j => j.techIds = j.techIds.filter(x => x !== t.id)); }); };
}

/* ───────────── CONFIGURACIÓN ───────────── */
const canAdmin = () => !cloud.on || ['owner', 'admin'].includes(cloud.role);
const AUDIT_COLL = { jobs: 'Project', invoices: 'Invoice', pos: 'Purchase order', bills: 'Vendor bill', estimates: 'Estimate', comp: 'Rates & commissions', settings: 'Settings', tickets: 'Ticket' };
const auditHref = a => ({ jobs: '#/job/', invoices: '#/invoice/', estimates: '#/estimate/', tickets: '#/ticket/', comp: '#/job/' }[a.coll] ? { jobs: '#/job/', invoices: '#/invoice/', estimates: '#/estimate/', tickets: '#/ticket/', comp: '#/job/' }[a.coll] + a.record_id : a.coll === 'pos' || a.coll === 'bills' ? '#/purchasing' : '#/settings');
const auditRow = a => `<tr><td class="small">${new Date(a.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</td><td class="small">${esc(a.email || 'system')}<div class="muted">${esc(ROLE_LABEL[a.role] || a.role || 'automation')}</div></td><td class="small"><a href="${auditHref(a)}">${esc(AUDIT_COLL[a.coll] || a.coll)} ${esc(a.label || '')}</a></td><td class="small b">${esc(a.field)}</td><td class="small">${a.old_value != null ? `<span class="muted" style="text-decoration:line-through">${esc(String(a.old_value).slice(0, 120))}</span> → ` : ''}${esc(String(a.new_value ?? '').slice(0, 160))}</td></tr>`;
ROUTES.audit = () => head('Audit log', 'Recorded by the server: who changed stages, statuses, costs, payments, approvals, rates and commissions') + `<div class="tabs">${[['', 'All'], ...Object.entries(AUDIT_COLL)].map(([k, v]) => `<button data-act="filt" data-f="auc" data-v="${k}" class="${(state.filters.auc || '') === k ? 'on' : ''}">${v}</button>`).join('')}</div><div class="card"><div class="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>Record</th><th>Field</th><th>Change</th></tr></thead><tbody id="auditBody"><tr><td colspan="5" class="empty">${cloud.on ? 'Loading…' : 'The audit log is kept by the server — sign in to the cloud workspace to see it.'}</td></tr></tbody></table></div></div>`;
ROUTES['audit:after'] = async () => {
  if (!cloud.on) return;
  let q = cloud.sb.from('opsboss_audit').select('*').order('at', { ascending: false }).limit(400);
  if (state.filters.auc) q = q.eq('coll', state.filters.auc);
  const { data, error } = await q; const b = $('#auditBody'); if (!b) return;
  b.innerHTML = error ? `<tr><td colspan="5" class="empty">${esc(error.message)}</td></tr>` : (data || []).map(auditRow).join('') || '<tr><td colspan="5" class="empty">No changes recorded yet.</td></tr>';
};
ROUTES['job:after'] = async id => {
  const box = $('#srvAudit'); if (!box || !cloud.on || !['owner', 'admin', 'finance'].includes(cloud.role)) return;
  const { data } = await cloud.sb.from('opsboss_audit').select('*').in('coll', ['jobs', 'comp']).eq('record_id', id).order('at', { ascending: false }).limit(100);
  if ($('#srvAudit')) $('#srvAudit').innerHTML = `<div class="card mt"><div class="card-h"><h3>Server audit</h3><span class="small muted">recorded by the database, cannot be edited</span></div><div class="table-wrap"><table><tbody>${(data || []).map(auditRow).join('') || '<tr><td class="empty">No changes recorded yet.</td></tr>'}</tbody></table></div></div>`;
};
const canEditSettings = () => !cloud.on || ['owner', 'admin', 'finance'].includes(cloud.role);
ROUTES['settings:after'] = async () => {
  hubspotStatus(); gcalStatus(); keysLoad(); planReturn();
  { const q = new URLSearchParams(location.hash.split('?')[1] || ''); if (q.get('gcal')) { const okc = q.get('gcal') === 'connected'; toast(okc ? 'Google Calendar connected ✓ — copying your projects' : 'Google Calendar: ' + q.get('gcal')); history.replaceState(null, '', location.pathname + location.search + '#/settings'); if (okc) { gcalState = null; gcalSoon(500); setTimeout(() => gcalStatus(true), 6000); } } }
  if (!canEditSettings()) { $$('#view [data-act-input]').forEach(el => { if (el.dataset.actInput !== 'memberRole') el.disabled = true; }); const h = $('#view .page-head'); if (h && !$('#roNote')) h.insertAdjacentHTML('afterend', `<div class="auth-msg mb" id="roNote">Settings are read-only for your role (${esc(ROLE_LABEL[cloud.role] || cloud.role)}). Owner, admin and finance can change them.</div>`); }
  const box = $('#acl'); if (!box) return;
  if (cloud.aclAt && Date.now() - cloud.aclAt < 15000 && cloud.aclHtml && !cloud.aclForce) { box.innerHTML = cloud.aclHtml; const f0 = $('#inviteForm'); if (f0) f0.onsubmit = async ev => { ev.preventDefault(); await inviteLinkModal(f0.email.value.trim().toLowerCase(), f0.role.value, f0.name.value.trim()); }; return; }
  cloud.aclForce = false; cloud.aclAt = Date.now();
  const [{ data: mem, error: e1 }, inv] = await Promise.all([cloud.sb.from('opsboss_members').select('*').order('created_at'), canAdmin() ? cloud.sb.from('opsboss_invites').select('*').order('created_at') : Promise.resolve({ data: [] })]);
  if (!$('#acl')) return;
  if (e1) { cloud.aclAt = 0; box.innerHTML = `<div class="auth-msg bad">${esc(e1.message)}</div>`; return; }
  const roles = Object.entries(ROLE_LABEL).filter(([k]) => k !== 'owner' || cloud.role === 'owner');
  box.innerHTML = `${mem.map(m => `<div class="list-item"><span class="avatar" style="background:#6366f1">${initials(m.name || m.email)}</span><div style="flex:1;min-width:0"><div class="b">${esc(m.name || '')}</div><div class="small muted">${esc(m.email)}</div></div>${canAdmin() && m.user_id !== cloud.user.id && (m.role !== 'owner' || cloud.role === 'owner') ? `<select class="inp" style="width:auto;padding:5px 8px" data-act-input="memberRole" data-id="${m.user_id}">${roles.map(([k, v]) => `<option value="${k}" ${m.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn ghost sm danger" data-act="removeMember" data-id="${m.user_id}" title="Remove access">✕</button>` : `<span class="pill">${ROLE_LABEL[m.role]}</span>`}</div>`).join('')}
  ${canAdmin() ? `${(inv.data || []).map(i => `<div class="list-item"><span class="pill warn">Invited</span><div style="flex:1;min-width:0" class="small">${esc(i.name ? i.name + ' · ' : '')}${esc(i.email)} · ${ROLE_LABEL[i.role]}${i.expires_at && new Date(i.expires_at) < new Date() ? ' · <span class="down">link expired</span>' : ''}</div><button class="btn sm" data-act="inviteLink" data-email="${esc(i.email)}" data-role="${esc(i.role)}" data-name="${esc(i.name || '')}">✉ Resend invite</button><button class="btn ghost sm danger" data-act="removeInvite" data-email="${esc(i.email)}">✕</button></div>`).join('')}
  <form class="row mt" id="inviteForm"><input class="inp" name="name" placeholder="Name" style="flex:1;min-width:140px"><input class="inp" type="email" name="email" required placeholder="email@company.com" style="flex:1;min-width:180px"><select class="inp" name="role" style="width:auto">${roles.map(([k, v]) => `<option value="${k}" ${k === 'office' ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn primary">Invite</button></form>
  <p class="small muted">You’ll get a personal invite link to send by text or email. They open it, choose a password and they’re in — no email verification. Links expire in 14 days.</p>` : ''}`;
  cloud.aclHtml = box.innerHTML;
  const f = $('#inviteForm');
  if (f) f.onsubmit = async ev => { ev.preventDefault(); await inviteLinkModal(f.email.value.trim().toLowerCase(), f.role.value, f.name.value.trim()); };
};
ROUTES.settings = () => {
  const s = db.settings;
  const f = (k, l, type = 'text', step) => `<label class="f">${l}<input class="inp" type="${type}" ${step ? `step="${step}"` : ''} data-act-input="setting" data-k="${k}" value="${esc(s[k])}"></label>`;
  return head('Settings', 'Company info, tax, financing and backups') + `
  <div class="grid g2">
    <div class="card"><div class="card-h"><h3>Company</h3>${cloud.on && cloud.company && !cloud.company.home ? '<span class="pill brand">Your Tasquill workspace</span>' : ''}</div><div class="card-b form">
      <div class="qb-ph full"><div class="th">${/^https:\/\//.test(s.logo || '') ? `<img src="${esc(s.logo)}" alt="">` : '<span>No logo</span>'}</div><div class="bd"><b>Logo</b><span class="small muted">Shown in the customer portal, proposals and emails. PNG with a transparent background works best.</span><div class="row">${canAdmin() || !cloud.on ? upBtn('company.logo') : ''}${s.logo && canAdmin() ? '<button class="btn sm ghost" data-act="coLogoDel">Remove</button>' : ''}</div></div></div>
      ${f('company', 'Business name')}${f('license', 'Licenses')}${f('phone', 'Phone')}${f('email', 'Email', 'email')}${f('website', 'Website')}<label class="f">Brand color<input class="inp" type="color" data-act-input="setting" data-k="brandColor" value="${esc(/^#[0-9a-f]{6}$/i.test(s.brandColor || '') ? s.brandColor : '#4f46e5')}"></label><div class="full">${f('address', 'Address')}</div><label class="f full">Terms on documents<textarea class="inp" data-act-input="setting" data-k="terms">${esc(s.terms)}</textarea></label></div></div>
    <div>
      ${planCard()}
      <div class="card mb"><div class="card-h"><h3>Customer portal & online payments</h3></div><div class="card-b">
        <label class="check"><input type="checkbox" data-act-input="settingBool" data-k="paymentsEnabled" ${s.paymentsEnabled ? 'checked' : ''}><span><b>Accept card / ACH payments (Stripe)</b> in the portal</span></label>
        <p class="small muted">Needs your Stripe keys (below, in <b>Integration keys</b>). When off, customers can still view, sign and approve; they just won’t see the Pay button.</p>
        <label class="f">Other payment methods (shown in the portal)<textarea class="inp" data-act-input="setting" data-k="payInstructions" placeholder="e.g. Zelle: payments@yourcompany.com · Checks payable to ${esc(s.company || 'your company')}">${esc(s.payInstructions || '')}</textarea></label>
      </div></div>
      <div class="card mb"><div class="card-h"><h3>📷 Required photos</h3></div><div class="card-b"><p class="small muted">One photo per line. Start a line with <code>?</code> to make it optional. Jobs can’t be completed until every required photo is taken. Adjust to your financier’s checklist (PPA / lease / loan).</p>
        ${['survey', 'solar', 'hvac', 'roofing'].map(k => `<label class="f mt">${PHOTO_PACKS[k]}<textarea class="inp" style="min-height:${k === 'roofing' ? 70 : 150}px;font-size:12.5px" data-act-input="photoReqs" data-k="${k}" ${canAdmin() ? '' : 'disabled'} placeholder="${k === 'roofing' ? 'No checklist yet — add lines to enable one' : ''}">${esc(((db.settings.photoReqs && db.settings.photoReqs[k]) || PHOTO_DEFAULTS[k] || []).join('\n'))}</textarea></label>`).join('')}
      </div></div>
      <div class="card"><div class="card-h"><h3>Tax & financing</h3></div><div class="card-b form">${f('taxRate', 'Sales tax (%)', 'number', '0.01')}${f('apr', 'Financing APR (%)', 'number', '0.01')}${f('term', 'Term (months)', 'number')}</div></div>
      ${cloud.on ? `<div class="card mt"><div class="card-h"><h3>HighLevel (SMS, email & calls)</h3><span class="pill ${ghlOn() ? 'ok' : ''}">${ghlOn() ? 'Connected' : 'Not connected'}</span></div><div class="card-b">
        ${canAdmin() ? `<div class="form" style="grid-template-columns:1fr 1fr"><label class="f">Private Integration token ${cloud.ghl && cloud.ghl.tokenHint ? `<span class="muted">(saved ${esc(cloud.ghl.tokenHint)})</span>` : ''}<input class="inp" id="ghlToken" type="password" autocomplete="off" placeholder="${cloud.ghl && cloud.ghl.tokenHint ? 'Leave blank to keep the current token' : 'pit-…'}"></label><label class="f">Location ID<input class="inp" id="ghlLoc" value="${esc((cloud.ghl && cloud.ghl.locationId) || '')}"></label></div>
        <label class="check mt"><input type="checkbox" id="ghlAuto" ${cloud.ghl && cloud.ghl.autoSend ? 'checked' : ''}><span><b>Send workflow messages automatically</b> through HighLevel (otherwise they wait in Tasks for one-click sending)</span></label>
        <div class="row mt"><button class="btn primary" data-act="ghlSave">Save</button>${ghlOn() ? '<button class="btn" data-act="ghlTest">Test connection</button>' : ''}</div>
        <p class="small muted">The token is write-only: it’s stored on the server and never shown again.</p>
        ${cloud.ghl && cloud.ghl.webhookKey ? `<details class="mt"><summary class="b small">Webhook URLs for HighLevel workflows</summary><p class="small muted">In HighLevel, add a <b>Webhook</b> action (method POST) to a workflow and paste the URL for that event:</p>${[['lead', 'New lead → Marketing Leads · Warm Leads (trigger: Contact Created / Form Submitted)'], ['reply', 'Customer replied → task to reply (trigger: Customer Replied)'], ['call', 'Call logged → activity, task if missed (trigger: Call Status)']].map(([ev, label]) => `<label class="f mt">${label}<input class="inp" readonly onclick="this.select()" value="${esc(CFG.url + '/functions/v1/opsboss-ghl-webhook?event=' + ev + '&key=' + cloud.ghl.webhookKey)}"></label>`).join('')}<p class="small muted mt">Optional: add <code>&division=solar</code>, <code>roofing</code> or <code>hvac</code> to the lead URL so leads land in the right division.</p></details>` : ''}`
        : `<p class="small muted">${ghlOn() ? 'Messages and calls sync with HighLevel.' : 'Ask an admin to connect HighLevel.'}</p>`}
      </div></div>` : ''}
      ${cloud.on && canAdmin() ? '<div class="card mt"><div class="card-h"><h3>🔑 Integration keys</h3></div><div class="card-b" id="keysBox"><span class="muted small">Loading…</span></div></div>' : ''}
      ${p3SettingsCards()}${p4SettingsCard()}${gcalCard()}${aiSettingsCard()}${hubspotSettingsCard()}
      <div class="card mt"><div class="card-h"><h3>Data & backup</h3></div><div class="card-b"><p class="small muted">${cloud.on ? 'Data is stored in Supabase and shared live with your team. Export a backup from time to time.' : 'Local mode: data is stored only in this browser. Export backups often.'}</p><div class="row"><button class="btn" data-act="exportJson">⇩ Export backup (JSON)</button>${canAdmin() ? `<label class="btn">⇧ Import backup<input type="file" accept="application/json" hidden data-act-input="importJson"></label><button class="btn danger" data-act="resetDemo">Reset demo data</button><button class="btn danger" data-act="wipe">Start blank</button>` : ''}</div></div></div>
      ${cloud.on ? `<div class="card mt"><div class="card-h"><h3>Team & access</h3><span class="pill brand">Your role: ${ROLE_LABEL[cloud.role] || cloud.role}</span></div><div class="card-b" id="acl"><span class="muted small">Loading…</span></div></div>` : ''}
    </div>
  </div>`;
};

/* ───────────── WORKFLOWS (automatizaciones) ───────────── */
const WF_TRIGGERS = {
  'lead.created': { label: 'A lead is created', kind: 'lead', group: 'Sales' },
  'lead.stage': { label: 'A lead changes stage', kind: 'lead', group: 'Sales', param: 'stage' },
  'customer.created': { label: 'A customer is created', kind: 'customer', group: 'Sales' },
  'estimate.sent': { label: 'An estimate is sent', kind: 'estimate', group: 'Sales' },
  'estimate.approved': { label: 'An estimate is approved', kind: 'estimate', group: 'Sales' },
  'estimate.declined': { label: 'An estimate is declined', kind: 'estimate', group: 'Sales' },
  'job.created': { label: 'A job is created', kind: 'job', group: 'Operations' },
  'job.status': { label: 'A job changes status', kind: 'job', group: 'Operations', param: 'status' },
  'invoice.sent': { label: 'An invoice is sent', kind: 'invoice', group: 'Billing' },
  'payment.received': { label: 'A payment is recorded', kind: 'invoice', group: 'Billing' },
  'invoice.paid': { label: 'An invoice is paid in full', kind: 'invoice', group: 'Billing' },
  'time.estimate_no_reply': { label: 'Estimate sent with no reply for N days', kind: 'estimate', group: 'Time-based', timer: true },
  'time.lead_stale': { label: 'Lead stuck in the same stage for N days', kind: 'lead', group: 'Time-based', timer: true },
  'time.invoice_overdue': { label: 'Invoice overdue by N days', kind: 'invoice', group: 'Time-based', timer: true },
  'time.job_completed_ago': { label: 'N days after a job is completed', kind: 'job', group: 'Time-based', timer: true },
  'time.plan_visit_due': { label: 'Membership visit due in N days', kind: 'plan', group: 'Time-based', timer: true },
};
const WF_ACTIONS = {
  task: 'Create task', message: 'Prepare SMS / email to customer', move_lead: 'Move lead to a stage', invoice_job: 'Create invoice from job',
  assign_tech: 'Assign technician to job', tag: 'Tag the customer', note: 'Log a note in activity', notify: 'Show on-screen notice',
};
const WF_VARS = ['{{customer}}', '{{first_name}}', '{{phone}}', '{{title}}', '{{number}}', '{{amount}}', '{{balance}}', '{{division}}', '{{company}}', '{{company_phone}}'];
const wfTemplates = () => [
  { name: 'Speed to lead', trigger: { type: 'lead.created' }, cond: {}, actions: [{ type: 'task', title: 'Call {{customer}} — {{title}}', days: 0 }, { type: 'message', channel: 'sms', body: 'Hi {{first_name}}, thanks for reaching out to {{company}}! We’ll call you today about your {{division}} project.' }] },
  { name: 'Estimate follow-up', trigger: { type: 'time.estimate_no_reply', days: 3 }, cond: {}, actions: [{ type: 'task', title: 'Follow up on estimate {{number}} for {{customer}} ({{amount}})', days: 0 }, { type: 'message', channel: 'sms', body: 'Hi {{first_name}}, did you get a chance to review estimate {{number}} from {{company}}? Happy to answer any questions or walk you through financing options.' }] },
  { name: 'Solar project kickoff', trigger: { type: 'estimate.approved' }, cond: { division: 'solar' }, actions: [{ type: 'task', title: 'Schedule site survey — {{customer}}', days: 1 }, { type: 'task', title: 'Design and permit package — {{customer}}', days: 3 }, { type: 'task', title: 'Submit interconnection application — {{customer}}', days: 5 }, { type: 'message', channel: 'email', body: 'Hi {{first_name}}, welcome to {{company}}! Your solar project is approved. We’ll reach out within 48 hours to schedule your site visit.' }] },
  { name: 'Roofing project kickoff', trigger: { type: 'estimate.approved' }, cond: { division: 'roofing' }, actions: [{ type: 'task', title: 'Apply for roofing permit — {{customer}}', days: 1 }, { type: 'task', title: 'Order materials and dumpster — {{customer}}', days: 2 }] },
  { name: 'Job completed → invoice + review', trigger: { type: 'job.status', status: 'completed' }, cond: {}, actions: [{ type: 'invoice_job' }, { type: 'message', channel: 'sms', body: 'Thanks {{first_name}} for choosing {{company}}! If you’re happy with the work, would you leave us a Google review? It means a lot to us.' }] },
  { name: 'Overdue invoice collections', trigger: { type: 'time.invoice_overdue', days: 1 }, cond: {}, actions: [{ type: 'message', channel: 'sms', body: 'Hi {{first_name}}, friendly reminder that invoice {{number}} from {{company}} has a balance of {{balance}}. You can reach us at {{company_phone}}. Thank you!' }, { type: 'task', title: 'Collections call for {{number}} ({{balance}}) — {{customer}}', days: 2 }] },
  { name: 'Schedule membership visits', trigger: { type: 'time.plan_visit_due', days: 7 }, cond: {}, actions: [{ type: 'task', title: 'Schedule membership visit — {{customer}}', days: 0 }] },
  { name: 'Stale lead alert', trigger: { type: 'time.lead_stale', days: 5 }, cond: {}, actions: [{ type: 'task', title: 'Revive stale lead: {{title}} ({{customer}})', days: 0 }, { type: 'notify', text: 'Stale lead: {{title}} for {{customer}}' }] },
];
// Nombres de las plantillas anteriores (en español), para migrarlas a inglés
const WF_TEMPLATE_ES = ['Responder rápido a nuevos leads', 'Seguimiento de estimados sin respuesta', 'Arranque de proyecto solar', 'Arranque de proyecto de techo', 'Trabajo completado → factura y reseña', 'Cobranza de facturas vencidas', 'Agendar visitas de membresía', 'Alerta de leads estancados'];
const wfFromTemplate = (t, active = true) => ({ id: uid(), ...JSON.parse(JSON.stringify(t)), active, activatedAt: iso(new Date()), createdAt: iso(new Date()), runs: 0, lastRun: null });

function wfInfo(kind, rec) {
  const c = kind === 'customer' ? rec : cust(rec.customerId);
  const value = kind === 'lead' ? num(rec.value) : kind === 'estimate' ? (rec.status === 'approved' ? estTotal(rec) : estMax(rec)) : kind === 'job' ? totalOf(rec.items) : kind === 'invoice' ? invTotal(rec) : kind === 'plan' ? num(rec.price) : custLTV(rec.id);
  return { c, value, division: rec.division || null, balance: kind === 'invoice' ? invBal(rec) : 0 };
}
function wfFill(tpl, kind, rec) {
  const { c, value, division, balance } = wfInfo(kind, rec), s = db.settings;
  const vars = { customer: c.name, first_name: String(c.name || '').split(' ')[0], phone: c.phone, email: c.email, title: rec.title || rec.name || '', number: rec.number || '', amount: money(value), balance: money2(balance), division: division ? DIV[division].name : '', company: s.company, company_phone: s.phone };
  // alias en español para workflows antiguos
  Object.assign(vars, { cliente: vars.customer, nombre: vars.first_name, telefono: vars.phone, titulo: vars.title, numero: vars.number, monto: vars.amount, saldo: vars.balance, empresa: vars.company, telefono_empresa: vars.company_phone });
  return String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => vars[k] ?? m);
}
function wfMatches(wf, kind, rec, extra) {
  const t = wf.trigger, k = wf.cond || {}, info = wfInfo(kind, rec);
  if (t.stage && t.stage !== 'any' && extra.to !== t.stage) return false;
  if (t.status && t.status !== 'any' && extra.to !== t.status) return false;
  if (k.division && k.division !== 'any' && info.division !== k.division) return false;
  if (num(k.minValue) && info.value < num(k.minValue)) return false;
  if (k.source && k.source !== 'any' && srcEN(rec.source || info.c.source) !== srcEN(k.source)) return false;
  return true;
}
let wfDepth = 0;
// Ejecuta una acción de workflow sobre un registro (la usa el motor de inscripciones).
function wfAction(a, wf, kind, rec) {
  const now = new Date(), c = wfInfo(kind, rec).c, link = { kind, id: rec.id };
  {
    if (a.type === 'task') db.tasks.unshift({ id: uid(), title: wfFill(a.title, kind, rec), due: ymd(addDays(now, num(a.days))), assignee: a.tech || (kind === 'job' ? rec.techIds[0] || '' : ''), done: false, customerId: c.id, link, wf: wf.name, createdAt: iso(now) });
    if (a.type === 'message') {
      const t = { id: uid(), type: 'message', channel: a.channel || 'sms', body: wfFill(a.body, kind, rec), title: `${a.channel === 'email' ? 'Send email' : 'Send SMS'} to ${c.name}`, due: ymd(addDays(now, num(a.days))), assignee: '', done: false, customerId: c.id, link, wf: wf.name, createdAt: iso(now) };
      db.tasks.unshift(t);
      // Envío automático por HighLevel: solo mensajes para hoy, si está activado en Settings.
      if (ghlOn() && cloud.ghl.autoSend && !num(a.days) && c.id) {
        const ch = t.channel === 'email' ? 'email' : 'sms';
        if (!db.settings.outboundLive) runLog('wf.message', `${wf.name}: ${ch.toUpperCase()} to ${c.name} prepared as a task (test mode — not sent)`, { status: 'test', retry: { taskId: t.id } });
        else if (c.consent && c.consent[ch] === false) runLog('wf.message', `${wf.name}: ${c.name} opted out of ${ch.toUpperCase()} — not sent`, { status: 'blocked' });
        else { const r = runLog('wf.message', `${wf.name}: ${ch.toUpperCase()} to ${c.name}`, { system: 'HighLevel', retry: { taskId: t.id } }); ghlSend(c, t.channel === 'email' ? 'Email' : 'SMS', t.body, db.settings.company).then(() => { t.done = true; t.doneAt = iso(new Date()); t.sentVia = 'highlevel'; save(); remoteRender(); }).catch(e => { r.status = 'error'; r.detail += ' · ' + e.message; save(); toast('HighLevel auto-send failed: ' + e.message); }); }
      }
    }
    if (a.type === 'move_lead' && a.stage) {
      const lead = kind === 'lead' ? rec : db.leads.find(l => l.customerId === c.id && (!rec.division || l.division === rec.division) && !CLOSED.includes(l.stage));
      if (lead && lead.stage !== a.stage) { lead.stage = a.stage; lead.stageAt = iso(now); emit('lead.stage', 'lead', lead, { to: a.stage }); }
    }
    if (a.type === 'invoice_job' && kind === 'job' && !rec.invoiceId) invoiceFromJob(rec);
    if (a.type === 'assign_tech' && kind === 'job' && a.tech && !rec.techIds.includes(a.tech)) rec.techIds.push(a.tech);
    if (a.type === 'tag' && a.tag && c.id) { c.tags = c.tags || []; if (!c.tags.includes(a.tag)) c.tags.push(a.tag); }
    if (a.type === 'note') log(wfFill(a.text, kind, rec));
    if (a.type === 'notify') toast('⚡ ' + wfFill(a.text, kind, rec));
  }
}
// Dispara los workflows de un evento. Devuelve cuántos se ejecutaron.
function emit(event, kind, rec, extra = {}) {
  if (!db.workflows || wfDepth > 3) return 0;
  let n = 0; wfDepth++;
  try { for (const wf of db.workflows) if (wf.active && wf.trigger.type === event && wfMatches(wf, kind, rec, extra) && wfFiltersOk(wf, kind, rec)) { const key = `wf:${wf.id}:${event}:${rec.id}:${extra.to || ''}`; if (recentRun(key)) continue; if (wfEnroll(wf, kind, rec, key)) n++; } } catch (e) { console.error('workflow', e); }
  finally { wfDepth--; }
  if (n && wfDepth === 0) { save(); toast(`⚡ ${n} workflow${n > 1 ? 's' : ''} started`); }
  return n;
}
// Disparadores por tiempo: se revisan al abrir la app y cada 5 minutos.
function wfTimers() {
  if (!db || !db.workflows) return;
  const now = Date.now(); let n = 0;
  for (const wf of db.workflows) {
    const T = WF_TRIGGERS[wf.trigger.type]; if (!wf.active || !T || !T.timer || T.criteria) continue;
    const days = num(wf.trigger.days) * DAY, since = new Date(wf.activatedAt || wf.createdAt).getTime() - DAY;
    let cands = [];
    if (wf.trigger.type === 'time.estimate_no_reply') cands = db.estimates.filter(e => e.status === 'sent').map(e => [e, new Date(e.sentAt || e.createdAt).getTime() + days, 'x']);
    if (wf.trigger.type === 'time.lead_stale') cands = db.leads.filter(l => !CLOSED.includes(l.stage)).map(l => [l, new Date(l.stageAt || l.createdAt).getTime() + days, l.stage]);
    if (wf.trigger.type === 'time.invoice_overdue') cands = db.invoices.filter(i => invStatus(i) === 'overdue' && !i.disputed).map(i => [i, parseLocal(i.due).getTime() + days, i.due]);
    if (wf.trigger.type === 'time.job_completed_ago') cands = db.jobs.filter(j => j.status === 'completed').map(j => [j, new Date(j.completedAt || j.start || j.createdAt).getTime() + days, 'x']);
    if (wf.trigger.type === 'time.plan_visit_due') cands = db.plans.filter(p => p.status === 'active').map(p => [p, parseLocal(p.nextVisit).getTime() - days, p.nextVisit]);
    for (const [rec, at, ver] of cands) {
      if (at > now || at < since) continue;
      const key = wf.id + ':' + ver; rec._wf = rec._wf || {};
      if (rec._wf[key]) continue;
      if (!wfMatches(wf, T.kind, rec, {}) || !wfFiltersOk(wf, T.kind, rec)) continue;
      rec._wf[key] = iso(new Date()); if (wfEnroll(wf, T.kind, rec, 'wf:' + key + ':' + rec.id)) n++;
    }
  }
  n += wfCriteriaScan();
  if (n) { save(); toast(`⚡ ${n} scheduled automation${n > 1 ? 's' : ''} started`); if (!$('#modalRoot').children.length) render(); }
  wfTick();
}
function invoiceFromJob(j) {
  const est = j.estimateId && byId('estimates', j.estimateId);
  const deps = est ? db.invoices.filter(i => i.status !== 'void' && (i.estimateId === est.id || (i.customerId === j.customerId && i.items.some(it => it.name.includes(est.number))))) : [];
  const items = j.items.map(x => ({ ...x, id: uid() }));
  ((j.fin && j.fin.changeOrders) || []).filter(c => c.status === 'approved' && !c.invoicedIn).forEach(c => { items.push({ id: uid(), name: `${c.number}: ${c.desc}`, qty: 1, price: num(c.price), cost: num(c.cost) }); c.invoicedIn = 'pending'; });
  deps.forEach(d => items.push({ id: uid(), name: `Less deposit (${d.number})`, qty: 1, price: -subtotal(d.items), cost: 0 }));
  const inv = createInvoice({ customerId: j.customerId, jobId: j.id, division: j.division, items }); j.invoiceId = inv.id; ((j.fin && j.fin.changeOrders) || []).forEach(c => { if (c.invoicedIn === 'pending') c.invoicedIn = inv.id; }); if (j.history) hist(j, `Invoice ${inv.number} created — ${money2(subtotal(items))}`); return inv;
}
const wfTriggerText = t => { const T = WF_TRIGGERS[t.type]; if (!T) return t.type; let s = T.label.replace('N days', `${num(t.days)} day${num(t.days) === 1 ? '' : 's'}`); if (t.stage && t.stage !== 'any') s += ` → ${stageName(t.stage)}`; if (t.status && t.status !== 'any') s += ` → ${JOB_ST[t.status]?.[0]}`; return s; };
const wfCondText = k => { const p = []; if (k.division && k.division !== 'any') p.push('Division ' + DIV[k.division].name); if (num(k.minValue)) p.push('Amount ≥ ' + money(k.minValue)); if (k.source && k.source !== 'any') p.push('Source ' + srcEN(k.source)); return p.join(' · ') || 'Always'; };
const wfActionText = a => a.type === 'task' ? `Task: "${a.title}"${num(a.days) ? ` (due in ${a.days} d)` : ''}` : a.type === 'message' ? `${a.channel === 'email' ? 'Email' : 'SMS'}: "${String(a.body || '').slice(0, 70)}${String(a.body || '').length > 70 ? '…' : ''}"` : a.type === 'move_lead' ? `Move lead to ${stageName(a.stage) || '—'}` : a.type === 'assign_tech' ? `Assign to ${tech(a.tech)?.name || '—'}` : a.type === 'tag' ? `Tag "${a.tag}"` : a.type === 'note' || a.type === 'notify' ? `${WF_ACTIONS[a.type]}: "${a.text}"` : a.type === 'set_field' ? `Set ${a.field || 'field'} = ${a.field === 'lead.stage' ? stageName(a.value) : a.value ?? ''}` : a.type === 'rotate_owner' ? `Rotate owner between ${(a.people || []).map(id => (tech(id) || {}).name).filter(Boolean).join(', ') || '(pick people)'}` : a.type === 'create_lead' ? `Create deal in ${(PIPELINES[a.pipeline] || {}).name || 'pipeline'}: "${a.title || ''}"` : a.type === 'webhook' ? `Webhook → ${a.url || '(no URL)'}` : WF_ACTIONS[a.type] || a.type;

ROUTES.workflows = () => {
  const list = db.workflows || [];
  const unused = wfTemplates().filter(t => !list.some(w => w.name === t.name));
  return head('Workflows', 'Automate your operation: when something happens, Tasquill creates tasks, prepares messages, moves leads or invoices for you.', `<button class="btn primary" data-act="wfNew">＋ New workflow</button>`) + `
  <div class="grid g3">${list.map(w => `<div class="card" style="${w.active ? '' : 'opacity:.6'}"><div class="card-h"><h3>⚡ ${esc(w.name)}</h3><button class="btn sm ${w.active ? 'ok' : ''}" data-act="wfToggle" data-id="${w.id}">${w.active ? '● Active' : '○ Paused'}</button></div><div class="card-b">
    <div class="small muted b">WHEN</div><div class="mb">${esc(wfTriggerText(w.trigger))}</div>
    <div class="small muted b">IF</div><div class="mb">${esc(wfCondText(w.cond || {}))}</div>
    <div class="small muted b">THEN</div><ol style="margin:4px 0 12px;padding-left:18px">${w.actions.map(a => `<li class="small" style="margin-bottom:4px">${esc(wfActionText(a))}</li>`).join('')}</ol>
    <div class="row" style="justify-content:space-between"><span class="small muted">${w.runs || 0} runs${w.lastRun ? ' · last ' + ago(w.lastRun) + (/^\d/.test(ago(w.lastRun)) ? ' ago' : '') : ''}</span><div class="row"><button class="btn sm" data-act="wfEdit" data-id="${w.id}">Edit</button><button class="btn sm" data-act="wfDup" data-id="${w.id}" title="Duplicate">⧉</button><button class="btn sm danger" data-act="wfDel" data-id="${w.id}" title="Delete">✕</button></div></div>
  </div></div>`).join('') || '<div class="card"><div class="empty">No workflows yet. Create one or start from a template.</div></div>'}</div>
  ${unused.length ? `<h3 class="mt" style="margin-top:28px">Templates</h3><div class="grid g3">${unused.map(t => `<div class="card"><div class="card-b"><div class="b">${esc(t.name)}</div><div class="small muted mt">When: ${esc(wfTriggerText(t.trigger))}${t.cond.division ? ' · ' + DIV[t.cond.division].name : ''}</div><div class="small muted">${t.actions.length} actions</div><button class="btn sm primary mt" data-act="wfAddTpl" data-name="${esc(t.name)}">＋ Use template</button></div></div>`).join('')}</div>` : ''}
  <div class="card mt"><div class="card-b small muted">Workflows run inside Tasquill when a teammate takes the action, and time-based ones are checked whenever someone has the app open (every 5 minutes). SMS and emails are prepared in <a href="#/tasks">Tasks</a> so you can send them with one click from your phone or email.</div></div>`;
};
function wfEditor(wf) {
  const isNew = !wf;
  const d = JSON.parse(JSON.stringify(wf || { name: '', trigger: { type: 'lead.created' }, cond: {}, actions: [{ type: 'task', title: 'Call {{customer}}', days: 0 }] }));
  const sel = (f, opts, val, extra = '') => `<select class="inp" data-f="${f}" ${extra}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const techOpts = [['', '— None —'], ...db.techs.map(t => [t.id, t.name])];
  const draw = () => {
    const T = WF_TRIGGERS[d.trigger.type];
    const groups = [...new Set(Object.values(WF_TRIGGERS).map(x => x.group))];
    const trigSel = `<select class="inp" data-f="trigger.type">${groups.map(g => `<optgroup label="${g}">${Object.entries(WF_TRIGGERS).filter(([, v]) => v.group === g).map(([k, v]) => `<option value="${k}" ${k === d.trigger.type ? 'selected' : ''}>${v.label}</option>`).join('')}</optgroup>`).join('')}</select>`;
    const act = (a, i) => {
      let p = '';
      if (a.type === 'task') p = `<label class="f full">Task title<input class="inp" data-a="${i}" data-f="title" value="${esc(a.title || '')}"></label><label class="f">Due in (days)<input class="inp" type="number" min="0" data-a="${i}" data-f="days" value="${num(a.days)}"></label><label class="f">Assign to${sel('tech', techOpts, a.tech, `data-a="${i}"`)}</label>`;
      if (a.type === 'message') p = `<label class="f">Channel${sel('channel', [['sms', 'SMS'], ['email', 'Email']], a.channel, `data-a="${i}"`)}</label><label class="f">Send in (days)<input class="inp" type="number" min="0" data-a="${i}" data-f="days" value="${num(a.days)}"></label><label class="f full">Message<textarea class="inp" data-a="${i}" data-f="body">${esc(a.body || '')}</textarea></label>`;
      if (a.type === 'move_lead') p = `<label class="f">Stage${sel('stage', ALL_STAGES, a.stage, `data-a="${i}"`)}</label>`;
      if (a.type === 'assign_tech') p = `<label class="f">Technician${sel('tech', techOpts, a.tech, `data-a="${i}"`)}</label><div class="small muted" style="align-self:end">Only applies when the trigger is a job.</div>`;
      if (a.type === 'invoice_job') p = `<div class="small muted full">Creates the invoice from the job’s line items (less deposits). Only applies when the trigger is a job.</div>`;
      if (a.type === 'tag') p = `<label class="f">Tag<input class="inp" data-a="${i}" data-f="tag" value="${esc(a.tag || '')}" placeholder="e.g. VIP, Warranty, Insurance"></label>`;
      if (a.type === 'note' || a.type === 'notify') p = `<label class="f full">Text<input class="inp" data-a="${i}" data-f="text" value="${esc(a.text || '')}"></label>`;
      return `<div class="card mb" style="box-shadow:none"><div class="card-h" style="padding:10px 14px"><div class="row"><span class="pill brand">${i + 1}</span>${sel('type', Object.entries(WF_ACTIONS), a.type, `data-a="${i}" style="width:auto"`)}</div><button class="btn ghost sm danger" data-wfdel="${i}" title="Remove action">✕</button></div><div class="card-b form" style="padding:12px 14px">${p}</div></div>`;
    };
    $('#wfEd').innerHTML = `
      <label class="f">Workflow name<input class="inp" data-f="name" value="${esc(d.name)}" placeholder="e.g. Estimate follow-up"></label>
      <h4 style="margin:18px 0 8px">1. When…</h4>
      <div class="form"><label class="f ${T.param || T.timer ? '' : 'full'}">Trigger${trigSel}</label>
      ${T.param === 'stage' ? `<label class="f">New stage${sel('trigger.stage', [['any', 'Any'], ...ALL_STAGES], d.trigger.stage || 'any')}</label>` : ''}
      ${T.param === 'status' ? `<label class="f">New status${sel('trigger.status', [['any', 'Any'], ...Object.entries(JOB_ST).map(([k, v]) => [k, v[0]])], d.trigger.status || 'any')}</label>` : ''}
      ${T.timer ? `<label class="f">Number of days (N)<input class="inp" type="number" min="0" data-f="trigger.days" value="${num(d.trigger.days)}"></label>` : ''}</div>
      <h4 style="margin:18px 0 8px">2. Only if… <span class="small muted" style="font-weight:400">(optional)</span></h4>
      <div class="form" style="grid-template-columns:repeat(3,minmax(0,1fr))"><label class="f">Division${sel('cond.division', [['any', 'Any'], ...divOptions()], d.cond.division || 'any')}</label><label class="f">Minimum amount ($)<input class="inp" type="number" min="0" data-f="cond.minValue" value="${num(d.cond.minValue) || ''}" placeholder="0"></label><label class="f">Lead source${sel('cond.source', [['any', 'Any'], ...SOURCES.map(x => [x, x])], d.cond.source ? srcEN(d.cond.source) : 'any')}</label></div>
      <h4 style="margin:18px 0 8px">3. Then…</h4>
      ${d.actions.map(act).join('')}
      <button class="btn sm" id="wfAddAct">＋ Add action</button>
      <p class="small muted mt">Variables you can use in text: ${WF_VARS.map(v => `<code>${v}</code>`).join(' ')}</p>`;
  };
  const m = modal({
    title: isNew ? 'New workflow' : 'Edit workflow', wide: true, body: '<div id="wfEd"></div>',
    foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="wfSave">Save workflow</button>`,
    onMount(bg) {
      const ed = () => $('#wfEd', bg);
      const setVal = el => {
        const v = el.type === 'number' ? num(el.value) : el.value;
        if (el.dataset.a !== undefined) { const a = d.actions[+el.dataset.a]; if (el.dataset.f === 'type') { d.actions[+el.dataset.a] = { type: v, ...(v === 'task' ? { title: '', days: 0 } : v === 'message' ? { channel: 'sms', body: '' } : v === 'move_lead' ? { stage: 'contacted' } : {}) }; draw(); return; } a[el.dataset.f] = v; return; }
        const [o, k] = el.dataset.f.split('.');
        if (k) { d[o][k] = v; if (el.dataset.f === 'trigger.type') { d.trigger = { type: v, ...(WF_TRIGGERS[v].timer ? { days: 3 } : {}) }; draw(); } } else d[o] = v;
      };
      bg.addEventListener('input', e => { const el = e.target.closest('[data-f]'); if (el && el.tagName !== 'SELECT') setVal(el); });
      bg.addEventListener('change', e => { const el = e.target.closest('[data-f]'); if (el && el.tagName === 'SELECT') setVal(el); });
      bg.addEventListener('click', e => {
        if (e.target.closest('#wfAddAct')) { d.actions.push({ type: 'task', title: '', days: 0 }); draw(); }
        const del = e.target.closest('[data-wfdel]'); if (del) { d.actions.splice(+del.dataset.wfdel, 1); draw(); }
      });
      $('#wfSave', bg).onclick = () => {
        if (!d.name.trim()) { toast('Give the workflow a name'); return; }
        if (!d.actions.length) { toast('Add at least one action'); return; }
        if (isNew) db.workflows.unshift({ ...d, id: uid(), active: true, activatedAt: iso(new Date()), createdAt: iso(new Date()), runs: 0, lastRun: null });
        else Object.assign(wf, d);
        bg.remove(); save(); render(); toast('Workflow saved ✓'); wfTimers();
      };
      draw(); void ed;
    },
  });
  return m;
}

/* ───────────── TAREAS ───────────── */
const taskLink = t => { if (!t.link) return t.customerId ? `<a href="#/customer/${t.customerId}">${esc(cust(t.customerId).name)}</a>` : ''; const r = { lead: ['leads', '#/pipeline'], estimate: ['estimates', '#/estimate/'], job: ['jobs', '#/job/'], invoice: ['invoices', '#/invoice/'], plan: ['plans', '#/plans'], customer: ['customers', '#/customer/'] }[t.link.kind]; if (!r) return ''; const rec = byId(r[0], t.link.id); const href = r[1].endsWith('/') ? r[1] + t.link.id : r[1]; return `<a href="${href}">${esc(rec?.number || rec?.title || rec?.name || cust(t.customerId).name)}</a>${t.customerId && t.link.kind !== 'customer' ? ' · ' + esc(cust(t.customerId).name) : ''}`; };
ROUTES.tasks = () => {
  const who = state.filters.taskWho || 'all', today = ymd(new Date());
  const all = (db.tasks || []).filter(t => who === 'all' || t.assignee === who || (who === 'none' && !t.assignee));
  const open = all.filter(t => !t.done).sort((a, b) => a.due.localeCompare(b.due));
  const groups = [['Overdue', open.filter(t => t.due < today), 'bad'], ['Today', open.filter(t => t.due === today), 'warn'], ['Upcoming', open.filter(t => t.due > today), 'info'], ['Completed', all.filter(t => t.done).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt))).slice(0, 25), 'ok']];
  const row = t => { const c = cust(t.customerId); const tk = tech(t.assignee); return `<div class="list-item" style="align-items:flex-start"><input type="checkbox" style="width:18px;height:18px;margin-top:2px;accent-color:var(--brand)" data-act-input="taskDone" data-id="${t.id}" ${t.done ? 'checked' : ''}><div style="flex:1;min-width:0"><div class="b" style="${t.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${t.type === 'message' ? (t.channel === 'email' ? '@ ' : '✉ ') : ''}${esc(t.title)}</div>${t.type === 'message' ? `<div class="small" style="white-space:pre-wrap;background:var(--panel-2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;margin:6px 0">${esc(t.body)}</div>` : ''}${t.notes ? `<div class="small muted">${esc(t.notes)}</div>` : ''}<div class="small muted">${taskLink(t)} · ${t.due === today ? 'Today' : fDate(parseLocal(t.due))}${t.wf ? ` · <span class="pill brand" style="font-size:11px">⚡ ${esc(t.wf)}</span>` : ''}</div></div>${tk ? avatar(tk) : ''}${t.type === 'message' && !t.done && ghlOn() && c.id ? `<button class="btn sm primary" data-act="taskGhl" data-id="${t.id}">⚡ Send via HighLevel</button>` : ''}${t.type === 'message' && !t.done && !ghlOn() ? (t.channel === 'email' ? `<a class="btn sm primary" data-act="taskSend" data-id="${t.id}" href="mailto:${esc(c.email)}?subject=${encodeURIComponent(db.settings.company)}&body=${encodeURIComponent(t.body)}">@ Send</a>` : `<a class="btn sm primary" data-act="taskSend" data-id="${t.id}" href="sms:${esc(c.phone)}?body=${encodeURIComponent(t.body)}">✉ Send</a>`) : ''}<button class="btn ghost sm danger" data-act="taskDel" data-id="${t.id}" title="Delete">✕</button></div>`; };
  return head('Tasks', `${open.length} open · ${open.filter(t => t.due < today).length} overdue`, `<select class="inp" style="width:auto" data-act-input="taskWho"><option value="all">Whole team</option><option value="none" ${who === 'none' ? 'selected' : ''}>Unassigned</option>${db.techs.map(t => `<option value="${t.id}" ${who === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select><a class="btn" href="#/workflows">⚡ Workflows</a><button class="btn primary" data-act="taskNew">＋ Task</button>`) +
    groups.map(([label, list, cls]) => { const all = state.filters['taskAll' + label], shown = all ? list : list.slice(0, 100); return list.length || label !== 'Completed' ? `<div class="card mb"><div class="card-h"><h3><span class="pill ${cls}">${label}</span> <span class="muted small">${list.length}</span></h3></div><div class="card-b" style="padding-top:4px;padding-bottom:4px">${shown.map(row).join('') || '<div class="muted small" style="padding:10px 0">Nothing here.</div>'}${shown.length < list.length ? `<div style="padding:10px 0"><button class="btn sm" data-act="filt" data-f="taskAll${label}" data-v="1">Show all ${list.length}</button></div>` : ''}</div></div>` : ''; }).join('');
};

/* ───────────── Búsqueda / paleta de comandos ───────────── */
function openPalette() {
  const pages = NAV.filter(n => n[0] !== 'sec').map(n => ({ label: n[2], type: 'Page', go: '#/' + n[0] }));
  const actions = [['New lead', 'newLead'], ['New customer', 'newCustomer'], ['New estimate', 'newEstimate'], ['New job', 'newJob'], ['New invoice', 'newInvoice']].map(([label, act]) => ({ label: '＋ ' + label, type: 'Action', act }));
  const records = () => [
    ...db.customers.map(c => ({ label: c.name, sub: `${c.phone} · ${c.address}, ${c.city}`, type: 'Customer', go: '#/customer/' + c.id, hay: [c.name, c.phone, c.email, c.address, c.city, ...(c.equipment || []).map(e => e.serial), ...(c.properties || []).map(p => p.address)].join(' ') })),
    ...db.jobs.map(j => ({ label: `${j.number} · ${j.title}`, sub: cust(j.customerId).name, type: 'Job', go: '#/job/' + j.id })),
    ...db.estimates.map(e => ({ label: `${e.number} · ${e.title}`, sub: cust(e.customerId).name, type: 'Estimate', go: '#/estimate/' + e.id })),
    ...db.invoices.map(i => ({ label: `${i.number} · ${money(invTotal(i))}`, sub: cust(i.customerId).name, type: 'Invoice', go: '#/invoice/' + i.id })),
  ];
  const m = modal({ title: 'Search', body: `<div class="cmd" style="margin:0;width:100%"><input id="cmdq" placeholder="Type a name, phone, job #, invoice…" autocomplete="off"><div class="cmd-list" id="cmdl"></div></div>` });
  m.el.querySelector('.modal').classList.add('cmd'); m.el.querySelector('.modal-b').style.padding = 0; m.el.querySelector('.modal-h').style.display = 'none';
  let items = [], sel = 0;
  const draw = () => {
    const q = $('#cmdq', m.el).value.trim().toLowerCase();
    items = q ? [...actions, ...pages, ...records()].filter(x => (x.label + ' ' + (x.hay || x.sub || '')).toLowerCase().includes(q)).slice(0, 30) : [...actions, ...pages];
    sel = Math.min(sel, Math.max(0, items.length - 1));
    $('#cmdl', m.el).innerHTML = items.map((x, i) => `<div class="cmd-item ${i === sel ? 'sel' : ''}" data-i="${i}"><div><div>${esc(x.label)}</div>${x.sub ? `<div class="small muted">${esc(x.sub)}</div>` : ''}</div><span class="t">${x.type}</span></div>`).join('') || '<div class="empty">No results</div>';
  };
  const run = x => { if (!x) return; m.close(); if (x.go) location.hash = x.go; else ACT[x.act]({ dataset: {} }); };
  $('#cmdq', m.el).addEventListener('input', () => { sel = 0; draw(); });
  $('#cmdq', m.el).addEventListener('keydown', e => { if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); } if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); } if (e.key === 'Enter') run(items[sel]); if (e.key === 'Escape') m.close(); });
  $('#cmdl', m.el).addEventListener('click', e => { const it = e.target.closest('[data-i]'); if (it) run(items[+it.dataset.i]); });
  draw();
}

/* ───────────── Acciones ───────────── */
const byId = (arr, id) => db[arr].find(x => x.id === id);
const ACT = {
  wk: el => { const n = +el.dataset.n; state.week = n === 0 ? weekStart(new Date()) : addDays(state.week, n); render(); },
  tab: el => { state.tabs[el.dataset.t] = el.dataset.v; render(); },
  filt: el => { state.filters[el.dataset.f] = el.dataset.v; render(); },
  newLead: el => leadModal(null, el && el.dataset && el.dataset.pipe),
  newCustomer: () => customerModal(null),
  editCustomer: el => customerModal(byId('customers', el.dataset.id)),
  newEstimate: el => newEstimateModal(el.dataset.cust),
  newJob: el => jobModal(null, { customerId: el.dataset.cust }),
  editJob: el => jobModal(byId('jobs', el.dataset.id)),
  newInvoice: el => form({ title: 'New invoice', fields: [{ k: 'customerId', label: 'Customer', type: 'select', options: custOptions(), value: el.dataset.cust }, { k: 'division', label: 'Division', type: 'select', options: divOptions(), value: state.div !== 'all' ? state.div : 'hvac' }], saveLabel: 'Create', onSave(v) { const i = createInvoice(v); setTimeout(() => location.hash = '#/invoice/' + i.id); } }),
  saveNotes: el => { byId('customers', el.dataset.id).notes = $('#custNotes').value; save(); toast('Notes saved'); },
  editProperty: el => { const c = byId('customers', el.dataset.id), p = c.property = c.property || {}; form({ title: 'Property', fields: [{ k: 'roofType', label: 'Roof type', type: 'select', options: ['', 'Asphalt shingle', 'Clay tile', 'Concrete tile', 'Metal', 'Flat / TPO', 'Wood shake'], value: ROOF_EN[p.roofType] || p.roofType }, { k: 'roofAge', label: 'Roof age (years)', type: 'number', value: p.roofAge }, { k: 'sqft', label: 'Living area (ft²)', type: 'number', value: p.sqft }, { k: 'stories', label: 'Stories', type: 'number', value: p.stories }, { k: 'utility', label: 'Utility company', value: p.utility }, { k: 'avgBill', label: 'Average electric bill ($)', type: 'number', value: p.avgBill }], onSave(v) { Object.assign(p, v); } }); },
  addEquip: el => { const c = byId('customers', el.dataset.id); form({ title: 'Add equipment', fields: [{ k: 'type', label: 'Type', value: '', required: true, ph: 'e.g. 3 ton heat pump / Inverter / Battery' }, { k: 'brand', label: 'Brand', value: '' }, { k: 'model', label: 'Model', value: '' }, { k: 'serial', label: 'Serial number', value: '' }, { k: 'installed', label: 'Install date', type: 'date', value: ymd(new Date()) }, { k: 'warranty', label: 'Warranty until', type: 'date', value: ymd(addDays(new Date(), 3650)) }], onSave(v) { (c.equipment = c.equipment || []).push({ id: uid(), ...v }); } }); },
  delEquip: el => { const c = byId('customers', el.dataset.id); c.equipment = c.equipment.filter(x => x.id !== el.dataset.eq); save(); render(); },
  liAdd: el => { liTarget(el.dataset.ctx).push({ id: uid(), name: 'New item', qty: 1, price: 0, cost: 0 }); save(); render(); },
  liDel: el => { liTarget(el.dataset.ctx).splice(+el.dataset.i, 1); save(); render(); },
  liBook: el => { const [k, id] = el.dataset.ctx.split(':'); const rec = byId({ est: 'estimates', job: 'jobs', inv: 'invoices' }[k], id); bookPicker(rec.division, it => liTarget(el.dataset.ctx).push(it)); },
  optTab: el => { state.tabs['opt' + el.dataset.id] = +el.dataset.k; render(); },
  addOpt: el => { const e = byId('estimates', el.dataset.id); const k = state.tabs['opt' + e.id] ?? 0; const names = ['Good', 'Better', 'Best']; e.options.push({ id: uid(), name: names[e.options.length] || 'Option', items: e.options[k].items.map(x => ({ ...x, id: uid() })) }); state.tabs['opt' + e.id] = e.options.length - 1; save(); render(); },
  delOpt: el => { const e = byId('estimates', el.dataset.id); e.options.splice(+el.dataset.k, 1); state.tabs['opt' + e.id] = 0; save(); render(); },
  sendEst: el => { const e = byId('estimates', el.dataset.id); e.status = 'sent'; e.sentAt = iso(new Date()); const c = cust(e.customerId); log(`Estimate ${e.number} sent to ${c.name}`); emit('estimate.sent', 'estimate', e); save(); render(); modal({ title: 'Estimate marked as sent', body: `<p>Send the estimate to the customer:</p><div class="row"><a class="btn" href="mailto:${esc(c.email)}?subject=${encodeURIComponent(`Your estimate ${e.number} from ${db.settings.company}`)}&body=${encodeURIComponent(`Hi ${c.name},\n\nAttached is your estimate ${e.number} (${e.title}) for ${money(estMax(e))}.\nFinancing options start at ${money(monthly(Math.min(...e.options.map(o => totalOf(o.items))), num(db.settings.apr), num(db.settings.term)))}/mo.\n\nLet us know if you have any questions,\n${db.settings.company}\n${db.settings.phone}`)}">@ Email</a><a class="btn" href="sms:${esc(c.phone)}?body=${encodeURIComponent(`Hi ${c.name}, we just sent your estimate ${e.number} from ${db.settings.company} for ${money(estMax(e))}. Any questions?`)}">✉ SMS</a><button class="btn" data-act="previewEst" data-id="${e.id}">⎙ PDF</button></div>`, foot: '<button class="btn primary" data-dismiss>Done</button>' }); },
  approveEst: el => {
    const e = byId('estimates', el.dataset.id), k = +el.dataset.k; e.status = 'approved'; e.selected = k; e.approvedAt = iso(new Date());
    const items = e.options[k].items.map(x => ({ ...x, id: uid() }));
    const j = jobFromEstimate(e);
    let msg = `Estimate approved. Job ${j.number} created.`;
    if (num(e.deposit)) { const dep = totalOf(items) * num(e.deposit) / 100; const inv = createInvoice({ customerId: e.customerId, jobId: null, division: e.division, items: [{ id: uid(), name: `Deposit ${e.deposit}% — ${e.number} ${e.title}`, qty: 1, price: Math.round(dep * 100) / 100 / (1 + num(db.settings.taxRate) / 100), cost: 0 }] }); inv.status = 'sent'; inv.kind = 'deposit'; inv.estimateId = e.id; e.depositInvoiceId = inv.id; msg += ` Deposit invoice ${inv.number}.`; }
    log(`Estimate ${e.number} approved (${e.options[k].name}) — ${money(totalOf(items))}`); emit('estimate.approved', 'estimate', e); emit('job.created', 'job', j); save(); toast(msg); location.hash = '#/job/' + j.id;
  },
  declineEst: el => { const e = byId('estimates', el.dataset.id); e.status = 'declined'; log(`Estimate ${e.number} declined`); emit('estimate.declined', 'estimate', e); save(); render(); },
  reopenEst: el => { byId('estimates', el.dataset.id).status = 'draft'; save(); render(); },
  delEst: el => confirmDlg('Delete this estimate?', () => { db.estimates = db.estimates.filter(x => x.id !== el.dataset.id); location.hash = '#/estimates'; }),
  previewEst: el => previewEstimate(byId('estimates', el.dataset.id)),
  jobStatus: el => { const j = byId('jobs', el.dataset.id);
    if (el.dataset.s === 'completed') { const st = photoStatus(j); if (st.missing.length) { modal({ title: 'Required photos missing', body: `<p>This job can’t be completed until all required photos are taken (${st.requiredDone}/${st.required}).</p><ul class="small">${st.missing.map(r => `<li>${esc(r.label)}</li>`).join('')}</ul>`, foot: `<button class="btn" data-dismiss>Close</button><a class="btn primary" href="#/photos/${j.id}" onclick="this.closest('.modal-bg').remove()">📷 Open photo checklist</a>` }); return; } }
    j.status = el.dataset.s; if (j.status === 'completed') { j.completedAt = iso(new Date()); j.checklist.forEach(c => c.done = true); } log(`${j.number} → ${JOB_ST[j.status][0]}`); emit('job.status', 'job', j, { to: j.status }); save(); render(); toast(JOB_ST[j.status][0]); if (j.status === 'enroute') { const c = cust(j.customerId); modal({ title: 'Notify the customer', body: `<p>Send an "on the way" text to ${esc(c.name)}?</p>`, foot: `<button class="btn" data-dismiss>No</button><a class="btn primary" href="sms:${esc(c.phone)}?body=${encodeURIComponent(`Hi ${c.name}, your ${db.settings.company} technician is on the way for "${j.title}".`)}">✉ Send SMS</a>` }); } },
  cancelJob: el => { const j = byId('jobs', el.dataset.id); j.status = j.status === 'cancelled' ? (j.start ? 'scheduled' : 'unscheduled') : 'cancelled'; save(); render(); },
  delJob: el => confirmDlg('Delete this job?', () => { db.jobs = db.jobs.filter(x => x.id !== el.dataset.id); location.hash = '#/jobs'; }),
  invoiceJob: el => { const inv = invoiceFromJob(byId('jobs', el.dataset.id)); save(); location.hash = '#/invoice/' + inv.id; },
  addCheck: el => { const j = byId('jobs', el.dataset.id); form({ title: 'Add checklist task', fields: [{ k: 't', label: 'Task', full: true, required: true }], onSave(v) { j.checklist.push({ id: uid(), t: v.t, done: false }); } }); },
  delPhoto: el => { byId('jobs', el.dataset.id).photos.splice(+el.dataset.i, 1); save(); render(); },
  sendInv: el => { const i = byId('invoices', el.dataset.id); i.status = 'sent'; const c = cust(i.customerId); log(`Invoice ${i.number} sent to ${c.name}`); emit('invoice.sent', 'invoice', i); save(); render(); modal({ title: 'Invoice sent', body: `<p>Share the invoice with the customer:</p><div class="row"><a class="btn" href="mailto:${esc(c.email)}?subject=${encodeURIComponent(`Invoice ${i.number} — ${db.settings.company}`)}&body=${encodeURIComponent(`Hi ${c.name},\n\nYour invoice ${i.number} for ${money2(invTotal(i))} is due on ${fDate(parseLocal(i.due))}.\n\nThank you for your business,\n${db.settings.company}`)}">@ Email</a><a class="btn" href="sms:${esc(c.phone)}?body=${encodeURIComponent(`Hi ${c.name}, your invoice ${i.number} from ${db.settings.company} for ${money2(invTotal(i))} is ready.`)}">✉ SMS</a></div>`, foot: '<button class="btn primary" data-dismiss>Done</button>' }); },
  remindInv: el => { const i = byId('invoices', el.dataset.id), c = cust(i.customerId); location.href = `sms:${c.phone}?body=${encodeURIComponent(`Hi ${c.name}, friendly reminder that invoice ${i.number} from ${db.settings.company} has a balance of ${money2(invBal(i))}, due ${fDate(parseLocal(i.due))}. Thank you!`)}`; log(`Reminder sent: ${i.number}`); save(); },
  payInv: el => payModal(byId('invoices', el.dataset.id)),
  delPay: el => confirmDlg('Delete this payment?', () => { const i = byId('invoices', el.dataset.id); i.payments = i.payments.filter(p => p.id !== el.dataset.p); }),
  voidInv: el => confirmDlg('Void this invoice?', () => { byId('invoices', el.dataset.id).status = 'void'; }),
  previewInv: el => { const i = byId('invoices', el.dataset.id); const paid = invPaid(i); modal({ title: 'Invoice ' + i.number, wide: true, body: docHTML({ kind: i.kind === 'deposit' ? 'DEPOSIT INVOICE' : 'INVOICE', number: i.number, date: 'Issued: ' + fDate(i.createdAt), extraMeta: `<br>Due: ${fDate(parseLocal(i.due))}`, customerId: i.customerId, items: i.items, notes: i.notes, footer: paid ? `<div style="text-align:right;margin-top:8px">Paid: <b>${money2(paid)}</b><br><span style="font-size:18px">Balance: <b>${money2(invBal(i))}</b></span></div>` : '' }), foot: `<button class="btn" data-dismiss>Close</button><button class="btn primary" onclick="window.print()">⎙ Print / PDF</button>` }); },
  newPlan: el => form({ title: 'New membership', fields: [{ k: 'customerId', label: 'Customer', type: 'select', options: custOptions(), value: el.dataset.cust }, { k: 'name', label: 'Plan', type: 'select', options: ['HVAC Comfort Annual', 'HVAC Comfort Premium', 'Solar Care (cleaning + monitoring)', 'Roof Shield (annual inspection)'] }, { k: 'price', label: 'Price ($)', type: 'number', value: 19 }, { k: 'interval', label: 'Billing', type: 'select', options: [['month', 'Monthly'], ['year', 'Yearly']] }, { k: 'visitsPerYear', label: 'Visits per year', type: 'number', value: 2 }, { k: 'nextVisit', label: 'First visit', type: 'date', value: ymd(addDays(new Date(), 14)) }], onSave(v) { db.plans.unshift({ id: uid(), ...v, division: v.name.includes('HVAC') ? 'hvac' : v.name.includes('Solar') ? 'solar' : 'roofing', status: 'active', startDate: ymd(new Date()) }); log(`New membership: ${cust(v.customerId).name} — ${v.name}`); } }),
  togglePlan: el => { const p = byId('plans', el.dataset.id); p.status = p.status === 'active' ? 'cancelled' : 'active'; save(); render(); },
  planVisit: el => { const p = byId('plans', el.dataset.id); const pb = db.pricebook.find(x => x.division === p.division && /maintenance|cleaning|repair|Mantenimiento|Limpieza|Reparación/i.test(x.name)); jobModal(null, { customerId: p.customerId, division: p.division, title: 'Membership visit — ' + p.name, date: p.nextVisit, items: pb ? [{ id: uid(), name: pb.name + ' (included in membership)', qty: 1, price: 0, cost: pb.cost }] : [] }); p.nextVisit = ymd(addDays(parseLocal(p.nextVisit), Math.round(365 / Math.max(1, p.visitsPerYear)))); save(); },
  newPermit: el => permitModal(null, el.dataset.job),
  editPermit: el => permitModal(byId('permits', el.dataset.id)),
  calcEst: el => {
    const k = el.dataset.k, pb = d => db.pricebook.filter(p => p.division === d), it = (p, q) => p ? { id: uid(), name: p.name, qty: q, price: p.price, cost: p.cost } : null;
    let division, title, items;
    if (k === 'solar') { const P = pb('solar'), n = +el.dataset.panels; division = 'solar'; title = `${(n * state.tools.solar.watts / 1000).toFixed(1)} kW solar system`; items = [it(P[0], n), it(P[1], n), it(P[4], n), it(P[6], 1), +el.dataset.bat ? it(P[3], +el.dataset.bat) : null]; }
    if (k === 'roof') { const P = pb('roofing'); division = 'roofing'; title = `New roof, ${el.dataset.sq} squares`; items = [it(P[+el.dataset.mat], +el.dataset.sq), +el.dataset.tear ? it(P[2], +el.dataset.tear) : null, it(P[4], +el.dataset.ice)]; }
    if (k === 'hvac') { const P = pb('hvac'); division = 'hvac'; title = `${el.dataset.tons} ton HVAC system`; items = [it(P.find(p => /heat pump|Bomba de calor/i.test(p.name)), 1), it(P.find(p => /thermostat|Termostato/i.test(p.name)), 1)]; }
    form({ title: 'Create estimate', fields: [{ k: 'customerId', label: 'Customer', type: 'select', options: custOptions() }, { k: 'title', label: 'Title', value: title, full: true }], saveLabel: 'Create estimate', onSave(v) { const e = createEstimate({ customerId: v.customerId, division, title: v.title, items: items.filter(Boolean) }); setTimeout(() => location.hash = '#/estimate/' + e.id); } });
  },
  newPb: () => pbModal(null),
  editPb: el => pbModal(byId('pricebook', el.dataset.id)),
  newTech: () => techModal(null),
  editTech: el => techModal(byId('techs', el.dataset.id)),
  exportCsv: el => {
    const w = el.dataset.what; let rows;
    if (w === 'customers') rows = [['Name', 'Phone', 'Email', 'Address', 'City', 'ZIP', 'Source', 'Lifetime value', 'Balance'], ...db.customers.map(c => [c.name, c.phone, c.email, c.address, c.city, c.zip, c.source, custLTV(c.id).toFixed(2), custBal(c.id).toFixed(2)])];
    if (w === 'jobs') rows = [['#', 'Job', 'Division', 'Customer', 'Date', 'Hours', 'Technicians', 'Status', 'Amount'], ...db.jobs.map(j => [j.number, j.title, DIV[j.division].name, cust(j.customerId).name, j.start ? ymd(j.start) + ' ' + hm(j.start) : '', j.duration, j.techIds.map(t => tech(t)?.name).join(' / '), JOB_ST[j.status][0], totalOf(j.items).toFixed(2)])];
    if (w === 'invoices') rows = [['#', 'Customer', 'Division', 'Issued', 'Due', 'Total', 'Paid', 'Balance', 'Status'], ...db.invoices.map(i => [i.number, cust(i.customerId).name, DIV[i.division].name, ymd(i.createdAt), i.due, invTotal(i).toFixed(2), invPaid(i).toFixed(2), invBal(i).toFixed(2), INV_ST[invStatus(i)][0]])];
    download(`opsboss-${w}-${ymd(new Date())}.csv`, '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  },
  exportJson: () => download(`opsboss-backup-${ymd(new Date())}.json`, JSON.stringify(db, null, 2), 'application/json'),
  portalLink: async el => {
    if (!cloud.on) { toast('The customer portal requires signing in (cloud mode).'); return; }
    const kind = el.dataset.kind, rec = byId(kind === 'estimate' ? 'estimates' : 'invoices', el.dataset.id), c = cust(rec.customerId);
    el.disabled = true;
    await sync();
    const { data: token, error } = await cloud.sb.rpc('opsboss_portal_link', { p_kind: kind, p_id: rec.id });
    el.disabled = false;
    if (error) { toast('Could not create the link: ' + error.message); return; }
    const url = portalUrl(token), co = db.settings.company;
    if (kind === 'estimate' && rec.status === 'draft') { rec.status = 'sent'; rec.sentAt = iso(new Date()); log(`Estimate ${rec.number} sent to ${c.name} (portal)`); emit('estimate.sent', 'estimate', rec); }
    if (kind === 'invoice' && rec.status === 'draft') { rec.status = 'sent'; log(`Invoice ${rec.number} sent to ${c.name} (portal)`); emit('invoice.sent', 'invoice', rec); }
    save(); render();
    const first = String(c.name || '').split(' ')[0];
    const smsTxt = kind === 'estimate' ? `Hi ${first}, here is your estimate ${rec.number} from ${co}. You can review the options, sign and approve right from your phone: ${url}` : `Hi ${first}, you can view and pay your ${rec.kind === 'deposit' ? 'deposit' : 'invoice'} ${rec.number} from ${co} here: ${url}`;
    const subj = kind === 'estimate' ? `Your estimate ${rec.number} — ${co}` : `${rec.kind === 'deposit' ? 'Deposit' : 'Invoice'} ${rec.number} — ${co}`;
    const body = kind === 'estimate' ? `Hi ${c.name},\n\nThank you for the opportunity. You can review estimate ${rec.number} (${rec.title}), compare the options and approve it with your electronic signature here:\n\n${url}\n\nLet us know if you have any questions,\n${co}\n${db.settings.phone}` : `Hi ${c.name},\n\nYou can view and pay your ${rec.kind === 'deposit' ? 'deposit' : 'invoice'} ${rec.number} for ${money2(invBal(rec))} here:\n\n${url}\n\nThank you,\n${co}\n${db.settings.phone}`;
    modal({ title: kind === 'estimate' ? 'Link to review and sign' : 'Payment link', body: `<p class="muted">The customer doesn’t need an account. The link is private and expires in 90 days; you’ll see here when they open it.</p><input class="inp" readonly value="${esc(url)}" onclick="this.select()"><div class="row mt"><button class="btn" data-act="portalCopy" data-url="${esc(url)}">Copy</button>${ghlOn() ? `<button class="btn primary" id="ghlPortalSms">⚡ Text it via HighLevel</button>` : ''}<a class="btn" href="sms:${esc(c.phone)}?body=${encodeURIComponent(smsTxt)}">✉ SMS</a><a class="btn" href="mailto:${esc(c.email)}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}">@ Email</a><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">View as customer ↗</a></div>`, foot: '<button class="btn primary" data-dismiss>Done</button>', onMount(bg) { const b = $('#ghlPortalSms', bg); if (b) b.onclick = async () => { b.disabled = true; b.textContent = 'Sending…'; try { await ghlSend(c, 'SMS', smsTxt); b.textContent = '✓ Sent'; toast('Link texted via HighLevel ✓'); } catch (e) { b.disabled = false; b.textContent = '⚡ Text it via HighLevel'; toast('HighLevel: ' + e.message); } }; } });
  },
  portalCopy: el => { try { navigator.clipboard.writeText(el.dataset.url); toast('Link copied'); } catch (e) { toast(el.dataset.url); } },
  viewSig: async el => { const { data } = await cloud.sb.from('opsboss_portal_events').select('signer_name,signature,created_at,ip,user_agent,option_index,amount').eq('id', el.dataset.ev).single(); if (!data) return; modal({ title: 'Electronic signature', body: `<div class="doc" style="padding:16px"><img src="${esc(data.signature)}" alt="Signature" style="width:100%;max-width:520px;border-bottom:1px solid #cbd5e1"><div class="small" style="margin-top:8px"><b>${esc(data.signer_name)}</b> · ${new Date(data.created_at).toLocaleString('en-US')}<br>Approved amount: ${money2(data.amount)} · Option #${(data.option_index ?? 0) + 1}<br>IP: ${esc(data.ip || '—')}<br><span style="color:#94a3b8">${esc(data.user_agent || '')}</span></div></div>`, foot: '<button class="btn" data-dismiss>Close</button><button class="btn primary" onclick="window.print()">⎙ Print</button>' }); },
  wfNew: () => wfEditor(null),
  wfEdit: el => wfEditor(byId('workflows', el.dataset.id)),
  wfToggle: el => { const w = byId('workflows', el.dataset.id); w.active = !w.active; if (w.active) w.activatedAt = iso(new Date()); save(); render(); toast(w.active ? 'Workflow activated' : 'Workflow paused'); if (w.active) wfTimers(); },
  wfDup: el => { const w = byId('workflows', el.dataset.id); db.workflows.unshift({ ...JSON.parse(JSON.stringify(w)), id: uid(), name: w.name + ' (copy)', active: false, runs: 0, lastRun: null, createdAt: iso(new Date()) }); save(); render(); },
  wfDel: el => confirmDlg('Delete this workflow? Tasks it already created are kept.', () => { db.workflows = db.workflows.filter(x => x.id !== el.dataset.id); }),
  wfAddTpl: el => { const t = wfTemplates().find(x => x.name === el.dataset.name); if (!t) return; db.workflows.push(wfFromTemplate(t)); save(); render(); toast('Template added and active'); wfTimers(); },
  taskNew: () => form({ title: 'New task', fields: [{ k: 'title', label: 'Task', full: true, required: true }, { k: 'due', label: 'Due date', type: 'date', value: ymd(new Date()) }, { k: 'assignee', label: 'Assign to', type: 'select', options: techOptions() }, { k: 'customerId', label: 'Customer (optional)', type: 'select', options: [['', '—'], ...custOptions()] }, { k: 'notes', label: 'Notes', type: 'textarea', full: true }], onSave(v) { db.tasks.unshift({ id: uid(), ...v, done: false, link: v.customerId ? { kind: 'customer', id: v.customerId } : null, createdAt: iso(new Date()) }); } }),
  taskDel: el => { db.tasks = db.tasks.filter(t => t.id !== el.dataset.id); save(); render(); },
  taskGhl: async el => {
    const t = byId('tasks', el.dataset.id), c = cust(t.customerId); el.disabled = true; el.textContent = 'Sending…';
    try { await ghlSend(c, t.channel === 'email' ? 'Email' : 'SMS', t.body, db.settings.company); t.done = true; t.doneAt = iso(new Date()); t.sentVia = 'highlevel'; save(); render(); toast('Sent via HighLevel ✓'); }
    catch (e) { el.disabled = false; el.textContent = '⚡ Send via HighLevel'; toast('HighLevel: ' + e.message); }
  },
  ghlSendSms: async el => {
    const c = byId('customers', el.dataset.id), txt = ($('#ghlText') || {}).value || ''; if (!txt.trim()) return;
    el.disabled = true; el.textContent = 'Sending…';
    try { await ghlSend(c, 'SMS', txt.trim()); toast('SMS sent ✓'); ROUTES['customer:after'](c.id); } catch (e) { toast('HighLevel: ' + e.message); el.disabled = false; el.textContent = 'Send SMS'; }
  },
  ghlRefresh: el => ROUTES['customer:after'](el.dataset.id),
  ghlSave: async () => {
    const token = $('#ghlToken').value.trim(), loc = $('#ghlLoc').value.trim(), auto = $('#ghlAuto').checked;
    const { data, error } = await cloud.sb.rpc('opsboss_ghl_save', { p_token: token || null, p_location: loc || null, p_auto: auto });
    if (error) { toast(error.message); return; }
    cloud.ghl = data; $('#ghlToken').value = ''; toast('HighLevel settings saved'); render();
  },
  ghlTest: async el => { el.disabled = true; try { const r = await ghlCall('status'); toast(`✓ Connected to ${r.name}`); } catch (e) { toast('HighLevel: ' + e.message); } el.disabled = false; },
  delReqPhoto: el => confirmDlg('Delete this photo?', async () => { const j = byId('jobs', el.dataset.job), shot = (j.reqPhotos || []).find(x => x.id === el.dataset.shot); if (!shot) return; if (shot.path && cloud.on) await cloud.sb.storage.from('opsboss-photos').remove([shot.path]); j.reqPhotos = j.reqPhotos.filter(x => x.id !== shot.id); save(); render(); }),
  photoPdf: async el => { const j = byId('jobs', el.dataset.id), t = el.textContent; el.disabled = true; el.textContent = 'Building PDF…'; try { await photoPdf(j, el.dataset.pack); } catch (e) { toast('PDF error: ' + e.message); } el.disabled = false; el.textContent = t; },
  inviteLink: el => inviteLinkModal(el.dataset.email, el.dataset.role, el.dataset.name),
  projNext: el => { const j = byId('jobs', el.dataset.id); form({ title: 'Next action', fields: [{ k: 'nextAction', label: 'Next action', full: true, value: j.nextAction || '', required: true }, { k: 'nextDue', label: 'Due date', type: 'date', value: j.nextDue || ymd(new Date()) }, { k: 'owner', label: 'Owner', value: j.owner || ownerName(j) }], onSave(v) { Object.assign(j, v); hist(j, `Next action: ${v.nextAction} (due ${v.nextDue}, ${v.owner || 'no owner'})`); } }); },
  addBlocker: el => { const j = projInit(byId('jobs', el.dataset.id)); form({ title: 'Add blocker', fields: [{ k: 'reason', label: 'What is blocking?', full: true, required: true }, { k: 'owner', label: 'Who resolves it', value: j.owner || '' }, { k: 'followUp', label: 'Follow up on', type: 'date', value: ymd(addDays(new Date(), 2)) }], onSave(v) { j.blockers.push({ id: uid(), ...v, createdAt: iso(new Date()), by: me() }); hist(j, `⛔ Blocked: ${v.reason}`); db.tasks.unshift({ id: uid(), title: `Unblock ${j.number}: ${v.reason}`, due: v.followUp || ymd(new Date()), done: false, assignee: '', customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'Blocker', createdAt: iso(new Date()) }); } }); },
  resolveBlocker: el => { const j = byId('jobs', el.dataset.id), b = j.blockers.find(x => x.id === el.dataset.b); if (!b) return; b.resolvedAt = iso(new Date()); b.resolvedBy = me(); hist(j, `✓ Blocker resolved: ${b.reason}`); save(); render(); },
  addDep: el => { const j = projInit(byId('jobs', el.dataset.id)); form({ title: 'Depends on another project', fields: [{ k: 'projectId', label: 'Project that must go first', type: 'select', options: projOptions().filter(([id]) => id !== j.id), full: true }, { k: 'stage', label: 'Until it finishes stage (blank = until completed)', value: '', ph: 'e.g. install' }], onSave(v) { const o = db.jobs.find(x => x.id === v.projectId); if (!o) return false; const st = flowOf(o).find(s => s[0] === v.stage || s[1].toLowerCase() === String(v.stage).toLowerCase()); j.dependsOn.push({ projectId: o.id, stage: st ? st[0] : '' }); hist(j, `Depends on ${o.number}${st ? ' finishing ' + st[1] : ''}`); } }); },
  stageAdvance: el => {
    const j = projInit(byId('jobs', el.dataset.id)), f = flowOf(j), i = stageIdx(j), [k, l] = f[i], open = (j.ops.tasks[k] || []).filter(t => !t.done), bl = blockersOf(j);
    const go = reason => { if (reason) j.ops.exceptions.push({ stage: l, reason, by: me(), ts: iso(new Date()) }); if (i === f.length - 1) { j.ops.closed = true; hist(j, `Project closed${reason ? ' (exception: ' + reason + ')' : ''}`); } else { j.ops.stage = f[i + 1][0]; j.ops.stageAt = iso(new Date()); if (/permit/i.test(f[i + 1][0])) ensureStdPermits(j); hist(j, `Stage: ${l} → ${f[i + 1][1]}${reason ? ' (exception: ' + reason + ')' : ''}`); emit('job.status', 'job', j, { to: 'stage:' + f[i + 1][0] }); } save(); render(); };
    if (!open.length && !bl.length) return go('');
    modal({ title: 'Advance with exception?', body: `<p>${open.length ? `${open.length} task(s) in <b>${esc(l)}</b> are not done: ${open.map(t => esc(t.t)).join(', ')}.` : ''} ${bl.length ? `The project has ${bl.length} open blocker(s).` : ''}</p>${canApprove() || ['ops', 'ops_manager'].includes(cloud.role) ? '<label class="f">Reason (recorded in history)<textarea class="inp" id="excReason"></textarea></label>' : '<p class="small muted">Only Operations, Finance or Admin can authorize exceptions.</p>'}`, foot: `<button class="btn" data-dismiss>Cancel</button>${canApprove() || ['ops', 'ops_manager'].includes(cloud.role) ? '<button class="btn primary" id="excGo">Advance with exception</button>' : ''}`, onMount(bg, close) { const b = $('#excGo', bg); if (b) b.onclick = () => { const r = $('#excReason', bg).value.trim(); if (!r) { toast('A reason is required'); return; } close(); go(r); }; } });
  },
  opsAddTask: el => { const j = byId('jobs', el.dataset.id); form({ title: 'Add workflow task', fields: [{ k: 't', label: 'Task', full: true, required: true }, { k: 'owner', label: 'Owner' }], onSave(v) { j.ops.tasks[el.dataset.s].push({ id: uid(), t: v.t, owner: v.owner, done: false }); } }); },
  lockBudget: el => { const j = projInit(byId('jobs', el.dataset.id)); j.fin.budget = { price: subtotal(j.items), cost: costOf(j.items), byCat: { Materials: costOf(j.items) }, lockedAt: iso(new Date()), by: me() }; hist(j, `Original budget locked: ${money2(j.fin.budget.price)} price / ${money2(j.fin.budget.cost)} cost`); save(); render(); },
  budgetSplit: el => { const j = projInit(byId('jobs', el.dataset.id)); if (!j.fin.budget) { toast('Lock the original budget first'); return; } const bc = j.fin.budget.byCat || {}; form({ title: 'Budget split by category', fields: COST_CATS.map(c => ({ k: c, label: c, type: 'number', step: '0.01', value: bc[c] || '' })), onSave(v) { const byCat = {}; let t = 0; for (const c of COST_CATS) if (num(v[c])) { byCat[c] = num(v[c]); t += num(v[c]); } j.fin.budget.byCat = byCat; j.fin.budget.cost = t; hist(j, `Budget split updated (total cost ${money2(t)})`); } }); },
  addCO: el => { const j = projInit(byId('jobs', el.dataset.id)); form({ title: 'New change order', fields: [{ k: 'desc', label: 'Description', full: true, required: true }, { k: 'price', label: 'Price to customer ($)', type: 'number', step: '0.01' }, { k: 'cost', label: 'Estimated cost ($)', type: 'number', step: '0.01' }, { k: 'evidence', label: 'Evidence (photo link, note)', full: true }], onSave(v) { const co = { id: uid(), number: `CO-${j.fin.changeOrders.length + 1}`, ...v, price: num(v.price), cost: num(v.cost), status: 'pending', createdBy: me(), createdAt: iso(new Date()) }; j.fin.changeOrders.push(co); hist(j, `${co.number} requested: ${co.desc} — ${money2(co.price)} price / ${money2(co.cost)} cost`); if (!canApprove()) db.tasks.unshift({ id: uid(), title: `Approve ${co.number} on ${j.number}: ${co.desc} (${money2(co.price)})`, due: ymd(new Date()), done: false, assignee: '', customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'Approvals', createdAt: iso(new Date()) }); } }); },
  coSet: el => { const j = byId('jobs', el.dataset.id), co = j.fin.changeOrders.find(x => x.id === el.dataset.c); co.status = el.dataset.s; co.approvedBy = me(); co.decidedAt = iso(new Date()); hist(j, `${co.number} ${co.status} by ${me()}`); save(); render(); },
  newPO: el => poModal(el.dataset.job),
  poRecv: el => { const po = (db.pos || []).find(x => x.id === el.dataset.id); po.receivedAt = iso(new Date()); po.receivedBy = me(); const j = db.jobs.find(x => x.id === po.projectId); if (j) { projInit(j); hist(j, `${po.number} received (${po.vendor})`); } save(); render(); },
  poSet: el => { const po = (db.pos || []).find(x => x.id === el.dataset.id); po.status = el.dataset.s; if (po.status === 'approved') { po.approvedBy = me(); po.approvedAt = iso(new Date()); } const j = db.jobs.find(x => x.id === po.projectId); if (j) { projInit(j); hist(j, `${po.number} ${po.status} by ${me()}`); } save(); render(); },
  newBill: () => billModal(null),
  editBill: el => billModal((db.bills || []).find(b => b.id === el.dataset.id)),
  delBill: el => confirmDlg('Delete this vendor bill?', () => { db.bills = db.bills.filter(b => b.id !== el.dataset.id); }),
  billPaid: el => { const b = db.bills.find(x => x.id === el.dataset.id); b.paidAt = iso(new Date()); b.paidBy = me(); save(); render(); },
  addCost: el => { const j = projInit(byId('jobs', el.dataset.id)); form({ title: 'Add direct cost', fields: [{ k: 'category', label: 'Category', type: 'select', options: COST_CATS }, { k: 'amount', label: 'Amount ($, negative = credit/return)', type: 'number', step: '0.01', required: true }, { k: 'vendor', label: 'Vendor / paid to' }, { k: 'date', label: 'Date', type: 'date', value: ymd(new Date()) }, { k: 'note', label: 'Note / receipt link', full: true }], onSave(v) { j.fin.costs.push({ id: uid(), ...v, amount: num(v.amount), by: me(), paid: true }); hist(j, `Cost ${v.category} ${money2(v.amount)} ${v.vendor || ''}`); } }); },
  delCost: el => { const j = byId('jobs', el.dataset.id); const c = j.fin.costs.find(x => x.id === el.dataset.c); j.fin.costs = j.fin.costs.filter(x => x.id !== el.dataset.c); hist(j, `Cost removed: ${c ? c.category + ' ' + money2(c.amount) : ''}`); save(); render(); },
  addLabor: el => { const j = projInit(byId('jobs', el.dataset.id)); form({ title: 'Log crew hours', fields: [{ k: 'techId', label: 'Crew member', type: 'select', options: techOptions() }, { k: 'hours', label: 'Hours', type: 'number', step: '0.25', required: true }, { k: 'rate', label: 'Loaded hourly cost ($)', type: 'number', step: '0.01', value: db.settings.laborRate || 45 }, { k: 'date', label: 'Date', type: 'date', value: ymd(new Date()) }], onSave(v) { const lid = uid(); compOf(j, true).labor[lid] = num(v.rate); j.fin.labor.push({ id: lid, techId: v.techId, hours: num(v.hours), date: v.date, by: me() }); hist(j, `Labor logged: ${v.hours}h`); } }); },
  toggleDispute: el => { const i = byId('invoices', el.dataset.inv); i.disputed = !i.disputed; log(`${i.number} ${i.disputed ? 'marked disputed' : 'dispute cleared'}`); save(); render(); },
  mergeKeep: el => { const ids = el.dataset.all.split(','), keep = byId('customers', el.dataset.keep); confirmDlg(`Merge ${ids.length - 1} record(s) into <b>${esc(keep.name)}</b>? Projects, estimates, invoices, tasks and notes move to this customer.`, () => { mergeCustomers(el.dataset.keep, ids); toast('Customers merged'); }); },
  addProperty: el => { const c = byId('customers', el.dataset.id); form({ title: 'Add property', fields: [{ k: 'label', label: 'Label', ph: 'e.g. Rental on Elm St' }, { k: 'address', label: 'Address', required: true, full: true }, { k: 'city', label: 'City' }, { k: 'zip', label: 'ZIP' }, { k: 'access', label: 'Access info (gate code, lockbox)', full: true }], onSave(v) { (c.properties = c.properties || []).push({ id: uid(), ...v }); } }); },
  taskSend: el => { const t = byId('tasks', el.dataset.id); t.done = true; t.doneAt = iso(new Date()); log(`${t.channel === 'email' ? 'Email' : 'SMS'} sent to ${cust(t.customerId).name}`); save(); setTimeout(render, 300); location.href = el.getAttribute('href'); },
  removeMember: el => confirmDlg('Remove this person’s access to Tasquill?', async () => { const { error } = await cloud.sb.from('opsboss_members').delete().eq('user_id', el.dataset.id); toast(error ? error.message : 'Access removed'); cloud.aclForce = true; render(); if (!error) billingAfterTeamChange(); }),
  removeInvite: async el => { const { error } = await cloud.sb.from('opsboss_invites').delete().eq('email', el.dataset.email); toast(error ? error.message : 'Invitation removed'); cloud.aclForce = true; ROUTES['settings:after'](); if (!error) billingAfterTeamChange(); },
  signOut: async () => { if (cloud.on) { clearTimeout(cloud.timer); await sync(); } await cloud.sb.auth.signOut(); location.reload(); },
  exitDemo: () => { try { localStorage.removeItem('opsboss.mode'); } catch (e) { /* ignore */ } location.href = location.pathname; },
  resetDemo: () => confirmDlg('This replaces all data with demo data. Continue?', () => { db = seed(); toast('Demo data restored'); }),
  wipe: () => confirmDlg('This deletes all customers, jobs, estimates and invoices (settings, team and price book are kept). Continue?', () => { Object.assign(db, { customers: [], leads: [], estimates: [], jobs: [], invoices: [], plans: [], permits: [], activity: [] }); toast('Done — start adding your data'); }),
};
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

/* Entradas con guardado inmediato */
const INPUT = {
  check: el => { const j = byId('jobs', el.dataset.id); const c = j.checklist.find(x => x.id === el.dataset.c); c.done = el.checked; save(); render(); },
  jobNotes: el => { byId('jobs', el.dataset.id).notes = el.value; save(); },
  optName: el => { byId('estimates', el.dataset.id).options[+el.dataset.k].name = el.value; save(); },
  estDeposit: el => { byId('estimates', el.dataset.id).deposit = num(el.value); save(); render(); },
  estValid: el => { byId('estimates', el.dataset.id).validUntil = el.value; save(); },
  estNotes: el => { byId('estimates', el.dataset.id).notes = el.value; save(); },
  invDue: el => { byId('invoices', el.dataset.id).due = el.value; save(); render(); },
  permitSt: el => { const p = byId('permits', el.dataset.id); p.status = el.value; p.updated = ymd(new Date()); if (el.value === 'submitted' && !p.submitted) p.submitted = ymd(new Date()); if (['approved', 'passed'].includes(el.value) && !p.approvedAt) p.approvedAt = ymd(new Date()); if (el.value === 'submitted') { p.approvedAt = ''; } const pj = db.jobs.find(x => x.id === p.jobId); if (pj) hist(pj, `${p.type} (${p.jurisdiction || ''}) → ${PERMIT_ST[p.status][0]}`); log(`${p.type} permit → ${PERMIT_ST[p.status][0]}`); save(); render(); },
  range: el => { state.filters.range = +el.value; render(); },
  settingBool: el => { db.settings[el.dataset.k] = el.checked; if (el.dataset.k === 'outboundLive') { runLog('settings', `Automatic outbound messages ${el.checked ? 'ACTIVATED' : 'set to test mode'}`); save(); render(); toast(el.checked ? 'Automatic messages are live' : 'Test mode: automatic messages are not sent'); return; } save(); toast(el.checked ? 'Online payments enabled' : 'Online payments disabled'); },
  taskDone: el => { const t = byId('tasks', el.dataset.id); t.done = el.checked; t.doneAt = el.checked ? iso(new Date()) : null; save(); render(); },
  taskWho: el => { state.filters.taskWho = el.value; render(); },
  memberRole: async el => { const { error } = await cloud.sb.from('opsboss_members').update({ role: el.value }).eq('user_id', el.dataset.id); if (error && seatLimitModal(error.message)) { cloud.aclForce = true; ROUTES['settings:after'](); return; } toast(error ? error.message : 'Role updated'); cloud.aclForce = true; if (!error) billingAfterTeamChange(); },
  setting: el => { db.settings[el.dataset.k] = el.type === 'number' ? num(el.value) : el.value; save(); },
  calc: el => { const [g, k] = el.dataset.k.split('.'); state.tools[g][k] = num(el.value); const pos = el.dataset.k; render(); const n = $(`[data-k="${pos}"]`); if (n) { n.focus(); } },
  reqPhoto: async el => {
    const j = byId('jobs', el.dataset.job), pack = el.dataset.pack || (PHOTO_PACKS[j.division] ? j.division : 'solar'), req = photoReqs(pack).find(r => r.id === el.dataset.req), files = [...el.files];
    if (!req || !files.length) return;
    const lbl = el.closest('label'); if (lbl) lbl.firstChild.textContent = '⏳ Uploading… ';
    let n = 0; for (const f of files) { try { await savePhoto(j, req, f, pack); n++; } catch (e) { toast('Photo not saved: ' + (e.message || e)); } }
    if (n) toast(`📷 ${n} photo${n > 1 ? 's' : ''} saved to ${j.number} · ${PHOTO_PACKS[pack]}`);
    render();
  },
  photoReqs: el => { db.settings.photoReqs = db.settings.photoReqs || {}; db.settings.photoReqs[el.dataset.k] = el.value.split('\n').map(x => x.trim()).filter(Boolean); save(); toast('Photo checklist saved'); },
  opsTask: el => { const j = byId('jobs', el.dataset.id), t = j.ops.tasks[el.dataset.s].find(x => x.id === el.dataset.t); t.done = el.checked; t.doneBy = me(); t.doneAt = iso(new Date()); hist(j, `${el.checked ? '✓' : '↺'} ${t.t}`); save(); render(); },
  projSpec: el => { const j = projInit(byId('jobs', el.dataset.id)); const old = j.specs[el.dataset.k]; j.specs[el.dataset.k] = el.type === 'number' ? num(el.value) : el.value; hist(j, `Spec ${el.dataset.k}: ${old ?? '—'} → ${j.specs[el.dataset.k]}`); save(); },
  projFinancing: el => { const j = projInit(byId('jobs', el.dataset.id)); j.financing[el.dataset.k] = el.value; hist(j, `Financing ${el.dataset.k} updated`); save(); },
  projProp: el => { const j = byId('jobs', el.dataset.id); j.propertyId = el.value; hist(j, 'Property changed'); save(); render(); },
  projField: el => { const j = projInit(byId('jobs', el.dataset.id)); j[el.dataset.k] = el.value; hist(j, `${el.dataset.k}: ${el.value}`); save(); },
  finRemaining: el => { const j = projInit(byId('jobs', el.dataset.id)); const old = finOf(j).remaining; j.fin.remaining = num(el.value); j.fin.remainingSet = el.value !== ''; hist(j, `Remaining cost estimate ${money2(old)} → ${money2(j.fin.remaining)}`); save(); render(); },
  photos: async el => { const j = byId('jobs', el.dataset.id); for (const f of el.files) { const d = await compressImage(f); if (d) j.photos.push(d); } save(); render(); toast('Photos added'); },
  importJson: el => { const f = el.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { const d = JSON.parse(r.result); if (!d.customers || !d.settings) throw 0; db = normalize(d); save(); render(); toast('Backup imported ✓'); } catch (e) { toast('Invalid file'); } }; r.readAsText(f); },
};
// edición de líneas (sin re-render en cada tecla para no perder el foco)
document.addEventListener('input', e => {
  const li = e.target.closest('[data-li]');
  if (li) { const it = liTarget(li.dataset.li)[+li.dataset.i]; it[li.dataset.f] = li.dataset.f === 'name' ? li.value : num(li.value); save(); return; }
  const el = e.target.closest('[data-act-input]');
  if (el && ['jobNotes', 'optName', 'estNotes', 'setting'].includes(el.dataset.actInput)) INPUT[el.dataset.actInput](el);
});
document.addEventListener('change', e => {
  const li = e.target.closest('[data-li]'); if (li) { render(); return; }
  const el = e.target.closest('[data-act-input]');
  if (el && !['jobNotes', 'optName', 'estNotes', 'setting'].includes(el.dataset.actInput)) INPUT[el.dataset.actInput](el);
  if (el && el.dataset.actInput === 'optName') render();
});

/* Delegación global de clics */
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (a && !a.closest('.modal-bg [data-close]')) { if (ACT[a.dataset.act]) { e.preventDefault(); ACT[a.dataset.act](a, e); return; } }
  const g = e.target.closest('[data-go]');
  if (g && !e.target.closest('a,button,input,select,label')) { location.hash = g.dataset.go; return; }
  const dv = e.target.closest('[data-div]');
  if (dv) { state.div = dv.dataset.div; try { localStorage.setItem('opsboss.div', state.div); } catch (er) { /* ignore */ } render(); return; }
  const nw = e.target.closest('[data-new]');
  const closeNew = () => ['#newMenu', '#fabMenu'].forEach(s => { const m = $(s); if (m) m.classList.remove('open'); }), nb = $('#newBtn');
  if (nw) { closeNew(); if (nb) nb.setAttribute('aria-expanded', 'false'); ({ lead: ACT.newLead, customer: ACT.newCustomer, estimate: ACT.newEstimate, job: ACT.newJob, invoice: ACT.newInvoice })[nw.dataset.new]({ dataset: {} }); return; }
  if (e.target.closest('#newBtn')) { const o = $('#newMenu').classList.toggle('open'); nb.setAttribute('aria-expanded', o ? 'true' : 'false'); return; }
  if (e.target.closest('#fab')) { $('#fabMenu').classList.toggle('open'); return; }
  if (!e.target.closest('#newMenu,#fabMenu')) { closeNew(); if (nb) nb.setAttribute('aria-expanded', 'false'); }
  if (e.target.closest('#chatsBtn')) { chatsToggle(); return; }
  if (e.target.closest('[data-tab-more]')) { $('#sidebar').classList.toggle('open'); return; }
  if ($('#sidebar').classList.contains('open') && !e.target.closest('#sidebar,#menuBtn')) $('#sidebar').classList.remove('open');
  if (state.hsMenu && !e.target.closest('.hs-menu')) { state.hsMenu = ''; render(); }
  if (e.target.closest('#searchBtn')) openPalette();
  if (e.target.closest('#menuBtn')) $('#sidebar').classList.toggle('open');
  if (e.target.closest('#installBtn')) { doInstall(); return; }
  if (e.target.closest('#themeBtn')) { const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); const n = cur === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; try { localStorage.setItem('opsboss.theme', n); } catch (er) { /* ignore */ } }
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  if (e.key === 'Escape') { const m = $$('.modal-bg').pop(); if (m) m.remove(); }
  if (e.key === '/' && !e.target.closest('input,textarea,select')) { e.preventDefault(); const q = location.hash.startsWith('#/pipeline') && $('#pvQ'); if (q) q.focus(); else openPalette(); }
});
try { const th = localStorage.getItem('opsboss.theme'); if (th) document.documentElement.dataset.theme = th; } catch (e) { /* ignore */ }

/* ───────────── Instalar como app (PWA) ───────────── */
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function renderInstall() {
  const b = $('#installBtn'); if (!b) return;
  b.hidden = isStandalone() || !(installEvt || isIOS() || /android/i.test(navigator.userAgent));
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; renderInstall(); });
window.addEventListener('appinstalled', () => { installEvt = null; renderInstall(); toast('Tasquill installed ✓'); });
function showInstallHelp() {
  const ios = isIOS();
  modal({ title: '📲 Install Tasquill on your phone', body: ios
    ? `<ol style="line-height:1.9;padding-left:20px"><li>Open this page in <b>Safari</b> (on iPhone, other browsers can’t install apps).</li><li>Tap the <b>Share</b> button <span style="font-size:18px">⎋</span> at the bottom of the screen.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. The Tasquill icon appears on your home screen.</li></ol><p class="small muted">Open Tasquill from that icon: it runs full screen like a regular app and the camera works for Field Photos.</p>`
    : `<ol style="line-height:1.9;padding-left:20px"><li>Open this page in <b>Chrome</b>.</li><li>Tap the <b>⋮</b> menu (top right).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Confirm with <b>Install</b>.</li></ol><p class="small muted">The Tasquill icon appears with your other apps.</p>`,
    foot: '<button class="btn primary" data-dismiss>Got it</button>' });
}
async function doInstall() {
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null; renderInstall(); if (r && r.outcome === 'accepted') toast('Installing Tasquill…'); return; }
  showInstallHelp();
}
if ('serviceWorker' in navigator && location.protocol === 'https:') window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

/* ───────────── Invitaciones con link ───────────── */
// Invitación: se crea en el servidor y se le manda al usuario un email con su link para crear la contraseña.
// Si el email no se pudo mandar (correo sin configurar o error del proveedor), queda el link para copiarlo.
async function inviteLinkModal(email, role, name) {
  const base = location.origin + location.pathname.replace(/[^/]*$/, '');
  let out = null, err = '';
  try { out = await emailCall('invite', { email, role, name: name || '', base }); }
  catch (e) { err = e.message; out = e.out || null; if (e.code === 'unauthorized') { toast('Only an owner or admin can invite users'); return; } }
  let url = out && out.link;
  if (!url) {
    const { data: token, error } = await cloud.sb.rpc('opsboss_invite_create', { p_email: email, p_role: role, p_name: name || null });
    if (error) { if (!seatLimitModal(error.message)) toast(error.message); return; }
    url = base + '?invite=' + token;
  }
  const sent = !!(out && out.ok), co = db.settings.company || 'Tasquill', first = (name || '').split(' ')[0] || 'there';
  const msg = `Hi ${first}, you're invited to ${co}'s Tasquill. Open this link, choose a password and you're in: ${url}`;
  cloud.aclForce = true; ROUTES['settings:after'] && $('#acl') && ROUTES['settings:after'](); billingAfterTeamChange();
  if (sent) toast(`Invitation emailed to ${email}`);
  const why = !sent ? (out && out.error === 'not_configured' || /set up/.test(err) ? 'Email sending isn’t set up yet (Resend), so the invitation wasn’t emailed.' : `The email couldn’t be sent${(out && out.message) || err ? ': ' + esc((out && out.message) || err) : ''}.`) : '';
  modal({ title: sent ? `Invitation sent to ${esc(name || email)}` : `Invite link for ${esc(name || email)}`, body: sent
    ? `<div class="auth-msg ok mb" id="ivSent">✓ We emailed <b>${esc(email)}</b> (${ROLE_LABEL[role]}). They click <b>Create my password</b>, choose it and their account opens automatically. The link works once and expires in 14 days.</div><details><summary class="small muted">Backup: copy the link</summary><input class="inp mt" readonly value="${esc(url)}" onclick="this.select()"><div class="row mt"><button class="btn" data-act="portalCopy" data-url="${esc(url)}">Copy link</button><a class="btn" href="sms:?body=${encodeURIComponent(msg)}">✉ Text</a></div></details>`
    : `<div class="auth-msg bad mb" id="ivNotSent">${why} Send them this personal link instead — they open it, choose a password and they’re in.</div><input class="inp" readonly value="${esc(url)}" onclick="this.select()"><div class="row mt"><button class="btn primary" data-act="portalCopy" data-url="${esc(url)}">Copy link</button><a class="btn" href="sms:?body=${encodeURIComponent(msg)}">✉ Text</a><a class="btn" href="mailto:${esc(email)}?subject=${encodeURIComponent(`Your invite to ${co} Tasquill`)}&body=${encodeURIComponent(msg)}">@ Email</a></div>`,
    foot: '<button class="btn" data-dismiss>Done</button>' });
}
async function joinScreen(token) {
  const el = $('#auth'); el.hidden = false;
  const logo = `<div class="logo" style="width:44px;height:44px">${LOGO_GLYPH}</div>`;
  el.innerHTML = `<div class="auth-card">${logo}<h1>Join Tasquill</h1><p>Checking your invitation…</p></div>`;
  const { data: inv, error } = await cloud.sb.rpc('opsboss_invite_info', { p_token: token });
  const clearUrl = () => history.replaceState(null, '', location.pathname + location.hash);
  if (error || !inv || inv.error) { clearUrl(); authScreen('login', 'This invite link is invalid, already used or expired. Ask your admin for a new one — or sign in if you already joined.'); return; }
  el.innerHTML = `<div class="auth-card">${logo}<h1>Join ${esc(inv.company || 'Tasquill')}</h1><p>You’re invited as <b>${ROLE_LABEL[inv.role] || inv.role}</b>.</p><form id="jForm">
    <label class="f">Email<input value="${esc(inv.email)}" disabled></label>
    <label class="f">Your name<input name="name" autocomplete="name" required value="${esc(inv.name || '')}"></label>
    <label class="f">Choose a password<input name="password" type="password" minlength="8" autocomplete="new-password" required placeholder="At least 8 characters"></label>
    <button class="btn primary full" id="jSubmit">Join and sign in</button><div id="jErr"></div></form></div>`;
  $('#jForm').onsubmit = async ev => {
    ev.preventDefault();
    const f = ev.target, btn = $('#jSubmit'), password = f.password.value;
    btn.disabled = true; btn.textContent = 'One moment…';
    let out = {};
    try { const r = await fetch(`${CFG.url}/functions/v1/opsboss-accept-invite`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key }, body: JSON.stringify({ token, name: f.name.value.trim(), password }) }); out = await r.json(); } catch (e) { out = { error: 'network' }; }
    if (!out.ok) { btn.disabled = false; btn.textContent = 'Join and sign in'; $('#jErr').innerHTML = `<div class="auth-msg bad" style="margin-top:10px">${{ invalid: 'This invite link is invalid or expired.', password: 'Use a password with at least 8 characters.', network: 'Could not reach the server. Check your connection.' }[out.error] || esc(out.message || 'Something went wrong. Please try again.')}</div>`; return; }
    clearUrl();
    if (out.existing) { authScreen('login', `You’re on the team! You already had an account for ${esc(out.email)} — sign in with Google or your existing password (or use “Forgot your password?”).`, 'ok'); const e = $('#aForm [name=email]'); if (e) e.value = out.email; return; }
    const { error: se } = await cloud.sb.auth.signInWithPassword({ email: out.email, password });
    if (se) { authScreen('login', 'Account created — please sign in.', 'ok'); return; }
    const { data } = await cloud.sb.auth.getUser(); if (data.user) enter(data.user);
  };
}

/* ───────────── Arranque y login ───────────── */
function renderUserBox() {
  const b = $('#userBox'); if (!b) return;
  const theme = `<button class="icon-btn" id="themeBtn" aria-label="Switch light or dark theme" title="Theme">${ico('moon')}</button>`;
  if (cloud.on) {
    const em = (cloud.user && cloud.user.email) || '', mem = (cloud.members || []).find(m => m.email === em), nm = (tech(cloud.techId) || {}).name || (mem && mem.name) || em.split('@')[0];
    b.innerHTML = `<div class="me-box"><span class="me-av" aria-hidden="true">${esc(initials(nm))}</span><div class="me-txt"><div class="me-name em" title="${esc(em)}">${esc(nm)}</div><div class="me-role">${esc(ROLE_LABEL[cloud.role] || '')}${cloud.company && cloud.company.name ? ' · ' + esc(cloud.company.name) : ''}</div></div><div class="me-acts">${theme}<button class="icon-btn" data-act="signOut" aria-label="Sign out" title="Sign out">${ico('logout')}</button></div></div>`;
  } else if (CFG.url) b.innerHTML = `<div class="me-box"><span class="me-av" aria-hidden="true">D</span><div class="me-txt"><div class="me-name">Demo mode</div><div class="me-role"><button class="btn ghost sm" data-act="exitDemo" style="padding:0;min-height:0">Sign in</button></div></div><div class="me-acts">${theme}</div></div>`;
  else b.innerHTML = `<div class="me-box"><div class="me-txt"></div><div class="me-acts">${theme}</div></div>`;
}
function start() { p3Init(); p4Init(); setTimeout(() => permitSweep().then(rebateSweep).catch(() => {}), 4000); if (!window.__psTimer) window.__psTimer = setInterval(() => permitSweep().then(rebateSweep).catch(() => {}), 600000); if (cloud.on) { setTimeout(() => { uqRefresh(); uqFlush(); }, 2500); if (!window.__uqTimer) window.__uqTimer = setInterval(() => uqFlush(), 120000); } if (cloud.on) cloud.sb.from('opsboss_members').select('name,email').then(({ data }) => { cloud.members = data || []; renderUserBox(); }); setTimeout(alertScan, 4000); if (!window.__alTimer) window.__alTimer = setInterval(alertScan, 30 * 60 * 1000); renderUserBox(); renderInstall(); render(); setTimeout(processPortal, 1200); setTimeout(processGhlLeads, 1400); setTimeout(wfTimers, 1500); if (!window.__wfTimer) window.__wfTimer = setInterval(wfTimers, 60 * 1000); }
function authScreen(mode = 'login', msg = '', kind = 'bad') {
  const el = $('#auth'); el.hidden = false;
  const logo = `<div class="logo" style="width:44px;height:44px">${LOGO_GLYPH}</div>`;
  const note = msg ? `<div class="auth-msg ${kind}">${msg}</div>` : '';
  if (mode === 'loading') { el.innerHTML = `<div class="auth-card">${logo}<h1>Tasquill</h1><p>Loading your data…</p></div>`; return; }
  if (mode === 'noaccess' || mode === 'setup') {
    el.innerHTML = `<div class="auth-card">${logo}<h1>${mode === 'setup' ? 'Database setup needed' : 'No access yet'}</h1>${note}<p>${mode === 'setup' ? 'Run <code>opsboss/supabase/schema.sql</code> in the Supabase SQL Editor and reload this page.' : `Your account <b>${esc(cloud.user && cloud.user.email)}</b> hasn’t been invited to Tasquill yet. Ask your admin to send you an invite link (Settings → Team & access → 🔗 Invite link) and open it.`}</p><div class="row"><button class="btn" id="aRetry">Retry</button><button class="btn" id="aOut">Sign out</button><button class="btn ghost" id="aDemo">View demo</button></div></div>`;
    $('#aRetry').onclick = () => location.reload();
    $('#aOut').onclick = async () => { await cloud.sb.auth.signOut(); location.reload(); };
    $('#aDemo').onclick = enterDemo;
    return;
  }
  const titles = { login: ['Sign in', 'Sign in with your Tasquill account.', 'Sign in'], signup: ['Create account', 'Use the email you were invited with.', 'Create account'], magic: ['Magic link', 'We’ll email you a link to sign in without a password.', 'Send link'], reset: ['Reset password', 'We’ll email you a link to set a new one.', 'Send link'], newpass: ['New password', 'Enter your new password.', 'Save'] }[mode];
  const needEmail = mode !== 'newpass', needPass = ['login', 'signup', 'newpass'].includes(mode);
  el.innerHTML = `<div class="auth-card">${logo}<h1>${titles[0]}</h1><p>${titles[1]}</p>${note}${mode === 'login' ? '<div id="aSso"></div>' : ''}<form id="aForm">
    ${mode === 'signup' ? '<label class="f">Name<input name="name" autocomplete="name" required></label>' : ''}
    ${needEmail ? '<label class="f">Email<input name="email" type="email" autocomplete="email" required></label>' : ''}
    ${needPass ? `<label class="f">Password<input name="password" type="password" minlength="8" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required></label>` : ''}
    <button class="btn primary full" id="aSubmit">${titles[2]}</button></form>
    <div class="links">${mode !== 'login' ? '<button data-m="login">← Sign in</button>' : ''}${mode === 'login' ? '<button data-m="magic">Magic link</button><button data-m="reset">Forgot your password?</button>' : ''}</div>
    <div class="links" style="border-top:1px solid var(--border);padding-top:12px"><button id="aDemo">Try it with demo data →</button>${isStandalone() ? '' : '<button id="aInstall">📲 Install app</button>'}</div></div>`;
  $$('[data-m]', el).forEach(b => b.onclick = () => authScreen(b.dataset.m));
  if (mode === 'login') googleEnabled().then(on => {
    const box = $('#aSso'); if (!on || !box) return;
    box.innerHTML = `<button type="button" class="btn full sso-g" id="aGoogle"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Continue with Google</button><div class="sso-or"><span>or use email</span></div>`;
    $('#aGoogle').onclick = async () => {
      const b = $('#aGoogle'); b.disabled = true;
      const { error } = await cloud.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
      if (error) authScreen('login', esc(error.message));
    };
  });
  $('#aDemo').onclick = enterDemo;
  if ($('#aInstall')) $('#aInstall').onclick = doInstall;
  $('#aForm').onsubmit = async ev => {
    ev.preventDefault();
    const f = ev.target, btn = $('#aSubmit'), redirect = location.origin + location.pathname;
    btn.disabled = true; btn.textContent = 'One moment…';
    const email = f.email ? f.email.value.trim() : '', password = f.password ? f.password.value : '';
    let r;
    if (mode === 'login') r = await cloud.sb.auth.signInWithPassword({ email, password });
    if (mode === 'signup') r = await cloud.sb.auth.signUp({ email, password, options: { data: { name: f.name.value.trim() }, emailRedirectTo: redirect } });
    if (mode === 'magic') r = await cloud.sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect, shouldCreateUser: false } });
    if (mode === 'reset') r = await cloud.sb.auth.resetPasswordForEmail(email, { redirectTo: redirect });
    if (mode === 'newpass') r = await cloud.sb.auth.updateUser({ password });
    if (r.error) { authScreen(mode, esc(r.error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : /fetch|network/i.test(r.error.message) ? 'Could not reach the server. Check your internet connection.' : r.error.message)); return; }
    if (mode === 'signup' && !r.data.session) { authScreen('login', 'Account created. Check your email to confirm it, then sign in.', 'ok'); return; }
    if (mode === 'magic' || mode === 'reset') { authScreen('login', 'Done — check your email and open the link.', 'ok'); return; }
    if (mode === 'newpass') toast('Password updated');
    const { data } = await cloud.sb.auth.getUser(); if (data.user) enter(data.user);
  };
}
// ¿Está activado "Sign in with Google" en Supabase (Authentication → Providers)? Si no, el botón no se muestra.
let googleOn = null;
async function googleEnabled() {
  if (googleOn !== null) return googleOn;
  try { const r = await fetch(`${CFG.url}/auth/v1/settings`, { headers: { apikey: CFG.key } }); const d = await r.json(); googleOn = !!(d.external && d.external.google); } catch (e) { googleOn = false; }
  return googleOn;
}
function enterDemo() {
  try { localStorage.setItem('opsboss.mode', 'demo'); } catch (e) { /* ignore */ }
  cloud.on = false; db = load(); $('#auth').hidden = true; setSync('local', 'Demo mode: data is stored only in this browser.'); start();
}
async function enter(user) {
  if (cloud.entering || cloud.on) return; cloud.entering = true;
  cloud.user = user; authScreen('loading');
  try {
    const { data: role, error } = await cloud.sb.rpc('opsboss_claim');
    if (error) { authScreen('setup', esc(error.message)); return; }
    if (!role) { authScreen('noaccess'); return; }
    cloud.role = role;
    try { const { data: acc } = await cloud.sb.rpc('opsboss_my_access'); cloud.perms = (acc && acc.perms) || null; cloud.techId = (acc && acc.techId) || ''; cloud.company = (acc && acc.company) || null; cloud.billing = (acc && acc.billing) || null; cloud.superadmin = !!(acc && acc.superadmin); } catch (e) { cloud.perms = null; }
    await ghlLoadConfig();
    const { d, count } = await cloudLoad();
    db = d; migrateComp(db);
    cloud.shadow = snapshot();
    migrateEn(db);
    if (!db.settings) { const b = blankDb(); db.settings = b.settings; if (!db.pricebook.length) db.pricebook = b.pricebook; }
    if (db.settings.template === 'pending' && canAdmin()) applyTemplate();
    if (count && !db.workflows.length && !db.settings.wfSeeded) { db.workflows = wfTemplates().slice(0, 6).map(t => wfFromTemplate(t)); db.settings.wfSeeded = true; }
    cloud.on = true; $('#auth').hidden = true; setSync('ok');
    if (!location.hash || location.hash === '#/' || location.hash === '#/dashboard' || location.hash === '#/mywork') location.hash = '#/home';
    subscribe(); start(); sync();
    if (!count && canAdmin()) firstRun();
  } catch (e) { authScreen('setup', esc(e.message || String(e))); } finally { cloud.entering = false; }
}
// Empresa nueva (creada desde Companies): plantilla editable sin datos de otra empresa —
// pipelines de Solar/HVAC/Roofing, workflows básicos, price book inicial y contrato genérico.
function applyTemplate() {
  const b = blankDb(), cur = db.settings || {};
  db.settings = { ...b.settings, company: cur.company || (cloud.company && cloud.company.name) || 'My company', phone: '', email: '', address: '', license: '', website: '', taxRate: num(cur.taxRate), counters: cur.counters || b.settings.counters, lang: 'en', wfSeeded: true,
    pricing: { brand: { color: '#0b2545', accent: '#f5a524', logo: '', web: '' } } };
  db.settings = JSON.parse(JSON.stringify(db.settings).replace(/, nexispower\.com/g, ''));
  if (!db.pricebook.length) db.pricebook = b.pricebook;
  if (!db.workflows.length) db.workflows = wfTemplates().slice(0, 6).map(t => wfFromTemplate(t));
  setTimeout(() => toast('Welcome! Add your logo and company info in Settings → Company'), 1200);
}
function firstRun() {
  let local = null; try { const raw = localStorage.getItem(STORE_KEY); if (raw) local = JSON.parse(raw); } catch (e) { /* ignore */ }
  modal({ title: 'Welcome to Tasquill in the cloud', body: `<p>The database is empty. How would you like to start?</p><div class="grid" style="gap:10px">
    ${local && local.customers ? `<button class="btn" data-fr="local" style="justify-content:flex-start">⇧ Upload this browser’s data <span class="muted small">(${local.customers.length} customers, ${local.jobs.length} jobs)</span></button>` : ''}
    <button class="btn" data-fr="blank" style="justify-content:flex-start">✦ Start blank <span class="muted small">(with a starter price book)</span></button>
    <button class="btn" data-fr="demo" style="justify-content:flex-start">◧ Load demo data <span class="muted small">(to try it with your team)</span></button></div>`,
    onMount(bg, close) { bg.addEventListener('click', e => { const b = e.target.closest('[data-fr]'); if (!b) return; const k = b.dataset.fr; db = k === 'local' ? normalize(local) : k === 'demo' ? seed() : { ...blankDb(), settings: db.settings, pricebook: db.pricebook }; db.settings.wfSeeded = true; COLLS.forEach(c => db[c] = db[c] || []); log('Database initialized'); close(); save(); render(); toast('Done ✓'); }); },
  });
}
async function boot() {
  let demo = false; try { demo = localStorage.getItem('opsboss.mode') === 'demo' || new URLSearchParams(location.search).has('demo'); } catch (e) { /* ignore */ }
  if (!CFG.url || !window.supabase || !window.supabase.createClient) { cloud.on = false; db = load(); setSync('local', 'Local mode: data is stored only in this browser.'); start(); return; }
  cloud.sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'opsboss-auth' } });
  if (demo) { enterDemo(); return; }
  const inviteToken = new URLSearchParams(location.search).get('invite');
  if (inviteToken && /^[a-f0-9]{64}$/.test(inviteToken)) { await cloud.sb.auth.signOut().catch(() => {}); joinScreen(inviteToken); return; }
  // Regreso de Google con error (p. ej. el usuario canceló): Supabase lo deja en el hash.
  let ssoErr = ''; { const h = new URLSearchParams(location.hash.replace(/^#/, '')); if (!location.hash.startsWith('#/') && (h.get('error_description') || h.get('error'))) { ssoErr = h.get('error_description') || h.get('error'); history.replaceState(null, '', location.pathname + location.search); } }
  cloud.sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { setTimeout(() => authScreen('newpass'), 0); return; }
    if (ev === 'SIGNED_IN' && session && !cloud.on) setTimeout(() => enter(session.user), 0);
  });
  const { data: { session } } = await cloud.sb.auth.getSession();
  if (session) enter(session.user); else if (!cloud.entering) authScreen('login', ssoErr ? esc('Google sign-in did not finish: ' + ssoErr) : '');
  window.addEventListener('beforeunload', e => { if (cloud.on && (cloud.busy || $('#syncStatus').classList.contains('saving'))) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('online', () => cloud.on && sync());
}

/* ═════════════ PHASE 3 — INTEGRATIONS, ACCOUNTING & AUTOMATION ═════════════ */
const hash36 = s => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36); };
const daysSince = d => d ? Math.floor((Date.now() - new Date(d).getTime()) / DAY) : 0;
const P3_COLLS = ['ledger', 'exceptions', 'runs', 'alerts', 'appts'];
const isFin = () => !cloud.on || ['owner', 'admin', 'finance'].includes(cloud.role);
const memberNames = () => [...new Set([...db.techs.map(t => t.name), ...(cloud.members || []).map(m => m.name || m.email)].filter(Boolean))].sort();

// ── Settings defaults ──
const LEAD_SOURCE_DEFAULTS = [
  { key: 'web', label: 'Website', sources: 'website, web form, web, organic, nexispower.com', division: 'auto', pipeline: 'marketing' },
  { key: 'meta', label: 'Meta (Facebook / Instagram)', sources: 'facebook, instagram, meta, fb, ig, paid social', division: 'auto', pipeline: 'marketing' },
  { key: 'hvac_forms', label: 'HVAC forms', formNames: 'hvac, heat pump', division: 'hvac', pipeline: 'marketing' },
  { key: 'solar_cal', label: 'Solar calendar', calendarNames: 'solar', division: 'solar', pipeline: 'marketing' },
  { key: 'lef2026v2', label: 'Last English Form 2026 (v2)', formNames: 'last english form 2026 (v2), last english form 2026 v2', division: 'auto', pipeline: 'marketing', lang: 'en' },
];
const ALERT_DEFAULTS = { taskEscalateDays: 2, blockedDays: 3, permitDays: 21, interconnectDays: 30, leadHours: 4, doneNotInvoicedDays: 2, poPendingDays: 1, dayCapacity: 10, escalateTo: '' };
const COMM_PAY = { signed: 'Contract signed', installed: 'Installation complete', collected50: '50% collected', collected: 'Paid in full' };
function p3Init() {
  P3_COLLS.forEach(k => db[k] = db[k] || []);
  const s = db.settings || (db.settings = {});
  if (!s.leadSources) s.leadSources = JSON.parse(JSON.stringify(LEAD_SOURCE_DEFAULTS).replace(/, nexispower\.com/g, cloud.company && !cloud.company.home ? '' : '$&'));
  s.alertRules = { ...ALERT_DEFAULTS, ...(s.alertRules || {}) };
  if (!s.overhead) s.overhead = { mode: 'pct_revenue', pct: 10, flat: 0, note: 'Company overhead (office, vehicles, insurance, marketing) allocated as a % of each project’s contract value.' };
  if (!s.commRules) s.commRules = [{ id: uid(), name: 'Sales rep — standard', division: 'any', basis: 'gross', rate: 10, flat: 0, payWhen: 'installed', from: '2026-01-01', to: '', createdAt: iso(new Date()), createdBy: 'system' }];
  if (s.outboundLive == null) s.outboundLive = false;
}

// ── Run log (registro de ejecuciones) ──
function runLog(kind, detail, extra = {}) {
  p3Init();
  const r = { id: 'r-' + uid(), kind, system: 'OpsBoss', ts: iso(new Date()), status: 'ok', detail, by: me(), attempts: 1, ...extra };
  db.runs.unshift(r);
  if (db.runs.length > 500) db.runs = db.runs.slice(0, 500);
  return r;
}
const RUN_ST = { ok: ['OK', 'ok'], duplicate: ['Skipped (duplicate)', ''], warning: ['Warning', 'warn'], error: ['Failed', 'bad'], test: ['Test mode', 'info'], blocked: ['Blocked (consent)', 'warn'] };
const recentRun = (key, mins = 10) => (db.runs || []).find(r => r.key === key && Date.now() - new Date(r.ts) < mins * 60000);

// ── Alerts ──
function alertsAll() {
  p3Init();
  const R = db.settings.alertRules, out = [], today = ymd(new Date());
  const add = a => out.push({ level: 1, ...a });
  (db.tasks || []).filter(t => !t.done && t.due < today && t.wf !== 'Alert escalation').forEach(t => { const age = Math.floor((sod(new Date()) - parseLocal(t.due, '00:00')) / DAY); add({ key: 'task:' + t.id, kind: 'Overdue task', sev: age >= R.taskEscalateDays ? 'bad' : 'warn', title: t.title, text: `${age} day${age === 1 ? '' : 's'} overdue${t.assignee ? ' · ' + ((tech(t.assignee) || {}).name || t.assignee) : ' · unassigned'}`, href: '#/tasks', age, owner: (tech(t.assignee) || {}).name || t.assignee || '', level: age >= R.taskEscalateDays * 2 ? 3 : age >= R.taskEscalateDays ? 2 : 1 }); });
  db.jobs.filter(j => j.status !== 'cancelled' && !(j.ops && j.ops.closed)).forEach(j => {
    projInit(j);
    j.blockers.filter(b => !b.resolvedAt).forEach(b => { const age = daysSince(b.ts || b.createdAt); if (age >= R.blockedDays || (b.followUp && b.followUp <= today)) add({ key: 'blk:' + j.id + ':' + b.id, kind: 'Blocked project', sev: age >= R.blockedDays * 2 ? 'bad' : 'warn', title: `${j.number} blocked ${age} d: ${b.reason}`, text: `${b.owner ? 'Owner ' + b.owner : 'No owner'}${b.followUp ? ' · follow up ' + fDate(parseLocal(b.followUp)) : ''}`, href: '#/job/' + j.id, age, owner: b.owner || '', level: age >= R.blockedDays * 2 ? 3 : 2 }); });
    if (canMoney() && (j.status === 'completed' || j.ops.closed)) { const F = finOf(j), age = daysSince(j.completedAt || j.start); if (F.unbilled > 0.009 && age >= R.doneNotInvoicedDays) add({ key: 'unbilled:' + j.id, kind: 'Done, not invoiced', sev: 'bad', title: `${j.number} completed ${age} d ago — ${money(F.unbilled)} not invoiced`, text: cust(j.customerId).name, href: '#/job/' + j.id, age, level: 2 }); }
  });
  db.permits.filter(p => p.status === 'submitted' && p.submitted).forEach(p => { const lim = permitSla(p), age = Math.floor((Date.now() - parseLocal(p.submitted, '00:00')) / DAY); const j = db.jobs.find(x => x.id === p.jobId); if (age > lim) add({ key: 'permit:' + p.id, kind: 'Permit delayed', sev: 'bad', title: `${p.type} permit pending ${age} days (limit ${lim})`, text: `${p.jurisdiction || ''}${j ? ' · ' + j.number + ' · ' + cust(j.customerId).name : ''}`, href: j ? '#/job/' + j.id : '#/permits', age, level: age > lim * 1.5 ? 3 : 2 }); });
  db.permits.filter(p => p.status === 'rejected').forEach(p => { const j = db.jobs.find(x => x.id === p.jobId); add({ key: 'permitrej:' + p.id, kind: 'Permit corrections', sev: 'warn', title: `${p.type} permit needs corrections`, text: j ? j.number + ' · ' + cust(j.customerId).name : '', href: '#/permits', age: 0 }); });
  db.leads.filter(l => ['new', 'warm'].includes(l.stage)).forEach(l => { const h = (Date.now() - new Date(l.createdAt)) / 36e5; if (h >= R.leadHours) add({ key: 'lead:' + l.id, kind: 'Lead not contacted', sev: h >= 24 ? 'bad' : 'warn', title: `${cust(l.customerId).name} waiting ${h >= 48 ? Math.floor(h / 24) + ' days' : Math.floor(h) + ' h'}`, text: `${l.title} · ${l.source || ''}${l.owner ? ' · ' + ((tech(l.owner) || {}).name || l.owner) : ' · no owner'}`, href: '#/pipeline', age: Math.floor(h / 24), owner: (tech(l.owner) || {}).name || l.owner || '', level: h >= 48 ? 3 : h >= 24 ? 2 : 1 }); });
  if (canMoney()) {
    db.invoices.filter(i => invStatus(i) === 'overdue').forEach(i => { const age = Math.floor((Date.now() - parseLocal(i.due, '00:00')) / DAY); add(i.disputed ? { key: 'disp:' + i.id, kind: 'Disputed invoice', sev: 'info', title: `${i.number} disputed — reminders paused`, text: `${cust(i.customerId).name} · ${money(invBal(i))}`, href: '#/invoice/' + i.id, age } : { key: 'inv:' + i.id, kind: 'Overdue invoice', sev: 'bad', title: `${i.number} overdue ${age} d · ${money(invBal(i))}`, text: `${cust(i.customerId).name}${i.payer ? ' · payer ' + i.payer : ''}`, href: '#/invoice/' + i.id, age, level: age > 30 ? 3 : age > 14 ? 2 : 1 }); });
    (db.pos || []).filter(p => p.status === 'pending' && daysSince(p.createdAt) >= R.poPendingDays).forEach(p => add({ key: 'po:' + p.id, kind: 'Approval needed', sev: 'warn', title: `PO ${p.number} · ${p.vendor} · ${money(p.amount)} waiting for approval`, text: (db.jobs.find(j => j.id === p.projectId) || {}).number || '', href: '#/purchasing', age: daysSince(p.createdAt), level: 2 }));
  }
  const tmr = ymd(addDays(new Date(), 1));
  (db.appts || []).filter(a => a.status === 'booked' && a.start && ymd(a.start) <= tmr && new Date(a.start) >= new Date()).forEach(a => { const t = (db.tasks || []).find(x => x.id === a.prepTaskId); if (!t || !t.done) add({ key: 'appt:' + a.id, kind: 'Visit tomorrow', sev: 'info', title: `${a.title}`, text: `${fDay(a.start)} ${fTime(a.start)} · prep not done`, href: '#/schedule', age: 0 }); });
  calConflicts().forEach(c => add({ key: 'cal:' + c.key, kind: 'Schedule conflict', sev: 'warn', title: c.title, text: c.text, href: '#/schedule', age: 0 }));
  if (isFin()) { const ex = exceptionsOpen(); if (ex.length) add({ key: 'exc:count', kind: 'Accounting exceptions', sev: 'warn', title: `${ex.length} accounting exception${ex.length > 1 ? 's' : ''} to review`, text: [...new Set(ex.map(e => EXC_KIND[e.kind]))].join(' · '), href: '#/exceptions', age: 0 }); }
  (db.alerts || []).filter(a => a.kind && a.kind !== 'ack' && !(a.readBy || []).includes(me()) && daysSince(a.ts) < 14).forEach(a => add({ key: 'note:' + a.id, kind: a.kind === 'lead.new' ? 'New lead' : a.kind === 'ticket.new' ? 'Service request' : 'Notice', sev: a.sev || 'info', title: a.title, text: a.text, href: a.link ? ({ lead: '#/pipeline', job: '#/job/', invoice: '#/invoice/', ticket: '#/ticket/' }[a.link.kind] || '#/') + (['job', 'invoice', 'ticket'].includes(a.link.kind) ? a.link.id : '') : '#/alerts', age: daysSince(a.ts), stored: a.id }));
  p4Alerts(add);
  const acks = new Map((db.alerts || []).filter(a => a.kind === 'ack').map(a => [a.ackKey, a]));
  return out.map(a => { const k = acks.get(a.key); return { ...a, acked: !!(k && (!k.until || k.until > iso(new Date())) && (k.level || 1) >= (a.level || 1)) }; }).sort((a, b) => ({ bad: 0, warn: 1, info: 2 }[a.sev] - { bad: 0, warn: 1, info: 2 }[b.sev]) || b.age - a.age);
}
const LVL = { 1: 'Owner', 2: 'Manager', 3: 'Direction' };
ROUTES.alerts = () => {
  const all = alertsAll(), show = state.filters.alAll ? all : all.filter(a => !a.acked);
  const groups = {}; show.forEach(a => (groups[a.kind] = groups[a.kind] || []).push(a));
  return head('Alerts', `${all.filter(a => !a.acked).length} open · escalation: owner → manager → direction by age (rules in Settings)`, `<button class="btn" data-act="filt" data-f="alAll" data-v="${state.filters.alAll ? '' : '1'}">${state.filters.alAll ? 'Hide acknowledged' : 'Show acknowledged'}</button><button class="btn" data-act="alertScan">↻ Run escalation now</button>`) +
    (Object.entries(groups).map(([k, list]) => `<div class="card mb"><div class="card-h"><h3>${esc(k)} <span class="muted small">${list.length}</span></h3></div><div class="card-b">${list.map(a => `<div class="list-item"><span class="pill ${a.sev}">${a.sev === 'bad' ? '●' : a.sev === 'warn' ? '▲' : 'i'}</span><div style="flex:1;min-width:0"><a href="${a.href}" class="b small">${esc(a.title)}</a><div class="small muted">${esc(a.text || '')}${a.level > 1 ? ` · <b>escalated to ${LVL[a.level]}</b>` : ''}</div></div>${a.acked ? '<span class="pill">Acknowledged</span>' : `<button class="btn sm" data-act="alertAck" data-k="${esc(a.key)}" data-l="${a.level || 1}" ${a.stored ? `data-s="${a.stored}"` : ''}>✓ Got it</button><button class="btn sm ghost" data-act="alertSnooze" data-k="${esc(a.key)}" title="Snooze 1 day">⏰</button>`}</div>`).join('')}</div></div>`).join('') || '<div class="card"><div class="empty">No alerts — everything is on track ✓</div></div>');
};
// Escalación: crea (una sola vez por alerta y nivel) una tarea para el responsable del nivel.
async function alertScan(manual) {
  if (!db) return; p3Init();
  if (cloud.on) { try { const { data: mine } = await cloud.sb.rpc('opsboss_lock', { p_key: 'alert-scan:' + ymd(new Date()) + ':' + new Date().getHours() + (manual ? ':' + uid() : '') }); if (!mine) return; } catch (e) { return; } }
  const R = db.settings.alertRules; let n = 0;
  // Una tarea de escalación nunca se vuelve a escalar (antes se escalaban a sí mismas en bucle), y máximo 25 por pasada.
  // Tampoco se escalan tareas con más de 30 días de atraso (pendientes viejos importados): se ven en Alerts, sin crear tareas.
  const escTasks = (db.tasks || []).filter(t => t.wf === 'Alert escalation'), escIds = new Set(escTasks.map(t => 'task:' + t.id));
  const dedupes = new Set((db.tasks || []).map(t => t.dedupe).filter(Boolean));
  const openEsc = escTasks.filter(t => !t.done).length, ESC_MAX = 150;
  if (openEsc >= ESC_MAX) { runLog('alerts.scan', `Alert scan paused: ${openEsc} escalation tasks are still open (limit ${ESC_MAX}). Close some to resume.`, { key: 'alerts.scan', status: 'warning' }); save(); if (manual) toast(`Escalation paused — ${openEsc} escalation tasks are still open`); return; }
  for (const a of alertsAll()) {
    if (a.level < 2 || a.acked || escIds.has(a.key) || /^Escalated \(/.test(a.title || '') || (a.kind === 'Overdue task' && (a.age || 0) > 30)) continue;
    if (n >= 25 || openEsc + n >= ESC_MAX) break;
    const dedupe = 'esc:' + a.key + ':L' + a.level;
    if (dedupes.has(dedupe)) continue;
    dedupes.add(dedupe);
    const who = a.level >= 3 ? (R.directionName || R.escalateTo) : (R.escalateTo || '');
    const t = db.techs.find(x => x.name === who);
    db.tasks.unshift({ id: uid(), title: `Escalated (${LVL[a.level]}): ${a.title}`, notes: a.text, due: ymd(new Date()), assignee: t ? t.id : '', done: false, wf: 'Alert escalation', createdAt: iso(new Date()), dedupe, link: null });
    n++;
  }
  runLog('alerts.scan', `Alert scan: ${n} escalation task${n === 1 ? '' : 's'} created`, { key: 'alerts.scan', status: 'ok' });
  save(); if (manual) { toast(`${n} escalation task${n === 1 ? '' : 's'} created`); render(); }
}

// ── Calendar conflicts ──
function calConflicts() {
  const R = (db.settings.alertRules || ALERT_DEFAULTS), out = [], from = addDays(sod(new Date()), -1), to = addDays(new Date(), 45);
  const jobs = db.jobs.filter(j => j.start && j.status !== 'cancelled' && j.status !== 'completed' && new Date(j.start) >= from && new Date(j.start) <= to);
  for (const t of db.techs) {
    const mine = jobs.filter(j => (j.techIds || []).includes(t.id)).sort((a, b) => new Date(a.start) - new Date(b.start));
    for (let i = 0; i < mine.length; i++) for (let k = i + 1; k < mine.length; k++) { const a = mine[i], b = mine[k]; if (new Date(b.start) < jobEnd(a) && sameDay(a.start, b.start)) out.push({ key: 'dbl:' + t.id + ':' + a.id + ':' + b.id, jobs: [a.id, b.id], title: `${t.name} double-booked ${fDay(a.start)}`, text: `${a.number} ${fTime(a.start)}–${fTime(jobEnd(a))} overlaps ${b.number} ${fTime(b.start)}` }); }
    const byDay = {}; mine.forEach(j => { const d = ymd(j.start); byDay[d] = (byDay[d] || 0) + num(j.duration); });
    Object.entries(byDay).forEach(([d, h]) => { if (h > R.dayCapacity) out.push({ key: 'cap:' + t.id + ':' + d, jobs: mine.filter(j => ymd(j.start) === d).map(j => j.id), title: `${t.name} over capacity ${fDay(parseLocal(d))}`, text: `${h} h scheduled (capacity ${R.dayCapacity} h)` }); });
  }
  jobs.forEach(j => { const b = blockersOf(j); if (b.length) out.push({ key: 'blk:' + j.id, jobs: [j.id], title: `${j.number} scheduled while blocked`, text: b[0].reason }); });
  const ap = (db.appts || []).filter(a => a.status === 'booked' && a.start && a.assignedTo && new Date(a.start) >= from);
  for (let i = 0; i < ap.length; i++) for (let k = i + 1; k < ap.length; k++) { const a = ap[i], b = ap[k]; if (a.assignedTo === b.assignedTo && new Date(a.start) < new Date(b.end || new Date(new Date(b.start).getTime() + 36e5)) && new Date(b.start) < new Date(a.end || new Date(new Date(a.start).getTime() + 36e5))) out.push({ key: 'appt:' + a.id + ':' + b.id, jobs: [], title: `Overlapping visits for ${a.assignedTo}`, text: `${a.title} / ${b.title} · ${fDay(a.start)}` }); }
  return out;
}

// ── Commissions (versioned rules) ──
function commRuleFor(j, at) {
  const d = ymd(at || (j.fin && j.fin.budget && j.fin.budget.lockedAt) || j.createdAt || new Date());
  const rules = (db.settings.commRules || []).filter(r => r.from <= d && (!r.to || r.to >= d));
  return rules.find(r => r.division === j.division) || rules.find(r => r.division === 'any') || null;
}
function commPayable(j, r) {
  const F = finOf(j);
  if (r.payWhen === 'signed') return { ok: !!(j.fin.budget || j.estimateId), why: 'Contract signed' };
  if (r.payWhen === 'installed') { const ii = flowOf(j).findIndex(s => /install/.test(s[0])); return { ok: j.status === 'completed' || (ii >= 0 && stageIdx(j) > ii), why: 'Installation complete' }; }
  if (r.payWhen === 'collected50') return { ok: F.collected >= F.revenue * 0.5 - 0.01, why: `Collected ${pct(F.revenue ? F.collected / F.revenue : 0)} of 50%` };
  return { ok: F.revenue > 0 && F.collected >= F.revenue - 0.01, why: `Collected ${pct(F.revenue ? F.collected / F.revenue : 0)} of 100%` };
}
// Plan de cada vendedor (privado: owner/admin/finance): baseline de EPC para solar y % para HVAC.
const REP_TIERS = [['rep', 'Representative (new)', 3.30], ['elite', 'Elite', 3.00], ['exec', 'Executive', 2.65], ['ct', 'Connecticut', 3.25], ['custom', 'Custom', null]];
const repKey = rep => { const t = db.techs.find(x => String(x.name || '').trim().toLowerCase() === String(rep || '').trim().toLowerCase()); return t ? t.id : 'n:' + String(rep || '').trim().toLowerCase(); };
const repPlan = rep => ((db.settings.repPlans || {})[repKey(rep)]) || {};
// Monto de adders del proyecto (techo, eléctrico, árboles…): se restan de la comisión solar.
const projAdders = j => sumBy((j.items || []).filter(it => itemGroup(it) === 'adders'), it => num(it.qty) * num(it.price));
function commSimulate(j, rep) {
  projInit(j);
  const r = commRuleFor(j); if (!r) return null;
  const F = finOf(j), existing = sumBy(commsOf(j).filter(c => c.status !== 'void'), c => c.amount), plan = repPlan(rep), inp = j.commIn || {};
  if (r.basis === 'epc') {
    const watts = num(inp.watts) || Math.round(num(j.specs && j.specs.dcKw) * 1000);
    const sold = num(inp.soldEpc) || (watts ? Math.round(F.revenue / watts * 1000) / 1000 : 0);
    const base = plan.epc != null && plan.epc !== '' ? num(plan.epc) : (num(r.epc) || 3.30);
    const adders = projAdders(j), extra = num(inp.deduct), bonus = num(inp.bonus), share = inp.companyLead ? (num(r.companyPct) || 30) / 100 : 1;
    const over = Math.round((sold - base) * watts * 100) / 100;
    const amount = Math.max(0, Math.round((over * share - adders - extra + bonus) * 100) / 100);
    const trace = `(Sold EPC ${sold.toFixed(3)} − baseline ${base.toFixed(2)}) × ${watts.toLocaleString('en-US')} W = ${money2(over)}${share < 1 ? ` × ${Math.round(share * 100)}% (company-generated lead)` : ''}${adders ? ` − adders ${money2(adders)}` : ''}${extra ? ` − other deductions ${money2(extra)}` : ''}${bonus ? ` + bonus ${money2(bonus)}` : ''} = ${money2(amount)} · rule "${r.name}" effective ${r.from}`;
    return { rule: r, basisAmt: over, amount, rep, pay: commPayable(j, r), trace, epc: { watts, sold, base, adders, extra, bonus, share, over } };
  }
  const rate = plan.pct != null && plan.pct !== '' && r.basis === 'contract' && j.division === 'hvac' ? num(plan.pct) : num(r.rate);
  const basisAmt = r.basis === 'gross' ? F.gross + existing : F.revenue;
  const amount = Math.max(0, Math.round((basisAmt * rate / 100 + num(r.flat)) * 100) / 100);
  return { rule: r, basisAmt, amount, rep, rate, pay: commPayable(j, r), trace: `${r.basis === 'gross' ? 'Projected gross profit (before commissions)' : 'Approved contract value'} ${money2(basisAmt)} × ${rate}%${rate !== num(r.rate) ? ' (rep’s rate)' : ''}${num(r.flat) ? ' + ' + money2(r.flat) : ''} = ${money2(amount)} · rule "${r.name}" effective ${r.from}` };
}

function commModal(j) {
  if (!canRates()) { toast('Only owner, admin or finance can see commissions'); return; }
  const reps = memberNames();
  modal({ title: `Commission · ${j.number}`, body: `<label class="f">Sales rep<input class="inp" id="cmRep" list="cmReps" value="${esc(j.salesRep || '')}"><datalist id="cmReps">${reps.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label><div id="cmIn"></div><div id="cmOut" class="mt"></div>`, foot: `<button class="btn" data-dismiss>Close</button>${canApprove() ? '<button class="btn primary" id="cmOk">Approve commission</button>' : ''}`, onMount(bg, close) {
    const draw = () => { const s = commSimulate(j, $('#cmRep', bg).value); $('#cmOut', bg).innerHTML = s ? `<div class="card"><div class="card-b"><div class="kpi"><div class="l">Simulated commission</div><div class="v">${money2(s.amount)}</div></div><p class="small">${esc(s.trace)}</p><p class="small">Payable when: <b>${COMM_PAY[s.rule.payWhen]}</b> — ${s.pay.ok ? '<span class="pill ok">condition met</span>' : `<span class="pill warn">not yet (${esc(s.pay.why)})</span>`}</p><p class="small muted">Approving adds it to the project as a pending commission cost; marking it paid moves it to actual cost.</p></div></div>` : '<div class="auth-msg bad">No commission rule is effective for this project’s contract date and service. Add one in Commissions.</div>'; };
    $('#cmRep', bg).oninput = draw; draw();
    const cmIn = $('#cmIn', bg); cmIn.innerHTML = commEpcInputs(j, commSimulate(j, $('#cmRep', bg).value));
    cmIn.oninput = cmIn.onchange = e => { const el = e.target.closest('[data-cm]'); if (!el) return; j.commIn = j.commIn || {}; j.commIn[el.dataset.cm] = el.type === 'checkbox' ? el.checked : (el.value === '' ? '' : num(el.value)); save(); draw(); };
    const okb = $('#cmOk', bg); if (okb) okb.onclick = () => { const rep = $('#cmRep', bg).value.trim(); if (!rep) { toast('Choose the sales rep'); return; } const s = commSimulate(j, rep); if (!s) return; j.salesRep = rep; const repT = db.techs.find(t => String(t.name || '').trim().toLowerCase() === rep.toLowerCase()); if (repT) j.salesRepId = repT.id; compOf(j, true).commissions.push({ id: uid(), rep, repId: repT ? repT.id : '', ruleId: s.rule.id, ruleName: s.rule.name, ruleFrom: s.rule.from, basis: s.rule.basis, basisAmt: s.basisAmt, rate: s.rate != null ? s.rate : s.rule.rate, epc: s.epc || null, flat: s.rule.flat, amount: s.amount, payWhen: s.rule.payWhen, status: 'approved', approvedBy: me(), approvedAt: iso(new Date()), trace: s.trace }); hist(j, `Commission approved for ${rep}: ${money2(s.amount)} (${s.rule.name})`); runLog('commission.approve', `${j.number} · ${rep} · ${money2(s.amount)}`); close(); save(); render(); toast('Commission approved'); };
  } });
}
ROUTES.commissions = () => {
  if (!canRates()) return head('Commissions', '') + '<div class="card"><div class="empty">Restricted: only owner, admin and finance can see compensation.</div></div>';
  p3Init(); ensureCommDefaults();
  const rows = db.jobs.flatMap(j => commsOf(projInit(j)).map(c => ({ j, c, pay: commPayable(j, c) })));
  const rules = [...db.settings.commRules].sort((a, b) => a.name.localeCompare(b.name) || b.from.localeCompare(a.from));
  return head('Commissions', 'Versioned rules by effective date · simulate before approving · payable when the rule’s condition is met', '<button class="btn primary" data-act="commRuleNew">＋ Rule</button>') + `
  <div class="grid g4 mb">${kpi('Approved, not paid', money(sumBy(rows.filter(r => r.c.status === 'approved'), r => r.c.amount)))}${kpi('Payable now', money(sumBy(rows.filter(r => r.c.status === 'approved' && r.pay.ok), r => r.c.amount)))}${kpi('Paid', money(sumBy(rows.filter(r => r.c.status === 'paid'), r => r.c.amount)))}${kpi('Rules (all versions)', rules.length)}</div>
  ${repPlansCard()}${commRepSummary()}<div class="card mb"><div class="card-h"><h3>Project commissions</h3></div><div class="table-wrap"><table><thead><tr><th>Project</th><th>Rep</th><th>Rule</th><th class="right">Amount</th><th>Payable</th><th>Status</th><th></th></tr></thead><tbody>
  ${rows.map(({ j, c, pay }) => `<tr><td><a href="#/job/${j.id}">${j.number}</a> · ${esc(cust(j.customerId).name)}</td><td>${esc(c.rep)}</td><td class="small">${esc(c.ruleName)} (from ${esc(c.ruleFrom)})<div class="muted">${esc(c.trace || '')}</div></td><td class="right b">${money2(c.amount)}</td><td>${c.status === 'paid' ? '' : pay.ok ? '<span class="pill ok">Yes</span>' : `<span class="pill warn">${esc(pay.why)}</span>`}</td><td><span class="pill ${c.status === 'paid' ? 'ok' : c.status === 'void' ? '' : 'info'}">${c.status === 'approved' ? 'owed' : c.status}</span>${c.status === 'paid' ? `<div class="small muted">${c.paidAt ? esc(String(c.paidAt).slice(0, 10)) : ''}${c.payMethod ? ' · ' + esc(c.payMethod) : ''}${c.payRef ? ' · ' + esc(c.payRef) : ''}</div>` : ''}</td><td class="right">${c.status === 'approved' && canApprove() ? `<button class="btn sm ok" data-act="commPaid" data-id="${j.id}" data-c="${c.id}" ${pay.ok ? '' : 'title="Condition not met yet"'}>Mark paid</button><button class="btn sm ghost" data-act="commVoid" data-id="${j.id}" data-c="${c.id}">Void</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No commissions yet. Open a project → Financials → Commission to simulate and approve.</td></tr>'}
  </tbody></table></div></div>
  <div class="card"><div class="card-h"><h3>Rules & versions</h3></div><div class="table-wrap"><table><thead><tr><th>Rule</th><th>Service</th><th>Basis</th><th class="right">Rate</th><th class="right">Flat</th><th>Payable when</th><th>Effective</th><th></th></tr></thead><tbody>
  ${rules.map(r => `<tr><td class="b">${esc(r.name)}</td><td>${r.division === 'any' ? 'All' : DIV[r.division] ? DIV[r.division].name : r.division}</td><td>${r.basis === 'epc' ? `EPC over baseline (${(num(r.epc) || 3.3).toFixed(2)})` : r.basis === 'gross' ? 'Gross profit' : 'Contract value'}</td><td class="right">${r.basis === 'epc' ? '—' : num(r.rate) + '%'}</td><td class="right">${money2(r.flat)}</td><td>${COMM_PAY[r.payWhen]}</td><td>${esc(r.from)} → ${esc(r.to || 'open')}</td><td class="right">${!r.to ? `<button class="btn sm" data-act="commRuleVersion" data-r="${r.id}">New version</button>` : '<span class="small muted">superseded</span>'}</td></tr>`).join('')}
  </tbody></table></div><div class="card-b small muted">Rules are never edited in place: “New version” closes the current one the day before the new effective date, so past commissions keep the rule that applied when the contract was signed.</div></div>`;
};
function commRuleModal(base) {
  form({ title: base ? `New version · ${base.name}` : 'New commission rule', fields: [
    { k: 'name', label: 'Name', value: base ? base.name : '', required: true }, { k: 'division', label: 'Service', type: 'select', options: [['any', 'All services'], ...divOptions()], value: base ? base.division : 'any' },
    { k: 'basis', label: 'Basis', type: 'select', options: [['contract', 'Approved contract value × rate'], ['gross', 'Projected gross profit × rate'], ['epc', 'Solar: (sold EPC − rep baseline) × watts − adders']], value: base ? base.basis : 'contract' },
    { k: 'epc', label: 'Default baseline EPC ($/W) — EPC basis', type: 'number', step: '0.01', value: base && base.epc ? base.epc : 3.30 }, { k: 'companyPct', label: 'Rep share on company-generated leads (%) — EPC basis', type: 'number', value: base && base.companyPct ? base.companyPct : 30 },
    { k: 'rate', label: 'Rate (%)', type: 'number', step: '0.01', value: base ? base.rate : 5 }, { k: 'flat', label: 'Flat amount ($)', type: 'number', step: '0.01', value: base ? base.flat : 0 },
    { k: 'payWhen', label: 'Payable when', type: 'select', options: Object.entries(COMM_PAY), value: base ? base.payWhen : 'installed' },
    { k: 'from', label: 'Effective from', type: 'date', value: ymd(new Date()), required: true },
  ], onSave(v) {
    if (base && v.from <= base.from) { toast('The new version must start after ' + base.from); return false; }
    if (base) base.to = ymd(addDays(parseLocal(v.from), -1));
    db.settings.commRules.push({ id: uid(), ...v, rate: num(v.rate), flat: num(v.flat), epc: num(v.epc), companyPct: num(v.companyPct), to: '', createdAt: iso(new Date()), createdBy: me(), prevId: base ? base.id : null });
    runLog('commission.rule', `${base ? 'New version of' : 'New'} commission rule "${v.name}" from ${v.from}`);
  } });
}

// ── Ledger (QuickBooks) ──
const LEDGER_T = { invoice: 'Invoice', payment: 'Payment', credit: 'Credit memo', salesreceipt: 'Sales receipt', refund: 'Refund', bill: 'Vendor bill', billpayment: 'Bill payment', vendorcredit: 'Vendor credit', expense: 'Expense', deposit: 'Deposit', journal: 'Journal entry' };
const REV_T = ['invoice', 'salesreceipt', 'credit', 'refund'], COST_T = ['bill', 'expense', 'vendorcredit'];
const QB_TYPE_MAP = [[/^invoice$/i, 'invoice'], [/^payment|receive payment/i, 'payment'], [/credit memo/i, 'credit'], [/sales receipt/i, 'salesreceipt'], [/refund/i, 'refund'], [/^bill payment|bill pmt/i, 'billpayment'], [/^bill$/i, 'bill'], [/vendor credit|supplier credit/i, 'vendorcredit'], [/expense|check|credit card|cash purchase/i, 'expense'], [/deposit/i, 'deposit'], [/journal/i, 'journal']];
const ledgerHasData = () => (db.ledger || []).length > 0;
function csvParse(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim()));
}
const amt = s => { const t = String(s || '').replace(/[$,\s]/g, ''); const neg = /^\(.*\)$/.test(t) || t.startsWith('-'); const v = parseFloat(t.replace(/[()-]/g, '')); return isFinite(v) ? (neg ? -v : v) : NaN; };
const qbDate = s => { const t = String(s || '').trim(); let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; } m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : ''; };
// Importa un CSV exportado de QuickBooks ("Transaction List by Date" / "Transaction Detail by Account" o similar).
function importLedgerCsv(text, fileName) {
  p3Init();
  const rows = csvParse(text);
  const hi = rows.findIndex(r => r.map(x => x.trim().toLowerCase()).includes('date') && r.some(x => /amount|total/i.test(x)));
  if (hi < 0) throw new Error('Could not find the header row (needs at least “Date” and “Amount” columns).');
  const H = rows[hi].map(x => x.trim().toLowerCase());
  const col = (...names) => { for (const n of names) { const i = H.indexOf(n); if (i >= 0) return i; } for (const n of names) { const i = H.findIndex(h => h.includes(n)); if (i >= 0) return i; } return -1; };
  const C = { date: col('date', 'transaction date'), type: col('transaction type', 'type'), num: col('num', 'no.', 'number', 'ref no.'), name: col('name', 'customer', 'vendor', 'payee', 'supplier'), memo: col('memo/description', 'memo', 'description'), account: col('account', 'split'), amount: col('amount', 'total'), balance: col('open balance', 'balance'), due: col('due date'), klass: col('class') };
  if (C.date < 0 || C.amount < 0) throw new Error('Missing Date or Amount column.');
  const byId = new Map(db.ledger.map(l => [l.id, l])), apiKey = new Set(db.ledger.filter(l => l.src === 'qbo').map(l => l.type + '|' + l.num + '|' + String(l.name).toLowerCase()));
  const occ = {}; const batch = iso(new Date()); let created = 0, updated = 0, same = 0, skipped = 0;
  for (const r of rows.slice(hi + 1)) {
    const date = qbDate(r[C.date]), a = amt(r[C.amount]);
    if (!date || !isFinite(a)) { skipped++; continue; }
    const rawType = C.type >= 0 ? String(r[C.type]).trim() : '';
    const type = (QB_TYPE_MAP.find(([re]) => re.test(rawType)) || [, a < 0 ? 'expense' : 'deposit'])[1];
    const g = k => C[k] >= 0 ? String(r[C[k]] || '').trim() : '';
    const rec = { src: 'csv', type, qbType: rawType, num: g('num'), date, name: g('name'), memo: g('memo'), account: g('account'), klass: g('klass'), amount: Math.abs(a), signed: a, due: qbDate(g('due')) || undefined, balance: C.balance >= 0 && isFinite(amt(r[C.balance])) ? Math.abs(amt(r[C.balance])) : undefined, file: fileName };
    if (rec.num && apiKey.has(type + '|' + rec.num + '|' + rec.name.toLowerCase())) { skipped++; continue; }
    const base = [type, rec.num, date, rec.name.toLowerCase(), rec.amount.toFixed(2), rec.num ? '' : rec.memo.toLowerCase()].join('|');
    occ[base] = (occ[base] || 0) + 1;
    const id = 'csv-' + hash36(base + '#' + occ[base]);
    const old = byId.get(id);
    if (old) { const keep = { projectId: old.projectId, customerId: old.customerId, overhead: old.overhead, note: old.note, assignedBy: old.assignedBy, matchedBy: old.matchedBy }; const nx = { ...old, ...rec, ...Object.fromEntries(Object.entries(keep).filter(([, v]) => v !== undefined)) }; if (canon(nx) === canon(old)) same++; else { Object.assign(old, nx); updated++; } }
    else { const n = { id, ...rec, batch, importedAt: batch, importedBy: me() }; db.ledger.push(n); byId.set(id, n); created++; }
  }
  const m = autoMatchLedger();
  const r = runLog('ledger.import', `CSV "${fileName}": ${created} new, ${updated} updated, ${same} unchanged, ${skipped} skipped · ${m} auto-assigned to projects`, { system: 'QuickBooks', key: 'csv:' + fileName });
  db.settings.ledgerUpdatedAt = batch; db.settings.ledgerSource = 'CSV import (' + fileName + ')';
  save();
  return { created, updated, same, skipped, matched: m, run: r };
}
const jobByNumber = n => db.jobs.find(j => j.number && String(n || '').toUpperCase().includes(j.number.toUpperCase()));
const invByNum = n => n && db.invoices.find(i => i.number === n || i.number === 'INV-' + n || i.number.replace(/\D/g, '') === String(n).replace(/\D/g, ''));
const billByNum = (vendor, n) => n && (db.bills || []).find(b => b.number === n && b.vendor.trim().toLowerCase() === String(vendor || '').trim().toLowerCase());
function autoMatchLedger() {
  let n = 0;
  for (const l of db.ledger || []) {
    if (l.projectId || l.overhead) continue;
    let pid = '', by = '';
    if (l.type === 'invoice') { const i = invByNum(l.num); if (i && i.jobId) { pid = i.jobId; by = 'invoice #'; l.customerId = i.customerId; } }
    if (!pid && l.type === 'payment' && (l.applied || []).length) { const ps = new Set((l.applied || []).map(a => { const qi = db.ledger.find(x => x.src === l.src && x.type === 'invoice' && x.qbId === a.qbId); const i = qi && invByNum(qi.num); return i && i.jobId; }).filter(Boolean)); if (ps.size === 1) { pid = [...ps][0]; by = 'applied invoice'; } }
    if (!pid && l.type === 'bill') { const b = billByNum(l.name, l.num); if (b) { const ps = new Set(b.lines.map(x => x.projectId).filter(Boolean)); if (ps.size === 1) { pid = [...ps][0]; by = 'Tasquill bill'; } else if (ps.size > 1) { l.splits = b.lines.filter(x => x.projectId).map(x => ({ projectId: x.projectId, amount: x.amount })); l.matchedBy = 'Tasquill bill (split)'; n++; continue; } } }
    if (!pid) { const j = jobByNumber([l.memo, l.klass, ...(l.lines || []).map(x => x.customer + ' ' + x.desc + ' ' + x.klass)].join(' ')); if (j) { pid = j.id; by = 'project # in memo/class'; } }
    if (!pid && REV_T.includes(l.type) && l.name) { const c = db.customers.find(x => x.name.trim().toLowerCase() === l.name.trim().toLowerCase()); if (c) { l.customerId = c.id; const js = db.jobs.filter(j => j.customerId === c.id && j.status !== 'cancelled'); if (js.length === 1) { pid = js[0].id; by = 'only project of customer'; } } }
    if (pid) { l.projectId = pid; l.matchedBy = by; n++; }
  }
  return n;
}
// Diferencias de conciliación entre Tasquill y QuickBooks.
function reconcile() {
  const L = db.ledger || [], qInv = L.filter(l => l.type === 'invoice'), qBill = L.filter(l => l.type === 'bill'), diffs = [];
  if (qInv.length) {
    const minD = qInv.reduce((m, l) => l.date < m ? l.date : m, '9999');
    db.invoices.filter(i => !['void', 'draft'].includes(i.status) && ymd(i.createdAt) >= minD).forEach(i => {
      const q = qInv.find(l => invByNum(l.num) === i);
      if (!q) diffs.push({ key: 'inv-missing:' + i.id, title: `${i.number} is in Tasquill but not in QuickBooks`, amount: invTotal(i), href: '#/invoice/' + i.id });
      else { if (Math.abs(num(q.amount) - invTotal(i)) > 0.01) diffs.push({ key: 'inv-amt:' + i.id + ':' + q.amount, title: `${i.number}: Tasquill ${money2(invTotal(i))} vs QuickBooks ${money2(q.amount)}`, amount: invTotal(i) - num(q.amount), href: '#/invoice/' + i.id }); if (q.balance != null && Math.abs(num(q.balance) - invBal(i)) > 0.01) diffs.push({ key: 'inv-bal:' + i.id + ':' + q.balance, title: `${i.number} balance: Tasquill ${money2(invBal(i))} vs QuickBooks ${money2(q.balance)} (payment recorded in only one system)`, amount: invBal(i) - num(q.balance), href: '#/invoice/' + i.id }); }
    });
    qInv.filter(l => !invByNum(l.num)).forEach(l => diffs.push({ key: 'qinv-only:' + l.id, title: `QuickBooks invoice ${l.num || '(no #)'} · ${l.name} has no match in Tasquill`, amount: l.amount, href: '#/accounting' }));
  }
  if (qBill.length) {
    qBill.forEach(l => { const b = billByNum(l.name, l.num); if (b && Math.abs(sumBy(b.lines, x => x.amount) - num(l.amount)) > 0.01) diffs.push({ key: 'bill-amt:' + b.id + ':' + l.amount, title: `Bill ${l.name} ${l.num}: Tasquill ${money2(sumBy(b.lines, x => x.amount))} vs QuickBooks ${money2(l.amount)}`, amount: sumBy(b.lines, x => x.amount) - num(l.amount), href: '#/purchasing' }); });
    const minB = qBill.reduce((m, l) => l.date < m ? l.date : m, '9999');
    (db.bills || []).filter(b => b.date >= minB && b.number && !qBill.some(l => billByNum(l.name, l.num) === b)).forEach(b => diffs.push({ key: 'bill-missing:' + b.id, title: `Bill ${b.vendor} ${b.number} is in Tasquill but not in QuickBooks`, amount: sumBy(b.lines, x => x.amount), href: '#/purchasing' }));
  }
  return diffs;
}

// ── Exceptions inbox ──
const EXC_KIND = { no_project: 'Transaction without project', unapplied: 'Unapplied payment', sync: 'Sync difference', receipt: 'Missing receipt', duplicate: 'Possible duplicate', unmapped: 'Unmapped lead source' };
function exceptionsAll() {
  p3Init();
  const out = [], add = e => out.push(e);
  (db.ledger || []).filter(l => [...REV_T, ...COST_T].includes(l.type) && !l.projectId && !l.overhead && !(l.splits || []).length && !(l.type === 'deposit')).forEach(l => add({ key: 'np:' + l.id, kind: 'no_project', title: `${LEDGER_T[l.type]} ${l.num || ''} · ${l.name || l.account || ''}`, detail: `${fDate(parseLocal(l.date))} · ${l.memo || ''}`, amount: l.amount, ledgerId: l.id }));
  (db.bills || []).forEach(b => b.lines.filter(x => !x.projectId).forEach(x => add({ key: 'npb:' + b.id + ':' + x.id, kind: 'no_project', title: `Tasquill bill ${b.vendor} ${b.number || ''} (${x.category})`, detail: fDate(parseLocal(b.date)), amount: x.amount, href: '#/purchasing' })));
  (db.ledger || []).filter(l => l.type === 'payment' && num(l.unapplied) > 0.009).forEach(l => add({ key: 'ua:' + l.id, kind: 'unapplied', title: `Payment ${l.ref || l.num || ''} · ${l.name}`, detail: `${fDate(parseLocal(l.date))} · ${money2(l.unapplied)} not applied to an invoice`, amount: l.unapplied, ledgerId: l.id }));
  (db.ledger || []).filter(l => l.type === 'payment' && !l.projectId && !num(l.unapplied) && !(l.applied || []).length).forEach(l => add({ key: 'upl:' + l.id, kind: 'unapplied', title: `Payment ${l.ref || l.num || ''} · ${l.name}`, detail: `${fDate(parseLocal(l.date))} · not linked to an invoice or project`, amount: l.amount, ledgerId: l.id }));
  reconcile().forEach(d => add({ key: 'sync:' + d.key, kind: 'sync', title: d.title, detail: '', amount: d.amount, href: d.href }));
  (db.bills || []).filter(b => !b.attachment && sumBy(b.lines, x => x.amount) > 0).forEach(b => add({ key: 'rcpt:' + b.id, kind: 'receipt', title: `Bill ${b.vendor} ${b.number || ''} has no receipt attached`, detail: fDate(parseLocal(b.date)), amount: sumBy(b.lines, x => x.amount), href: '#/purchasing' }));
  db.jobs.forEach(j => ((j.fin && j.fin.costs) || []).filter(c => !c.receipt && !/https?:\/\//.test(c.note || '') && num(c.amount) >= 250).forEach(c => add({ key: 'rcptc:' + j.id + ':' + c.id, kind: 'receipt', title: `${j.number} cost ${c.vendor || c.category} without receipt`, detail: fDate(parseLocal(c.date)), amount: c.amount, href: '#/job/' + j.id })));
  const bl = (db.bills || []).map(b => ({ b, t: sumBy(b.lines, x => x.amount) }));
  for (let i = 0; i < bl.length; i++) for (let k = i + 1; k < bl.length; k++) { const a = bl[i], c = bl[k]; if (a.b.vendor.trim().toLowerCase() === c.b.vendor.trim().toLowerCase() && Math.abs(a.t - c.t) < 0.01 && Math.abs(parseLocal(a.b.date) - parseLocal(c.b.date)) <= 5 * DAY) add({ key: 'dupb:' + [a.b.id, c.b.id].sort().join(':'), kind: 'duplicate', title: `Bills ${a.b.vendor} ${a.b.number || '—'} and ${c.b.number || '—'} have the same amount (${money2(a.t)}) within 5 days`, detail: '', amount: a.t, href: '#/purchasing' }); }
  const lg = {}; (db.ledger || []).filter(l => l.num && ['bill', 'invoice', 'expense'].includes(l.type)).forEach(l => { const k = l.type + '|' + l.num + '|' + String(l.name).toLowerCase(); (lg[k] = lg[k] || []).push(l); });
  Object.values(lg).filter(x => x.length > 1).forEach(x => add({ key: 'dupl:' + x.map(l => l.id).sort().join(':'), kind: 'duplicate', title: `${x.length} QuickBooks ${LEDGER_T[x[0].type]}s with # ${x[0].num} for ${x[0].name}`, detail: x.map(l => money2(l.amount)).join(' / '), amount: x[0].amount, href: '#/accounting' }));
  const dg = duplicateGroups(); if (dg.length) add({ key: 'dupc:' + dg.length, kind: 'duplicate', title: `${dg.length} group${dg.length > 1 ? 's' : ''} of possible duplicate customers`, detail: 'Review and merge', amount: 0, href: '#/duplicates' });
  db.leads.filter(l => l.sourceKey === 'unmapped' && !CLOSED.includes(l.stage)).forEach(l => add({ key: 'unm:' + l.id, kind: 'unmapped', title: `Lead ${cust(l.customerId).name} came from an unmapped HighLevel source`, detail: [l.sourceIds && l.sourceIds.formName, l.sourceIds && l.sourceIds.utm].filter(Boolean).join(' · ') || 'Add its form/calendar ID in Settings → Lead sources', amount: 0, href: '#/settings' }));
  const st = new Map((db.exceptions || []).map(e => [e.id, e]));
  return out.map(e => { const s = st.get('x-' + hash36(e.key)); return { ...e, id: 'x-' + hash36(e.key), status: s ? s.status : 'open', assignee: s ? s.assignee : '', note: s ? s.note : '', resolvedBy: s && s.resolvedBy, resolvedAt: s && s.resolvedAt }; });
}
const exceptionsOpen = () => exceptionsAll().filter(e => e.status === 'open');
function excState(id) { let s = db.exceptions.find(x => x.id === id); if (!s) { s = { id, status: 'open', assignee: '', note: '', history: [] }; db.exceptions.push(s); } return s; }
ROUTES.exceptions = () => {
  if (!isFin() && cloud.on && !['purchasing', 'ops', 'ops_manager'].includes(cloud.role)) return head('Exceptions', '') + '<div class="card"><div class="empty">Restricted to finance, purchasing and operations.</div></div>';
  const all = exceptionsAll(), f = state.filters.exk || 'all', showDone = state.filters.exDone;
  const list = all.filter(e => (f === 'all' || e.kind === f) && (showDone ? e.status !== 'open' : e.status === 'open'));
  const pOpts = projOptions(), names = memberNames();
  return head('Exceptions inbox', 'Transactions without project, unapplied payments, sync differences, missing receipts and possible duplicates — assign and resolve each one', `<button class="btn" data-act="filt" data-f="exDone" data-v="${showDone ? '' : '1'}">${showDone ? 'Show open' : 'Show resolved'}</button><button class="btn" data-act="ledgerMatch">⚙ Auto-match</button>`) + `
  <div class="tabs">${[['all', 'All'], ...Object.entries(EXC_KIND)].map(([k, v]) => `<button data-act="filt" data-f="exk" data-v="${k}" class="${f === k ? 'on' : ''}">${v} <span class="muted">${all.filter(e => (k === 'all' || e.kind === k) && e.status === 'open').length}</span></button>`).join('')}</div>
  <div class="card"><div class="card-b">${list.map(e => `<div class="list-item" style="flex-wrap:wrap"><span class="pill ${e.kind === 'sync' || e.kind === 'unapplied' ? 'bad' : 'warn'}">${EXC_KIND[e.kind]}</span><div style="flex:1;min-width:220px">${e.href ? `<a href="${e.href}" class="b small">${esc(e.title)}</a>` : `<span class="b small">${esc(e.title)}</span>`}<div class="small muted">${esc(e.detail || '')}${e.note ? ' · note: ' + esc(e.note) : ''}${e.resolvedBy ? ` · ${e.status} by ${esc(e.resolvedBy)} ${fDate(e.resolvedAt)}` : ''}</div></div>${e.amount ? `<b class="small">${money2(e.amount)}</b>` : ''}
    ${e.status === 'open' ? `${e.ledgerId && ['no_project', 'unapplied'].includes(e.kind) ? `<select class="inp" style="width:auto;max-width:220px;padding:5px 8px" data-act-input="ledgerProject" data-id="${e.ledgerId}"><option value="">Assign to project…</option><option value="__overhead">Company overhead (no project)</option>${pOpts.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select>` : ''}
    <select class="inp" style="width:auto;padding:5px 8px" data-act-input="excAssign" data-id="${e.id}"><option value="">Assignee…</option>${names.map(n => `<option ${e.assignee === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><button class="btn sm ok" data-act="excResolve" data-id="${e.id}" data-s="resolved">Resolve</button><button class="btn sm ghost" data-act="excResolve" data-id="${e.id}" data-s="ignored">Ignore</button>` : `<button class="btn sm" data-act="excResolve" data-id="${e.id}" data-s="open">Reopen</button>`}</div>`).join('') || '<div class="empty">Nothing to review ✓</div>'}</div></div>`;
};

// ── Accounting (QuickBooks) ──
const AGE_B = [['current', 'Current'], ['1-30', '1–30'], ['31-60', '31–60'], ['61-90', '61–90'], ['90+', '90+']];
const ageBucket = due => { const d = Math.floor((sod(new Date()) - parseLocal(due, '00:00')) / DAY); return d <= 0 ? 'current' : d <= 30 ? '1-30' : d <= 60 ? '31-60' : d <= 90 ? '61-90' : '90+'; };
function arRows() {
  return db.invoices.filter(i => !['void', 'draft'].includes(i.status) && invBal(i) > 0.009).map(i => { const j = db.jobs.find(x => x.id === i.jobId) || (i.estimateId && db.jobs.find(x => x.estimateId === i.estimateId)); return { i, j, bal: invBal(i), b: ageBucket(i.due), payer: i.payer || (j && j.financing && j.financing.payer) || cust(i.customerId).name, missing: i.disputed ? 'Disputed — reminders paused' : (j && j.financing && j.financing.release ? 'Release docs: ' + j.financing.release : '') }; });
}
function apRows() {
  const own = (db.bills || []).filter(b => !b.paidAt && sumBy(b.lines, l => l.amount) > 0).map(b => ({ src: 'Tasquill', vendor: b.vendor, num: b.number, date: b.date, due: b.due || ymd(addDays(parseLocal(b.date), 30)), bal: sumBy(b.lines, l => l.amount), projects: [...new Set(b.lines.map(l => (db.jobs.find(j => j.id === l.projectId) || {}).number).filter(Boolean))].join(', '), href: '#/purchasing' }));
  const qb = (db.ledger || []).filter(l => l.type === 'bill' && num(l.balance) > 0.009 && !billByNum(l.name, l.num)).map(l => ({ src: 'QuickBooks', vendor: l.name, num: l.num, date: l.date, due: l.due || ymd(addDays(parseLocal(l.date), 30)), bal: num(l.balance), projects: (db.jobs.find(j => j.id === l.projectId) || {}).number || '', href: '#/accounting' }));
  return [...own, ...qb].map(r => ({ ...r, b: ageBucket(r.due) }));
}
function overheadOf(j, F = finOf(j)) {
  const o = db.settings.overhead || {};
  const amount = o.mode === 'pct_cost' ? F.projected * num(o.pct) / 100 : o.mode === 'flat' ? num(o.flat) : F.revenue * num(o.pct) / 100;
  const rule = o.mode === 'pct_cost' ? `${num(o.pct)}% of projected cost (${money2(F.projected)})` : o.mode === 'flat' ? `Flat ${money2(o.flat)} per project` : `${num(o.pct)}% of contract value (${money2(F.revenue)})`;
  return { amount, rule, after: F.gross - amount };
}
function monthlyResults(year, basis) {
  const months = [...Array(12)].map((_, m) => ({ m, rev: {}, revT: 0, cost: 0, oh: 0, cin: 0, cout: 0 }));
  const inY = d => d && String(d).slice(0, 4) === String(year), mo = d => +String(d).slice(5, 7) - 1;
  if (basis === 'qb') {
    (db.ledger || []).forEach(l => {
      if (!inY(l.date)) return; const M = months[mo(l.date)]; const j = db.jobs.find(x => x.id === l.projectId); const dv = j ? j.division : 'other';
      const net = num(l.amount) - num(l.tax);
      if (l.type === 'invoice' || l.type === 'salesreceipt') { M.rev[dv] = num(M.rev[dv]) + net; M.revT += net; }
      if (l.type === 'credit' || l.type === 'refund') { M.rev[dv] = num(M.rev[dv]) - net; M.revT -= net; }
      if (['bill', 'expense'].includes(l.type)) { if (l.overhead || (!l.projectId && !(l.splits || []).length)) M.oh += num(l.amount); else M.cost += num(l.amount); }
      if (l.type === 'vendorcredit') M.cost -= num(l.amount);
      if (['payment', 'salesreceipt', 'deposit'].includes(l.type)) M.cin += num(l.amount);
      if (['billpayment', 'expense', 'refund'].includes(l.type)) M.cout += num(l.amount);
    });
  } else {
    db.invoices.filter(i => !['void', 'draft'].includes(i.status) && inY(ymd(i.createdAt))).forEach(i => { const M = months[mo(ymd(i.createdAt))], v = subtotal(i.items), dv = i.division || 'other'; M.rev[dv] = num(M.rev[dv]) + v; M.revT += v; });
    (db.bills || []).filter(b => inY(b.date)).forEach(b => b.lines.forEach(l => { if (l.projectId) months[mo(b.date)].cost += num(l.amount); else months[mo(b.date)].oh += num(l.amount); }));
    db.jobs.forEach(j => { projInit(j); j.fin.costs.filter(c => inY(c.date)).forEach(c => months[mo(c.date)].cost += num(c.amount)); j.fin.labor.filter(l => inY(l.date)).forEach(l => months[mo(l.date)].cost += num(l.hours) * laborRateOf(j, l)); commsOf(j).filter(c => c.status === 'paid' && inY(ymd(c.paidAt))).forEach(c => months[mo(ymd(c.paidAt))].cost += num(c.amount)); });
    allPayments().filter(p => inY(ymd(p.date))).forEach(p => months[mo(ymd(p.date))].cin += num(p.amount));
    (db.bills || []).filter(b => b.paidAt && inY(ymd(b.paidAt))).forEach(b => months[mo(ymd(b.paidAt))].cout += sumBy(b.lines, l => l.amount));
  }
  const fixed = num((db.settings.overhead || {}).monthly);
  months.forEach(M => { M.oh += fixed; M.gross = M.revT - M.cost; M.net = M.gross - M.oh; M.cash = M.cin - M.cout; });
  return months;
}
ROUTES.accounting = () => {
  if (!isFin()) return head('Accounting', '') + '<div class="card"><div class="empty">Restricted to owner, admin and finance.</div></div>';
  p3Init();
  const tab = state.tabs.acct || 'overview', tabs = [['overview', 'QuickBooks'], ['ar', 'Receivables (A/R)'], ['ap', 'Payables (A/P)'], ['ledger', 'Ledger'], ['recon', 'Reconciliation'], ['reports', 'Monthly reports']];
  const L = db.ledger, upd = db.settings.ledgerUpdatedAt;
  let body = '';
  if (tab === 'overview') body = `<div class="grid g2"><div>
    <div class="card mb"><div class="card-h"><h3>QuickBooks Online</h3><span class="pill" id="qboPill">${cloud.on ? 'Checking…' : 'Demo mode'}</span></div><div class="card-b" id="qboBox">${cloud.on ? '<span class="muted small">Loading…</span>' : '<p class="small muted">The live QuickBooks connection works when you are signed in to the cloud workspace. In demo mode you can try the CSV import below.</p>'}</div></div>
    <div class="card mb"><div class="card-h"><h3>Import from QuickBooks (CSV)</h3></div><div class="card-b"><p class="small muted">In QuickBooks: Reports → <b>Transaction List by Date</b> (or Transaction Detail) → choose the period → Export to CSV/Excel (save as CSV). Re-importing the same file updates the same records — it never duplicates them.</p><label class="btn primary">⇧ Import CSV<input type="file" accept=".csv,text/csv" hidden data-act-input="ledgerCsv"></label></div></div>
    <div class="card"><div class="card-h"><h3>Export to QuickBooks (CSV)</h3></div><div class="card-b"><p class="small muted">Files use QuickBooks Online import columns. Project numbers go in <b>Class</b> so totals can be traced back.</p><div class="row"><button class="btn" data-act="qbExport" data-k="invoices">Invoices</button><button class="btn" data-act="qbExport" data-k="payments">Payments</button><button class="btn" data-act="qbExport" data-k="bills">Vendor bills</button><button class="btn" data-act="qbExport" data-k="customers">Customers</button><button class="btn" data-act="qbExport" data-k="projects">Project profitability</button></div></div></div>
  </div><div>
    <div class="card mb"><div class="card-h"><h3>Ledger status</h3></div><div class="card-b"><div class="calc-out"><div><div class="l">Transactions</div><div class="b">${L.length}</div></div><div><div class="l">Assigned to projects</div><div class="b">${L.filter(l => l.projectId || (l.splits || []).length).length}</div></div><div><div class="l">Overhead</div><div class="b">${L.filter(l => l.overhead).length}</div></div><div><div class="l">Open exceptions</div><div class="b"><a href="#/exceptions">${exceptionsOpen().length}</a></div></div></div><p class="small muted mt">Last update: ${upd ? new Date(upd).toLocaleString('en-US') + ' · ' + esc(db.settings.ledgerSource || '') : 'never'}</p></div></div>
    <div class="card"><div class="card-h"><h3>System of record</h3></div><div class="table-wrap"><table><thead><tr><th>Record</th><th>Originates in</th><th>Goes to</th><th>Matched by</th></tr></thead><tbody>
      ${[['Customers', 'HighLevel / Tasquill', 'QuickBooks (export)', 'Name, phone, email'], ['Estimates, contracts, change orders', 'Tasquill', '—', '—'], ['Invoices', 'Tasquill', 'QuickBooks (official ledger)', 'Invoice number'], ['Customer payments', 'Portal (Stripe) / Tasquill / QuickBooks', 'QuickBooks; imported back', 'Invoice applied, reference'], ['Credits & refunds', 'QuickBooks', 'Tasquill (import)', 'Document number'], ['Vendor bills (project costs)', 'Tasquill (split by project)', 'QuickBooks (export)', 'Vendor + bill number'], ['Card / check expenses', 'QuickBooks', 'Tasquill (import → project or overhead)', 'Project # in memo or Class'], ['Adjustments & journal entries', 'QuickBooks only', '—', '—']].map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'small' : 'b small'}">${c}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div><div class="card-b small muted">QuickBooks is the official ledger; Tasquill is the operating system for budgets, costs and project profitability. Tasquill does not write to QuickBooks yet — writing will be enabled per record type after duplicates, retries, partial payments and credits are tested.</div></div>
  </div></div>`;
  if (tab === 'ar') { const rows = arRows(), sel = state.filters.arb || ''; body = `<div class="grid g5 mb">${AGE_B.map(([k, v]) => `<div class="card kpi click" data-act="filt" data-f="arb" data-v="${sel === k ? '' : k}" style="cursor:pointer;${sel === k ? 'outline:2px solid var(--brand)' : ''}"><div class="l">${v} days</div><div class="v">${kmoney(sumBy(rows.filter(r => r.b === k), r => r.bal))}</div><div class="s">${rows.filter(r => r.b === k).length} invoices</div></div>`).join('')}</div>
    <div class="card"><div class="card-h"><h3>Open receivables ${sel ? '· ' + sel : ''}</h3><span class="b">${money2(sumBy(rows.filter(r => !sel || r.b === sel), r => r.bal))}</span></div><div class="table-wrap"><table><thead><tr><th>Invoice</th><th>Project</th><th>Who pays</th><th>Due</th><th>Age</th><th class="right">Balance</th><th>What’s missing</th></tr></thead><tbody>${rows.filter(r => !sel || r.b === sel).sort((a, b) => a.i.due.localeCompare(b.i.due)).map(r => `<tr class="click" data-go="#/invoice/${r.i.id}"><td class="b">${r.i.number}</td><td>${r.j ? `<a href="#/job/${r.j.id}" onclick="event.stopPropagation()">${r.j.number}</a>` : '—'}</td><td>${esc(r.payer)}</td><td>${fDate(parseLocal(r.i.due))}</td><td>${AGE_B.find(x => x[0] === r.b)[1]}</td><td class="right b">${money2(r.bal)}</td><td class="small">${esc(r.missing)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nothing outstanding ✓</td></tr>'}</tbody></table></div></div>`; }
  if (tab === 'ap') { const rows = apRows(), sel = state.filters.apb || ''; body = `<div class="grid g5 mb">${AGE_B.map(([k, v]) => `<div class="card kpi click" data-act="filt" data-f="apb" data-v="${sel === k ? '' : k}" style="cursor:pointer;${sel === k ? 'outline:2px solid var(--brand)' : ''}"><div class="l">${v} days</div><div class="v">${kmoney(sumBy(rows.filter(r => r.b === k), r => r.bal))}</div><div class="s">${rows.filter(r => r.b === k).length} bills</div></div>`).join('')}</div>
    <div class="card"><div class="card-h"><h3>Open payables ${sel ? '· ' + sel : ''}</h3><span class="b">${money2(sumBy(rows.filter(r => !sel || r.b === sel), r => r.bal))}</span></div><div class="table-wrap"><table><thead><tr><th>Vendor</th><th>Bill #</th><th>Projects</th><th>Due</th><th class="right">Balance</th><th>Source</th></tr></thead><tbody>${rows.filter(r => !sel || r.b === sel).sort((a, b) => a.due.localeCompare(b.due)).map(r => `<tr class="click" data-go="${r.href}"><td class="b">${esc(r.vendor)}</td><td>${esc(r.num || '—')}</td><td>${esc(r.projects || '—')}</td><td>${fDate(parseLocal(r.due))}</td><td class="right b">${money2(r.bal)}</td><td class="small muted">${r.src}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nothing to pay ✓</td></tr>'}</tbody></table></div></div>`; }
  if (tab === 'ledger') { const q = (state.filters.lq || '').toLowerCase(), t = state.filters.lt || '', un = state.filters.lun; const rows = L.filter(l => (!t || l.type === t) && (!un || (!l.projectId && !l.overhead && !(l.splits || []).length)) && (!q || [l.num, l.name, l.memo, l.account].join(' ').toLowerCase().includes(q))).sort((a, b) => b.date.localeCompare(a.date)); const pOpts = projOptions();
    body = `<div class="row mb" style="flex-wrap:wrap"><input class="inp" id="lq" placeholder="Search #, name, memo…" value="${esc(state.filters.lq || '')}" style="max-width:260px"><select class="inp" style="width:auto" data-act-input="filtSel" data-f="lt"><option value="">All types</option>${Object.entries(LEDGER_T).map(([k, v]) => `<option value="${k}" ${t === k ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn ${un ? 'primary' : ''}" data-act="filt" data-f="lun" data-v="${un ? '' : '1'}">Unassigned only</button><span class="small muted" style="margin-left:auto">${rows.length} of ${L.length}</span></div>
    <div class="card"><div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>#</th><th>Name</th><th>Memo / account</th><th class="right">Amount</th><th>Project</th><th>Source</th></tr></thead><tbody>${rows.slice(0, 400).map(l => `<tr><td>${fDate(parseLocal(l.date))}</td><td class="small">${LEDGER_T[l.type] || l.type}</td><td>${esc(l.num || '')}</td><td>${esc(l.name || '')}</td><td class="small muted">${esc([l.memo, l.account].filter(Boolean).join(' · '))}</td><td class="right b">${money2(l.amount)}${l.balance != null && l.balance > 0 ? `<div class="small muted">open ${money2(l.balance)}</div>` : ''}</td><td>${(l.splits || []).length ? `<span class="small">Split: ${l.splits.map(s => (db.jobs.find(j => j.id === s.projectId) || {}).number).join(', ')}</span>` : `<select class="inp" style="padding:4px 6px;width:auto;max-width:180px" data-act-input="ledgerProject" data-id="${l.id}"><option value="">—</option><option value="__overhead" ${l.overhead ? 'selected' : ''}>Overhead</option>${pOpts.map(([v, tt]) => `<option value="${v}" ${l.projectId === v ? 'selected' : ''}>${esc(tt)}</option>`).join('')}</select>${l.matchedBy ? `<div class="small muted">auto: ${esc(l.matchedBy)}</div>` : ''}`}</td><td class="small muted">${l.src === 'qbo' ? 'API' : 'CSV'}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No transactions yet. Connect QuickBooks or import a CSV.</td></tr>'}</tbody></table></div></div>`; }
  if (tab === 'recon') { const d = reconcile(), qi = L.filter(l => l.type === 'invoice'), matched = qi.filter(l => invByNum(l.num)).length;
    body = `<div class="grid g4 mb">${kpi('QuickBooks invoices', qi.length)}${kpi('Matched to Tasquill', matched)}${kpi('Differences', d.length)}${kpi('Unassigned transactions', L.filter(l => [...REV_T, ...COST_T].includes(l.type) && !l.projectId && !l.overhead && !(l.splits || []).length).length)}</div>
    <div class="card"><div class="card-h"><h3>Differences between Tasquill and QuickBooks</h3><button class="btn sm" data-act="ledgerMatch">⚙ Auto-match projects</button></div><div class="card-b">${d.map(x => `<div class="list-item"><span class="pill bad">≠</span><div style="flex:1"><a href="${x.href}" class="small b">${esc(x.title)}</a></div><b class="small">${money2(x.amount)}</b></div>`).join('') || `<div class="muted small">${qi.length ? 'Everything matches ✓' : 'Import QuickBooks transactions to reconcile.'}</div>`}</div><div class="card-b small muted">Rules: invoices match by number; bills by vendor + bill number; payments through the invoice they were applied to. Each difference also appears in the Exceptions inbox, where it can be assigned and resolved.</div></div>`; }
  if (tab === 'reports') { const year = +(state.filters.ry || new Date().getFullYear()), basis = state.filters.rb || (ledgerHasData() ? 'qb' : 'ops'), M = monthlyResults(year, basis), T = k => sumBy(M, m => m[k]); const divs = [...new Set(M.flatMap(m => Object.keys(m.rev)))]; const o = db.settings.overhead;
    const proj = db.jobs.filter(j => j.status !== 'cancelled' && ymd((j.fin && j.fin.budget && j.fin.budget.lockedAt) || j.createdAt).slice(0, 4) === String(year)).map(j => ({ j, F: finOf(j) })); const bySvc = {}; proj.forEach(({ j, F }) => { const s = bySvc[j.division] = bySvc[j.division] || { n: 0, rev: 0, cost: 0, oh: 0 }; s.n++; s.rev += F.revenue; s.cost += F.projected; s.oh += overheadOf(j, F).amount; });
    body = `<div class="row mb" style="flex-wrap:wrap"><select class="inp" style="width:auto" data-act-input="filtSel" data-f="ry">${[0, 1, 2].map(k => new Date().getFullYear() - k).map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select><select class="inp" style="width:auto" data-act-input="filtSel" data-f="rb"><option value="qb" ${basis === 'qb' ? 'selected' : ''} ${ledgerHasData() ? '' : 'disabled'}>QuickBooks ledger (official)</option><option value="ops" ${basis === 'ops' ? 'selected' : ''}>Tasquill operational data</option></select><button class="btn" data-act="qbExport" data-k="monthly" data-y="${year}" data-b="${basis}">⇩ CSV</button><span class="small muted" style="margin-left:auto">Updated ${basis === 'qb' ? (upd ? new Date(upd).toLocaleString('en-US') : '—') : 'live'} · Criterion: ${basis === 'qb' ? 'accrual by transaction date from QuickBooks; cash = payments, deposits and sales receipts in, bill payments, expenses and refunds out' : 'accrual: revenue by invoice date (pre-tax), costs by bill/cost date; cash by settlement date'}</span></div>
    <div class="card mb"><div class="card-h"><h3>Company results ${year}</h3></div><div class="table-wrap"><table><thead><tr><th></th>${M.map(m => `<th class="right">${new Date(year, m.m, 1).toLocaleDateString('en-US', { month: 'short' })}</th>`).join('')}<th class="right">Total</th></tr></thead><tbody>
      ${divs.map(dv => `<tr><td class="small">Revenue · ${DIV[dv] ? DIV[dv].name : 'Unassigned'}</td>${M.map(m => `<td class="right small">${m.rev[dv] ? money(m.rev[dv]) : ''}</td>`).join('')}<td class="right small">${money(sumBy(M, m => m.rev[dv]))}</td></tr>`).join('')}
      ${[['Revenue', 'revT', 'b'], ['Direct project costs', 'cost', ''], ['Gross profit', 'gross', 'b'], ['Overhead', 'oh', ''], ['Result after overhead', 'net', 'b'], ['Cash in', 'cin', 'small'], ['Cash out', 'cout', 'small'], ['Net cash flow', 'cash', 'b']].map(([l, k, c]) => `<tr><td class="${c}">${l}</td>${M.map(m => `<td class="right ${c} ${m[k] < 0 ? 'down' : ''}">${m[k] ? money(m[k]) : ''}</td>`).join('')}<td class="right ${c} ${T(k) < 0 ? 'down' : ''}">${money(T(k))}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="card"><div class="card-h"><h3>Profitability by service (projects signed in ${year})</h3><span class="small muted">Overhead rule: ${esc(o.mode === 'pct_cost' ? o.pct + '% of projected cost' : o.mode === 'flat' ? money(o.flat) + ' per project' : o.pct + '% of contract value')}${num(o.monthly) ? ` · plus ${money(o.monthly)}/month fixed overhead in company results` : ''}</span></div><div class="table-wrap"><table><thead><tr><th>Service</th><th class="right">Projects</th><th class="right">Contract value</th><th class="right">Projected cost</th><th class="right">Gross</th><th class="right">Margin</th><th class="right">Allocated overhead</th><th class="right">After overhead</th></tr></thead><tbody>${Object.entries(bySvc).map(([dv, s]) => `<tr><td class="b">${DIV[dv] ? DIV[dv].name : dv}</td><td class="right">${s.n}</td><td class="right">${money(s.rev)}</td><td class="right">${money(s.cost)}</td><td class="right b">${money(s.rev - s.cost)}</td><td class="right">${pct2(s.rev ? (s.rev - s.cost) / s.rev : 0)}</td><td class="right">${money(s.oh)}</td><td class="right b ${s.rev - s.cost - s.oh < 0 ? 'down' : 'up'}">${money(s.rev - s.cost - s.oh)}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No projects signed this year.</td></tr>'}</tbody></table></div></div>`; }
  return head('Accounting', 'QuickBooks is the official ledger · Tasquill runs operations, budgets and project profitability') + `<div class="tabs">${tabs.map(([k, v]) => `<button data-act="tab" data-t="acct" data-v="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>` + body;
};
async function qboCall(action, payload = {}) {
  const { data: { session } } = await cloud.sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/opsboss-qbo`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session ? session.access_token : ''}` }, body: JSON.stringify({ action, ...payload }) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error(out.message || out.error || 'QuickBooks error ' + r.status);
  return out;
}
ROUTES['accounting:after'] = async () => {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  if (q.get('qbo')) { toast(q.get('qbo') === 'connected' ? 'QuickBooks connected ✓' : 'QuickBooks connection failed: ' + q.get('qbo')); history.replaceState(null, '', location.pathname + location.search + '#/accounting'); }
  const lq = $('#lq'); if (lq) lq.oninput = () => { state.filters.lq = lq.value; const pos = lq.selectionStart; render(); const n = $('#lq'); n.focus(); n.setSelectionRange(pos, pos); };
  const box = $('#qboBox'); if (!box || !cloud.on) return;
  try {
    const s = await qboCall('status'); cloud.qbo = s;
    if (!$('#qboBox')) return;
    $('#qboPill').className = 'pill ' + (s.connected ? 'ok' : ''); $('#qboPill').textContent = s.connected ? 'Connected' : 'Not connected';
    box.innerHTML = !s.configured ? `<p class="small">To connect QuickBooks, create an app at <b>developer.intuit.com</b> (Accounting scope) and add these Supabase Edge Function secrets: <code>QBO_CLIENT_ID</code>, <code>QBO_CLIENT_SECRET</code> and <code>QBO_ENV</code> (<code>production</code> or <code>sandbox</code>).</p><label class="f">Redirect URI to register in the Intuit app<input class="inp" readonly onclick="this.select()" value="${esc(s.redirectUri)}"></label><p class="small muted">Until then, use the CSV import — it works the same way.</p>`
      : s.connected ? `<div class="calc-out"><div><div class="l">Company</div><div class="b">${esc(s.companyName || s.realmId)}</div></div><div><div class="l">Environment</div><div class="b">${esc(s.env)}</div></div><div><div class="l">Last sync</div><div class="b">${s.lastSync ? new Date(s.lastSync).toLocaleString('en-US') : 'never'}</div></div></div>${s.lastResult ? `<p class="small muted">Last result: ${s.lastResult.created} new, ${s.lastResult.updated} updated, ${s.lastResult.unchanged} unchanged.</p>` : ''}<div class="row mt"><button class="btn primary" data-act="qboPull">↻ Sync now (read-only)</button><button class="btn" data-act="qboPull" data-full="1">Full re-import (24 months)</button><button class="btn ghost danger" data-act="qboDisconnect">Disconnect</button></div>`
      : `<p class="small muted">Connect read-only access to import invoices, payments, credits, vendor bills, expenses and deposits. Nothing is written to QuickBooks.</p><button class="btn primary" data-act="qboConnect">Connect QuickBooks</button>`;
  } catch (e) { if ($('#qboBox')) $('#qboBox').innerHTML = `<div class="auth-msg bad">${esc(e.message)}</div>`; }
};
function qbExport(k, el) {
  const csv = rows => rows.map(r => r.map(v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
  const d = ymd(new Date()); let rows;
  const jn = id => (db.jobs.find(j => j.id === id) || {}).number || '';
  if (k === 'invoices') { rows = [['InvoiceNo', 'Customer', 'InvoiceDate', 'DueDate', 'Item(Product/Service)', 'ItemDescription', 'ItemQuantity', 'ItemRate', 'ItemAmount', 'Taxable', 'Class']]; db.invoices.filter(i => !['void', 'draft'].includes(i.status)).forEach(i => i.items.forEach(it => rows.push([i.number, cust(i.customerId).name, ymd(i.createdAt), i.due, DIV[i.division] ? DIV[i.division].name : 'Services', it.name, it.qty, it.price, (num(it.qty) * num(it.price)).toFixed(2), num(db.settings.taxRate) ? 'Y' : 'N', jn(i.jobId)]))); }
  if (k === 'payments') { rows = [['Date', 'Customer', 'InvoiceNo', 'Amount', 'Method', 'Reference']]; allPayments().forEach(p => rows.push([ymd(p.date), cust(p.inv.customerId).name, p.inv.number, num(p.amount).toFixed(2), p.method || '', p.ref || p.id || ''])); }
  if (k === 'bills') { rows = [['BillNo', 'Supplier', 'BillDate', 'DueDate', 'Account', 'LineDescription', 'LineAmount', 'Class']]; (db.bills || []).forEach(b => b.lines.forEach(l => rows.push([b.number, b.vendor, b.date, b.due || ymd(addDays(parseLocal(b.date), 30)), l.category, (l.poId ? 'PO ' + ((db.pos.find(p => p.id === l.poId) || {}).number || '') + ' ' : '') + jn(l.projectId), num(l.amount).toFixed(2), jn(l.projectId)]))); }
  if (k === 'customers') { rows = [['Name', 'Email', 'Phone', 'Street', 'City', 'Zip']]; db.customers.forEach(c => rows.push([c.name, c.email, c.phone, c.address, c.city, c.zip])); }
  if (k === 'projects') { rows = [['Project', 'Customer', 'Service', 'Contract value', 'Actual cost', 'Committed', 'Remaining estimate', 'Projected cost', 'Gross', 'Margin %', 'Overhead', 'After overhead', 'Invoiced', 'Collected', 'Balance due']]; db.jobs.filter(j => j.status !== 'cancelled').forEach(j => { const F = finOf(j), o = overheadOf(j, F); rows.push([j.number, cust(j.customerId).name, DIV[j.division] ? DIV[j.division].name : '', F.revenue.toFixed(2), F.actual.toFixed(2), F.committed.toFixed(2), F.remaining.toFixed(2), F.projected.toFixed(2), F.gross.toFixed(2), (F.pct * 100).toFixed(2), o.amount.toFixed(2), o.after.toFixed(2), F.billed.toFixed(2), F.collected.toFixed(2), F.ar.toFixed(2)]); }); }
  if (k === 'monthly') { const M = monthlyResults(+el.dataset.y, el.dataset.b); rows = [['Month', 'Revenue', 'Direct costs', 'Gross', 'Overhead', 'After overhead', 'Cash in', 'Cash out', 'Net cash']]; M.forEach(m => rows.push([`${el.dataset.y}-${String(m.m + 1).padStart(2, '0')}`, ...['revT', 'cost', 'gross', 'oh', 'net', 'cin', 'cout', 'cash'].map(x => m[x].toFixed(2))])); }
  download(`opsboss-${k}-${d}.csv`, csv(rows), 'text/csv');
  runLog('export.' + k, `Exported ${rows.length - 1} ${k} rows to CSV`, { system: 'QuickBooks' });
  save();
}

// ── Automation log ──
ROUTES.runs = () => {
  p3Init();
  const f = state.filters.rs || 'all', list = (db.runs || []).filter(r => f === 'all' || (f === 'error' ? r.status === 'error' : r.system === f)).sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
  return head('Automation log', 'Every automation, webhook, import and export with its result. Failed runs can be retried without duplicating tasks, invoices or messages.') + `
  <div class="tabs">${[['all', 'All'], ['error', 'Failed'], ['OpsBoss', 'Tasquill'], ['HighLevel', 'HighLevel'], ['QuickBooks', 'QuickBooks']].map(([k, v]) => `<button data-act="filt" data-f="rs" data-v="${k}" class="${f === k ? 'on' : ''}">${v}${k === 'error' ? ` <span class="muted">${(db.runs || []).filter(r => r.status === 'error').length}</span>` : ''}</button>`).join('')}</div>
  <div class="card"><div class="table-wrap"><table><thead><tr><th>When</th><th>System</th><th>Event</th><th>Result</th><th>Detail</th><th></th></tr></thead><tbody>${list.slice(0, 300).map(r => `<tr><td class="small">${new Date(r.ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</td><td class="small">${esc(r.system === 'OpsBoss' ? 'Tasquill' : r.system || '')}</td><td class="small b">${esc(r.kind)}</td><td>${pill(RUN_ST, r.status)}${num(r.attempts) > 1 ? `<div class="small muted">${r.attempts} attempts</div>` : ''}</td><td class="small">${esc(r.detail || '')}${r.ids && r.ids.formName ? `<div class="muted">form: ${esc(r.ids.formName)}${r.ids.formId ? ' (' + esc(r.ids.formId) + ')' : ''}</div>` : ''}${r.ids && r.ids.calendarName ? `<div class="muted">calendar: ${esc(r.ids.calendarName)}${r.ids.calendarId ? ' (' + esc(r.ids.calendarId) + ')' : ''}</div>` : ''}</td><td class="right">${r.status === 'error' && r.retry ? `<button class="btn sm" data-act="runRetry" data-id="${r.id}">↻ Retry</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No runs yet.</td></tr>'}</tbody></table></div></div>`;
};
async function runRetry(r) {
  r.attempts = num(r.attempts) + 1;
  try {
    if (r.kind.startsWith('ghl.') && r.retry && r.retry.payload) {
      if (!(cloud.ghl && cloud.ghl.webhookKey)) throw new Error('Only an admin can retry HighLevel webhooks');
      const res = await fetch(`${CFG.url}/functions/v1/opsboss-ghl-webhook${r.retry.url}&key=${cloud.ghl.webhookKey}&retry=${encodeURIComponent(r.id)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: r.retry.payload });
      const o = await res.json().catch(() => ({})); if (!res.ok) throw new Error(o.error || 'HTTP ' + res.status);
      toast('Webhook reprocessed ✓'); return;
    }
    if (r.kind === 'qbo.pull') { const o = await qboCall('pull', { since: r.retry && r.retry.since }); r.status = 'ok'; r.detail += ` · retried: ${o.created} new, ${o.updated} updated`; toast('QuickBooks sync retried ✓'); return; }
    if (r.kind === 'wf.message' && r.retry && r.retry.taskId) {
      const t = (db.tasks || []).find(x => x.id === r.retry.taskId);
      if (!t || t.done) { r.status = 'duplicate'; r.detail += ' · already sent/closed, not resent'; toast('Already sent — not resent'); return; }
      await ghlSend(cust(t.customerId), t.channel === 'email' ? 'Email' : 'SMS', t.body, db.settings.company);
      t.done = true; t.doneAt = iso(new Date()); t.sentVia = 'highlevel'; r.status = 'ok'; r.detail += ' · sent on retry'; toast('Message sent ✓'); return;
    }
    throw new Error('This run cannot be retried automatically');
  } catch (e) { r.status = 'error'; r.detail = String(r.detail || '').replace(/ · retry failed:.*$/, '') + ' · retry failed: ' + e.message; toast(e.message); }
  finally { save(); render(); }
}

// ── Settings: lead sources, alert rules, overhead, outbound mode ──
function p3SettingsCards() {
  p3Init();
  const s = db.settings, R = s.alertRules, o = s.overhead, dis = canAdmin() ? '' : 'disabled';
  const lastSeen = k => { const r = (db.runs || []).find(x => x.source === k); return r ? ago(r.ts) + ' ago' : 'not yet'; };
  const ownerOpts = sel => `<option value="">— Unassigned —</option>${db.techs.map(t => `<option value="${t.id}" ${sel === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}`;
  const wh = k => cloud.ghl && cloud.ghl.webhookKey ? `${CFG.url}/functions/v1/opsboss-ghl-webhook?event=lead&src=${k}&key=${cloud.ghl.webhookKey}` : '';
  return `<div class="card mt"><div class="card-h"><h3>Outbound communications</h3><span class="pill ${s.outboundLive ? 'ok' : 'warn'}">${s.outboundLive ? 'Live' : 'Test mode'}</span></div><div class="card-b">
    <label class="check"><input type="checkbox" data-act-input="settingBool" data-k="outboundLive" ${s.outboundLive ? 'checked' : ''} ${dis}><span><b>Activate automatic outbound messages</b> (workflow SMS/email through HighLevel). While off, automations prepare the message as a task and log it as “Test mode” — nothing is sent automatically. Messages a person sends by hand are not affected.</span></label>
    <p class="small muted">Single sender per channel: SMS, email and calls go only through HighLevel (Tasquill never sends them directly). HighLevel’s own workflows should not send the same message — keep each reminder in one system. Customers who opt out (STOP, or a consent webhook) are skipped automatically; language is taken from the contact.</p></div></div>
  <div class="card mt"><div class="card-h"><h3>Lead sources (HighLevel mapping)</h3>${cloud.on && ghlOn() ? '<button class="btn sm" data-act="ghlVerify">✓ Verify IDs in HighLevel</button>' : ''}</div><div class="card-b">
    <p class="small muted">Each source is matched by its own webhook URL (most reliable), then by form ID, calendar ID, form/calendar name, tag or UTM source. Leads from unmatched sources go to the Exceptions inbox.</p>
    <div id="ghlVerifyOut"></div>
    ${s.leadSources.map((x, i) => `<details class="mt" ${i === 0 ? '' : ''}><summary><b>${esc(x.label)}</b> <span class="small muted">· ${x.division === 'auto' ? 'service auto-detected' : DIV[x.division] ? DIV[x.division].name : ''} · ${x.pipeline === 'sales' ? 'Sales pipeline' : 'Marketing Leads'} · last lead ${lastSeen(x.key)}</span>${x.active === false ? ' <span class="pill">off</span>' : ''}</summary><div class="form mt">
      ${[['label', 'Name'], ['formIds', 'Form IDs (comma separated)'], ['formNames', 'Form names'], ['calendarIds', 'Calendar IDs'], ['calendarNames', 'Calendar names'], ['tags', 'Tags'], ['sources', 'UTM / source contains']].map(([k, l]) => `<label class="f">${l}<input class="inp" data-act-input="leadSrc" data-i="${i}" data-k="${k}" value="${esc(x[k] || '')}" ${dis}></label>`).join('')}
      <label class="f">Service<select class="inp" data-act-input="leadSrc" data-i="${i}" data-k="division" ${dis}>${[['auto', 'Detect from form/tags'], ...divOptions()].map(([k, v]) => `<option value="${k}" ${x.division === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="f">Pipeline<select class="inp" data-act-input="leadSrc" data-i="${i}" data-k="pipeline" ${dis}><option value="marketing" ${x.pipeline !== 'sales' ? 'selected' : ''}>Marketing Leads (Warm Leads)</option><option value="sales" ${x.pipeline === 'sales' ? 'selected' : ''}>Sales pipeline (New lead)</option></select></label>
      <label class="f">Owner (gets the first task)<select class="inp" data-act-input="leadSrc" data-i="${i}" data-k="owner" ${dis}>${ownerOpts(x.owner)}</select></label>
      <label class="f">Language<select class="inp" data-act-input="leadSrc" data-i="${i}" data-k="lang" ${dis}>${[['', 'From contact'], ['en', 'English'], ['es', 'Spanish'], ['pt', 'Portuguese']].map(([k, v]) => `<option value="${k}" ${(x.lang || '') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" data-act-input="leadSrc" data-i="${i}" data-k="active" ${x.active === false ? '' : 'checked'} ${dis}><span>Active</span></label>
      ${wh(x.key) ? `<label class="f full">Webhook URL for this source (HighLevel workflow → Webhook, POST)<input class="inp" readonly onclick="this.select()" value="${esc(wh(x.key))}"></label>` : ''}
    </div></details>`).join('')}
    ${canAdmin() ? '<button class="btn sm mt" data-act="leadSrcAdd">＋ Source</button>' : ''}
    ${cloud.ghl && cloud.ghl.webhookKey ? `<details class="mt"><summary class="b small">Appointment & consent webhooks</summary><label class="f mt">Appointment booked / rescheduled / cancelled (trigger: Appointment Status)<input class="inp" readonly onclick="this.select()" value="${esc(CFG.url + '/functions/v1/opsboss-ghl-webhook?event=appointment&src=solar_cal&key=' + cloud.ghl.webhookKey)}"></label><label class="f mt">Unsubscribe / DND (add &channel=sms|email|call|all and &value=off or on)<input class="inp" readonly onclick="this.select()" value="${esc(CFG.url + '/functions/v1/opsboss-ghl-webhook?event=consent&channel=all&value=off&key=' + cloud.ghl.webhookKey)}"></label><p class="small muted">Recommended Custom Data in the webhook action: <code>formId</code>, <code>formName</code>, <code>calendarId</code>, <code>calendarName</code>, <code>appointmentId</code>, <code>startTime</code>, <code>endTime</code>, <code>status</code>, <code>language</code>, <code>service</code>. Repeated deliveries are ignored, so HighLevel retries never duplicate leads.</p></details>` : ''}
    <label class="f mt">Default owner for new leads<select class="inp" data-act-input="setting" data-k="leadOwnerDefault" ${dis}>${ownerOpts(s.leadOwnerDefault)}</select></label>
  </div></div>
  <div class="card mt"><div class="card-h"><h3>Alerts & escalation</h3></div><div class="card-b form">
    ${[['taskEscalateDays', 'Escalate overdue tasks after (days)'], ['blockedDays', 'Alert when blocked for (days)'], ['permitDays', 'Permit pending limit (days)'], ['interconnectDays', 'Interconnection / PTO limit (days)'], ['leadHours', 'New lead not contacted after (hours)'], ['doneNotInvoicedDays', 'Completed, not invoiced after (days)'], ['poPendingDays', 'PO waiting for approval (days)'], ['dayCapacity', 'Crew capacity per day (hours)']].map(([k, l]) => `<label class="f">${l}<input class="inp" type="number" data-act-input="alertRule" data-k="${k}" value="${esc(R[k])}" ${dis}></label>`).join('')}
    <label class="f">Escalate to (manager)<select class="inp" data-act-input="alertRule" data-k="escalateTo" ${dis}><option value="">—</option>${db.techs.map(t => `<option ${R.escalateTo === t.name ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    <label class="f">Then to (direction)<select class="inp" data-act-input="alertRule" data-k="directionName" ${dis}><option value="">—</option>${db.techs.map(t => `<option ${R.directionName === t.name ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
  </div></div>
  ${isFin() ? `<div class="card mt"><div class="card-h"><h3>Overhead allocation rule</h3></div><div class="card-b form">
    <label class="f">Rule<select class="inp" data-act-input="overhead" data-k="mode" ${dis}><option value="pct_revenue" ${o.mode === 'pct_revenue' ? 'selected' : ''}>% of contract value</option><option value="pct_cost" ${o.mode === 'pct_cost' ? 'selected' : ''}>% of projected cost</option><option value="flat" ${o.mode === 'flat' ? 'selected' : ''}>Flat amount per project</option></select></label>
    <label class="f">${o.mode === 'flat' ? 'Amount per project ($)' : 'Percentage (%)'}<input class="inp" type="number" step="0.01" data-act-input="overhead" data-k="${o.mode === 'flat' ? 'flat' : 'pct'}" value="${esc(o.mode === 'flat' ? o.flat : o.pct)}" ${dis}></label>
    <label class="f">Fixed monthly overhead in company results ($)<input class="inp" type="number" step="0.01" data-act-input="overhead" data-k="monthly" value="${esc(o.monthly || 0)}" ${dis}></label>
    <label class="f full">Note<input class="inp" data-act-input="overhead" data-k="note" value="${esc(o.note || '')}" ${dis}></label>
  </div></div>` : ''}`;
}

// ── Bell + nav ──
function renderBell() {
  const b = $('#bellBtn'); if (!b || !db) return;
  let n = 0; try { n = alertsAll().filter(a => !a.acked && a.sev !== 'info').length; } catch (e) { n = 0; }
  $('#bellN').textContent = n ? (n > 99 ? '99+' : n) : ''; $('#bellN').hidden = !n;
}

// Wrappers de pantallas existentes
const _mywork = ROUTES.mywork;
ROUTES.mywork = () => { const html = _mywork(), al = alertsAll().filter(a => !a.acked && a.sev !== 'info'); const card = al.length ? `<div class="card mb"><div class="card-h"><h3>🔔 Needs attention <span class="muted small">${al.length}</span></h3><a class="btn sm" href="#/alerts">All alerts</a></div><div class="card-b">${al.slice(0, 5).map(a => `<div class="list-item"><span class="pill ${a.sev}">${esc(a.kind)}</span><div style="flex:1;min-width:0"><a href="${a.href}" class="small b">${esc(a.title)}</a><div class="small muted">${esc(a.text || '')}${a.level > 1 ? ' · escalated to ' + LVL[a.level] : ''}</div></div></div>`).join('')}</div></div>` : ''; const i = html.indexOf('<div class="grid g2">'); return i > 0 ? html.slice(0, i) + card + html.slice(i) : html + card; };
const _schedule = ROUTES.schedule;
ROUTES.schedule = () => {
  const html = _schedule(), cf = calConflicts(), ws = state.week, we = addDays(ws, 7);
  const ap = (db.appts || []).filter(a => a.start && new Date(a.start) >= ws && new Date(a.start) < we).sort((a, b) => new Date(a.start) - new Date(b.start));
  const changes = db.jobs.flatMap(j => (j.history || []).filter(h => /^Rescheduled/.test(h.text) && daysSince(h.ts) <= 14).map(h => ({ j, h }))).sort((a, b) => b.h.ts.localeCompare(a.h.ts));
  const extra = `${cf.length ? `<div class="card mb" style="border-color:var(--bad)"><div class="card-h"><h3>⚠ Conflicts (${cf.length})</h3></div><div class="card-b">${cf.map(c => `<div class="list-item small"><span class="pill bad">Conflict</span><div style="flex:1"><b>${esc(c.title)}</b> · ${esc(c.text)}</div></div>`).join('')}</div></div>` : ''}
  <div class="grid g2 mb"><div class="card"><div class="card-h"><h3>📅 Visits & appointments this week (${ap.length})</h3></div><div class="card-b">${ap.map(a => `<div class="list-item small"><span class="pill ${a.status === 'cancelled' ? '' : a.status === 'booked' ? 'info' : 'ok'}">${esc(a.status)}</span><div style="flex:1"><b>${fDay(a.start)} ${fTime(a.start)}</b> · ${esc(a.title)}${a.assignedTo ? ' · ' + esc(a.assignedTo) : ''}${a.reschedules ? ` · <span class="down">rescheduled ×${a.reschedules}</span>` : ''}</div><a href="#/customer/${a.customerId}">${esc(cust(a.customerId).name)}</a></div>`).join('') || '<span class="muted small">No visits booked from HighLevel calendars this week.</span>'}</div></div>
  <div class="card"><div class="card-h"><h3>Schedule changes (14 days)</h3></div><div class="card-b">${changes.slice(0, 8).map(({ j, h }) => `<div class="list-item small"><div style="flex:1"><a href="#/job/${j.id}">${j.number}</a> · ${esc(h.text)}</div><span class="muted">${esc(h.by || '')} · ${ago(h.ts)}</span></div>`).join('') || '<span class="muted small">No reschedules.</span>'}</div></div></div>`;
  const i = html.indexOf('<div class="card mb"><div class="card-h"><h3>Unscheduled'); return i > 0 ? html.slice(0, i) + extra + html.slice(i) : html + extra;
};
const _schedAfter = ROUTES['schedule:after'];
ROUTES['schedule:after'] = () => { _schedAfter(); gcalOverlay(); const ids = new Set(calConflicts().flatMap(c => c.jobs)); $$('[data-job]').forEach(el => { if (ids.has(el.dataset.job)) { el.style.outline = '2px solid var(--bad)'; el.title = '⚠ Conflict · ' + el.title; } }); };
const _customer = ROUTES.customer;
ROUTES.customer = id => { const html = _customer(id), c = byId('customers', id); if (!c) return html; const cs = { sms: true, email: true, call: true, ...(c.consent || {}) }; const strip = `<div class="card mb"><div class="card-b row" style="flex-wrap:wrap;gap:14px"><span class="small b">Communication preferences</span>${['sms', 'email', 'call'].map(ch => `<label class="check small"><input type="checkbox" data-act-input="custConsent" data-id="${c.id}" data-ch="${ch}" ${cs[ch] ? 'checked' : ''}><span>${ch.toUpperCase()}</span></label>`).join('')}<label class="small row" style="gap:6px">Language<select class="inp" style="width:auto;padding:4px 8px" data-act-input="custLang" data-id="${c.id}">${[['', '—'], ['en', 'English'], ['es', 'Spanish'], ['pt', 'Portuguese']].map(([k, v]) => `<option value="${k}" ${(c.lang || '') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>${(c.consentLog || [])[0] ? `<span class="small muted">Last change: ${esc(c.consentLog[0].text)} · ${esc(c.consentLog[0].by)} · ${fDate(c.consentLog[0].ts)}</span>` : ''}</div></div>`; const i = html.indexOf('<div class="tabs">'); return i > 0 ? html.slice(0, i) + strip + html.slice(i) : html; };

/* ───────────── Phase 3 actions ───────────── */
Object.assign(ACT, {
  alertAck: el => { p3Init(); const k = el.dataset.k; db.alerts.push({ id: 'ack-' + hash36(k + me()), kind: 'ack', ackKey: k, level: +el.dataset.l || 1, by: me(), ts: iso(new Date()) }); if (el.dataset.s) { const a = db.alerts.find(x => x.id === el.dataset.s); if (a) a.readBy = [...new Set([...(a.readBy || []), me()])]; } save(); render(); },
  alertSnooze: el => { p3Init(); const k = el.dataset.k; db.alerts = db.alerts.filter(x => !(x.kind === 'ack' && x.ackKey === k && x.by === me())); db.alerts.push({ id: 'ack-' + hash36(k + me()), kind: 'ack', ackKey: k, level: 9, until: iso(addDays(new Date(), 1)), by: me(), ts: iso(new Date()) }); save(); render(); toast('Snoozed until tomorrow'); },
  alertScan: () => alertScan(true),
  commSim: el => commModal(projInit(byId('jobs', el.dataset.id))),
  commRuleNew: () => commRuleModal(null),
  commRuleVersion: el => commRuleModal(db.settings.commRules.find(r => r.id === el.dataset.r)),
  commPaid: el => { const j = projInit(byId('jobs', el.dataset.id)), c = commsOf(j).find(x => x.id === el.dataset.c); const pay = commPayable(j, c); const go = () => { c.status = 'paid'; c.paidAt = iso(new Date()); c.paidBy = me(); hist(j, `Commission paid to ${c.rep}: ${money2(c.amount)}`); runLog('commission.paid', `${j.number} · ${c.rep} · ${money2(c.amount)}`); }; if (!pay.ok) confirmDlg(`The payment condition is not met yet (${esc(pay.why)}). Mark as paid anyway?`, go); else { go(); save(); render(); } },
  commVoid: el => { const j = projInit(byId('jobs', el.dataset.id)), c = commsOf(j).find(x => x.id === el.dataset.c); const why = prompt('Reason to void this commission?'); if (!why) return; c.status = 'void'; c.voidReason = why; c.voidBy = me(); hist(j, `Commission voided (${c.rep}): ${why}`); save(); render(); },
  ledgerMatch: () => { const n = autoMatchLedger(); runLog('ledger.match', `Auto-match assigned ${n} transaction${n === 1 ? '' : 's'} to projects`, { system: 'QuickBooks' }); save(); render(); toast(`${n} transaction${n === 1 ? '' : 's'} matched`); },
  excResolve: el => { p3Init(); const s = excState(el.dataset.id), to = el.dataset.s; let note = ''; if (to !== 'open') { note = prompt(to === 'resolved' ? 'How was it resolved?' : 'Why ignore it?') || ''; if (to === 'ignored' && !note) { toast('A reason is required to ignore an exception'); return; } } s.status = to; s.note = note || s.note; s.resolvedBy = to === 'open' ? '' : me(); s.resolvedAt = to === 'open' ? '' : iso(new Date()); (s.history = s.history || []).unshift({ ts: iso(new Date()), by: me(), text: `${to}${note ? ': ' + note : ''}` }); save(); render(); },
  qbExport: el => qbExport(el.dataset.k, el),
  qboConnect: async el => { el.disabled = true; try { const o = await qboCall('connect'); location.href = o.url; } catch (e) { toast(e.message); el.disabled = false; } },
  qboPull: async el => { el.disabled = true; el.textContent = 'Syncing…'; try { const o = await qboCall('pull', { full: !!el.dataset.full }); toast(`QuickBooks: ${o.created} new, ${o.updated} updated, ${o.unchanged} unchanged`); db.settings.ledgerUpdatedAt = iso(new Date()); db.settings.ledgerSource = 'QuickBooks API'; setTimeout(() => { const n = autoMatchLedger(); if (n) runLog('ledger.match', `Auto-match assigned ${n} QuickBooks transactions to projects`, { system: 'QuickBooks' }); save(); render(); }, 2500); } catch (e) { toast('QuickBooks: ' + e.message); } finally { save(); render(); } },
  qboDisconnect: () => confirmDlg('Disconnect QuickBooks? Imported transactions stay in Tasquill.', async () => { try { await qboCall('disconnect'); toast('QuickBooks disconnected'); } catch (e) { toast(e.message); } render(); }),
  runRetry: el => { const r = (db.runs || []).find(x => x.id === el.dataset.id); if (r) { el.disabled = true; runRetry(r); } },
  ghlVerify: async el => {
    el.disabled = true; const out = $('#ghlVerifyOut');
    try {
      const d = await ghlCall('sources'); const F = new Map((d.forms || []).map(f => [String(f.id).toLowerCase(), f.name])), C = new Map((d.calendars || []).map(c => [String(c.id).toLowerCase(), c.name]));
      const ids = s => String(s || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean);
      const rows = db.settings.leadSources.map(s => { const fi = ids(s.formIds).map(id => F.has(id.toLowerCase()) ? `<span class="pill ok">✓ form ${esc(F.get(id.toLowerCase()))}</span>` : `<span class="pill bad">✗ form ${esc(id)} not found</span>`), ci = ids(s.calendarIds).map(id => C.has(id.toLowerCase()) ? `<span class="pill ok">✓ calendar ${esc(C.get(id.toLowerCase()))}</span>` : `<span class="pill bad">✗ calendar ${esc(id)} not found</span>`); const byName = [...ids(s.formNames).map(n => [...F.values()].some(v => String(v).toLowerCase().includes(n.toLowerCase())) ? `<span class="pill ok">✓ form “${esc(n)}”</span>` : `<span class="pill warn">form “${esc(n)}” not found</span>`), ...ids(s.calendarNames).map(n => [...C.values()].some(v => String(v).toLowerCase().includes(n.toLowerCase())) ? `<span class="pill ok">✓ calendar “${esc(n)}”</span>` : `<span class="pill warn">calendar “${esc(n)}” not found</span>`)]; return `<div class="list-item" style="flex-wrap:wrap"><b class="small" style="min-width:160px">${esc(s.label)}</b><div class="row" style="gap:4px;flex-wrap:wrap">${[...fi, ...ci, ...byName].join('') || '<span class="small muted">matched by URL/source only</span>'}</div></div>`; });
      out.innerHTML = `<div class="card mb"><div class="card-b"><div class="small muted mb">HighLevel has ${(d.forms || []).length} forms and ${(d.calendars || []).length} calendars${d.formsError ? ' · forms: ' + esc(d.formsError) : ''}${d.calendarsError ? ' · calendars: ' + esc(d.calendarsError) : ''}</div>${rows.join('')}<details class="mt"><summary class="small">All forms & calendars (IDs)</summary><div class="small">${[...(d.forms || []).map(f => `Form · ${esc(f.name)} · <code>${esc(f.id)}</code>`), ...(d.calendars || []).map(c => `Calendar · ${esc(c.name)} · <code>${esc(c.id)}</code>`)].join('<br>')}</div></details></div></div>`;
      runLog('ghl.verify', `Verified lead source IDs: ${(d.forms || []).length} forms, ${(d.calendars || []).length} calendars in HighLevel`, { system: 'HighLevel' }); save();
    } catch (e) { out.innerHTML = `<div class="auth-msg bad">HighLevel: ${esc(e.message)}</div>`; }
    el.disabled = false;
  },
  leadSrcAdd: () => { p3Init(); db.settings.leadSources.push({ key: 'src' + uid().slice(0, 5), label: 'New source', division: 'auto', pipeline: 'marketing' }); save(); render(); },
});
Object.assign(INPUT, {
  ledgerCsv: el => { const f = el.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { const o = importLedgerCsv(String(r.result), f.name); toast(`Imported: ${o.created} new, ${o.updated} updated, ${o.same} unchanged · ${o.matched} matched to projects`); render(); } catch (e) { toast('Import failed: ' + e.message); runLog('ledger.import', `CSV "${f.name}" failed: ${e.message}`, { status: 'error', system: 'QuickBooks' }); save(); } }; r.readAsText(f); el.value = ''; },
  ledgerProject: el => { const l = db.ledger.find(x => x.id === el.dataset.id); if (!l) return; if (el.value === '__overhead') { l.overhead = true; l.projectId = ''; } else { l.overhead = false; l.projectId = el.value; } l.assignedBy = me(); l.matchedBy = ''; if (l.projectId) { const j = db.jobs.find(x => x.id === l.projectId); if (j) hist(projInit(j), `QuickBooks ${LEDGER_T[l.type] || l.type} ${l.num || ''} (${money2(l.amount)}) assigned to this project`); } save(); render(); },
  excAssign: el => { p3Init(); const s = excState(el.dataset.id); s.assignee = el.value; (s.history = s.history || []).unshift({ ts: iso(new Date()), by: me(), text: 'assigned to ' + (el.value || 'nobody') }); save(); },
  filtSel: el => { state.filters[el.dataset.f] = el.value; render(); },
  leadSrc: el => { const s = db.settings.leadSources[+el.dataset.i]; s[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; save(); if (el.tagName === 'SELECT' || el.type === 'checkbox') render(); },
  alertRule: el => { db.settings.alertRules[el.dataset.k] = el.type === 'number' ? num(el.value) : el.value; save(); },
  overhead: el => { db.settings.overhead[el.dataset.k] = ['mode', 'note'].includes(el.dataset.k) ? el.value : num(el.value); save(); if (el.dataset.k === 'mode') render(); },
  custConsent: el => { const c = byId('customers', el.dataset.id); c.consent = { sms: true, email: true, call: true, ...(c.consent || {}) }; c.consent[el.dataset.ch] = el.checked; (c.consentLog = c.consentLog || []).unshift({ ts: iso(new Date()), by: me(), text: `${el.dataset.ch.toUpperCase()} ${el.checked ? 'opt-in' : 'opt-out'}` }); save(); render(); },
  custLang: el => { byId('customers', el.dataset.id).lang = el.value; save(); },
});


/* ═════════════ PHASE 4 — FIELD & POST-SALE ═════════════ */
const P4_COLLS = ['tickets', 'warranties'];
const TK_ST = { new: ['New', 'warn'], scheduled: ['Scheduled', 'info'], inprogress: ['In progress', 'brand'], resolved: ['Resolved', 'ok'], closed: ['Closed', ''] };
const TK_PRI = { low: ['Low', ''], normal: ['Normal', 'info'], high: ['High', 'warn'], urgent: ['Urgent', 'bad'] };
const SERIAL_DEFAULTS = { solar: ['Inverter / microinverters', 'Battery', 'Production meter / gateway', 'Solar modules (one serial is enough)'], hvac: ['Outdoor unit', 'Indoor unit / air handler', 'Thermostat'], roofing: [] };
const WARRANTY_DEFAULTS = {
  solar: [['Workmanship', 'Nexis Power', 10, false], ['Roof penetrations (leaks)', 'Nexis Power', 10, false], ['Solar modules — product', 'Manufacturer', 25, true], ['Inverter / microinverters', 'Manufacturer', 25, true], ['Battery', 'Manufacturer', 10, true]],
  hvac: [['Workmanship / labor', 'Nexis Power', 2, false], ['Parts (registered)', 'Manufacturer', 10, true], ['Compressor', 'Manufacturer', 10, true]],
  roofing: [['Workmanship', 'Nexis Power', 10, false], ['Roof system — manufacturer', 'Manufacturer', 25, true]],
};
function p4Init() {
  P4_COLLS.forEach(k => db[k] = db[k] || []);
  const s = db.settings;
  if (!s.serialReqs) s.serialReqs = JSON.parse(JSON.stringify(SERIAL_DEFAULTS));
  if (!s.warrantyDefaults) s.warrantyDefaults = JSON.parse(JSON.stringify(coSwap(WARRANTY_DEFAULTS)));
  if (s.serviceRate == null) s.serviceRate = 125;
  if (s.partsMarkup == null) s.partsMarkup = 40;
  s.counters = s.counters || {};
}
const myTech = () => db.techs.find(t => (t.email || '').toLowerCase() === me().toLowerCase()) || (state.iam && tech(state.iam));
const techRate = t => { const r = (db.settings.techRates || {})[t && t.id]; return num(r != null && r !== '' ? r : (db.settings.laborRate || 45)); };
const dl = (d, n) => ymd(addDays(parseLocal(d), n));

// ── Upload queue (photos taken offline or when the upload fails) ──
const UQ = { db: null, list: [] };
function uqOpen() { return UQ.db || (UQ.db = new Promise((res, rej) => { try { const r = indexedDB.open('opsboss-uploads', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } })); }
async function uqTx(mode, fn) { const d = await uqOpen(); return new Promise((res, rej) => { const tx = d.transaction('q', mode), st = tx.objectStore('q'); const out = fn(st); tx.oncomplete = () => res(out && out.result !== undefined ? out.result : out); tx.onerror = () => rej(tx.error); }); }
const uqPut = item => uqTx('readwrite', st => st.put(item));
const uqDel = id => uqTx('readwrite', st => st.delete(id));
const uqAll = () => uqTx('readonly', st => st.getAll());
async function uqRefresh() { try { UQ.list = (await uqAll()) || []; } catch (e) { UQ.list = []; } const b = $('#uqBar'); if (b) b.outerHTML = uqBar(); }
const uqBar = () => { const n = UQ.list.length, failed = UQ.list.filter(x => x.error).length; return `<div id="uqBar">${n ? `<div class="card mb" style="border-color:${failed ? 'var(--bad)' : 'var(--warn)'}"><div class="card-b row" style="justify-content:space-between;flex-wrap:wrap"><span class="small b">${failed ? `⚠ ${failed} upload${failed > 1 ? 's' : ''} failed` : `⏳ ${n} photo${n > 1 ? 's' : ''} waiting to upload`}${navigator.onLine === false ? ' · you are offline' : ''}</span><span class="small muted">${failed ? esc(UQ.list.find(x => x.error).error) : 'They upload automatically when the connection is back.'}</span><button class="btn sm primary" data-act="uqRetry">↻ Retry now</button></div></div>` : ''}</div>`; };
async function uqFlush(manual) {
  if (!cloud.on || UQ.busy) return; UQ.busy = true; let ok = 0;
  try {
    for (const it of (await uqAll()) || []) {
      try {
        const { error } = await cloud.sb.storage.from('opsboss-photos').upload(it.path, it.blob, { contentType: 'image/jpeg', upsert: true });
        if (error) throw error;
        await uqDel(it.id); ok++;
        const j = db.jobs.find(x => x.id === it.jobId), s = j && (j.reqPhotos || []).find(x => x.id === it.id);
        if (s) { delete s.pending; s.uploadedAt = iso(new Date()); }
      } catch (e) { it.error = e.message || String(e); it.attempts = (it.attempts || 0) + 1; it.lastTry = iso(new Date()); await uqPut(it); }
    }
  } finally { UQ.busy = false; }
  if (ok) { runLog('photos.upload', `${ok} queued photo${ok > 1 ? 's' : ''} uploaded`); save(); }
  await uqRefresh(); if (ok || manual) { toast(ok ? `📷 ${ok} photo${ok > 1 ? 's' : ''} uploaded` : 'Still waiting for a connection'); render(); }
}
window.addEventListener('online', () => setTimeout(() => uqFlush(), 1500));

// ── Handover (completion package) ──
function handoverStatus(j) {
  projInit(j);
  const st = photoStatus(j), pend = (j.reqPhotos || []).filter(s => s.pending).length;
  const reqSerials = (db.settings.serialReqs || {})[j.division] || [], eq = j.installedEquip || [];
  const missingSerials = reqSerials.filter(t => !eq.some(e => e.type === t && String(e.serial || '').trim()));
  const permits = db.permits.filter(p => p.jobId === j.id), openPermits = permits.filter(p => !['passed', 'approved'].includes(p.status));
  const F = finOf(j);
  return [
    { key: 'photos', label: 'Required photos', ok: !st.missing.length && !pend, detail: st.missing.length ? `${st.missing.length} missing` : pend ? `${pend} still uploading` : `${st.requiredDone}/${st.required}`, href: '#/photos/' + j.id },
    { key: 'serials', label: 'Equipment serial numbers', ok: !missingSerials.length, detail: missingSerials.length ? 'Missing: ' + missingSerials.join(', ') : `${eq.length} recorded`, href: '#/wo/' + j.id },
    { key: 'inspections', label: 'Permits & inspections', ok: !openPermits.length, detail: permits.length ? (openPermits.length ? openPermits.map(p => `${p.type}: ${PERMIT_ST[p.status] ? PERMIT_ST[p.status][0] : p.status}`).join(', ') : 'All passed') : 'None on file', href: '#/permits' },
    { key: 'signoff', label: 'Customer sign-off', ok: !!j.signoff, detail: j.signoff ? `${j.signoff.name} · ${fDate(j.signoff.at)}` : 'Not signed', href: '#/wo/' + j.id },
    { key: 'invoice', label: 'Final invoice', ok: F.revenue <= 0.009 || F.unbilled <= 0.009, detail: F.unbilled > 0.009 ? money2(F.unbilled) + ' not invoiced' : 'Invoiced', href: '#/job/' + j.id },
  ];
}
// Al completar la instalación: pide lo que falta, registra garantías y guarda el equipo en el cliente. Idempotente.
function onCompleted(j) {
  p4Init(); projInit(j);
  const c = cust(j.customerId), today = ymd(new Date()), items = handoverStatus(j); let tasks = 0, wn = 0;
  items.filter(i => !i.ok && i.key !== 'invoice').forEach(i => { const dedupe = 'ho:' + j.id + ':' + i.key; if (db.tasks.some(t => t.dedupe === dedupe && !t.done)) return; db.tasks.unshift({ id: uid(), title: `Handover ${j.number}: ${i.label} — ${i.detail}`, due: today, assignee: (j.techIds || [])[0] || '', done: false, customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'Installation complete', createdAt: iso(new Date()), dedupe }); tasks++; });
  if (!db.warranties.some(w => w.jobId === j.id) && !j.ticketId) {
    for (const [type, provider, years, reg] of ((db.settings.warrantyDefaults || {})[j.division] || [])) {
      const eqm = (j.installedEquip || []).find(e => type.toLowerCase().includes(String(e.type).split(' ')[0].toLowerCase()));
      db.warranties.push({ id: uid(), jobId: j.id, customerId: j.customerId, division: j.division, type, provider, item: eqm ? [eqm.brand, eqm.model].filter(Boolean).join(' ') : '', serial: eqm ? eqm.serial : '', start: today, end: dl(today, Math.round(num(years) * 365.25)), years: num(years), needsRegistration: !!reg, registered: !reg, registerBy: reg ? dl(today, 60) : '', createdAt: iso(new Date()) });
      if (reg) db.tasks.unshift({ id: uid(), title: `Register ${type} warranty with the manufacturer (${j.number})`, due: dl(today, 30), assignee: '', done: false, customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'Warranty registration', createdAt: iso(new Date()), dedupe: 'wreg:' + j.id + ':' + type });
      wn++;
    }
  }
  (j.installedEquip || []).forEach(e => { c.equipment = c.equipment || []; if (c.equipment.some(x => x.fromJob === j.id && x.serial === e.serial && x.type === e.type)) return; const w = db.warranties.filter(x => x.jobId === j.id).sort((a, b) => b.end.localeCompare(a.end))[0]; c.equipment.push({ id: uid(), type: e.type, brand: e.brand || '', model: e.model || '', serial: e.serial || '', installed: today, warranty: w ? w.end : '', fromJob: j.id }); });
  j.handover = { ...(j.handover || {}), completedAt: iso(new Date()), ready: items.every(i => i.ok) };
  hist(j, `Installation complete: ${wn} warranties registered, ${tasks} handover task${tasks === 1 ? '' : 's'} created`);
  runLog('job.completed', `${j.number}: handover ${items.filter(i => i.ok).length}/${items.length} ready · ${wn} warranties started · ${tasks} tasks`, { key: 'complete:' + j.id });
}
async function handoverPdf(j) {
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'pt', format: 'letter' }), s = db.settings, c = cust(j.customerId), M = 40;
  const pt = x => String(x ?? '').replace(/[—–]/g, '-').replace(/·/g, '|').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x00-\xFF]/g, '');
  let y = 60; const line = (t, size = 10, bold = false, color = 20) => { if (y > 740) { doc.addPage(); y = 50; } doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color); const w = doc.splitTextToSize(pt(t), 532); doc.text(w, M, y); y += w.length * (size + 4); };
  line(s.company || 'Tasquill', 18, true); line([s.address, s.phone, s.email, s.license].filter(Boolean).join(' · '), 9, false, 110); y += 12;
  line('Project Handover Package', 16, true); line(`${j.number} · ${j.title}`, 11); line(`${c.name} · ${projAddress(j)}`, 10, false, 90); line(`Completed: ${fDate(j.completedAt || new Date())}`, 10, false, 90); y += 10;
  line('Checklist', 12, true); handoverStatus(j).forEach(i => line(`${i.ok ? '[x]' : '[ ]'} ${i.label} — ${i.detail}`)); y += 8;
  line('Installed equipment', 12, true); (j.installedEquip || []).forEach(e => line(`${e.type}: ${[e.brand, e.model].filter(Boolean).join(' ')} · S/N ${e.serial || '-'}`)); if (!(j.installedEquip || []).length) line('None recorded', 10, false, 120); y += 8;
  line('Warranties', 12, true); db.warranties.filter(w => w.jobId === j.id).forEach(w => line(`${w.type} (${w.provider}) · ${fDate(parseLocal(w.start))} to ${fDate(parseLocal(w.end))}${w.needsRegistration ? (w.registered ? ' · registered ' + (w.regNumber || '') : ' · registration pending') : ''}`)); y += 8;
  line('Permits & inspections', 12, true); db.permits.filter(p => p.jobId === j.id).forEach(p => line(`${p.type} · ${p.jurisdiction || ''} · #${p.number || '-'} · ${PERMIT_ST[p.status] ? PERMIT_ST[p.status][0] : p.status}`)); y += 8;
  if (j.signoff) { line('Customer sign-off', 12, true); line(`${j.signoff.name} · ${new Date(j.signoff.at).toLocaleString('en-US')}`); if (j.signoff.sig) { if (y > 640) { doc.addPage(); y = 50; } try { doc.addImage(j.signoff.sig, 'PNG', M, y, 220, 80); y += 90; } catch (e) { /* firma no disponible */ } } }
  line('Service & warranty claims: ' + [s.phone, s.email].filter(Boolean).join(' · '), 9, false, 110);
  doc.save(`${j.number}-handover.pdf`);
  runLog('handover.pdf', `${j.number}: handover package generated`);
}

// ── Mobile work order ──
ROUTES.wo = id => {
  const j = db.jobs.find(x => x.id === id); if (!j) return '<div class="empty">Work order not found</div>';
  projInit(j); p4Init();
  const c = cust(j.customerId), st = photoStatus(j), mt = myTech(), prop = (c.properties || []).find(p => p.id === j.propertyId) || {};
  const addr = projAddress(j), today = ymd(new Date());
  const stage = j.ops.stage, tasks = (j.ops.tasks[stage] || []);
  const clockOn = mt && j.clock && j.clock[mt.id];
  const hoursToday = sumBy(j.fin.labor.filter(l => l.date === today), l => l.hours);
  const reqSerials = (db.settings.serialReqs || {})[j.division] || [];
  const next = { scheduled: ['enroute', '🚐 On my way'], unscheduled: ['enroute', '🚐 On my way'], enroute: ['inprogress', '▶ Start work'], inprogress: ['completed', '✓ Complete job'] }[j.status];
  const ho = handoverStatus(j), permits = db.permits.filter(p => p.jobId === j.id);
  const sec = (title, body, extra = '') => `<div class="card mb"><div class="card-h"><h3>${title}</h3>${extra}</div><div class="card-b">${body}</div></div>`;
  return `<div class="small muted mb"><a href="#/field">Field</a> / ${j.number}</div>` + uqBar() + `
  <div class="card mb"><div class="card-b">
    <div class="row" style="justify-content:space-between;flex-wrap:wrap"><div><div class="b" style="font-size:18px">${j.number} · ${esc(j.title)}</div><div class="small muted">${divPill(j.division)} ${j.start ? fDay(j.start) + ' ' + fTime(j.start) + ' · ' + num(j.duration) + ' h' : 'Not scheduled'} · Stage: ${esc(stageLabel(j))}</div></div>${pill(JOB_ST, j.status)}</div>
    <div class="mt"><div class="b">${esc(c.name)}</div><a class="small" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}" target="_blank" rel="noopener">📍 ${esc(addr || 'No address')}</a>${prop.access || (c.property || {}).access ? `<div class="small mt"><b>Access:</b> ${esc(prop.access || c.property.access)}</div>` : ''}${j.notes ? `<div class="small mt"><b>Instructions:</b> ${esc(j.notes)}</div>` : ''}</div>
    <div class="row mt" style="flex-wrap:wrap">${c.phone ? `<a class="btn" href="tel:${esc(c.phone)}">📞 Call</a><a class="btn" href="sms:${esc(c.phone)}">✉ Text</a>` : ''}${next ? `<button class="btn primary" data-act="jobStatus" data-id="${j.id}" data-s="${next[0]}">${next[1]}</button>` : ''}<button class="btn danger" data-act="woIssue" data-id="${j.id}">⚠ Report a problem</button></div>
  </div></div>
  ${sec('⏱ Time', `${mt ? `<div class="row" style="flex-wrap:wrap"><button class="btn ${clockOn ? 'danger' : 'primary'}" data-act="woClock" data-id="${j.id}">${clockOn ? `■ Clock out (since ${fTime(j.clock[mt.id])})` : '▶ Clock in'}</button><span class="small muted">You: ${esc(mt.name)}</span></div>` : `<label class="f">Who are you?<select class="inp" data-act-input="iam">${techOptions().map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></label>`}
    <div class="small mt">${j.fin.labor.length ? j.fin.labor.slice(-6).map(l => `<div class="list-item small"><div style="flex:1">${esc((tech(l.techId) || {}).name || l.who || '')} · ${fDate(parseLocal(l.date))}</div><b>${num(l.hours)} h</b></div>`).join('') : '<span class="muted">No hours logged yet.</span>'}</div>
    <div class="row mt"><span class="small b">Today: ${hoursToday} h</span><button class="btn sm" data-act="woHours" data-id="${j.id}">＋ Add hours</button></div>`)}
  ${sec('✓ Tasks — ' + esc(stageLabel(j)), tasks.map(t => `<label class="check" style="padding:8px 0"><input type="checkbox" data-act-input="opsTask" data-id="${j.id}" data-s="${stage}" data-t="${t.id}" ${t.done ? 'checked' : ''}><span>${esc(t.t)}${t.doneBy ? ` <span class="small muted">· ${esc(t.doneBy)}</span>` : ''}</span></label>`).join('') + ((j.checklist || []).length ? `<details class="mt"><summary class="small b">Job checklist (${j.checklist.filter(t => t.done).length}/${j.checklist.length})</summary>${j.checklist.map(t => `<label class="check" style="padding:8px 0"><input type="checkbox" data-act-input="check" data-id="${j.id}" data-c="${t.id}" ${t.done ? 'checked' : ''}><span>${esc(t.t)}</span></label>`).join('')}</details>` : '') || '<span class="muted small">No tasks for this stage.</span>')}
  ${sec('📷 Photos', `${photoProgress(st)}<div class="row mt" style="justify-content:space-between"><span class="small">${st.done}/${st.total} photos · ${st.missing.length ? `<b class="down">${st.missing.length} required missing</b>` : '<b class="up">All required ✓</b>'}${(j.reqPhotos || []).some(s => s.pending) ? ` · ⏳ ${(j.reqPhotos || []).filter(s => s.pending).length} uploading` : ''}</span><a class="btn primary" href="#/photos/${j.id}">Open checklist</a></div>${photoPackSummary(j)}`)}
  ${sec('🔧 Scope', (j.items || []).map(i => `<div class="list-item small"><div style="flex:1">${esc(i.name)}</div><b>× ${num(i.qty)}</b></div>`).join('') || '<span class="muted small">No line items.</span>')}
  ${sec('📦 Materials used', (j.materials || []).map(m => `<div class="list-item small"><div style="flex:1">${esc(m.name)}${m.serial ? ` · S/N ${esc(m.serial)}` : ''}<div class="muted">${esc(m.by || '')} · ${fDate(m.ts)}</div></div><b>× ${num(m.qty)} ${esc(m.unit || '')}</b><button class="btn ghost sm danger" data-act="woMatDel" data-id="${j.id}" data-m="${m.id}">✕</button></div>`).join('') || '<span class="muted small">Nothing logged yet.</span>', `<button class="btn sm" data-act="woMat" data-id="${j.id}">＋ Material</button>`)}
  ${sec('🏷 Equipment & serial numbers', `${reqSerials.map(t => { const e = (j.installedEquip || []).find(x => x.type === t); return `<div class="list-item small"><span class="pill ${e && e.serial ? 'ok' : 'warn'}">${e && e.serial ? '✓' : 'Needed'}</span><div style="flex:1"><b>${esc(t)}</b>${e ? `<div class="muted">${esc([e.brand, e.model].filter(Boolean).join(' '))} · S/N ${esc(e.serial || '—')}</div>` : ''}</div><button class="btn sm" data-act="woEquip" data-id="${j.id}" data-t="${esc(t)}">${e ? 'Edit' : 'Add'}</button></div>`; }).join('')}${(j.installedEquip || []).filter(e => !reqSerials.includes(e.type)).map(e => `<div class="list-item small"><span class="pill ok">✓</span><div style="flex:1"><b>${esc(e.type)}</b><div class="muted">${esc([e.brand, e.model].filter(Boolean).join(' '))} · S/N ${esc(e.serial || '—')}</div></div><button class="btn sm" data-act="woEquip" data-id="${j.id}" data-e="${e.id}">Edit</button></div>`).join('')}`, `<button class="btn sm" data-act="woEquip" data-id="${j.id}">＋ Other</button>`)}
  ${(j.issues || []).length ? sec('⚠ Problems reported', j.issues.map(i => `<div class="list-item small"><span class="pill ${i.resolvedAt ? 'ok' : i.stops ? 'bad' : 'warn'}">${i.resolvedAt ? 'Resolved' : i.stops ? 'Stops work' : 'Open'}</span><div style="flex:1">${esc(i.text)}<div class="muted">${esc(i.by)} · ${fDate(i.ts)}</div></div></div>`).join('')) : ''}
  ${sec('📄 Documents', `${permits.map(p => `<div class="list-item small"><div style="flex:1">${esc(p.type)} permit ${p.number ? '#' + esc(p.number) : ''}</div>${pill(PERMIT_ST, p.status)}</div>`).join('') || '<div class="small muted">No permits on file.</div>'}<div class="row mt" style="flex-wrap:wrap"><button class="btn sm" data-act="photoPdf" data-id="${j.id}">⇩ Photo report</button><button class="btn sm" data-act="handoverPdf" data-id="${j.id}">⇩ Handover package</button></div>`)}
  ${sec('✍ Customer sign-off', j.signoff ? `<div class="row"><img src="${j.signoff.sig}" alt="Signature" style="height:60px;background:#fff;border:1px solid var(--border);border-radius:8px"><div class="small"><b>${esc(j.signoff.name)}</b><br>${new Date(j.signoff.at).toLocaleString('en-US')}</div></div>` : `<p class="small muted">Ask the customer to review the work and sign on the screen.</p><button class="btn primary" data-act="woSign" data-id="${j.id}">✍ Collect signature</button>`)}
  ${sec('Handover checklist', ho.map(i => `<div class="list-item small"><span class="pill ${i.ok ? 'ok' : 'warn'}">${i.ok ? '✓' : '…'}</span><div style="flex:1"><a href="${i.href}">${esc(i.label)}</a><div class="muted">${esc(i.detail)}</div></div></div>`).join(''))}`;
};
ROUTES['wo:after'] = () => { uqRefresh(); };
function sigPad(title, onDone) {
  modal({ title, body: `<label class="f">Customer name<input class="inp" id="sgName"></label><p class="small muted mt">Sign below</p><canvas id="sgPad" style="width:100%;height:180px;border:2px dashed var(--border);border-radius:12px;background:#fff;touch-action:none"></canvas><button class="btn sm mt" id="sgClear">Clear</button>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="sgOk">Save signature</button>', onMount(bg, close) {
    const cv = $('#sgPad', bg), ctx = cv.getContext('2d'); const fit = () => { const r = cv.getBoundingClientRect(); cv.width = r.width * 2; cv.height = r.height * 2; ctx.scale(2, 2); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#0f172a'; }; fit();
    let drawing = false, ink = false; const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.onpointerdown = e => { drawing = true; ink = true; cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); };
    cv.onpointermove = e => { if (!drawing) return; ctx.lineTo(...pos(e)); ctx.stroke(); };
    cv.onpointerup = () => { drawing = false; };
    $('#sgClear', bg).onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); ink = false; };
    $('#sgOk', bg).onclick = () => { const n = $('#sgName', bg).value.trim(); if (n.length < 2 || !ink) { toast('Name and signature are required'); return; } onDone({ name: n, sig: cv.toDataURL('image/png'), at: iso(new Date()), by: me() }); close(); save(); render(); };
  } });
}

// ── Service tickets & warranties ──
const tkNum = () => { p4Init(); const max = Math.max(1000, num(db.settings.counters.ticket), ...db.tickets.map(t => parseInt(String(t.number || '').replace(/\D/g, ''), 10) || 0)); db.settings.counters.ticket = max + 1; return 'T-' + (max + 1); };
const tkCost = t => sumBy(t.time, x => num(x.hours) * techRate(tech(x.techId))) + sumBy(t.parts, x => num(x.qty) * num(x.cost));
function tkWarranty(t) {
  const on = ymd(t.createdAt || new Date());
  return db.warranties.filter(w => (w.jobId && w.jobId === t.jobId) || (!t.jobId && w.customerId === t.customerId)).filter(w => w.start <= on && w.end >= on);
}
function tkHist(t, text) { (t.history = t.history || []).unshift({ ts: iso(new Date()), by: me(), text }); }
// Publica el costo del ticket: garantía → costo del proyecto original (categoría Warranty); si no, queda facturable.
function tkPostCost(t) {
  const j = t.jobId && db.jobs.find(x => x.id === t.jobId); if (!j) return;
  projInit(j); j.fin.costs = j.fin.costs.filter(c => c.ticketId !== t.id);
  if (t.warranty && tkCost(t) > 0) { j.fin.costs.push({ id: uid(), category: 'Warranty', amount: Math.round(tkCost(t) * 100) / 100, vendor: 'Service ' + t.number, note: t.title, date: ymd(new Date()), by: me(), paid: true, ticketId: t.id, receipt: 'ticket' }); hist(j, `Warranty service ${t.number}: ${money2(tkCost(t))} charged to this project`); }
}
function ticketModal(t, preset = {}) {
  p4Init();
  const isNew = !t; t = t || { priority: 'normal', source: 'phone', ...preset };
  const custJobs = cid => [['', '— None —'], ...db.jobs.filter(j => j.customerId === cid).map(j => [j.id, `${j.number} · ${j.title}`])];
  form({ title: isNew ? 'New service ticket' : 'Edit ' + t.number, fields: [
    { k: 'customerId', label: 'Customer', type: 'select', options: custOptions(), value: t.customerId },
    { k: 'jobId', label: 'Project', type: 'select', options: custJobs(t.customerId || (db.customers[0] || {}).id), value: t.jobId || '' },
    { k: 'title', label: 'Problem', full: true, required: true, value: t.title, ph: 'e.g. Inverter shows a red light' },
    { k: 'description', label: 'Details', type: 'textarea', full: true, value: t.description },
    { k: 'priority', label: 'Priority', type: 'select', options: Object.entries(TK_PRI).map(([k, v]) => [k, v[0]]), value: t.priority },
    { k: 'source', label: 'Source', type: 'select', options: [['phone', 'Phone'], ['portal', 'Customer portal'], ['email', 'Email / text'], ['internal', 'Internal / inspection']], value: t.source },
    { k: 'assignee', label: 'Technician', type: 'select', options: techOptions(), value: t.assignee || '' },
  ], onSave(v) {
    const j = v.jobId && db.jobs.find(x => x.id === v.jobId);
    if (isNew) { const nt = { id: uid(), number: tkNum(), ...v, division: j ? j.division : (state.div !== 'all' ? state.div : 'hvac'), status: 'new', createdAt: iso(new Date()), time: [], parts: [], history: [] }; nt.warranty = tkWarranty(nt).length > 0; tkHist(nt, `Ticket opened (${v.source})${nt.warranty ? ' · under warranty' : ''}`); db.tickets.unshift(nt); runLog('ticket.new', `${nt.number} ${nt.title} · ${cust(nt.customerId).name}`); setTimeout(() => location.hash = '#/ticket/' + nt.id); }
    else { Object.assign(t, v); tkHist(t, 'Details updated'); }
  } });
  const sel = $('[name=customerId]'); if (sel) sel.onchange = () => { $('[name=jobId]').innerHTML = custJobs(sel.value).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join(''); };
}
ROUTES.service = () => {
  p4Init();
  const tab = state.tabs.svc || 'tickets', T = db.tickets.filter(t => divOK(t));
  const open = T.filter(t => !['resolved', 'closed'].includes(t.status)), done = T.filter(t => t.resolvedAt && daysSince(t.resolvedAt) <= 90);
  const avg = done.length ? sumBy(done, t => (new Date(t.resolvedAt) - new Date(t.createdAt)) / DAY) / done.length : 0;
  const yr = T.filter(t => daysSince(t.createdAt) <= 365), rep = {}; yr.forEach(t => { const k = (t.jobId || t.customerId) + '|' + String(t.title).toLowerCase().split(/\W+/).filter(w => w.length > 3).slice(0, 2).join(' '); (rep[k] = rep[k] || []).push(t); });
  const repeats = Object.values(rep).filter(x => x.length > 1);
  const exp = db.warranties.filter(w => w.end >= ymd(new Date()) && w.end <= dl(ymd(new Date()), 90)), unreg = db.warranties.filter(w => w.needsRegistration && !w.registered);
  const tRow = t => `<tr class="click" data-go="#/ticket/${t.id}"><td class="b">${t.number}</td><td>${esc(t.title)}<div class="small muted">${esc(cust(t.customerId).name)}${t.jobId ? ' · ' + ((db.jobs.find(j => j.id === t.jobId) || {}).number || '') : ''}</div></td><td>${pill(TK_PRI, t.priority)}</td><td>${t.warranty ? '<span class="pill ok">Warranty</span>' : '<span class="pill">Billable</span>'}</td><td>${esc((tech(t.assignee) || {}).name || '—')}</td><td class="small">${ago(t.createdAt)}</td><td>${pill(TK_ST, t.status)}</td>${canMoney() ? `<td class="right">${money(tkCost(t))}</td>` : ''}</tr>`;
  let body = '';
  if (tab === 'tickets') body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>#</th><th>Problem</th><th>Priority</th><th>Coverage</th><th>Tech</th><th>Opened</th><th>Status</th>${canMoney() ? '<th class="right">Cost</th>' : ''}</tr></thead><tbody>${[...open, ...T.filter(t => !open.includes(t)).slice(0, 30)].map(tRow).join('') || '<tr><td colspan="8" class="empty">No tickets yet.</td></tr>'}</tbody></table></div></div>`;
  if (tab === 'warranties') body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>Project</th><th>Warranty</th><th>Provider</th><th>Item / serial</th><th>Start</th><th>End</th><th>Registration</th></tr></thead><tbody>${db.warranties.filter(w => divOK(w)).sort((a, b) => a.end.localeCompare(b.end)).map(w => { const j = db.jobs.find(x => x.id === w.jobId); return `<tr><td>${j ? `<a href="#/job/${j.id}">${j.number}</a>` : '—'}<div class="small muted">${esc(cust(w.customerId).name)}</div></td><td class="b">${esc(w.type)}</td><td>${esc(w.provider)}</td><td class="small">${esc(w.item || '')}${w.serial ? ' · S/N ' + esc(w.serial) : ''}</td><td>${fDate(parseLocal(w.start))}</td><td class="${w.end < ymd(new Date()) ? 'muted' : ''}">${fDate(parseLocal(w.end))}</td><td>${w.needsRegistration ? (w.registered ? `<span class="pill ok">Registered${w.regNumber ? ' · ' + esc(w.regNumber) : ''}</span>` : `<button class="btn sm" data-act="wReg" data-id="${w.id}">Mark registered</button><div class="small ${w.registerBy < ymd(new Date()) ? 'down' : 'muted'}">by ${fDate(parseLocal(w.registerBy))}</div>`) : '<span class="small muted">Not required</span>'}</td></tr>`; }).join('') || '<tr><td colspan="7" class="empty">Warranties start automatically when an installation is completed.</td></tr>'}</tbody></table></div></div>`;
  if (tab === 'repeats') body = `<div class="card"><div class="card-b">${repeats.map(list => `<div class="list-item"><span class="pill warn">×${list.length}</span><div style="flex:1"><b>${esc(list[0].title)}</b><div class="small muted">${esc(cust(list[0].customerId).name)} · ${list.map(t => `<a href="#/ticket/${t.id}">${t.number}</a>`).join(', ')}</div></div>${canMoney() ? `<b>${money(sumBy(list, tkCost))}</b>` : ''}</div>`).join('') || '<div class="empty">No repeated problems in the last 12 months ✓</div>'}</div></div>`;
  return head('Service & warranties', 'Service tickets linked to projects and equipment, warranty tracking and post-sale cost', '<button class="btn primary" data-act="tkNew">＋ Ticket</button>') + `
  <div class="grid g4 mb">${kpi('Open tickets', open.length, `${open.filter(t => !t.assignee).length} unassigned`)}${kpi('Avg. resolution', avg ? avg.toFixed(1) + ' days' : '—', 'last 90 days')}${kpi('Repeated problems', repeats.length, 'last 12 months')}${canMoney() ? kpi('Post-sale cost (12 mo)', money(sumBy(yr, tkCost)), `${money(sumBy(yr.filter(t => t.warranty), tkCost))} under warranty`) : kpi('Warranties expiring', exp.length, 'next 90 days')}</div>
  ${unreg.length ? `<div class="card mb" style="border-color:var(--warn)"><div class="card-b small">⚠ ${unreg.length} manufacturer warrant${unreg.length > 1 ? 'ies' : 'y'} not registered yet — <a href="#/service" data-act="tab" data-t="svc" data-v="warranties">review</a></div></div>` : ''}
  <div class="tabs">${[['tickets', `Tickets (${open.length} open)`], ['warranties', `Warranties (${db.warranties.length})`], ['repeats', 'Repeated problems']].map(([k, v]) => `<button data-act="tab" data-t="svc" data-v="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>${body}`;
};
ROUTES.ticket = id => {
  p4Init();
  const t = db.tickets.find(x => x.id === id); if (!t) return '<div class="empty">Ticket not found</div>';
  const c = cust(t.customerId), j = t.jobId && db.jobs.find(x => x.id === t.jobId), ws = tkWarranty(t), prior = db.tickets.filter(x => x.customerId === t.customerId && x.id !== t.id);
  const visit = t.visitJobId && db.jobs.find(x => x.id === t.visitJobId);
  const nextSt = { new: ['inprogress', 'Start work'], scheduled: ['inprogress', 'Start work'], inprogress: null }[t.status];
  return `<div class="small muted mb"><a href="#/service">Service</a> / ${t.number}</div>` + head(`${t.number} · ${esc(t.title)}`, `${esc(c.name)} · opened ${fDate(t.createdAt)} via ${esc(t.source)} ${pill(TK_PRI, t.priority)}`, `${pill(TK_ST, t.status)}<button class="btn" data-act="tkEdit" data-id="${t.id}">Edit</button>${nextSt ? `<button class="btn" data-act="tkStatus" data-id="${t.id}" data-s="${nextSt[0]}">${nextSt[1]}</button>` : ''}${!['resolved', 'closed'].includes(t.status) ? `<button class="btn ok" data-act="tkResolve" data-id="${t.id}">✓ Resolve</button>` : t.status === 'resolved' ? `<button class="btn" data-act="tkStatus" data-id="${t.id}" data-s="closed">Close</button><button class="btn ghost" data-act="tkStatus" data-id="${t.id}" data-s="inprogress">Reopen</button>` : ''}`) + `
  <div class="grid g-2-1"><div>
    <div class="card mb"><div class="card-b">${t.description ? `<p style="white-space:pre-wrap">${esc(t.description)}</p>` : '<p class="muted small">No details.</p>'}${t.contact ? `<p class="small"><b>Customer contact preference:</b> ${esc(t.contact)}</p>` : ''}${t.resolution ? `<div class="auth-msg ok mt"><b>Resolution:</b> ${esc(t.resolution)}</div>` : ''}</div></div>
    <div class="card mb"><div class="card-h"><h3>Visit</h3></div><div class="card-b">${visit ? `<div class="list-item"><div style="flex:1"><a href="#/wo/${visit.id}" class="b">${visit.number}</a> · ${visit.start ? fDay(visit.start) + ' ' + fTime(visit.start) : 'not scheduled'} · ${esc((tech((visit.techIds || [])[0]) || {}).name || 'unassigned')}</div>${pill(JOB_ST, visit.status)}</div>` : `<p class="small muted">Schedule a service visit; it shows up in Schedule & Dispatch and in the technician’s work orders.</p><button class="btn primary" data-act="tkVisit" data-id="${t.id}">📅 Schedule visit</button>`}</div></div>
    <div class="card mb"><div class="card-h"><h3>Time & parts</h3><div class="row"><button class="btn sm" data-act="tkTime" data-id="${t.id}">＋ Time</button><button class="btn sm" data-act="tkPart" data-id="${t.id}">＋ Part</button></div></div><div class="card-b">
      ${t.time.map(x => `<div class="list-item small"><div style="flex:1">⏱ ${esc((tech(x.techId) || {}).name || '')} · ${fDate(parseLocal(x.date))}</div><b>${num(x.hours)} h${canRates() ? ' · ' + money2(num(x.hours) * techRate(tech(x.techId))) : ''}</b></div>`).join('')}
      ${t.parts.map(x => `<div class="list-item small"><div style="flex:1">📦 ${esc(x.name)} × ${num(x.qty)}</div>${canMoney() ? `<b>${money2(num(x.qty) * num(x.cost))}</b>` : ''}</div>`).join('')}
      ${!t.time.length && !t.parts.length ? '<span class="muted small">Nothing logged.</span>' : ''}
      ${canMoney() ? `<div class="row mt" style="justify-content:space-between"><b>Cost to resolve: ${money2(tkCost(t))}</b>${t.warranty ? `<span class="small muted">Charged to ${j ? j.number : 'the project'} as Warranty cost when resolved</span>` : t.invoiceId ? `<a class="btn sm" href="#/invoice/${t.invoiceId}">Invoice ${(db.invoices.find(i => i.id === t.invoiceId) || {}).number || ''}</a>` : `<button class="btn sm ok" data-act="tkInvoice" data-id="${t.id}">$ Invoice customer</button>`}</div>` : ''}
    </div></div>
    <div class="card"><div class="card-h"><h3>History</h3></div><div class="card-b"><div class="timeline">${(t.history || []).map(h => `<div class="ev"><div>${esc(h.text)}</div><div class="small muted">${esc(h.by || '')} · ${new Date(h.ts).toLocaleString('en-US')}</div></div>`).join('')}</div></div></div>
  </div><div>
    <div class="card mb"><div class="card-h"><h3>Coverage</h3></div><div class="card-b"><label class="check"><input type="checkbox" data-act-input="tkWarranty" data-id="${t.id}" ${t.warranty ? 'checked' : ''}><span><b>Under warranty</b> (no charge to the customer)</span></label>${ws.map(w => `<div class="list-item small"><span class="pill ok">Active</span><div style="flex:1">${esc(w.type)} · ${esc(w.provider)}<div class="muted">until ${fDate(parseLocal(w.end))}</div></div></div>`).join('') || '<div class="small muted mt">No active warranty found for this project.</div>'}</div></div>
    <div class="card mb"><div class="card-h"><h3>Assigned</h3></div><div class="card-b"><select class="inp" data-act-input="tkAssign" data-id="${t.id}">${techOptions().map(([v, n]) => `<option value="${v}" ${t.assignee === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div></div>
    <div class="card mb"><div class="card-h"><h3>Project & equipment</h3></div><div class="card-b">${j ? `<a href="#/job/${j.id}" class="b">${j.number} · ${esc(j.title)}</a><div class="small muted">Completed ${j.completedAt ? fDate(j.completedAt) : '—'}</div>` : '<span class="small muted">No project linked.</span>'}${(c.equipment || []).map(e => `<div class="list-item small"><div style="flex:1"><b>${esc(e.type)}</b> ${esc([e.brand, e.model].filter(Boolean).join(' '))}<div class="muted">S/N ${esc(e.serial || '—')} · installed ${fDate(parseLocal(e.installed))}</div></div></div>`).join('')}</div></div>
    <div class="card"><div class="card-h"><h3>Previous tickets (${prior.length})</h3></div><div class="card-b">${prior.map(x => `<div class="list-item small"><a href="#/ticket/${x.id}">${x.number}</a><div style="flex:1">${esc(x.title)}</div>${pill(TK_ST, x.status)}</div>`).join('') || '<span class="muted small">None.</span>'}</div></div>
  </div></div>`;
};

// ── Project → customer portal link ──
async function projectPortalLink(j) {
  if (!cloud.on) { toast('The customer portal works in the cloud workspace (sign in).'); return; }
  try {
    const { data: tok, error } = await cloud.sb.rpc('opsboss_portal_link', { p_kind: 'project', p_id: j.id });
    if (error) throw error;
    const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'portal.html?p=' + tok, c = cust(j.customerId);
    modal({ title: 'Customer project portal', body: `<p class="small">${esc(c.name)} can follow the project, see visits, documents, invoices and warranties, pay, and request service. Costs, margins and internal notes are never shown.</p><label class="f">Link<input class="inp" readonly value="${esc(url)}" onclick="this.select()"></label><label class="f mt">Message shown to the customer (optional)<textarea class="inp" id="ppNote" placeholder="e.g. Your permit was approved — we’ll call to schedule the install.">${esc(j.portalNote || '')}</textarea></label>`, foot: `<button class="btn" data-dismiss>Close</button><button class="btn" id="ppSave">Save message</button>${c.phone ? `<a class="btn primary" href="sms:${esc(c.phone)}?body=${encodeURIComponent(`Hi ${c.name}, follow your ${db.settings.company} project here: ${url}`)}">✉ Text link</a>` : ''}`, onMount(bg, close) { $('#ppSave', bg).onclick = () => { j.portalNote = $('#ppNote', bg).value.trim(); hist(j, 'Customer portal message updated'); save(); toast('Saved — the customer sees it in the portal'); close(); }; } });
    runLog('portal.link', `Project portal link for ${j.number}`);
  } catch (e) { toast(e.message || String(e)); }
}

// ── Alerts for phase 4 (called from alertsAll) ──
function p4Alerts(add) {
  if (!db.tickets) return;
  db.tickets.filter(t => t.status === 'new').forEach(t => { const h = (Date.now() - new Date(t.createdAt)) / 36e5; if (!t.assignee || h > 24) add({ key: 'tk:' + t.id, kind: 'Service request', sev: t.priority === 'urgent' || h > 24 ? 'bad' : 'warn', title: `${t.number} ${t.title}`, text: `${cust(t.customerId).name} · ${t.assignee ? 'not started' : 'unassigned'} · ${Math.floor(h)} h`, href: '#/ticket/' + t.id, age: Math.floor(h / 24), level: h > 48 ? 3 : h > 24 ? 2 : 1 }); });
  (db.warranties || []).filter(w => w.needsRegistration && !w.registered && w.registerBy && w.registerBy <= dl(ymd(new Date()), 14)).forEach(w => add({ key: 'wreg:' + w.id, kind: 'Warranty registration', sev: w.registerBy < ymd(new Date()) ? 'bad' : 'warn', title: `Register ${w.type} warranty by ${fDate(parseLocal(w.registerBy))}`, text: ((db.jobs.find(j => j.id === w.jobId) || {}).number || '') + ' · ' + cust(w.customerId).name, href: '#/service', age: 0 }));
  db.jobs.filter(j => (j.issues || []).some(i => !i.resolvedAt)).forEach(j => j.issues.filter(i => !i.resolvedAt).forEach(i => add({ key: 'iss:' + i.id, kind: 'Field problem', sev: i.stops ? 'bad' : 'warn', title: `${j.number}: ${i.text}`, text: `${i.by} · ${fDate(i.ts)}`, href: '#/job/' + j.id, age: daysSince(i.ts) })));
}

/* ───────────── Phase 4 actions ───────────── */
function p4SettingsCard() {
  p4Init();
  const s = db.settings, dis = canAdmin() ? '' : 'disabled';
  return `<div class="card mt"><div class="card-h"><h3>Field, handover & warranties</h3></div><div class="card-b">
    <p class="small muted">Serial numbers the crew must record before handover (one per line).</p>
    ${['solar', 'hvac', 'roofing'].map(k => `<label class="f mt">${DIV[k].name} — required serials<textarea class="inp" style="min-height:70px;font-size:12.5px" data-act-input="p4Serials" data-k="${k}" ${dis}>${esc((s.serialReqs[k] || []).join('\n'))}</textarea></label>`).join('')}
    <p class="small muted mt">Warranties started automatically when an installation is completed. One per line: <code>Name | Provider | Years | register</code> (add “register” when the manufacturer requires registration).</p>
    ${['solar', 'hvac', 'roofing'].map(k => `<label class="f mt">${DIV[k].name} — warranties<textarea class="inp" style="min-height:90px;font-size:12.5px" data-act-input="p4Warr" data-k="${k}" ${dis}>${esc((s.warrantyDefaults[k] || []).map(w => [w[0], w[1], w[2], w[3] ? 'register' : ''].filter(x => x !== '').join(' | ')).join('\n'))}</textarea></label>`).join('')}
    ${canRates() ? `<div class="form mt"><label class="f">Service labor rate charged to customers ($/h)<input class="inp" type="number" data-act-input="setting" data-k="serviceRate" value="${esc(s.serviceRate)}" ${dis}></label><label class="f">Parts markup on service invoices (%)<input class="inp" type="number" data-act-input="setting" data-k="partsMarkup" value="${esc(s.partsMarkup)}" ${dis}></label><label class="f">Default loaded labor cost ($/h)<input class="inp" type="number" data-act-input="setting" data-k="laborRate" value="${esc(s.laborRate || 45)}" ${dis}></label></div>` : ''}
  </div></div>`;
}
const pbOpts = div => [['', '— Other (type the name) —'], ...db.pricebook.filter(p => !div || p.division === div).map(p => [p.id, p.name])];
Object.assign(ACT, {
  uqRetry: () => uqFlush(true),
  woClock: el => {
    const j = projInit(byId('jobs', el.dataset.id)), mt = myTech(); if (!mt) { toast('Choose who you are first'); return; }
    j.clock = j.clock || {};
    if (j.clock[mt.id]) { const h = Math.max(0.25, Math.round((Date.now() - new Date(j.clock[mt.id])) / 36e5 * 4) / 4); const lid = uid(); if (canRates()) compOf(j, true).labor[lid] = techRate(mt); j.fin.labor.push({ id: lid, techId: mt.id, hours: h, date: ymd(new Date()), by: me(), src: 'clock', from: j.clock[mt.id], to: iso(new Date()) }); delete j.clock[mt.id]; hist(j, `${mt.name} clocked out: ${h} h`); toast(`Clocked out · ${h} h logged`); }
    else { j.clock[mt.id] = iso(new Date()); hist(j, `${mt.name} clocked in`); toast('Clocked in'); }
    save(); render();
  },
  woHours: el => { const j = projInit(byId('jobs', el.dataset.id)), mt = myTech(); form({ title: 'Add hours', fields: [{ k: 'techId', label: 'Crew member', type: 'select', options: techOptions(), value: mt ? mt.id : '' }, { k: 'hours', label: 'Hours', type: 'number', step: '0.25', required: true }, { k: 'date', label: 'Date', type: 'date', value: ymd(new Date()) }], onSave(v) { if (!v.techId) { toast('Choose the crew member'); return false; } const lid = uid(); if (canRates()) compOf(j, true).labor[lid] = techRate(tech(v.techId)); j.fin.labor.push({ id: lid, techId: v.techId, hours: num(v.hours), date: v.date, by: me(), src: 'field' }); hist(j, `Hours logged: ${tech(v.techId).name} ${v.hours} h`); } }); },
  woIssue: el => { const j = projInit(byId('jobs', el.dataset.id)); form({ title: 'Report a problem', fields: [{ k: 'text', label: 'What happened?', type: 'textarea', full: true, required: true }, { k: 'stops', label: 'Does it stop the work?', type: 'select', options: [['no', 'No — keep working'], ['yes', 'Yes — work cannot continue']] }], onSave(v) {
    const i = { id: uid(), text: v.text, stops: v.stops === 'yes', by: me(), ts: iso(new Date()) }; (j.issues = j.issues || []).push(i);
    db.tasks.unshift({ id: uid(), title: `Field problem ${j.number}: ${v.text.slice(0, 80)}`, notes: v.text, due: ymd(new Date()), assignee: '', done: false, customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'Field report', createdAt: iso(new Date()) });
    if (i.stops) j.blockers.push({ id: i.id, reason: 'Field: ' + v.text.slice(0, 120), owner: j.owner || '', followUp: ymd(new Date()), createdAt: iso(new Date()), by: me() });
    hist(j, `⚠ Problem reported${i.stops ? ' (work stopped)' : ''}: ${v.text}`); runLog('field.issue', `${j.number}: ${v.text.slice(0, 100)}`); toast('Reported — the office was notified');
  } }); },
  woMat: el => { const j = projInit(byId('jobs', el.dataset.id)); form({ title: 'Material used', fields: [{ k: 'pb', label: 'From price book', type: 'select', options: pbOpts(j.division), full: true }, { k: 'name', label: 'Or name', full: true }, { k: 'qty', label: 'Quantity', type: 'number', step: 'any', value: 1, required: true }, { k: 'serial', label: 'Serial # (if any)' }], onSave(v) {
    const p = v.pb && db.pricebook.find(x => x.id === v.pb), name = p ? p.name : v.name; if (!name) { toast('Choose an item or type its name'); return false; }
    const m = { id: uid(), name, qty: num(v.qty), unit: p ? p.unit : '', serial: v.serial, cost: p ? num(p.cost) : 0, by: me(), ts: iso(new Date()) }; (j.materials = j.materials || []).push(m);
    if (m.cost) j.fin.costs.push({ id: uid(), category: 'Materials', amount: Math.round(m.cost * m.qty * 100) / 100, vendor: 'Field stock', note: `${name} × ${m.qty}`, date: ymd(new Date()), by: me(), paid: true, materialId: m.id, receipt: 'field' });
    hist(j, `Material used: ${name} × ${m.qty}`);
  } }); },
  woMatDel: el => { const j = projInit(byId('jobs', el.dataset.id)), m = j.materials.find(x => x.id === el.dataset.m); j.materials = j.materials.filter(x => x !== m); j.fin.costs = j.fin.costs.filter(c => c.materialId !== m.id); hist(j, `Material removed: ${m.name}`); save(); render(); },
  woEquip: el => { const j = projInit(byId('jobs', el.dataset.id)), e = el.dataset.e ? (j.installedEquip || []).find(x => x.id === el.dataset.e) : (j.installedEquip || []).find(x => x.type === el.dataset.t); form({ title: 'Equipment', fields: [{ k: 'type', label: 'Type', value: e ? e.type : (el.dataset.t || ''), required: true }, { k: 'brand', label: 'Brand', value: e && e.brand }, { k: 'model', label: 'Model', value: e && e.model }, { k: 'serial', label: 'Serial number', value: e && e.serial, required: true }], onSave(v) { if (e) Object.assign(e, v); else (j.installedEquip = j.installedEquip || []).push({ id: uid(), ...v, by: me(), ts: iso(new Date()) }); hist(j, `Serial recorded: ${v.type} ${v.serial}`); } }); },
  woSign: el => { const j = projInit(byId('jobs', el.dataset.id)); sigPad('Customer sign-off · ' + j.number, s => { j.signoff = s; hist(j, `Customer sign-off: ${s.name}`); }); },
  handoverPdf: async el => { el.disabled = true; try { await handoverPdf(byId('jobs', el.dataset.id)); } catch (e) { toast('PDF: ' + e.message); } el.disabled = false; },
  projPortal: el => projectPortalLink(byId('jobs', el.dataset.id)),
  tkNew: el => ticketModal(null, el && el.dataset && el.dataset.cust ? { customerId: el.dataset.cust } : {}),
  tkEdit: el => ticketModal(db.tickets.find(t => t.id === el.dataset.id)),
  tkStatus: el => { const t = db.tickets.find(x => x.id === el.dataset.id); tkHist(t, `Status ${t.status} → ${el.dataset.s}`); t.status = el.dataset.s; if (el.dataset.s === 'inprogress') { t.resolvedAt = ''; } save(); render(); },
  tkResolve: el => { const t = db.tickets.find(x => x.id === el.dataset.id); form({ title: 'Resolve ' + t.number, fields: [{ k: 'resolution', label: 'What was done?', type: 'textarea', full: true, required: true }], onSave(v) { t.resolution = v.resolution; t.status = 'resolved'; t.resolvedAt = iso(new Date()); tkPostCost(t); tkHist(t, 'Resolved: ' + v.resolution); runLog('ticket.resolved', `${t.number} resolved in ${((new Date(t.resolvedAt) - new Date(t.createdAt)) / DAY).toFixed(1)} days · cost ${money2(tkCost(t))}${t.warranty ? ' (warranty)' : ''}`); } }); },
  tkVisit: el => { const t = db.tickets.find(x => x.id === el.dataset.id); const j = { id: uid(), number: nextNum('job'), customerId: t.customerId, division: t.division || 'hvac', title: `Service ${t.number}: ${t.title}`, techIds: t.assignee ? [t.assignee] : [], start: null, duration: 2, status: 'unscheduled', items: [], checklist: [], photos: [], ticketId: t.id, notes: t.description || '', propertyId: ((db.jobs.find(x => x.id === t.jobId)) || {}).propertyId, createdAt: iso(new Date()) }; db.jobs.unshift(j); t.visitJobId = j.id; t.status = 'scheduled'; tkHist(t, `Service visit ${j.number} created`); save(); jobModal(j); },
  tkTime: el => { const t = db.tickets.find(x => x.id === el.dataset.id); form({ title: 'Log time · ' + t.number, fields: [{ k: 'techId', label: 'Technician', type: 'select', options: techOptions(), value: t.assignee }, { k: 'hours', label: 'Hours', type: 'number', step: '0.25', required: true }, { k: 'date', label: 'Date', type: 'date', value: ymd(new Date()) }], onSave(v) { if (!v.techId) { toast('Choose the technician'); return false; } t.time.push({ id: uid(), techId: v.techId, hours: num(v.hours), date: v.date, by: me() }); tkHist(t, `Time: ${tech(v.techId).name} ${v.hours} h`); if (t.status === 'resolved') tkPostCost(t); } }); },
  tkPart: el => { const t = db.tickets.find(x => x.id === el.dataset.id); form({ title: 'Part used · ' + t.number, fields: [{ k: 'pb', label: 'From price book', type: 'select', options: pbOpts(t.division), full: true }, { k: 'name', label: 'Or name', full: true }, { k: 'qty', label: 'Quantity', type: 'number', step: 'any', value: 1 }, ...(canMoney() ? [{ k: 'cost', label: 'Unit cost ($, blank = price book)', type: 'number', step: '0.01' }] : [])], onSave(v) { const p = v.pb && db.pricebook.find(x => x.id === v.pb), name = p ? p.name : v.name; if (!name) { toast('Choose a part or type its name'); return false; } t.parts.push({ id: uid(), name, qty: num(v.qty) || 1, cost: num(v.cost) || (p ? num(p.cost) : 0), price: p ? num(p.price) : 0, by: me() }); tkHist(t, `Part: ${name} × ${num(v.qty) || 1}`); if (t.status === 'resolved') tkPostCost(t); } }); },
  tkInvoice: el => { const t = db.tickets.find(x => x.id === el.dataset.id), s = db.settings; const hrs = sumBy(t.time, x => x.hours); const items = [...(hrs ? [{ id: uid(), name: `Service labor — ${t.number} ${t.title}`, qty: hrs, price: num(s.serviceRate), cost: 0 }] : []), ...t.parts.map(p => ({ id: uid(), name: p.name, qty: p.qty, price: p.price || Math.round(num(p.cost) * (1 + num(s.partsMarkup) / 100) * 100) / 100, cost: p.cost }))]; if (!items.length) { toast('Log time or parts first'); return; } const inv = createInvoice({ customerId: t.customerId, jobId: t.visitJobId || null, division: t.division, items, note: `Service ticket ${t.number}` }); t.invoiceId = inv.id; tkHist(t, `Invoice ${inv.number} created`); save(); location.hash = '#/invoice/' + inv.id; },
  wReg: el => { const w = db.warranties.find(x => x.id === el.dataset.id); const n = prompt(`Registration / confirmation number for ${w.type}:`); if (n === null) return; w.registered = true; w.regNumber = n; w.registeredAt = iso(new Date()); w.registeredBy = me(); const t = db.tasks.find(x => x.dedupe === 'wreg:' + w.jobId + ':' + w.type); if (t) { t.done = true; t.doneAt = iso(new Date()); } runLog('warranty.registered', `${w.type} registered${n ? ' #' + n : ''}`); save(); render(); },
});
Object.assign(INPUT, {
  iam: el => { state.iam = el.value; try { localStorage.setItem('opsboss.iam', el.value); } catch (e) { /* ignore */ } render(); },
  tkWarranty: el => { const t = db.tickets.find(x => x.id === el.dataset.id); t.warranty = el.checked; tkHist(t, el.checked ? 'Marked under warranty' : 'Marked billable'); if (t.status === 'resolved' || t.status === 'closed') tkPostCost(t); save(); render(); },
  tkAssign: el => { const t = db.tickets.find(x => x.id === el.dataset.id); t.assignee = el.value; tkHist(t, 'Assigned to ' + ((tech(el.value) || {}).name || 'nobody')); const v = t.visitJobId && db.jobs.find(x => x.id === t.visitJobId); if (v && el.value && !v.techIds.includes(el.value)) v.techIds = [el.value, ...v.techIds.slice(1)]; save(); render(); },
  p4Serials: el => { db.settings.serialReqs[el.dataset.k] = el.value.split('\n').map(x => x.trim()).filter(Boolean); save(); },
  p4Warr: el => { db.settings.warrantyDefaults[el.dataset.k] = el.value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p[0]).map(p => [p[0], p[1] || db.settings.company || 'Contractor', num(p[2]) || 1, /register/i.test(p[3] || '')]); save(); },
});
try { state.iam = localStorage.getItem('opsboss.iam') || ''; } catch (e) { /* ignore */ }
// Completar: no se permite con fotos aún subiendo; al completar se arma la entrega y se registran garantías.
const _jobStatus = ACT.jobStatus;
ACT.jobStatus = el => {
  const j = byId('jobs', el.dataset.id), was = j.status;
  if (el.dataset.s === 'completed') { const pend = (j.reqPhotos || []).filter(s => s.pending).length; if (pend) { modal({ title: 'Photos still uploading', body: `<p>${pend} photo${pend > 1 ? 's are' : ' is'} saved on this phone but not uploaded yet. Connect to the internet and retry before completing.</p>`, foot: '<button class="btn" data-dismiss>Close</button><button class="btn primary" data-act="uqRetry" onclick="this.closest(\'.modal-bg\').remove()">↻ Retry uploads</button>' }); return; } }
  _jobStatus(el);
  if (j.status === 'completed' && was !== 'completed') {
    onCompleted(j);
    const t = j.ticketId && db.tickets.find(x => x.id === j.ticketId); if (t && !['resolved', 'closed'].includes(t.status)) { tkHist(t, `Visit ${j.number} completed`); }
    save(); render();
    const ho = handoverStatus(j).filter(i => !i.ok); if (ho.length && !j.ticketId) toast(`Handover: ${ho.length} item${ho.length > 1 ? 's' : ''} pending — tasks created`);
  }
};


/* ═════════════ TEAM DASHBOARDS ═════════════ */
const BOARD_TABS = [['direction', 'Direction'], ['sales', 'Sales'], ['ops', 'Operations'], ['finance', 'Finance'], ['service', 'Service']];
const PERIODS = [['month', 'This month'], ['lastmonth', 'Last month'], ['quarter', 'This quarter'], ['ytd', 'Year to date'], ['12m', 'Last 12 months'], ['custom', 'Custom…']];
function periodRange() {
  const f = state.filters, now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const k = f.bp || 'month';
  if (k === 'lastmonth') return [new Date(y, m - 1, 1), new Date(y, m, 1)];
  if (k === 'quarter') return [new Date(y, Math.floor(m / 3) * 3, 1), addDays(sod(now), 1)];
  if (k === 'ytd') return [new Date(y, 0, 1), addDays(sod(now), 1)];
  if (k === '12m') return [new Date(y - 1, m, now.getDate()), addDays(sod(now), 1)];
  if (k === 'custom' && f.bFrom && f.bTo) return [parseLocal(f.bFrom), addDays(parseLocal(f.bTo), 1)];
  return [new Date(y, m, 1), addDays(sod(now), 1)];
}
const signDate = j => { const e = j.estimateId && db.estimates.find(x => x.id === j.estimateId); return (e && e.approvedAt) || (j.fin && j.fin.budget && j.fin.budget.lockedAt) || j.createdAt; };
const leadOwner = l => (tech(l.owner) || {}).name || l.owner || '';
function projSource(j) { const l = db.leads.find(x => x.customerId === j.customerId && x.stage === 'won' && (!x.division || x.division === j.division)) || db.leads.find(x => x.customerId === j.customerId); return srcEN((l && l.source) || cust(j.customerId).source || '') || 'Unknown'; }
let DR = {};
const drillRow = (t, s, v, href) => ({ t, s, v, href });
function tile(label, value, sub, key, rows, tone = '') { if (key) DR[key] = { title: label, rows: rows || [] }; return `<div class="card kpi ${key ? 'click' : ''}" ${key ? `data-act="drill" data-k="${key}" style="cursor:pointer" title="Open the records behind this number"` : ''}><div class="l">${label}</div><div class="v ${tone}">${value}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`; }
const drillLink = (key, title, rows, label) => { DR[key] = { title, rows }; return `<button type="button" class="linkbtn" data-act="drill" data-k="${key}">${label}</button>`; };
const bar = (v, max, color = 'var(--brand)') => `<div class="progress" style="height:8px;min-width:80px;flex:1"><div style="width:${max ? Math.min(100, v / max * 100) : 0}%;background:${color}"></div></div>`;
function boardData() {
  const [from, to] = periodRange(), inP = d => d && new Date(d) >= from && new Date(d) < to;
  const f = state.filters, own = f.bOwner || '', src = f.bSrc || '';
  const jobs = db.jobs.filter(divOK).filter(j => j.status !== 'cancelled').filter(j => (!own || ownerName(j) === own) && (!src || projSource(j) === src));
  const leads = db.leads.filter(divOK).filter(l => (!own || leadOwner(l) === own) && (!src || srcEN(l.source || cust(l.customerId).source) === src));
  const P = jobs.map(j => ({ j, F: finOf(j), sd: signDate(j) }));
  return { from, to, inP, jobs, leads, P, own, src };
}
const pRow = ({ j, F }) => drillRow(`${j.number} · ${j.title}`, `${cust(j.customerId).name} · ${DIV[j.division] ? DIV[j.division].name : ''} · ${ownerName(j) || 'no owner'}`, canMoney() ? money(F.revenue) + ' · ' + pct2(F.pct) : '', '#/job/' + j.id);
const iRow = i => drillRow(`${i.number} · ${cust(i.customerId).name}`, `due ${fDate(parseLocal(i.due))}${i.disputed ? ' · disputed' : ''}`, money2(invBal(i)), '#/invoice/' + i.id);

function boardDirection(D) {
  const signed = D.P.filter(x => D.inP(x.sd)), rev = sumBy(signed, x => x.F.revenue), gross = sumBy(signed, x => x.F.gross);
  const pays = allPayments().filter(p => D.inP(p.date) && (state.div === 'all' || p.division === state.div)), cin = sumBy(pays, p => p.amount);
  const losses = D.P.filter(x => x.F.gross < -0.009);
  // Caja proyectada 8 semanas: cobros esperados (saldo por vencimiento) − pagos esperados (A/P por vencimiento)
  const wk0 = weekStart(new Date()), weeks = [...Array(8)].map((_, i) => ({ s: addDays(wk0, i * 7), in: 0, out: 0, inR: [], outR: [] }));
  const wIdx = d => { const i = Math.floor((sod(d) - wk0) / (7 * DAY)); return i < 0 ? 0 : i; };
  db.invoices.filter(i => !['void', 'draft'].includes(i.status) && invBal(i) > 0.009 && !i.disputed && (state.div === 'all' || i.division === state.div)).forEach(i => { const w = weeks[wIdx(parseLocal(i.due))]; if (w) { w.in += invBal(i); w.inR.push(iRow(i)); } });
  apRows().forEach(r => { const w = weeks[wIdx(parseLocal(r.due))]; if (w) { w.out += r.bal; w.outR.push(drillRow(`${r.vendor} ${r.num || ''}`, `due ${fDate(parseLocal(r.due))} · ${r.projects || ''}`, money2(r.bal), r.href)); } });
  let cum = 0; weeks.forEach(w => { cum += w.in - w.out; w.cum = cum; });
  const proj8 = sumBy(weeks, w => w.in - w.out);
  // Dinero detenido
  const heldBill = D.P.filter(x => (x.j.status === 'completed' || x.j.ops.closed) && x.F.unbilled > 0.009);
  const heldPermit = D.P.filter(x => x.j.status !== 'completed' && x.F.unbilled > 0.009 && db.permits.some(p => p.jobId === x.j.id && ['todo', 'submitted', 'rejected'].includes(p.status)));
  const heldFin = D.P.filter(x => ['loan', 'lease', 'ppa'].includes((x.j.financing || {}).mode) && x.F.ar > 0.009);
  const overdue = db.invoices.filter(i => invStatus(i) === 'overdue' && (state.div === 'all' || i.division === state.div));
  const held = [['Billing — completed, not invoiced', sumBy(heldBill, x => x.F.unbilled), heldBill.map(pRow), 'held1'], ['Billing — overdue invoices', sumBy(overdue, invBal), overdue.map(iRow), 'held2'], ['Permits & utility approvals pending', sumBy(heldPermit, x => x.F.unbilled), heldPermit.map(pRow), 'held3'], ['Financiers (loan / lease / PPA balance)', sumBy(heldFin, x => x.F.ar), heldFin.map(pRow), 'held4']];
  const bySvc = {}; signed.forEach(x => { const k = x.j.division; (bySvc[k] = bySvc[k] || []).push(x); });
  return `<div class="grid g3 mb">
    ${tile('Signed sales', kmoney(rev), `${signed.length} project${signed.length === 1 ? '' : 's'} · by signing date`, 'd-signed', signed.map(pRow))}
    ${canMoney() ? tile('Projected gross on signed', kmoney(gross), pct2(rev ? gross / rev : 0), 'd-gross', signed.map(pRow), gross < 0 ? 'down' : '') : ''}
    ${canMoney() ? tile('Cash collected', kmoney(cin), 'by settlement date', 'd-cash', pays.map(p => drillRow(`${p.inv.number} · ${cust(p.inv.customerId).name}`, `${fDate(p.date)} · ${p.method || ''}`, money2(p.amount), '#/invoice/' + p.inv.id))) : ''}
    ${canMoney() ? tile('Projected cash · next 8 weeks', kmoney(proj8), 'expected collections − payables', 'd-proj', [...weeks.flatMap(w => w.inR), ...weeks.flatMap(w => w.outR).map(r => ({ ...r, v: '−' + r.v }))], proj8 < 0 ? 'down' : '') : ''}
    ${canMoney() ? tile('Projects losing money', losses.length, kmoney(sumBy(losses, x => x.F.gross)), 'd-loss', losses.map(pRow), losses.length ? 'down' : '') : ''}
    ${canMoney() ? tile('Money held up', kmoney(sumBy(held, h => h.v || h[1])), 'billing · permits · financiers', 'd-held', held.flatMap(h => h[2])) : ''}
  </div>
  ${canMoney() ? `<div class="grid g2 mb">
    <div class="card"><div class="card-h"><h3>Gross profit by service</h3><span class="small muted">projects signed in the period</span></div><div class="table-wrap"><table><thead><tr><th>Service</th><th class="right">Projects</th><th class="right">Contract value</th><th class="right">Projected gross</th><th class="right">Margin</th></tr></thead><tbody>${Object.entries(bySvc).map(([k, l]) => { const r = sumBy(l, x => x.F.revenue), g = sumBy(l, x => x.F.gross); return `<tr><td class="b">${drillLink('svc-' + k, `Signed · ${DIV[k] ? DIV[k].name : k}`, l.map(pRow), DIV[k] ? DIV[k].name : k)}</td><td class="right">${l.length}</td><td class="right">${money(r)}</td><td class="right b ${g < 0 ? 'down' : 'up'}">${money(g)}</td><td class="right">${pct2(r ? g / r : 0)}</td></tr>`; }).join('') || '<tr><td colspan="5" class="empty">No signed projects in this period.</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h3>Money held up</h3></div><div class="card-b">${held.map(([l, v, rows, k]) => `<div class="list-item"><div style="flex:1">${drillLink(k, l, rows, esc(l))}<div class="small muted">${rows.length} record${rows.length === 1 ? '' : 's'}</div></div><b>${money(v)}</b></div>`).join('')}</div></div>
  </div>
  <div class="card"><div class="card-h"><h3>Projected cash by week</h3><span class="small muted">invoice balances by due date (overdue in the first week) − vendor bills by due date · disputed invoices excluded</span></div><div class="table-wrap"><table><thead><tr><th>Week of</th><th class="right">Expected in</th><th class="right">Expected out</th><th class="right">Net</th><th class="right">Cumulative</th></tr></thead><tbody>${weeks.map((w, i) => `<tr><td>${fDate(w.s)}${i === 0 ? ' <span class="small muted">(+ overdue)</span>' : ''}</td><td class="right">${w.inR.length ? drillLink('wi' + i, 'Expected in · week of ' + fDate(w.s), w.inR, money(w.in)) : money(0)}</td><td class="right">${w.outR.length ? drillLink('wo' + i, 'Expected out · week of ' + fDate(w.s), w.outR, money(w.out)) : money(0)}</td><td class="right b ${w.in - w.out < 0 ? 'down' : ''}">${money(w.in - w.out)}</td><td class="right ${w.cum < 0 ? 'down' : ''}">${money(w.cum)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
}
function boardSales(D) {
  const L = D.leads, now = Date.now();
  const uncont = L.filter(l => ['new', 'warm'].includes(l.stage)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const lRow = l => drillRow(`${cust(l.customerId).name} · ${l.title}`, `${PIPELINES[leadPipe(l)].name}: ${leadStageName(l)} · ${srcEN(l.source)} · ${leadOwner(l) || 'no owner'} · ${ago(l.createdAt)}${/^\d/.test(ago(l.createdAt)) ? ' ago' : ''}`, money(l.value), '#/pipeline');
  const appts = (db.appts || []).filter(a => D.inP(a.start) && a.status !== 'cancelled').filter(a => { const l = db.leads.find(x => x.id === a.leadId); return !l || L.includes(l); });
  const visitLeads = L.filter(l => l.stage === 'visit' || l.stage === 'mappt');
  const ests = db.estimates.filter(divOK).filter(e => !D.own || (db.leads.find(l => l.customerId === e.customerId && leadOwner(l) === D.own))).filter(e => !D.src || srcEN(cust(e.customerId).source) === D.src);
  const stale = ests.filter(e => e.status === 'sent' && now - new Date(e.sentAt || e.createdAt) > 3 * DAY && !(db.tasks || []).some(t => !t.done && t.link && t.link.kind === 'estimate' && t.link.id === e.id));
  const decided = ests.filter(e => (e.status === 'approved' && D.inP(e.approvedAt || e.sentAt || e.createdAt)) || (e.status === 'declined' && D.inP(e.declinedAt || e.sentAt || e.createdAt)));
  const won = decided.filter(e => e.status === 'approved'), rate = decided.length ? won.length / decided.length : 0;
  const eRow = e => drillRow(`${e.number} · ${cust(e.customerId).name}`, `${EST_ST[e.status] ? EST_ST[e.status][0] : e.status} · sent ${fDate(e.sentAt || e.createdAt)}`, money(e.status === 'approved' ? estTotal(e) : estMax(e)), '#/estimate/' + e.id);
  const openVal = sumBy(L.filter(l => !CLOSED.includes(l.stage)), l => l.value);
  const signed = D.P.filter(x => D.inP(x.sd));
  const bySrc = {}; L.filter(l => D.inP(l.createdAt)).forEach(l => { const k = srcEN(l.source || cust(l.customerId).source) || 'Unknown'; (bySrc[k] = bySrc[k] || { leads: [], P: [] }).leads.push(l); });
  signed.forEach(x => { const k = projSource(x.j); (bySrc[k] = bySrc[k] || { leads: [], P: [] }).P.push(x); });
  const byRep = {}; signed.forEach(x => { const k = ownerName(x.j) || 'Unassigned'; (byRep[k] = byRep[k] || []).push(x); });
  return `<div class="grid g3 mb">
    ${tile('Leads not contacted', uncont.length, uncont.length ? `oldest ${ago(uncont[0].createdAt)}` : 'all contacted ✓', 's-unc', uncont.map(lRow), uncont.length ? 'down' : '')}
    ${tile('Appointments', appts.length + visitLeads.length, `${appts.length} booked in the period · ${visitLeads.length} leads at visit stage`, 's-appt', [...appts.map(a => drillRow(`${a.title}`, `${fDay(a.start)} ${fTime(a.start)} · ${a.status}`, '', '#/customer/' + a.customerId)), ...visitLeads.map(lRow)])}
    ${tile('Proposals without follow-up', stale.length, 'sent > 3 days, no open follow-up task', 's-stale', stale.map(eRow), stale.length ? 'down' : '')}
    ${tile('Close rate', pct(rate), `${won.length} won of ${decided.length} decided`, 's-close', decided.map(eRow))}
    ${tile('Open pipeline', kmoney(openVal), `${L.filter(l => !CLOSED.includes(l.stage)).length} open leads`, 's-pipe', L.filter(l => !CLOSED.includes(l.stage)).map(lRow))}
    ${tile('Signed sales', kmoney(sumBy(signed, x => x.F.revenue)), `${signed.length} projects · by signing date`, 's-signed', signed.map(pRow))}
  </div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h3>Results by lead source</h3><span class="small muted">leads created and projects signed in the period</span></div><div class="table-wrap"><table><thead><tr><th>Source</th><th class="right">Leads</th><th class="right">Signed</th><th class="right">Revenue</th>${canMoney() ? '<th class="right">Gross</th><th class="right">Margin</th>' : ''}</tr></thead><tbody>${Object.entries(bySrc).sort((a, b) => sumBy(b[1].P, x => x.F.revenue) - sumBy(a[1].P, x => x.F.revenue)).map(([k, v]) => { const r = sumBy(v.P, x => x.F.revenue), g = sumBy(v.P, x => x.F.gross); return `<tr><td class="b">${esc(k)}</td><td class="right">${v.leads.length ? drillLink('src-l-' + hash36(k), `Leads · ${k}`, v.leads.map(lRow), v.leads.length) : 0}</td><td class="right">${v.P.length ? drillLink('src-p-' + hash36(k), `Signed · ${k}`, v.P.map(pRow), v.P.length) : 0}</td><td class="right">${money(r)}</td>${canMoney() ? `<td class="right b ${g < 0 ? 'down' : 'up'}">${money(g)}</td><td class="right">${pct2(r ? g / r : 0)}</td>` : ''}</tr>`; }).join('') || '<tr><td colspan="6" class="empty">No data in this period.</td></tr>'}</tbody></table></div></div>
    <div><div class="card mb"><div class="card-h"><h3>Pipeline by stage</h3></div><div class="card-b">${STAGES.filter(s => !['won', 'lost'].includes(s[0])).map(([k, n]) => { const l = L.filter(x => x.stage === k); return `<div class="row" style="gap:10px;margin:5px 0"><span class="small" style="width:150px">${drillLink('stg-' + k, n, l.map(lRow), n)}</span>${bar(l.length, Math.max(1, ...STAGES.map(s => L.filter(x => x.stage === s[0]).length)))}<b class="small" style="width:70px;text-align:right">${l.length} · ${kmoney(sumBy(l, x => x.value))}</b></div>`; }).join('')}</div></div>
    <div class="card"><div class="card-h"><h3>Signed by rep</h3></div><div class="card-b">${Object.entries(byRep).sort((a, b) => sumBy(b[1], x => x.F.revenue) - sumBy(a[1], x => x.F.revenue)).map(([k, l]) => `<div class="list-item"><div style="flex:1">${drillLink('rep-' + hash36(k), 'Signed · ' + k, l.map(pRow), esc(k))}</div><span class="small muted">${l.length}</span><b>${money(sumBy(l, x => x.F.revenue))}</b></div>`).join('') || '<span class="muted small">No signed projects in this period.</span>'}</div></div></div>
  </div>`;
}
function boardOps(D) {
  const today = sod(new Date()), in14 = addDays(today, 14), R = db.settings.alertRules || ALERT_DEFAULTS;
  const installs = D.jobs.filter(j => j.status !== 'completed').filter(j => { const d = j.start ? new Date(j.start) : j.expectedInstall ? parseLocal(j.expectedInstall) : null; return d && d >= today && d < in14; }).sort((a, b) => new Date(a.start || a.expectedInstall) - new Date(b.start || b.expectedInstall));
  const blocked = D.jobs.filter(j => !(j.ops && j.ops.closed) && j.status !== 'completed').map(j => ({ j, b: blockersOf(j) })).filter(x => x.b.length);
  const docs = D.jobs.filter(j => j.status === 'inprogress' || (j.status === 'completed' && daysSince(j.completedAt) <= 90)).map(j => ({ j, m: handoverStatus(j).filter(i => !i.ok && i.key !== 'invoice') })).filter(x => x.m.length);
  const late = (db.pos || []).filter(p => p.status === 'approved' && !p.receivedAt && ['Materials', 'Equipment'].includes(p.category)).map(p => ({ p, j: db.jobs.find(x => x.id === p.projectId) })).filter(x => x.j && D.jobs.includes(x.j)).filter(x => (x.p.expected && x.p.expected < ymd(today)) || (!x.p.expected && x.j.start && new Date(x.j.start) < addDays(today, 7)));
  const jRow = j => drillRow(`${j.number} · ${j.title}`, `${cust(j.customerId).name} · ${j.start ? fDay(j.start) : 'expected ' + fDate(parseLocal(j.expectedInstall))} · ${(j.techIds || []).map(t => (tech(t) || {}).name).filter(Boolean).join(', ') || 'no crew'}`, '', '#/job/' + j.id);
  const days = [...Array(14)].map((_, i) => addDays(today, i)).filter(d => d.getDay() !== 0 && d.getDay() !== 6), cap = days.length * num(R.dayCapacity);
  const crews = db.techs.filter(t => state.div === 'all' || t.division === state.div).map(t => { const hrs = sumBy(db.jobs.filter(j => j.status !== 'cancelled' && j.start && (j.techIds || []).includes(t.id) && new Date(j.start) >= today && new Date(j.start) < in14), j => j.duration); return { t, hrs }; });
  const util = sumBy(crews, c => c.hrs) / Math.max(1, cap * crews.length);
  return `<div class="grid g3 mb">
    ${tile('Installs · next 14 days', installs.length, installs.filter(j => !j.start).length ? `${installs.filter(j => !j.start).length} without a date yet` : '', 'o-inst', installs.map(jRow))}
    ${tile('Crew utilization · next 2 weeks', pct(util), `${sumBy(crews, c => c.hrs)} h booked of ${cap * crews.length} h`, 'o-cap', crews.map(c => drillRow(c.t.name, `${c.hrs} h of ${cap} h`, pct(c.hrs / Math.max(1, cap)), '#/schedule')), util > 0.95 ? 'down' : '')}
    ${tile('Blocked projects', blocked.length, blocked.length ? `oldest ${Math.max(...blocked.map(x => daysSince((x.b[0] || {}).createdAt)))} d` : '', 'o-blk', blocked.map(({ j, b }) => drillRow(`${j.number} · ${j.title}`, b.map(x => x.reason).join(' · '), '', '#/job/' + j.id)), blocked.length ? 'down' : '')}
    ${tile('Missing documents', docs.length, 'photos, serials, inspections, sign-off', 'o-docs', docs.map(({ j, m }) => drillRow(`${j.number} · ${j.title}`, m.map(i => i.label + ': ' + i.detail).join(' · '), '', '#/wo/' + j.id)), docs.length ? 'down' : '')}
    ${tile('Delayed materials', late.length, 'approved POs not received on time', 'o-late', late.map(({ p, j }) => drillRow(`${p.number} · ${p.vendor}`, `${j.number} · ${p.expected ? 'expected ' + fDate(parseLocal(p.expected)) : 'no date · install ' + fDay(j.start)}`, '', '#/purchasing')), late.length ? 'down' : '')}
    ${tile('Schedule conflicts', calConflicts().length, 'double bookings, capacity, blocked', 'o-conf', calConflicts().map(c => drillRow(c.title, c.text, '', '#/schedule')))}
  </div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h3>Upcoming installs</h3></div><div class="card-b">${installs.map(j => `<div class="list-item click" data-go="#/wo/${j.id}" style="cursor:pointer"><div style="width:90px" class="small b">${j.start ? fDay(j.start) : '<span class="warn">no date</span>'}</div><div style="flex:1;min-width:0"><div class="b small">${j.number} · ${esc(j.title)}</div><div class="small muted">${esc(cust(j.customerId).name)} · ${esc((j.techIds || []).map(t => (tech(t) || {}).name).filter(Boolean).join(', ') || 'no crew')}</div></div>${blockersOf(j).length ? '<span class="pill bad">⛔</span>' : ''}${divPill(j.division)}</div>`).join('') || '<span class="muted small">Nothing in the next 14 days.</span>'}</div></div>
    <div class="card"><div class="card-h"><h3>Crew capacity · next 2 weeks</h3><span class="small muted">${num(R.dayCapacity)} h/day, weekdays</span></div><div class="card-b">${crews.map(c => `<div class="row" style="gap:10px;margin:6px 0">${avatar(c.t)}<span class="small" style="width:140px">${esc(c.t.name)}</span>${bar(c.hrs, cap, c.hrs > cap ? 'var(--bad)' : c.hrs > cap * 0.85 ? 'var(--warn)' : 'var(--ok)')}<b class="small" style="width:80px;text-align:right">${c.hrs}/${cap} h</b></div>`).join('') || '<span class="muted small">No crews.</span>'}</div></div>
  </div>`;
}
function boardFinance(D) {
  if (!canMoney()) return '<div class="card"><div class="empty">Restricted to finance, operations, purchasing and direction.</div></div>';
  const eow = addDays(weekStart(new Date()), 7);
  const collect = db.invoices.filter(i => !['void', 'draft'].includes(i.status) && invBal(i) > 0.009 && parseLocal(i.due) < eow && (state.div === 'all' || i.division === state.div)).sort((a, b) => a.due.localeCompare(b.due));
  const pay = apRows().filter(r => parseLocal(r.due) < eow).sort((a, b) => a.due.localeCompare(b.due));
  const dni = D.P.filter(x => (x.j.status === 'completed' || x.j.ops.closed) && x.F.unbilled > 0.009);
  const ex = isFin() ? exceptionsOpen() : [], unas = ex.filter(e => e.kind === 'no_project'), diffs = ex.filter(e => e.kind === 'sync');
  const billed = db.invoices.filter(i => !['void', 'draft'].includes(i.status) && D.inP(i.createdAt) && (state.div === 'all' || i.division === state.div));
  const pays = allPayments().filter(p => D.inP(p.date) && (state.div === 'all' || p.division === state.div));
  const xRow = e => drillRow(e.title, EXC_KIND[e.kind] + (e.detail ? ' · ' + e.detail : ''), e.amount ? money2(e.amount) : '', e.href || '#/exceptions');
  return `<div class="grid g3 mb">
    ${tile('To collect this week', kmoney(sumBy(collect, invBal)), `${collect.length} invoices incl. ${collect.filter(i => invStatus(i) === 'overdue').length} overdue`, 'f-col', collect.map(iRow))}
    ${tile('To pay this week', kmoney(sumBy(pay, r => r.bal)), `${pay.length} vendor bills`, 'f-pay', pay.map(r => drillRow(`${r.vendor} ${r.num || ''}`, `due ${fDate(parseLocal(r.due))} · ${r.projects || ''} · ${r.src}`, money2(r.bal), r.href)))}
    ${tile('Completed, not invoiced', kmoney(sumBy(dni, x => x.F.unbilled)), `${dni.length} projects`, 'f-dni', dni.map(pRow), dni.length ? 'down' : '')}
    ${tile('Costs without project', kmoney(sumBy(unas, e => e.amount)), `${unas.length} transactions`, 'f-unas', unas.map(xRow), unas.length ? 'down' : '')}
    ${tile('Differences with QuickBooks', diffs.length, ledgerHasData() ? 'invoice/bill amounts and balances' : 'import QuickBooks to compare', 'f-diff', diffs.map(xRow), diffs.length ? 'down' : '')}
    ${tile('Invoiced · collected (period)', `${kmoney(sumBy(billed, i => subtotal(i.items)))} · ${kmoney(sumBy(pays, p => p.amount))}`, 'invoice date · settlement date', 'f-bc', [...billed.map(i => drillRow(`${i.number} · ${cust(i.customerId).name}`, 'invoiced ' + fDate(i.createdAt), money2(subtotal(i.items)), '#/invoice/' + i.id)), ...pays.map(p => drillRow(`Payment · ${p.inv.number}`, fDate(p.date), money2(p.amount), '#/invoice/' + p.inv.id))])}
  </div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h3>Collect this week</h3><a class="btn sm" href="#/accounting">A/R aging</a></div><div class="card-b">${collect.slice(0, 12).map(i => `<div class="list-item click" data-go="#/invoice/${i.id}" style="cursor:pointer"><div style="flex:1"><div class="b small">${i.number} · ${esc(cust(i.customerId).name)}</div><div class="small ${invStatus(i) === 'overdue' ? 'down' : 'muted'}">due ${fDate(parseLocal(i.due))}${i.payer ? ' · payer ' + esc(i.payer) : ''}</div></div><b>${money2(invBal(i))}</b></div>`).join('') || '<span class="muted small">Nothing due ✓</span>'}</div></div>
    <div class="card"><div class="card-h"><h3>Pay this week</h3><a class="btn sm" href="#/purchasing">Vendor bills</a></div><div class="card-b">${pay.slice(0, 12).map(r => `<div class="list-item"><div style="flex:1"><div class="b small">${esc(r.vendor)} ${esc(r.num || '')}</div><div class="small muted">due ${fDate(parseLocal(r.due))} · ${esc(r.projects || '')}</div></div><b>${money2(r.bal)}</b></div>`).join('') || '<span class="muted small">Nothing due ✓</span>'}</div></div>
  </div>`;
}
function boardService(D) {
  p4Init();
  const T = db.tickets.filter(divOK).filter(t => !D.own || (tech(t.assignee) || {}).name === D.own);
  const open = T.filter(t => !['resolved', 'closed'].includes(t.status)), res = T.filter(t => t.resolvedAt && D.inP(t.resolvedAt));
  const avg = res.length ? sumBy(res, t => (new Date(t.resolvedAt) - new Date(t.createdAt)) / DAY) / res.length : 0;
  const active = db.warranties.filter(divOK).filter(w => w.end >= ymd(new Date())), exp = active.filter(w => w.end <= dl(ymd(new Date()), 90)), unreg = db.warranties.filter(w => w.needsRegistration && !w.registered);
  const rep = {}; T.filter(t => daysSince(t.createdAt) <= 365).forEach(t => { const k = (t.jobId || t.customerId) + '|' + String(t.title).toLowerCase().split(/\W+/).filter(w => w.length > 3).slice(0, 2).join(' '); (rep[k] = rep[k] || []).push(t); });
  const repeats = Object.values(rep).filter(x => x.length > 1);
  const cost = sumBy(res, tkCost), wcost = sumBy(res.filter(t => t.warranty), tkCost);
  const tRow = t => drillRow(`${t.number} · ${t.title}`, `${cust(t.customerId).name} · ${TK_ST[t.status] ? TK_ST[t.status][0] : t.status} · ${(tech(t.assignee) || {}).name || 'unassigned'} · ${ago(t.createdAt)}`, canMoney() ? money(tkCost(t)) : '', '#/ticket/' + t.id);
  const wRow = w => drillRow(`${w.type} · ${cust(w.customerId).name}`, `${w.provider} · until ${fDate(parseLocal(w.end))}${w.needsRegistration && !w.registered ? ' · NOT registered' : ''}`, '', '#/service');
  const byTech = {}; res.forEach(t => { const k = (tech(t.assignee) || {}).name || 'Unassigned'; (byTech[k] = byTech[k] || []).push(t); });
  return `<div class="grid g3 mb">
    ${tile('Open tickets', open.length, `${open.filter(t => !t.assignee).length} unassigned · ${open.filter(t => t.priority === 'urgent').length} urgent`, 'v-open', open.map(tRow), open.length ? 'down' : '')}
    ${tile('Active warranties', active.length, `${exp.length} expire in 90 days · ${unreg.length} not registered`, 'v-war', [...unreg.map(wRow), ...exp.map(wRow)])}
    ${tile('Avg. resolution time', avg ? avg.toFixed(1) + ' days' : '—', `${res.length} resolved in the period`, 'v-res', res.map(tRow))}
    ${tile('Repeated problems', repeats.length, 'same project & issue, 12 months', 'v-rep', repeats.flat().map(tRow), repeats.length ? 'down' : '')}
    ${canMoney() ? tile('Post-sale cost', kmoney(cost), `${kmoney(wcost)} under warranty · resolved in the period`, 'v-cost', res.map(tRow)) : ''}
  </div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h3>Open tickets by age</h3><a class="btn sm" href="#/service">All tickets</a></div><div class="card-b">${open.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).slice(0, 12).map(t => `<div class="list-item click" data-go="#/ticket/${t.id}" style="cursor:pointer">${pill(TK_PRI, t.priority)}<div style="flex:1;min-width:0"><div class="b small">${t.number} · ${esc(t.title)}</div><div class="small muted">${esc(cust(t.customerId).name)} · ${esc((tech(t.assignee) || {}).name || 'unassigned')}</div></div><span class="small">${ago(t.createdAt)}</span></div>`).join('') || '<span class="muted small">No open tickets ✓</span>'}</div></div>
    <div class="card"><div class="card-h"><h3>Resolved by technician</h3></div><div class="card-b">${Object.entries(byTech).map(([k, l]) => `<div class="list-item"><div style="flex:1">${drillLink('tt-' + hash36(k), 'Resolved · ' + k, l.map(tRow), esc(k))}</div><span class="small muted">${l.length} · avg ${(sumBy(l, t => (new Date(t.resolvedAt) - new Date(t.createdAt)) / DAY) / l.length).toFixed(1)} d</span>${canMoney() ? `<b>${money(sumBy(l, tkCost))}</b>` : ''}</div>`).join('') || '<span class="muted small">Nothing resolved in this period.</span>'}</div></div>
  </div>`;
}
ROUTES.boards = () => {
  DR = {};
  const role = cloud.on ? cloud.role : 'owner';
  const def = { sales: 'sales', sales_manager: 'sales', marketing: 'sales', ops: 'ops', ops_manager: 'ops', scheduler: 'ops', tech: 'ops', sub: 'ops', purchasing: 'ops', finance: 'finance' }[role] || 'direction';
  const tab = state.tabs.board || def, f = state.filters, D = boardData();
  const owners = [...new Set([...db.techs.map(t => t.name), ...db.leads.map(leadOwner), ...db.jobs.map(ownerName)].filter(Boolean))].sort();
  const sources = [...new Set([...db.leads.map(l => srcEN(l.source)), ...db.customers.map(c => srcEN(c.source))].filter(Boolean))].sort();
  const sel = (k, opts, v, label) => `<select class="inp" style="width:auto" data-act-input="filtSel" data-f="${k}" aria-label="${label}">${opts.map(([a, b]) => `<option value="${esc(a)}" ${v === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
  const body = { direction: boardDirection, sales: boardSales, ops: boardOps, finance: boardFinance, service: boardService }[tab](D);
  return head('Team dashboards', `${fDate(D.from)} – ${fDate(addDays(D.to, -1))} · click any number to see the records behind it`) + `
  <div class="tabs">${BOARD_TABS.map(([k, v]) => `<button data-act="tab" data-t="board" data-v="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>
  <div class="card mb"><div class="toolbar row" style="flex-wrap:wrap;gap:8px">${sel('bp', PERIODS, f.bp || 'month', 'Period')}${(f.bp === 'custom') ? `<input class="inp" type="date" style="width:auto" data-act-input="filtSel" data-f="bFrom" value="${esc(f.bFrom || '')}"><input class="inp" type="date" style="width:auto" data-act-input="filtSel" data-f="bTo" value="${esc(f.bTo || '')}">` : ''}
    <select class="inp" style="width:auto" data-act-input="boardDiv" aria-label="Service">${[['all', 'All services'], ...divOptions()].map(([a, b]) => `<option value="${a}" ${state.div === a ? 'selected' : ''}>${b}</option>`).join('')}</select>
    ${sel('bOwner', [['', 'All owners'], ...owners.map(o => [o, o])], f.bOwner || '', 'Owner')}${sel('bSrc', [['', 'All sources'], ...sources.map(o => [o, o])], f.bSrc || '', 'Source')}
    ${f.bOwner || f.bSrc || state.div !== 'all' || (f.bp && f.bp !== 'month') ? '<button class="btn sm ghost" data-act="boardReset">Reset filters</button>' : ''}
    <span class="small muted" style="margin-left:auto">Sales by signing date · results by invoice date · cash by settlement date</span></div></div>` + body;
};
function drillModal(k) {
  const d = DR[k]; if (!d) return;
  modal({ title: d.title, wide: true, body: `<div class="small muted mb">${d.rows.length} record${d.rows.length === 1 ? '' : 's'}</div>${d.rows.map(r => `<div class="list-item"><div style="flex:1;min-width:0">${r.href ? `<a href="${r.href}" data-dismiss class="b small">${esc(r.t)}</a>` : `<span class="b small">${esc(r.t)}</span>`}<div class="small muted">${esc(r.s || '')}</div></div>${r.v ? `<b class="small">${esc(r.v)}</b>` : ''}</div>`).join('') || '<div class="empty">No records.</div>'}`, foot: '<button class="btn" data-dismiss>Close</button>' });
}
Object.assign(ACT, {
  drill: el => drillModal(el.dataset.k),
  boardReset: () => { Object.assign(state.filters, { bp: 'month', bOwner: '', bSrc: '', bFrom: '', bTo: '' }); state.div = 'all'; render(); },
});
Object.assign(INPUT, { boardDiv: el => { state.div = el.value; try { localStorage.setItem('opsboss.div', state.div); } catch (e) { /* ignore */ } render(); } });


/* ═════════════ AI ASSISTANT (Claude) — drafts only, a person approves ═════════════ */
const AI_EXTRACT_KINDS = [['specs', 'Technical specs (proposal, design, utility bill, spec sheet)'], ['equipment', 'Equipment label / serial plate'], ['permit', 'Permit or utility approval'], ['vendor_bill', 'Vendor bill / receipt']];
const AI_DRAFT_KINDS = [['status_update', 'Project status update'], ['payment_reminder', 'Payment reminder'], ['schedule_confirmation', 'Visit / install confirmation'], ['custom', 'Custom (write an instruction)']];
const aiReady = () => cloud.on && !!db.settings.aiEnabled && cloud.role !== 'sub';
async function aiCall(payload) {
  const { data: { session } } = await cloud.sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/opsboss-ai`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session ? session.access_token : ''}` }, body: JSON.stringify(payload) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error(out.message || out.error || 'AI error ' + r.status);
  return out;
}
const fileB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
async function shrinkImage(f) { if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 1.5e6) return f; try { const b = await stampPhoto(f, [], 2000); return new File([b], f.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }); } catch (e) { return f; } }

function aiModal(j, tab = 'summary') {
  projInit(j);
  if (!cloud.on) { modal({ title: '✨ AI assistant', body: '<p>The AI assistant runs on the server and works in the cloud workspace (sign in). It is not available in demo mode.</p>', foot: '<button class="btn" data-dismiss>Close</button>' }); return; }
  if (!db.settings.aiEnabled) { modal({ title: '✨ AI assistant', body: `<p>The AI assistant is off. ${canEditSettings() ? 'Turn it on in <a href="#/settings" data-dismiss>Settings → AI assistant</a> after reading what it shares.' : 'Ask an owner, admin or finance to turn it on in Settings.'}</p>`, foot: '<button class="btn" data-dismiss>Close</button>' }); return; }
  const st = { tab, busy: false, sum: j.ai && j.ai.summary ? j.ai.summary : null, ext: null, draft: null, err: '' };
  modal({ title: `✨ AI assistant · ${j.number}`, wide: true, body: '<div id="aiBox"></div>', foot: '<span class="small muted" style="margin-right:auto">Claude prepares drafts. Nothing is saved, sent or charged until you approve it.</span><button class="btn" data-dismiss>Close</button>', onMount(bg, close) {
    const box = $('#aiBox', bg);
    const tabs = () => `<div class="tabs">${[['summary', 'Summary & missing info'], ['extract', 'Read a document'], ['draft', 'Draft a message']].map(([k, v]) => `<button data-aitab="${k}" class="${st.tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>${st.err ? `<div class="auth-msg bad mb">${esc(st.err)}</div>` : ''}`;
    const busy = t => `<div class="empty">⏳ ${t}… this can take up to a minute.</div>`;
    const draw = () => {
      let b = '';
      if (st.tab === 'summary') {
        const s = st.sum;
        b = s ? `<div class="small muted mb">Generated ${fDate(s.at)} by ${esc(s.by || '')}${s.savedBy ? ` · saved to the project by ${esc(s.savedBy)}` : ' · not saved yet'}</div>
          <h3 style="margin:0 0 6px">${esc(s.r.headline)}</h3><p>${esc(s.r.summary)}</p>
          <div class="calc-out" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))"><div><div class="l">Sales</div><div class="small">${esc(s.r.sales)}</div></div><div><div class="l">Operations</div><div class="small">${esc(s.r.operations)}</div></div><div><div class="l">Finance</div><div class="small">${esc(s.r.finance)}</div></div></div>
          ${s.r.risks.length ? `<h4 style="margin:14px 0 4px">Risks</h4>${s.r.risks.map(x => `<div class="list-item small"><span class="pill warn">!</span><div style="flex:1">${esc(x)}</div></div>`).join('')}` : ''}
          <h4 style="margin:14px 0 4px">Suggested next actions <span class="small muted" style="font-weight:400">— tick the ones to turn into tasks</span></h4>
          ${s.r.next_actions.map((a, i) => `<label class="list-item small" style="cursor:pointer"><input type="checkbox" data-ai-na="${i}"><div style="flex:1"><b>${esc(a.action)}</b><div class="muted">${esc(a.who)} · ${esc(a.why)}</div></div>${a.needs_approval ? '<span class="pill bad">Needs approval</span>' : ''}</label>`).join('')}
          ${s.r.missing_info.length ? `<h4 style="margin:14px 0 4px">Missing information</h4>${s.r.missing_info.map((m, i) => `<label class="list-item small" style="cursor:pointer"><input type="checkbox" data-ai-mi="${i}"><div style="flex:1"><b>${esc(m.item)}</b><div class="muted">${esc(m.why)}</div></div></label>`).join('')}` : ''}
          <div class="row mt" style="flex-wrap:wrap"><button class="btn primary" id="aiSave">✓ Save summary & create ticked tasks</button><button class="btn" id="aiRun">↻ Regenerate</button></div>`
          : (st.busy ? busy('Reading the project') : `<p class="small muted">Claude reads this project (stage, tasks, blockers, permits, specs, change orders, history${canMoney() ? ', financial totals' : ''}) and writes a summary, risks, next actions and missing information. Phone numbers, emails, addresses, access notes, photos, signatures and individual pay rates are never sent.</p><button class="btn primary" id="aiRun">✨ Summarize this project</button>`);
      }
      if (st.tab === 'extract') {
        const e = st.ext;
        b = st.busy ? busy('Reading the document') : `<div class="form"><label class="f">What is it?<select class="inp" id="aiKind">${AI_EXTRACT_KINDS.map(([k, v]) => `<option value="${k}" ${(e && e.kind) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label class="f">PDF or photo<input class="inp" type="file" id="aiFile" accept="application/pdf,image/*"></label></div><button class="btn primary mt" id="aiRun">✨ Read document</button>
          ${e ? `<h4 style="margin:16px 0 4px">${esc(e.r.document_type || 'Document')} — review before applying</h4>${e.r.fields.length ? e.r.fields.map((x, i) => `<div class="list-item small" style="flex-wrap:wrap"><input type="checkbox" data-ai-f="${i}" ${x.confidence === 'high' ? 'checked' : ''}><div style="width:190px"><b>${esc(x.label)}</b><div class="muted">${esc(x.key)}</div></div><input class="inp" style="flex:1;min-width:160px" data-ai-fv="${i}" value="${esc(x.value)}"><span class="pill ${x.confidence === 'high' ? 'ok' : x.confidence === 'medium' ? 'warn' : 'bad'}">${x.confidence}</span><div class="muted" style="flex-basis:100%;padding-left:24px">“${esc(x.quote)}”</div></div>`).join('') : '<div class="muted small">No matching fields found in this document.</div>'}${e.r.notes ? `<div class="auth-msg mt small">${esc(e.r.notes)}</div>` : ''}${e.r.fields.length ? '<button class="btn primary mt" id="aiApply">✓ Apply ticked values to the project</button>' : ''}` : ''}`;
      }
      if (st.tab === 'draft') {
        const d = st.draft, c = cust(j.customerId);
        b = st.busy ? busy('Writing the draft') : `<div class="form"><label class="f">Message<select class="inp" id="aiDk">${AI_DRAFT_KINDS.map(([k, v]) => `<option value="${k}" ${(d && d.kind) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label class="f">Language<select class="inp" id="aiLang">${[['', 'Customer’s language'], ['en', 'English'], ['es', 'Spanish'], ['pt', 'Portuguese']].map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label><label class="f full">Instruction (for “Custom”)<input class="inp" id="aiIns" placeholder="e.g. Explain that the utility asked for a new meter photo"></label></div><button class="btn primary mt" id="aiRun">✨ Write draft</button>
          ${d ? `${d.r.needs_approval.length ? `<div class="auth-msg bad mt small"><b>Check before sending:</b> ${d.r.needs_approval.map(esc).join(' · ')}</div>` : ''}${d.r.notes_for_staff ? `<div class="small muted mt">${esc(d.r.notes_for_staff)}</div>` : ''}
            <label class="f mt">SMS<textarea class="inp" id="aiSms" style="min-height:80px">${esc(d.r.sms)}</textarea></label>
            <label class="f mt">Email subject<input class="inp" id="aiSub" value="${esc(d.r.subject)}"></label><label class="f mt">Email<textarea class="inp" id="aiEmail" style="min-height:160px">${esc(d.r.email)}</textarea></label>
            <div class="row mt" style="flex-wrap:wrap">${ghlOn() && c.phone ? '<button class="btn primary" id="aiSendSms">Send SMS via HighLevel</button>' : ''}${ghlOn() && c.email ? '<button class="btn" id="aiSendEmail">Send email via HighLevel</button>' : ''}<button class="btn" id="aiTask">Save as task to send later</button><button class="btn ghost" id="aiCopy">Copy SMS</button></div>` : ''}`;
      }
      box.innerHTML = tabs() + b;
    };
    const run = async () => {
      st.err = ''; st.busy = true; const prevTab = st.tab;
      try {
        if (st.tab === 'summary') { const o = await aiCall({ action: 'summarize', jobId: j.id }); st.sum = { r: o.result, at: o.generatedAt, by: me(), model: o.model }; }
        if (st.tab === 'extract') {
          const kind = $('#aiKind', bg).value; let f = $('#aiFile', bg).files[0]; if (!f) throw new Error('Choose a PDF or photo first');
          f = await shrinkImage(f); if (f.size > 6.5e6) throw new Error('File too large (max ~6 MB)');
          draw(); const o = await aiCall({ action: 'extract', jobId: j.id, kind, mediaType: f.type || 'application/pdf', data: await fileB64(f) }); st.ext = { r: o.result, kind, file: f.name };
        }
        if (st.tab === 'draft') { const kind = $('#aiDk', bg).value, lang = $('#aiLang', bg).value, instruction = $('#aiIns', bg).value; draw(); const o = await aiCall({ action: 'draft', jobId: j.id, kind, lang, instruction }); st.draft = { r: o.result, kind }; }
      } catch (e) { st.err = e.message; }
      st.busy = false; if (st.tab === prevTab) draw();
    };
    bg.addEventListener('click', async e => {
      const t = e.target.closest('[data-aitab]'); if (t) { st.tab = t.dataset.aitab; st.err = ''; draw(); return; }
      if (e.target.closest('#aiRun')) { const b = e.target.closest('#aiRun'); if (st.tab === 'summary' && !st.sum) { st.busy = true; draw(); } b.disabled = true; await run(); return; }
      if (e.target.closest('#aiSave')) {
        const s = st.sum; let n = 0;
        $$('[data-ai-na]:checked', bg).forEach(c => { const a = s.r.next_actions[+c.dataset.aiNa]; db.tasks.unshift({ id: uid(), title: `${a.needs_approval ? '[Approval] ' : ''}${a.action}`, notes: `${a.who} · ${a.why} (suggested by AI, approved by ${me()})`, due: ymd(new Date()), assignee: '', done: false, customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'AI assistant', createdAt: iso(new Date()) }); n++; });
        $$('[data-ai-mi]:checked', bg).forEach(c => { const m = s.r.missing_info[+c.dataset.aiMi]; db.tasks.unshift({ id: uid(), title: `Get missing info for ${j.number}: ${m.item}`, notes: `${m.why} (flagged by AI, approved by ${me()})`, due: ymd(addDays(new Date(), 2)), assignee: '', done: false, customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'AI assistant', createdAt: iso(new Date()) }); n++; });
        j.ai = { ...(j.ai || {}), summary: { ...s, r: { ...s.r, finance: '' }, savedBy: me(), savedAt: iso(new Date()) } }; // finance text stays out of the shared project record
        hist(j, `AI summary reviewed and saved by ${me()}${n ? ` · ${n} task${n > 1 ? 's' : ''} created` : ''}`);
        save(); toast(`Saved${n ? ` · ${n} task${n > 1 ? 's' : ''} created` : ''}`); st.sum = j.ai.summary; draw(); render(); return;
      }
      if (e.target.closest('#aiApply')) {
        const ex = st.ext, picked = $$('[data-ai-f]:checked', bg).map(c => ({ ...ex.r.fields[+c.dataset.aiF], value: $(`[data-ai-fv="${c.dataset.aiF}"]`, bg).value.trim() })).filter(x => x.value);
        if (!picked.length) { toast('Tick at least one value'); return; }
        const specs = picked.filter(x => !x.key.includes('.')), eq = Object.fromEntries(picked.filter(x => x.key.startsWith('equip.')).map(x => [x.key.slice(6), x.value])), pm = Object.fromEntries(picked.filter(x => x.key.startsWith('permit.')).map(x => [x.key.slice(7), x.value])), bl = Object.fromEntries(picked.filter(x => x.key.startsWith('bill.')).map(x => [x.key.slice(5), x.value]));
        specs.forEach(x => { j.specs[x.key] = x.value; });
        if (Object.keys(eq).length) (j.installedEquip = j.installedEquip || []).push({ id: uid(), type: eq.type || 'Equipment', brand: eq.brand || '', model: eq.model || '', serial: eq.serial || '', by: me(), ts: iso(new Date()), source: 'AI from ' + ex.file });
        if (Object.keys(pm).length) { const stMap = s => /approv|issued|granted/i.test(s) ? 'approved' : /pass/i.test(s) ? 'passed' : /reject|correction|denied/i.test(s) ? 'rejected' : /submit|pending|review/i.test(s) ? 'submitted' : 'todo'; db.permits.unshift({ id: uid(), jobId: j.id, type: PERMIT_TYPES.find(t => (pm.type || '').toLowerCase().includes(t.split(' ')[0].toLowerCase())) || pm.type || 'Building', jurisdiction: pm.jurisdiction || '', number: pm.number || '', status: stMap(pm.status || ''), submitted: /^\d{4}-\d{2}-\d{2}$/.test(pm.date || '') ? pm.date : '', notes: 'Read by AI from ' + ex.file + ', approved by ' + me(), updated: ymd(new Date()) }); }
        if (Object.keys(bl).length && canMoney()) { const cat = COST_CATS.find(c => c.toLowerCase() === String(bl.category || '').toLowerCase()) || 'Materials'; (db.bills = db.bills || []).unshift({ id: uid(), vendor: bl.vendor || 'Unknown vendor', number: bl.number || '', date: /^\d{4}-\d{2}-\d{2}$/.test(bl.date || '') ? bl.date : ymd(new Date()), attachment: '', lines: [{ id: uid(), projectId: j.id, category: cat, amount: num(String(bl.total || '').replace(/[$,]/g, '')), poId: '' }], createdBy: me(), createdAt: iso(new Date()), source: 'AI from ' + ex.file }); }
        hist(j, `AI document “${ex.file}”: ${picked.length} value${picked.length > 1 ? 's' : ''} reviewed and applied by ${me()} (${picked.map(x => x.label).join(', ')})`);
        runLog('ai.apply', `${j.number}: ${picked.length} AI-extracted values applied by ${me()}`, { system: 'Claude' });
        save(); toast(`${picked.length} value${picked.length > 1 ? 's' : ''} applied`); close(); render(); return;
      }
      if (e.target.closest('#aiCopy')) { try { await navigator.clipboard.writeText($('#aiSms', bg).value); toast('Copied'); } catch (er) { toast('Copy failed'); } return; }
      if (e.target.closest('#aiTask')) { const c = cust(j.customerId); db.tasks.unshift({ id: uid(), type: 'message', channel: 'sms', body: $('#aiSms', bg).value, title: `Send SMS to ${c.name} (AI draft, review first)`, due: ymd(new Date()), assignee: '', done: false, customerId: c.id, link: { kind: 'job', id: j.id }, wf: 'AI assistant', createdAt: iso(new Date()) }); hist(j, 'AI message draft saved as a task'); save(); toast('Saved to Tasks'); return; }
      const sms = e.target.closest('#aiSendSms'), em = e.target.closest('#aiSendEmail');
      if (sms || em) {
        const c = cust(j.customerId), btn = sms || em, text = sms ? $('#aiSms', bg).value.trim() : $('#aiEmail', bg).value.trim();
        if (/\[[^\]]*confirm[^\]]*\]/i.test(text)) { toast('Replace the [confirm …] placeholders before sending'); return; }
        btn.disabled = true;
        try { await ghlSend(c, sms ? 'SMS' : 'Email', text, $('#aiSub', bg).value || db.settings.company); hist(j, `${sms ? 'SMS' : 'Email'} sent to ${c.name} (AI draft, reviewed and sent by ${me()})`); save(); toast('Sent ✓'); } catch (er) { toast(er.message); btn.disabled = false; }
      }
    });
    draw();
  } });
}
// ── Importación desde HubSpot (deals con sus contactos, notas y tareas abiertas) ──
function hubspotSettingsCard() {
  if (!cloud.on || !['owner', 'admin'].includes(cloud.role)) return '';
  return `<div class="card mt"><div class="card-h"><h3>HubSpot import</h3><span class="pill" id="hsPill">…</span></div><div class="card-b" id="hsBox"><p class="small muted">Checking…</p></div></div>`;
}
async function hubspotCall(action, payload = {}) {
  const { data: { session } } = await cloud.sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/opsboss-hubspot`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session ? session.access_token : ''}` }, body: JSON.stringify({ action, ...payload }) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error(out.message || out.error || 'HubSpot error ' + r.status);
  return out;
}
let hsCache = null, hsRun = null; // estado reciente y progreso de una importación en curso
async function hubspotStatus(force) {
  const box = $('#hsBox'); if (!box) return;
  try {
    if (force || !hsCache || Date.now() - hsCache.at > 30000) hsCache = { at: Date.now(), s: await hubspotCall('status') };
    const s = hsCache.s; if (!$('#hsBox')) return;
    $('#hsPill').className = 'pill ' + (s.configured ? 'ok' : ''); $('#hsPill').textContent = s.configured ? 'Token set' : 'Not connected';
    box.innerHTML = s.configured
      ? `<p class="small">Imports every HubSpot deal (except Recruiting) into its copied pipeline, with the contact or company as the customer, its notes in the lead history and its open tasks. Running it again updates the same records — nothing is duplicated, and stages moved in Tasquill are kept.</p><p class="small muted">${s.imported} deals imported so far.</p><button class="btn primary" data-act="hsImport" ${hsRun && hsRun.on ? 'disabled' : ''}>Import from HubSpot</button><div id="hsProg" class="small mt">${hsRun ? hsRun.html : ''}</div>`
      : `<p class="small">To import, create a <b>Private App</b> in HubSpot (Settings → Integrations → Private Apps) with <b>read</b> scopes for contacts, companies, deals, owners, notes and tasks, then add its token as the <code>HUBSPOT_TOKEN</code> secret in Supabase → Edge Functions → Secrets.</p>`;
  } catch (e) { if ($('#hsBox')) $('#hsBox').innerHTML = `<div class="auth-msg bad">${esc(e.message)}</div>`; }
}
Object.assign(ACT, {
  hsImport: async el => {
    if (hsRun && hsRun.on) return;
    el.disabled = true; let after = null, pages = 0; const tot = { deals: 0, made: 0, updated: 0, tasks: 0 };
    hsRun = { on: true, html: 'Starting…' };
    const show = h => { hsRun.html = h; const b = $('#hsProg'); if (b) b.innerHTML = h; };
    try {
      do {
        let r, tries = 0;
        for (;;) { try { r = await hubspotCall('import', after ? { after } : {}); break; } catch (e) { if (++tries >= 3) throw e; await new Promise(ok => setTimeout(ok, 3000 * tries)); } }
        pages++; ['deals', 'made', 'updated', 'tasks'].forEach(k => tot[k] += r[k] || 0); after = r.next;
        show(`Importing… ${tot.deals} deals (${tot.made} new, ${tot.updated} updated) · ${tot.tasks} open tasks`);
      } while (after && pages < 200);
      runLog('hubspot.import', `HubSpot import by ${me()}: ${tot.deals} deals (${tot.made} new, ${tot.updated} updated), ${tot.tasks} open tasks`, { system: 'HubSpot' }); save();
      show(`✓ Done: ${tot.deals} deals (${tot.made} new, ${tot.updated} updated) · ${tot.tasks} open tasks`); toast('HubSpot import finished ✓');
    } catch (e) { show(`<span class="down">Stopped: ${esc(e.message)}. Click again to continue — deals already imported are kept and updated, not duplicated.</span>`); }
    hsRun.on = false; hsCache = null; const b = $('[data-act=hsImport]'); if (b) b.disabled = false;
  },
});
function aiSettingsCard() {
  const s = db.settings, dis = canEditSettings() ? '' : 'disabled';
  return `<div class="card mt"><div class="card-h"><h3>✨ AI assistant (Claude)</h3><span class="pill ${s.aiEnabled ? 'ok' : ''}">${s.aiEnabled ? 'On' : 'Off'}</span></div><div class="card-b">
    <label class="check"><input type="checkbox" data-act-input="aiToggle" ${s.aiEnabled ? 'checked' : ''} ${dis}><span><b>Turn on the AI assistant</b> (project summaries, reading documents, message drafts)</span></label>
    <p class="small mt"><b>What is sent to Anthropic (Claude):</b> project number and title, service, stage and tasks, blockers, permits status, technical specs, scope item names, change orders, recent project history, the customer’s first name and city${'' } and — only for owner, admin, finance, operations and purchasing — the project’s financial totals. Documents you upload to “Read a document” are sent too.</p>
    <p class="small"><b>Never sent:</b> phone numbers, emails, street addresses, access/gate notes, photos, signatures, payment details, individual pay rates or commissions.</p>
    <p class="small"><b>Human approval:</b> the AI only proposes. Summaries are saved, tasks created, values applied and messages sent only when a person clicks to approve — and price, scope, payment or date commitments are flagged for approval. Every AI request is listed in the Automation log; limit 40 per person per hour.</p>
    <p class="small muted">Setup (once): add the <code>ANTHROPIC_API_KEY</code> secret in Supabase → Edge Functions → Secrets. Model: Claude Opus 5.5.</p>
  </div></div>`;
}

Object.assign(ACT, { aiOpen: el => aiModal(projInit(byId('jobs', el.dataset.id)), el.dataset.tab || 'summary') });
Object.assign(INPUT, { aiToggle: el => { db.settings.aiEnabled = el.checked; runLog('settings', `AI assistant ${el.checked ? 'turned ON' : 'turned off'} by ${me()}`); save(); render(); toast(el.checked ? 'AI assistant on' : 'AI assistant off'); } });


/* ═════════════ PIPELINE EDITOR ═════════════ */
// Las etapas de sistema no se pueden borrar (las usan HighLevel, estimados y reportes); sí se pueden renombrar y mover.
const SYSTEM_STAGES = ['new', 'visit', 'proposal', 'won', 'lost', 'warm', 'mappt', 'notint'];
const DEFAULT_PIPES = () => [
  { key: 'solar', name: 'Solar Pipeline', division: 'solar', builtin: true, stages: JSON.parse(JSON.stringify(SERVICE_PIPES_DEFAULT.solar)) },
  { key: 'hvac', name: 'HVAC Pipeline', division: 'hvac', builtin: true, stages: JSON.parse(JSON.stringify(SERVICE_PIPES_DEFAULT.hvac)) },
  { key: 'roofing', name: 'Roofing Pipeline', division: 'roofing', builtin: true, stages: JSON.parse(JSON.stringify(SERVICE_PIPES_DEFAULT.roofing)) },
  { key: 'marketing', name: 'Marketing Leads', division: '', builtin: true, marketing: true, stages: JSON.parse(JSON.stringify(MKT_STAGES_DEFAULT)) },
];
let pipesSig = '';
// Reconstruye PIPELINES / SERVICE_PIPES / STAGES / ALL_STAGES desde Settings (si el usuario los editó).
function applyPipelines() {
  const list = (db && db.settings && db.settings.pipelines) || DEFAULT_PIPES();
  const sig = JSON.stringify(list); if (sig === pipesSig) return; pipesSig = sig;
  Object.keys(PIPELINES).forEach(k => delete PIPELINES[k]);
  Object.keys(SERVICE_PIPES).forEach(k => delete SERVICE_PIPES[k]);
  for (const p of list) {
    PIPELINES[p.key] = { name: p.name, stages: p.stages, entry: p.marketing ? 'warm' : 'new', division: p.division || '', custom: !p.builtin, marketing: !!p.marketing, phases: p.phases || {}, rules: p.rules || {}, sla: p.sla || {} };
    if (p.builtin && !p.marketing && p.division) SERVICE_PIPES[p.division] = p.stages;
  }
  CLOSED.splice(0, CLOSED.length, 'won', 'lost', 'notint', ...list.flatMap(p => p.stages.filter(st => st[2] === 'won' || st[2] === 'lost').map(st => st[0])).filter(k => !['won', 'lost', 'notint'].includes(k)));
  const mk = list.find(p => p.marketing); MKT_STAGES.splice(0, MKT_STAGES.length, ...(mk ? mk.stages : MKT_STAGES_DEFAULT));
  const seen = new Map(); list.filter(p => !p.marketing).forEach(p => p.stages.forEach(([k, v]) => { if (!seen.has(k)) seen.set(k, v); }));
  const base = new Map(STAGES_DEFAULT); seen.forEach((v, k) => { if (!base.has(k)) base.set(k, v); });
  STAGES.splice(0, STAGES.length, ...[...base.entries()]);
  ALL_STAGES.splice(0, ALL_STAGES.length, ...list.flatMap(p => p.stages.map(([k, v]) => [k, `${p.name.replace(/ Pipeline$/, '')} · ${v}`])).filter((x, i, a) => a.findIndex(y => y[0] === x[0]) === i));
}
const leadStageName = l => { const P = PIPELINES[leadPipe(l)]; const s = P && P.stages.find(x => x[0] === l.stage); return s ? s[1] : stageName(l.stage, l.division); };
const stageOptionsForPipe = pk => (PIPELINES[pk] ? PIPELINES[pk].stages : STAGES).map(([k, v]) => [k, v]);
function pipesEditable() { if (!db.settings.pipelines) db.settings.pipelines = DEFAULT_PIPES(); return db.settings.pipelines; }
ROUTES.pipelinesEdit = () => {
  if (!canEditSettings()) return head('Edit pipelines', '') + '<div class="card"><div class="empty">Only owner, admin or finance can edit pipelines.</div></div>';
  const list = (db.settings.pipelines || DEFAULT_PIPES());
  const count = (pk, sk) => db.leads.filter(l => leadPipe(l) === pk && (!sk || l.stage === sk)).length;
  return `<div class="small muted mb"><a href="#/pipeline">Pipelines</a> / Edit</div>` + head('Edit pipelines', 'Rename, add, reorder or remove stages, and create new pipelines. 🔒 stages are used by HighLevel, estimates and reports — they can be renamed and moved but not deleted.', '<button class="btn primary" data-act="pipeNew">＋ New pipeline</button>') +
  list.map((p, pi) => `<div class="card mb"><div class="card-h" style="gap:10px;flex-wrap:wrap"><input class="inp" style="max-width:280px;font-weight:700" data-act-input="pipeName" data-p="${pi}" value="${esc(p.name)}">
      ${p.marketing ? '<span class="pill">Marketing</span>' : p.builtin ? `<span class="pill">${divPill(p.division)} default for ${DIV[p.division].name}</span>` : `<select class="inp" style="width:auto" data-act-input="pipeDiv" data-p="${pi}"><option value="">Any service</option>${divOptions().map(([k, v]) => `<option value="${k}" ${p.division === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`}
      <span class="small muted">${count(p.key)} leads</span>${!p.builtin ? `<button class="btn sm ghost danger" data-act="pipeDel" data-p="${pi}" style="margin-left:auto">Delete pipeline</button>` : ''}</div>
    <div class="card-b">${p.stages.map(([k, v], si) => `<div class="list-item" style="gap:8px"><span class="small muted" style="width:22px">${si + 1}</span><input class="inp" style="flex:1" data-act-input="stageName" data-p="${pi}" data-s="${si}" value="${esc(v)}">${SYSTEM_STAGES.includes(k) ? '<span title="System stage" class="small">🔒</span>' : ''}<input class="inp" type="number" min="1" style="width:78px" placeholder="7 d" title="Days limit: amber after this many days in the stage, red after twice as many" data-act-input="stageSla" data-p="${pi}" data-s="${si}" value="${esc((p.sla || {})[k] || '')}"><button class="btn sm ghost" data-act="stageRules" data-p="${pi}" data-s="${si}" title="Fields required to enter this stage">${((p.rules || {})[k] || []).length ? `Required: ${(p.rules || {})[k].length}` : '＋ Required'}</button><span class="small muted" style="width:70px">${count(p.key, k)} leads</span><button class="btn sm ghost" data-act="stageMove" data-p="${pi}" data-s="${si}" data-d="-1" ${si === 0 ? 'disabled' : ''}>↑</button><button class="btn sm ghost" data-act="stageMove" data-p="${pi}" data-s="${si}" data-d="1" ${si === p.stages.length - 1 ? 'disabled' : ''}>↓</button>${SYSTEM_STAGES.includes(k) ? '<span style="width:34px"></span>' : `<button class="btn sm ghost danger" data-act="stageDel" data-p="${pi}" data-s="${si}">✕</button>`}</div>`).join('')}
      <form class="row mt" data-stage-add="${pi}"><input class="inp" name="stage" placeholder="New stage name" style="flex:1;max-width:320px"><select class="inp" name="after" style="width:auto">${p.stages.map(([k, v], si) => `<option value="${si}" ${si === p.stages.length - 3 ? 'selected' : ''}>after “${esc(v)}”</option>`).join('')}</select><button class="btn sm">＋ Add stage</button></form>
    </div></div>`).join('') + (db.settings.pipelines ? '<button class="btn ghost danger sm" data-act="pipeReset">Restore default pipelines</button>' : '');
};
ROUTES['pipelinesEdit:after'] = () => {
  $$('[data-stage-add]').forEach(f => f.onsubmit = ev => {
    ev.preventDefault(); const name = f.stage.value.trim(); if (!name) return;
    const p = pipesEditable()[+f.dataset.stageAdd]; p.stages.splice(+f.after.value + 1, 0, ['st_' + uid().slice(0, 6), name]);
    runLog('settings', `Pipeline "${p.name}": stage "${name}" added by ${me()}`); save(); render(); toast('Stage added');
  });
};
Object.assign(ACT, {
  pipeNew: () => form({ title: 'New pipeline', fields: [{ k: 'name', label: 'Name', required: true, ph: 'e.g. Batteries, Commercial solar, Service plans' }, { k: 'division', label: 'Service', type: 'select', options: [['', 'Any service'], ...divOptions()] }, { k: 'copy', label: 'Start with the stages of', type: 'select', options: [['basic', 'Basic (New → Contacting → Visit → Proposal → Won / Lost)'], ...(db.settings.pipelines || DEFAULT_PIPES()).filter(p => !p.marketing).map(p => [p.key, p.name])] }], onSave(v) {
    const list = pipesEditable(), key = 'p_' + uid().slice(0, 6);
    const stages = v.copy === 'basic' ? [['new', 'New lead'], ['contacted', 'Contacting'], ['visit', 'Visit scheduled'], ['proposal', 'Proposal sent'], ['won', 'Contract signed'], ['nurture', 'Long-term follow-up'], ['lost', 'Lost']] : JSON.parse(JSON.stringify(list.find(p => p.key === v.copy).stages));
    list.splice(list.length - 1, 0, { key, name: v.name, division: v.division, builtin: false, stages });
    runLog('settings', `Pipeline "${v.name}" created by ${me()}`);
    setTimeout(() => { state.filters.pipe = key; location.hash = '#/pipelinesEdit'; });
  } }),
  pipeDel: el => {
    const list = pipesEditable(), p = list[+el.dataset.p], n = db.leads.filter(l => l.pipeline === p.key).length;
    const others = list.filter(x => x !== p && !x.marketing);
    modal({ title: `Delete “${p.name}”`, body: n ? `<p>${n} lead${n > 1 ? 's are' : ' is'} in this pipeline. Move them to:</p><select class="inp" id="pdTo">${others.map(x => `<option value="${x.key}">${esc(x.name)}</option>`).join('')}</select>` : '<p>This pipeline has no leads.</p>', foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn danger" id="pdGo">Delete pipeline</button>', onMount(bg, close) {
      $('#pdGo', bg).onclick = () => { const to = n ? $('#pdTo', bg).value : null; db.leads.filter(l => l.pipeline === p.key).forEach(l => { l.pipeline = to; const T = list.find(x => x.key === to); if (T && !T.stages.some(s => s[0] === l.stage)) l.stage = 'new'; }); list.splice(list.indexOf(p), 1); runLog('settings', `Pipeline "${p.name}" deleted by ${me()}${n ? ` (${n} leads moved)` : ''}`); if (state.filters.pipe === p.key) state.filters.pipe = ''; close(); save(); render(); toast('Pipeline deleted'); };
    } });
  },
  stageMove: el => { const p = pipesEditable()[+el.dataset.p], i = +el.dataset.s, j = i + +el.dataset.d; [p.stages[i], p.stages[j]] = [p.stages[j], p.stages[i]]; save(); render(); },
  stageDel: el => {
    const p = pipesEditable()[+el.dataset.p], i = +el.dataset.s, [k, v] = p.stages[i], leads = db.leads.filter(l => leadPipe(l) === p.key && l.stage === k), to = p.stages[i - 1] || p.stages[i + 1];
    confirmDlg(`Delete stage “${esc(v)}”?${leads.length ? ` Its ${leads.length} lead${leads.length > 1 ? 's' : ''} will move to “${esc(to[1])}”.` : ''}`, () => { leads.forEach(l => { l.stage = to[0]; l.stageAt = iso(new Date()); }); p.stages.splice(i, 1); runLog('settings', `Pipeline "${p.name}": stage "${v}" deleted by ${me()}`); });
  },
  pipeReset: () => confirmDlg('Restore the default Solar, HVAC, Roofing and Marketing pipelines? Custom pipelines and stages are removed; their leads go back to their service pipeline.', () => { db.leads.forEach(l => { if (l.pipeline && !['solar', 'hvac', 'roofing', 'marketing'].includes(l.pipeline)) l.pipeline = ''; }); delete db.settings.pipelines; runLog('settings', `Pipelines restored to defaults by ${me()}`); }),
});
Object.assign(INPUT, {
  pipeName: el => { const p = pipesEditable()[+el.dataset.p]; p.name = el.value.trim() || p.name; save(); },
  pipeDiv: el => { pipesEditable()[+el.dataset.p].division = el.value; save(); },
  stageName: el => { const p = pipesEditable()[+el.dataset.p]; p.stages[+el.dataset.s][1] = el.value.trim() || p.stages[+el.dataset.s][1]; save(); },
});

/* ═════════════ PROJECT: SCOPE, ADDERS & MATERIALS ═════════════ */
const ITEM_GROUPS = [['equipment', 'Equipment'], ['adders', 'Adders'], ['materials', 'Materials'], ['services', 'Labor & services']];
function itemGroup(it) {
  if (it.group) return it.group;
  const p = (it.pbId && db.pricebook.find(x => x.id === it.pbId)) || db.pricebook.find(x => x.name === it.name);
  const cat = it.cat || (p && p.category) || '', unit = it.unit || (p && p.unit) || '';
  if (/adder/i.test(cat)) return 'adders';
  if ((p && p.manufacturer) || /unit|handler|cassette|console|duct|condenser/i.test(cat) || /heat pump|inverter|battery|module|panels?\b|system/i.test(it.name)) return 'equipment';
  if (/job|visit|hour|day/i.test(unit) || /labor|install|service|maintenance|permit|engineering|design|inspection|cleaning|tune|repair|tear.?off|removal/i.test(it.name)) return 'services';
  return 'materials';
}
function scopeTable(j, items, group, editable) {
  const money_ = canMoney();
  const rows = items.map(({ it, i }) => `<tr><td>${esc(it.name)}${it.note ? `<div class="small muted">${esc(it.note)}</div>` : ''}</td><td class="right" style="width:90px">${editable ? `<input class="inp" style="padding:4px 6px;text-align:right" type="number" step="any" data-li="job:${j.id}" data-i="${i}" data-f="qty" value="${num(it.qty)}">` : num(it.qty)}</td><td class="small muted">${esc(it.unit || '')}</td><td class="right" style="width:120px">${editable ? `<input class="inp" style="padding:4px 6px;text-align:right" type="number" step="any" data-li="job:${j.id}" data-i="${i}" data-f="price" value="${num(it.price)}">` : money2(it.price)}</td><td class="right b">${money2(num(it.qty) * num(it.price))}</td>${money_ ? `<td class="right">${money2(it.cost)}</td><td class="right">${money2(num(it.qty) * num(it.cost))}</td><td class="right ${num(it.price) && num(it.price) - num(it.cost) < 0 ? 'down' : 'up'}">${num(it.price) ? pct((num(it.price) - num(it.cost)) / num(it.price)) : '—'}</td>` : ''}${editable ? `<td><button class="btn ghost sm danger" data-act="liDel" data-ctx="job:${j.id}" data-i="${i}">✕</button></td>` : ''}</tr>`).join('');
  const price = sumBy(items, x => num(x.it.qty) * num(x.it.price)), cost = sumBy(items, x => num(x.it.qty) * num(x.it.cost));
  return `<div class="card mb"><div class="card-h"><h3>${ITEM_GROUPS.find(g => g[0] === group)[1]} <span class="muted small">${items.length}</span></h3>${editable ? `<button class="btn sm" data-act="scopeAdd" data-id="${j.id}" data-g="${group}">＋ From price book</button>` : ''}</div><div class="table-wrap"><table><thead><tr><th>Item</th><th class="right">Qty</th><th>Unit</th><th class="right">Unit price</th><th class="right">Total</th>${money_ ? '<th class="right">Unit cost</th><th class="right">Total cost</th><th class="right">Margin</th>' : ''}${editable ? '<th></th>' : ''}</tr></thead><tbody>${rows || `<tr><td colspan="9" class="muted small">None yet.</td></tr>`}</tbody>${items.length ? `<tfoot><tr><td colspan="4" class="b">Subtotal</td><td class="right b">${money2(price)}</td>${money_ ? `<td></td><td class="right b">${money2(cost)}</td><td class="right b">${price ? pct((price - cost) / price) : '—'}</td>` : ''}${editable ? '<td></td>' : ''}</tr></tfoot>` : ''}</table></div></div>`;
}
function projScope(j) {
  projInit(j);
  const editable = !(j.fin && j.fin.budget) || canApprove();
  const all = (j.items || []).map((it, i) => ({ it, i, g: itemGroup(it) }));
  const by = g => all.filter(x => x.g === g);
  const F = canMoney() ? finOf(j) : null;
  const planned = by('materials').map(x => x.it), used = j.materials || [];
  const names = [...new Set([...planned.map(p => p.name), ...used.map(u => u.name)])];
  const eqPlanned = by('equipment').map(x => x.it), eqInstalled = j.installedEquip || [];
  const pos = (db.pos || []).filter(p => p.projectId === j.id), lines = billLines(j);
  const cos = j.fin.changeOrders;
  return `${j.fin.budget && !canApprove() ? '<div class="auth-msg mb small">The original budget is locked — scope changes go through a change order (Financials tab).</div>' : ''}
  <div class="grid g4 mb">${kpi('Scope (contract)', money(subtotal(j.items)), `${(j.items || []).length} lines`)}${kpi('Adders', money(sumBy(by('adders'), x => num(x.it.qty) * num(x.it.price))), `${by('adders').length} adders`)}${kpi('Approved change orders', money(sumBy(cos.filter(c => c.status === 'approved'), c => c.price)), `${cos.length} total`)}${F ? kpi('Projected margin', pct2(F.pct), money(F.gross)) : kpi('Materials used (field)', used.length, 'logged by the crew')}</div>
  ${ITEM_GROUPS.map(([g]) => scopeTable(j, by(g), g, editable)).join('')}
  ${cos.length ? `<div class="card mb"><div class="card-h"><h3>Change orders</h3></div><div class="card-b">${cos.map(c => `<div class="list-item small"><div style="flex:1"><b>${esc(c.number)}</b> · ${esc(c.desc)}</div><b>${money2(c.price)}</b><span class="pill ${c.status === 'approved' ? 'ok' : c.status === 'rejected' ? 'bad' : 'warn'}">${c.status}</span></div>`).join('')}</div></div>` : ''}
  <div class="grid g2 mb">
    <div class="card"><div class="card-h"><h3>Materials: planned vs used in the field</h3><a class="btn sm" href="#/wo/${j.id}">Work order</a></div><div class="table-wrap"><table><thead><tr><th>Material</th><th class="right">Planned</th><th class="right">Used</th><th class="right">Difference</th></tr></thead><tbody>${names.map(n => { const pq = sumBy(planned.filter(p => p.name === n), p => p.qty), uq = sumBy(used.filter(u => u.name === n), u => u.qty); return `<tr><td>${esc(n)}</td><td class="right">${pq || '—'}</td><td class="right">${uq || '—'}</td><td class="right ${uq > pq ? 'down b' : ''}">${uq - pq > 0 ? '+' : ''}${uq - pq}</td></tr>`; }).join('') || '<tr><td colspan="4" class="muted small">No materials planned or logged yet.</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h3>Equipment: planned vs installed</h3></div><div class="card-b">${eqPlanned.map(e => `<div class="list-item small"><span class="pill">Planned</span><div style="flex:1">${esc(e.name)} × ${num(e.qty)}</div></div>`).join('')}${eqInstalled.map(e => `<div class="list-item small"><span class="pill ok">Installed</span><div style="flex:1">${esc(e.type)} · ${esc([e.brand, e.model].filter(Boolean).join(' '))}</div><span class="small">S/N ${esc(e.serial || '—')}</span></div>`).join('') || (eqPlanned.length ? '' : '<span class="muted small">No equipment yet.</span>')}</div></div>
  </div>
  ${canMoney() ? `<div class="card"><div class="card-h"><h3>Purchasing for this project</h3><a class="btn sm" href="#/purchasing">Purchasing</a></div><div class="card-b">${pos.map(p => `<div class="list-item small"><span class="pill ${p.receivedAt ? 'ok' : p.status === 'approved' ? 'info' : 'warn'}">${p.receivedAt ? 'Received' : p.status}</span><div style="flex:1">${esc(p.number)} · ${esc(p.vendor)} · ${esc(p.category)}${p.expected ? ` · expected ${fDate(parseLocal(p.expected))}` : ''}</div><b>${money2(p.amount)}</b></div>`).join('')}${lines.map(l => `<div class="list-item small"><span class="pill">Bill</span><div style="flex:1">${esc(l.bill.vendor)} ${esc(l.bill.number || '')} · ${esc(l.category)}</div><b>${money2(l.amount)}</b></div>`).join('') || (pos.length ? '' : '<span class="muted small">No purchase orders or vendor bills yet.</span>')}</div></div>` : ''}`;
}

/* ═════════════ PROJECT SHEET (everything on one printable page) ═════════════ */
ROUTES.sheet = id => {
  const j = db.jobs.find(x => x.id === id); if (!j) return '<div class="empty">Project not found</div>';
  projInit(j);
  const c = cust(j.customerId), s = db.settings, money_ = canMoney(), F = money_ ? finOf(j) : null, est = j.estimateId && byId('estimates', j.estimateId);
  const lead = db.leads.find(l => l.customerId === j.customerId && (l.estimateId === j.estimateId || l.division === j.division));
  const sec = (t, b) => b ? `<section class="sheet-sec"><h3>${t}</h3>${b}</section>` : '';
  const kv = pairs => `<div class="sheet-kv">${pairs.filter(p => p[1] !== undefined && p[1] !== null && p[1] !== '').map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
  const all = (j.items || []).map(it => ({ it, g: itemGroup(it) }));
  const itemsT = g => { const l = all.filter(x => x.g === g); return l.length ? `<table><thead><tr><th>${ITEM_GROUPS.find(x => x[0] === g)[1]}</th><th class="right">Qty</th><th class="right">Unit price</th><th class="right">Total</th>${money_ ? '<th class="right">Cost</th>' : ''}</tr></thead><tbody>${l.map(({ it }) => `<tr><td>${esc(it.name)}</td><td class="right">${num(it.qty)} ${esc(it.unit || '')}</td><td class="right">${money2(it.price)}</td><td class="right">${money2(num(it.qty) * num(it.price))}</td>${money_ ? `<td class="right">${money2(num(it.qty) * num(it.cost))}</td>` : ''}</tr>`).join('')}</tbody></table>` : ''; };
  const specs = SPEC_FIELDS[j.division] || [];
  const invs = projInvoices(j), permits = db.permits.filter(p => p.jobId === j.id), ws = (db.warranties || []).filter(w => w.jobId === j.id), tks = (db.tickets || []).filter(t => t.jobId === j.id || t.customerId === j.customerId);
  const crew = (j.techIds || []).map(t => (tech(t) || {}).name).filter(Boolean).join(', ');
  const st = photoStatus(j);
  return `<div class="no-print row mb" style="justify-content:space-between"><a href="#/job/${j.id}">← Back to project</a><button class="btn primary" onclick="window.print()">🖨 Print / Save as PDF</button></div>
  <div class="sheet">
    <div class="sheet-top"><div><div class="b" style="font-size:18px">${esc(s.company || 'Tasquill')}</div><div class="small muted">${esc([s.address, s.phone, s.email, s.license].filter(Boolean).join(' · '))}</div></div><div style="text-align:right"><div class="b" style="font-size:18px">${j.number}</div><div class="small muted">Project sheet · ${new Date().toLocaleString('en-US')}</div></div></div>
    <h2 style="margin:10px 0 2px">${esc(j.title)}</h2><div class="small muted">${DIV[j.division] ? DIV[j.division].name : ''} · ${JOB_ST[j.status] ? JOB_ST[j.status][0] : j.status} · stage: ${esc(stageLabel(j))}${j.ops.closed ? ' · closed' : ''}</div>
    ${sec('Customer & property', kv([['Customer', esc(c.name)], ['Phone', esc(c.phone)], ['Email', esc(c.email)], ['Address', esc(projAddress(j))], ['Language', esc(c.lang || '')], ['Lead source', esc(srcEN((lead && lead.source) || c.source || ''))], ['Access notes', esc(((c.properties || []).find(p => p.id === j.propertyId) || {}).access || (c.property || {}).access || '')]]))}
    ${sec('Project', kv([['Owner', esc(ownerName(j))], ['Crew', esc(crew)], ['Scheduled', j.start ? `${fDay(j.start)} ${fTime(j.start)} · ${num(j.duration)} h` : 'Not scheduled'], ['Expected install', j.expectedInstall ? fDate(parseLocal(j.expectedInstall)) : ''], ['Completed', j.completedAt ? fDate(j.completedAt) : ''], ['Signed estimate', est ? `${est.number}${est.signedBy ? ' · signed by ' + esc(est.signedBy) + ' ' + fDate(est.signedAt) : ''}` : ''], ['Sales status', esc(salesStatusOf(j)[0])], ['Finance status', money_ ? esc(finStatus(j)[0]) : ''], ['Next action', esc(j.nextAction || '')], ['Blockers', blockersOf(j).map(b => esc(b.reason)).join('; ')]]))}
    ${sec('Financing', kv([['Mode', esc((FIN_MODES.find(m => m[0] === j.financing.mode) || ['', ''])[1])], ['Who pays us', esc(j.financing.payer)], ['Documents that release payment', esc(j.financing.release)]]))}
    ${sec('Technical specs', specs.some(([k]) => j.specs[k]) ? kv(specs.map(([k, l]) => [l, esc(j.specs[k] || '')])) : '')}
    ${sec('Scope, adders & materials', all.length ? ITEM_GROUPS.map(([g]) => itemsT(g)).join('') + `<div class="sheet-total">Scope subtotal ${money2(subtotal(j.items))}${num(s.taxRate) ? ` · tax ${money2(taxOf(j.items))}` : ''} · total ${money2(totalOf(j.items))}</div>` : '<p class="small muted">No line items.</p>')}
    ${sec('Change orders', j.fin.changeOrders.length ? `<table><tbody>${j.fin.changeOrders.map(co => `<tr><td>${esc(co.number)} · ${esc(co.desc)}</td><td>${co.status}${co.approvedBy ? ' · ' + esc(co.approvedBy) : ''}</td><td class="right">${money2(co.price)}</td>${money_ ? `<td class="right">cost ${money2(co.cost)}</td>` : ''}</tr>`).join('')}</tbody></table>` : '')}
    ${sec('Materials used in the field', (j.materials || []).length ? `<table><tbody>${j.materials.map(m => `<tr><td>${esc(m.name)}${m.serial ? ' · S/N ' + esc(m.serial) : ''}</td><td class="right">${num(m.qty)} ${esc(m.unit || '')}</td><td>${esc(m.by || '')} · ${fDate(m.ts)}</td></tr>`).join('')}</tbody></table>` : '')}
    ${sec('Installed equipment', (j.installedEquip || []).length ? `<table><tbody>${j.installedEquip.map(e => `<tr><td>${esc(e.type)}</td><td>${esc([e.brand, e.model].filter(Boolean).join(' '))}</td><td>S/N ${esc(e.serial || '—')}</td></tr>`).join('')}</tbody></table>` : '')}
    ${money_ ? sec('Costs & profitability', kv([['Contract value', money2(F.revenue)], ['Actual cost', money2(F.actual)], ['Pending commitments', money2(F.committed)], ['Remaining estimate', money2(F.remaining)], ['Projected final cost', money2(F.projected)], ['Projected gross profit', `${money2(F.gross)} · ${pct2(F.pct)}`], ['After overhead', money2(overheadOf(j, F).after)]]) + (COST_CATS.some(ct => num(F.byCat[ct])) ? `<table><thead><tr><th>Cost by category</th><th class="right">Actual</th><th class="right">Committed</th></tr></thead><tbody>${COST_CATS.filter(ct => num(F.byCat[ct]) || num(F.byCat['__c_' + ct])).map(ct => `<tr><td>${ct}</td><td class="right">${money2(F.byCat[ct])}</td><td class="right">${money2(F.byCat['__c_' + ct])}</td></tr>`).join('')}</tbody></table>` : '')) : ''}
    ${money_ ? sec('Invoices & payments', invs.length ? `<table><thead><tr><th>Invoice</th><th>Status</th><th>Due</th><th class="right">Amount</th><th class="right">Paid</th><th class="right">Balance</th></tr></thead><tbody>${invs.map(i => `<tr><td>${i.number}${i.kind === 'deposit' ? ' (deposit)' : ''}</td><td>${INV_ST[invStatus(i)] ? INV_ST[invStatus(i)][0] : ''}${i.disputed ? ' · disputed' : ''}</td><td>${fDate(parseLocal(i.due))}</td><td class="right">${money2(invTotal(i))}</td><td class="right">${money2(invPaid(i))}</td><td class="right">${money2(invBal(i))}</td></tr>`).join('')}</tbody></table>` : '<p class="small muted">No invoices yet.</p>') : ''}
    ${sec('Permits & inspections', permits.length ? `<table><tbody>${permits.map(p => `<tr><td>${esc(p.type)}</td><td>${esc(p.jurisdiction || '')}</td><td>#${esc(p.number || '—')}</td><td>${PERMIT_ST[p.status] ? PERMIT_ST[p.status][0] : p.status}${p.submitted ? ' · submitted ' + fDate(parseLocal(p.submitted)) : ''}</td></tr>`).join('')}</tbody></table>` : '')}
    ${sec('Photos & sign-off', kv([['Required photos', `${st.requiredDone}/${st.required}${st.missing.length ? ` · ${st.missing.length} missing` : ' ✓'}`], ['Customer sign-off', j.signoff ? `${esc(j.signoff.name)} · ${fDate(j.signoff.at)}` : 'Not signed'], ['Hours logged', `${sumBy(j.fin.labor, l => l.hours)} h`]]))}
    ${sec('Warranties', ws.length ? `<table><tbody>${ws.map(w => `<tr><td>${esc(w.type)}</td><td>${esc(w.provider)}</td><td>${fDate(parseLocal(w.start))} → ${fDate(parseLocal(w.end))}</td><td>${w.needsRegistration ? (w.registered ? 'registered ' + esc(w.regNumber || '') : 'registration pending') : ''}</td></tr>`).join('')}</tbody></table>` : '')}
    ${sec('Service tickets', tks.length ? `<table><tbody>${tks.map(t => `<tr><td>${t.number} · ${esc(t.title)}</td><td>${TK_ST[t.status] ? TK_ST[t.status][0] : t.status}</td><td>${fDate(t.createdAt)}</td></tr>`).join('')}</tbody></table>` : '')}
    ${sec('Field problems', (j.issues || []).length ? `<table><tbody>${j.issues.map(i => `<tr><td>${esc(i.text)}</td><td>${i.resolvedAt ? 'resolved' : i.stops ? 'stops work' : 'open'}</td><td>${esc(i.by)} · ${fDate(i.ts)}</td></tr>`).join('')}</tbody></table>` : '')}
    ${sec('Notes & instructions', j.notes ? `<p style="white-space:pre-wrap">${esc(j.notes)}</p>` : '')}
    ${sec('Recent history', (j.history || []).length ? `<table><tbody>${j.history.slice(0, 25).map(h => `<tr><td style="width:140px">${new Date(h.ts).toLocaleDateString('en-US')}</td><td>${esc(h.text)}</td><td>${esc(h.by || '')}</td></tr>`).join('')}</tbody></table>` : '')}
  </div>`;
};

Object.assign(ACT, { scopeAdd: el => { const j = byId('jobs', el.dataset.id); bookPicker(j.division, it => { it.group = el.dataset.g; j.items.push(it); projInit(j); hist(j, `Scope: added ${it.name}`); }, el.dataset.g); } });


/* ═════════════ WORKFLOWS v2 — HubSpot-style: enrollment, filters, delays, branches, goals ═════════════ */
// Cada registro que cumple el disparador se "inscribe" (coll enrollments) y avanza paso a paso:
// acciones, esperas (delay), ramas Sí/No (if/then) y una meta que lo saca del workflow al cumplirse.
const REC_COLL = { lead: 'leads', job: 'jobs', estimate: 'estimates', invoice: 'invoices', customer: 'customers', plan: 'plans', ticket: 'tickets' };
const recOf = (kind, id) => (db[REC_COLL[kind]] || []).find(x => x.id === id);
const recLabel = (kind, r) => r ? `${r.number ? r.number + ' · ' : ''}${r.title || r.name || ''}${kind !== 'customer' && r.customerId ? ' — ' + cust(r.customerId).name : ''}` : '(deleted)';
Object.assign(WF_TRIGGERS, {
  'criteria.lead': { label: 'A lead meets the criteria', kind: 'lead', group: 'When a record meets criteria', timer: true, criteria: true },
  'criteria.job': { label: 'A project meets the criteria', kind: 'job', group: 'When a record meets criteria', timer: true, criteria: true },
  'criteria.estimate': { label: 'An estimate meets the criteria', kind: 'estimate', group: 'When a record meets criteria', timer: true, criteria: true },
  'criteria.invoice': { label: 'An invoice meets the criteria', kind: 'invoice', group: 'When a record meets criteria', timer: true, criteria: true },
  'criteria.customer': { label: 'A customer meets the criteria', kind: 'customer', group: 'When a record meets criteria', timer: true, criteria: true },
});
Object.assign(WF_ACTIONS, { set_field: 'Update a field', rotate_owner: 'Rotate owner (round robin)', create_lead: 'Create a deal / lead in a pipeline', notify: 'Internal notification', webhook: 'Send a webhook' });
const techOptsW = () => db.techs.map(t => [t.id, t.name]);
// Campos que se pueden usar en filtros, ramas y metas.
const WF_FIELDS = {
  lead: [['stage', 'Stage', 'select', () => STAGES], ['pipeline', 'Pipeline', 'select', () => Object.entries(PIPELINES).map(([k, v]) => [k, v.name])], ['division', 'Service', 'select', divOptions], ['source', 'Lead source', 'select', () => SOURCES.map(x => [x, x])], ['value', 'Estimated value ($)', 'number'], ['owner', 'Owner', 'select', techOptsW], ['daysInStage', 'Days in current stage', 'number'], ['daysOld', 'Days since created', 'number']],
  job: [['status', 'Status', 'select', () => Object.entries(JOB_ST).map(([k, v]) => [k, v[0]])], ['division', 'Service', 'select', divOptions], ['opsStage', 'Operations stage', 'text'], ['value', 'Contract value ($)', 'number'], ['balance', 'Balance due ($)', 'number'], ['blocked', 'Is blocked', 'bool'], ['owner', 'Owner', 'text'], ['daysOld', 'Days since created', 'number']],
  estimate: [['status', 'Status', 'select', () => Object.entries(EST_ST).map(([k, v]) => [k, v[0]])], ['division', 'Service', 'select', divOptions], ['value', 'Amount ($)', 'number'], ['daysSinceSent', 'Days since sent', 'number']],
  invoice: [['status', 'Status', 'select', () => Object.entries(INV_ST).map(([k, v]) => [k, v[0]])], ['division', 'Service', 'select', divOptions], ['balance', 'Balance ($)', 'number'], ['daysOverdue', 'Days overdue', 'number'], ['disputed', 'Disputed', 'bool']],
  customer: [['source', 'Source', 'select', () => SOURCES.map(x => [x, x])], ['city', 'City', 'text'], ['tags', 'Tags', 'text'], ['lang', 'Language', 'text'], ['smsOk', 'SMS allowed', 'bool'], ['emailOk', 'Email allowed', 'bool'], ['ltv', 'Lifetime paid ($)', 'number']],
  plan: [['status', 'Status', 'text'], ['price', 'Price ($)', 'number']],
};
const WF_CUST_FIELDS = [['customer.tags', 'Customer tags', 'text'], ['customer.city', 'Customer city', 'text'], ['customer.lang', 'Customer language', 'text'], ['customer.smsOk', 'Customer allows SMS', 'bool']];
const wfFieldsFor = kind => [...(WF_FIELDS[kind] || []), ...(kind !== 'customer' ? WF_CUST_FIELDS : [])];
function wfFieldValue(kind, r, key) {
  if (key.startsWith('customer.')) return wfFieldValue('customer', kind === 'customer' ? r : cust(r.customerId), key.slice(9));
  const d = x => x ? Math.floor((Date.now() - new Date(x)) / DAY) : 0;
  switch (key) {
    case 'value': return kind === 'job' ? subtotal(r.items) : wfInfo(kind, r).value;
    case 'balance': return kind === 'invoice' ? invBal(r) : kind === 'job' ? (canMoney() ? finOf(r).ar : 0) : 0;
    case 'daysInStage': return d(r.stageAt || r.createdAt);
    case 'daysOld': return d(r.createdAt);
    case 'daysSinceSent': return r.sentAt ? d(r.sentAt) : -1;
    case 'daysOverdue': return invStatus(r) === 'overdue' ? Math.floor((Date.now() - parseLocal(r.due, '00:00')) / DAY) : 0;
    case 'status': return kind === 'invoice' ? invStatus(r) : r.status;
    case 'opsStage': return r.ops ? stageLabel(r) : '';
    case 'blocked': return kind === 'job' ? blockersOf(r).length > 0 : false;
    case 'owner': return kind === 'job' ? ownerName(r) : r.owner || '';
    case 'pipeline': return leadPipe(r);
    case 'source': return srcEN(r.source || '');
    case 'tags': return (r.tags || []).join(', ');
    case 'smsOk': return !(r.consent && r.consent.sms === false);
    case 'emailOk': return !(r.consent && r.consent.email === false);
    case 'ltv': return custLTV(r.id);
    default: return r[key];
  }
}
const WF_OPS = { is: 'is', is_not: 'is not', gt: 'is greater than', lt: 'is less than', contains: 'contains', empty: 'is empty', not_empty: 'is not empty', is_true: 'is true', is_false: 'is false' };
function wfCond(kind, r, c) {
  const v = wfFieldValue(kind, r, c.field), x = c.value;
  switch (c.op) {
    case 'is': return String(v ?? '').toLowerCase() === String(x ?? '').toLowerCase();
    case 'is_not': return String(v ?? '').toLowerCase() !== String(x ?? '').toLowerCase();
    case 'gt': return num(v) > num(x);
    case 'lt': return num(v) < num(x);
    case 'contains': return String(v ?? '').toLowerCase().includes(String(x ?? '').toLowerCase());
    case 'empty': return v == null || v === '' || (Array.isArray(v) && !v.length);
    case 'not_empty': return !(v == null || v === '' || (Array.isArray(v) && !v.length));
    case 'is_true': return !!v;
    case 'is_false': return !v;
    default: return true;
  }
}
// Grupos: OR entre grupos, AND dentro de cada grupo (igual que HubSpot). Sin grupos = siempre.
const wfGroupsOk = (groups, kind, r) => !groups || !groups.length || groups.some(g => !g.length || g.every(c => wfCond(kind, r, c)));
const wfFiltersOk = (wf, kind, r) => !!r && wfGroupsOk(wf.filters, kind, r);
function wfSteps(wf) { if (!wf.steps) wf.steps = (wf.actions || []).map(a => ({ id: uid(), type: 'action', action: a })); return wf.steps; }
// Ruta de un paso: [i, 'yes'|'no', j, ...]
function wfLists(steps, path) { const L = [steps]; for (let k = 1; 2 * k - 1 < path.length; k++) { const st = L[k - 1][path[2 * k - 2]]; L.push(((st && st.branch) || {})[path[2 * k - 1]] || []); } return L; }
function wfStepAt(steps, path) { const L = wfLists(steps, path); return L[L.length - 1][path[path.length - 1]]; }
function wfNext(steps, path) { const L = wfLists(steps, path), d = L.length - 1, idx = path[path.length - 1] + 1; if (idx < L[d].length) return [...path.slice(0, -1), idx]; if (d === 0) return null; return wfNext(steps, path.slice(0, -2)); }
const wfEnter = (steps, path, key) => { const st = wfStepAt(steps, path); return st.branch && (st.branch[key] || []).length ? [...path, key, 0] : wfNext(steps, path); };
function wfDelayUntil(dl) {
  const ms = { minutes: 6e4, hours: 36e5, days: DAY, weeks: 7 * DAY }[dl.unit || 'days'] || DAY;
  let t = new Date(Date.now() + num(dl.amount) * ms);
  if (dl.weekday !== undefined && dl.weekday !== '') { while (t.getDay() !== +dl.weekday) t = addDays(t, 1); }
  if (dl.time) { const [h, m] = dl.time.split(':').map(Number); const t2 = new Date(t); t2.setHours(h || 0, m || 0, 0, 0); if (t2 < t && (dl.weekday === undefined || dl.weekday === '')) t = addDays(t2, 1); else t = t2; }
  return t;
}
const wfDelayText = dl => `Wait ${num(dl.amount)} ${dl.unit || 'days'}${dl.weekday !== undefined && dl.weekday !== '' ? ', then until the next ' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][+dl.weekday] : ''}${dl.time ? ' at ' + dl.time : ''}`;
function enLog(en, text) { (en.log = en.log || []).push({ ts: iso(new Date()), text }); if (en.log.length > 60) en.log = en.log.slice(-60); en.updatedAt = iso(new Date()); }
// Inscribe un registro. Respeta la re-inscripción (si está apagada, un registro entra una sola vez).
function wfEnroll(wf, kind, rec, key) {
  db.enrollments = db.enrollments || [];
  if (!wf.reenroll && db.enrollments.some(e => e.wfId === wf.id && e.recId === rec.id)) return false;
  if (db.enrollments.some(e => e.wfId === wf.id && e.recId === rec.id && ['active', 'waiting'].includes(e.status))) return false;
  const steps = wfSteps(wf);
  const en = { id: 'en' + uid(), wfId: wf.id, wfName: wf.name, kind, recId: rec.id, recLabel: recLabel(kind, rec), status: 'active', path: steps.length ? [0] : null, enrolledAt: iso(new Date()), log: [] };
  enLog(en, `Enrolled (${(WF_TRIGGERS[wf.trigger.type] || {}).label || wf.trigger.type})`);
  db.enrollments.unshift(en);
  wf.runs = (wf.runs || 0) + 1; wf.lastRun = iso(new Date());
  runLog('workflow', `⚡ ${wf.name} — enrolled ${en.recLabel}`, { key });
  wfAdvance(en);
  return true;
}
// Avanza una inscripción hasta un delay, el final o la meta.
function wfAdvance(en) {
  const wf = (db.workflows || []).find(w => w.id === en.wfId);
  if (!wf) { en.status = 'error'; enLog(en, 'Workflow deleted'); return; }
  const steps = wfSteps(wf);
  for (let n = 0; n < 60; n++) {
    const rec = recOf(en.kind, en.recId);
    if (!rec) { en.status = 'error'; enLog(en, 'Record no longer exists'); return; }
    if (wf.goal && wf.goal.length && wfGroupsOk(wf.goal, en.kind, rec)) { en.status = 'goal'; en.path = null; enLog(en, '🎯 Goal met — unenrolled'); return; }
    if (!en.path) { en.status = 'done'; enLog(en, 'Completed'); return; }
    const st = wfStepAt(steps, en.path);
    if (!st) { en.status = 'done'; en.path = null; enLog(en, 'Completed'); return; }
    const pk = en.path.join('.');
    if (st.type === 'delay') {
      if (en.waitKey !== pk) { en.waitKey = pk; en.waitUntil = iso(wfDelayUntil(st.delay || {})); en.status = 'waiting'; enLog(en, `${wfDelayText(st.delay || {})} → ${new Date(en.waitUntil).toLocaleString('en-US')}`); return; }
      if (Date.now() < new Date(en.waitUntil).getTime()) { en.status = 'waiting'; return; }
      en.waitKey = null; en.waitUntil = null; en.status = 'active'; en.path = wfNext(steps, en.path); continue;
    }
    if (st.type === 'branch') { const yes = wfGroupsOk((st.branch || {}).groups, en.kind, rec); enLog(en, `If/then “${st.branch.label || 'branch'}” → ${yes ? 'YES' : 'NO'}`); en.path = wfEnter(steps, en.path, yes ? 'yes' : 'no'); continue; }
    try { wfAction2(st.action || {}, wf, en.kind, rec); enLog(en, '✓ ' + wfActionText(st.action || {})); }
    catch (e) { enLog(en, '✕ ' + wfActionText(st.action || {}) + ': ' + e.message); }
    en.path = wfNext(steps, en.path);
  }
  enLog(en, 'Stopped: too many steps in one run');
}
function wfAction2(a, wf, kind, rec) {
  const c = wfInfo(kind, rec).c;
  if (a.type === 'set_field') {
    const t = a.field || ''; const [k, f] = t.split('.');
    const target = k === 'customer' ? c : rec;
    if (!target || (k !== 'customer' && k !== kind)) return;
    let v = a.value;
    if (f === 'next' || f === 'nextDue') v = ymd(addDays(new Date(), num(a.value)));
    if (f === 'value') v = num(a.value);
    if (f === 'stage' && kind === 'lead') { if (rec.stage !== v) { rec.stage = v; rec.stageAt = iso(new Date()); emit('lead.stage', 'lead', rec, { to: v }); } return; }
    if (f === 'tag') { target.tags = target.tags || []; if (!target.tags.includes(v)) target.tags.push(v); return; }
    target[f] = v; if (kind === 'job' && target === rec) { projInit(rec); hist(rec, `Workflow “${wf.name}” set ${f} = ${v}`); }
    return;
  }
  if (a.type === 'rotate_owner') {
    const people = (a.people || []).filter(id => tech(id)); if (!people.length) return;
    wf.rr = ((wf.rr || 0) + 1) % people.length; const who = people[wf.rr];
    if (kind === 'job') { rec.owner = tech(who).name; projInit(rec); hist(rec, `Owner set to ${tech(who).name} (workflow round robin)`); } else rec.owner = who;
    return;
  }
  if (a.type === 'create_lead') {
    const P = PIPELINES[a.pipeline] || PIPELINES.solar;
    const l = { id: uid(), customerId: c.id, title: wfFill(a.title || '{{title}}', kind, rec), division: P.division || rec.division || 'solar', pipeline: P.marketing ? '' : (a.pipeline || ''), stage: a.stage || P.entry, stageAt: iso(new Date()), value: num(a.value), source: srcEN(rec.source || c.source || 'Repeat customer'), createdAt: iso(new Date()), next: ymd(addDays(new Date(), 1)), notes: `Created by workflow “${wf.name}”` };
    db.leads.unshift(l); emit('lead.created', 'lead', l); return;
  }
  if (a.type === 'notify') {
    const text = wfFill(a.text, kind, rec); toast('⚡ ' + text);
    (db.alerts = db.alerts || []).push({ id: uid(), kind: 'wf.notice', sev: 'info', ts: iso(new Date()), title: text, text: `Workflow “${wf.name}”${a.to ? ' · for ' + ((tech(a.to) || {}).name || '') : ''}`, link: { kind: kind === 'lead' ? 'lead' : kind === 'job' ? 'job' : kind === 'invoice' ? 'invoice' : 'lead', id: rec.id }, readBy: [] });
    if (a.to) db.tasks.unshift({ id: uid(), title: text, due: ymd(new Date()), assignee: a.to, done: false, customerId: c.id, link: { kind, id: rec.id }, wf: wf.name, createdAt: iso(new Date()) });
    return;
  }
  if (a.type === 'webhook') {
    if (!/^https:\/\//.test(a.url || '')) throw new Error('webhook URL must start with https://');
    const body = { workflow: wf.name, event: kind, record: { id: rec.id, number: rec.number || '', title: rec.title || rec.name || '', stage: rec.stage || rec.status || '', division: rec.division || '', value: wfInfo(kind, rec).value }, customer: { name: c.name, phone: c.phone, email: c.email, city: c.city }, sentAt: iso(new Date()) };
    if (!db.settings.outboundLive) { runLog('wf.webhook', `${wf.name}: webhook to ${a.url} prepared (test mode — not sent)`, { status: 'test' }); return; }
    const r = runLog('wf.webhook', `${wf.name}: webhook to ${a.url}`, { system: 'Webhook' });
    fetch(a.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => { if (!x.ok) throw new Error('HTTP ' + x.status); }).catch(e => { r.status = 'error'; r.detail += ' · ' + e.message; save(); });
    return;
  }
  wfAction(a, wf, kind, rec);
}
// Disparador "cuando un registro cumple los criterios": revisado cada minuto.
function wfCriteriaScan() {
  let n = 0;
  for (const wf of db.workflows || []) {
    const T = WF_TRIGGERS[wf.trigger.type]; if (!wf.active || !T || !T.criteria) continue;
    if (!wf.filters || !wf.filters.some(g => g.length)) continue;
    const since = new Date(wf.activatedAt || wf.createdAt).getTime() - (wf.includeExisting ? 1e13 : 0);
    for (const r of db[REC_COLL[T.kind]] || []) {
      if (!wf.includeExisting && new Date(r.createdAt || 0).getTime() < since && !(r.stageAt && new Date(r.stageAt).getTime() >= since)) continue;
      if (!wfFiltersOk(wf, T.kind, r)) continue;
      if (wfEnroll(wf, T.kind, r, `wf:${wf.id}:criteria:${r.id}`)) n++;
    }
  }
  return n;
}
// Reanuda inscripciones cuyo delay venció (con candado en la nube para no duplicar).
let wfTicking = false;
async function wfTick() {
  if (wfTicking || !db || !db.enrollments) return; wfTicking = true; let n = 0;
  try {
    for (const en of db.enrollments.filter(e => e.status === 'waiting' && e.waitUntil && new Date(e.waitUntil).getTime() <= Date.now())) {
      if (cloud.on) { try { const { data: mine } = await cloud.sb.rpc('opsboss_lock', { p_key: `enr:${en.id}:${en.waitKey}:${en.waitUntil}` }); if (!mine) continue; } catch (e) { continue; } }
      wfAdvance(en); n++;
    }
  } finally { wfTicking = false; }
  if (n) { save(); if (!$('#modalRoot').children.length) remoteRender(); }
}
const EN_ST = { active: ['Active', 'brand'], waiting: ['Waiting', 'info'], done: ['Completed', 'ok'], goal: ['Goal met', 'ok'], unenrolled: ['Unenrolled', ''], error: ['Error', 'bad'] };
function wfStats(wf) { const E = (db.enrollments || []).filter(e => e.wfId === wf.id); const c = s => E.filter(e => e.status === s).length; return { total: E.length, active: c('active') + c('waiting'), done: c('done'), goal: c('goal') }; }

/* ── Editor (page) ── */
const wfDraftOf = id => { if (!state.wfDraft || state.wfDraft._for !== id) { const src = id === 'new' ? { name: '', active: false, trigger: { type: 'lead.created' }, cond: {}, filters: [], steps: [], goal: [], reenroll: false } : JSON.parse(JSON.stringify(byId('workflows', id) || {})); if (src.actions && !src.steps) src.steps = src.actions.map(a => ({ id: uid(), type: 'action', action: a })); src.filters = src.filters || []; src.goal = src.goal || []; src.steps = src.steps || []; state.wfDraft = { ...src, _for: id }; } return state.wfDraft; };
function setByPath(o, path, v) { const ks = path.split('.'); let x = o; for (let i = 0; i < ks.length - 1; i++) { const k = /^\d+$/.test(ks[i]) ? +ks[i] : ks[i]; if (x[k] === undefined) x[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; x = x[k]; } x[/^\d+$/.test(ks[ks.length - 1]) ? +ks[ks.length - 1] : ks[ks.length - 1]] = v; }
function getByPath(o, path) { return path.split('.').reduce((x, k) => x == null ? x : x[/^\d+$/.test(k) ? +k : k], o); }
const wsel = (path, opts, val, extra = '') => `<select class="inp" data-wf="${path}" ${extra}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const winp = (path, val, extra = '') => `<input class="inp" data-wf="${path}" value="${esc(val ?? '')}" ${extra}>`;
function wfGroupsUI(groups, kind, path, emptyText) {
  const fields = wfFieldsFor(kind);
  return `${groups.map((g, gi) => `${gi ? '<div class="small b muted" style="margin:6px 0">OR</div>' : ''}<div class="card mb" style="box-shadow:none;padding:10px">${g.map((c, ci) => { const F = fields.find(f => f[0] === c.field) || fields[0]; const noVal = ['empty', 'not_empty', 'is_true', 'is_false'].includes(c.op); const ops = F[2] === 'number' ? ['is', 'is_not', 'gt', 'lt', 'empty', 'not_empty'] : F[2] === 'bool' ? ['is_true', 'is_false'] : F[2] === 'select' ? ['is', 'is_not', 'empty', 'not_empty'] : ['is', 'is_not', 'contains', 'empty', 'not_empty']; return `${ci ? '<div class="small muted" style="margin:4px 0">AND</div>' : ''}<div class="row" style="gap:6px;flex-wrap:wrap">${wsel(`${path}.${gi}.${ci}.field`, fields.map(f => [f[0], f[1]]), c.field, 'style="width:auto;min-width:170px"')}${wsel(`${path}.${gi}.${ci}.op`, ops.map(o => [o, WF_OPS[o]]), c.op, 'style="width:auto"')}${noVal ? '' : F[2] === 'select' ? wsel(`${path}.${gi}.${ci}.value`, [['', '—'], ...F[3]()], c.value, 'style="width:auto;min-width:150px"') : winp(`${path}.${gi}.${ci}.value`, c.value, `style="width:150px" ${F[2] === 'number' ? 'type="number"' : ''}`)}<button class="btn ghost sm danger" data-wfx="cond-del" data-p="${path}.${gi}.${ci}">✕</button></div>`; }).join('')}<button class="btn sm ghost mt" data-wfx="cond-add" data-p="${path}.${gi}">＋ AND</button></div>`).join('')}
  <button class="btn sm" data-wfx="group-add" data-p="${path}">${groups.length ? '＋ OR group' : '＋ Add ' + emptyText}</button>`;
}
function wfActionUI(a, path, kind) {
  const p = (k, l, extra = '', type = 'text') => `<label class="f">${l}<input class="inp" type="${type}" data-wf="${path}.${k}" value="${esc(a[k] ?? '')}" ${extra}></label>`;
  let b = '';
  if (a.type === 'task') b = p('title', 'Task title', 'style="min-width:260px"') + p('days', 'Due in (days)', '', 'number') + `<label class="f">Assign to${wsel(path + '.tech', [['', '— Unassigned —'], ...techOptsW()], a.tech)}</label>`;
  if (a.type === 'message') b = `<label class="f">Channel${wsel(path + '.channel', [['sms', 'SMS'], ['email', 'Email']], a.channel)}</label><label class="f full">Message<textarea class="inp" data-wf="${path}.body">${esc(a.body || '')}</textarea></label>`;
  if (a.type === 'move_lead') b = `<label class="f">Stage${wsel(path + '.stage', ALL_STAGES, a.stage)}</label>`;
  if (a.type === 'assign_tech') b = `<label class="f">Technician${wsel(path + '.tech', [['', '—'], ...techOptsW()], a.tech)}</label>`;
  if (a.type === 'tag') b = p('tag', 'Tag');
  if (a.type === 'note') b = p('text', 'Activity note', 'style="min-width:300px"');
  if (a.type === 'notify') b = p('text', 'Notification text', 'style="min-width:300px"') + `<label class="f">Also create a task for${wsel(path + '.to', [['', '— Nobody —'], ...techOptsW()], a.to)}</label>`;
  if (a.type === 'set_field') { const opts = { lead: [['lead.stage', 'Lead stage'], ['lead.owner', 'Lead owner'], ['lead.next', 'Lead next follow-up (in N days)'], ['lead.value', 'Lead value ($)']], job: [['job.nextAction', 'Project next action'], ['job.nextDue', 'Project next action due (in N days)'], ['job.owner', 'Project owner']], estimate: [], invoice: [], customer: [], plan: [] }[kind] || []; const all = [...opts, ['customer.tag', 'Add customer tag'], ['customer.lang', 'Customer language']]; const f = a.field || all[0][0]; b = `<label class="f">Field${wsel(path + '.field', all, f)}</label>${f === 'lead.stage' ? `<label class="f">Value${wsel(path + '.value', ALL_STAGES, a.value)}</label>` : f === 'lead.owner' ? `<label class="f">Value${wsel(path + '.value', [['', '—'], ...techOptsW()], a.value)}</label>` : p('value', /next|Due/.test(f) ? 'Days from now' : 'Value')}`; }
  if (a.type === 'rotate_owner') b = `<div class="f full"><span>Rotate between</span><div class="row" style="flex-wrap:wrap;gap:10px">${db.techs.map(t => `<label class="check small"><input type="checkbox" data-wf-multi="${path}.people" value="${t.id}" ${(a.people || []).includes(t.id) ? 'checked' : ''}><span>${esc(t.name)}</span></label>`).join('')}</div></div>`;
  if (a.type === 'create_lead') b = `<label class="f">Pipeline${wsel(path + '.pipeline', Object.entries(PIPELINES).map(([k, v]) => [k, v.name]), a.pipeline)}</label><label class="f">Stage${wsel(path + '.stage', stageOptionsForPipe(a.pipeline || 'solar'), a.stage)}</label>` + p('title', 'Deal name', 'placeholder="e.g. Battery upsell — {{customer}}"') + p('value', 'Value ($)', '', 'number');
  if (a.type === 'webhook') b = p('url', 'HTTPS URL', 'style="min-width:320px" placeholder="https://hooks.zapier.com/…"') + '<div class="small muted full">Sends the record and customer contact as JSON (POST). Not sent while automatic messages are in test mode.</div>';
  if (a.type === 'invoice_job') b = '<div class="small muted full">Creates the invoice from the project (projects only).</div>';
  return `<div class="form" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))"><label class="f">Action${wsel(path + '.type', Object.entries(WF_ACTIONS), a.type)}</label>${b}</div>`;
}
function wfStepsUI(list, path, kind, depth = 0) {
  const ins = i => `<div class="wf-ins"><button class="btn sm ghost" data-wfx="ins" data-p="${path}" data-i="${i}">＋</button></div>`;
  return ins(0) + list.map((st, i) => {
    const sp = `${path}.${i}`;
    const headTxt = st.type === 'delay' ? '⏱ Delay' : st.type === 'branch' ? '◇ If / then branch' : '⚡ Action';
    let body = '';
    if (st.type === 'delay') { const d = st.delay || {}; body = `<div class="row" style="flex-wrap:wrap;gap:8px"><span class="small">Wait</span>${winp(sp + '.delay.amount', d.amount ?? 1, 'type="number" min="0" style="width:90px"')}${wsel(sp + '.delay.unit', [['minutes', 'minutes'], ['hours', 'hours'], ['days', 'days'], ['weeks', 'weeks']], d.unit || 'days', 'style="width:auto"')}<span class="small">then until</span>${wsel(sp + '.delay.weekday', [['', 'any day'], ['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'], ['5', 'Friday'], ['6', 'Saturday'], ['0', 'Sunday']], d.weekday ?? '', 'style="width:auto"')}<span class="small">at</span>${winp(sp + '.delay.time', d.time || '', 'type="time" style="width:auto"')}</div>`; }
    if (st.type === 'branch') { const br = st.branch || { groups: [], yes: [], no: [] }; body = `<label class="f">Branch name${winp(sp + '.branch.label', br.label || '', 'placeholder="e.g. Still not approved?"')}</label><div class="small b mt">Go to YES when…</div>${wfGroupsUI(br.groups || [], kind, sp + '.branch.groups', 'condition')}
      <div class="grid g2 mt" style="gap:10px"><div class="wf-branch yes"><div class="small b">✓ YES</div>${wfStepsUI(br.yes || [], sp + '.branch.yes', kind, depth + 1)}</div><div class="wf-branch no"><div class="small b">✕ NO</div>${wfStepsUI(br.no || [], sp + '.branch.no', kind, depth + 1)}</div></div>`; }
    if (st.type === 'action') body = wfActionUI(st.action || { type: 'task' }, sp + '.action', kind);
    return `<div class="card wf-step ${st.type}" style="box-shadow:none"><div class="card-h" style="padding:8px 12px"><b class="small">${i + 1}. ${headTxt}</b><div class="row" style="gap:4px"><button class="btn sm ghost" data-wfx="up" data-p="${path}" data-i="${i}" ${i ? '' : 'disabled'}>↑</button><button class="btn sm ghost" data-wfx="down" data-p="${path}" data-i="${i}" ${i < list.length - 1 ? '' : 'disabled'}>↓</button><button class="btn sm ghost danger" data-wfx="del" data-p="${path}" data-i="${i}">✕</button></div></div><div class="card-b">${body}</div></div>` + ins(i + 1);
  }).join('');
}
ROUTES.workflow = id => {
  const d = wfDraftOf(id), T = WF_TRIGGERS[d.trigger.type] || WF_TRIGGERS['lead.created'], kind = T.kind, tab = state.tabs.wf || 'edit';
  const groupsT = [...new Set(Object.values(WF_TRIGGERS).map(x => x.group))];
  const trigSel = `<select class="inp" data-wf="trigger.type">${groupsT.map(g => `<optgroup label="${g}">${Object.entries(WF_TRIGGERS).filter(([, v]) => v.group === g).map(([k, v]) => `<option value="${k}" ${k === d.trigger.type ? 'selected' : ''}>${v.label}</option>`).join('')}</optgroup>`).join('')}</select>`;
  const wf = id !== 'new' && byId('workflows', id), S = wf ? wfStats(wf) : null;
  const ens = wf ? (db.enrollments || []).filter(e => e.wfId === wf.id) : [];
  const editor = `<div class="card mb"><div class="card-h"><h3>1 · Enrollment trigger</h3></div><div class="card-b">
      <div class="form"><label class="f">When…${trigSel}</label>
      ${T.param === 'stage' ? `<label class="f">New stage${wsel('trigger.stage', [['any', 'Any'], ...ALL_STAGES], d.trigger.stage || 'any')}</label>` : ''}
      ${T.param === 'status' ? `<label class="f">New status${wsel('trigger.status', [['any', 'Any'], ...Object.entries(JOB_ST).map(([k, v]) => [k, v[0]])], d.trigger.status || 'any')}</label>` : ''}
      ${T.timer && !T.criteria ? `<label class="f">N days${winp('trigger.days', d.trigger.days ?? 3, 'type="number" min="0"')}</label>` : ''}</div>
      <div class="small b mt">${T.criteria ? 'Criteria — enroll records that match' : 'Only enroll if… (optional)'}</div>${wfGroupsUI(d.filters, kind, 'filters', 'filter')}
      ${T.criteria ? `<label class="check mt"><input type="checkbox" data-wf-bool="includeExisting" ${d.includeExisting ? 'checked' : ''}><span>Also enroll existing records that already match when the workflow is turned on</span></label>` : ''}
      <label class="check mt"><input type="checkbox" data-wf-bool="reenroll" ${d.reenroll ? 'checked' : ''}><span><b>Re-enrollment:</b> allow a record to enter again after it finishes</span></label>
    </div></div>
    <div class="card mb"><div class="card-h"><h3>2 · Steps</h3><span class="small muted">actions, delays and if/then branches run in order</span></div><div class="card-b">${wfStepsUI(d.steps, 'steps', kind)}</div></div>
    <div class="card mb"><div class="card-h"><h3>3 · Goal <span class="small muted" style="font-weight:400">(optional)</span></h3></div><div class="card-b"><p class="small muted">When a record meets the goal it leaves the workflow — for example the estimate gets approved or the lead reaches “Contract signed”, so no more follow-ups are sent.</p>${wfGroupsUI(d.goal, kind, 'goal', 'goal')}</div></div>
    <p class="small muted">Variables for text: ${WF_VARS.map(v => `<code>${v}</code>`).join(' ')}. Delays are resumed every minute by whoever has Tasquill open (with a lock so they never run twice).</p>`;
  const history = `<div class="card"><div class="table-wrap"><table><thead><tr><th>Record</th><th>Status</th><th>Enrolled</th><th>Next / last step</th><th></th></tr></thead><tbody>${ens.map(e => `<tr><td class="small b">${esc(e.recLabel)}</td><td>${pill(EN_ST, e.status)}</td><td class="small">${fDate(e.enrolledAt)}</td><td class="small">${e.status === 'waiting' ? 'Resumes ' + new Date(e.waitUntil).toLocaleString('en-US') : esc(((e.log || []).slice(-1)[0] || {}).text || '')}<details><summary class="muted">history</summary>${(e.log || []).map(x => `<div class="muted">${new Date(x.ts).toLocaleString('en-US')} — ${esc(x.text)}</div>`).join('')}</details></td><td class="right">${['active', 'waiting'].includes(e.status) ? `<button class="btn sm ghost danger" data-act="enUnenroll" data-id="${e.id}">Unenroll</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No records enrolled yet.</td></tr>'}</tbody></table></div></div>`;
  return `<div class="small muted mb"><a href="#/workflows">Workflows</a> / ${esc(d.name || 'New workflow')}</div>` + head(`⚡ ${winp('name', d.name, 'placeholder="Workflow name" style="font-size:20px;font-weight:700;max-width:420px"')}`, S ? `${S.total} enrolled · ${S.active} in progress · ${S.done} completed · ${S.goal} met the goal` : 'New workflow', `<button class="btn" data-act="wfTest">▶ Test with a record</button><button class="btn primary" data-act="wfSave2" data-id="${id}">Save${d.active ? '' : ' & turn on'}</button>`) +
    (wf ? `<div class="tabs"><button data-act="tab" data-t="wf" data-v="edit" class="${tab === 'edit' ? 'on' : ''}">Editor</button><button data-act="tab" data-t="wf" data-v="history" class="${tab === 'history' ? 'on' : ''}">Enrollment history (${ens.length})</button></div>` : '') + (tab === 'history' && wf ? history : editor);
};
// Un solo juego de listeners para el editor (siempre trabaja sobre el borrador actual).
let wfEdBound = false;
ROUTES['workflow:after'] = () => {
  if (wfEdBound) return; wfEdBound = true;
  const view = $('#view'), onEditor = () => /^#\/workflow\//.test(location.hash) && state.wfDraft;
  const onVal = (el, rerender) => {
    const d = state.wfDraft;
    if (el.dataset.wf) { let v = el.value; if (el.type === 'number') v = num(v); setByPath(d, el.dataset.wf, v);
      if (el.dataset.wf === 'trigger.type') { d.trigger = { type: v, ...(WF_TRIGGERS[v].timer && !WF_TRIGGERS[v].criteria ? { days: 3 } : {}) }; d.filters = []; d.goal = []; }
      if (/\.action\.type$/.test(el.dataset.wf)) { const base = el.dataset.wf.replace(/\.type$/, ''); setByPath(d, base, { type: v, ...(v === 'task' ? { title: '', days: 0 } : v === 'message' ? { channel: 'sms', body: '' } : v === 'set_field' ? { field: '' } : {}) }); }
      if (/\.field$/.test(el.dataset.wf) && /(filters|goal|groups)/.test(el.dataset.wf)) setByPath(d, el.dataset.wf.replace(/\.field$/, '.op'), (wfFieldsFor((WF_TRIGGERS[d.trigger.type] || {}).kind).find(f => f[0] === v) || [])[2] === 'bool' ? 'is_true' : 'is');
    }
    if (el.dataset.wfBool) d[el.dataset.wfBool] = el.checked;
    if (el.dataset.wfMulti) { const cur = getByPath(d, el.dataset.wfMulti) || []; setByPath(d, el.dataset.wfMulti, el.checked ? [...new Set([...cur, el.value])] : cur.filter(x => x !== el.value)); }
    if (rerender) render();
  };
  view.addEventListener('input', e => { const el = e.target; if (onEditor() && el.dataset && el.dataset.wf && el.tagName !== 'SELECT' && el.type !== 'checkbox') onVal(el, false); });
  view.addEventListener('change', e => { const el = e.target; if (onEditor() && el.dataset && (el.dataset.wf || el.dataset.wfBool || el.dataset.wfMulti)) onVal(el, el.tagName === 'SELECT' || el.type === 'checkbox'); });
  view.addEventListener('click', e => {
    const b = e.target.closest('[data-wfx]'); if (!b || !onEditor()) return;
    const d = state.wfDraft, p = b.dataset.p, i = +b.dataset.i, kind = (WF_TRIGGERS[d.trigger.type] || {}).kind;
    if (b.dataset.wfx === 'group-add') { const arr = getByPath(d, p) || []; arr.push([{ field: wfFieldsFor(kind)[0][0], op: 'is', value: '' }]); setByPath(d, p, arr); }
    if (b.dataset.wfx === 'cond-add') { const arr = getByPath(d, p); arr.push({ field: wfFieldsFor(kind)[0][0], op: 'is', value: '' }); }
    if (b.dataset.wfx === 'cond-del') { const parts = p.split('.'), ci = +parts.pop(), gp = parts.join('.'), g = getByPath(d, gp); g.splice(ci, 1); if (!g.length) { const gi = +parts.pop(); getByPath(d, parts.join('.')).splice(gi, 1); } }
    if (b.dataset.wfx === 'ins') {
      modal({ title: 'Add a step', body: `<div class="grid" style="gap:8px"><button class="btn" data-k="action" style="justify-content:flex-start">⚡ Action <span class="muted small">task, SMS/email, update field, rotate owner, create deal, notification, webhook…</span></button><button class="btn" data-k="delay" style="justify-content:flex-start">⏱ Delay <span class="muted small">wait minutes, hours, days or until a weekday/time</span></button><button class="btn" data-k="branch" style="justify-content:flex-start">◇ If / then branch <span class="muted small">split by conditions into YES and NO paths</span></button></div>`, onMount(bg, close) { bg.addEventListener('click', ev => { const k = ev.target.closest('[data-k]'); if (!k) return; const list = getByPath(d, p); const st = { id: uid(), type: k.dataset.k, ...(k.dataset.k === 'action' ? { action: { type: 'task', title: '', days: 0 } } : k.dataset.k === 'delay' ? { delay: { amount: 1, unit: 'days' } } : { branch: { label: '', groups: [[{ field: wfFieldsFor(kind)[0][0], op: 'is', value: '' }]], yes: [], no: [] } }) }; list.splice(i, 0, st); close(); render(); }); } });
      return;
    }
    if (b.dataset.wfx === 'del') getByPath(d, p).splice(i, 1);
    if (b.dataset.wfx === 'up' || b.dataset.wfx === 'down') { const list = getByPath(d, p), j = b.dataset.wfx === 'up' ? i - 1 : i + 1; [list[i], list[j]] = [list[j], list[i]]; }
    render();
  });
};
function wfCount(steps) { return (steps || []).reduce((s, st) => s + 1 + (st.branch ? wfCount(st.branch.yes) + wfCount(st.branch.no) : 0), 0); }
Object.assign(ACT, {
  wfNew: () => { state.wfDraft = null; state.tabs.wf = 'edit'; location.hash = '#/workflow/new'; },
  wfEdit: el => { state.wfDraft = null; state.tabs.wf = 'edit'; location.hash = '#/workflow/' + el.dataset.id; },
  wfSave2: el => {
    const d = state.wfDraft; if (!d.name || !d.name.trim()) { toast('Give the workflow a name'); return; }
    if (!wfCount(d.steps)) { toast('Add at least one step'); return; }
    const T = WF_TRIGGERS[d.trigger.type]; if (T && T.criteria && !(d.filters || []).some(g => g.length)) { toast('Add the criteria records must meet'); return; }
    const { _for, ...clean } = d; delete clean.actions;
    if (el.dataset.id === 'new') { const w = { ...clean, id: uid(), active: true, activatedAt: iso(new Date()), createdAt: iso(new Date()), runs: 0, lastRun: null }; db.workflows.unshift(w); state.wfDraft = null; runLog('settings', `Workflow “${w.name}” created by ${me()}`); save(); location.hash = '#/workflow/' + w.id; }
    else { const w = byId('workflows', el.dataset.id); Object.assign(w, clean); delete w.actions; if (!w.active) { w.active = true; w.activatedAt = iso(new Date()); } state.wfDraft = null; save(); render(); }
    toast('Workflow saved ✓'); setTimeout(wfTimers, 300);
  },
  enUnenroll: el => { const en = db.enrollments.find(x => x.id === el.dataset.id); en.status = 'unenrolled'; en.path = null; enLog(en, `Unenrolled by ${me()}`); save(); render(); },
  wfTest: () => {
    const d = state.wfDraft, T = WF_TRIGGERS[d.trigger.type], kind = T.kind, list = db[REC_COLL[kind]] || [];
    modal({ title: 'Test with a record', wide: true, body: `<label class="f">Record<select class="inp" id="wtR">${list.slice(0, 200).map(r => `<option value="${r.id}">${esc(recLabel(kind, r))}</option>`).join('')}</select></label><div id="wtOut" class="mt"></div>`, foot: '<button class="btn" data-dismiss>Close</button><button class="btn primary" id="wtGo">Preview path</button>', onMount(bg) {
      $('#wtGo', bg).onclick = () => {
        const r = list.find(x => x.id === $('#wtR', bg).value); if (!r) return;
        const out = [`Filters: ${wfFiltersOk(d, kind, r) ? '✓ would enroll' : '✕ would NOT enroll (filters not met)'}`];
        const walk = (steps, depth) => { for (const st of steps) { const pad = '&nbsp;'.repeat(depth * 4); if (d.goal && d.goal.length && wfGroupsOk(d.goal, kind, r)) { out.push(pad + '🎯 Goal already met — would stop here'); return true; } if (st.type === 'delay') out.push(pad + '⏱ ' + esc(wfDelayText(st.delay || {}))); else if (st.type === 'branch') { const y = wfGroupsOk(st.branch.groups, kind, r); out.push(pad + `◇ ${esc(st.branch.label || 'Branch')} → <b>${y ? 'YES' : 'NO'}</b> (with current data)`); if (walk(y ? st.branch.yes : st.branch.no, depth + 1)) return true; } else out.push(pad + '⚡ ' + esc(wfActionText(st.action || {}))); } return false; };
        walk(d.steps, 0);
        $('#wtOut', bg).innerHTML = `<div class="card"><div class="card-b small">${out.map(x => `<div style="padding:3px 0">${x}</div>`).join('')}<p class="muted mt">Preview only — nothing was created or sent.</p></div></div>`;
      };
    } });
  },
});

ROUTES.workflows = () => {
  const list = db.workflows || [];
  const unused = [...wfTemplates(), ...WF_SEQ_TEMPLATES()].filter(t => !list.some(w => w.name === t.name));
  const stepTxt = st => st.type === 'delay' ? '⏱ ' + wfDelayText(st.delay || {}) : st.type === 'branch' ? `◇ If “${st.branch.label || 'condition'}” → YES ${wfCount(st.branch.yes)} / NO ${wfCount(st.branch.no)} steps` : '⚡ ' + wfActionText(st.action || {});
  return head('Workflows', 'HubSpot-style automation: enroll records when something happens or when they meet criteria, then run actions, delays and if/then branches until they finish or meet the goal.', `<button class="btn primary" data-act="wfNew">＋ New workflow</button>`) + `
  <div class="grid g3">${list.map(w => { const S = wfStats(w), st = wfSteps(w); return `<div class="card" style="${w.active ? '' : 'opacity:.6'}"><div class="card-h"><h3>⚡ ${esc(w.name)}</h3><button class="btn sm ${w.active ? 'ok' : ''}" data-act="wfToggle" data-id="${w.id}">${w.active ? '● Active' : '○ Paused'}</button></div><div class="card-b">
    <div class="small muted b">WHEN</div><div class="mb small">${esc(wfTriggerText(w.trigger))}${(w.filters || []).some(g => g.length) ? ' · with filters' : ''}</div>
    <div class="small muted b">STEPS (${wfCount(st)})</div><ol style="margin:4px 0 10px;padding-left:18px">${st.slice(0, 5).map(x => `<li class="small" style="margin-bottom:3px">${esc(stepTxt(x))}</li>`).join('')}${st.length > 5 ? `<li class="small muted">+${st.length - 5} more</li>` : ''}</ol>
    ${(w.goal || []).some(g => g.length) ? '<div class="small mb">🎯 Has a goal</div>' : ''}
    <div class="row" style="justify-content:space-between"><span class="small muted">${S.total} enrolled · ${S.active} in progress · ${S.goal} goal</span><div class="row"><button class="btn sm" data-act="wfEdit" data-id="${w.id}">Edit</button><button class="btn ghost sm danger" data-act="wfDel" data-id="${w.id}">✕</button></div></div>
  </div></div>`; }).join('') || '<div class="card"><div class="empty">No workflows yet. Create one or start from a template.</div></div>'}</div>
  ${unused.length ? `<h3 style="margin-top:28px">Templates</h3><div class="grid g3">${unused.map(t => `<div class="card"><div class="card-b"><div class="b">${esc(t.name)}</div><div class="small muted mt">When: ${esc(wfTriggerText(t.trigger))}</div><div class="small mt">${wfCount(t.steps || (t.actions || []).map(a => ({ type: 'action', action: a })))} steps${(t.steps || []).some(x => x.type === 'delay') ? ' · with delays' : ''}${(t.steps || []).some(x => x.type === 'branch') ? ' · with branches' : ''}${(t.goal || []).length ? ' · goal' : ''}</div><button class="btn sm mt" data-act="wfFromTpl2" data-name="${esc(t.name)}">Use template</button></div></div>`).join('')}</div>` : ''}`;
};
const WF_SEQ_TEMPLATES = () => [
  { name: 'Estimate follow-up sequence', trigger: { type: 'estimate.sent' }, cond: {}, filters: [], reenroll: false,
    steps: [{ id: uid(), type: 'delay', delay: { amount: 2, unit: 'days', time: '10:00' } }, { id: uid(), type: 'action', action: { type: 'message', channel: 'sms', body: 'Hi {{first_name}}, just checking you received estimate {{number}} from {{company}}. Any questions? Happy to help.' } }, { id: uid(), type: 'delay', delay: { amount: 3, unit: 'days', time: '10:00' } }, { id: uid(), type: 'branch', branch: { label: 'Big project?', groups: [[{ field: 'value', op: 'gt', value: 15000 }]], yes: [{ id: uid(), type: 'action', action: { type: 'task', title: 'Call {{customer}} about {{number}} ({{amount}}) — offer a meeting', days: 0 } }], no: [{ id: uid(), type: 'action', action: { type: 'message', channel: 'email', body: 'Hi {{first_name}}, estimate {{number}} is still available. Reply to this email or call {{company_phone}} and we will get you scheduled.' } }] } }, { id: uid(), type: 'delay', delay: { amount: 7, unit: 'days' } }, { id: uid(), type: 'action', action: { type: 'notify', text: 'Estimate {{number}} for {{customer}} still not approved after 12 days' } }],
    goal: [[{ field: 'status', op: 'is', value: 'approved' }], [{ field: 'status', op: 'is', value: 'declined' }]] },
  { name: 'New lead nurture (3 touches)', trigger: { type: 'lead.created' }, cond: {}, filters: [], reenroll: false,
    steps: [{ id: uid(), type: 'action', action: { type: 'rotate_owner', people: [] } }, { id: uid(), type: 'action', action: { type: 'task', title: 'First call: {{customer}} — {{title}}', days: 0 } }, { id: uid(), type: 'delay', delay: { amount: 1, unit: 'days', time: '09:30' } }, { id: uid(), type: 'action', action: { type: 'message', channel: 'sms', body: 'Hi {{first_name}}, this is {{company}}. When is a good time to talk about your {{division}} project?' } }, { id: uid(), type: 'delay', delay: { amount: 3, unit: 'days', time: '09:30' } }, { id: uid(), type: 'action', action: { type: 'task', title: 'Second call attempt: {{customer}}', days: 0 } }, { id: uid(), type: 'delay', delay: { amount: 7, unit: 'days' } }, { id: uid(), type: 'action', action: { type: 'set_field', field: 'lead.stage', value: 'nurture' } }],
    goal: [[{ field: 'stage', op: 'is', value: 'visit' }], [{ field: 'stage', op: 'is', value: 'proposal' }], [{ field: 'stage', op: 'is', value: 'won' }], [{ field: 'stage', op: 'is', value: 'lost' }]] },
  { name: 'Overdue invoice dunning', trigger: { type: 'time.invoice_overdue', days: 1 }, cond: {}, filters: [], reenroll: false,
    steps: [{ id: uid(), type: 'branch', branch: { label: 'Disputed?', groups: [[{ field: 'disputed', op: 'is_true' }]], yes: [{ id: uid(), type: 'action', action: { type: 'notify', text: 'Invoice {{number}} is disputed — no reminders sent' } }], no: [{ id: uid(), type: 'action', action: { type: 'message', channel: 'sms', body: 'Hi {{first_name}}, a friendly reminder that invoice {{number}} has a balance of {{balance}}. Questions? Call {{company_phone}}.' } }, { id: uid(), type: 'delay', delay: { amount: 7, unit: 'days' } }, { id: uid(), type: 'action', action: { type: 'task', title: 'Collections call: {{number}} ({{balance}}) — {{customer}}', days: 0 } }] } }],
    goal: [[{ field: 'balance', op: 'lt', value: 0.01 }]] },
  { name: 'Big-ticket lead alert', trigger: { type: 'criteria.lead' }, cond: {}, reenroll: false, filters: [[{ field: 'value', op: 'gt', value: 30000 }, { field: 'stage', op: 'is', value: 'new' }]],
    steps: [{ id: uid(), type: 'action', action: { type: 'notify', text: 'Big-ticket lead: {{customer}} — {{amount}}' } }, { id: uid(), type: 'action', action: { type: 'task', title: 'Owner call within the hour: {{customer}} ({{amount}})', days: 0 } }], goal: [] },
];
ACT.wfFromTpl2 = el => { const t = [...wfTemplates(), ...WF_SEQ_TEMPLATES()].find(x => x.name === el.dataset.name); if (!t) return; const w = { id: uid(), ...JSON.parse(JSON.stringify(t)), active: false, createdAt: iso(new Date()), runs: 0, lastRun: null }; if (w.actions) { w.steps = w.actions.map(a => ({ id: uid(), type: 'action', action: a })); delete w.actions; } db.workflows.unshift(w); save(); state.wfDraft = null; location.hash = '#/workflow/' + w.id; toast('Template added (paused) — review it and click Save & turn on'); };

/* ═════════════ PIPELINE v2: tablero + tabla, filtros, vistas guardadas, panel lateral ═════════════ */
const PV = () => (state.pv = state.pv || { view: 'board', q: '', owner: '', src: '', age: '', task: '', created: '', activity: '', close: '', sort: 'age', dir: -1, open: '', more: {}, rows: 200, filters: true, adv: false });
try { const v = localStorage.getItem('opsboss.pv.view'); if (v) PV().view = v; } catch (e) { /* ignore */ }
const PV_KEYS = ['q', 'owner', 'src', 'age', 'task', 'created', 'activity', 'close'];
const pvViews = () => { try { return JSON.parse(localStorage.getItem('opsboss.pviews') || '[]'); } catch (e) { return []; } };
const pvSaveViews = v => { try { localStorage.setItem('opsboss.pviews', JSON.stringify(v)); } catch (e) { /* ignore */ } };
const daysIn = l => Math.max(0, Math.floor((Date.now() - new Date(l.stageAt || l.createdAt || Date.now()).getTime()) / 864e5));
const stageLimit = l => num(((PIPELINES[leadPipe(l)] || {}).sla || {})[l.stage]) || 7;
const ageCls = l => { if (CLOSED.includes(l.stage)) return ''; const d = daysIn(l), lim = stageLimit(l); return d >= lim * 2 ? 'bad' : d >= lim ? 'warn' : ''; };
const leadOwnerName = l => (l.owner && tech(l.owner) ? tech(l.owner).name : '') || l.ownerName || '';
// Tareas abiertas agrupadas por lead: se arma una vez por pasada de dibujo y se descarta al terminar (antes se recorrían todas las tareas por cada lead).
var leadTaskIdx = null;
const leadTasks = l => {
  if (!leadTaskIdx) { leadTaskIdx = new Map(); (db.tasks || []).forEach(t => { if (!t.done && t.link && t.link.kind === 'lead') { const a = leadTaskIdx.get(t.link.id); if (a) a.push(t); else leadTaskIdx.set(t.link.id, [t]); } }); setTimeout(() => { leadTaskIdx = null; }, 0); }
  return (leadTaskIdx.get(l.id) || []).slice().sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')));
};
// Próximo paso: la tarea abierta más próxima o, si no hay, la fecha de seguimiento del lead.
function nextStep(l) {
  const t = leadTasks(l)[0], today = ymd(new Date());
  if (t) return { text: t.title, due: t.due || '', late: !!t.due && t.due < today, task: t };
  if (l.next && !CLOSED.includes(l.stage)) return { text: 'Follow up', due: l.next, late: l.next < today };
  return null;
}
const shortDay = d => d ? new Date(d + 'T12:00').toLocaleDateString('en-US', d.slice(0, 4) === String(new Date().getFullYear()) ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: '2-digit' }) : '';
function pvFilter(list) {
  const f = PV(), q = f.q.trim().toLowerCase(), qd = q.replace(/\D/g, '');
  return list.filter(l => {
    if (q) { const c = cust(l.customerId); const hay = [l.title, c.name, c.email, c.address, c.city].join(' ').toLowerCase(); if (!hay.includes(q) && !(qd.length >= 4 && String(c.phone || '').replace(/\D/g, '').includes(qd))) return false; }
    if (f.owner && (f.owner === '__none' ? leadOwnerName(l) : leadOwnerName(l) !== f.owner)) return false;
    if (f.src && srcEN(l.source) !== f.src) return false;
    if (f.age && (CLOSED.includes(l.stage) || daysIn(l) < +f.age)) return false;
    if (f.created && !inRange(l.createdAt, f.created)) return false;
    if (f.activity) { const a = lastActivity(l); if (f.activity.startsWith('none') ? (Date.now() - new Date(a).getTime()) < +f.activity.slice(4) * 864e5 : !inRange(a, f.activity)) return false; }
    if (f.close) { const c = (l.f && l.f.installDate) || l.closeDate || '', t = ymd(new Date()); if (f.close === 'none' ? c : !c) return false; if (f.close === 'overdue' && !(c < t && !CLOSED.includes(l.stage))) return false; if (f.close === 'month' && c.slice(0, 7) !== t.slice(0, 7)) return false; if (f.close === 'next30' && !(c >= t && c <= ymd(addDays(new Date(), 30)))) return false; }
    if (f.task) { const n = nextStep(l); if (f.task === 'late' && !(n && n.late)) return false; if (f.task === 'none' && (n || CLOSED.includes(l.stage))) return false; if (f.task === 'today' && !(n && n.due === ymd(new Date()))) return false; }
    return true;
  });
}
function pvCard(l, P) {
  const c = cust(l.customerId), n = nextStep(l), on = leadOwnerName(l), d = daysIn(l), ac = ageCls(l), closed = CLOSED.includes(l.stage);
  const close = (l.f && l.f.installDate) || l.closeDate || '';
  return `<div class="kcard${PV().open === l.id ? ' sel' : ''}${n && n.late ? ' late' : ''}" draggable="true" data-lead="${l.id}">
    <div class="kc-name"><a href="#/deal/${l.id}" data-act="dealOpen" data-id="${l.id}">${esc(l.title || c.name)}</a></div>
    <div class="kc-row"><span>Amount:</span> <b>${money(l.value)}</b></div>
    ${close ? `<div class="kc-row"><span>${l.f && l.f.installDate ? 'Install date' : 'Close date'}:</span> ${shortDay(close)}</div>` : ''}
    <div class="kc-row kc-assoc" title="Contact">👤 ${esc(c.name)}</div>
    ${n ? `<div class="kc-next ${n.late ? 'late' : ''}" title="${esc(n.text)}">${n.late ? '⚠' : '☐'} ${esc(n.text)}${n.due ? ' · ' + shortDay(n.due) : ''}</div>` : ''}
    <div class="kc-foot">${on ? `<span class="avatar xs" title="Owner: ${esc(on)}">${initials(on)}</span>` : '<span class="avatar xs none" title="No owner">?</span>'}${P.division ? '' : divPill(l.division)}${closed ? '' : `<span class="age ${ac}" title="${d} days in this stage (limit ${stageLimit(l)})">${d}d in stage</span>`}</div>
  </div>`;
}
function moveLeadStage(l, to) {
  if (!l || l.stage === to || to === '__other') return false;
  const need = stageNeeds(l, to);
  if (need.length) { stageRulesModal(l, to, need, () => { if (moveLeadStage(l, to)) { render(); toast('Moved to ' + leadStageName(l)); } }); return false; }
  if (to === 'lost') { const r = prompt('Why was this lead lost? (required)'); if (!r || !r.trim()) return false; l.lostReason = r.trim(); }
  const from = leadStageName(l); l.stage = to; l.stageAt = iso(new Date());
  l.history = [{ ts: iso(new Date()), by: me(), text: `Stage ${from} → ${leadStageName(l)}` }, ...(l.history || [])].slice(0, 120);
  log(`Lead "${l.title}" → ${leadStageName(l)}`); emit('lead.stage', 'lead', l, { to: l.stage }); save(); return true;
}
const lastActivity = l => [l.stageAt, l.createdAt, ...(l.history || []).map(h => h.ts)].filter(Boolean).sort().pop() || '';
// Rango de fechas de los filtros: today, d7, d30, d90, year.
const inRange = (ts, r) => { if (!ts) return false; const t = new Date(ts).getTime(), now = Date.now(); return r === 'today' ? ymd(new Date(ts)) === ymd(new Date()) : r === 'year' ? new Date(ts).getFullYear() === new Date().getFullYear() : t >= now - +r.slice(1) * 864e5; };
const PV_SORTS = [['age', 'Time in stage', -1], ['created', 'Create date (newest)', -1], ['value', 'Amount (highest)', -1], ['close', 'Close date (soonest)', 1], ['activity', 'Last activity', -1], ['deal', 'Name (A–Z)', 1], ['owner', 'Deal owner', 1], ['next', 'Next step date', 1], ['stage', 'Stage', 1], ['src', 'Source', 1]];
function pvSorter(P) {
  const f = PV(), sv = {
    deal: l => (l.title || cust(l.customerId).name).toLowerCase(), stage: l => P.stages.findIndex(s => s[0] === l.stage), value: l => num(l.value), owner: l => leadOwnerName(l).toLowerCase() || '~',
    age: l => CLOSED.includes(l.stage) ? -1 : daysIn(l), next: l => { const n = nextStep(l); return n ? n.due || '9' : 'z'; }, src: l => srcEN(l.source), created: l => l.createdAt || '',
    close: l => (l.f && l.f.installDate) || l.closeDate || '9999', activity: l => lastActivity(l) };
  const g = sv[f.sort] || sv.age; return (a, b) => { const x = g(a), y = g(b); return (x > y ? 1 : x < y ? -1 : 0) * f.dir; };
}
// Encabezado al estilo HubSpot: título, vistas en pestañas, búsqueda / filtros / orden, selector de pipeline y filtros rápidos.
function pvHeader(pk, P, all, leads) {
  const f = PV(), views = pvViews().filter(v => !v.pipe || v.pipe === pk), active = PV_KEYS.some(k => f[k]);
  const cur = views.find(v => PV_KEYS.every(k => String(v.f[k] || '') === String(f[k] || '')));
  const owners = [...new Set(all.map(leadOwnerName).filter(Boolean))].sort(), srcs = [...new Set(all.map(l => srcEN(l.source)).filter(Boolean))].sort();
  const dates = [['today', 'Today'], ['d7', 'Last 7 days'], ['d30', 'Last 30 days'], ['d90', 'Last 90 days'], ['year', 'This year']];
  const pillSel = (k, label, opts) => `<select class="hs-pill${f[k] ? ' on' : ''}" data-act-input="pvSet" data-k="${k}" title="${esc(label)}"><option value="">${esc(label)}</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(f[k]) === String(v) ? 'selected' : ''}>${esc(label)}: ${esc(t)}</option>`).join('')}</select>`;
  const open = leads.filter(l => !CLOSED.includes(l.stage)), stale = open.filter(l => ageCls(l) === 'bad').length, lateN = open.filter(l => { const n = nextStep(l); return n && n.late; }).length;
  const pipes = Object.entries(PIPELINES).map(([k, v]) => [k, v.name, db.leads.filter(l => k === 'marketing' || !v.division ? divOK(l) : true).filter(l => leadPipe(l) === k && !CLOSED.includes(l.stage)).length]);
  return `<div class="hs-head">
    <div class="hs-row1"><h1 class="hs-title">Deals <span class="muted">·</span> ${esc(P.name)}</h1>
      <div class="row" style="gap:8px"><div class="hs-menu"><button class="hs-icon" data-act="hsMenu" data-m="more" title="More">⋮</button>${state.hsMenu === 'more' ? `<div class="hs-dd">${canEditSettings() ? '<a href="#/pipelinesEdit">Edit pipelines & stages</a>' : ''}<button data-act="pvExport">Export these deals (CSV)</button>${['owner', 'admin'].includes(cloud.role) || !cloud.on ? '<a href="#/settings">Import from HubSpot…</a>' : ''}</div>` : ''}</div>
      <div class="hs-menu"><button class="btn primary hs-add" data-act="hsMenu" data-m="add">Add deals ▾</button>${state.hsMenu === 'add' ? `<div class="hs-dd right"><button data-act="newLead" data-pipe="${pk}">Create deal</button>${['owner', 'admin'].includes(cloud.role) || !cloud.on ? '<a href="#/settings">Import from HubSpot</a>' : ''}</div>` : ''}</div></div></div>
    <div class="hs-tabs"><button class="hs-tab ${!active ? 'on' : ''}" data-act="pvClear">▦ All deals</button>${views.map(v => `<span class="hs-tab ${cur === v ? 'on' : ''}"><button data-act="pvApplyView" data-name="${esc(v.name)}">${esc(v.name)}</button><button class="x" data-act="pvDelView" data-name="${esc(v.name)}" title="Delete view">×</button></span>`).join('')}<button class="hs-tab add" data-act="pvSaveView" title="Save the current filters as a view">＋</button></div>
    <div class="hs-row3">
      <input class="inp hs-search" id="pvQ" placeholder="Search ( / )" value="${esc(f.q)}">
      <button class="hs-btn ${f.filters ? 'on' : ''}" data-act="pvToggle" data-k="filters">⏷ Filter${PV_KEYS.filter(k => k !== 'q' && f[k]).length ? ` (${PV_KEYS.filter(k => k !== 'q' && f[k]).length})` : ''}</button>
      <select class="hs-btn" data-act-input="pvSortSel" title="Sort by">${PV_SORTS.map(([k, t, d]) => `<option value="${k}|${d}" ${f.sort === k && f.dir === d ? 'selected' : ''}>⇅ Sort by: ${t}</option>`).join('')}${PV_SORTS.some(([k, , d]) => f.sort === k && f.dir === d) ? '' : `<option selected>⇅ Sort by: ${esc((PV_SORTS.find(x => x[0] === f.sort) || [, f.sort])[1])} (${f.dir > 0 ? '↑' : '↓'})</option>`}</select>
      <div class="hs-right">
        <select class="hs-btn hs-pipe" data-act-input="pvPipe" title="Pipeline">${pipes.map(([k, n, c]) => `<option value="${k}" ${k === pk ? 'selected' : ''}>${esc(n)} (${c})</option>`).join('')}</select>
        <div class="hs-seg"><button data-act="pvView" data-v="board" class="${f.view === 'board' ? 'on' : ''}" title="Board view">▥</button><button data-act="pvView" data-v="table" class="${f.view === 'table' ? 'on' : ''}" title="Table view">☰</button></div>
        ${canEditSettings() ? '<a class="hs-icon" href="#/pipelinesEdit" title="Pipeline settings">⚙</a>' : ''}
        <button class="hs-icon" data-act="pvToggle" data-k="filters" title="${f.filters ? 'Hide' : 'Show'} filters">${f.filters ? '⌃' : '⌄'}</button>
      </div>
    </div>
    ${f.filters ? `<div class="hs-row4">
      ${pillSel('owner', 'Deal owner', [...owners.map(o => [o, o]), ['__none', 'Unassigned']])}
      ${pillSel('created', 'Create date', dates)}
      ${pillSel('activity', 'Last activity date', [...dates, ['none30', 'No activity 30+ days'], ['none90', 'No activity 90+ days']])}
      ${pillSel('close', 'Close date', [['overdue', 'Past due'], ['month', 'This month'], ['next30', 'Next 30 days'], ['none', 'No date']])}
      ${f.adv ? `${pillSel('src', 'Source', srcs.map(x => [x, x]))}${pillSel('age', 'Time in stage', [['7', '7+ days'], ['14', '14+ days'], ['30', '30+ days']])}${pillSel('task', 'Next step', [['late', 'Overdue'], ['today', 'Due today'], ['none', 'None']])}` : ''}
      <button class="hs-icon sm" data-act="pvToggle" data-k="adv" title="${f.adv ? 'Fewer filters' : 'More filters'}">${f.adv ? '−' : '+'}</button>
      <button class="hs-link" data-act="pvToggle" data-k="adv">⏷ Advanced filters</button>
      ${active ? '<button class="hs-link" data-act="pvClear">Clear all</button>' : ''}
    </div>` : ''}
    <div class="hs-sum small">${open.length} open${leads.length !== all.length ? ` (filtered from ${all.filter(l => !CLOSED.includes(l.stage)).length})` : ''} · ${money(open.reduce((s2, l) => s2 + num(l.value), 0))} in play${stale ? ` · <span class="down">${stale} stuck (2× stage limit)</span>` : ''}${lateN ? ` · <span class="down">${lateN} overdue next steps</span>` : ''}</div>
  </div>`;
}
function pvTable(pk, P, leads) {
  const f = PV(), sv = {
    deal: l => cust(l.customerId).name.toLowerCase(), stage: l => P.stages.findIndex(s => s[0] === l.stage), value: l => num(l.value), owner: l => leadOwnerName(l).toLowerCase(),
    age: l => CLOSED.includes(l.stage) ? -1 : daysIn(l), next: l => { const n = nextStep(l); return n ? n.due || '9' : 'z'; }, src: l => srcEN(l.source), created: l => l.createdAt || '' };
  const rows = [...leads].sort(pvSorter(P));
  const th = (k, t, cls = '') => `<th class="${cls} sortable" data-act="pvSort" data-k="${k}">${t}${f.sort === k ? (f.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const techOpts = db.techs.map(t => [t.id, t.name]);
  return `<div class="card"><div class="table-wrap pv-table"><table><thead><tr>${th('deal', 'Customer / deal')}${th('stage', 'Stage')}${th('value', 'Value', 'right')}${th('owner', 'Owner')}${th('age', 'In stage', 'right')}${th('next', 'Next step')}${th('src', 'Source')}${th('created', 'Created')}</tr></thead><tbody>
    ${rows.slice(0, f.rows).map(l => { const c = cust(l.customerId), n = nextStep(l), on = leadOwnerName(l); return `<tr class="pv-row${f.open === l.id ? ' sel' : ''}" data-lead-row="${l.id}">
      <td><div class="b"><a href="#/deal/${l.id}" data-act="dealOpen" data-id="${l.id}">${esc(c.name)}</a></div><div class="small muted">${esc(l.title)}</div></td>
      <td><select class="inp sm" data-act-input="pvStage" data-id="${l.id}">${P.stages.map(([k, v]) => `<option value="${k}" ${k === l.stage ? 'selected' : ''}>${esc(v)}</option>`).join('')}${P.stages.some(s => s[0] === l.stage) ? '' : `<option selected>${esc(leadStageName(l))}</option>`}</select></td>
      <td class="right b">${money(l.value)}</td>
      <td><select class="inp sm" data-act-input="pvOwner" data-id="${l.id}"><option value="">${l.owner ? '— Unassigned' : esc(l.ownerName || '— Unassigned')}</option>${techOpts.map(([k, v]) => `<option value="${k}" ${k === l.owner ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></td>
      <td class="right">${CLOSED.includes(l.stage) ? '<span class="muted small">closed</span>' : `<span class="age ${ageCls(l)}">${daysIn(l)}d</span>`}</td>
      <td class="small ${n && n.late ? 'down b' : ''}">${n ? `${esc(n.text)}${n.due ? ' · ' + shortDay(n.due) : ''}` : '<span class="muted">—</span>'}</td>
      <td class="small">${esc(srcEN(l.source))}</td><td class="small muted">${l.createdAt ? shortDay(ymd(new Date(l.createdAt))) : ''}</td></tr>`; }).join('') || `<tr><td colspan="8"><div class="empty">No deals match these filters.</div></td></tr>`}
  </tbody></table></div>${rows.length > f.rows ? `<div class="card-b"><button class="btn sm" data-act="pvRows">Show more (${rows.length - f.rows} left)</button></div>` : ''}</div>`;
}
function pvDrawer() {
  const l = db.leads.find(x => x.id === PV().open); if (!l) return '';
  const c = cust(l.customerId), P = PIPELINES[leadPipe(l)] || PIPELINES.solar, tasks = leadTasks(l), on = leadOwnerName(l);
  return `<div class="pv-scrim" data-act="pvClose"></div><aside class="pv-drawer" role="dialog" aria-label="Deal preview">
    <div class="pv-dh"><div style="min-width:0"><div class="small muted">${esc(P.name)}</div><h3>${esc(c.name)}</h3><div class="small">${esc(l.title)}</div></div><div class="row" style="gap:6px"><button class="btn sm" data-act="dealOpen" data-id="${l.id}">Open record ↗</button><button class="btn sm ghost" data-act="pvClose" aria-label="Close">✕</button></div></div>
    <div class="pv-db">
      <div class="pv-kpis"><div><div class="l">Value</div><div class="b">${money(l.value)}</div></div><div><div class="l">In stage</div><div class="b"><span class="age ${ageCls(l)}">${daysIn(l)} day${daysIn(l) === 1 ? '' : 's'}</span></div></div><div><div class="l">Created</div><div class="b">${l.createdAt ? shortDay(ymd(new Date(l.createdAt))) : '—'}</div></div></div>
      <label class="f">Stage<select class="inp" data-act-input="pvStage" data-id="${l.id}">${P.stages.map(([k, v]) => `<option value="${k}" ${k === l.stage ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <div class="row" style="gap:8px"><label class="f" style="flex:1">Owner<select class="inp" data-act-input="pvOwner" data-id="${l.id}" ${isSales() ? 'disabled title="Assigned by your manager"' : ''}><option value="">${l.owner ? '— Unassigned' : esc(l.ownerName || '— Unassigned')}</option>${db.techs.map(t => `<option value="${t.id}" ${t.id === l.owner ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <label class="f" style="flex:1">Next follow-up<input type="date" class="inp" data-act-input="pvNext" data-id="${l.id}" value="${esc(l.next || '')}"></label></div>
      <div class="pv-contact">${c.phone ? `<a class="btn sm" href="tel:${esc(c.phone)}">✆ Call</a><a class="btn sm" href="sms:${esc(c.phone)}">✉ Text</a>` : ''}${c.email ? `<a class="btn sm" href="mailto:${esc(c.email)}">@ Email</a>` : ''}<a class="btn sm" href="#/customer/${c.id}">Customer ↗</a></div>
      <div class="small muted">${[c.phone, c.email, [c.address, c.city].filter(Boolean).join(', ')].filter(Boolean).map(esc).join(' · ') || 'No contact details'}${on ? ` · Owner: ${esc(on)}` : ''} · Source: ${esc(srcEN(l.source) || '—')}</div>
      ${pvDetails(l, P)}
      ${docsCard('lead', l, true)}
      <h4>Open tasks <span class="muted">${tasks.length}</span></h4>
      ${tasks.map(t => `<label class="check pv-task ${t.due && t.due < ymd(new Date()) ? 'late' : ''}"><input type="checkbox" data-act="pvTaskDone" data-id="${t.id}"><span>${esc(t.title)}${t.due ? ` <span class="small muted">· ${shortDay(t.due)}</span>` : ''}</span></label>`).join('') || '<div class="small muted">No open tasks.</div>'}
      <form class="row pv-add" id="pvTaskForm"><input class="inp" name="t" placeholder="New task…" style="flex:1"><input class="inp" type="date" name="d" value="${ymd(addDays(new Date(), 1))}" style="width:auto"><button class="btn sm">Add</button></form>
      <h4>Notes & activity</h4>
      <form id="pvNoteForm"><textarea class="inp" name="n" rows="2" placeholder="Log a note, call outcome…"></textarea><div class="row mt" style="justify-content:flex-end"><button class="btn sm primary">Log note</button></div></form>
      ${l.notes ? `<div class="pv-hist"><div class="small muted">Description</div><div class="small" style="white-space:pre-wrap">${esc(l.notes)}</div></div>` : ''}
      ${(l.history || []).slice(0, 30).map(h => `<div class="pv-hist"><div class="small muted">${esc(h.by || '')} · ${h.ts ? new Date(h.ts).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}</div><div class="small" style="white-space:pre-wrap">${esc(h.text)}</div></div>`).join('')}
    </div>
    <div class="pv-df"><button class="btn sm" data-act="pvEdit" data-id="${l.id}">Edit all fields</button>${leadPipe(l) !== 'marketing' ? `<button class="btn sm primary" data-act="qbFromLead" data-id="${l.id}">✦ Build proposal</button><button class="btn sm" data-act="pvEst" data-id="${l.id}">→ Create estimate</button>` : ''}</div>
  </aside>`;
}
ROUTES.pipeline = () => {
  let pk = state.filters.pipe; if (!PIPELINES[pk]) pk = state.div !== 'all' && PIPELINES[state.div] ? state.div : 'solar'; const P = PIPELINES[pk], f = PV();
  const all = db.leads.filter(l => pk === 'marketing' || !P.division ? divOK(l) : true).filter(l => leadPipe(l) === pk), leads = pvFilter(all);
  const known = new Set(P.stages.map(s => s[0])), odd = leads.filter(l => !known.has(l.stage));
  const colsDef = odd.length ? [...P.stages, ['__other', 'Other stage']] : P.stages;
  const prob = k => { const i = P.stages.findIndex(s => s[0] === k); return CLOSED.includes(k) ? (k === 'won' ? 1 : 0) : P.stages.length > 1 ? (i + 1) / P.stages.length : 0.5; };
  const colHtml = {};
  const cols = colsDef.map(([k, label]) => {
    const list = (k === '__other' ? odd : leads.filter(l => l.stage === k)).sort(pvSorter(P)), cap = f.more[k] || 40, tot = list.reduce((s, l) => s + num(l.value), 0);
    const late = list.filter(l => { const n = nextStep(l); return n && n.late; }).length;
    const pr = k === '__other' ? null : prob(k);
    return `<div class="kcol" data-stage="${k}"><div class="kcol-h"><span class="kl" title="${esc(label)}">${esc(label)}</span><span class="cnt">${list.length}</span>${late ? `<span class="late-n" title="Overdue next steps">⚠ ${late}</span>` : ''}</div><div class="kcol-b">${list.slice(0, cap).map(l => pvCard(l, P)).join('') || '<div class="kempty">No deals</div>'}${list.length > cap ? `<button class="btn sm ghost" data-act="pvMore" data-k="${k}">Load ${Math.min(100, list.length - cap)} more of ${list.length - cap}</button>` : ''}</div><div class="kcol-f"><div><span>Total</span><b>${money(tot)}</b></div>${pr !== null ? `<div><span>Weighted (${Math.round(pr * 100)}%)</span><b>${money(tot * pr)}</b></div>` : ''}</div></div>`;
  }).map((h, i) => (colHtml[colsDef[i][0]] = h)).join('');
  // Tablero al estilo HubSpot: todas las etapas abiertas en una fila con desplazamiento lateral.
  const body = f.view === 'table' ? pvTable(pk, P, leads) : `<div class="kanban hs" id="hsBoard">${cols}</div>`;
  return pvHeader(pk, P, all, leads) + body + pvDrawer();
};
ROUTES['pipeline:after'] = () => {
  $$('[data-lead]').forEach(el => {
    el.addEventListener('dragstart', e => e.dataTransfer.setData('text/plain', el.dataset.lead));
    el.addEventListener('click', e => { if (e.target.closest('[data-act="dealOpen"]')) return; PV().open = el.dataset.lead; render(); });
  });
  $$('[data-lead-row]').forEach(tr => tr.addEventListener('click', e => { if (e.target.closest('select,input,button,a')) return; PV().open = tr.dataset.leadRow; render(); }));
  $$('[data-stage]').forEach(col => {
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
    col.addEventListener('dragleave', () => col.classList.remove('over'));
    col.addEventListener('drop', e => { e.preventDefault(); col.classList.remove('over'); if (moveLeadStage(db.leads.find(x => x.id === e.dataTransfer.getData('text/plain')), col.dataset.stage)) render(); });
  });
  const q = $('#pvQ'); if (q) q.oninput = () => { clearTimeout(q._t); q._t = setTimeout(() => { PV().q = q.value; PV().rows = 200; const pos = q.selectionStart; render(); const n = $('#pvQ'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); };
  const lead = db.leads.find(x => x.id === PV().open);
  const tf = $('#pvTaskForm'); if (tf && lead) tf.onsubmit = ev => { ev.preventDefault(); const t = tf.t.value.trim(); if (!t) return; db.tasks.unshift({ id: uid(), title: t, due: tf.d.value, assignee: lead.owner || '', done: false, customerId: lead.customerId, link: { kind: 'lead', id: lead.id }, createdAt: iso(new Date()) }); save(); render(); toast('Task added'); };
  const nf = $('#pvNoteForm'); if (nf && lead) nf.onsubmit = ev => { ev.preventDefault(); const t = nf.n.value.trim(); if (!t) return; lead.history = [{ ts: iso(new Date()), by: me(), text: t }, ...(lead.history || [])].slice(0, 120); save(); render(); toast('Note logged'); };
};
Object.assign(ACT, {
  hsMenu: el => { state.hsMenu = state.hsMenu === el.dataset.m ? '' : el.dataset.m; render(); },
  pvToggle: el => { PV()[el.dataset.k] = !PV()[el.dataset.k]; render(); },
  pvSaveView: () => { const pk = PIPELINES[state.filters.pipe] ? state.filters.pipe : ''; const name = (prompt('Name for this view (e.g. "My deals", "Stuck in permitting")') || '').trim(); if (!name) return; const list = pvViews().filter(x => !(x.name === name && x.pipe === pk)); const f = {}; PV_KEYS.forEach(k => f[k] = PV()[k]); list.push({ name, pipe: pk, view: PV().view, f, sort: PV().sort, dir: PV().dir }); pvSaveViews(list); toast('View saved'); render(); },
  pvApplyView: el => { const pk = PIPELINES[state.filters.pipe] ? state.filters.pipe : ''; const sv = pvViews().find(x => x.name === el.dataset.name && (!x.pipe || x.pipe === pk)); if (!sv) return; PV_KEYS.forEach(k => PV()[k] = sv.f[k] || ''); if (sv.view) PV().view = sv.view; if (sv.sort) { PV().sort = sv.sort; PV().dir = sv.dir; } render(); },
  pvDelView: el => { const pk = PIPELINES[state.filters.pipe] ? state.filters.pipe : ''; if (!confirm(`Delete the view “${el.dataset.name}”?`)) return; pvSaveViews(pvViews().filter(x => !(x.name === el.dataset.name && (!x.pipe || x.pipe === pk)))); render(); },
  pvExport: () => {
    state.hsMenu = ''; const pk = PIPELINES[state.filters.pipe] ? state.filters.pipe : 'solar', P = PIPELINES[pk];
    const all = db.leads.filter(l => pk === 'marketing' || !P.division ? divOK(l) : true).filter(l => leadPipe(l) === pk), rows = pvFilter(all).sort(pvSorter(P));
    const csv = [['Deal', 'Customer', 'Phone', 'Email', 'Stage', 'Amount', 'Owner', 'Days in stage', 'Next step', 'Source', 'Created'], ...rows.map(l => { const c = cust(l.customerId), n = nextStep(l); return [l.title, c.name, c.phone, c.email, leadStageName(l), num(l.value), leadOwnerName(l), daysIn(l), n ? `${n.text} ${n.due || ''}` : '', srcEN(l.source), (l.createdAt || '').slice(0, 10)]; })]
      .map(r => r.map(v => { const x = String(v ?? ''); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; }).join(',')).join('\n');
    download(`opsboss-${pk}-deals-${ymd(new Date())}.csv`, csv, 'text/csv'); render();
  },
  pvView: el => { PV().view = el.dataset.v; try { localStorage.setItem('opsboss.pv.view', el.dataset.v); } catch (e) { /* ignore */ } render(); },
  pvClear: () => { PV_KEYS.forEach(k => PV()[k] = ''); render(); },
  pvSort: el => { const f = PV(); if (f.sort === el.dataset.k) f.dir = -f.dir; else { f.sort = el.dataset.k; f.dir = ['deal', 'owner', 'src', 'next', 'stage'].includes(el.dataset.k) ? 1 : -1; } render(); },
  pvRows: () => { PV().rows += 200; render(); },
  pvMore: el => { PV().more[el.dataset.k] = (PV().more[el.dataset.k] || 40) + 100; render(); },
  pvClose: () => { PV().open = ''; render(); },
  pvEdit: el => { const l = db.leads.find(x => x.id === el.dataset.id); PV().open = ''; render(); leadModal(l); },
  pvEst: el => { const l = db.leads.find(x => x.id === el.dataset.id); const e = createEstimate({ customerId: l.customerId, division: l.division, title: l.title }); l.estimateId = e.id; PV().open = ''; save(); location.hash = '#/estimate/' + e.id; },
  pvTaskDone: el => { const t = db.tasks.find(x => x.id === el.dataset.id); if (!t) return; t.done = true; t.doneAt = iso(new Date()); const l = db.leads.find(x => x.id === PV().open); if (l) l.history = [{ ts: iso(new Date()), by: me(), text: `Task done: ${t.title}` }, ...(l.history || [])].slice(0, 120); save(); render(); toast('Task completed'); },
});
Object.assign(INPUT, {
  pvPipe: el => { state.filters.pipe = el.value; PV().more = {}; render(); },
  pvSortSel: el => { const [k, d] = el.value.split('|'); if (!d) return; PV().sort = k; PV().dir = +d; render(); },
  pvSet: el => { PV()[el.dataset.k] = el.value; PV().rows = 200; render(); },
  pvStage: el => { const l = db.leads.find(x => x.id === el.dataset.id); if (!moveLeadStage(l, el.value)) { render(); return; } render(); toast('Moved to ' + leadStageName(l)); },
  pvOwner: el => { const l = db.leads.find(x => x.id === el.dataset.id); if (!l) return; l.owner = el.value; l.history = [{ ts: iso(new Date()), by: me(), text: `Owner → ${el.value ? tech(el.value).name : 'unassigned'}` }, ...(l.history || [])].slice(0, 120); save(); render(); },
  pvNext: el => { const l = db.leads.find(x => x.id === el.dataset.id); if (!l) return; l.next = el.value; save(); render(); },

});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && PV().open && !$$('.modal-bg').length && location.hash.startsWith('#/pipeline')) { PV().open = ''; render(); } });


/* ═════════════ Fases plegables, reglas por etapa y límites de días ═════════════ */
// Campos que una etapa puede exigir al entrar (se guardan en lead.f).
const STAGE_FIELDS = {
  contractValue: ['Contract value ($)', 'number'], finance: ['Financing', 'select', ['Cash', 'Loan', 'Lease', 'PPA', 'HEAT Loan', 'Insurance']],
  surveyDate: ['Site survey date', 'date'], permitNo: ['Permit number', 'text'], permitDate: ['Permit approved date', 'date'],
  icNo: ['Interconnection / IC number', 'text'], installDate: ['Install date', 'date'], crew: ['Install crew / lead tech', 'tech'],
  inspectionDate: ['Inspection date', 'date'], ptoDate: ['PTO date', 'date'], note: ['Stage note (what happened)', 'textarea'],
};
const fieldVal = (l, k) => k === 'contractValue' ? num((l.f || {}).contractValue) : (l.f || {})[k];
function stageNeeds(l, to) {
  const P = PIPELINES[leadPipe({ ...l, stage: to })] || PIPELINES[leadPipe(l)]; if (!P) return [];
  return ((P.rules || {})[to] || []).filter(k => STAGE_FIELDS[k] && (k === 'note' || !fieldVal(l, k)));
}
const fieldInput = (k, l) => { const [label, type, opts] = STAGE_FIELDS[k];
  return type === 'select' ? { k, label, type: 'select', options: [['', '—'], ...opts.map(o => [o, o])], value: (l.f || {})[k] || '', required: true }
    : type === 'tech' ? { k, label, type: 'select', options: [['', '—'], ...db.techs.map(t => [t.id, t.name])], value: (l.f || {})[k] || l.owner || '', required: true }
    : { k, label, type, value: k === 'contractValue' ? ((l.f || {}).contractValue || l.value || '') : (l.f || {})[k] || '', required: true, full: type === 'textarea' }; };
function stageRulesModal(l, to, need, done) {
  const P = PIPELINES[leadPipe(l)], sname = ((P && P.stages.find(s => s[0] === to)) || [to, to])[1];
  form({ title: `Move to “${esc(sname)}”`, saveLabel: 'Save & move', fields: [{ k: '_i', label: '', type: 'html', html: `<p class="small muted" style="grid-column:1/-1;margin:0">This stage needs the following before ${esc(cust(l.customerId).name)} can move in.</p>` }, ...need.map(k => fieldInput(k, l))].filter(x => x.type !== 'html'),
    onSave(v) {
      l.f = l.f || {}; const parts = [];
      for (const k of need) { if (k === 'note') { l.history = [{ ts: iso(new Date()), by: me(), text: `${sname}: ${v.note}` }, ...(l.history || [])].slice(0, 120); continue; } l.f[k] = v[k]; if (k === 'contractValue') l.value = num(v[k]); parts.push(`${STAGE_FIELDS[k][0]}: ${k === 'crew' ? (tech(v[k]) || {}).name || v[k] : v[k]}`); }
      if (parts.length) l.history = [{ ts: iso(new Date()), by: me(), text: parts.join(' · ') }, ...(l.history || [])].slice(0, 120);
      setTimeout(done);
    } });
}
// Detalles del proyecto en el panel lateral: los campos que piden las reglas del pipeline o que ya tienen valor.
function pvDetails(l, P) {
  const keys = [...new Set([...Object.values(P.rules || {}).flat(), ...Object.keys(l.f || {})])].filter(k => STAGE_FIELDS[k] && k !== 'note');
  if (!keys.length) return '';
  return `<h4>Project details</h4><div class="pv-fields">${keys.map(k => { const [label, type, opts] = STAGE_FIELDS[k], v = (l.f || {})[k] || '';
    const inp = type === 'select' ? `<select class="inp" data-act-input="pvField" data-k="${k}" data-id="${l.id}"><option value="">—</option>${opts.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : type === 'tech' ? `<select class="inp" data-act-input="pvField" data-k="${k}" data-id="${l.id}"><option value="">—</option>${db.techs.map(t => `<option value="${t.id}" ${t.id === v ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`
      : `<input class="inp" type="${type === 'number' ? 'number' : type}" data-act-input="pvField" data-k="${k}" data-id="${l.id}" value="${esc(v)}">`;
    return `<label class="f">${esc(label)}${inp}</label>`; }).join('')}</div>`;
}
Object.assign(ACT, {
  stageRules: el => {
    const p = pipesEditable()[+el.dataset.p], [k, v] = p.stages[+el.dataset.s], cur = new Set(((p.rules || {})[k]) || []);
    modal({ title: `Required to enter “${esc(v)}”`, body: `<p class="small muted">When a deal is moved into this stage, Tasquill asks for these fields first.</p>${Object.entries(STAGE_FIELDS).map(([fk, [label]]) => `<label class="check"><input type="checkbox" value="${fk}" ${cur.has(fk) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}`,
      foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="srSave">Save</button>`,
      onMount(bg, close) { $('#srSave', bg).onclick = () => { const sel = $$('input[type=checkbox]:checked', bg).map(i => i.value); p.rules = p.rules || {}; if (sel.length) p.rules[k] = sel; else delete p.rules[k]; runLog('settings', `Pipeline "${p.name}": stage "${v}" requires ${sel.map(x => STAGE_FIELDS[x][0]).join(', ') || 'nothing'} (${me()})`); close(); save(); render(); toast('Stage rules saved'); }; } });
  },
});
Object.assign(INPUT, {
  pvField: el => { const l = db.leads.find(x => x.id === el.dataset.id); if (!l) return; l.f = l.f || {}; l.f[el.dataset.k] = el.value; if (el.dataset.k === 'contractValue') l.value = num(el.value); save(); render(); },
  stageSla: el => { const p = pipesEditable()[+el.dataset.p], k = p.stages[+el.dataset.s][0]; p.sla = p.sla || {}; if (num(el.value) > 0) p.sla[k] = num(el.value); else delete p.sla[k]; save(); },
});


/* ═════════════ Acceso por persona: permisos de técnicos, alcance de vendedores, invitaciones y documentos ═════════════ */
const FIELD_PERMS = [['photos', 'Field work orders & photos'], ['calendar', 'Their calendar'], ['projects', 'Their projects']];
// Páginas permitidas para técnicos y subcontratistas según los permisos que eligió el admin.
function roleAllowList() {
  if (!['tech', 'sub'].includes(cloud.role)) return ROLE_ALLOW[cloud.role] || null;
  const p = cloud.perms || ['photos', 'calendar', 'projects'], a = ['home', 'mywork', 'alerts', 'tasks'];
  if (p.includes('photos')) a.push('field', 'wo', 'photos');
  if (p.includes('calendar')) a.push('schedule');
  if (p.includes('projects')) a.push('jobs', 'job');
  return a;
}
const isSales = () => cloud.on && cloud.role === 'sales';

// ── Documentos (deals y proyectos) ──
const DOC_MAX = 25 * 1024 * 1024;
const docFolder = (kind, rec) => cpath(kind === 'lead' ? `leads/${rec.id}` : `jobs/${rec.id}/docs`);
const canDelDoc = () => !cloud.on || ['owner', 'admin', 'ops', 'ops_manager', 'office', 'sales', 'sales_manager'].includes(cloud.role);
// Documentos que se piden en cada deal según su pipeline (división).
const DEAL_DOC_LABEL = { utility: 'Utility bill', solar_design: 'Solar design', engineering: 'Engineering documents', manualj: 'Manual J', proposal: 'Proposal', roof_report: 'Roof report', permit: 'Permit documentation', contract: 'Contract' };
const DEAL_DOCS = { solar: ['utility', 'solar_design', 'engineering', 'permit', 'contract'], hvac: ['utility', 'manualj', 'proposal', 'permit', 'contract'], roofing: ['utility', 'roof_report', 'permit', 'contract'] };
const dealDocDiv = l => { const P = PIPELINES[leadPipe(l)]; return (P && P.division) || l.division || 'solar'; };
const dealDocTypes = div => DEAL_DOCS[div] || DEAL_DOCS.solar;
const DOC_ACCEPT = '.pdf,.jpg,.jpeg,.png,.heic,.doc,.docx,.xls,.xlsx,.csv,.txt';
const fileRow = (kind, rec, d) => `<div class="doc-row"><span class="doc-ic">${/pdf/i.test(d.type || d.name) ? '📄' : /image/i.test(d.type || '') ? '🖼' : '📎'}</span><button class="linkbtn doc-name" data-act="docOpen" data-kind="${kind}" data-id="${rec.id}" data-doc="${d.id}" title="Open">${esc(d.name)}</button><span class="small muted">${(num(d.size) / 1024 / 1024).toFixed(1)} MB · ${esc(d.byName || d.by || '')} · ${d.ts ? shortDay(ymd(new Date(d.ts))) : ''}</span>${canDelDoc() ? `<button class="btn sm ghost danger" data-act="docDel" data-kind="${kind}" data-id="${rec.id}" data-doc="${d.id}" title="Delete">✕</button>` : ''}</div>`;
function dealDocsCard(l, compact) {
  const docs = l.docs || [], types = dealDocTypes(dealDocDiv(l)), done = types.filter(t => docs.some(d => d.cat === t)).length;
  const slot = t => { const ds = docs.filter(d => d.cat === t); return `<div class="doc-slot ${ds.length ? 'ok' : ''}"><div class="doc-slot-h"><span class="doc-chk">${ds.length ? '✓' : ''}</span><b>${DEAL_DOC_LABEL[t]}</b>${ds.length > 1 ? ` <span class="small muted">${ds.length}</span>` : ''}<label class="btn sm ghost doc-up" title="Upload ${DEAL_DOC_LABEL[t]}">⬆ ${ds.length ? 'Add' : 'Upload'}<input type="file" multiple hidden data-doc-upload="lead" data-id="${l.id}" data-doc-cat="${t}" accept="${DOC_ACCEPT}"></label></div>${ds.map(d => fileRow('lead', l, d)).join('')}</div>`; };
  const other = docs.filter(d => !types.includes(d.cat));
  const body = `${types.map(slot).join('')}<div class="doc-slot"><div class="doc-slot-h"><span class="doc-chk muted">＋</span><b>Other documents</b>${other.length ? ` <span class="small muted">${other.length}</span>` : ''}<label class="btn sm ghost doc-up">⬆ Upload<input type="file" multiple hidden data-doc-upload="lead" data-id="${l.id}" accept="${DOC_ACCEPT}"></label></div>${other.map(d => fileRow('lead', l, d)).join('')}</div>${cloud.on ? '' : '<div class="small muted mt">Sign in to upload (demo mode keeps no files).</div>'}`;
  return compact ? `<h4>Documents <span class="muted">${done}/${types.length}</span></h4>${body}`
    : `<div class="card"><div class="card-h"><h3>Documents <span class="muted">${done}/${types.length}</span></h3></div><div class="card-b">${body}<p class="small muted mt">Up to 25 MB each.</p></div></div>`;
}
function docsCard(kind, rec, compact) {
  if (kind === 'lead') return dealDocsCard(rec, compact);
  const docs = rec.docs || [];
  const list = docs.map(d => fileRow(kind, rec, d)).join('') || '<div class="small muted">No documents yet.</div>';
  const up = `<label class="btn sm doc-up">⬆ Upload documents<input type="file" multiple hidden data-doc-upload="${kind}" data-id="${rec.id}" accept="${DOC_ACCEPT}"></label>${cloud.on ? '' : ' <span class="small muted">Sign in to upload (demo mode keeps no files).</span>'}`;
  return compact ? `<h4>Documents <span class="muted">${docs.length}</span></h4>${list}<div>${up}</div>`
    : `<div class="card"><div class="card-h"><h3>Documents <span class="muted">${docs.length}</span></h3>${up}</div><div class="card-b">${list}<p class="small muted mt">Contracts, utility bills, permits, plans, photos of the site — up to 25 MB each.</p></div></div>`;
}
const docRec = (kind, id) => kind === 'lead' ? db.leads.find(x => x.id === id) : db.jobs.find(x => x.id === id);
async function docUpload(input) {
  const kind = input.dataset.docUpload, rec = docRec(kind, input.dataset.id); if (!rec) return;
  if (!cloud.on) { toast('Sign in to upload documents'); input.value = ''; return; }
  const files = [...input.files]; input.value = '';
  await docUploadFiles(kind, rec, files, input.dataset.docCat || '');
}
async function docUploadFiles(kind, rec, files, cat) {
  let ok = 0;
  for (const f of files) {
    if (f.size > DOC_MAX) { toast(`${f.name}: larger than 25 MB`); continue; }
    const id = uid(), safe = f.name.replace(/[^\w.\-]+/g, '_').slice(-80), path = `${docFolder(kind, rec)}/${id}-${safe}`;
    toast(`Uploading ${f.name}…`);
    const { error } = await cloud.sb.storage.from('opsboss-photos').upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
    if (error) { toast(`${f.name}: ${error.message}`); continue; }
    rec.docs = [...(rec.docs || []), { id, name: f.name, path, size: f.size, type: f.type || '', by: me(), byName: (tech(cloud.techId) || {}).name || '', ts: iso(new Date()), ...(cat ? { cat } : {}) }];
    if (kind === 'lead') rec.history = [{ ts: iso(new Date()), by: me(), text: `Document uploaded${cat && DEAL_DOC_LABEL[cat] ? ' (' + DEAL_DOC_LABEL[cat] + ')' : ''}: ${f.name}` }, ...(rec.history || [])].slice(0, 120);
    ok++;
  }
  if (ok) { save(); render(); toast(`${ok} document${ok > 1 ? 's' : ''} uploaded`); }
}
document.addEventListener('change', e => { const i = e.target.closest('[data-doc-upload]'); if (i) docUpload(i); });
Object.assign(ACT, {
  docOpen: async el => { const rec = docRec(el.dataset.kind, el.dataset.id), d = rec && (rec.docs || []).find(x => x.id === el.dataset.doc); if (!d) return; if (!cloud.on) { toast('Sign in to open documents'); return; } const w = window.open('', '_blank'); const { data, error } = await cloud.sb.storage.from('opsboss-photos').createSignedUrl(d.path, 600); if (error || !data) { if (w) w.close(); toast(error ? error.message : 'Could not open'); return; } if (w) w.location = data.signedUrl; else location.href = data.signedUrl; },
  docDel: el => { const rec = docRec(el.dataset.kind, el.dataset.id), d = rec && (rec.docs || []).find(x => x.id === el.dataset.doc); if (!d) return;
    confirmDlg(`Delete “${esc(d.name)}”?`, async () => { if (cloud.on) { const { error } = await cloud.sb.storage.from('opsboss-photos').remove([d.path]); if (error) { toast(error.message); return; } } rec.docs = rec.docs.filter(x => x.id !== d.id); save(); render(); toast('Document deleted'); }); },
});

// ── Equipo: acceso a la app, invitaciones y permisos ──
let teamAcc = null; // { at, members, invites }
async function teamAccess(force) {
  if (!cloud.on) return null;
  if (!force && teamAcc && Date.now() - teamAcc.at < 15000) return teamAcc;
  const [m, i] = await Promise.all([cloud.sb.from('opsboss_members').select('*'), canAdmin() ? cloud.sb.from('opsboss_invites').select('*') : Promise.resolve({ data: [] })]);
  teamAcc = { at: Date.now(), members: m.data || [], invites: i.data || [] }; return teamAcc;
}
function accessHtml(t, acc) {
  const email = String(t.email || '').toLowerCase();
  if (!email) return `<span class="small muted">No login email — ${canAdmin() ? `<button class="linkbtn" data-act="editTech" data-id="${t.id}">add one</button> to invite them` : 'no app access'}</span>`;
  const m = acc.members.find(x => String(x.email || '').toLowerCase() === email), inv = acc.invites.find(x => x.email === email);
  if (m) {
    const perms = m.perms || ['photos', 'calendar', 'projects'];
    return `<div class="small"><span class="pill ok">App access</span> ${esc(ROLE_LABEL[m.role] || m.role)}</div>${['tech', 'sub'].includes(m.role) ? `<div class="perm-box">${FIELD_PERMS.map(([k, l]) => `<label class="check small"><input type="checkbox" data-act-input="memberPerm" data-id="${m.user_id}" data-k="${k}" ${perms.includes(k) ? 'checked' : ''} ${canAdmin() ? '' : 'disabled'}><span>${l}</span></label>`).join('')}</div>` : m.role === 'sales' ? '<div class="small muted">Sees only their own deals, customers and projects.</div>' : ''}`;
  }
  if (inv) return `<div class="small"><span class="pill warn">Invited</span> ${esc(ROLE_LABEL[inv.role] || inv.role)}${inv.expires_at && new Date(inv.expires_at) < new Date() ? ' · <span class="down">link expired</span>' : ''}</div>${canAdmin() ? `<button class="btn sm mt" data-act="inviteLink" data-email="${esc(inv.email)}" data-role="${esc(inv.role)}" data-name="${esc(inv.name || '')}">✉ Resend invite</button>` : ''}`;
  return canAdmin() ? `<button class="btn sm" data-act="inviteMember" data-id="${t.id}">✉ Give app access</button>` : '<span class="small muted">No app access</span>';
}
// Invitar: crea (o usa) la ficha de equipo y genera el link personal con el rol y permisos elegidos.
function inviteModal(t) {
  t = t || {}; const roles = Object.entries(ROLE_LABEL).filter(([k]) => k !== 'owner' || cloud.role === 'owner');
  const m = modal({ title: t.id ? `App access for ${esc(t.name)}` : 'Invite a user', body: `<div class="form">
    <label class="f">Name<input class="inp" id="ivName" value="${esc(t.name || '')}" required></label>
    <label class="f">Email (their login)<input class="inp" id="ivEmail" type="email" value="${esc(t.email || '')}" placeholder="name@company.com" required></label>
    <label class="f">Role<select class="inp" id="ivRole">${roles.map(([k, v]) => `<option value="${k}" ${k === (t.role && ROLE_LABEL[t.role] ? t.role : /sales|rep/i.test(t.role || '') ? 'sales' : 'tech') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="f" id="ivTradeBox">Trade<select class="inp" id="ivTrade">${TRADES.map(([k, l]) => `<option value="${k}" ${(t.trade || (t.division === 'hvac' ? 'hvac_elec' : t.division === 'roofing' ? 'roofer' : 'solar_elec')) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div id="ivPerms" class="f"><span>What they can use</span>${FIELD_PERMS.map(([k, l]) => `<label class="check"><input type="checkbox" value="${k}" checked><span>${l}</span></label>`).join('')}</div>
    <p class="small muted" id="ivHelp"></p></div>`,
    foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="ivGo">✉ Send invitation</button>`,
    onMount(bg, close) {
      const help = { tech: 'Only their assigned projects — no prices, costs or other customers.', sub: 'Only their assigned projects — no prices, costs or other customers.', sales: 'Only their own deals, customers and projects. They can create and edit deals and upload documents.', ops: 'Operations: projects, schedule, permits and purchasing.', admin: 'Full access except ownership.', office: 'Office: customers, scheduling, invoices.', finance: 'Finance, accounting and approvals.', purchasing: 'Material organizer: purchase orders, materials, vendor bills and the price book.', owner: 'Full access (CEO).', ops_manager: 'Operations manager: everything in operations plus purchasing, crew documents and approvals of exceptions. No accounting or commissions.', sales_manager: 'Sales manager: the whole pipeline, every rep’s deals, customers, estimates and sales reports. No invoices, costs or accounting.', marketing: 'Marketing: leads, customers, campaigns/workflows and reports. No prices, invoices or project operations.', scheduler: 'Scheduler: calendar, projects, crews, permits and customers. No prices, estimates or invoices.' };
      const upd = () => { const r = $('#ivRole', bg).value; $('#ivPerms', bg).style.display = $('#ivTradeBox', bg).style.display = ['tech', 'sub'].includes(r) ? '' : 'none'; $('#ivHelp', bg).textContent = help[r] || ''; };
      $('#ivRole', bg).onchange = upd; upd();
      $('#ivGo', bg).onclick = async () => {
        const name = $('#ivName', bg).value.trim(), email = $('#ivEmail', bg).value.trim().toLowerCase(), role = $('#ivRole', bg).value, perms = $$('#ivPerms input:checked', bg).map(i => i.value);
        if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Enter a name and a valid email'); return; }
        let tr = t.id ? db.techs.find(x => x.id === t.id) : db.techs.find(x => String(x.email || '').toLowerCase() === email);
        const trade = ['tech', 'sub'].includes(role) ? $('#ivTrade', bg).value : '', tdiv = (TRADES.find(x => x[0] === trade) || [])[2];
        if (!tr) { tr = { id: uid(), name, role: ROLE_LABEL[role], division: tdiv || (state.div !== 'all' ? state.div : 'solar'), color: '#6366f1', email, phone: '' }; db.techs.push(tr); }
        else { tr.email = email; if (!tr.name) tr.name = name; }
        if (trade) tr.trade = trade;
        save(); close();
        await inviteLinkModal(email, role, name);
        if (['tech', 'sub'].includes(role)) await cloud.sb.rpc('opsboss_invite_set_perms', { p_email: email, p_perms: perms });
        teamAcc = null; if (location.hash.startsWith('#/team')) teamAfter();
      };
    } });
  return m;
}
async function teamAfter() {
  const boxes = $$('[data-access-for]'); if (!boxes.length) return;
  if (!cloud.on) { boxes.forEach(b => b.innerHTML = '<span class="small muted">Sign in to manage app access.</span>'); return; }
  try { const acc = await teamAccess(); $$('[data-access-for]').forEach(b => { const t = db.techs.find(x => x.id === b.dataset.accessFor); if (t) b.innerHTML = accessHtml(t, acc); }); }
  catch (e) { boxes.forEach(b => b.innerHTML = `<span class="small down">${esc(e.message)}</span>`); }
}
ROUTES['team:after'] = () => { teamAfter(); };
Object.assign(ACT, {
  inviteMember: el => inviteModal(db.techs.find(x => x.id === el.dataset.id)),
  inviteUser: () => { if (!cloud.on) { toast('Sign in to invite users'); return; } inviteModal(null); },
});
Object.assign(INPUT, {
  memberPerm: async el => {
    const acc = await teamAccess(), m = acc && acc.members.find(x => x.user_id === el.dataset.id); if (!m) return;
    const cur = new Set(m.perms || ['photos', 'calendar', 'projects']); el.checked ? cur.add(el.dataset.k) : cur.delete(el.dataset.k);
    const perms = FIELD_PERMS.map(x => x[0]).filter(k => cur.has(k));
    const { error } = await cloud.sb.from('opsboss_members').update({ perms }).eq('user_id', m.user_id);
    if (error) { toast(error.message); el.checked = !el.checked; return; }
    m.perms = perms; runLog('settings', `Permissions for ${m.email}: ${perms.join(', ') || 'none'} (by ${me()})`); save(); toast('Permissions updated — they apply the next time they open Tasquill');
  },
});


/* ═════════════ Google Calendar: cada persona conecta su cuenta; sus proyectos y citas se copian a su calendario ═════════════ */
let gcalState = null, gcalBusy = { key: '', data: {} };
async function gcalCall(action, payload = {}) {
  const { data: { session } } = await cloud.sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/opsboss-gcal`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session ? session.access_token : ''}` }, body: JSON.stringify({ action, ...payload }) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error(out.message || out.error || 'Google Calendar error ' + r.status);
  return out;
}
function gcalCard() {
  if (!cloud.on) return `<div class="card mt"><div class="card-h"><h3>📅 Google Calendar</h3></div><div class="card-b"><p class="small muted">Sign in to connect your Google Calendar.</p></div></div>`;
  return `<div class="card mt"><div class="card-h"><h3>📅 Google Calendar</h3><span class="pill" id="gcPill">…</span></div><div class="card-b" id="gcBox"><p class="small muted">Checking…</p></div></div>`;
}
async function gcalStatus(force) {
  const box = $('#gcBox'); if (!box) return;
  try {
    if (force || !gcalState || Date.now() - gcalState.at > 30000) gcalState = { at: Date.now(), s: await gcalCall('status') };
    const s = gcalState.s; if (!$('#gcBox')) return;
    $('#gcPill').className = 'pill ' + (s.connected ? 'ok' : ''); $('#gcPill').textContent = s.connected ? 'Connected' : 'Not connected';
    const when = s.lastSync ? ` · last sync ${new Date(s.lastSync).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : '';
    box.innerHTML = !s.configured
      ? `<p class="small">Google Calendar isn’t set up yet. ${canAdmin() ? 'Add the <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> secrets in Supabase → Edge Functions → Secrets (see the README).' : 'Ask an admin to set it up.'}</p>`
      : `${s.connected
        ? `<p class="small">Connected as <b>${esc(s.googleEmail)}</b>. Projects and visits assigned to you are copied to your Google Calendar and kept up to date${when}.</p>${s.lastError ? `<div class="auth-msg bad small">Last sync error: ${esc(s.lastError)}</div>` : ''}<div class="row mt" style="gap:8px"><button class="btn sm" data-act="gcalSync">↻ Sync now</button><button class="btn sm ghost danger" data-act="gcalDisconnect">Disconnect</button></div>`
        : `<p class="small">Connect your Google account to get your assigned projects and visits in your Google Calendar (with phone notifications), and to show when you’re busy in the schedule.</p><button class="btn primary" data-act="gcalConnect">Connect Google Calendar</button>`}
        ${cloud.techId ? '' : `<p class="small muted mt">Your login isn’t linked to a Team profile yet${canAdmin() ? ' — add your email as “Login email” in Team' : ' — ask an admin to add your email in Team'}; until then nothing is copied to your calendar.</p>`}
        ${s.team ? `<div class="mt"><div class="small b">Team</div>${s.team.map(m => `<div class="list-item small"><span style="flex:1">${esc(m.name || m.email)}</span><span class="pill ${m.connected ? 'ok' : ''}">${m.connected ? 'Connected' : 'Not connected'}</span></div>`).join('')}</div>` : ''}`;
  } catch (e) { if ($('#gcBox')) $('#gcBox').innerHTML = `<div class="auth-msg bad">${esc(e.message)}</div>`; }
}
// Sincroniza cuando cambian proyectos o citas (espera unos segundos para agrupar cambios).
let gcalT = null;
function gcalSoon(ms = 5000) { if (!cloud.on) return; clearTimeout(gcalT); gcalT = setTimeout(() => gcalCall('sync').then(() => { gcalBusy.key = ''; }).catch(() => {}), ms); }
Object.assign(ACT, {
  gcalConnect: async () => { try { const r = await gcalCall('connect'); location.href = r.url; } catch (e) { toast(e.message); } },
  gcalDisconnect: () => confirmDlg('Disconnect your Google Calendar? Events already copied stay in Google.', async () => { try { await gcalCall('disconnect'); gcalState = null; toast('Google Calendar disconnected'); gcalStatus(true); } catch (e) { toast(e.message); } }),
  gcalSync: async el => {
    el.disabled = true;
    try { const r = await gcalCall('sync'); const txt = (r.people || []).map(p => p.error ? `${p.name}: ${p.error}` : `${p.name}: ${p.made} new, ${p.changed} updated, ${p.removed} taken off`).join(' · '); toast(txt || 'Nothing to sync'); gcalState = null; gcalStatus(true); }
    catch (e) { toast(e.message); }
    el.disabled = false;
  },
});
// Horas ocupadas en Google: se muestran en la agenda, en la celda de cada persona y día.
async function gcalOverlay() {
  if (!cloud.on || !$('.board [data-drop]')) return;
  const ws = state.week, we = addDays(ws, 7), key = ymd(ws);
  try {
    if (gcalBusy.key !== key || Date.now() - (gcalBusy.at || 0) > 120000) { const r = await gcalCall('busy', { from: iso(ws), to: iso(we) }); gcalBusy = { key, at: Date.now(), data: r.busy || {} }; }
  } catch (e) { return; }
  const fmt = d => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  $$('.board [data-drop]').forEach(cell => {
    const [tid, day] = cell.dataset.drop.split('|'), list = (gcalBusy.data[tid] || []).filter(b => ymd(new Date(b.start)) === day);
    const ours = db.jobs.filter(j => j.start && (j.techIds || []).includes(tid) && sameDay(j.start, parseLocal(day)));
    const clash = list.filter(b => ours.some(j => { const s0 = new Date(j.start).getTime(), e0 = s0 + num(j.duration) * 36e5; return s0 < new Date(b.end).getTime() && e0 > new Date(b.start).getTime(); }));
    list.forEach(b => cell.insertAdjacentHTML('beforeend', `<div class="gbusy ${clash.includes(b) ? 'clash' : ''}" title="Busy in Google Calendar${clash.includes(b) ? ' — overlaps a project' : ''}">${clash.includes(b) ? '⚠ ' : ''}Google busy ${fmt(b.start)}–${fmt(b.end)}</div>`));
  });
}

/* ═════════════ Paquetes de fotos por tipo (site survey, solar, HVAC, roofing) ═════════════ */
const PHOTO_PACKS = { survey: 'Site survey', solar: 'Solar install', hvac: 'HVAC install', roofing: 'Roofing' };
PHOTO_DEFAULTS.survey = PHOTO_DEFAULTS.survey || [
  'Front of house (address visible)',
  'Roof — each plane / array area',
  'Roof condition close-up (shingles, flashing)',
  '? Attic — rafters and decking',
  'Main electrical panel — door open, label visible',
  'Main breaker and bus rating',
  'Electric meter (number visible)',
  'Proposed equipment location (inverter / battery / condenser)',
  '? Shading and obstructions',
  '? Existing HVAC equipment and nameplate',
  '? Ductwork / air handler',
];
const shotPack = (j, s) => s.pack || (PHOTO_PACKS[j.division] ? j.division : 'solar');
// Paquetes que se ofrecen en un proyecto: site survey, solar y HVAC siempre; roofing si es de techo o ya tiene fotos.
const photoPacksFor = j => Object.keys(PHOTO_PACKS).filter(k => k !== 'roofing' || j.division === 'roofing' || (j.reqPhotos || []).some(s => shotPack(j, s) === 'roofing'));
const photoPackOf = j => { const p = (state.tabs.ppack || {})[j.id]; return p && PHOTO_PACKS[p] ? p : (PHOTO_PACKS[j.division] ? j.division : 'survey'); };
function photoPackTabs(j, cur) {
  return `<div class="tabs mb">${photoPacksFor(j).map(k => { const st = photoStatus(j, k); return `<button data-act="photoPack" data-id="${j.id}" data-v="${k}" class="${k === cur ? 'on' : ''}">${k === 'survey' ? '🏠' : k === 'hvac' ? '❄' : k === 'roofing' ? '🏚' : '☀'} ${PHOTO_PACKS[k]} <span class="muted">${st.shots.length ? `${st.done}/${st.total}` : '—'}</span></button>`; }).join('')}</div>`;
}
function photoPackSummary(j) {
  return `<div class="row mt" style="flex-wrap:wrap;gap:6px">${photoPacksFor(j).map(k => { const st = photoStatus(j, k); return `<a class="pill ${st.shots.length ? (st.missing.length ? 'warn' : 'ok') : ''}" href="#/photos/${j.id}" data-act="photoPack" data-id="${j.id}" data-v="${k}" data-go="1">${PHOTO_PACKS[k]} · ${st.shots.length} photo${st.shots.length === 1 ? '' : 's'}${st.shots.length && st.missing.length ? ` · ${st.missing.length} missing` : ''}</a>`; }).join('')}</div>`;
}
Object.assign(ACT, {
  photoPack: el => { state.tabs.ppack = state.tabs.ppack || {}; state.tabs.ppack[el.dataset.id] = el.dataset.v; if (el.dataset.go) location.hash = '#/photos/' + el.dataset.id; else render(); },
});

/* ═════════════ Comisiones: pago con fecha y forma de pago, resumen por vendedor y “My commissions” ═════════════ */
const COMM_PAY_METHODS = ['Payroll', 'Direct deposit / ACH', 'Check', 'Zelle', 'Cash', 'Other'];
function commPayModal(j, c, warn) {
  form({ title: `Mark commission paid · ${esc(c.rep)}`, saveLabel: 'Mark as paid', fields: [
    { k: 'paidAt', label: 'Payment date', type: 'date', value: ymd(new Date()), required: true },
    { k: 'payMethod', label: 'Paid by', type: 'select', options: COMM_PAY_METHODS.map(x => [x, x]), value: 'Payroll' },
    { k: 'payRef', label: 'Reference (check #, payroll run…)', value: '' },
    ...(warn ? [{ k: '_w', label: `Note: the payment condition isn’t met yet (${warn})`, type: 'textarea', value: 'Paid anyway — reason:', full: true }] : []),
  ], onSave(v) {
    c.status = 'paid'; c.paidAt = v.paidAt; c.payMethod = v.payMethod; c.payRef = v.payRef; c.paidBy = me(); if (v._w) c.payNote = v._w;
    hist(j, `Commission paid to ${c.rep}: ${money2(c.amount)} · ${v.payMethod}${v.payRef ? ' ' + v.payRef : ''} · ${v.paidAt}`);
    runLog('commission.paid', `${j.number} · ${c.rep} · ${money2(c.amount)} · ${v.payMethod}`);
  } });
}
Object.assign(ACT, {
  commPaid: el => { const j = projInit(byId('jobs', el.dataset.id)), c = commsOf(j).find(x => x.id === el.dataset.c); if (!c) return; const pay = commPayable(j, c); commPayModal(j, c, pay.ok ? '' : pay.why); },
  commUnpay: el => { const j = projInit(byId('jobs', el.dataset.id)), c = commsOf(j).find(x => x.id === el.dataset.c); if (!c) return; confirmDlg(`Undo the payment of ${money2(c.amount)} to ${esc(c.rep)}? It goes back to owed.`, () => { c.status = 'approved'; ['paidAt', 'payMethod', 'payRef', 'paidBy', 'payNote'].forEach(k => delete c[k]); hist(j, `Commission payment undone (${c.rep})`); }); },
});
// Resumen por vendedor en la página de comisiones (owner/admin/finance).
function commRepSummary() {
  const rows = db.jobs.flatMap(j => commsOf(projInit(j)).filter(c => c.status !== 'void').map(c => ({ j, c, pay: commPayable(j, c) })));
  const reps = [...new Set(rows.map(r => r.c.rep))].sort();
  if (!reps.length) return '';
  return `<div class="card mb"><div class="card-h"><h3>By sales rep</h3><span class="small muted">Earned = approved + paid · Owed = approved, not paid yet</span></div><div class="table-wrap"><table><thead><tr><th>Rep</th><th class="right">Projects</th><th class="right">Earned</th><th class="right">Paid</th><th class="right">Owed</th><th class="right">Payable now</th><th>Last payment</th></tr></thead><tbody>
    ${reps.map(rep => { const r = rows.filter(x => x.c.rep === rep), paid = r.filter(x => x.c.status === 'paid'), owed = r.filter(x => x.c.status === 'approved'), last = paid.map(x => x.c.paidAt || '').sort().pop();
      return `<tr><td class="b">${esc(rep)}</td><td class="right">${new Set(r.map(x => x.j.id)).size}</td><td class="right">${money2(sumBy(r, x => x.c.amount))}</td><td class="right up">${money2(sumBy(paid, x => x.c.amount))}</td><td class="right b ${owed.length ? 'down' : ''}">${money2(sumBy(owed, x => x.c.amount))}</td><td class="right">${money2(sumBy(owed.filter(x => x.pay.ok), x => x.c.amount))}</td><td class="small">${last ? shortDay(String(last).slice(0, 10)) : '—'}</td></tr>`; }).join('')}
  </tbody></table></div></div>`;
}
// “My commissions” para el vendedor: lo que ha ganado, lo que se le ha pagado y lo que se le debe.
let myCommCache = null;
ROUTES.mycomm = () => head('My commissions', 'What you’ve earned, what has been paid and what is still owed to you') + `<div id="mcBox"><div class="card"><div class="card-b small muted">Loading…</div></div></div>`;
ROUTES['mycomm:after'] = async () => {
  const box = $('#mcBox'); if (!box) return;
  let list = [];
  try {
    if (cloud.on) { const { data, error } = await cloud.sb.rpc('opsboss_my_commissions'); if (error) throw error; list = data || []; }
    else list = db.jobs.flatMap(j => commsOf(projInit(j)).filter(c => c.status !== 'void').map(c => ({ ...c, jobId: j.id, number: j.number, title: j.title, customer: cust(j.customerId).name })));
  } catch (e) { box.innerHTML = `<div class="auth-msg bad">${esc(e.message)}</div>`; return; }
  myCommCache = list; if (!$('#mcBox')) return;
  const paid = list.filter(c => c.status === 'paid'), owed = list.filter(c => c.status === 'approved'), yr = String(new Date().getFullYear());
  const linked = !cloud.on || cloud.techId;
  $('#mcBox').innerHTML = `${linked ? '' : '<div class="auth-msg bad mb">Your login isn’t linked to a Team profile yet — ask an admin to add your email in Team.</div>'}
  <div class="grid g4 mb">${kpi('Earned (all time)', money2(sumBy(list, c => num(c.amount))))}${kpi('Paid to you', money2(sumBy(paid, c => num(c.amount))), `${paid.length} payment${paid.length === 1 ? '' : 's'}`)}${kpi('Owed to you', money2(sumBy(owed, c => num(c.amount))), `${owed.length} project${owed.length === 1 ? '' : 's'}`)}${kpi(`Paid in ${yr}`, money2(sumBy(paid.filter(c => String(c.paidAt || '').startsWith(yr)), c => num(c.amount))))}</div>
  <div class="card"><div class="card-h"><h3>Commission by project</h3></div><div class="table-wrap"><table><thead><tr><th>Project</th><th>Customer</th><th class="right">Commission</th><th>Status</th><th>Approved</th><th>Paid</th></tr></thead><tbody>
  ${list.map(c => `<tr><td>${c.jobId && routeAllowed('job') ? `<a href="#/job/${c.jobId}">${esc(c.number || '')}</a>` : esc(c.number || '')} <span class="small muted">${esc(c.title || '')}</span></td><td>${esc(c.customer || '')}</td><td class="right b">${money2(num(c.amount))}</td>
    <td>${c.status === 'paid' ? '<span class="pill ok">Paid</span>' : '<span class="pill warn">Owed</span>'}</td><td class="small">${c.approvedAt ? shortDay(String(c.approvedAt).slice(0, 10)) : ''}</td>
    <td class="small">${c.status === 'paid' ? `${c.paidAt ? shortDay(String(c.paidAt).slice(0, 10)) : ''}${c.payMethod ? ` · ${esc(c.payMethod)}` : ''}${c.payRef ? ` · ${esc(c.payRef)}` : ''}` : '<span class="muted">—</span>'}</td></tr>`).join('') || '<tr><td colspan="6"><div class="empty">No commissions yet. They appear here once a manager approves the commission on your project.</div></td></tr>'}
  </tbody></table></div></div>`;
};

/* ═════════════ Comisiones solar por EPC y HVAC por porcentaje, con plan por vendedor ═════════════ */
// Reglas por defecto (una vez): Solar = EPC vendido sobre el baseline del rep (3.30) menos adders; HVAC = 8% del contrato.
function ensureCommDefaults() {
  const s = db.settings; if (!s.commRules) return;
  const today = ymd(new Date()), live = d => s.commRules.some(r => r.division === d && (!r.to || r.to >= today));
  if (!live('solar')) s.commRules.push({ id: uid(), name: 'Solar — EPC over rep baseline', division: 'solar', basis: 'epc', epc: 3.30, companyPct: 30, rate: 0, flat: 0, payWhen: 'installed', from: '2026-01-01', to: '', createdAt: iso(new Date()), createdBy: me() });
  if (!live('hvac')) s.commRules.push({ id: uid(), name: 'HVAC — % of contract', division: 'hvac', basis: 'contract', rate: 8, flat: 0, payWhen: 'installed', from: '2026-01-01', to: '', createdAt: iso(new Date()), createdBy: me() });
  s.repPlans = s.repPlans || {};
}
function repPlansCard() {
  const plans = db.settings.repPlans || {}, reps = memberNames();
  const solarRule = commRuleFor({ division: 'solar', createdAt: new Date() }), hvacRule = commRuleFor({ division: 'hvac', createdAt: new Date() });
  const defEpc = solarRule && solarRule.basis === 'epc' ? num(solarRule.epc) || 3.30 : 3.30, defPct = hvacRule ? num(hvacRule.rate) : 8;
  return `<div class="card mb"><div class="card-h"><h3>Sales rep plans</h3><span class="small muted">Solar: (sold EPC − rep baseline) × watts − adders · HVAC: % of contract</span></div><div class="table-wrap"><table><thead><tr><th>Rep</th><th>Plan</th><th class="right">Solar baseline EPC ($/W)</th><th class="right">HVAC %</th></tr></thead><tbody>
    ${reps.map(n => { const k = repKey(n), p = plans[k] || {}; return `<tr><td class="b">${esc(n)}</td>
      <td><select class="inp sm" data-act-input="repTier" data-k="${esc(k)}">${REP_TIERS.map(([t, l, e]) => `<option value="${t}" ${(p.tier || 'rep') === t ? 'selected' : ''}>${l}${e ? ` (${e.toFixed(2)})` : ''}</option>`).join('')}</select></td>
      <td class="right"><input class="inp sm" style="width:90px;text-align:right" type="number" step="0.01" data-act-input="repPlan" data-k="${esc(k)}" data-f="epc" value="${p.epc != null && p.epc !== '' ? esc(p.epc) : ''}" placeholder="${defEpc.toFixed(2)}"></td>
      <td class="right"><input class="inp sm" style="width:70px;text-align:right" type="number" step="0.1" data-act-input="repPlan" data-k="${esc(k)}" data-f="pct" value="${p.pct != null && p.pct !== '' ? esc(p.pct) : ''}" placeholder="${defPct}"></td></tr>`; }).join('') || '<tr><td colspan="4"><div class="empty">Add your sales reps in Team first.</div></td></tr>'}
  </tbody></table></div><div class="card-b small muted">Empty fields use the rule’s default (solar baseline ${defEpc.toFixed(2)}, HVAC ${defPct}%). New reps start on Representative (3.30). Changes apply to commissions approved from now on; approved ones keep their amount.</div></div>`;
}
Object.assign(INPUT, {
  repTier: el => { const all = db.settings.repPlans = db.settings.repPlans || {}, p = all[el.dataset.k] = all[el.dataset.k] || {}; p.tier = el.value; const t = REP_TIERS.find(x => x[0] === el.value); if (t && t[2] != null) p.epc = t[2]; runLog('settings', `Rep plan ${el.dataset.k}: ${t ? t[1] : el.value} (${me()})`); save(); render(); },
  repPlan: el => { const all = db.settings.repPlans = db.settings.repPlans || {}, p = all[el.dataset.k] = all[el.dataset.k] || {}; p[el.dataset.f] = el.value === '' ? '' : num(el.value); if (el.dataset.f === 'epc') p.tier = (REP_TIERS.find(x => x[2] != null && Math.abs(x[2] - num(el.value)) < 1e-9) || ['custom'])[0]; runLog('settings', `Rep plan ${el.dataset.k}: ${el.dataset.f} = ${el.value || 'default'} (${me()})`); save(); render(); },
});
// Datos del proyecto para la comisión por EPC (en la ventana de comisión).
function commEpcInputs(j, s) {
  if (!s || s.rule.basis !== 'epc') return '';
  const i = j.commIn || {}, e = s.epc;
  return `<div class="grid g2 mt" style="gap:8px">
    <label class="f">System size (W)<input class="inp" type="number" data-cm="watts" value="${esc(i.watts || '')}" placeholder="${e.watts || 'from specs (DC kW)'}"></label>
    <label class="f">Sold EPC ($/W)<input class="inp" type="number" step="0.001" data-cm="soldEpc" value="${esc(i.soldEpc || '')}" placeholder="${e.sold ? e.sold.toFixed(3) : ''}"></label>
    <label class="f">Other deductions ($)<input class="inp" type="number" step="0.01" data-cm="deduct" value="${esc(i.deduct || '')}" placeholder="0"></label>
    <label class="f">Bonus, e.g. battery ($)<input class="inp" type="number" step="0.01" data-cm="bonus" value="${esc(i.bonus || '')}" placeholder="0"></label>
    <label class="check" style="grid-column:1/-1"><input type="checkbox" data-cm="companyLead" ${i.companyLead ? 'checked' : ''}><span>Company-generated lead (rep gets ${num(s.rule.companyPct) || 30}%)</span></label>
  </div><p class="small muted">Baseline ${e.base.toFixed(2)} from ${esc(s.rep || 'the rule')}’s plan · adders on this project ${money2(e.adders)}.</p>`;
}

/* ═════════════ Inicio por rol y menú simplificado ═════════════ */
// Lo esencial de cada rol va arriba; lo demás queda en “More”.
const NAV_ITEMS = Object.fromEntries(NAV.filter(n => n[0] !== 'sec').map(n => [n[0], n]));
NAV_ITEMS.home = ['home', '⌂', 'Home']; NAV_ITEMS.money = ['money', '$', 'Money'];
NAV_ITEMS.mywork = ['mywork', '☰', 'Inbox'];
const NAV_PRIMARY = {
  owner: ['home', 'mywork', 'pipeline', 'jobs', 'schedule', 'customers', 'money'],
  admin: ['home', 'mywork', 'pipeline', 'jobs', 'schedule', 'customers', 'money'],
  sales: ['home', 'pipeline', 'quote', 'customers', 'estimates', 'tasks', 'mycomm'],
  tech: ['home', 'schedule', 'jobs', 'field'], sub: ['home', 'schedule', 'jobs', 'field'],
  ops: ['home', 'mywork', 'schedule', 'jobs', 'permits', 'customers', 'purchasing'],
  office: ['home', 'mywork', 'schedule', 'jobs', 'customers', 'invoices', 'permits'],
  finance: ['home', 'money', 'invoices', 'commissions', 'accounting', 'purchasing'],
  purchasing: ['home', 'purchasing', 'jobs', 'schedule', 'pricebook'],
  ops_manager: ['home', 'schedule', 'jobs', 'permits', 'purchasing', 'team', 'money'],
  sales_manager: ['home', 'pipeline', 'customers', 'estimates', 'tasks', 'team'],
  marketing: ['home', 'pipeline', 'customers', 'workflows', 'tasks'],
  scheduler: ['home', 'schedule', 'jobs', 'permits', 'customers'],
};
// Rol para tableros: los roles nuevos usan el tablero de su rol base (ops o sales).
const myRole = () => cloud.on ? (ROLE_PERSONA[cloud.role] || cloud.role) : 'owner';
// renderNav: see the Tasquill redesign section (end of file).

// ── Piezas comunes ──
const homeList = (title, items, empty, more) => `<div class="card"><div class="card-h"><h3>${title} <span class="muted small">${items.length}</span></h3>${more || ''}</div><div class="card-b home-list">${items.length ? items.slice(0, 8).join('') : `<div class="small muted">${empty}</div>`}${items.length > 8 ? `<div class="small muted mt">+${items.length - 8} more</div>` : ''}</div></div>`;
const homeRow = (href, main, sub, right = '') => `<a class="home-row" href="${href}"><div style="min-width:0;flex:1"><div class="b home-main">${main}</div><div class="small muted home-sub">${sub}</div></div>${right}</a>`;
const greet = () => { const h = new Date().getHours(), n = cloud.on ? ((tech(cloud.techId) || {}).name || (cloud.user && cloud.user.email) || '') : ''; return `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}${n ? ', ' + esc(String(n).split(/[ @]/)[0]) : ''}`; };
const fT = d => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const mapsUrl = c => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent([c.address, c.city, c.zip].filter(Boolean).join(', '));
const leadNext = l => { try { return nextStep(l); } catch (e) { return null; } };
const leadLate = l => { const n = leadNext(l); return !!(n && n.late); };

// ── Técnico: hoy, en orden, con botones grandes ──
function homeTech() {
  const tid = cloud.techId, today = new Date(), mine = j => !tid || (j.techIds || []).includes(tid);
  const jobs = db.jobs.filter(j => j.start && j.status !== 'cancelled' && mine(j)).sort((a, b) => new Date(a.start) - new Date(b.start));
  const todayJobs = jobs.filter(j => sameDay(j.start, today)), next = jobs.filter(j => new Date(j.start) > addDays(sod(today), 1) && new Date(j.start) < addDays(sod(today), 8));
  const canPhotos = routeAllowed('photos'), canWo = routeAllowed('wo');
  return head(greet(), `${todayJobs.length ? `${todayJobs.length} job${todayJobs.length > 1 ? 's' : ''} today` : 'No jobs today'}${tid || !cloud.on ? '' : ' · your login isn’t linked to a Team profile yet'}`) + `
  <div class="today-list">${todayJobs.map((j, i) => { const c = cust(j.customerId); return `<div class="card today-job"><div class="card-b">
    <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px"><div style="min-width:0"><div class="today-time">${i + 1} · ${fT(j.start)} · ${num(j.duration)}h</div><div class="today-cust">${esc(c.name)}</div><div class="small muted">${esc(j.title)} · ${esc([c.address, c.city].filter(Boolean).join(', '))}</div></div>${pill(JOB_ST, j.status)}</div>
    <div class="today-btns"><a class="btn big" href="${mapsUrl(c)}" target="_blank" rel="noopener">🧭 Navigate</a>${c.phone ? `<a class="btn big" href="tel:${esc(c.phone)}">✆ Call</a>` : ''}${canWo ? `<a class="btn big primary" href="#/wo/${j.id}">Open job</a>` : ''}${canPhotos ? `<a class="btn big" href="#/photos/${j.id}">📷 Photos</a>` : ''}</div>
  </div></div>`; }).join('') || '<div class="card"><div class="card-b empty">Nothing scheduled for you today.</div></div>'}</div>
  <div class="mt">${homeList('Next 7 days', next.map(j => { const c = cust(j.customerId); return homeRow(canWo ? `#/wo/${j.id}` : '#/schedule', `${fDay(j.start)} · ${fT(j.start)} — ${esc(c.name)}`, `${esc(j.title)} · ${esc(c.city || '')}`); }), 'Nothing else scheduled this week.')}</div>`;
}

// ── Vendedor: qué hacer hoy, deals atorados y comisiones ──
function homeSales() {
  const tid = cloud.techId, mine = l => !cloud.on || cloud.role !== 'sales' || !tid || l.owner === tid || String(l.createdBy || '').toLowerCase() === me();
  const leads = db.leads.filter(mine), open = leads.filter(l => !CLOSED.includes(l.stage)), month = ymd(new Date()).slice(0, 7);
  const won = leads.filter(l => l.stage === 'won' && String(l.stageAt || '').slice(0, 7) === month);
  const todo = open.filter(l => { const n = leadNext(l); return n && (n.late || n.due === ymd(new Date())); }).sort((a, b) => String((leadNext(a) || {}).due).localeCompare(String((leadNext(b) || {}).due)));
  const stuck = open.filter(l => ageCls(l) === 'bad' && !todo.includes(l)), none = open.filter(l => !leadNext(l));
  const row = l => { const c = cust(l.customerId), n = leadNext(l); return homeRow(`#/pipeline`, `${esc(c.name)} <span class="muted small">· ${money(l.value)}</span>`, `${esc(leadStageName(l))}${n ? ` · ${n.late ? '<span class="down">⚠ ' : ''}${esc(n.text)}${n.due ? ' · ' + shortDay(n.due) : ''}${n.late ? '</span>' : ''}` : ''}`, `<span class="age ${ageCls(l)}">${daysIn(l)}d</span>`).replace('href="#/pipeline"', `href="#/pipeline" data-act="homeDeal" data-id="${l.id}"`); };
  return head(greet(), 'Your deals, what to do today and your commissions', `<button class="btn primary" data-act="newLead">＋ New deal</button>`) + `
  <div class="grid g4 mb">${kpi('Open deals', open.length, money(sumBy(open, l => num(l.value))))}${kpi('To do today', todo.length, todo.filter(leadLate).length ? `<span class="down">${todo.filter(leadLate).length} overdue</span>` : 'on track')}${kpi('Won this month', won.length, money(sumBy(won, l => num(l.value))))}<div class="card kpi"><div class="l">Commissions owed to you</div><div class="v" id="homeComm">…</div><div class="s"><a href="#/mycomm">See details</a></div></div></div>
  <div class="grid g2">${homeList('Do today', todo.map(row), 'Nothing due today 🎉')}${homeList('Stuck too long in their stage', stuck.map(row), 'No stuck deals.')}</div>
  ${none.length ? `<div class="mt">${homeList('Deals without a next step', none.map(row), '')}</div>` : ''}`;
}
// ── Oficina / operaciones: lo que está atorado ──
function homeOps() {
  const t = ymd(new Date()), unsched = db.jobs.filter(j => j.status === 'unscheduled' || (!j.start && j.status !== 'cancelled' && j.status !== 'completed'));
  const today = db.jobs.filter(j => j.start && sameDay(j.start, new Date()) && j.status !== 'cancelled').sort((a, b) => new Date(a.start) - new Date(b.start));
  const permits = db.permits.filter(p => ['todo', 'rejected', 'submitted'].includes(p.status));
  const overdue = db.invoices.filter(i => invStatus(i) === 'overdue'), tasks = (db.tasks || []).filter(x => !x.done && x.due && x.due <= t);
  let alerts = []; try { alerts = alertsAll().filter(a => !a.acked && a.sev !== 'info'); } catch (e) { alerts = []; }
  return head(greet(), 'What needs attention today', `<button class="btn" data-act="newJob">＋ Project</button><button class="btn primary" data-act="newLead">＋ New deal</button>`) + `
  <div class="grid g4 mb">${kpi('Jobs today', today.length, `${today.filter(j => j.status === 'completed').length} done`)}${kpi('To schedule', unsched.length, '<a href="#/schedule">Open schedule</a>')}${kpi('Permits in progress', permits.length, `${permits.filter(p => p.status === 'rejected').length} rejected`)}${kpi('Overdue invoices', overdue.length, money(sumBy(overdue, invBal)))}</div>
  <div class="grid g2">
    ${homeList('Today on the schedule', today.map(j => { const c = cust(j.customerId); return homeRow(`#/job/${j.id}`, `${fT(j.start)} — ${esc(c.name)}`, `${esc(j.title)} · ${esc((j.techIds || []).map(x => (tech(x) || {}).name).filter(Boolean).join(', ') || 'unassigned')}`, pill(JOB_ST, j.status)); }), 'No jobs today.')}
    ${homeList('Needs attention', [...alerts.map(a => homeRow('#/alerts', esc(a.title || ''), esc(a.text || '').slice(0, 90), `<span class="pill ${a.sev === 'bad' ? 'bad' : 'warn'}">!</span>`)), ...tasks.map(x => homeRow('#/tasks', esc(x.title), `Due ${shortDay(x.due)}${x.customerId ? ' · ' + esc(cust(x.customerId).name) : ''}`))], 'Nothing pending 🎉')}
    ${homeList('Projects to schedule', unsched.map(j => homeRow(`#/job/${j.id}`, `${esc(j.number || '')} · ${esc(cust(j.customerId).name)}`, esc(j.title))), 'Everything is scheduled.', '<a class="btn sm" href="#/schedule">Schedule</a>')}
    ${homeList('Permits in progress', permits.map(p => homeRow('#/permits', `${esc(p.type || p.kind || 'Permit')} · ${esc(p.town || p.municipality || '')}`, `${esc(p.status)}${p.jobId ? ' · ' + esc((db.jobs.find(j => j.id === p.jobId) || {}).number || '') : ''}`)), 'No permits in progress.')}
  </div>`;
}
// ── Dueño / admin: dinero, pipeline, instalaciones y alertas ──
function homeOwner() {
  const ws = weekStart(new Date()), we = addDays(ws, 7), month = ymd(new Date()).slice(0, 7);
  let paid = 0; try { paid = sumBy(allPayments().filter(p => ymd(new Date(p.date)).slice(0, 7) === month), p => num(p.amount)); } catch (e) { paid = 0; }
  const open = db.leads.filter(l => !CLOSED.includes(l.stage)), installs = db.jobs.filter(j => j.start && new Date(j.start) >= ws && new Date(j.start) < we && j.status !== 'cancelled');
  const ar = db.invoices.filter(i => !['void', 'draft'].includes(i.status) && invBal(i) > 0.009), overdue = ar.filter(i => invStatus(i) === 'overdue');
  const stuck = open.filter(l => ageCls(l) === 'bad').sort((a, b) => num(b.value) - num(a.value));
  let alerts = []; try { alerts = alertsAll().filter(a => !a.acked && a.sev !== 'info'); } catch (e) { alerts = []; }
  const won = db.leads.filter(l => l.stage === 'won' && String(l.stageAt || '').slice(0, 7) === month);
  return head(greet(), 'The business at a glance', `<button class="btn primary" data-act="newLead">＋ New deal</button>`) + `
  <div class="grid g4 mb">${kpi('Collected this month', money(paid), `${won.length} deals won · ${money(sumBy(won, l => num(l.value)))}`)}${kpi('Open pipeline', money(sumBy(open, l => num(l.value))), `${open.length} deals`)}${kpi('Jobs this week', installs.length, `${installs.filter(j => j.status === 'completed').length} completed`)}${kpi('Owed to us', money(sumBy(ar, invBal)), overdue.length ? `<span class="down">${money(sumBy(overdue, invBal))} overdue</span>` : 'nothing overdue')}</div>
  <div class="grid g2">
    ${homeList('Needs attention', alerts.map(a => homeRow('#/alerts', esc(a.title || ''), esc(a.text || '').slice(0, 90), `<span class="pill ${a.sev === 'bad' ? 'bad' : 'warn'}">!</span>`)), 'Nothing urgent 🎉', '<a class="btn sm" href="#/mywork">Inbox</a>')}
    ${homeList('Biggest stuck deals', stuck.map(l => homeRow('#/pipeline', `${esc(cust(l.customerId).name)} <span class="muted small">· ${money(l.value)}</span>`, `${esc(leadStageName(l))} · ${daysIn(l)} days · ${esc(leadOwnerName(l) || 'no owner')}`, `<span class="age bad">${daysIn(l)}d</span>`).replace('href="#/pipeline"', `href="#/pipeline" data-act="homeDeal" data-id="${l.id}"`)), 'No stuck deals.')}
    ${homeList('This week’s jobs', installs.sort((a, b) => new Date(a.start) - new Date(b.start)).map(j => homeRow(`#/job/${j.id}`, `${fDay(j.start)} — ${esc(cust(j.customerId).name)}`, `${esc(j.title)} · ${esc((j.techIds || []).map(x => (tech(x) || {}).name).filter(Boolean).join(', ') || 'unassigned')}`, pill(JOB_ST, j.status))), 'No jobs this week.', '<a class="btn sm" href="#/schedule">Schedule</a>')}
    ${homeList('Overdue invoices', overdue.map(i => homeRow(`#/invoice/${i.id}`, `${esc(i.number || '')} · ${esc(cust(i.customerId).name)}`, `Due ${shortDay(String(i.due || '').slice(0, 10))}`, `<b class="down">${money(invBal(i))}</b>`)), 'Nothing overdue.')}
  </div>`;
}
// ── Finanzas ──
function homeFinance() {
  const ar = db.invoices.filter(i => !['void', 'draft'].includes(i.status) && invBal(i) > 0.009), overdue = ar.filter(i => invStatus(i) === 'overdue');
  let comm = []; try { comm = db.jobs.flatMap(j => commsOf(projInit(j)).filter(c => c.status === 'approved').map(c => ({ j, c }))); } catch (e) { comm = []; }
  const bills = (db.bills || []).filter(b => !b.paidAt);
  return head(greet(), 'Money in, money out') + `
  <div class="grid g4 mb">${kpi('Receivables', money(sumBy(ar, invBal)), `${ar.length} invoices`)}${kpi('Overdue', money(sumBy(overdue, invBal)), `${overdue.length} invoices`)}${kpi('Commissions owed', money(sumBy(comm, x => x.c.amount)), `${comm.length} lines`)}${kpi('Bills to pay', bills.length, '<a href="#/purchasing">Purchasing</a>')}</div>
  <div class="grid g2">${homeList('Overdue invoices', overdue.map(i => homeRow(`#/invoice/${i.id}`, `${esc(i.number || '')} · ${esc(cust(i.customerId).name)}`, `Due ${shortDay(String(i.due || '').slice(0, 10))}`, `<b class="down">${money(invBal(i))}</b>`)), 'Nothing overdue.')}
  ${homeList('Commissions owed', comm.map(({ j, c }) => homeRow('#/commissions', `${esc(c.rep)} · ${money2(c.amount)}`, `${esc(j.number)} · ${esc(cust(j.customerId).name)}`)), 'Nothing owed.')}</div>`;
}
ROUTES.home = () => { const r = myRole(); return ['tech', 'sub'].includes(r) ? homeTech() : r === 'sales' ? homeSales() : ['ops', 'office', 'purchasing'].includes(r) ? homeOps() : r === 'finance' ? homeFinance() : homeOwner(); };
ROUTES['home:after'] = async () => {
  const el = $('#homeComm'); if (!el) return;
  try { const { data } = cloud.on ? await cloud.sb.rpc('opsboss_my_commissions') : { data: [] }; if ($('#homeComm')) $('#homeComm').textContent = money2(sumBy((data || []).filter(c => c.status === 'approved'), c => num(c.amount))); } catch (e) { if ($('#homeComm')) $('#homeComm').textContent = '—'; }
};
// “Money”: un solo lugar para finanzas, facturas, contabilidad, excepciones, comisiones y compras.
ROUTES.money = () => {
  const ar = db.invoices.filter(i => !['void', 'draft'].includes(i.status) && invBal(i) > 0.009), overdue = ar.filter(i => invStatus(i) === 'overdue');
  let exN = 0; try { exN = exceptionsOpen().length; } catch (e) { exN = 0; }
  const tiles = [['finance', '◔', 'Finance', 'Project profitability, budgets and cash'], ['invoices', '$', 'Invoices & payments', `${money(sumBy(ar, invBal))} receivable · ${overdue.length} overdue`], ['commissions', '%', 'Commissions', 'Rep plans, approvals and payments'], ['purchasing', '⛟', 'Purchasing & bills', 'Purchase orders and vendor bills'], ['rebates', '🏷', 'Rebates & incentives', 'Mass Save, HEAT Loan, SMART — applied to paid'], ['accounting', '⚖', 'Accounting (QuickBooks)', 'Ledger and exports'], ['exceptions', '⚠', 'Exceptions', exN ? `${exN} open` : 'All clear']].filter(t => routeAllowed(t[0]));
  return head('Money', 'Everything about money in one place') + `<div class="grid g3">${tiles.map(([k, ic, t, s]) => `<a class="card money-tile" href="#/${k}"><div class="card-b"><div class="money-ic">${ic}</div><div class="b">${t}</div><div class="small muted">${s}</div></div></a>`).join('')}</div>`;
};
Object.assign(ACT, { homeDeal: el => { const l = db.leads.find(x => x.id === el.dataset.id); if (!l) return; state.filters.pipe = leadPipe(l); PV().open = l.id; location.hash = '#/pipeline'; render(); } });

/* ═════════════ Barra de avance del proyecto y línea de tiempo del cliente ═════════════ */
// Cuándo entró el proyecto a cada etapa (del historial “Stage: A → B”).
function stageDates(j) {
  projInit(j); const f = flowOf(j), out = {};
  [...(j.history || [])].reverse().forEach(h => { const m = /^Stage: (.+) → (.+?)(?: \(|$)/.exec(h.text || ''); if (m) { const s = f.find(x => x[1] === m[2]); if (s) out[s[0]] = h.ts; } });
  if (f[0] && !out[f[0][0]]) out[f[0][0]] = j.createdAt || '';
  return out;
}
function projProgress(j, compact) {
  projInit(j); const f = flowOf(j); if (!f.length) return '';
  const closed = j.ops.closed || j.status === 'completed' && stageIdx(j) === f.length - 1, cur = closed ? f.length : Math.max(0, stageIdx(j)), dates = stageDates(j);
  const since = dates[f[cur] ? f[cur][0] : ''] || j.ops.stageAt, days = since ? Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 864e5)) : null;
  const pct = Math.round(cur / f.length * 100);
  return `<div class="pp ${compact ? 'compact' : ''}"><div class="pp-top"><span class="b">${closed ? '✓ Complete' : `Step ${cur + 1} of ${f.length}: ${esc(f[cur][1])}`}</span><span class="small muted">${closed ? '' : days != null ? `${days} day${days === 1 ? '' : 's'} in this step · ` : ''}${pct}%</span></div>
    <div class="pp-steps">${f.map(([k, l], i) => `<div class="pp-step ${i < cur ? 'done' : i === cur ? 'cur' : ''}" title="${esc(l)}${dates[k] ? ' · ' + shortDay(ymd(new Date(dates[k]))) : ''}"><div class="pp-dot">${i < cur ? '✓' : i + 1}</div><div class="pp-lbl">${esc(l)}</div>${!compact && dates[k] && i <= cur ? `<div class="pp-date">${shortDay(ymd(new Date(dates[k])))}</div>` : ''}</div>`).join('')}</div></div>`;
}
// Barra de avance arriba de cada proyecto.
const _jobV2 = ROUTES.job;
ROUTES.job = id => { const html = _jobV2(id), j = db.jobs.find(x => x.id === id); if (!j) return html; const bar = `<div class="card mb"><div class="card-b">${projProgress(j)}</div></div>`; const i = html.indexOf('<div class="tabs'); return i > 0 ? html.slice(0, i) + bar + html.slice(i) : bar + html; };

// ── Línea de tiempo: todo lo que pasó con el cliente, en un solo lugar ──
const TL_KINDS = { note: ['📝', 'Note'], call: ['✆', 'Call'], sms: ['✉', 'Text'], email: ['@', 'Email'], visit: ['🏠', 'Visit'] };
const TL_FILTERS = [['all', 'All'], ['talk', 'Notes & calls'], ['sales', 'Sales'], ['project', 'Projects'], ['money', 'Money'], ['files', 'Photos & docs']];
function custEvents(c) {
  const ev = [], add = (ts, cat, ic, title, sub, href) => { if (ts) ev.push({ ts: String(ts), cat, ic, title, sub: sub || '', href: href || '' }); };
  add(c.createdAt, 'sales', '★', 'Became a customer', srcEN(c.source) ? `Source: ${srcEN(c.source)}` : '');
  (c.log || []).forEach(x => { const k = TL_KINDS[x.kind] || TL_KINDS.note; add(x.ts, 'talk', k[0], `${k[1]}${x.by ? ' · ' + x.by : ''}`, x.text); });
  (c.consentLog || []).forEach(x => add(x.ts, 'talk', '⚑', 'Communication preference', x.text));
  db.leads.filter(l => l.customerId === c.id).forEach(l => {
    add(l.createdAt, 'sales', '⇶', `Deal created: ${l.title || ''}`, [srcEN(l.source), money(l.value)].filter(Boolean).join(' · '), `#/deal/${l.id}`);
    (l.history || []).forEach(h => { if (/^Imported from HubSpot/.test(h.text || '')) return; const doc = /^Document uploaded/.test(h.text || ''); add(h.ts, doc ? 'files' : /^Stage /.test(h.text || '') ? 'sales' : 'talk', doc ? '📎' : /^Stage /.test(h.text || '') ? '→' : '📝', `${l.title || 'Deal'}${h.by ? ' · ' + h.by : ''}`, h.text, `#/deal/${l.id}`); });
  });
  db.estimates.filter(e => e.customerId === c.id).forEach(e => {
    add(e.createdAt, 'sales', '✎', `Estimate ${e.number || ''} created`, e.title, `#/estimate/${e.id}`);
    add(e.sentAt, 'sales', '✉', `Estimate ${e.number || ''} sent`, '', `#/estimate/${e.id}`);
    add(e.approvedAt || e.signedAt, 'sales', '✍', `Estimate ${e.number || ''} approved`, e.signedBy ? `Signed by ${e.signedBy}` : '', `#/estimate/${e.id}`);
  });
  db.jobs.filter(j => j.customerId === c.id).forEach(j => {
    add(j.createdAt, 'project', '⚒', `Project ${j.number || ''} created`, j.title, `#/job/${j.id}`);
    (j.history || []).forEach(h => add(h.ts, /commission/i.test(h.text || '') ? 'money' : 'project', /^Stage/.test(h.text || '') ? '→' : '⚒', `${j.number || 'Project'}${h.by ? ' · ' + h.by : ''}`, h.text, `#/job/${j.id}`));
    const byDay = {}; (j.reqPhotos || []).forEach(s => { const k = String(s.takenAt || '').slice(0, 10) + '|' + shotPack(j, s); (byDay[k] = byDay[k] || []).push(s); });
    Object.entries(byDay).forEach(([k, list]) => add(list[0].takenAt, 'files', '📷', `${list.length} photo${list.length > 1 ? 's' : ''} · ${PHOTO_PACKS[k.split('|')[1]] || ''}`, `${j.number || ''} · ${list.slice(0, 3).map(s => s.label).join(', ')}${list.length > 3 ? '…' : ''}`, `#/photos/${j.id}`));
    (j.docs || []).forEach(d => add(d.ts, 'files', '📎', `Document: ${d.name}`, `${j.number || ''}${d.byName ? ' · ' + d.byName : ''}`, `#/job/${j.id}`));
    if (j.start && j.status !== 'unscheduled') add(j.start, 'project', '▦', `${j.status === 'completed' ? 'Work done' : 'Scheduled'}: ${j.title || ''}`, `${fDay(j.start)} · ${(j.techIds || []).map(x => (tech(x) || {}).name).filter(Boolean).join(', ') || 'unassigned'}`, `#/job/${j.id}`);
  });
  db.leads.filter(l => l.customerId === c.id).forEach(l => (l.docs || []).forEach(d => add(d.ts, 'files', '📎', `Document: ${d.name}`, `${l.title || ''}${d.byName ? ' · ' + d.byName : ''}`, `#/deal/${l.id}`)));
  db.invoices.filter(i => i.customerId === c.id).forEach(i => {
    add(i.createdAt || i.date, 'money', '$', `Invoice ${i.number || ''}`, `${money2(invTotal(i))}${i.due ? ' · due ' + String(i.due).slice(0, 10) : ''}`, `#/invoice/${i.id}`);
    (i.payments || []).forEach(p => add(p.date, 'money', '✓', `Payment received ${money2(num(p.amount))}`, `${i.number || ''}${p.method ? ' · ' + p.method : ''}`, `#/invoice/${i.id}`));
  });
  (db.tasks || []).filter(t => t.customerId === c.id).forEach(t => { if (t.done) add(t.doneAt || t.createdAt, 'talk', '☑', `Done: ${t.title}`, ''); else add(t.createdAt, 'talk', '☐', `Task: ${t.title}`, t.due ? `Due ${shortDay(t.due)}` : ''); });
  (db.appts || []).filter(a => a.customerId === c.id).forEach(a => add(a.start, 'sales', '📅', `Visit ${a.status === 'cancelled' ? 'cancelled' : 'booked'}`, `${fDay(a.start)} ${fT(a.start)}${a.title ? ' · ' + a.title : ''}`));
  (db.tickets || []).filter(t => t.customerId === c.id).forEach(t => add(t.createdAt, 'project', '🛠', `Service ticket: ${t.title || t.subject || ''}`, t.status || '', t.id ? `#/ticket/${t.id}` : ''));
  return ev.sort((a, b) => b.ts.localeCompare(a.ts));
}
function custTimeline(c) {
  const f = (state.tabs.tlf || 'all'), all = custEvents(c), list = all.filter(e => f === 'all' || e.cat === f), cap = state.tabs.tlMore === c.id ? 400 : 60;
  const jobs = db.jobs.filter(j => j.customerId === c.id && j.status !== 'cancelled');
  let day = '';
  return `${jobs.length ? `<div class="grid ${jobs.length > 1 ? 'g2' : ''} mb">${jobs.map(j => `<div class="card"><div class="card-h"><h3><a href="#/job/${j.id}">${esc(j.number || '')}</a> · ${esc(j.title || '')}</h3>${divPill(j.division)}</div><div class="card-b">${projProgress(j, true)}</div></div>`).join('')}</div>` : ''}
  <div class="card"><div class="card-b">
    <form id="tlForm" class="tl-form"><select class="inp" name="kind" style="width:auto">${Object.entries(TL_KINDS).map(([k, [ic, l]]) => `<option value="${k}">${ic} ${l}</option>`).join('')}</select><input class="inp" name="text" placeholder="Log a call, text, visit or note…" style="flex:1"><button class="btn primary">Add</button></form>
    <div class="tl-filters">${TL_FILTERS.map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="tlFilter" data-v="${k}">${l}<span class="muted"> ${k === 'all' ? all.length : all.filter(e => e.cat === k).length}</span></button>`).join('')}</div>
    <div class="tl">${list.slice(0, cap).map(e => { const d = ymd(new Date(e.ts)), hdr = d !== day ? `<div class="tl-day">${new Date(e.ts).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</div>` : ''; day = d;
      return `${hdr}<div class="tl-item tl-${e.cat}"><div class="tl-ic">${e.ic}</div><div class="tl-body"><div class="tl-title">${e.href ? `<a href="${e.href}">${esc(e.title)}</a>` : esc(e.title)}</div>${e.sub ? `<div class="small muted tl-sub">${esc(e.sub)}</div>` : ''}</div><div class="small muted">${/T\d/.test(e.ts) && !/T00:00(:00(\.0+)?)?(Z|[+-]00:?00)?$/.test(e.ts) && new Date(e.ts).getHours() + new Date(e.ts).getMinutes() > 0 ? fT(e.ts) : ''}</div></div>`; }).join('') || '<div class="empty">Nothing here yet.</div>'}
    ${list.length > cap ? `<button class="btn sm mt" data-act="tlMore" data-id="${c.id}">Show ${list.length - cap} older</button>` : ''}</div>
  </div></div>`;
}
const _custV3 = ROUTES.customer;
ROUTES.customer = id => {
  const c = byId('customers', id); if (!c) return _custV3(id);
  if (!state.tabs.cust) state.tabs.cust = 'timeline';
  let html = _custV3(id); const on = state.tabs.cust === 'timeline';
  html = html.replace('<div class="tabs">', `<div class="tabs"><button data-act="tab" data-t="cust" data-v="timeline" class="${on ? 'on' : ''}">🕒 Timeline</button>`);
  return on ? html + custTimeline(c) : html;
};
ROUTES['customer:after'] = (prev => id => {
  if (prev) prev(id);
  const f = $('#tlForm'), c = byId('customers', id); if (!f || !c) return;
  f.onsubmit = ev => { ev.preventDefault(); const t = f.text.value.trim(); if (!t) return; c.log = [{ ts: iso(new Date()), by: (tech(cloud.techId) || {}).name || me(), kind: f.kind.value, text: t }, ...(c.log || [])].slice(0, 500); save(); render(); toast('Added to the timeline'); };
})(ROUTES['customer:after']);
Object.assign(ACT, {
  tlFilter: el => { state.tabs.tlf = el.dataset.v; render(); },
  tlMore: el => { state.tabs.tlMore = el.dataset.id; render(); },
});

/* ═════════════ Permisos, interconexión y PTO: días límite, seguimiento y tiempos por municipio / utility ═════════════ */
const PERMIT_SLA_DEFAULT = { 'Building': 14, 'Electrical': 10, 'Roofing': 7, 'Mechanical': 10, 'Utility interconnection': 30, 'PTO (Permission to Operate)': 21, 'HOA': 30 };
const STD_PERMITS = { solar: ['Building', 'Electrical', 'Utility interconnection', 'PTO (Permission to Operate)'], hvac: ['Mechanical', 'Electrical'], roofing: ['Roofing'] };
const isUtilityPermit = p => /interconnection|PTO/i.test(p.type || '');
const permitSlaDefault = type => num(((db.settings.permitSla || {})[type])) || PERMIT_SLA_DEFAULT[type] || 14;
// Tiempo real que tarda cada municipio / utility (permisos aprobados con fecha de envío y de aprobación).
function permitTurnaround() {
  const m = {};
  db.permits.filter(p => p.submitted && p.approvedAt).forEach(p => { const k = `${p.type}|${String(p.jurisdiction || '').trim().toLowerCase()}`, d = Math.max(0, Math.round((parseLocal(p.approvedAt) - parseLocal(p.submitted)) / DAY)); (m[k] = m[k] || { type: p.type, jurisdiction: p.jurisdiction, days: [] }).days.push(d); });
  return Object.values(m).map(x => ({ ...x, n: x.days.length, avg: Math.round(x.days.reduce((s, d) => s + d, 0) / x.days.length), max: Math.max(...x.days) })).sort((a, b) => b.avg - a.avg);
}
// Días límite del permiso: lo que suele tardar ese municipio / utility (3+ casos) o el límite por tipo.
function permitSla(p) { const t = permitTurnaround().find(x => x.type === p.type && String(x.jurisdiction || '').trim().toLowerCase() === String(p.jurisdiction || '').trim().toLowerCase() && x.n >= 3); return t ? Math.max(t.avg, 1) : permitSlaDefault(p.type); }
const permitDays = p => p.submitted ? Math.max(0, Math.floor((Date.now() - parseLocal(p.submitted, '00:00')) / DAY)) : 0;
const permitWaiting = p => p.status === 'submitted';
const permitLate = p => permitWaiting(p) && permitDays(p) > permitSla(p);
// Permisos estándar del proyecto según el servicio (no duplica los que ya existen).
function ensureStdPermits(j) {
  const c = cust(j.customerId), have = new Set(db.permits.filter(p => p.jobId === j.id).map(p => p.type)), util = (j.specs && j.specs.utility) || (c.property && c.property.utility) || '';
  const add = (STD_PERMITS[j.division] || []).filter(t => !have.has(t)).map(t => ({ id: uid(), jobId: j.id, type: t, jurisdiction: /interconnection|PTO/i.test(t) ? (util || 'Utility') : (c.city || 'Town'), status: 'todo', number: '', submitted: '', notes: '', createdAt: iso(new Date()) }));
  db.permits.push(...add); if (add.length) hist(j, `Standard permits added: ${add.map(p => p.type).join(', ')}`);
  return add.length;
}
function permitRow(p) {
  const j = db.jobs.find(x => x.id === p.jobId), sla = permitSla(p), d = permitDays(p), pct = Math.min(100, Math.round(d / sla * 100)), late = permitLate(p);
  const blocked = /PTO/i.test(p.type) && j && db.permits.some(x => x.jobId === j.id && /Building|Electrical/.test(x.type) && !['passed', 'approved'].includes(x.status));
  const fu = (p.followUps || [])[0];
  return `<tr class="${late ? 'prow-late' : ''}"><td><div class="b">${esc(p.type)}</div>${blocked && p.status === 'todo' ? '<div class="small muted">after inspection passes</div>' : ''}</td>
    <td>${j ? `<a href="#/job/${j.id}">${esc(j.number || '')}</a> · ${esc(cust(j.customerId).name)}` : '—'}</td><td>${esc(p.jurisdiction || '')}${p.number ? `<div class="small muted">#${esc(p.number)}</div>` : ''}</td>
    <td style="min-width:150px">${permitWaiting(p) ? `<div class="small ${late ? 'down b' : ''}">${d} of ~${sla} days${late ? ' · late' : ''}</div><div class="progress"><div style="width:${pct}%;background:${late ? 'var(--bad)' : pct > 75 ? 'var(--warn)' : 'var(--ok)'}"></div></div>` : p.status === 'approved' || p.status === 'passed' ? `<span class="small up">${p.approvedAt ? 'Approved ' + shortDay(p.approvedAt) : 'Approved'}${p.submitted && p.approvedAt ? ` · ${Math.round((parseLocal(p.approvedAt) - parseLocal(p.submitted)) / DAY)} days` : ''}</span>` : '<span class="small muted">—</span>'}</td>
    <td class="small">${fu ? `${shortDay(ymd(new Date(fu.ts)))}: ${esc(fu.text).slice(0, 60)}` : '<span class="muted">—</span>'}${p.nextFollowUp ? `<div class="${p.nextFollowUp <= ymd(new Date()) ? 'down b' : 'muted'}">Next: ${shortDay(p.nextFollowUp)}</div>` : ''}</td>
    <td><select class="inp sm" data-act-input="permitSt" data-id="${p.id}">${Object.entries(PERMIT_ST).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></td>
    <td class="right" style="white-space:nowrap">${portalButtons(p.jurisdiction, isUtilityPermit(p))}<button class="btn sm" data-act="permitFollow" data-id="${p.id}" title="Log a follow-up call or email">☎</button><button class="btn sm ghost" data-act="editPermit" data-id="${p.id}" title="Edit">✎</button></td></tr>`;
}
ROUTES.permits = () => {
  const list = db.permits.filter(p => { const j = db.jobs.find(x => x.id === p.jobId); return !j || divOK(j); });
  const us = list.filter(p => ['todo', 'rejected'].includes(p.status)), them = list.filter(permitWaiting).sort((a, b) => permitDays(b) / permitSla(b) - permitDays(a) / permitSla(a));
  const insp = list.filter(p => p.status === 'inspection'), done = list.filter(p => ['approved', 'passed'].includes(p.status) && (!p.approvedAt || daysSince(p.approvedAt) <= 30));
  const late = them.filter(permitLate), ta = permitTurnaround(), recent = list.filter(p => p.approvedAt && p.submitted && daysSince(p.approvedAt) <= 90);
  const avg = recent.length ? Math.round(recent.reduce((s, p) => s + (parseLocal(p.approvedAt) - parseLocal(p.submitted)) / DAY, 0) / recent.length) : null;
  const table = (rows, empty) => `<div class="table-wrap"><table><thead><tr><th>Type</th><th>Project</th><th>Town / utility</th><th>Waiting</th><th>Last follow-up</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(permitRow).join('') || `<tr><td colspan="7"><div class="empty">${empty}</div></td></tr>`}</tbody></table></div>`;
  return head('Permits, interconnection & PTO', 'What is waiting on us, what is waiting on the town or utility, and how long each one usually takes', `<button class="btn" data-act="permitSlaEdit">Day limits</button><button class="btn primary" data-act="newPermit">＋ Permit</button>`) + `
  <div class="grid g4 mb">${kpi('Waiting on us', us.length, `${us.filter(p => p.status === 'rejected').length} need corrections`)}${kpi('Waiting on town / utility', them.length, late.length ? `<span class="down">${late.length} past the usual time</span>` : 'all within time')}${kpi('Inspections scheduled', insp.length)}${kpi('Avg. days to approval', avg == null ? '—' : avg, 'last 90 days')}</div>
  ${portalDirectory()}<div class="card mb"><div class="card-h"><h3>⚑ Waiting on us <span class="muted small">${us.length}</span></h3><span class="small muted">To submit or correct</span></div>${table(us, 'Nothing to submit.')}</div>
  <div class="card mb"><div class="card-h"><h3>⏳ Waiting on the town / utility <span class="muted small">${them.length}</span></h3><span class="small muted">Sorted by how late they are</span></div>${table(them, 'Nothing waiting.')}</div>
  ${insp.length ? `<div class="card mb"><div class="card-h"><h3>🔎 Inspections <span class="muted small">${insp.length}</span></h3></div>${table(insp, '')}</div>` : ''}
  <div class="grid g2"><div class="card"><div class="card-h"><h3>✓ Approved (last 30 days) <span class="muted small">${done.length}</span></h3></div>${table(done, 'None yet.')}</div>
  <div class="card"><div class="card-h"><h3>How long each town / utility takes</h3></div><div class="table-wrap"><table><thead><tr><th>Town / utility</th><th>Type</th><th class="right">Cases</th><th class="right">Avg days</th><th class="right">Slowest</th></tr></thead><tbody>${ta.map(t => `<tr><td>${esc(t.jurisdiction || '')}</td><td>${esc(t.type)}</td><td class="right">${t.n}</td><td class="right b">${t.avg}</td><td class="right">${t.max}</td></tr>`).join('') || '<tr><td colspan="5"><div class="empty">Builds up as permits get approved. With 3+ cases, the town’s real average becomes its day limit.</div></td></tr>'}</tbody></table></div></div></div>`;
};
function permitFollowModal(p) {
  const j = db.jobs.find(x => x.id === p.jobId);
  form({ title: `Follow up · ${esc(p.type)} · ${esc(p.jurisdiction || '')}`, saveLabel: 'Log follow-up', fields: [
    { k: 'text', label: 'What happened (who you talked to, what they said)', type: 'textarea', full: true, required: true },
    { k: 'next', label: 'Next follow-up', type: 'date', value: ymd(addDays(new Date(), 3)) },
    { k: 'number', label: 'Application / permit # (if you got it)', value: p.number || '' },
  ], onSave(v) {
    p.followUps = [{ ts: iso(new Date()), by: (tech(cloud.techId) || {}).name || me(), text: v.text }, ...(p.followUps || [])].slice(0, 100);
    p.nextFollowUp = v.next; if (v.number) p.number = v.number; p.updated = ymd(new Date());
    if (j) hist(j, `${p.type} (${p.jurisdiction || ''}) follow-up: ${v.text}`);
    const t = (db.tasks || []).find(x => x.id === p.fuTaskId && !x.done); if (t) { t.done = true; t.doneAt = iso(new Date()); }
  } });
}
Object.assign(ACT, {
  permitFollow: el => { const p = byId('permits', el.dataset.id); if (p) permitFollowModal(p); },
  stdPermits: el => { const j = byId('jobs', el.dataset.job); if (!j) return; const n = ensureStdPermits(j); save(); render(); toast(n ? `${n} permit${n > 1 ? 's' : ''} added` : 'This project already has its standard permits'); },
  permitSlaEdit: () => form({ title: 'Day limits by permit type', saveLabel: 'Save', fields: PERMIT_TYPES.map(t => ({ k: t, label: `${t} (days)`, type: 'number', value: permitSlaDefault(t) })), onSave(v) { db.settings.permitSla = Object.fromEntries(PERMIT_TYPES.map(t => [t, num(v[t]) || PERMIT_SLA_DEFAULT[t] || 14])); runLog('settings', `Permit day limits updated by ${me()}`); } }),
});
// Al pasarse del tiempo usual se crea UNA tarea de seguimiento por permiso enviado (sin duplicar entre equipos).
async function permitSweep() {
  for (const p of db.permits.filter(permitLate)) {
    if (p.fuTaskId && (db.tasks || []).some(t => t.id === p.fuTaskId)) continue;
    if (cloud.on) { try { const { data: mine } = await cloud.sb.rpc('opsboss_lock', { p_key: `permit-fu:${p.id}:${p.submitted}` }); if (!mine) continue; } catch (e) { continue; } }
    const j = db.jobs.find(x => x.id === p.jobId), id = uid();
    db.tasks.unshift({ id, title: `Follow up with ${p.jurisdiction || 'the town'} on the ${p.type} ${/permit/i.test(p.type) ? '' : 'request '}— ${permitDays(p)} days, usually ~${permitSla(p)}`.replace('  ', ' '), due: ymd(new Date()), assignee: '', done: false, customerId: j ? j.customerId : '', link: j ? { kind: 'job', id: j.id } : null, wf: 'Permit follow-up', createdAt: iso(new Date()) });
    p.fuTaskId = id; if (j) hist(j, `⏳ ${p.type} is past the usual ${permitSla(p)} days — follow-up task created`);
    save();
  }
}
// Línea de tiempo del cliente: también los permisos (enviado, aprobado, seguimientos).
custEvents = (base => c => {
  const ev = base(c), add = (ts, ic, title, sub, href) => { if (ts) ev.push({ ts: String(ts), cat: 'project', ic, title, sub: sub || '', href }); };
  db.permits.filter(p => { const j = db.jobs.find(x => x.id === p.jobId); return j && j.customerId === c.id; }).forEach(p => {
    add(p.submitted, '⚑', `${p.type} submitted`, `${p.jurisdiction || ''}${p.number ? ' · #' + p.number : ''}`, '#/permits');
    add(p.approvedAt, '✓', `${p.type} approved`, p.jurisdiction || '', '#/permits');
    (p.followUps || []).forEach(f => add(f.ts, '☎', `${p.type} follow-up · ${f.by || ''}`, f.text, '#/permits'));
  });
  return ev.sort((a, b) => b.ts.localeCompare(a.ts));
})(custEvents);

/* ═════════════ Setup: todo lo que falta configurar, en un solo lugar ═════════════ */
// Cada paso: estado (done / todo / optional), qué hacer y a dónde ir. Los de servidor se revisan al abrir la página.
let setupRemote = {};
function setupSteps() {
  const s = db.settings, ghl = cloud.ghl || {}, r = setupRemote;
  const techsWithLogin = db.techs.filter(t => t.email).length, members = (teamAcc && teamAcc.members) ? teamAcc.members.length : null;
  const hlLeads = db.leads.filter(l => l.via === 'highlevel').length, reps = Object.keys(s.repPlans || {}).length;
  return [
    { k: 'company', t: 'Company details', ok: !!(s.company && s.phone && s.license), why: 'Name, phone, license and address appear on estimates, invoices and the customer portal.', go: '#/settings', btn: 'Open Settings' },
    { k: 'team', t: 'Team and app access', ok: techsWithLogin > 0 && (members == null || members > 1), why: `Add your people in Team and invite them with their role (sales, operations, technicians…). ${members != null ? `${members} with access · ` : ''}${techsWithLogin} with a login email.`, go: '#/team', btn: 'Open Team' },
    { k: 'pipelines', t: 'Pipelines and stage rules', ok: !!s.pipelines, why: 'Your sales and installation pipelines, required fields per stage and day limits.', go: '#/pipelinesEdit', btn: 'Edit pipelines' },
    { k: 'hubspot', t: 'Import from HubSpot', ok: r.hubspot ? r.hubspot.imported >= 1 : null, opt: false, why: r.hubspot ? (r.hubspot.configured ? `${r.hubspot.imported} deals imported. Run it again any time to bring updates.` : 'Create a HubSpot Private App and add its token as HUBSPOT_TOKEN in Supabase, then run the import.') : 'Checking…', go: '#/settings', btn: 'HubSpot import' },
    { k: 'highlevel', t: 'HighLevel leads → Marketing Leads', ok: !!(ghl.webhookKey && hlLeads > 0), why: hlLeads ? `${hlLeads} leads received from HighLevel.` : ghl.webhookKey ? 'Paste the “New lead” webhook URL (Settings → HighLevel) in a HighLevel workflow (Contact Created / Form Submitted → Webhook POST).' : 'Connect HighLevel in Settings first.', go: '#/settings', btn: 'HighLevel settings' },
    { k: 'gcal', t: 'Google Calendar', ok: r.gcal ? (r.gcal.configured && (r.gcal.team || []).some(m => m.connected)) : null, why: r.gcal ? (!r.gcal.configured ? 'Create the Google OAuth client and add GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in Supabase (README → Google Calendar).' : `${(r.gcal.team || []).filter(m => m.connected).length} of ${(r.gcal.team || []).length} people connected. Each person connects in Settings.`) : 'Checking…', go: '#/settings', btn: 'Google Calendar' },
    { k: 'comm', t: 'Commission plans', ok: reps > 0, why: 'Choose each rep’s plan (Representative 3.30, Elite 3.00, Executive 2.65…) and their HVAC %.', go: '#/commissions', btn: 'Commissions' },
    { k: 'photos', t: 'Required photos', ok: !!(s.photoReqs && Object.keys(s.photoReqs).length), opt: true, why: 'Review the Site survey, Solar and HVAC photo checklists (defaults are already set).', go: '#/settings', btn: 'Photo checklists' },
    { k: 'qbo', t: 'QuickBooks', ok: r.qbo ? !!r.qbo.connected : null, opt: true, why: r.qbo ? (r.qbo.configured ? (r.qbo.connected ? 'Connected.' : 'Click Connect QuickBooks in Accounting.') : 'Add QBO_CLIENT_ID / QBO_CLIENT_SECRET in Supabase, then connect.') : 'Checking…', go: '#/accounting', btn: 'Accounting' },
    { k: 'stripe', t: 'Online payments (Stripe)', ok: !!s.paymentsEnabled, opt: true, why: 'Let customers pay invoices by card or ACH from the portal.', go: '#/settings', btn: 'Payments' },
    { k: 'ai', t: 'AI assistant', ok: !!s.aiEnabled, opt: true, why: 'Add ANTHROPIC_API_KEY in Supabase and turn it on in Settings.', go: '#/settings', btn: 'AI assistant' },
  ];
}
ROUTES.setup = () => {
  const steps = setupSteps(), req = steps.filter(x => !x.opt), done = req.filter(x => x.ok === true).length;
  const row = x => `<div class="setup-row ${x.ok === true ? 'done' : ''}"><div class="setup-ic">${x.ok === true ? '✓' : x.ok === null ? '…' : x.opt ? '○' : '!'}</div><div style="flex:1;min-width:0"><div class="b">${esc(x.t)} ${x.opt ? '<span class="pill">Optional</span>' : ''}</div><div class="small muted">${esc(x.why)}</div></div><a class="btn sm ${x.ok === true ? '' : 'primary'}" href="${x.go}">${esc(x.btn)}</a></div>`;
  return head('Setup', 'Everything to finish setting up Tasquill, in one place') + `
  <div class="card mb"><div class="card-b"><div class="row" style="justify-content:space-between"><b>${done} of ${req.length} essentials done</b><span class="small muted">${Math.round(done / req.length * 100)}%</span></div><div class="progress mt"><div style="width:${Math.round(done / req.length * 100)}%;background:var(--ok)"></div></div></div></div>
  <div class="card mb"><div class="card-h"><h3>Essentials</h3></div><div class="card-b">${steps.filter(x => !x.opt).map(row).join('')}</div></div>
  <div class="card"><div class="card-h"><h3>Optional</h3></div><div class="card-b">${steps.filter(x => x.opt).map(row).join('')}</div></div>`;
};
ROUTES['setup:after'] = async () => {
  if (!cloud.on) { if (!setupRemote.demo) { setupRemote = { demo: 1, hubspot: { configured: false, imported: 0 }, gcal: { configured: false, team: [] }, qbo: { configured: false, connected: false } }; render(); } return; }
  if (setupRemote.at && Date.now() - setupRemote.at < 30000) return;
  const [hs, gc, qb] = await Promise.all([hubspotCall('status').catch(() => ({ configured: false, imported: 0 })), gcalCall('status').catch(() => ({ configured: false, team: [] })), qboCall('status').catch(() => ({ configured: false, connected: false })), teamAccess().catch(() => null)]);
  setupRemote = { at: Date.now(), hubspot: hs, gcal: gc, qbo: qb };
  if (location.hash.startsWith('#/setup')) render();
};
// Aviso en el inicio del dueño mientras falten pasos esenciales.
const _homeOwnerV1 = homeOwner;
homeOwner = () => { const html = _homeOwnerV1(); if (!canAdmin()) return html; const req = setupSteps().filter(x => !x.opt), left = req.filter(x => x.ok === false).length; if (!left) return html; const banner = `<a class="card mb setup-banner" href="#/setup"><div class="card-b row" style="justify-content:space-between;gap:12px"><span><b>Finish setting up Tasquill</b> · ${left} essential step${left > 1 ? 's' : ''} left</span><span class="btn sm primary">Open Setup</span></div></a>`; const i = html.indexOf('<div class="grid g4 mb">'); return i > 0 ? html.slice(0, i) + banner + html.slice(i) : banner + html; };

/* ═════════════ Asistente diario: prioridades del día y mensajes de seguimiento listos para aprobar ═════════════ */
// Señales del día según el rol, con lo que la persona ya puede ver. Sin teléfonos, correos ni direcciones.
function briefSignals() {
  const r = myRole(), sales = r === 'sales' && (!cloud.on || cloud.role === 'sales'), tid = cloud.techId, out = [], today = ymd(new Date());
  const mineLead = l => !sales || !cloud.on || !tid || l.owner === tid || String(l.createdBy || '').toLowerCase() === me();
  const first = c => String(c.name || '').split(/\s+/)[0];
  const push = s => out.push({ id: 's' + out.length, ...s });
  if (['owner', 'admin', 'sales', 'office', 'ops'].includes(r)) {
    const open = db.leads.filter(l => mineLead(l) && !CLOSED.includes(l.stage));
    open.filter(l => ['new', 'warm'].includes(l.stage) && (Date.now() - new Date(l.createdAt || Date.now())) / 36e5 >= 24).forEach(l => { const c = cust(l.customerId); push({ type: 'new_lead_not_contacted', ref: { kind: 'lead', id: l.id }, customerId: c.id, title: `${first(c)} — new lead not contacted`, firstName: first(c), lang: c.lang, stage: leadStageName(l), days: Math.floor((Date.now() - new Date(l.createdAt)) / 864e5), value: num(l.value), detail: srcEN(l.source), canMessage: true, score: 90 + num(l.value) / 1e4 }); });
    open.filter(l => leadLate(l)).forEach(l => { const c = cust(l.customerId), n = leadNext(l); push({ type: 'overdue_next_step', ref: { kind: 'lead', id: l.id }, customerId: c.id, title: `${first(c)} — ${n.text}`, firstName: first(c), lang: c.lang, stage: leadStageName(l), days: daysIn(l), value: num(l.value), detail: `Next step was due ${n.due}`, canMessage: true, score: 70 + num(l.value) / 1e4 }); });
    open.filter(l => ageCls(l) === 'bad' && !leadLate(l)).forEach(l => { const c = cust(l.customerId); push({ type: 'stuck_deal', ref: { kind: 'lead', id: l.id }, customerId: c.id, title: `${first(c)} — stuck in ${leadStageName(l)}`, firstName: first(c), lang: c.lang, stage: leadStageName(l), days: daysIn(l), value: num(l.value), detail: `Usually ${stageLimit(l)} days in this stage`, canMessage: true, score: 50 + num(l.value) / 1e4 }); });
  }
  if (['owner', 'admin', 'office', 'ops'].includes(r)) {
    db.permits.filter(p => permitLate(p)).forEach(p => { const j = db.jobs.find(x => x.id === p.jobId), c = j ? cust(j.customerId) : {}; push({ type: 'late_permit', ref: { kind: 'job', id: p.jobId }, title: `${p.type} with ${p.jurisdiction || 'the town'} is late`, firstName: first(c), stage: p.type, days: permitDays(p), detail: `Usually ~${permitSla(p)} days${(p.followUps || [])[0] ? ' · last follow-up ' + String(p.followUps[0].ts).slice(0, 10) : ''}`, canMessage: false, score: 65 }); });
    db.jobs.filter(j => (j.status === 'unscheduled' || !j.start) && !['cancelled', 'completed'].includes(j.status) && daysSince(j.createdAt || new Date()) >= 3).forEach(j => { const c = cust(j.customerId); push({ type: 'project_not_scheduled', ref: { kind: 'job', id: j.id }, customerId: c.id, title: `${j.number || ''} ${first(c)} — not scheduled yet`, firstName: first(c), lang: c.lang, stage: stageLabel(j), days: daysSince(j.createdAt || new Date()), detail: j.title, canMessage: false, score: 55 }); });
    db.jobs.filter(j => { projInit(j); return (j.blockers || []).some(b => !b.resolvedAt); }).forEach(j => { const c = cust(j.customerId), b = j.blockers.find(x => !x.resolvedAt); push({ type: 'blocked_project', ref: { kind: 'job', id: j.id }, title: `${j.number || ''} blocked`, firstName: first(c), stage: stageLabel(j), days: daysSince(b.createdAt || b.ts || new Date()), detail: b.reason, canMessage: false, score: 75 }); });
  }
  if (canMoney() && ['owner', 'admin', 'finance', 'office'].includes(r)) {
    db.invoices.filter(i => invStatus(i) === 'overdue' && !i.disputed).forEach(i => { const c = cust(i.customerId); push({ type: 'overdue_invoice', ref: { kind: 'invoice', id: i.id }, customerId: c.id, title: `${i.number || ''} ${first(c)} — overdue`, firstName: first(c), lang: c.lang, stage: 'Invoice overdue', days: Math.floor((Date.now() - parseLocal(String(i.due).slice(0, 10))) / DAY), value: Math.round(invBal(i)), detail: `Balance ${money(invBal(i))}`, canMessage: true, score: 60 + invBal(i) / 1e4 }); });
  }
  (db.tasks || []).filter(t => !t.done && t.due && t.due < today && (!cloud.on || !tid || !['sales', 'tech', 'sub'].includes(cloud.role) || t.assignee === tid)).slice(0, 10).forEach(t => push({ type: 'overdue_task', ref: { kind: 'task', id: t.id }, title: t.title.replace(/\S+@\S+/g, ''), days: Math.floor((sod(new Date()) - parseLocal(t.due, '00:00')) / DAY), detail: '', canMessage: false, score: 40 }));
  // Un solo punto por registro: el más urgente.
  const best = new Map(); out.forEach(x => { const k = x.ref.kind + ':' + x.ref.id, b = best.get(k); if (!b || x.score > b.score) best.set(k, x); });
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, 25).map((s, i) => ({ ...s, id: 's' + i, key: s.type + ':' + s.ref.id }));
}
// Borradores sin IA (plantillas cortas).
function briefTemplate(s) {
  const co = db.settings.company || 'our team', es = s.lang === 'es', n = s.firstName || (es ? 'hola' : 'there');
  if (s.type === 'overdue_invoice') return es ? `Hola ${n}, le recordamos que tiene un saldo pendiente con ${co}. Si ya lo pagó, gracias y por favor ignore este mensaje. ¿Le ayudamos con algo? — ${co}` : `Hi ${n}, a friendly reminder that there’s an open balance on your ${co} invoice. If you’ve already paid, thank you — please ignore this. Anything we can help with? — ${co}`;
  if (s.type === 'new_lead_not_contacted') return es ? `Hola ${n}, gracias por contactar a ${co}. ¿Cuándo es un buen momento para llamarle y ver su proyecto? — ${co}` : `Hi ${n}, thanks for reaching out to ${co}! When is a good time for a quick call about your project? — ${co}`;
  return es ? `Hola ${n}, le escribimos de ${co} para dar seguimiento a su proyecto. ¿Tiene alguna pregunta o le parece bien que hablemos esta semana? — ${co}` : `Hi ${n}, just checking in from ${co} about your project. Any questions, or would a quick call this week work? — ${co}`;
}
function briefLocal(signals) {
  return { headline: signals.length ? `${signals.length} thing${signals.length > 1 ? 's' : ''} need${signals.length > 1 ? '' : 's'} attention today` : 'All clear today 🎉', summary: '', source: 'rules',
    priorities: signals.slice(0, 8).map(s => ({ signal_id: s.id, title: s.title, why: [s.stage, s.days ? `${s.days} day${s.days === 1 ? '' : 's'}` : '', s.detail].filter(Boolean).join(' · '), action: { new_lead_not_contacted: 'Call or text today', overdue_next_step: 'Do the next step or set a new date', stuck_deal: 'Move it forward or mark it lost', late_permit: 'Call the town / utility and log the follow-up', project_not_scheduled: 'Put it on the schedule', blocked_project: 'Resolve the blocker', overdue_invoice: 'Send a reminder or call', overdue_task: 'Finish it or reschedule' }[s.type] || 'Review' })),
    drafts: signals.filter(s => s.canMessage).slice(0, 6).map(s => ({ signal_id: s.id, channel: 'sms', text: briefTemplate(s) })) };
}
const briefKey = () => `opsboss.brief.${ymd(new Date())}.${myRole()}.${cloud.techId || ''}`;
let briefState = null; // { at, signals, result, done:{}, loading, error }
// Se rehace cuando cambia lo pendiente; la IA se vuelve a llamar como mucho cada 30 minutos.
async function briefLoad(force) {
  const signals = briefSignals(), sig = signals.map(x => x.key).join('|');
  let c = null; try { c = JSON.parse(localStorage.getItem(briefKey()) || 'null'); } catch (e) { c = null; }
  if (!force && c && c.result && c.sig === sig) { briefState = { ...c, signals }; return; }
  const recentAi = c && c.result && c.result.source === 'ai' && Date.now() - new Date(c.at).getTime() < 30 * 60000;
  briefState = { at: iso(new Date()), sig, signals, result: briefLocal(signals), done: (c && c.done) || (briefState && briefState.done) || {}, loading: false };
  if (cloud.on && db.settings.aiEnabled && signals.length && (force || !recentAi)) {
    briefState.loading = true; if ($('#briefCard')) $('#briefCard').outerHTML = briefCard();
    try { const r = await aiCall({ action: 'briefing', role: myRole(), signals: signals.map(({ score, ref, customerId, key, ...x }) => x) }); briefState.result = { ...r.result, source: 'ai' }; }
    catch (e) { briefState.error = e.message; }
    briefState.loading = false;
  }
  else if (recentAi && !force) briefState.result = { ...briefLocal(signals), headline: c.result.headline, summary: c.result.summary };
  try { localStorage.setItem(briefKey(), JSON.stringify({ at: briefState.at, sig, result: briefState.result, done: briefState.done })); } catch (e) { /* ignore */ }
}
const briefHref = s => !s ? '#/home' : s.ref.kind === 'lead' ? '#/pipeline' : s.ref.kind === 'job' ? `#/job/${s.ref.id}` : s.ref.kind === 'invoice' ? `#/invoice/${s.ref.id}` : '#/tasks';
function briefCard() {
  if (!briefState) return `<div class="card mb brief" id="briefCard"><div class="card-b small muted">Preparing today’s briefing…</div></div>`;
  const { result: R, signals, done } = briefState, sig = id => signals.find(s => s.id === id), isDone = id => { const s = sig(id); return !!(s && done[s.key]); };
  const drafts = (R.drafts || []).filter(d => sig(d.signal_id) && !isDone(d.signal_id));
  return `<div class="card mb brief" id="briefCard"><div class="card-h"><h3>☀ Today’s briefing ${R.source === 'ai' ? '<span class="pill brand">AI</span>' : ''}</h3><div class="row" style="gap:6px">${briefState.loading ? '<span class="small muted">AI is writing…</span>' : ''}<button class="btn sm ghost" data-act="briefRefresh" title="Rebuild with the latest data">↻ Refresh</button></div></div><div class="card-b">
    <div class="brief-head">${esc(R.headline || '')}</div>${R.summary ? `<p class="small">${esc(R.summary)}</p>` : ''}
    ${briefState.error ? `<div class="small muted">AI not available (${esc(briefState.error)}) — showing the standard briefing.</div>` : ''}
    <ol class="brief-list">${(R.priorities || []).map(p => { const s = sig(p.signal_id); return `<li class="${isDone(p.signal_id) ? 'done' : ''}"><a href="${briefHref(s)}" ${s && s.ref.kind === 'lead' ? `data-act="homeDeal" data-id="${s.ref.id}"` : ''}><b>${esc(p.title)}</b></a><div class="small muted">${esc(p.why)}</div><div class="small">→ ${esc(p.action)}</div></li>`; }).join('') || '<li class="small muted">Nothing urgent. Good day to move deals forward.</li>'}</ol>
    ${drafts.length ? `<div class="brief-drafts"><div class="small b mb">Follow-up messages ready to approve <span class="muted">(${drafts.length})</span></div>${drafts.map(d => { const s = sig(d.signal_id); return `<div class="brief-draft"><div class="small"><b>${esc(s.title)}</b> · ${d.channel === 'email' ? 'Email' : 'Text'}</div><textarea class="inp" data-brief-text="${d.signal_id}" rows="3">${esc(d.text)}</textarea><div class="row mt" style="gap:6px;justify-content:flex-end"><button class="btn sm ghost" data-act="briefSkip" data-id="${d.signal_id}">Skip</button><button class="btn sm primary" data-act="briefApprove" data-id="${d.signal_id}" data-ch="${d.channel}">✓ Approve</button></div></div>`; }).join('')}<p class="small muted">Approved messages go to Tasks as “Send SMS / email”${db.settings.outboundLive ? ' and are sent through HighLevel when connected' : ' (automatic sending is in test mode — send them from the task)'}.</p></div>` : ''}
  </div></div>`;
}
function briefMark(id) { const s = briefState.signals.find(x => x.id === id); if (s) briefState.done[s.key] = true; try { const c = JSON.parse(localStorage.getItem(briefKey()) || '{}'); c.done = briefState.done; localStorage.setItem(briefKey(), JSON.stringify(c)); } catch (e) { /* ignore */ } }
Object.assign(ACT, {
  briefRefresh: () => { try { localStorage.removeItem(briefKey()); } catch (e) { /* ignore */ } briefState = null; render(); },
  briefSkip: el => { briefMark(el.dataset.id); if ($('#briefCard')) $('#briefCard').outerHTML = briefCard(); },
  briefApprove: el => {
    const s = briefState.signals.find(x => x.id === el.dataset.id), ta = $(`[data-brief-text="${el.dataset.id}"]`), body = ta ? ta.value.trim() : ''; if (!s || !body) return;
    const c = s.customerId ? cust(s.customerId) : null; if (!c || !c.id) { toast('No customer on this item'); return; }
    const ch = el.dataset.ch === 'email' ? 'email' : 'sms';
    const t = { id: uid(), type: 'message', channel: ch, body, title: `${ch === 'email' ? 'Send email' : 'Send SMS'} to ${c.name}`, due: ymd(new Date()), assignee: cloud.techId || '', done: false, customerId: c.id, link: s.ref.kind === 'task' ? null : { kind: s.ref.kind, id: s.ref.id }, wf: 'Daily briefing', createdAt: iso(new Date()), approvedBy: me() };
    db.tasks.unshift(t);
    c.log = [{ ts: iso(new Date()), by: (tech(cloud.techId) || {}).name || me(), kind: ch, text: `Approved follow-up (${ch.toUpperCase()}): ${body}` }, ...(c.log || [])].slice(0, 500);
    if (typeof ghlOn === 'function' && ghlOn() && db.settings.outboundLive && !(c.consent && c.consent[ch] === false)) ghlSend(c, ch === 'email' ? 'Email' : 'SMS', body, db.settings.company).then(() => { t.done = true; t.doneAt = iso(new Date()); t.sentVia = 'highlevel'; save(); toast('Sent through HighLevel ✓'); }).catch(e => toast('Not sent: ' + e.message));
    runLog('brief.message', `Daily briefing: ${ch.toUpperCase()} to ${c.name} approved by ${me()}`);
    briefMark(s.id); save(); if ($('#briefCard')) $('#briefCard').outerHTML = briefCard(); toast('Message approved');
  },
});
// En el inicio de owner/admin, vendedores, oficina/operaciones y finanzas.
const _homeRouteV1 = ROUTES.home;
ROUTES.home = () => { const html = _homeRouteV1(); if (['tech', 'sub'].includes(myRole())) return html; const i = html.indexOf('<div class="grid g4 mb">'); return i > 0 ? html.slice(0, i) + briefCard() + html.slice(i) : html + briefCard(); };
const _homeAfterV1 = ROUTES['home:after'];
ROUTES['home:after'] = async () => { if (_homeAfterV1) _homeAfterV1(); if (['tech', 'sub'].includes(myRole())) return; if (!briefState || briefState.key !== briefKey()) { await briefLoad(false); briefState.key = briefKey(); } if ($('#briefCard')) $('#briefCard').outerHTML = briefCard(); };

/* ═════════════ Rebates e incentivos (Mass Save, HEAT Loan, SMART, ConnectedSolutions…) ═════════════ */
// Cada rebate vive en su proyecto (j.rebates), así hereda los mismos permisos.
const REBATE_PROGRAMS_DEFAULT = [
  { key: 'ms_hp', name: 'Mass Save heat pump rebate', division: 'hvac', payee: 'nexis', days: 60, amount: 0, note: 'Whole-home or partial heat pump rebate (often assigned to the contractor).' },
  { key: 'heat_loan', name: 'Mass Save HEAT Loan (0%)', division: 'hvac', payee: 'nexis', days: 30, amount: 0, note: 'Loan approval and disbursement to the contractor.' },
  { key: 'smart', name: 'SMART solar incentive', division: 'solar', payee: 'customer', days: 90, amount: 0, note: 'Statement of Qualification; paid to the system owner by the utility.' },
  { key: 'connected', name: 'ConnectedSolutions (battery)', division: 'solar', payee: 'customer', days: 60, amount: 0, note: 'Battery demand-response enrollment; yearly payments to the customer.' },
  { key: 'itc', name: 'Federal tax credit', division: 'any', payee: 'customer', days: 0, amount: 0, note: 'Customer claims it on their taxes — we only provide the paperwork.' },
];
const REBATE_ST = { todo: ['To apply', 'warn'], applied: ['Applied', 'info'], approved: ['Approved — waiting payment', 'brand'], paid: ['Paid / received', 'ok'], denied: ['Denied', 'bad'], info: ['Paperwork sent', ''] };
const rebatePrograms = () => (db.settings.rebatePrograms && db.settings.rebatePrograms.length ? db.settings.rebatePrograms : REBATE_PROGRAMS_DEFAULT);
const rebateProgram = r => rebatePrograms().find(p => p.key === r.program) || { name: r.programName || r.program || 'Rebate', days: 60, payee: r.payee || 'customer' };
const allRebates = () => db.jobs.flatMap(j => (j.rebates || []).map(r => ({ j, r })));
const rebateSince = r => r.status === 'approved' ? (r.approvedAt || r.appliedAt) : r.appliedAt;
const rebateDays = r => { const s = rebateSince(r); return s ? Math.max(0, Math.floor((Date.now() - parseLocal(String(s).slice(0, 10), '00:00')) / DAY)) : 0; };
// Lo que suele tardar cada programa (3+ casos pagados) o el límite del programa.
function rebateTurnaround() {
  const m = {};
  allRebates().filter(({ r }) => r.appliedAt && r.paidAt).forEach(({ r }) => { const k = r.program; (m[k] = m[k] || []).push(Math.max(0, Math.round((parseLocal(r.paidAt) - parseLocal(r.appliedAt)) / DAY))); });
  return Object.entries(m).map(([k, d]) => ({ program: k, name: (rebatePrograms().find(p => p.key === k) || {}).name || k, n: d.length, avg: Math.round(d.reduce((s, x) => s + x, 0) / d.length), max: Math.max(...d) }));
}
const rebateLimit = r => { const t = rebateTurnaround().find(x => x.program === r.program && x.n >= 3); return t ? t.avg : num(rebateProgram(r).days) || 60; };
const rebateWaiting = r => ['applied', 'approved'].includes(r.status);
const rebateLate = r => rebateWaiting(r) && rebateLimit(r) > 0 && rebateDays(r) > rebateLimit(r);
// Sugeridos por servicio y datos del proyecto (sin duplicar).
function suggestRebates(j) {
  projInit(j); j.rebates = j.rebates || [];
  const have = new Set(j.rebates.map(r => r.program)), specs = j.specs || {}, fin = j.financing || {};
  const want = rebatePrograms().filter(p => (p.division === j.division || p.division === 'any') && !have.has(p.key)).filter(p => p.key !== 'heat_loan' || /heat/i.test(fin.mode + ' ' + (specs.heatLoan || ''))).filter(p => p.key !== 'connected' || /batter|powerwall|enphase iq/i.test(specs.batteries || '') || (j.items || []).some(i => /batter/i.test(i.name)));
  want.forEach(p => j.rebates.push({ id: uid(), program: p.key, payee: p.payee, amount: num(p.amount), status: p.key === 'itc' ? 'todo' : 'todo', createdAt: iso(new Date()) }));
  if (want.length) hist(j, `Rebates added: ${want.map(p => p.name).join(', ')}`);
  return want.length;
}
function rebateRow({ j, r }, opts = {}) {
  const P = rebateProgram(r), lim = rebateLimit(r), d = rebateDays(r), late = rebateLate(r), pct = lim ? Math.min(100, Math.round(d / lim * 100)) : 0, fu = (r.followUps || [])[0];
  return `<tr class="${late ? 'prow-late' : ''}"><td><div class="b">${esc(P.name)}</div><div class="small muted">${r.payee === 'nexis' ? 'Paid to us' : 'Paid to the customer'}${r.ref ? ' · #' + esc(r.ref) : ''}</div></td>
    ${opts.noProject ? '' : `<td>${`<a href="#/job/${j.id}">${esc(j.number || '')}</a> · ${esc(cust(j.customerId).name)}`}</td>`}
    <td class="right">${canMoney() || r.payee === 'customer' ? `<b>${money(num(r.amount))}</b>${r.status === 'paid' && num(r.received) && num(r.received) !== num(r.amount) ? `<div class="small muted">received ${money(num(r.received))}</div>` : ''}` : '—'}</td>
    <td style="min-width:150px">${rebateWaiting(r) && lim ? `<div class="small ${late ? 'down b' : ''}">${d} of ~${lim} days${late ? ' · late' : ''}</div><div class="progress"><div style="width:${pct}%;background:${late ? 'var(--bad)' : pct > 75 ? 'var(--warn)' : 'var(--ok)'}"></div></div>` : r.status === 'paid' ? `<span class="small up">${r.paidAt ? 'Paid ' + shortDay(r.paidAt) : 'Paid'}${r.appliedAt && r.paidAt ? ` · ${Math.round((parseLocal(r.paidAt) - parseLocal(r.appliedAt)) / DAY)} days` : ''}</span>` : '<span class="small muted">—</span>'}</td>
    <td class="small">${fu ? `${shortDay(ymd(new Date(fu.ts)))}: ${esc(fu.text).slice(0, 50)}` : '<span class="muted">—</span>'}</td>
    <td><select class="inp sm" data-act-input="rebateSt" data-job="${j.id}" data-id="${r.id}">${Object.entries(REBATE_ST).map(([k, v]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></td>
    <td class="right" style="white-space:nowrap"><button class="btn sm" data-act="rebateFollow" data-job="${j.id}" data-id="${r.id}" title="Log a follow-up">☎</button><button class="btn sm ghost" data-act="rebateEdit" data-job="${j.id}" data-id="${r.id}" title="Edit">✎</button></td></tr>`;
}
const rebTable = (rows, empty, opts) => `<div class="table-wrap"><table><thead><tr><th>Program</th>${opts && opts.noProject ? '' : '<th>Project</th>'}<th class="right">Amount</th><th>Waiting</th><th>Last follow-up</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(x => rebateRow(x, opts)).join('') || `<tr><td colspan="7"><div class="empty">${empty}</div></td></tr>`}</tbody></table></div>`;
ROUTES.rebates = () => {
  const all = allRebates().filter(({ j }) => divOK(j));
  const todo = all.filter(x => x.r.status === 'todo'), wait = all.filter(x => rebateWaiting(x.r)).sort((a, b) => rebateDays(b.r) / (rebateLimit(b.r) || 1) - rebateDays(a.r) / (rebateLimit(a.r) || 1));
  const paid = all.filter(x => x.r.status === 'paid' && (!x.r.paidAt || daysSince(x.r.paidAt) <= 60)), late = wait.filter(x => rebateLate(x.r)), yr = String(new Date().getFullYear());
  const owedUs = wait.filter(x => x.r.payee === 'nexis'), ta = rebateTurnaround();
  return head('Rebates & incentives', 'Mass Save, HEAT Loan, SMART, ConnectedSolutions and more — from application to payment', `<button class="btn" data-act="rebatePrograms">Programs</button>`) + `
  <div class="grid g4 mb">${kpi('To apply', todo.length)}${kpi('Waiting on programs', wait.length, late.length ? `<span class="down">${late.length} late</span>` : 'all within time')}${canMoney() ? kpi('Owed to us', money(sumBy(owedUs, x => num(x.r.amount))), `${owedUs.length} rebate${owedUs.length === 1 ? '' : 's'}`) : ''}${canMoney() ? kpi(`Received in ${yr}`, money(sumBy(all.filter(x => x.r.status === 'paid' && x.r.payee === 'nexis' && String(x.r.paidAt || '').startsWith(yr)), x => num(x.r.received || x.r.amount)))) : kpi('Customers’ incentives in progress', wait.filter(x => x.r.payee === 'customer').length)}</div>
  <div class="card mb"><div class="card-h"><h3>⚑ To apply <span class="muted small">${todo.length}</span></h3></div>${rebTable(todo, 'Nothing to apply for.')}</div>
  <div class="card mb"><div class="card-h"><h3>⏳ Waiting on the program <span class="muted small">${wait.length}</span></h3><span class="small muted">Applied or approved, not paid yet · sorted by how late</span></div>${rebTable(wait, 'Nothing waiting.')}</div>
  <div class="grid g2"><div class="card"><div class="card-h"><h3>✓ Paid (last 60 days) <span class="muted small">${paid.length}</span></h3></div>${rebTable(paid, 'None yet.')}</div>
  <div class="card"><div class="card-h"><h3>How long each program takes</h3></div><div class="table-wrap"><table><thead><tr><th>Program</th><th class="right">Paid cases</th><th class="right">Avg days</th><th class="right">Slowest</th></tr></thead><tbody>${ta.map(t => `<tr><td>${esc(t.name)}</td><td class="right">${t.n}</td><td class="right b">${t.avg}</td><td class="right">${t.max}</td></tr>`).join('') || '<tr><td colspan="4"><div class="empty">Builds up as rebates get paid. With 3+ cases, the real average becomes the program’s day limit.</div></td></tr>'}</tbody></table></div></div></div>`;
};
// Pestaña en el proyecto.
function projRebates(j) {
  projInit(j); const list = (j.rebates || []).map(r => ({ j, r }));
  return `<div class="card"><div class="card-h"><h3>Rebates & incentives <span class="muted small">${list.length}</span></h3><div class="row" style="gap:6px"><button class="btn sm" data-act="rebateSuggest" data-job="${j.id}">＋ Suggested for this project</button><button class="btn sm" data-act="rebateNew" data-job="${j.id}">＋ Rebate</button></div></div>${rebTable(list, 'No rebates yet — use “Suggested for this project”.', { noProject: true })}</div>`;
}
function rebateModal(j, r) {
  const isNew = !r; r = r || { status: 'todo', payee: 'customer' };
  form({ title: isNew ? 'New rebate / incentive' : 'Edit rebate', fields: [
    { k: 'program', label: 'Program', type: 'select', options: rebatePrograms().map(p => [p.key, p.name]), value: r.program || rebatePrograms()[0].key, full: true },
    { k: 'payee', label: 'Paid to', type: 'select', options: [['nexis', 'Us (assigned to the company)'], ['customer', 'The customer']], value: r.payee },
    { k: 'amount', label: 'Expected amount ($)', type: 'number', value: r.amount || '' },
    { k: 'status', label: 'Status', type: 'select', options: Object.entries(REBATE_ST).map(([k, v]) => [k, v[0]]), value: r.status },
    { k: 'ref', label: 'Application / reference #', value: r.ref || '' },
    { k: 'appliedAt', label: 'Applied on', type: 'date', value: r.appliedAt || '' },
    { k: 'received', label: 'Amount received ($)', type: 'number', value: r.received || '' },
    { k: 'notes', label: 'Notes', type: 'textarea', full: true, value: r.notes || '' },
  ], onSave(v) {
    v.amount = num(v.amount); v.received = num(v.received);
    if (v.status === 'applied' && !v.appliedAt) v.appliedAt = ymd(new Date());
    if (v.status === 'approved' && !r.approvedAt) v.approvedAt = ymd(new Date());
    if (v.status === 'paid' && !r.paidAt) v.paidAt = ymd(new Date());
    if (isNew) { j.rebates = j.rebates || []; j.rebates.push({ id: uid(), ...v, createdAt: iso(new Date()) }); hist(j, `Rebate added: ${rebateProgram(v).name}`); }
    else { const was = r.status; Object.assign(r, v); if (was !== v.status) hist(j, `${rebateProgram(r).name} → ${REBATE_ST[v.status][0]}`); }
  } });
}
const findReb = el => { const j = byId('jobs', el.dataset.job); return { j, r: j && (j.rebates || []).find(x => x.id === el.dataset.id) }; };
Object.assign(ACT, {
  rebateSuggest: el => { const j = byId('jobs', el.dataset.job); if (!j) return; const n = suggestRebates(j); save(); render(); toast(n ? `${n} rebate${n > 1 ? 's' : ''} added` : 'No new rebates suggested for this project'); },
  rebateNew: el => { const j = byId('jobs', el.dataset.job); if (j) rebateModal(j, null); },
  rebateEdit: el => { const { j, r } = findReb(el); if (r) rebateModal(j, r); },
  rebateFollow: el => { const { j, r } = findReb(el); if (!r) return; form({ title: `Follow up · ${esc(rebateProgram(r).name)}`, saveLabel: 'Log follow-up', fields: [{ k: 'text', label: 'What happened', type: 'textarea', full: true, required: true }, { k: 'next', label: 'Next follow-up', type: 'date', value: ymd(addDays(new Date(), 7)) }, { k: 'ref', label: 'Application / reference #', value: r.ref || '' }], onSave(v) { r.followUps = [{ ts: iso(new Date()), by: (tech(cloud.techId) || {}).name || me(), text: v.text }, ...(r.followUps || [])].slice(0, 100); r.nextFollowUp = v.next; if (v.ref) r.ref = v.ref; hist(j, `${rebateProgram(r).name} follow-up: ${v.text}`); const t = (db.tasks || []).find(x => x.id === r.fuTaskId && !x.done); if (t) { t.done = true; t.doneAt = iso(new Date()); } } }); },
  rebatePrograms: () => {
    const list = rebatePrograms();
    modal({ title: 'Rebate programs', wide: true, body: `<p class="small muted">Day limit = how long the program usually takes from application to payment (0 = no tracking). Default amount is pre-filled on new rebates.</p><div class="table-wrap"><table><thead><tr><th>Program</th><th>Service</th><th>Paid to</th><th class="right">Days</th><th class="right">Default $</th></tr></thead><tbody>${list.map((p, i) => `<tr><td><input class="inp sm" style="max-width:none;width:100%" data-rp="${i}" data-f="name" value="${esc(p.name)}"></td><td><select class="inp sm" data-rp="${i}" data-f="division">${[['any', 'Any'], ...divOptions()].map(([k, v]) => `<option value="${k}" ${p.division === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td><td><select class="inp sm" data-rp="${i}" data-f="payee"><option value="nexis" ${p.payee === 'nexis' ? 'selected' : ''}>Us</option><option value="customer" ${p.payee === 'customer' ? 'selected' : ''}>Customer</option></select></td><td class="right"><input class="inp sm" style="width:70px" type="number" data-rp="${i}" data-f="days" value="${num(p.days)}"></td><td class="right"><input class="inp sm" style="width:90px" type="number" data-rp="${i}" data-f="amount" value="${num(p.amount) || ''}"></td></tr>`).join('')}</tbody></table></div><button class="btn sm mt" id="rpAdd">＋ Program</button>`,
      foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="rpSave">Save</button>`,
      onMount(bg, close) {
        const draft = JSON.parse(JSON.stringify(list));
        bg.addEventListener('input', e => { const el = e.target.closest('[data-rp]'); if (!el) return; const p = draft[+el.dataset.rp]; p[el.dataset.f] = ['days', 'amount'].includes(el.dataset.f) ? num(el.value) : el.value; });
        bg.addEventListener('change', e => { const el = e.target.closest('[data-rp]'); if (!el) return; const p = draft[+el.dataset.rp]; p[el.dataset.f] = ['days', 'amount'].includes(el.dataset.f) ? num(el.value) : el.value; });
        $('#rpAdd', bg).onclick = () => { const name = (prompt('Program name') || '').trim(); if (!name) return; draft.push({ key: 'p_' + uid().slice(0, 6), name, division: 'any', payee: 'customer', days: 60, amount: 0 }); db.settings.rebatePrograms = draft; save(); close(); ACT.rebatePrograms(); };
        $('#rpSave', bg).onclick = () => { db.settings.rebatePrograms = draft; runLog('settings', `Rebate programs updated by ${me()}`); save(); close(); render(); toast('Programs saved'); };
      } });
  },
});
Object.assign(INPUT, {
  rebateSt: el => { const { j, r } = findReb(el); if (!r) return; const was = r.status; r.status = el.value; const t = ymd(new Date());
    if (el.value === 'applied' && !r.appliedAt) r.appliedAt = t; if (el.value === 'approved' && !r.approvedAt) r.approvedAt = t; if (el.value === 'paid' && !r.paidAt) { r.paidAt = t; if (!num(r.received)) r.received = num(r.amount); }
    hist(j, `${rebateProgram(r).name}: ${REBATE_ST[was] ? REBATE_ST[was][0] : was} → ${REBATE_ST[r.status][0]}`); save(); render(); },
});
// Una tarea de seguimiento cuando un rebate pasa su tiempo usual (como los permisos).
async function rebateSweep() {
  for (const { j, r } of allRebates().filter(x => rebateLate(x.r))) {
    if (r.fuTaskId && (db.tasks || []).some(t => t.id === r.fuTaskId)) continue;
    if (cloud.on) { try { const { data: mine } = await cloud.sb.rpc('opsboss_lock', { p_key: `rebate-fu:${r.id}:${r.status}` }); if (!mine) continue; } catch (e) { continue; } }
    const id = uid(), P = rebateProgram(r);
    db.tasks.unshift({ id, title: `Follow up on ${P.name} for ${cust(j.customerId).name} — ${rebateDays(r)} days, usually ~${rebateLimit(r)}`, due: ymd(new Date()), assignee: '', done: false, customerId: j.customerId, link: { kind: 'job', id: j.id }, wf: 'Rebate follow-up', createdAt: iso(new Date()) });
    r.fuTaskId = id; hist(j, `⏳ ${P.name} is past the usual ${rebateLimit(r)} days — follow-up task created`); save();
  }
}
// Alertas, resumen diario y línea de tiempo.
p4Alerts = (base => add => { base(add); allRebates().filter(x => rebateLate(x.r)).forEach(({ j, r }) => add({ key: 'reb:' + r.id + ':' + r.status, kind: 'Rebate late', sev: rebateDays(r) > rebateLimit(r) * 1.5 ? 'bad' : 'warn', title: `${rebateProgram(r).name} for ${cust(j.customerId).name} — ${rebateDays(r)} days (usually ~${rebateLimit(r)})`, text: `${j.number || ''}${canMoney() ? ' · ' + money(num(r.amount)) : ''}`, href: '#/rebates', age: rebateDays(r) })); })(p4Alerts);
briefSignals = (base => () => { const out = base(); if (['owner', 'admin', 'office', 'ops', 'finance'].includes(myRole())) allRebates().filter(x => rebateLate(x.r)).forEach(({ j, r }) => { const c = cust(j.customerId); out.push({ id: 's' + out.length, key: 'rebate_late:' + r.id, type: 'late_rebate', ref: { kind: 'job', id: j.id }, title: `${rebateProgram(r).name} for ${String(c.name || '').split(/\s+/)[0]} is late`, firstName: String(c.name || '').split(/\s+/)[0], stage: REBATE_ST[r.status][0], days: rebateDays(r), value: canMoney() ? num(r.amount) : undefined, detail: `Usually ~${rebateLimit(r)} days`, canMessage: false, score: 62 }); }); return out.sort((a, b) => b.score - a.score).slice(0, 25).map((s, i) => ({ ...s, id: 's' + i })); })(briefSignals);
custEvents = (base => c => { const ev = base(c); db.jobs.filter(j => j.customerId === c.id).forEach(j => (j.rebates || []).forEach(r => { const n = rebateProgram(r).name; [[r.appliedAt, '🏷', `${n} applied`], [r.approvedAt, '✓', `${n} approved`], [r.paidAt, '$', `${n} paid`]].forEach(([ts, ic, t]) => { if (ts) ev.push({ ts: String(ts), cat: 'money', ic, title: t, sub: `${j.number || ''}${canMoney() ? ' · ' + money(num(r.received || r.amount)) : ''}`, href: `#/job/${j.id}` }); }); (r.followUps || []).forEach(f => ev.push({ ts: f.ts, cat: 'money', ic: '☎', title: `${n} follow-up · ${f.by || ''}`, sub: f.text, href: '#/rebates' })); })); return ev.sort((a, b) => b.ts.localeCompare(a.ts)); })(custEvents);

/* ═════════════ Portales de permisos e interconexión (utilities y municipios de MA) ═════════════ */
// Links verificados (dic 2026). Los demás municipios se buscan con un clic y se guardan para todo el equipo (coll "portals").
// Nunca se guardan contraseñas: solo el link y una nota de con qué cuenta se entra.
const PORTALS_BUILTIN = [
  { name: 'Eversource (MA)', kind: 'utility', url: 'https://www.eversource.com/residential/about/doing-business-with-us/interconnections/massachusetts', login: 'PowerClerk with your eversource.com user ID (same login as Connecticut PowerClerk).', notes: 'Questions: emdg@eversource.com (Eastern MA) · wmdg@eversource.com (Western MA).', match: ['eversource', 'nstar', 'wmeco'] },
  { name: 'Eversource hosting capacity map (MA)', kind: 'utility', url: 'https://www.eversource.com/residential/about/doing-business-with-us/interconnections/massachusetts/hosting-capacity-map', login: '', notes: 'Check capacity at the address before applying.', match: [] },
  { name: 'National Grid (MA)', kind: 'utility', url: 'https://systemdataportal.nationalgrid.com/MA/webpages/IntroTab.htm', login: 'Online application login not confirmed — confirm with the DG team and save the link here.', notes: 'MA System Data Portal (capacity maps). DG team: distributed.generation@nationalgrid.com.', match: ['national grid', 'ngrid', 'mass electric', 'massachusetts electric', 'nantucket electric'] },
  { name: 'Unitil (Fitchburg Gas & Electric)', kind: 'utility', url: 'https://unitil.com/ways-to-save/solar-private-generation/apply-interconnection', login: 'Create an account or sign in from the application form; one account holds several applications.', notes: 'Questions: generator@unitil.com.', match: ['unitil', 'fitchburg gas'] },
  { name: 'Mass.gov — utility interconnection in MA', kind: 'state', url: 'https://www.mass.gov/info-details/utility-interconnection-in-massachusetts', login: '', notes: 'State overview with each utility’s process; municipal light plants (MLPs) have their own applications.', match: [] },
  { name: 'Boston (Inspectional Services)', kind: 'town', url: 'https://www.boston.gov/permitting/permits/electrical-permit', login: 'ISD online permitting portal — account in the licensed contractor’s name.', notes: 'Inspections: 617-635-5300 or the portal.', match: ['boston'] },
  { name: 'Danvers', kind: 'town', url: 'https://danversma.viewpointcloud.com/categories/1071', login: 'ViewPoint Cloud account.', notes: 'Needs an approved interconnection from Danvers Electric (municipal light plant) before the solar permit.', match: ['danvers'] },
  { name: 'Amherst', kind: 'town', url: 'https://amherstma.portal.opengov.com/categories/1071', login: 'OpenGov account.', notes: 'Solar/PV building permit and electrical permit.', match: ['amherst'] },
  { name: 'Milton', kind: 'town', url: 'https://www.miltonma.gov/292/Solar-Checklist', login: 'Online applications only.', notes: 'PV needs building and electrical permits.', match: ['milton'] },
  { name: 'Gloucester', kind: 'town', url: 'https://gloucester-ma.gov/DocumentCenter/View/5846', login: 'Viewpoint online permitting.', notes: 'Solar permitting guide & checklist.', match: ['gloucester'] },
  { name: 'Norfolk', kind: 'town', url: 'https://www.norfolkmass.gov/departments/building/faq.php', login: 'Town online permit portal (building, electrical, solar PV, battery storage).', notes: '', match: ['norfolk'] },
];
const normJ = s => String(s || '').toLowerCase().replace(/\b(city|town) of\b/g, '').replace(/,?\s*(ma|massachusetts)\b\.?/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const savedPortals = () => (db.portals = db.portals || []);
const allPortals = () => [...savedPortals().map(p => ({ ...p, saved: true })), ...PORTALS_BUILTIN.filter(b => !savedPortals().some(p => normJ(p.name) === normJ(b.name)))];
function portalFor(jurisdiction) {
  const j = normJ(jurisdiction); if (!j) return null;
  return savedPortals().find(p => normJ(p.name) === j || (p.match || []).some(m => j.includes(normJ(m))))
    || PORTALS_BUILTIN.find(b => normJ(b.name) === j || b.match.some(m => j === normJ(m) || j.includes(normJ(m)) || normJ(m).includes(j)));
}
const portalSearchUrl = (jur, utility) => 'https://www.google.com/search?q=' + encodeURIComponent(utility ? `${jur} Massachusetts solar interconnection application portal` : `${jur} MA building permit online portal`);
const canEditPortals = () => !cloud.on || ['owner', 'admin', 'ops', 'ops_manager', 'office', 'scheduler'].includes(cloud.role);
// Botones del portal para un permiso (o una utility).
function portalButtons(jur, utility) {
  const p = portalFor(jur);
  if (p) return `<a class="btn sm" href="${esc(p.url)}" target="_blank" rel="noopener" title="${esc(p.name)}${p.login ? ' · ' + esc(p.login) : ''}">↗ Portal</a>`;
  return `<a class="btn sm ghost" href="${portalSearchUrl(jur, utility)}" target="_blank" rel="noopener" title="Search for this ${utility ? 'utility' : 'town'}’s portal">🔍 Find portal</a>${canEditPortals() ? `<button class="btn sm ghost" data-act="portalSave" data-name="${esc(jur)}" data-kind="${utility ? 'utility' : 'town'}" title="Save the portal link for everyone">＋ Save link</button>` : ''}`;
}
function portalModal(p) {
  p = p || {}; const isNew = !p.id;
  form({ title: isNew ? 'Save portal link' : `Edit ${esc(p.name)}`, saveLabel: 'Save', fields: [
    { k: 'name', label: 'Town / utility (as written on the permit)', value: p.name || '', required: true },
    { k: 'kind', label: 'Type', type: 'select', options: [['town', 'Town / city (building, electrical permits)'], ['utility', 'Utility (interconnection / PTO)'], ['state', 'State / other']], value: p.kind || 'town' },
    { k: 'url', label: 'Portal link (https://…)', value: p.url || '', required: true, full: true },
    { k: 'login', label: 'How to log in (which account / email — never the password)', value: p.login || '', full: true },
    { k: 'notes', label: 'Notes (fees, requirements, contacts)', type: 'textarea', value: p.notes || '', full: true },
  ], onSave(v) {
    if (!/^https?:\/\//i.test(v.url)) { toast('The link must start with https://'); return false; }
    if (/password|contraseña|pwd\s*[:=]/i.test(v.login + ' ' + v.notes)) { toast('Don’t save passwords here — use a password manager'); return false; }
    const list = savedPortals(), ex = isNew ? list.find(x => normJ(x.name) === normJ(v.name)) : list.find(x => x.id === p.id);
    if (ex) Object.assign(ex, v, { updatedBy: me(), updatedAt: iso(new Date()) }); else list.push({ id: uid(), ...v, match: p.match || [], by: me(), at: iso(new Date()) });
    runLog('settings', `Portal link saved for ${v.name} by ${me()}`); toast('Portal saved for the whole team');
  } });
}
Object.assign(ACT, {
  portalSave: el => { if (!canEditPortals()) return; const ex = savedPortals().find(x => normJ(x.name) === normJ(el.dataset.name)); portalModal(ex || { name: el.dataset.name, kind: el.dataset.kind }); },
  portalEdit: el => { const ex = savedPortals().find(x => x.id === el.dataset.id); if (ex) portalModal(ex); else { const b = PORTALS_BUILTIN.find(x => x.name === el.dataset.name); if (b) portalModal({ ...b, match: [...b.match] }); } },
  portalDel: el => confirmDlg('Delete this saved portal link?', () => { db.portals = savedPortals().filter(x => x.id !== el.dataset.id); }),
  portalNew: () => portalModal(null),
  portalTab: el => { state.tabs.portalTab = el.dataset.v; render(); },
});
// Directorio: utilities y municipios, con búsqueda; los municipios de los permisos que aún no tienen link aparecen arriba.
function portalDirectory() {
  const q = normJ(state.tabs.portalQ || ''), tab = state.tabs.portalTab || 'all';
  const list = allPortals().filter(p => (tab === 'all' || p.kind === tab) && (!q || normJ(p.name).includes(q) || normJ(p.notes).includes(q)));
  const missing = [...new Set(db.permits.filter(p => !['approved', 'passed'].includes(p.status)).map(p => p.jurisdiction).filter(j => j && !portalFor(j)))];
  return `<div class="card mb" id="portalDir"><div class="card-h"><h3>🔗 Portals — permits & interconnection</h3><div class="row" style="gap:6px">${canEditPortals() ? '<button class="btn sm" data-act="portalNew">＋ Add portal</button>' : ''}</div></div><div class="card-b">
    ${missing.length ? `<div class="auth-msg mb" style="background:var(--warn-soft);color:var(--text)"><b>Towns / utilities on open permits without a saved link:</b> ${missing.map(j => `<span class="portal-miss">${esc(j)} ${portalButtons(j, /grid|eversource|unitil|electric|light|power/i.test(j))}</span>`).join(' ')}</div>` : ''}
    <div class="row mb" style="gap:8px;flex-wrap:wrap"><input class="inp" id="portalQ" placeholder="Search a town or utility…" value="${esc(state.tabs.portalQ || '')}" style="max-width:280px">${[['all', 'All'], ['utility', 'Utilities'], ['town', 'Towns'], ['state', 'State']].map(([k, l]) => `<button class="btn sm ${tab === k ? 'primary' : 'ghost'}" data-act="portalTab" data-v="${k}">${l}</button>`).join('')}
      ${q && !list.length ? `<a class="btn sm" href="${portalSearchUrl(state.tabs.portalQ, false)}" target="_blank" rel="noopener">🔍 Find “${esc(state.tabs.portalQ)}” portal</a>${canEditPortals() ? `<button class="btn sm" data-act="portalSave" data-name="${esc(state.tabs.portalQ)}" data-kind="town">＋ Save link</button>` : ''}` : ''}</div>
    <div class="table-wrap"><table><thead><tr><th>Town / utility</th><th>How to log in</th><th>Notes</th><th></th></tr></thead><tbody>
    ${list.map(p => `<tr><td><div class="b">${esc(p.name)}</div><span class="pill">${p.kind === 'utility' ? 'Utility' : p.kind === 'state' ? 'State' : 'Town'}</span>${p.saved ? ' <span class="small muted">saved by team</span>' : ''}</td><td class="small">${esc(p.login || '—')}</td><td class="small">${esc(p.notes || '')}</td>
      <td class="right" style="white-space:nowrap"><a class="btn sm primary" href="${esc(p.url)}" target="_blank" rel="noopener">↗ Open</a>${canEditPortals() ? `<button class="btn sm ghost" data-act="portalEdit" data-id="${p.id || ''}" data-name="${esc(p.name)}" title="Edit">✎</button>${p.saved ? `<button class="btn sm ghost danger" data-act="portalDel" data-id="${p.id}" title="Delete">✕</button>` : ''}` : ''}</td></tr>`).join('') || '<tr><td colspan="4"><div class="empty">No portal saved for that yet.</div></td></tr>'}
    </tbody></table></div>
    <p class="small muted mt">Links to utilities and a few towns are verified; for any other Massachusetts town use 🔍 Find portal once and ＋ Save link — it stays for the whole team. Never store passwords here; use a password manager.</p>
  </div></div>`;
}

ROUTES['permits:after'] = () => { const q = $('#portalQ'); if (q) q.oninput = () => { clearTimeout(q._t); q._t = setTimeout(() => { state.tabs.portalQ = q.value; const pos = q.selectionStart; render(); const n = $('#portalQ'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); }; };

/* ═════════════ Registro del deal (como HubSpot, más simple): resumen + acciones | avance y actividad | asociados ═════════════ */
const DEAL_KINDS = { note: ['📝', 'Note'], call: ['✆', 'Call'], sms: ['✉', 'Text'], email: ['@', 'Email'], task: ['☑', 'Task'] };
const dealOf = id => db.leads.find(x => x.id === id);
const fDT = ts => ts ? new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
// Actividad del deal: historial, tareas, documentos, visitas y estimados.
function dealEvents(l) {
  const ev = [], add = (ts, cat, ic, title, sub) => { if (ts) ev.push({ ts: String(ts), cat, ic, title, sub: sub || '' }); };
  add(l.createdAt, 'stage', '★', 'Deal created', [srcEN(l.source), money(l.value)].filter(Boolean).join(' · '));
  (l.history || []).forEach(h => { const t = String(h.text || ''); if (/^Imported from HubSpot/.test(t)) return; const m = /^(Call|Text|Email|Visit) · (.*)$/s.exec(t);
    if (m) add(h.ts, 'talk', { Call: '✆', Text: '✉', Email: '@', Visit: '🏠' }[m[1]], `${m[1]}${h.by ? ' · ' + h.by : ''}`, m[2]);
    else if (/^Stage /.test(t)) add(h.ts, 'stage', '→', t, h.by || '');
    else if (/^Document uploaded/.test(t)) add(h.ts, 'files', '📎', t.replace(/^Document uploaded: /, 'Document: '), h.by || '');
    else add(h.ts, 'talk', '📝', `Note${h.by ? ' · ' + h.by : ''}`, t); });
  (db.tasks || []).filter(t => t.link && t.link.kind === 'lead' && t.link.id === l.id).forEach(t => { if (t.done) add(t.doneAt || t.createdAt, 'tasks', '☑', `Done: ${t.title}`, ''); else add(t.createdAt, 'tasks', '☐', `Task: ${t.title}`, t.due ? `Due ${shortDay(t.due)}` : ''); });
  (db.appts || []).filter(a => a.leadId === l.id).forEach(a => add(a.start, 'talk', '📅', `Visit ${a.status === 'cancelled' ? 'cancelled' : 'booked'}`, `${fDay(a.start)} ${fT(a.start)}`));
  db.estimates.filter(e => e.leadId === l.id || (l.estimateId && e.id === l.estimateId)).forEach(e => { add(e.createdAt, 'stage', '✎', `Estimate ${e.number || ''} created`, e.title); add(e.sentAt, 'stage', '✉', `Estimate ${e.number || ''} sent`, ''); add(e.approvedAt || e.signedAt, 'stage', '✍', `Estimate ${e.number || ''} approved`, ''); });
  return ev.sort((a, b) => b.ts.localeCompare(a.ts));
}
function dealStageBar(l, P) {
  const st = P.stages, cur = st.findIndex(s => s[0] === l.stage), open = st.filter(s => !CLOSED.includes(s[0]));
  return `<div class="dsb">${open.map(([k, v]) => { const i = st.findIndex(s => s[0] === k); return `<button class="dsb-step ${i < cur ? 'done' : i === cur ? 'cur' : ''}" data-act="dealStage" data-id="${l.id}" data-to="${k}" title="Move to ${esc(v)}"><span>${esc(v)}</span></button>`; }).join('')}</div>
    <div class="row small" style="justify-content:space-between;margin-top:6px"><span class="muted">${cur >= 0 ? `Stage ${Math.max(1, open.findIndex(s => s[0] === l.stage) + 1)} of ${open.length}` : esc(leadStageName(l))} · <span class="age ${ageCls(l)}">${daysIn(l)}d in stage</span></span><span>${st.filter(s => CLOSED.includes(s[0])).map(([k, v]) => `<button class="btn sm ${k === 'won' ? 'deal-won' : 'deal-lost'} ${l.stage === k ? 'on' : ''}" data-act="dealStage" data-id="${l.id}" data-to="${k}">${k === 'won' ? '✓' : '✕'} ${esc(v)}</button>`).join(' ')}</span></div>`;
}
ROUTES.deal = id => {
  const l = dealOf(id); if (!l) return '<div class="empty">Deal not found</div>';
  const c = cust(l.customerId), P = PIPELINES[leadPipe(l)] || PIPELINES.solar, n = leadNext(l), on = leadOwnerName(l), tab = state.tabs.deal || 'overview', kind = state.tabs.dealKind || 'note';
  const tasks = leadTasks(l), ev = dealEvents(l), jobs = db.jobs.filter(j => j.customerId === c.id), ests = db.estimates.filter(e => e.customerId === c.id), others = db.leads.filter(x => x.customerId === c.id && x.id !== l.id);
  const lastAct = ev.find(e => e.cat !== 'stage') || ev[0], fil = state.tabs.dealF || 'all', evF = ev.filter(e => fil === 'all' || e.cat === fil);
  const field = (label, inner) => `<div class="df"><div class="df-l">${label}</div><div class="df-v">${inner}</div></div>`;
  const left = `<div class="card deal-side"><div class="card-b">
      <div class="deal-id"><span class="deal-av">${initials(c.name)}</span><div style="min-width:0"><div class="deal-title">${esc(l.title || c.name)}</div><a class="small" href="#/customer/${c.id}">${esc(c.name)}</a></div></div>
      <div class="deal-amt">${money(l.value)}</div><div class="small muted">${esc(P.name)} · <b style="color:var(--text)">${esc(leadStageName(l))}</b></div>
      <div class="deal-acts">${Object.entries(DEAL_KINDS).map(([k, [ic, lb]]) => `<button class="deal-act ${tab === 'activity' && kind === k ? 'on' : ''}" data-act="dealCompose" data-k="${k}"><span>${ic}</span>${lb}</button>`).join('')}</div>
    </div>
    <details class="deal-about" open><summary>About this deal</summary><div class="card-b" style="padding-top:4px">
      ${field('Pipeline', `<select class="inp sm" data-act-input="dealPipe" data-id="${l.id}">${Object.entries(PIPELINES).map(([k, v]) => `<option value="${k}" ${leadPipe(l) === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>`)}
      ${field('Stage', `<select class="inp sm" data-act-input="pvStage" data-id="${l.id}">${P.stages.map(([k, v]) => `<option value="${k}" ${k === l.stage ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`)}
      ${field('Amount', `<input class="inp sm" type="number" data-act-input="dealField" data-id="${l.id}" data-k="value" value="${num(l.value) || ''}">`)}
      ${field('Owner', `<select class="inp sm" data-act-input="pvOwner" data-id="${l.id}" ${isSales() ? 'disabled' : ''}><option value="">${l.owner ? '— Unassigned' : esc(l.ownerName || '— Unassigned')}</option>${db.techs.map(t => `<option value="${t.id}" ${t.id === l.owner ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`)}
      ${field('Close date', `<input class="inp sm" type="date" data-act-input="dealField" data-id="${l.id}" data-k="closeDate" value="${esc(l.closeDate || '')}">`)}
      ${field('Next follow-up', `<input class="inp sm" type="date" data-act-input="pvNext" data-id="${l.id}" value="${esc(l.next || '')}">`)}
      ${field('Source', `<select class="inp sm" data-act-input="dealField" data-id="${l.id}" data-k="source">${[...new Set([...SOURCES, srcEN(l.source)].filter(Boolean))].map(sx => `<option ${srcEN(l.source) === sx ? 'selected' : ''}>${esc(sx)}</option>`).join('')}</select>`)}
      ${field('Created', `<span class="small">${l.createdAt ? shortDay(ymd(new Date(l.createdAt))) : '—'}</span>`)}
      <button class="linkbtn small mt" data-act="pvEdit" data-id="${l.id}">Edit all fields</button>
    </div></details>
    ${pvDetails(l, P) ? `<details class="deal-about"><summary>Project details</summary><div class="card-b" style="padding-top:4px">${pvDetails(l, P).replace('<h4>Project details</h4>', '')}</div></details>` : ''}
  </div>`;
  const recent = ev.slice(0, 5);
  const evRow = e => `<div class="tl-item tl-${e.cat === 'files' ? 'files' : e.cat === 'stage' ? 'sales' : 'talk'}"><div class="tl-ic">${e.ic}</div><div class="tl-body"><div class="tl-title">${esc(e.title)}</div>${e.sub ? `<div class="small muted tl-sub">${esc(e.sub)}</div>` : ''}</div><div class="small muted" style="white-space:nowrap">${fDT(e.ts)}</div></div>`;
  const composer = `<form id="dealForm" class="deal-compose"><div class="deal-ktabs">${Object.entries(DEAL_KINDS).map(([k, [ic, lb]]) => `<button type="button" class="${kind === k ? 'on' : ''}" data-act="dealCompose" data-k="${k}">${ic} ${lb}</button>`).join('')}</div>
      ${kind === 'call' && c.phone ? `<a class="btn sm mb" href="tel:${esc(c.phone)}">✆ Call ${esc(c.phone)}</a>` : ''}${kind === 'sms' && c.phone ? `<a class="btn sm mb" href="sms:${esc(c.phone)}">✉ Open text to ${esc(c.phone)}</a>` : ''}${kind === 'email' && c.email ? `<a class="btn sm mb" href="mailto:${esc(c.email)}">@ Write to ${esc(c.email)}</a>` : ''}
      <textarea class="inp" name="t" rows="3" placeholder="${kind === 'task' ? 'What needs to be done?' : kind === 'note' ? 'Write a note…' : `What happened on the ${DEAL_KINDS[kind][1].toLowerCase()}?`}"></textarea>
      <div class="row mt" style="justify-content:flex-end;gap:8px">${kind === 'task' ? `<input class="inp" type="date" name="d" value="${ymd(addDays(new Date(), 1))}" style="width:auto">` : ''}<button class="btn primary">${kind === 'task' ? 'Create task' : 'Save'}</button></div></form>`;
  const center = `<div class="deal-main">
    <div class="card mb"><div class="card-b">${dealStageBar(l, P)}</div></div>
    <div class="tabs"><button data-act="tab" data-t="deal" data-v="overview" class="${tab === 'overview' ? 'on' : ''}">Overview</button><button data-act="tab" data-t="deal" data-v="activity" class="${tab === 'activity' ? 'on' : ''}">Activity <span class="muted">${ev.length}</span></button></div>
    ${tab === 'overview' ? `
      <div class="card mb deal-next ${n && n.late ? 'late' : ''}"><div class="card-b row" style="justify-content:space-between;gap:10px"><div><div class="small muted">Next step</div><div class="b">${n ? `${n.late ? '⚠ ' : ''}${esc(n.text)}${n.due ? ' · ' + shortDay(n.due) : ''}` : 'No next step yet'}</div></div><button class="btn sm ${n ? '' : 'primary'}" data-act="dealCompose" data-k="task">＋ Task</button></div></div>
      <div class="grid g4 mb deal-hl">${kpi('Amount', money(l.value))}${kpi('In this stage', `${daysIn(l)}d`, `limit ${stageLimit(l)}d`)}${kpi('Last activity', lastAct ? shortDay(ymd(new Date(lastAct.ts))) : '—', lastAct ? esc(lastAct.title).slice(0, 28) : '')}${kpi('Created', l.createdAt ? shortDay(ymd(new Date(l.createdAt))) : '—', esc(srcEN(l.source) || ''))}</div>
      ${l.notes ? `<div class="card mb"><div class="card-h"><h3>Description</h3></div><div class="card-b small" style="white-space:pre-wrap">${esc(l.notes)}</div></div>` : ''}
      <div class="card"><div class="card-h"><h3>Recent activity</h3><button class="btn sm ghost" data-act="tab" data-t="deal" data-v="activity">See all</button></div><div class="card-b tl">${recent.map(evRow).join('') || '<div class="empty">No activity yet.</div>'}</div></div>`
    : `<div class="card mb"><div class="card-b">${composer}</div></div>
      <div class="card"><div class="card-b"><div class="tl-filters">${[['all', 'All'], ['talk', 'Notes & calls'], ['tasks', 'Tasks'], ['stage', 'Stages & estimates'], ['files', 'Files']].map(([k, lb]) => `<button class="${fil === k ? 'on' : ''}" data-act="dealFilter" data-v="${k}">${lb}<span class="muted"> ${k === 'all' ? ev.length : ev.filter(e => e.cat === k).length}</span></button>`).join('')}</div><div class="tl">${evF.map(evRow).join('') || '<div class="empty">Nothing here yet.</div>'}</div></div></div>`}
  </div>`;
  const box = (title, count, body, action = '') => `<details class="card deal-box" open><summary><span>${title} <span class="muted">${count}</span></span>${action}</summary><div class="card-b">${body}</div></details>`;
  const right = `<div class="deal-side">
    ${box('Contact', '', `<a class="deal-contact b" href="#/customer/${c.id}"><span class="deal-av sm">${initials(c.name)}</span>${esc(c.name)}</a>${c.phone ? `<a class="deal-cline" href="tel:${esc(c.phone)}"><span>✆</span>${esc(c.phone)}</a>` : ''}${c.email ? `<a class="deal-cline" href="mailto:${esc(c.email)}"><span>@</span>${esc(c.email)}</a>` : ''}${c.address ? `<a class="deal-cline" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.address, c.city, c.zip].filter(Boolean).join(', '))}"><span>⌖</span>${esc([c.address, c.city].filter(Boolean).join(', '))}</a>` : ''}${on ? `<div class="small muted mt">Owner: ${esc(on)}</div>` : ''}`)}
    ${box('Open tasks', tasks.length, tasks.map(t => `<label class="check pv-task ${t.due && t.due < ymd(new Date()) ? 'late' : ''}"><input type="checkbox" data-act="dealTaskDone" data-id="${t.id}"><span>${esc(t.title)}${t.due ? ` <span class="small muted">· ${shortDay(t.due)}</span>` : ''}</span></label>`).join('') || '<div class="small muted">No open tasks.</div>')}
    ${box('Estimates', ests.length, ests.map(e => `<a class="home-row" href="#/estimate/${e.id}"><div style="flex:1;min-width:0"><div class="b home-main">${esc(e.number || '')} · ${esc(e.title || '')}</div></div>${pill(EST_ST, e.status)}</a>`).join('') || '<div class="small muted">None yet.</div>', leadPipe(l) !== 'marketing' ? `<button class="btn sm ghost" data-act="pvEst" data-id="${l.id}" title="Create estimate">＋</button>` : '')}
    ${box('Projects', jobs.length, jobs.map(j => { projInit(j); const f = flowOf(j), i = j.ops.closed ? f.length : Math.max(0, stageIdx(j)), pc = f.length ? Math.round(i / f.length * 100) : 0; return `<a class="home-row" href="#/job/${j.id}" style="display:block"><div class="b small">${esc(j.number || '')} · ${esc(j.title || '')}</div><div class="small muted">${j.ops.closed ? '✓ Complete' : f[i] ? `Step ${i + 1} of ${f.length}: ${esc(f[i][1])}` : ''}</div><div class="progress mt"><div style="width:${pc}%;background:var(--ok)"></div></div></a>`; }).join('') || '<div class="small muted">No project yet.</div>')}
    ${box('Documents', `${dealDocTypes(dealDocDiv(l)).filter(t => (l.docs || []).some(d => d.cat === t)).length}/${dealDocTypes(dealDocDiv(l)).length}`, docsCard('lead', l, true).replace(/<h4>Documents[^<]*<span class="muted">[^<]*<\/span><\/h4>/, ''))}
    ${others.length ? box('Other deals', others.length, others.map(o => `<a class="home-row" href="#/deal/${o.id}"><div style="flex:1;min-width:0"><div class="b home-main">${esc(o.title || '')}</div><div class="small muted">${esc(leadStageName(o))}</div></div><b class="small">${money(o.value)}</b></a>`).join('')) : ''}
  </div>`;
  return `<div class="small muted mb"><a href="#/pipeline" data-act="dealBack" data-pipe="${leadPipe(l)}">← ${esc(P.name)}</a></div><div class="deal-grid">${left}${center}${right}</div>`;
};
ROUTES['deal:after'] = id => {
  const l = dealOf(id), f = $('#dealForm'); if (!l || !f) return;
  f.onsubmit = ev => {
    ev.preventDefault(); const t = f.t.value.trim(); if (!t) return; const kind = state.tabs.dealKind || 'note', c = cust(l.customerId), by = (tech(cloud.techId) || {}).name || me();
    if (kind === 'task') { db.tasks.unshift({ id: uid(), title: t, due: f.d ? f.d.value : ymd(new Date()), assignee: l.owner || cloud.techId || '', done: false, customerId: l.customerId, link: { kind: 'lead', id: l.id }, createdAt: iso(new Date()) }); toast('Task created'); }
    else {
      const lbl = { call: 'Call', sms: 'Text', email: 'Email' }[kind];
      l.history = [{ ts: iso(new Date()), by, text: lbl ? `${lbl} · ${t}` : t }, ...(l.history || [])].slice(0, 120);
      if (lbl && c.id) c.log = [{ ts: iso(new Date()), by, kind, text: t }, ...(c.log || [])].slice(0, 500);
      toast(lbl ? `${lbl} logged` : 'Note saved');
    }
    save(); render();
  };
};
Object.assign(ACT, {
  dealCompose: el => { state.tabs.deal = 'activity'; state.tabs.dealKind = el.dataset.k; render(); const t = $('#dealForm textarea'); if (t) t.focus(); },
  dealFilter: el => { state.tabs.dealF = el.dataset.v; render(); },
  dealStage: el => { const l = dealOf(el.dataset.id); if (l && moveLeadStage(l, el.dataset.to)) { render(); toast('Moved to ' + leadStageName(l)); } },
  dealTaskDone: el => { const t = db.tasks.find(x => x.id === el.dataset.id); if (!t) return; t.done = true; t.doneAt = iso(new Date()); save(); render(); toast('Task completed'); },
  dealBack: el => { state.filters.pipe = el.dataset.pipe; PV().open = ''; location.hash = '#/pipeline'; },
  dealOpen: el => { PV().open = ''; location.hash = '#/deal/' + el.dataset.id; },
});
Object.assign(INPUT, {
  dealField: el => { const l = dealOf(el.dataset.id); if (!l) return; const k = el.dataset.k, v = k === 'value' ? num(el.value) : el.value; if (l[k] === v) return; l[k] = v; l.history = [{ ts: iso(new Date()), by: (tech(cloud.techId) || {}).name || me(), text: `${{ value: 'Amount', closeDate: 'Close date', source: 'Source' }[k] || k} → ${k === 'value' ? money(v) : v || '—'}` }, ...(l.history || [])].slice(0, 120); save(); render(); },
  dealPipe: el => { const l = dealOf(el.dataset.id); if (!l) return; const P = PIPELINES[el.value]; if (!P) return; l.pipeline = P.marketing ? '' : el.value; if (P.division) l.division = P.division; if (!P.stages.some(s => s[0] === l.stage)) { l.stage = P.stages[0][0]; l.stageAt = iso(new Date()); } l.history = [{ ts: iso(new Date()), by: me(), text: `Pipeline → ${P.name}` }, ...(l.history || [])].slice(0, 120); save(); render(); },
});

/* ═════════════ Today: one daily list per role (Home + My Work + Alerts) ═════════════ */
// Each item says who/what, the pending action, who owns it and when it is due, with the actions right there.
const TD_GRP = [['urgent', 'Overdue & urgent'], ['today', 'Today'], ['soon', 'Next 7 days']];
const TD_PAGE = 25;
const TD_AREAS = { sales: 'Sales', ops: 'Operations', fin: 'Finance', dir: 'Direction', task: 'Tasks' };
const TD_ROLE_AREAS = { sales: ['sales', 'task'], ops: ['ops', 'task'], office: ['ops', 'fin', 'task'], purchasing: ['ops', 'task'], finance: ['fin', 'task'], owner: ['dir', 'sales', 'ops', 'fin', 'task'], admin: ['dir', 'sales', 'ops', 'fin', 'task'] };
const tdAreas = () => (TD_ROLE_AREAS[myRole()] || TD_ROLE_AREAS.office).filter(a => !['fin', 'dir'].includes(a) || canMoney());
const leadDiv = l => l.division || (PIPELINES[leadPipe(l)] || {}).division || '';
const leadEntry = l => { const P = PIPELINES[leadPipe(l)]; return P ? (P.entry || (P.stages[0] || [])[0]) : 'new'; };
const leadContacted = l => (l.history || []).some(h => /^(Call|Text|Email) ·/.test(h.text || '')) || ((cust(l.customerId).log || []).some(x => ['call', 'sms', 'email'].includes(x.kind) && new Date(x.ts) >= new Date(l.createdAt || 0)));
const tdDays = d => Math.round((sod(parseLocal(String(d).slice(0, 10))) - sod(new Date())) / DAY);
const tdGrp = (due, urgent) => { if (urgent) return 'urgent'; if (!due) return 'today'; const n = tdDays(due); return n < 0 ? 'urgent' : n === 0 ? 'today' : n <= 7 ? 'soon' : null; };
const tdDue = due => { if (!due) return ''; const n = tdDays(due); return n < 0 ? `<span class="down">Overdue ${-n} day${n === -1 ? '' : 's'}</span>` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : 'Due ' + shortDay(String(due).slice(0, 10)); };
const tdBtn = (label, attrs, primary) => `<button class="btn sm ${primary ? 'primary' : ''}" ${attrs}>${label}</button>`;
const tdLink = (label, href, primary, ext) => `<a class="btn sm ${primary ? 'primary' : ''}" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
const techName = id => (tech(id) || {}).name || '';
function todayItems() {
  const out = [], today = ymd(new Date()), wk = ymd(addDays(new Date(), 7)), add = x => { if (x.grp) out.push(x); };
  const leadTaskIds = new Set();
  // ── Sales ──
  db.leads.filter(l => !CLOSED.includes(l.stage)).forEach(l => {
    const c = cust(l.customerId), base = { area: 'sales', div: leadDiv(l), ownerId: l.owner || '', owner: leadOwnerName(l) || '', who: esc(c.name), href: '#/deal/' + l.id };
    const call = c.phone ? tdLink('✆ Call', 'tel:' + esc(c.phone)) : '';
    if ((l.stage === leadEntry(l) || ['new', 'warm'].includes(l.stage)) && !leadContacted(l)) {
      const h = Math.max(0, (Date.now() - new Date(l.createdAt || Date.now())) / 36e5);
      return add({ ...base, key: 'lnew:' + l.id, kind: 'New lead', grp: 'urgent', sort: -h, what: `Not contacted yet · waiting ${h >= 48 ? Math.floor(h / 24) + ' days' : Math.floor(h) + ' h'}${l.source ? ' · ' + esc(srcEN(l.source)) : ''}`, due: '', acts: call + tdBtn('Log call', `data-act="tdLog" data-id="${l.id}"`, true) + tdLink('Open', base.href) });
    }
    const n = leadNext(l); if (!n) return;
    if (n.task) leadTaskIds.add(n.task.id);
    const g = tdGrp(n.due); if (!g) return;
    add({ ...base, key: 'lnext:' + l.id, kind: 'Follow-up', grp: g, what: `${esc(n.text)} · ${esc(leadStageName(l))} · ${money(l.value)}`, due: n.due, acts: call + tdBtn('Log call', `data-act="tdLog" data-id="${l.id}"`, true) + (n.task ? tdBtn('✓ Done', `data-act="tdTaskDone" data-id="${n.task.id}"`) : '') + tdLink('Open', base.href) });
  });
  (db.appts || []).filter(a => a.status === 'booked' && a.start && ymd(new Date(a.start)) >= today && ymd(new Date(a.start)) <= wk).forEach(a => {
    const c = cust(a.customerId), l = db.leads.find(x => x.id === a.leadId);
    add({ key: 'appt:' + a.id, area: 'sales', kind: 'Visit', grp: sameDay(a.start, new Date()) ? 'today' : 'soon', div: l ? leadDiv(l) : '', ownerId: l ? l.owner || '' : '', owner: a.assignedTo || (l && leadOwnerName(l)) || '', who: esc(c.name), what: `${fDay(a.start)} ${fT(a.start)} · ${esc(a.title || 'Visit')}${c.city ? ' · ' + esc(c.city) : ''}`, due: ymd(new Date(a.start)), href: l ? '#/deal/' + l.id : '#/customer/' + c.id, acts: (c.address ? tdLink('🧭 Directions', mapsUrl(c), false, true) : '') + (c.phone ? tdLink('✆ Call', 'tel:' + esc(c.phone)) : '') + tdLink('Open', l ? '#/deal/' + l.id : '#/customer/' + c.id) });
  });
  db.estimates.filter(e => e.status === 'sent').forEach(e => {
    const c = cust(e.customerId), age = daysSince(e.sentAt || e.createdAt), l = db.leads.find(x => x.customerId === e.customerId && !CLOSED.includes(x.stage));
    add({ key: 'est:' + e.id, area: 'sales', kind: 'Proposal', grp: age >= 7 ? 'urgent' : age >= 3 ? 'today' : 'soon', div: e.division, ownerId: l ? l.owner || '' : '', owner: l ? leadOwnerName(l) || '' : '', who: esc(c.name), what: `${esc(e.number)} sent ${age} day${age === 1 ? '' : 's'} ago · ${money(estMax(e))} · waiting for an answer`, due: '', href: '#/estimate/' + e.id, acts: (c.phone ? tdLink('✆ Call', 'tel:' + esc(c.phone)) : '') + (l ? tdBtn('Log call', `data-act="tdLog" data-id="${l.id}"`, true) : '') + tdLink('Open', '#/estimate/' + e.id) });
  });
  // ── Operations ──
  db.jobs.filter(j => !['cancelled', 'completed'].includes(j.status) && !(j.ops && j.ops.closed)).forEach(j => {
    projInit(j);
    const c = cust(j.customerId), base = { area: 'ops', div: j.division, ownerId: (j.techIds || [])[0] || '', owner: ownerName(j), who: `${esc(j.number)} · ${esc(c.name)}`, href: '#/job/' + j.id };
    j.blockers.filter(b => !b.resolvedAt).forEach(b => add({ ...base, key: 'blk:' + j.id + ':' + b.id, kind: 'Blocked', grp: !b.followUp || b.followUp <= today ? 'urgent' : 'today', what: `⛔ ${esc(b.reason)} · resolves: ${esc(b.owner || 'nobody assigned')}${b.followUp ? ' · follow up ' + shortDay(b.followUp) : ''}`, owner: b.owner || base.owner, due: b.followUp || '', acts: tdBtn('✓ Resolved', `data-act="resolveBlocker" data-id="${j.id}" data-b="${b.id}"`, true) + tdLink('Open', base.href) }));
    if (!j.start) return add({ ...base, key: 'sched:' + j.id, kind: 'To schedule', grp: 'today', what: `Ready to schedule · ${esc(j.title)}`, due: '', acts: tdBtn('📅 Schedule', `data-act="editJob" data-id="${j.id}"`, true) + tdLink('Open', base.href) });
    const d = ymd(new Date(j.start));
    if (d < today && j.status === 'scheduled') return add({ ...base, key: 'past:' + j.id, kind: 'Reschedule', grp: 'urgent', what: `Was scheduled ${shortDay(d)} and is not started · ${esc(j.title)}`, due: d, acts: tdBtn('📅 Reschedule', `data-act="editJob" data-id="${j.id}"`, true) + tdLink('Open', base.href) });
    if (d > wk || d < today) return;
    if (!(j.techIds || []).length) return add({ ...base, key: 'crew:' + j.id, kind: 'Assign crew', grp: tdDays(d) <= 2 ? 'urgent' : 'soon', what: `${fDay(j.start)} ${fT(j.start)} · no crew assigned · ${esc(j.title)}`, due: d, acts: tdBtn('👷 Assign crew', `data-act="editJob" data-id="${j.id}"`, true) + tdLink('Open', base.href) });
    add({ ...base, key: 'inst:' + j.id, kind: d === today ? 'On site today' : 'Upcoming job', grp: d === today ? 'today' : 'soon', what: `${fDay(j.start)} ${fT(j.start)} · ${esc(j.title)} · ${esc((j.techIds || []).map(techName).filter(Boolean).join(', '))}`, due: '', acts: tdLink('Open', base.href) + tdBtn('Reschedule', `data-act="editJob" data-id="${j.id}"`) });
  });
  db.permits.filter(p => ['todo', 'rejected', 'submitted'].includes(p.status)).forEach(p => {
    const j = db.jobs.find(x => x.id === p.jobId); if (j && ['cancelled', 'completed'].includes(j.status)) return;
    const base = { area: 'ops', div: j ? j.division : '', ownerId: j ? (j.techIds || [])[0] || '' : '', owner: j ? ownerName(j) : '', who: `${j ? esc(j.number) + ' · ' + esc(cust(j.customerId).name) : esc(p.jurisdiction || 'Permit')}`, href: j ? '#/job/' + j.id : '#/permits' };
    const acts = tdLink('Permits', '#/permits', true) + (j ? tdLink('Open', '#/job/' + j.id) : '');
    if (p.status === 'rejected') return add({ ...base, key: 'prej:' + p.id, kind: 'Permit', grp: 'urgent', what: `${esc(p.type)} permit needs corrections · ${esc(p.jurisdiction || '')}`, due: '', acts });
    if (p.status === 'todo') return add({ ...base, key: 'ptodo:' + p.id, kind: 'Permit', grp: 'today', what: `Submit ${esc(p.type)} permit · ${esc(p.jurisdiction || 'town not set')}`, due: '', acts });
    if (p.submitted) { const lim = permitSla(p), age = Math.floor((Date.now() - parseLocal(p.submitted, '00:00')) / DAY); if (age > lim) add({ ...base, key: 'plate:' + p.id, kind: 'Permit', grp: 'urgent', what: `${esc(p.type)} permit waiting ${age} days (usual ${lim}) · call ${esc(p.jurisdiction || 'the town')}`, due: '', acts }); }
  });
  // ── Finance ──
  if (canMoney()) {
    db.invoices.filter(i => invStatus(i) === 'overdue').forEach(i => { const c = cust(i.customerId), age = Math.floor((Date.now() - parseLocal(String(i.due).slice(0, 10))) / DAY);
      add({ key: 'inv:' + i.id, area: 'fin', kind: i.disputed ? 'Disputed invoice' : 'Overdue invoice', grp: 'urgent', sort: -age, div: i.division, ownerId: '', owner: '', who: `${esc(i.number)} · ${esc(c.name)}`, what: `${money2(invBal(i))} due · ${age} days late${i.disputed ? ' · in dispute' : ''}`, due: '', href: '#/invoice/' + i.id, acts: (c.phone ? tdLink('✆ Call', 'tel:' + esc(c.phone)) : '') + tdLink('Open invoice', '#/invoice/' + i.id, true) }); });
    db.jobs.filter(j => j.status === 'completed' || (j.ops && j.ops.closed)).forEach(j => { const F = finOf(j); if (F.unbilled > 0.009) add({ key: 'unb:' + j.id, area: 'fin', kind: 'Ready to invoice', grp: daysSince(j.completedAt || j.start) > 3 ? 'urgent' : 'today', div: j.division, ownerId: '', owner: ownerName(j), who: `${esc(j.number)} · ${esc(cust(j.customerId).name)}`, what: `Work completed · ${money(F.unbilled)} not invoiced yet`, due: '', href: '#/job/' + j.id, acts: tdBtn('$ Prepare invoice', `data-act="invoiceJob" data-id="${j.id}"`, true) + tdLink('Open', '#/job/' + j.id) }); });
    (db.bills || []).forEach(b => (b.lines || []).filter(x => !x.projectId).forEach(x => add({ key: 'bnp:' + b.id + ':' + x.id, area: 'fin', kind: 'Expense', grp: 'today', div: '', ownerId: '', owner: '', who: esc(b.vendor || 'Vendor') + (b.number ? ' · ' + esc(b.number) : ''), what: `${money2(x.amount)} ${esc(x.category || '')} · not assigned to a project`, due: '', href: '#/purchasing', acts: tdLink('Assign to project', '#/purchasing', true) })));
  }
  // ── Direction: late projects and low margin ──
  if (canMoney() && ['owner', 'admin'].includes(myRole())) {
    const target = num(db.settings.marginTarget) || 20;
    db.jobs.filter(j => !['cancelled', 'completed'].includes(j.status) && !(j.ops && j.ops.closed)).forEach(j => {
      const F = finOf(j), c = cust(j.customerId), base = { area: 'dir', div: j.division, ownerId: (j.techIds || [])[0] || '', owner: ownerName(j), who: `${esc(j.number)} · ${esc(c.name)}`, href: '#/job/' + j.id };
      if (F.revenue > 0 && F.pct * 100 < target) add({ ...base, key: 'mrg:' + j.id, kind: 'Low margin', grp: F.pct < 0 ? 'urgent' : 'today', what: `Projected margin ${pct2(F.pct)} (target ${target}%) · ${money(F.gross)} on ${money(F.revenue)}`, due: '', acts: tdBtn('See costs', `data-act="tdFin" data-id="${j.id}"`, true) + tdLink('Open', base.href) });
      const late = (j.nextDue && j.nextDue < today) ? `Next action “${esc(j.nextAction || 'follow up')}” was due ${shortDay(j.nextDue)}` : (j.expectedInstall && j.expectedInstall < today && !j.start) ? `Expected install ${shortDay(j.expectedInstall)} passed, not scheduled` : '';
      if (late) add({ ...base, key: 'late:' + j.id, kind: 'Behind schedule', grp: 'urgent', what: late, due: '', acts: tdLink('Open', base.href, true) });
    });
  }
  // ── Tasks (older than 30 days go to “Older”) ──
  const old = ymd(addDays(new Date(), -30));
  (db.tasks || []).filter(t => !t.done && t.due && t.due <= wk && !leadTaskIds.has(t.id)).forEach(t => {
    const k = (t.link || {}).kind, area = k === 'lead' ? 'sales' : k === 'job' ? 'ops' : k === 'invoice' ? 'fin' : 'task';
    const rec = k === 'job' ? db.jobs.find(j => j.id === t.link.id) : k === 'lead' ? db.leads.find(l => l.id === t.link.id) : null;
    const href = k === 'lead' ? '#/deal/' + t.link.id : k === 'job' ? '#/job/' + t.link.id : k === 'invoice' ? '#/invoice/' + t.link.id : t.customerId ? '#/customer/' + t.customerId : '#/tasks';
    add({ key: 'task:' + t.id, area, kind: t.wf ? esc(t.wf) : 'Task', grp: t.due < old ? 'older' : tdGrp(t.due), div: rec ? (rec.division || (k === 'lead' ? leadDiv(rec) : '')) : '', ownerId: t.assignee || '', owner: techName(t.assignee) || '', who: t.customerId ? esc(cust(t.customerId).name) : (rec && rec.number ? esc(rec.number) : '—'), what: esc(t.title), due: t.due, href, acts: tdBtn('✓ Done', `data-act="tdTaskDone" data-id="${t.id}"`, true) + tdLink('Open', href) });
  });
  // ── Remaining alerts (conflicts, approvals, accounting, notices) ──
  try {
    const covered = /^(task|blk|unbilled|permit|permitrej|lead|inv|disp|appt):/;
    alertsAll().filter(a => !a.acked && !covered.test(a.key)).forEach(a => add({ key: 'al:' + a.key, area: /^(po|exc):/.test(a.key) ? 'fin' : /^cal:/.test(a.key) ? 'ops' : 'task', kind: esc(a.kind), grp: a.sev === 'bad' ? 'urgent' : a.sev === 'warn' ? 'today' : 'soon', div: '', ownerId: '', owner: '', who: esc(a.title || ''), what: esc(a.text || ''), due: '', href: a.href || '#/alerts', acts: tdLink('Open', a.href || '#/alerts', true) + tdBtn('Dismiss', `data-act="alertAck" data-k="${esc(a.key)}" data-l="${a.level || 1}"`) }));
  } catch (e) { /* alerts are optional here */ }
  return out;
}
function todayFiltered(items) {
  const f = state.filters, areas = tdAreas(), focus = f.tdArea && areas.includes(f.tdArea) ? [f.tdArea] : areas, mine = f.tdOwner === 'me';
  const meName = (tech(cloud.techId) || {}).name || '';
  return items.filter(x => focus.includes(x.area) && (!f.tdKind || x.key.startsWith(f.tdKind + ':')) && (state.div === 'all' || !x.div || x.div === state.div)
    && (!f.tdOwner || (mine ? (x.ownerId === cloud.techId || (meName && x.owner === meName)) : f.tdOwner === '__none' ? !x.owner : x.owner === f.tdOwner)));
}
const tdRow = x => `<div class="td-row g-${x.grp}" data-td="${esc(x.key)}"><div class="td-main"><div class="td-top"><span class="td-kind">${x.kind}</span>${x.div && DIV[x.div] ? `<span class="div-dot d-${x.div}" title="${DIV[x.div].name}"></span>` : ''}<a class="td-who" href="${x.href}">${x.who}</a></div><div class="td-what">${x.what}</div><div class="td-meta">${x.owner ? '👤 ' + esc(x.owner) : '<span class="muted">No owner</span>'}${x.due ? ' · ' + tdDue(x.due) : ''}</div></div><div class="td-acts">${x.acts}</div></div>`;
function todayKpis(items) {
  const r = myRole(), k = (l, v, s, kind) => `<button class="card kpi td-kpi ${state.filters.tdKind === kind ? 'on' : ''}" data-act="tdKind" data-v="${kind}"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></button>`, cnt = p => items.filter(x => x.key.startsWith(p + ':'));
  if (r === 'sales') return [k('New leads not contacted', cnt('lnew').length, 'call them first', 'lnew'), k('Visits', cnt('appt').length, 'today and this week', 'appt'), k('Proposals waiting', cnt('est').length, 'sent, no answer yet', 'est'), k('Follow-ups', cnt('lnext').length, `${cnt('lnext').filter(x => x.grp === 'urgent').length} overdue`, 'lnext'), `<a class="card kpi td-kpi" href="#/mycomm"><div class="l">Commissions owed to you</div><div class="v" id="homeComm">…</div><div class="s">See details →</div></a>`];
  if (['ops', 'office', 'purchasing'].includes(r)) return [k('To schedule', cnt('sched').length, 'ready, no date', 'sched'), k('Permits', cnt('ptodo').length + cnt('prej').length + cnt('plate').length, `${cnt('prej').length} need corrections`, 'p'), k('Blocked', cnt('blk').length, 'see who resolves it', 'blk'), k('Need a crew', cnt('crew').length, 'next 7 days', 'crew')];
  if (r === 'finance') return [k('Overdue invoices', money(sumBy(db.invoices.filter(i => invStatus(i) === 'overdue'), invBal)), `${cnt('inv').length} invoices`, 'inv'), k('Ready to invoice', cnt('unb').length, 'completed work', 'unb'), k('Expenses without project', cnt('bnp').length, 'assign them', 'bnp'), k('Tasks', cnt('task').length, 'due this week', 'task')];
  const ar = db.invoices.filter(i => !['void', 'draft'].includes(i.status) && invBal(i) > 0.009), act = db.jobs.filter(j => !['cancelled', 'completed'].includes(j.status) && !(j.ops && j.ops.closed));
  let rev = 0, gross = 0; if (canMoney()) act.forEach(j => { const F = finOf(j); rev += F.revenue; gross += F.gross; });
  return [canMoney() ? `<a class="card kpi td-kpi" href="#/invoices"><div class="l">Owed to us</div><div class="v">${money(sumBy(ar, invBal))}</div><div class="s">${ar.filter(i => invStatus(i) === 'overdue').length} overdue invoices →</div></a>` : '', canMoney() ? k('Margin on active projects', rev ? pct2(gross / rev) : '—', `${cnt('mrg').length} below target`, 'mrg') : '', k('Projects behind', cnt('late').length + cnt('past').length, 'open the list', 'late'), k('New leads not contacted', cnt('lnew').length, 'speed to lead', 'lnew')];
}
function todayView() {
  const f = state.filters, tab = f.tdTab || 'now', items = todayItems(), all = todayFiltered(items), areas = tdAreas();
  const owners = [...new Set(items.map(x => x.owner).filter(Boolean))].sort();
  const groups = tab === 'older' ? [['older', 'Older tasks — kept until the team reviews them']] : tab === 'week' ? TD_GRP : TD_GRP.slice(0, 2);
  const shown = n => Math.max(TD_PAGE, num(f['tdN_' + n]) || TD_PAGE);
  const listOf = g => all.filter(x => x.grp === g).sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.due || '9').localeCompare(String(b.due || '9')));
  const nowN = all.filter(x => ['urgent', 'today'].includes(x.grp)).length;
  return head(greet(), nowN ? `${nowN} thing${nowN > 1 ? 's' : ''} to do today · most urgent first` : 'You’re all caught up for today', `<button class="btn" data-act="taskNew">＋ Task</button><button class="btn primary" data-act="newLead">＋ New deal</button>`) +
  `<div class="grid g4 mb">${todayKpis(items.filter(x => areas.includes(x.area) && (state.div === 'all' || !x.div || x.div === state.div))).join('')}</div>
  <div class="card mb"><div class="td-bar">
    <div class="tabs td-tabs">${[['now', 'Today', nowN], ['week', 'Next 7 days', all.filter(x => x.grp !== 'older').length], ['older', 'Older', all.filter(x => x.grp === 'older').length]].map(([k, l, n]) => `<button data-act="tdTab" data-v="${k}" class="${tab === k ? 'on' : ''}">${l} <span class="muted">${n}</span></button>`).join('')}</div>
    <div class="row td-filters">
      ${areas.length > 2 ? `<select class="inp sm" data-act-input="tdArea" aria-label="Area"><option value="">All areas</option>${areas.map(a => `<option value="${a}" ${f.tdArea === a ? 'selected' : ''}>${TD_AREAS[a]}</option>`).join('')}</select>` : ''}
      <select class="inp sm" data-act-input="tdDiv" aria-label="Service"><option value="all">All services</option>${Object.entries(DIV).map(([k, v]) => `<option value="${k}" ${state.div === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select>
      <select class="inp sm" data-act-input="tdOwner" aria-label="Owner"><option value="">Everyone</option>${cloud.techId ? `<option value="me" ${f.tdOwner === 'me' ? 'selected' : ''}>Me</option>` : ''}<option value="__none" ${f.tdOwner === '__none' ? 'selected' : ''}>No owner</option>${owners.map(o => `<option ${f.tdOwner === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
      ${f.tdKind ? `<button class="btn sm" data-act="tdKind" data-v="">✕ Clear filter</button>` : ''}
    </div></div></div>
  ${groups.map(([g, label]) => { const L = listOf(g), n = shown(g); return `<div class="card mb td-group"><div class="card-h"><h3>${label} <span class="muted small">${L.length}</span></h3></div><div class="td-list">${L.slice(0, n).map(tdRow).join('') || `<div class="empty small">${g === 'urgent' ? 'Nothing overdue 🎉' : g === 'older' ? 'No old tasks.' : 'Nothing here.'}</div>`}</div>${L.length > n ? `<div class="card-b"><button class="btn sm" data-act="tdMore" data-g="${g}">Show ${Math.min(TD_PAGE, L.length - n)} more of ${L.length - n}</button></div>` : ''}</div>`; }).join('')}`;
}
function tdLogModal(l) {
  const c = cust(l.customerId), by = (tech(cloud.techId) || {}).name || me();
  form({
    title: `Log call · ${esc(c.name)}`,
    fields: [
      { type: 'html', html: `<div class="f full small muted">${esc(c.phone || 'No phone')} · ${esc([c.address, c.city].filter(Boolean).join(', '))} · ${esc(l.title || '')}${c.phone ? ` · <a href="tel:${esc(c.phone)}">✆ Call now</a>` : ''}</div>` },
      { k: 'outcome', label: 'Result', type: 'select', options: ['Reached — interested', 'Reached — call back later', 'Left voicemail', 'No answer', 'Not interested', 'Wrong number'] },
      { k: 'next', label: 'Next step', type: 'select', options: [['visit', 'Book a visit'], ['task', 'Follow up (task)'], ['', 'No next step']] },
      { k: 'date', label: 'Date', type: 'date', value: ymd(addDays(new Date(), 1)) }, { k: 'time', label: 'Time', type: 'time', value: '10:00' },
      { k: 'note', label: 'Notes', type: 'textarea', full: true },
    ],
    saveLabel: 'Save',
    onSave(v) {
      const text = v.outcome + (v.note ? ' — ' + v.note : ''), now = iso(new Date());
      l.history = [{ ts: now, by, text: `Call · ${text}` }, ...(l.history || [])].slice(0, 120);
      if (c.id) c.log = [{ ts: now, by, kind: 'call', text }, ...(c.log || [])].slice(0, 500);
      const lt = leadTasks(l)[0]; if (lt && lt.due <= ymd(new Date())) { lt.done = true; lt.doneAt = now; }
      if (v.next === 'visit' && v.date) {
        const start = iso(parseLocal(v.date, v.time || '10:00'));
        db.appts = db.appts || []; db.appts.unshift({ id: uid(), customerId: l.customerId, leadId: l.id, title: `Visit — ${c.name}`, start, status: 'booked', assignedTo: leadOwnerName(l) || by, techId: l.owner || cloud.techId || '', source: 'opsboss', createdAt: now });
        l.history.unshift({ ts: now, by, text: `Visit booked for ${fDay(start)} ${fT(start)}` }); toast('Call logged · visit booked');
      } else if (v.next === 'task' && v.date) { db.tasks.unshift({ id: uid(), title: `Follow up with ${c.name}`, due: v.date, assignee: l.owner || cloud.techId || '', done: false, customerId: l.customerId, link: { kind: 'lead', id: l.id }, createdAt: now }); toast('Call logged · follow-up created'); }
      else toast('Call logged');
    },
  });
}
Object.assign(ACT, {
  tdTab: el => { state.filters.tdTab = el.dataset.v; render(); },
  tdKind: el => { state.filters.tdKind = state.filters.tdKind === el.dataset.v ? '' : el.dataset.v; if (state.filters.tdKind) state.filters.tdTab = 'week'; render(); },
  tdMore: el => { const k = 'tdN_' + el.dataset.g; state.filters[k] = (num(state.filters[k]) || TD_PAGE) + TD_PAGE; render(); },
  tdLog: el => { const l = db.leads.find(x => x.id === el.dataset.id); if (l) tdLogModal(l); },
  tdTaskDone: el => { const t = byId('tasks', el.dataset.id); if (!t) return; t.done = true; t.doneAt = iso(new Date()); save(); render(); toast('Done'); },
  tdFin: el => { state.tabs.proj = 'financials'; location.hash = '#/job/' + el.dataset.id; },
});
Object.assign(INPUT, {
  tdArea: el => { state.filters.tdArea = el.value; render(); },
  tdOwner: el => { state.filters.tdOwner = el.value; render(); },
  tdDiv: el => { state.div = el.value; render(); },
});
{ const _homeV2 = ROUTES.home; ROUTES.home = () => { if (['tech', 'sub'].includes(myRole())) return _homeV2();
  let banner = ''; try { if (canAdmin() && setupSteps().some(x => !x.opt && x.ok === false)) banner = ((_homeV2().match(/<a class="card mb setup-banner"[\s\S]*?<\/a>/) || [])[0] || ''); } catch (e) { banner = ''; }
  let brief = ''; try { brief = briefCard(); } catch (e) { brief = ''; }
  const html = todayView(), i = html.indexOf('<div class="grid g4 mb">'); return (i > 0 ? html.slice(0, i) + banner + html.slice(i) : banner + html) + (brief ? `<div class="mt">${brief}</div>` : ''); }; }
NAV_ITEMS.home = ['home', '☀', 'Today'];
['owner', 'admin', 'ops', 'office'].forEach(r => { NAV_PRIMARY[r] = NAV_PRIMARY[r].filter(k => k !== 'mywork'); });

/* ── Project header: one main action by stage, and what is missing ── */
function projPrimary(j) {
  const bl = blockersOf(j).filter(b => b.kind === 'blocker');
  if (bl.length) return tdBtn('⛔ Resolve: ' + esc(bl[0].reason.slice(0, 40)), `data-act="resolveBlocker" data-id="${j.id}" data-b="${bl[0].id}"`, true);
  if (j.status === 'cancelled') return '';
  const done = j.status === 'completed' || (j.ops && j.ops.closed);
  if (done) { if (canMoney() && finOf(j).unbilled > 0.009) return tdBtn('$ Prepare invoice', `data-act="invoiceJob" data-id="${j.id}"`, true); return ''; }
  const pm = db.permits.filter(p => p.jobId === j.id);
  if (pm.some(p => p.status === 'rejected')) return tdLink('⚑ Fix permit corrections', '#/permits', true);
  if (pm.some(p => p.status === 'todo')) return tdLink('⚑ Request permit', '#/permits', true);
  if (!j.start) return tdBtn('📅 Schedule install', `data-act="editJob" data-id="${j.id}"`, true);
  if (!(j.techIds || []).length) return tdBtn('👷 Assign crew', `data-act="editJob" data-id="${j.id}"`, true);
  const f = flowOf(j), i = stageIdx(j);
  if (f.length && i < f.length - 1) return tdBtn('Advance to ' + esc(f[i + 1][1]) + ' →', `data-act="stageAdvance" data-id="${j.id}"`, true);
  return '';
}
function projMissing(j) {
  const m = [], pm = db.permits.filter(p => p.jobId === j.id);
  if (['cancelled'].includes(j.status)) return m;
  pm.filter(p => p.status === 'todo').forEach(p => m.push(`${p.type} permit not submitted`));
  pm.filter(p => p.status === 'submitted').forEach(p => m.push(`${p.type} permit waiting on ${p.jurisdiction || 'the town'}`));
  pm.filter(p => p.status === 'rejected').forEach(p => m.push(`${p.type} permit corrections`));
  if (!j.start && j.status !== 'completed') m.push('Install date');
  if (j.start && !(j.techIds || []).length) m.push('Crew');
  try { const st = photoStatus(j); if (st.total && st.missing.length) m.push(`${st.missing.length} required photo${st.missing.length > 1 ? 's' : ''}`); } catch (e) { /* no photo checklist */ }
  if (!j.nextAction) m.push('Next action');
  return m;
}
{
  const _ps = projSummary;
  projSummary = function (j) {
    const html = _ps(j), pa = projPrimary(j), miss = projMissing(j);
    const strip = `<div class="proj-do">${pa ? `<div class="proj-do-main">${pa}</div>` : ''}<div class="proj-miss">${miss.length ? `<b>Missing:</b> ${miss.map(esc).join(' · ')}` : '<span class="up">✓ Nothing missing</span>'}</div></div>`;
    const i = html.indexOf('<div class="calc-out"');
    return i > 0 ? html.slice(0, i) + strip + html.slice(i) : html;
  };
}

/* ═════════════ Company documents (licenses, insurance, vehicles, contractors) ═════════════ */
// Folders for the business. Technicians and subcontractors must upload the documents their role requires from
// "My documents"; each upload lands in the matching company folder, tagged with the person. Only owner/admin/ops/
// office/finance see the folders; a technician only sees their own documents (server rules in supabase/access.sql).
const COMP_FOLDERS = [['licenses', 'Licenses', '🪪'], ['insurance', 'Insurance', '🛡'], ['vehicles', 'Vehicles', '🚐'], ['contractor_licenses', 'Contractor licenses', '📜'], ['contractor_insurance', 'Contractor insurance', '📋']];
const CF = Object.fromEntries(COMP_FOLDERS.map(([k, l, i]) => [k, { label: l, icon: i }]));
const DOC_REQ_DEFAULT = { tech: ['licenses', 'insurance', 'vehicles'], sub: ['contractor_licenses', 'contractor_insurance', 'vehicles'] };
const CD_HINT = { licenses: 'Driver’s license, trade license (electrician, HVAC, sheet metal, CSL/HIC)', insurance: 'Health / auto / personal liability policy', vehicles: 'Registration and auto insurance card of the vehicle you drive for work', contractor_licenses: 'Company HIC / CSL / electrical license', contractor_insurance: 'Certificate of insurance (general liability + workers’ comp), Nexis Power as certificate holder' };
const compDocs = () => (db.compdocs = db.compdocs || []);
const docReqs = () => ({ ...DOC_REQ_DEFAULT, ...(db.settings.docReqs || {}) });
const canCompDocs = () => !cloud.on || ['owner', 'admin', 'ops', 'ops_manager', 'office', 'finance'].includes(cloud.role);
const personKind = t => (t && t.contractor) || (cloud.on && cloud.techId === (t || {}).id && cloud.role === 'sub') ? 'sub' : 'tech';
const docExpState = d => { if (!d.expires) return ['', '']; const n = tdDays(d.expires); return n < 0 ? ['Expired ' + shortDay(d.expires), 'bad'] : n <= 30 ? [`Expires in ${n} day${n === 1 ? '' : 's'}`, 'warn'] : ['Valid to ' + shortDay(d.expires), 'ok']; };
const docValid = d => d.status !== 'rejected' && !(d.expires && tdDays(d.expires) < 0);
// Field crew who must keep documents on file: technicians and subcontractors (not sales or office profiles).
const fieldPeople = () => db.techs.filter(t => t.contractor || t.docsRequired || !/sales|office|admin|account|manager|owner/i.test(t.role || ''));
function docCompliance(t) {
  const need = docReqs()[personKind(t)] || [], mine = compDocs().filter(d => d.techId === t.id);
  return need.map(f => { const ds = mine.filter(d => d.folder === f), ok = ds.filter(docValid), pend = ok.filter(d => d.status !== 'approved');
    const st = !ds.length ? ['Missing', 'bad'] : !ok.length ? (ds.some(d => d.status === 'rejected') ? ['Rejected — upload again', 'bad'] : ['Expired', 'bad']) : pend.length === ok.length ? ['Waiting for review', 'warn'] : ok.some(d => d.expires && tdDays(d.expires) <= 30) ? ['Expires soon', 'warn'] : ['OK', 'ok'];
    return { folder: f, docs: ds, st, ok: st[1] !== 'bad' }; });
}
const docRow = (d, admin) => { const t = tech(d.techId), ex = docExpState(d);
  return `<div class="cd-row"><span class="doc-ic">${/pdf/i.test(d.type || d.name) ? '📄' : /image/i.test(d.type || '') ? '🖼' : '📎'}</span><div class="cd-main"><button class="linkbtn b" data-act="cdOpen" data-id="${d.id}">${esc(d.title || d.name)}</button><div class="small muted">${esc(CF[d.folder] ? CF[d.folder].label : d.folder)}${admin ? ' · ' + (t ? esc(t.name) : 'Company') : ''}${d.number ? ' · #' + esc(d.number) : ''} · uploaded ${fDate(d.ts)}${d.byName ? ' by ' + esc(d.byName) : ''}</div></div>
  ${ex[0] ? `<span class="pill ${ex[1]}">${ex[0]}</span>` : ''}<span class="pill ${d.status === 'approved' ? 'ok' : d.status === 'rejected' ? 'bad' : 'warn'}">${d.status === 'approved' ? 'Approved' : d.status === 'rejected' ? 'Rejected' : 'Waiting for review'}</span>
  ${admin ? `<div class="row" style="gap:4px">${d.status !== 'approved' ? `<button class="btn sm ok" data-act="cdReview" data-id="${d.id}" data-s="approved">✓ Approve</button>` : ''}${d.status !== 'rejected' ? `<button class="btn sm" data-act="cdReview" data-id="${d.id}" data-s="rejected">Reject</button>` : ''}<button class="btn sm ghost danger" data-act="cdDel" data-id="${d.id}" title="Delete">✕</button></div>` : ''}</div>${d.status === 'rejected' && d.note ? `<div class="small down cd-note">Reason: ${esc(d.note)}</div>` : ''}`; };
ROUTES.compdocs = () => {
  if (!canCompDocs()) return head('Company documents', '') + '<div class="card"><div class="empty">Restricted to owners, admins, operations, office and finance.</div></div>';
  const f = state.filters.cdFolder || '', all = compDocs(), list = all.filter(d => !f || d.folder === f).sort((a, b) => String(a.expires || '9').localeCompare(String(b.expires || '9')));
  const people = fieldPeople(), comp = people.map(t => ({ t, c: docCompliance(t) })), missing = comp.filter(x => x.c.some(c => !c.ok)).length, review = all.filter(d => d.status === 'pending').length, expiring = all.filter(d => d.expires && tdDays(d.expires) <= 30 && d.status !== 'rejected').length;
  const req = docReqs();
  return head('Company documents', 'Licenses, insurance, vehicles and contractor paperwork — technicians upload theirs from My documents', `<button class="btn" data-act="cdReqs">Required documents</button><button class="btn primary" data-act="cdUpload" data-f="${f}">⬆ Upload</button>`) + `
  <div class="grid g4 mb">${kpi('People missing documents', missing, `of ${people.length} technicians & subs`)}${kpi('Waiting for review', review, 'approve or reject')}${kpi('Expired or expiring', expiring, 'next 30 days')}${kpi('Documents on file', all.length, `${COMP_FOLDERS.length} folders`)}</div>
  <div class="cd-folders mb">${[['', 'All', '🗂'], ...COMP_FOLDERS].map(([k, l, i]) => `<button class="cd-folder ${f === k ? 'on' : ''}" data-act="cdFolder" data-v="${k}"><span class="cd-fi">${i}</span><span class="b">${l}</span><span class="small muted">${(k ? all.filter(d => d.folder === k) : all).length} files${k && all.some(d => d.folder === k && d.expires && tdDays(d.expires) < 0) ? ' · <span class="down">expired</span>' : ''}</span></button>`).join('')}</div>
  <div class="grid g-2-1">
    <div class="card"><div class="card-h"><h3>${f ? CF[f].icon + ' ' + CF[f].label : '🗂 All documents'} <span class="muted small">${list.length}</span></h3></div><div class="card-b">${list.map(d => docRow(d, true)).join('') || '<div class="empty small">No documents in this folder yet.</div>'}</div></div>
    <div class="card"><div class="card-h"><h3>Team compliance</h3></div><div class="card-b">${comp.map(({ t, c }) => `<div class="cd-person"><div class="row" style="justify-content:space-between;gap:8px"><div><div class="b">${esc(t.name)}</div><div class="small muted">${esc(t.role || '')}</div></div><select class="inp sm" style="width:auto" data-act-input="cdKind" data-id="${t.id}" aria-label="Type"><option value="tech" ${personKind(t) === 'tech' ? 'selected' : ''}>Technician</option><option value="sub" ${personKind(t) === 'sub' ? 'selected' : ''}>Subcontractor</option></select></div>
      <div class="cd-chk"><span class="pill" data-gc-tech="${t.id}">📅 ${cloud.on ? '…' : 'Calendar: sign in to see'}</span>${c.map(x => `<span class="pill ${x.st[1]}" title="${esc(CF[x.folder].label)}">${x.st[1] === 'ok' ? '✓' : x.st[1] === 'warn' ? '…' : '✕'} ${esc(CF[x.folder].label)} · ${esc(x.st[0])}</span>`).join('') || '<span class="small muted">Nothing required</span>'}</div></div>`).join('') || '<div class="small muted">No technicians yet.</div>'}
      <p class="small muted mt">Required — Technicians: ${req.tech.map(k => CF[k].label).join(', ') || 'none'}. Subcontractors: ${req.sub.map(k => CF[k].label).join(', ') || 'none'}.</p></div></div>
  </div>`;
};
// Technician / subcontractor: their own documents and what is still required.
ROUTES.mydocs = () => {
  const tid = cloud.on ? cloud.techId : (state.filters.cdAs || (fieldPeople()[0] || {}).id);
  const t = tech(tid);
  if (!t) return head('My documents', '') + `<div class="card"><div class="empty">${cloud.on ? 'Your login isn’t linked to a Team profile yet — ask the office to link it.' : 'Add a technician in Team first.'}</div></div>`;
  const c = docCompliance(t), left = c.filter(x => !x.ok);
  return head('My documents', left.length ? `Required: upload ${left.map(x => CF[x.folder].label).join(', ')}` : 'All required documents are on file ✓') +
  (cloud.on ? '' : `<div class="card mb"><div class="card-b row"><span class="small muted">Demo — viewing as</span><select class="inp sm" style="width:auto" data-act-input="cdAs">${fieldPeople().map(x => `<option value="${x.id}" ${x.id === t.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div></div>`) +
  `<div class="cd-req">${c.map(x => `<div class="card cd-reqcard ${x.ok ? '' : 'need'}"><div class="card-b"><div class="row" style="justify-content:space-between;gap:8px;align-items:flex-start"><div><div class="b">${CF[x.folder].icon} ${CF[x.folder].label}</div><div class="small muted">${esc(CD_HINT[x.folder] || '')}</div></div><span class="pill ${x.st[1]}">${x.st[1] === 'ok' ? '✓ ' : x.st[1] === 'bad' ? '⚠ ' : ''}${esc(x.st[0])}</span></div>
    ${x.docs.map(d => docRow(d, false)).join('')}
    <button class="btn ${x.ok ? '' : 'primary'} big mt" data-act="cdUpload" data-f="${x.folder}" data-t="${t.id}">⬆ ${x.docs.length ? 'Upload another' : 'Upload'} ${CF[x.folder].label.toLowerCase()}</button></div></div>`).join('') || '<div class="card"><div class="empty">No documents are required for your role.</div></div>'}</div>
  <p class="small muted">Files go straight to ${esc(db.settings.company || 'the company')}’s folders. Only you and the office can see them.</p>`;
};
function cdUploadModal(folder, techId) {
  const admin = canCompDocs() && !techId;
  const m = form({
    title: 'Upload document',
    fields: [
      { k: 'folder', label: 'Folder', type: 'select', options: COMP_FOLDERS.map(([k, l]) => [k, l]), value: folder || 'licenses' },
      ...(admin ? [{ k: 'techId', label: 'Belongs to', type: 'select', options: [['', `The company (${db.settings.company || 'company'})`], ...fieldPeople().map(t => [t.id, t.name])], value: '' }] : []),
      { k: 'title', label: 'Document', full: true, required: true, ph: 'e.g. MA Driver’s license, HIC registration, GL certificate' },
      { k: 'number', label: 'Number (license / policy / plate)' }, { k: 'expires', label: 'Expiration date', type: 'date' },
      { type: 'html', html: `<label class="f full">File (PDF or photo, up to 25 MB)<input type="file" id="cdFile" accept=".pdf,.jpg,.jpeg,.png,.heic" capture="environment"></label>` },
    ],
    saveLabel: 'Upload',
    onSave(v, bg) {
      const file = $('#cdFile', bg).files[0];
      if (!file) { toast('Choose the file to upload'); return false; }
      if (file.size > DOC_MAX) { toast('File larger than 25 MB'); return false; }
      if (['licenses', 'insurance', 'contractor_licenses', 'contractor_insurance'].includes(v.folder) && !v.expires) { toast('Add the expiration date'); return false; }
      const btn = $('[data-save]', bg); if (btn.disabled) return false; btn.disabled = true; btn.textContent = 'Uploading…';
      const owner = admin ? v.techId : techId, id = uid(), safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80), path = cpath(`company/${v.folder}/${owner || 'company'}/${id}-${safe}`);
      (async () => {
        if (cloud.on) { const { error } = await cloud.sb.storage.from('opsboss-photos').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false }); if (error) { toast('Upload failed: ' + error.message + ' — try again'); btn.disabled = false; btn.textContent = 'Upload'; return; } }
        compDocs().unshift({ id, folder: v.folder, techId: owner || '', title: v.title, number: v.number, expires: v.expires, name: file.name, path: cloud.on ? path : '', size: file.size, type: file.type || '', status: canCompDocs() && admin ? 'approved' : 'pending', by: me(), byName: (tech(cloud.techId) || {}).name || '', ts: iso(new Date()) });
        m.close(); save(); render(); toast(cloud.on ? 'Document uploaded' : 'Saved (demo mode keeps no files)');
      })();
      return false;
    },
  });
}
Object.assign(ACT, {
  cdFolder: el => { state.filters.cdFolder = el.dataset.v; render(); },
  cdUpload: el => cdUploadModal(el.dataset.f, el.dataset.t || ''),
  cdOpen: async el => { const d = compDocs().find(x => x.id === el.dataset.id); if (!d) return; if (!cloud.on || !d.path) { toast('Sign in to open documents'); return; } const w = window.open('', '_blank'); const { data, error } = await cloud.sb.storage.from('opsboss-photos').createSignedUrl(d.path, 600); if (error || !data) { if (w) w.close(); toast('Could not open the file'); return; } if (w) w.location = data.signedUrl; else location.href = data.signedUrl; },
  cdReview: el => { const d = compDocs().find(x => x.id === el.dataset.id); if (!d) return; const done = () => { const t = db.tasks.find(x => x.dedupe === 'cd:' + d.id && !x.done); if (t) { t.done = true; t.doneAt = iso(new Date()); } };
    if (el.dataset.s === 'approved') { d.status = 'approved'; d.reviewedBy = me(); d.reviewedAt = iso(new Date()); d.note = ''; done(); save(); render(); toast('Approved'); return; }
    form({ title: 'Reject document', fields: [{ k: 'note', label: 'Reason (the technician sees it)', full: true, required: true, ph: 'e.g. expired, unreadable, wrong certificate holder' }], saveLabel: 'Reject', onSave(v) { d.status = 'rejected'; d.note = v.note; d.reviewedBy = me(); d.reviewedAt = iso(new Date()); done(); if (d.techId) db.tasks.unshift({ id: uid(), title: `Upload again: ${d.title} (${v.note})`, due: ymd(new Date()), done: false, assignee: d.techId, link: null, wf: 'Company documents', createdAt: iso(new Date()) }); } }); },
  cdDel: el => { const d = compDocs().find(x => x.id === el.dataset.id); if (!d) return; confirmDlg(`Delete “${esc(d.title || d.name)}”?`, async () => { if (cloud.on && d.path) { const { error } = await cloud.sb.storage.from('opsboss-photos').remove([d.path]); if (error) { toast(error.message); return; } } db.compdocs = compDocs().filter(x => x.id !== d.id); save(); render(); toast('Deleted'); }); },
  cdReqs: () => { const r = docReqs(); modal({ title: 'Required documents', body: `<p class="small muted">What each person must upload when their account is opened.</p><div class="grid g2">${[['tech', 'Technicians'], ['sub', 'Subcontractors']].map(([k, l]) => `<div><div class="b mb">${l}</div>${COMP_FOLDERS.map(([f, fl]) => `<label class="check"><input type="checkbox" data-rq="${k}" value="${f}" ${r[k].includes(f) ? 'checked' : ''}><span>${fl}</span></label>`).join('')}</div>`).join('')}</div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="rqSave">Save</button>', onMount(bg, close) { $('#rqSave', bg).onclick = () => { db.settings.docReqs = { tech: $$('[data-rq=tech]:checked', bg).map(i => i.value), sub: $$('[data-rq=sub]:checked', bg).map(i => i.value) }; close(); save(); render(); toast('Saved'); }; } }); },
});
Object.assign(INPUT, {
  cdKind: el => { const t = tech(el.dataset.id); if (!t) return; t.contractor = el.value === 'sub'; save(); render(); },
  cdAs: el => { state.filters.cdAs = el.value; render(); },
});
// Menu, access and reminders
NAV.splice(NAV.findIndex(n => n[0] === 'team'), 0, ['compdocs', '🗂', 'Company documents']);
NAV.push(['mydocs', '🗂', 'My documents']);
NAV_ITEMS.compdocs = ['compdocs', '🗂', 'Company documents']; NAV_ITEMS.mydocs = ['mydocs', '🗂', 'My documents'];
['tech', 'sub'].forEach(r => NAV_PRIMARY[r] = [...NAV_PRIMARY[r], 'mydocs']);
{ const _ral = roleAllowList; roleAllowList = function () { const a = _ral(); return a && ['tech', 'sub'].includes(cloud.role) ? [...a, 'mydocs'] : a; };
}
// Technician home: mandatory banner until the required documents are on file.
{ const _h = ROUTES.home; ROUTES.home = () => { const html = _h(); if (!cloud.on || !['tech', 'sub'].includes(cloud.role)) return html; const t = tech(cloud.techId); if (!t) return html;
  const left = docCompliance(t).filter(x => !x.ok); if (!left.length) return html;
  const banner = `<a class="card mb cd-banner" href="#/mydocs"><div class="card-b"><b>⚠ Required: upload your documents</b><div class="small">${left.map(x => `${CF[x.folder].label} (${x.st[0].toLowerCase()})`).join(' · ')}</div><span class="btn primary big mt">Upload now</span></div></a>`;
  const i = html.indexOf('<div class="today-list">'); return i > 0 ? html.slice(0, i) + banner + html.slice(i) : banner + html; }; }
// Today (office): documents to review, missing, expiring.
{ const _ti = todayItems; todayItems = function () { const out = _ti(); if (!canCompDocs()) return out;
  compDocs().filter(d => d.status === 'pending').forEach(d => out.push({ key: 'cdrev:' + d.id, area: 'ops', kind: 'Document', grp: 'today', div: '', ownerId: '', owner: '', who: esc((tech(d.techId) || {}).name || 'Company'), what: `Review ${esc(CF[d.folder].label.toLowerCase())}: ${esc(d.title)}`, due: '', href: '#/compdocs', acts: tdBtn('✓ Approve', `data-act="cdReview" data-id="${d.id}" data-s="approved"`, true) + tdLink('Open folder', '#/compdocs') }));
  compDocs().filter(d => d.expires && d.status !== 'rejected' && tdDays(d.expires) <= 30).forEach(d => { const n = tdDays(d.expires); out.push({ key: 'cdexp:' + d.id, area: 'ops', kind: n < 0 ? 'Expired document' : 'Document expiring', grp: n < 0 ? 'urgent' : n <= 7 ? 'today' : 'soon', div: '', ownerId: d.techId || '', owner: (tech(d.techId) || {}).name || '', who: esc((tech(d.techId) || {}).name || 'Company'), what: `${esc(d.title)} · ${esc(CF[d.folder].label)}`, due: d.expires, href: '#/compdocs', acts: tdLink('Open folder', '#/compdocs', true) }); });
  fieldPeople().forEach(t => { const miss = docCompliance(t).filter(x => x.st[0] === 'Missing'); if (miss.length) out.push({ key: 'cdmiss:' + t.id, area: 'ops', kind: 'Missing documents', grp: 'today', div: '', ownerId: t.id, owner: t.name, who: esc(t.name), what: `Hasn’t uploaded: ${miss.map(x => CF[x.folder].label).join(', ')}`, due: '', href: '#/compdocs', acts: (t.phone ? tdLink('✆ Call', 'tel:' + esc(t.phone)) : '') + tdLink('Open folder', '#/compdocs', true) }); });
  return out; }; }

/* ── Google Calendar for technicians: connect from their home / My documents; office sees who is connected ── */
{ const _h = ROUTES.home; ROUTES.home = () => { const html = _h(); if (!['tech', 'sub'].includes(myRole())) return html; return html + `<div id="gcTech">${gcalCard()}</div>`; };
  const _ha = ROUTES['home:after']; ROUTES['home:after'] = async (...a) => { if (_ha) _ha(...a); if ($('#gcTech')) { await gcalStatus(); const s = gcalState && gcalState.s; if (s && s.connected && $('#gcTech')) $('#gcTech').classList.add('gc-ok'); } }; }
{ const _m = ROUTES.mydocs; ROUTES.mydocs = () => { const html = _m(); const i = html.indexOf('<div class="cd-req">'); return i > 0 ? html.slice(0, i) + `<div class="mb">${gcalCard().replace('card mt', 'card')}</div>` + html.slice(i) : html; };
  ROUTES['mydocs:after'] = () => gcalStatus(); }
{ ROUTES['compdocs:after'] = async () => {
    if (!cloud.on) return; let s; try { s = (gcalState && Date.now() - gcalState.at < 30000) ? gcalState.s : await gcalCall('status'); gcalState = { at: Date.now(), s }; } catch (e) { return; }
    const byEmail = new Map((s.team || []).map(m => [String(m.email || '').toLowerCase(), m]));
    $$('[data-gc-tech]').forEach(el => { const t = tech(el.dataset.gcTech), m = t && byEmail.get(String(t.email || '').toLowerCase()); el.className = 'pill ' + (m && m.connected ? 'ok' : ''); el.textContent = !s.configured ? '📅 Calendar not set up' : m && m.connected ? '📅 Google Calendar connected' : '📅 Calendar not connected'; });
  }; }

// After Google sign-in the app comes back to #/settings?gcal=…; people without Settings land on their home instead.
function gcalReturn() {
  const h = location.hash; if (!/^#\/settings\?.*gcal=/.test(h) || routeAllowed('settings')) return false;
  const v = new URLSearchParams(h.split('?')[1]).get('gcal'), okc = v === 'connected';
  history.replaceState(null, '', location.pathname + location.search + '#/home');
  toast(okc ? 'Google Calendar connected ✓ — your jobs will appear in your calendar' : 'Google Calendar: ' + v);
  if (okc) { gcalState = null; gcalSoon(500); }
  render(); return true;
}
window.addEventListener('hashchange', gcalReturn);
{ const _r = render; render = function (...a) { if (cloud.on && cloud.role && gcalReturn()) return; return _r.apply(this, a); }; }


/* ═════════════ Proposal builder (Solar · Roofing · HVAC) ═════════════ */
// Precios y fórmulas tomados del Nexis Command Center. Los admins los cambian en Proposal builder → Pricing.
const HV_CAT = `a|Midea|MAUHE-H18B-2A|18000||1302|EVOX G2 air handler
a|Midea|MAUSE-H18B-2A|18000||1901|EVOX G3 air handler
a|Midea|MAUSE-H24B-2A|24000||2008|EVOX G3 air handler
a|Midea|MAUHE-H24B-2A|24000||1322|EVOX G2 air handler
a|Midea|MAUHE-H30B-2A|30000||1463|EVOX G2 air handler
a|Midea|MAUSE-H30B-2A|30000||2221|EVOX G3 air handler
a|Midea|MAUSE-H36B-2A|36000||2170|EVOX G3 air handler
a|Midea|MAUHE-H36B-2A|36000||1496|EVOX G2 air handler
a|Midea|MAUSE-H48B-2A|48000||2519|EVOX G3 air handler
a|Midea|MAUHE-H48B-2A|48000||1852|EVOX G2 air handler
a|Midea|MAUHE-H60B-2A|60000||1714|EVOX G2 air handler
a|Midea|MAUSE-H60B-2A|60000||2665|EVOX G3 air handler
a|Mitsubishi|PVA-AA12NL|12000||2822|P-Series air handler
a|Mitsubishi|SVZ-AP12NL|12000||2213|SVZ air handler
a|Mitsubishi|SVZ-AP18NL|18000||2376|SVZ air handler
a|Mitsubishi|PVA-AA18NL|18000||3027|P-Series air handler
a|Mitsubishi|PVA-AA24NL|24000||3241|P-Series air handler
a|Mitsubishi|SVZ-AP24NL|24000||2547|SVZ air handler
a|Mitsubishi|SVZ-AP30NL|30000||2725|SVZ air handler
a|Mitsubishi|PVA-AA30NL|30000||3473|P-Series air handler
a|Mitsubishi|SVZ-AP36NL|36000||2846|SVZ air handler
a|Mitsubishi|PVA-AA36NL|36000||3707|P-Series air handler
a|Mitsubishi|PVA-AA42NL|42000||4181|P-Series air handler
a|Mitsubishi|SVZ-AP48NL|48000||2866|SVZ air handler
a|Mitsubishi|PVA-AA48NL|48000||4223|P-Series air handler
a|Mitsubishi|PVA-AA60NL|60000||4265|P-Series air handler
c4|Midea|MACHU-H36B-2A|36000||1672|ceiling cassette
c1|Innovair|MCO09H2BHRA|9000||856|1-way cassette
c1|Innovair|MCO18H2BHRA|18000||914|1-way cassette
c1|Midea|MCAHU-H06B-2A|6000||925|1-way cassette
c1|Midea|MCAHU-H09B-2A|9000||960|1-way cassette
c1|Midea|MCAHU-H12B-2A|12000||986|1-way cassette
c1|Midea|MCAHU-H18B-2A|18000||1000|1-way cassette
c4|Innovair|MCS09H2BHRA|9000||630|4-way cassette
c4|Innovair|MCS12H2BHRA|12000||669|4-way cassette
c4|Innovair|MCS18H2BHRA|18000||685|4-way cassette
c4|Innovair|MCS24H2BHRA|24000||757|4-way cassette
d|Midea|MO1HE-H18B-2A|18000|1|1383|EVOX outdoor (H)
d|Midea|MO1HE-H24B-2A|24000|1|1816|EVOX outdoor (H)
d|Midea|MO1HE-H30B-2A|30000|1|2310|EVOX outdoor (H)
d|Midea|MO1SE-H36B-2A|36000|1|2630|EVOX outdoor
d|Midea|MO1HE-H36B-2A|36000|1|2522|EVOX outdoor (H)
d|Midea|MO1HE-H48B-2A|48000|1|3333|EVOX outdoor (H)
d|Midea|MO1HE-H60B-2A|60000|1|3868|EVOX outdoor (H)
d|Mitsubishi|PUZ-AK12NL|12000|1|2690|PUZ outdoor
d|Mitsubishi|SUZ-AA12NL|12000|1|1768|SUZ outdoor
d|Mitsubishi|SUZ-AA12NLHZ|12000|1|2390|SUZ Hyper-Heat outdoor (H)
d|Mitsubishi|PUZ-AK18NL|18000|1|3242|PUZ outdoor
d|Mitsubishi|SUZ-AA18NL|18000|1|2631|SUZ outdoor
d|Mitsubishi|SUZ-AA18NLHZ|18000|1|3226|SUZ Hyper-Heat outdoor (H)
d|Mitsubishi|PUZ-AH24NL|24000|1|3724|PUZ outdoor
d|Mitsubishi|PUZ-AK24NLHZ|24000|1|5710|PUZ Hyper-Heat outdoor (H)
d|Mitsubishi|SUZ-AK24NLHZ|24000|1|4081|SUZ Hyper-Heat outdoor (H)
d|Mitsubishi|SUZ-AA24NL|24000|1|3089|SUZ outdoor
d|Mitsubishi|PUZ-AH30NL|30000|1|4206|PUZ outdoor
d|Mitsubishi|SUZ-AK30NLHZ|30000|1|5055|SUZ Hyper-Heat outdoor (H)
d|Mitsubishi|SUZ-AA30NL|30000|1|3646|SUZ outdoor
d|Mitsubishi|PUZ-AK30NLHZ|30000|1|7059|PUZ Hyper-Heat outdoor (H)
d|Mitsubishi|PUZ-AK36NLHZ|36000|1|7738|PUZ Hyper-Heat outdoor (H)
d|Mitsubishi|PUZ-AK36NL|36000|1|4648|PUZ outdoor
d|Mitsubishi|SUZ-AK36NLHZ|36000|1|5430|SUZ Hyper-Heat outdoor (H)
d|Mitsubishi|SUZ-AA36NL|36000|1|4109|SUZ outdoor
d|Mitsubishi|PUZ-AK42NLHZ|42000|1|8357|PUZ Hyper-Heat outdoor (H)
d|Mitsubishi|PUZ-AK42NL|42000|1|5165|PUZ outdoor
d|Mitsubishi|PUZ-AK48NLHZ|48000|1|9025|PUZ Hyper-Heat outdoor (H)
d|Mitsubishi|SUZ-AK48NLHZ|48000|1|6733|SUZ Hyper-Heat outdoor (H)
d|Mitsubishi|SUZ-AK48NL|48000|1|4959|SUZ outdoor
d|Mitsubishi|PUZ-AK48NL|48000|1|5584|PUZ outdoor
d|Mitsubishi|PUZ-AK60NL|60000|1|6028|PUZ outdoor
f|Innovair|MCW12H2BHRA|12000||752|floor console
f|Innovair|MCW16H2BHRA|16000||779|floor console
f|Midea|MFAHU-H09B-2A|9000||742|floor console
f|Midea|MFAHU-H12B-2A|12000||785|floor console
f|Midea|MFAHU-H16B-2A|16000||813|floor console
m|Fujitsu|AOUH18KWAS2|18000|2|2462|multi-zone
m|Fujitsu|AOUH18KWAH2|18000|2|3332|Hyper Heat multi-zone (H)
m|Fujitsu|AOUH24KWAS3|24000|3|2708|multi-zone
m|Fujitsu|AOUH24KWAH3|24000|3|3186|Hyper Heat multi-zone (H)
m|Fujitsu|AOUH36KWAH4|36000|4|5447|Hyper Heat multi-zone (H)
m|Fujitsu|AOUH36KWAS4|36000|4|4250|multi-zone
m|Fujitsu|AOUH45KWBS5|45000|5|4983|multi-zone
m|Innovair|MOM18H2BH3A|18000|3|1927|Hyper multi-zone (H)
m|Innovair|MOM18H2BM3A|18000|3|1523|multi-zone
m|Innovair|MOM27H2BM4B|27000|4|2050|multi-zone
m|Innovair|MOM27H2BH4A|27000|4|2335|Hyper multi-zone (H)
m|Innovair|MOM36H2BH5A|36000|5|4303|Hyper multi-zone (H)
m|Innovair|MOM36H2BM5B|36000|5|3022|multi-zone
m|Innovair|MOM48H2BH6A|48000|6|4687|Hyper multi-zone (H)
m|Innovair|MOM48H2BM6B|48000|6|3840|multi-zone
m|Midea|MO3HX-H18B-2A|18000|3|1891|Hyper Heat multi-zone (H)
m|Midea|MO4HX-H27B-2A|27000|4|2819|Hyper Heat multi-zone (H)
m|Midea|MO5HX-H36B-2A|36000|5|3585|Hyper Heat multi-zone (H)
m|Midea|MO6HX-H48B-2A|48000|6|3988|Hyper Heat multi-zone (H)
m|Midea|MO6HX-H60B-2A|60000|6|4155|Hyper Heat multi-zone (H)
m|Mitsubishi|MXZ-2D20NLHZ|20000|2|3234|H2i Hyper-Heat multi-zone (H)
m|Mitsubishi|MXZ-3D24NLHZ|24000|3|4498|H2i Hyper-Heat multi-zone (H)
m|Mitsubishi|MXZ-3D30NLHZ|30000|3|4842|H2i Hyper-Heat multi-zone (H)
m|Mitsubishi|MXZ-SM36NLHZ|36000|8|5494|Smart Multi Hyper-Heat (H)
m|Mitsubishi|MXZ-SM42NLHZ|42000|8|6702|Smart Multi Hyper-Heat (H)
m|Quilt|QO1-M2Z18-NC-NA|18000|2|1899|2-zone outdoor
m|Quilt|QO1-M3Z27-NC-NA|27000|3|2399|3-zone outdoor
s|Fujitsu|AOUH09KZAH1|9000|1|1484|single-zone (H)
s|Fujitsu|AOUH12KZAH1|12000|1|1620|single-zone (H)
s|Fujitsu|AOUH15KZAH1|15000|1|1735|single-zone (H)
s|Fujitsu|AOUH18KZAH1|18000|1|2087|single-zone (H)
s|Fujitsu|AOUH24KZAH1|24000|1|2440|single-zone (H)
s|Fujitsu|AOUH30KPAS1|30000|1|2031|single-zone
s|Fujitsu|AOUH36KPAS1|36000|1|2707|single-zone
s|Innovair|MOS09H2BM0A|9000|1|868|single-zone
s|Innovair|MOS12H2BM0A|12000|1|860|single-zone
s|Innovair|MOS18H2BM0A|18000|1|1128|single-zone
s|Innovair|MOS24H2BM0A|24000|1|1418|single-zone
s|Midea|MO1HS-H06B-2A|6000|1|1022|Hyper Heat single-zone (H)
s|Midea|MO1HS-H09B-2A|9000|1|1249|Hyper Heat single-zone (H)
s|Midea|MO1HS-H12B-2A|12000|1|1340|Hyper Heat single-zone (H)
s|Midea|MO1HS-H18B-2A|18000|1|1587|Hyper Heat single-zone (H)
s|Midea|MO1HS-H24B-2A|24000|1|1879|Hyper Heat single-zone (H)
s|Midea|MO1HS-H33B-2A|33000|1|2083|Hyper Heat single-zone (H)
s|Mitsubishi|MUZ-GX09NLHZ|9000|1|1740|H2i Hyper-Heat single-zone (H)
s|Mitsubishi|MUZ-GX12NLHZ|12000|1|1959|H2i Hyper-Heat single-zone (H)
s|Mitsubishi|MUZ-GX15NLHZ|15000|1|2267|H2i Hyper-Heat single-zone (H)
s|Mitsubishi|MUZ-GX18NLHZ|18000|1|2496|H2i Hyper-Heat single-zone (H)
s|Mitsubishi|MUZ-GX24NLHZ|24000|1|3166|H2i Hyper-Heat single-zone (H)
s|Mitsubishi|MUZ-GX30NL|30000|1|3197|single-zone
s|Mitsubishi|MUZ-GX36NL|36000|1|3822|single-zone
sd|Midea|MDLHU-H06B-2A|6000||821|low-static slim duct
sd|Midea|MDHHU-H09B-2A|9000||956|high-static slim duct
sd|Midea|MDLHU-H09B-2A|9000||927|low-static slim duct
sd|Midea|MDHHU-H12B-2A|12000||1084|high-static slim duct
sd|Midea|MDLHU-H12B-2A|12000||993|low-static slim duct
sd|Midea|MDHHU-H18B-2A|18000||1137|high-static slim duct
sd|Midea|MDLHU-H18B-2A|18000||1053|low-static slim duct
sd|Midea|MDHHU-H24B-2A|24000||1334|high-static slim duct
w|Fujitsu|ASUH07KPAS|7000||602|wall unit
w|Fujitsu|ASUH09KPAS|9000||618|wall unit
w|Fujitsu|ASUH09KZAS|9000||810|wall unit
w|Fujitsu|ASUH12KPAS|12000||665|wall unit
w|Fujitsu|ASUH12KZAS|12000||892|wall unit
w|Fujitsu|ASUH15KPAS|15000||958|wall unit
w|Fujitsu|ASUH15KZAS|15000||960|wall unit
w|Fujitsu|ASUH18KZAS|18000||1233|wall unit
w|Fujitsu|ASUH18KPAS|18000||1329|wall unit
w|Fujitsu|ASUH24KZAS|24000||1312|wall unit
w|Fujitsu|ASUH30KPAS|30000||1354|wall unit
w|Fujitsu|ASUH36KPAS|36000||1806|wall unit
w|Innovair|MHW06H2BHRB|6000||370|E-Z hi-wall
w|Innovair|MHW09H2BHRB|9000||386|E-Z hi-wall
w|Innovair|MHW12H2BHRB|12000||436|E-Z hi-wall
w|Innovair|MHW18H2BHRB|18000||528|E-Z hi-wall
w|Innovair|MHW24H2BHRB|24000||620|E-Z hi-wall
w|Midea|MSEHU-H06B-2A|6000||446|Extreme Heat wall unit
w|Midea|MSEHU-H09B-2A|9000||468|Extreme Heat wall unit
w|Midea|MSEHU-H12B-2A|12000||496|Extreme Heat wall unit
w|Midea|MSEHU-H18B-2A|18000||645|Extreme Heat wall unit
w|Midea|MSEHU-H24B-2A|24000||760|Extreme Heat wall unit
w|Midea|MSEHU-H33B-2A|33000||810|Extreme Heat wall unit
w|Mitsubishi|MSZ-GX06NL|6000||704|GX wall unit
w|Mitsubishi|MSZ-FX06NL|6000||770|FX i-See wall unit
w|Mitsubishi|MSZ-GX09NL|9000||775|GX wall unit
w|Mitsubishi|MSZ-FX09NL|9000||848|FX i-See wall unit
w|Mitsubishi|MSZ-GX12NL|12000||915|GX wall unit
w|Mitsubishi|MSZ-FX12NL|12000||998|FX i-See wall unit
w|Mitsubishi|MSZ-FX15NL|15000||1125|FX i-See wall unit
w|Mitsubishi|MSZ-GX15NL|15000||1038|GX wall unit
w|Mitsubishi|MSZ-GX18NL|18000||1148|GX wall unit
w|Mitsubishi|MSZ-FX18NL|18000||1268|FX i-See wall unit
w|Mitsubishi|MSZ-FX24NL|24000||1421|FX i-See wall unit
w|Mitsubishi|MSZ-GX24NL|24000||1293|GX wall unit
w|Mitsubishi|MSZ-GX30NL|30000||1338|GX wall unit
w|Mitsubishi|MSZ-GX36NL|36000||1852|GX wall unit
w|Quilt|QI1-M09-N-NA|9000||799|universal wall unit`.split('\n').map(l => { const [c, b, m, btu, z, cost, d] = l.split('|'); return { c, b, m, btu: +btu, z: +z || 0, cost: +cost, d: d.replace(' (H)', ''), hyper: /\(H\)$/.test(d) }; });
const HV_TYPES = [['w', 'Wall unit'], ['f', 'Floor console'], ['c1', '1-way ceiling cassette'], ['c4', 'Ceiling cassette'], ['sd', 'Slim ducted (concealed)'], ['a', 'Ducted air handler (central)']];
const HV_TYPE = Object.fromEntries(HV_TYPES);
const HV_BRANDS = ['Mitsubishi', 'Midea', 'Fujitsu', 'Innovair', 'Quilt'];
const PR_DEF = {
  bundle: { per: 500, max: 1000 }, discountCapPct: 5,
  brand: { color: '#0b2545', accent: '#f5a524', logo: '', web: 'nexispower.com' },
  // Fotos del proposal: portada por servicio y equipos. Claves planas; las de marca son hvac.<Marca>.<tipo|out|hero>.
  photos: { 'hero.solar': 'img/proposal/solar-cover.jpg', 'hero.roofing': 'img/proposal/hero-roofing.jpg', 'hero.hvac': 'img/proposal/hvac-cover.jpg', 'solar.panel': 'img/proposal/eq-panel.jpg', 'solar.inverter': 'img/proposal/eq-inverter.jpg', 'solar.battery': 'img/proposal/eq-battery.jpg', 'roofing.material': '', 'hvac.w': 'img/proposal/eq-indoor.jpg', 'hvac.out': 'img/proposal/eq-outdoor.jpg' },
  solar: { floor: 3.10, ppw: 3.50, panelW: 440, panelModel: 'JA Solar JAM54D41 440 W all-black', inverter: 'Enphase IQ8+ microinverters', battery: 'Enphase IQ Battery 10C', batteryPrice: 15000, deposit: 2000, prodPerKw: 1150, rate: 0.30, escalation: 3, apr: 7.99, termYears: 25,
    warranty: '25-year Enphase microinverter warranty and 25-year panel product & performance warranty from the manufacturers, plus Nexis Power workmanship warranty.' },
  roofing: { waste: 10, cost: 450, band: 50, deposit: 1000, materials: [['GAF Timberline HDZ architectural shingles', 700, 643]], tiers: [[40, 13.5], [35, 10], [0, 8]],
    warranty: 'GAF manufacturer shingle warranty plus Nexis Power workmanship warranty.' },
  hvac: { marginStd: 35, marginPrem: 40, comm: 8, premBonus: 2, tax: 6.25, laborBase: 300, laborHead: 400, laborCond: 650, lineSet: 285.82, lineHide: 367, cable: 65, drain: 6.22, pump: 160,
    wholeTon: 2650, partialTon: 1125, rebateCap: 8500, heatTerm: 84, heatMax: 50000, deposit: 0,
    warranty: 'Manufacturer parts and compressor warranty (typically 10–12 years when registered), plus Nexis Power workmanship warranty.' },
};
// Adders: [clave, nombre, unidad, precio, nota]. Unidades: w ($/W), fix, ea (por unidad), ft (por pie), var (precio a mano), sq ($/square)
const PR_ADD = {
  solar: [['ground', 'Ground mount', 'w', 0.75, 'Min 9 kW system'], ['trench', 'Trenching (dirt) — first 50 ft', 'fix', 1000], ['trenchFt', 'Trenching beyond 50 ft', 'ft', 30], ['metalRoof', 'Metal, rubber or flat roof', 'w', 0.20], ['critter', 'Critter guard', 'w', 0.20], ['steep', 'Steep roof (over 42°)', 'w', 0.10], ['story3', '3-story building or more', 'w', 0.10, 'Plus lift fee if needed'], ['rafter', 'Rafter sistering', 'ea', 90, 'Per rafter'], ['smart', 'SMART 3.0 incentive enrollment', 'fix', 500], ['align', 'Align Solar Protection Plan', 'w', 0.15],
    ['mpu100', 'Full service upgrade — 100A', 'fix', 4500], ['mpu200', 'Full service upgrade — 200A', 'fix', 6000], ['swap100', 'Main panel swap (up to 100A)', 'fix', 1875], ['swap200', 'Main panel swap (125–200A)', 'fix', 3750], ['meter', 'Meter & riser swap', 'fix', 2250], ['reloc', 'Panel relocation (beyond 6 ft)', 'fix', 2250], ['subpanel', 'Subpanel', 'fix', 1125], ['ev', 'High-speed EV charger', 'fix', 1500],
    ['struct', 'Structural reinforcements', 'var', 0, 'Quote required'], ['tech', 'Technical installation adder', 'var', 0], ['consump', 'Consumption meter', 'var', 0], ['premium', 'Premium panel upgrade', 'var', 0]],
  roofing: [['steepSq', 'Steep-pitch squares', 'sq', 75, 'Per square'], ['highSq', 'High roof (3+ stories) squares', 'sq', 50, 'Per square'], ['layers', 'Extra tear-off layer', 'sq', 60, 'Per square, per layer'], ['fullDeck', 'Full deck replacement', 'ea', 200, 'Per sheet'], ['cdx', 'CDX plywood layover', 'ea', 85, 'Per sheet'], ['boards', 'Board replacement', 'ft', 7, 'Per linear ft'], ['chimney', 'Chimney flashing', 'fix', 450], ['dumpster', 'Extra dumpster', 'fix', 650], ['other', 'Other (skylight, gutters…)', 'var', 0]],
  hvac: [['erv', 'ERV (fresh-air ventilation)', 'fix', 1650, 'At cost'], ['airzone', 'Airzone 2-zone control', 'fix', 1650, 'At cost'], ['ducts', 'New ductwork', 'fix', 3000, 'At cost'], ['pan', 'Auxiliary drain pan', 'ea', 120, 'At cost'], ['other', 'Other (electrical, removal…)', 'var', 0, 'Enter cost']],
};
const PR_INC = {
  solar: ['Custom system design and engineering', 'All permits, utility interconnection and inspections', 'Installation by Nexis Power crews', 'Enphase app to watch your production', 'Clean-up and final walkthrough'],
  roofing: ['Tear-off of the existing roof and full debris removal', 'Ice & water shield at eaves and valleys, synthetic underlayment', 'New drip edge, flashing and ridge vent where needed', 'Building permit and final inspection', 'Magnetic nail sweep and full clean-up'],
  hvac: ['Load-based system design for your home', 'Line sets, line-hide covers, condensate drains and wiring', 'Outdoor pads/stands and electrical connection', 'Permits, start-up and system commissioning', 'Mass Save rebate paperwork handled for you'],
};
const PR_STEPS = { solar: ['Site survey', 'We confirm roof, electrical and shading.'], roofing: ['Measure & materials', 'We confirm measurements and order your roof.'], hvac: ['Home visit', 'We confirm placement of every unit with you.'] };
const PR = () => { const o = db.settings.pricing || {}, r = {}, D = coSwap(PR_DEF); for (const k of Object.keys(D)) r[k] = typeof D[k] === 'object' && !Array.isArray(D[k]) ? { ...D[k], ...(o[k] || {}) } : (o[k] ?? D[k]); return r; };
const prAdders = d => { const o = ((db.settings.pricing || {}).adders || {})[d] || {}; return PR_ADD[d].map(a => { const x = [...a]; if (o[a[0]] != null && o[a[0]] !== '') x[3] = num(o[a[0]]); return x; }); };
const canPricing = () => !cloud.on || ['owner', 'admin', 'finance'].includes(cloud.role);
const kw = w => (w / 1000).toLocaleString('en-US', { maximumFractionDigits: 2 });
const btuT = b => num(b).toLocaleString('en-US') + ' BTU';

/* ---- HVAC: equipo ---- */
function hvIndoor(brand, type, btu) {
  const list = HV_CAT.filter(x => x.b === brand && x.c === type).sort((a, b) => a.btu - b.btu || a.cost - b.cost);
  return list.find(x => x.btu === num(btu)) || list.find(x => x.btu >= num(btu)) || list[list.length - 1] || null;
}
const hvBtus = (brand, type) => [...new Set(HV_CAT.filter(x => x.b === brand && x.c === type).map(x => x.btu))].sort((a, b) => a - b);
const hvTypes = brand => HV_TYPES.filter(([t]) => HV_CAT.some(x => x.b === brand && x.c === t));
function hvPick(list, hyper) { const h = list.filter(x => x.hyper); return (hyper && h.length ? h : list).sort((a, b) => a.cost - b.cost)[0] || null; }
// Elige las unidades exteriores: aire central = una por air handler; ductless = single-zone o multi-zone.
function hvOutdoor(h) {
  const out = [], rows = (h.rows || []).map((r, i) => ({ ...r, i, unit: hvIndoor(h.brand, r.type, r.btu) })).filter(r => r.unit);
  for (const r of rows.filter(r => r.type === 'a')) { const c = HV_CAT.filter(x => x.b === h.brand && x.c === 'd'); const fit = c.filter(x => x.btu === r.unit.btu); const u = hvPick(fit.length ? fit : c.filter(x => x.btu >= r.unit.btu), h.hyper); if (u) out.push({ unit: u, rows: [r.i] }); }
  let rest = rows.filter(r => r.type !== 'a').sort((a, b) => b.unit.btu - a.unit.btu);
  if (rest.length === 1) { const s = HV_CAT.filter(x => x.b === h.brand && x.c === 's' && x.btu >= rest[0].unit.btu); const u = hvPick(s.filter(x => x.btu === Math.min(...s.map(y => y.btu))), h.hyper); if (u) { out.push({ unit: u, rows: [rest[0].i] }); rest = []; } }
  const multi = HV_CAT.filter(x => x.b === h.brand && x.c === 'm'); let guard = 0;
  while (rest.length && multi.length && guard++ < 20) {
    const sum = rest.reduce((a, r) => a + r.unit.btu, 0);
    const fit = multi.filter(x => x.z >= rest.length && x.btu * 1.3 >= sum);
    if (fit.length) { const minB = Math.min(...fit.map(x => x.btu)); out.push({ unit: hvPick(fit.filter(x => x.btu === minB), h.hyper), rows: rest.map(r => r.i) }); rest = []; break; }
    const big = hvPick(multi.filter(x => x.btu === Math.max(...multi.map(y => y.btu))), h.hyper); let cap = big.btu * 1.3, take = [];
    for (const r of rest) { if (take.length < big.z && (r.unit.btu <= cap || !take.length)) { take.push(r); cap -= r.unit.btu; } }
    out.push({ unit: big, rows: take.map(r => r.i) }); rest = rest.filter(r => !take.includes(r));
  }
  (h.od || []).forEach((m, i) => { const u = m && HV_CAT.find(x => x.m === m && x.b === h.brand); if (u && out[i]) out[i].unit = u; });
  return { out, rows, orphan: rest };
}

/* ---- Cálculos ---- */
function qbAdders(d, sel, W) {
  const lines = [];
  for (const [k, name, unit, price] of prAdders(d)) {
    const v = num((sel || {})[k]); if (!v) continue;
    const amt = unit === 'w' ? price * W : unit === 'fix' ? price : unit === 'var' ? v : price * v;
    if (amt) lines.push({ k, name: unit === 'ea' || unit === 'ft' || unit === 'sq' ? `${name} (${v}${unit === 'ft' ? ' ft' : unit === 'sq' ? ' sq' : ''})` : name, amt, qty: v });
  }
  return lines;
}
function calcSolar(s, P) {
  const W = num(s.panels) * num(s.panelW || P.solar.panelW), ppw = num(s.ppw || P.solar.ppw), floor = P.solar.floor, warn = [];
  const base = W * ppw, adders = qbAdders('solar', s.adders, W);
  if (W && W < 4500) adders.push({ k: 'small', name: 'Small system adder (under 4.5 kW)', amt: 1500 });
  if (num(s.batteries)) adders.push({ k: 'battery', name: `${P.solar.battery} × ${num(s.batteries)}`, amt: num(s.batteries) * num(s.batteryPrice || P.solar.batteryPrice) });
  if ((s.adders || {}).ground && W < 9000) warn.push('Ground mount needs a 9 kW system or larger.');
  if (ppw < floor) warn.push(`Price per watt is below the ${money2(floor)}/W floor.`);
  const addSum = adders.reduce((a, x) => a + x.amt, 0), price = base + addSum;
  const align = adders.find(x => x.k === 'align');
  const comm = Math.max(0, (ppw - floor) * W) + (align ? align.amt * 0.02 : 0);
  const prod = W / 1000 * P.solar.prodPerKw, use = num(s.usage), offset = use ? prod / use : 0;
  const y1 = prod * P.solar.rate, g = P.solar.escalation / 100; let y25 = 0; for (let i = 0; i < 25; i++) y25 += y1 * Math.pow(1 + g, i);
  return { div: 'solar', W, ppw, base, adders, price, cost: floor * W + addSum, comm, warn, prod, offset, y1, y25, deposit: P.solar.deposit,
    items: [{ name: `Solar PV system ${kw(W)} kW DC — ${num(s.panels)} × ${s.panelModel || P.solar.panelModel}, ${P.solar.inverter}`, qty: 1, price: base, cost: floor * W }, ...adders.map(a => ({ name: a.name, qty: 1, price: a.amt, cost: a.amt }))] };
}
function calcRoof(r, P) {
  const R = P.roofing, mat = R.materials[num(r.mat)] || R.materials[0], warn = [];
  const sq = num(r.sq), adj = Math.round(sq * (1 + num(r.waste ?? R.waste) / 100) * 100) / 100, pps = num(r.pps || mat[1]), floor = num(mat[2]);
  const base = adj * pps, adders = qbAdders('roofing', r.adders, 0), addSum = adders.reduce((a, x) => a + x.amt, 0);
  if (sq && pps < floor) warn.push(`Price per square is below the ${money(floor)}/sq floor.`);
  const cost = adj * R.cost + addSum * 0.65, price = base + addSum, netM = base ? (base - adj * R.cost) / base * 100 : 0;
  const tier = (R.tiers.find(([m]) => netM >= m) || [0, 8])[1];
  const chim = adders.find(a => a.k === 'chimney'), comm = base * tier / 100 + (addSum - (chim ? chim.amt : 0)) * 0.08 + (chim ? 50 : 0);
  return { div: 'roofing', sq, adj, pps, mat, base, adders, price, cost, comm, tier, netM, warn, deposit: R.deposit,
    items: [{ name: `Roof replacement — ${mat[0]}, ${adj} squares (incl. ${num(r.waste ?? R.waste)}% waste)`, qty: 1, price: base, cost: adj * R.cost }, ...adders.map(a => ({ name: a.name, qty: 1, price: a.amt, cost: a.amt * 0.65 }))] };
}
function calcHvac(h, P) {
  const H = P.hvac, { out, rows, orphan } = hvOutdoor(h), warn = [];
  if (orphan.length) warn.push(`${h.brand} has no outdoor unit for ${orphan.length} of the indoor units — change brand or unit types.`);
  const heads = rows.length, conds = out.length, prem = h.tier === 'premium' || (h.tier !== 'standard' && h.brand === 'Mitsubishi');
  const indoor = rows.reduce((a, r) => a + r.unit.cost, 0), outdoor = out.reduce((a, o) => a + o.unit.cost, 0);
  const acc = heads * (H.lineSet + H.lineHide + H.cable + H.drain) + num(h.pumps) * H.pump;
  const materials = indoor + outdoor + acc, tax = materials * H.tax / 100, labor = heads ? H.laborBase + heads * H.laborHead + conds * H.laborCond : 0;
  const adders = qbAdders('hvac', h.adders, 0), addCost = adders.reduce((a, x) => a + x.amt, 0);
  const cogs = materials + tax + labor + addCost, m = (prem ? H.marginPrem : H.marginStd) / 100, c = (H.comm + (prem ? H.premBonus : 0)) / 100;
  const price = heads ? Math.round(cogs / (1 - m - c)) : 0, k = cogs ? price / cogs : 0;
  const btu = rows.reduce((a, r) => a + r.unit.btu, 0), tons = btu / 12000;
  const rebate = h.scope === 'none' || !heads ? 0 : Math.min(H.rebateCap, tons * (h.scope === 'partial' ? H.partialTon : H.wholeTon));
  const eqName = `${h.brand} heat pump system — ${heads} indoor unit${heads === 1 ? '' : 's'} / ${conds} outdoor unit${conds === 1 ? '' : 's'}`;
  return { div: 'hvac', rows, out, heads, conds, prem, indoor, outdoor, acc, tax, labor, adders, cogs, price, cost: cogs, comm: price * c, margin: price * m, btu, tons, rebate, warn, deposit: H.deposit,
    items: [{ name: eqName + ' (equipment, materials & installation)', qty: 1, price: Math.round((cogs - addCost) * k), cost: cogs - addCost }, ...adders.map(a => ({ name: a.name, qty: 1, price: Math.round(a.amt * k), cost: a.amt }))] };
}
function qbCalc(q) {
  const P = PR(), sv = [];
  if (q.svc.solar) sv.push(calcSolar(q.solar, P)); if (q.svc.roofing) sv.push(calcRoof(q.roofing, P)); if (q.svc.hvac) sv.push(calcHvac(q.hvac, P));
  const sub = sv.reduce((a, s) => a + s.price, 0), bundle = Math.min(P.bundle.max, Math.max(0, sv.length - 1) * P.bundle.per), extra = num(q.discount);
  const total = Math.max(0, sub - bundle - extra), rebate = sv.reduce((a, s) => a + (s.rebate || 0), 0), warn = sv.flatMap(s => s.warn);
  if (extra && sub && extra > sub * P.discountCapPct / 100) warn.push(`Extra discount is over the ${P.discountCapPct}% cap — needs manager approval.`);
  const deposit = Math.min(total, sv.reduce((a, s) => Math.max(a, s.deposit || 0), 0));
  return { P, sv, sub, bundle, extra, total, rebate, net: Math.max(0, total - rebate), deposit, comm: sv.reduce((a, s) => a + s.comm, 0), cost: sv.reduce((a, s) => a + s.cost, 0), warn };
}
// Lo que ve el cliente (sin costos ni comisiones).
function qbPub(q, c) {
  const P = c.P, pub = { brand: P.brand, services: [], discount: c.bundle + c.extra, discountLabel: c.extra && c.bundle ? 'Bundle & special savings' : c.extra ? 'Special savings' : 'Bundle savings (multiple services)', total: c.total, rebate: c.rebate, net: c.net, deposit: c.deposit, notes: q.notes || '', payments: [], fine: [] };
  for (const s of c.sv) {
    if (s.div === 'solar') pub.services.push({ div: 'solar', short: 'Solar', title: `${kw(s.W)} kW solar energy system`, headline: `${num(q.solar.panels)} × ${q.solar.panelModel || P.solar.panelModel} with ${P.solar.inverter}`, price: s.price,
      specs: [['System size', `${kw(s.W)} kW DC`], ['Solar panels', `${num(q.solar.panels)} panels`], ['Inverters', P.solar.inverter.replace(' microinverters', '')], ...(num(q.solar.batteries) ? [['Battery backup', `${num(q.solar.batteries)} × ${P.solar.battery}`]] : []), ['Est. production', `${Math.round(s.prod).toLocaleString('en-US')} kWh/yr`], ...(s.offset ? [['Covers your usage', `${Math.round(s.offset * 100)}%`]] : [])],
      included: [...coSwap(PR_INC).solar, ...((q.solar.adders || {}).smart ? ['SMART 3.0 incentive enrollment'] : []), ...((q.solar.adders || {}).align ? ['Align Solar Protection Plan'] : [])], warranty: P.solar.warranty,
      lines: [[`Solar system (${kw(s.W)} kW)`, s.base], ...s.adders.map(a => [a.name, a.amt])],
      savings: [['Est. first-year savings', money(s.y1)], ['Est. 25-year savings', money(s.y25)], ...(s.y1 ? [['Est. payback', `${(Math.max(0, s.price) / s.y1).toFixed(1)} years`]] : [])] });
    if (s.div === 'roofing') pub.services.push({ div: 'roofing', short: 'Roof', title: 'Full roof replacement', headline: s.mat[0], price: s.price,
      specs: [['Roof area', `${s.sq} squares`], ['Material ordered', `${s.adj} squares`], ['Shingles', s.mat[0].replace(/ shingles$/, '')], ['Scope', 'Full tear-off & replace']],
      included: coSwap(PR_INC).roofing, warranty: P.roofing.warranty, lines: [['Roof replacement', s.base], ...s.adders.map(a => [a.name, a.amt])] });
    if (s.div === 'hvac') pub.services.push({ div: 'hvac', short: 'Heat pumps', title: `${q.hvac.brand} heat pump system`, headline: `${s.heads} indoor unit${s.heads === 1 ? '' : 's'} · ${s.conds} outdoor unit${s.conds === 1 ? '' : 's'} · ${s.tons.toFixed(1)} tons`, price: s.price,
      specs: [...s.rows.map(r => [r.room || HV_TYPE[r.type], `${(r.unit.btu / 1000).toFixed(0)}K BTU ${HV_TYPE[r.type].toLowerCase()}`]), ...s.out.map((o, i) => [`Outdoor unit ${s.out.length > 1 ? i + 1 : ''}`.trim(), `${o.unit.m}${o.unit.hyper ? ' · cold-climate' : ''}`])],
      included: [...coSwap(PR_INC).hvac, ...s.adders.map(a => a.name)], warranty: P.hvac.warranty, lines: s.items.map((it, i) => [i ? it.name : 'Heat pump system — equipment & installation', it.price]),
      rebate: s.rebate ? { label: `Mass Save heat pump rebate (${q.hvac.scope === 'partial' ? 'partial' : 'whole'}-home)`, amount: s.rebate } : null });
  }
  const apr = num(db.settings.apr), term = num(db.settings.term), net = c.net;
  pub.payments.push({ title: 'Pay in full', big: money(c.total), sub: c.deposit ? `${money(c.deposit)} deposit to start, balance at completion${c.rebate ? '. Rebates are paid to you after the install.' : ''}` : `Due at completion${c.rebate ? '. Rebates are paid to you after the install.' : ''}` });
  if (q.svc.hvac && c.sv.find(s => s.div === 'hvac')?.price) { const h = c.sv.find(s => s.div === 'hvac'); const amt = Math.min(h.price - h.rebate, P.hvac.heatMax); pub.payments.push({ title: 'Mass Save HEAT Loan · 0% APR', big: `${money(amt / P.hvac.heatTerm)}/mo`, sub: `0% interest for ${P.hvac.heatTerm / 12} years on the heat pump portion (up to ${money(P.hvac.heatMax)}), subject to approval.`, rec: true }); }
  if (apr && term && c.total) { const mo = monthly(c.total, apr, term); pub.payments.push({ title: `Finance · ${term / 12} years`, big: `${money(mo)}/mo`, sub: `Estimated at ${apr}% APR for ${term} months, subject to credit approval.`, rec: !q.svc.hvac }); pub.payFrom = { amount: mo, label: 'financing' }; }
  if (q.svc.solar && !q.svc.hvac && c.sv[0]) { const s = c.sv.find(x => x.div === 'solar'); if (s && s.y1) pub.payments.push({ title: 'Value of your solar power', big: `${money(s.y1 / 12)}/mo`, sub: 'Estimated electricity your system makes each month, at today’s utility rates.' }); }
  pub.steps = [['Sign your proposal', 'Approve online in a minute — your price is locked in.'], ...c.sv.map(s => PR_STEPS[s.div]), ['Permits', 'We handle the paperwork and approvals.'], ['Installation', 'Our crews install, clean up and walk you through it.'], ...(q.svc.solar ? [['Turn on & save', 'After utility approval your system goes live.']] : [])];
  pub.why = [['Licensed & insured', 'Massachusetts-licensed for solar, roofing and HVAC.'], ['One team, start to finish', 'Design, permits, installation and support in-house.'], ['Local service', 'A Massachusetts team you can call after the install.']];
  pub.headline = c.sv.length > 1 ? 'Your home energy upgrade' : { solar: 'Your solar energy proposal', roofing: 'Your new roof proposal', hvac: 'Your heat pump proposal' }[c.sv[0]?.div] || 'Your proposal';
  if (q.svc.solar) pub.fine.push(`Solar production and savings are estimates based on ${P.solar.prodPerKw.toLocaleString('en-US')} kWh per kW per year and a ${money2(P.solar.rate)}/kWh utility rate rising ${P.solar.escalation}% a year; actual results vary with weather, shading and utility rates.`);
  if (c.rebate) pub.fine.push('Rebate amounts are estimates and subject to program approval and funding.');
  if (q.svc.roofing) pub.fine.push('Decking or wood replacement beyond what is listed is billed at the listed unit rates after tear-off.');
  pub.fine.push('Financing is subject to credit approval; monthly amounts are estimates.');
  return pub;
}

/* ---- Estado del cotizador ---- */
const qbNew = () => { const P = PR(); return { id: null, customerId: '', leadId: '', svc: { solar: true, roofing: false, hvac: false }, solar: { panels: 20, panelW: P.solar.panelW, panelModel: P.solar.panelModel, ppw: P.solar.ppw, batteries: 0, batteryPrice: P.solar.batteryPrice, usage: '', adders: {} }, roofing: { sq: '', waste: P.roofing.waste, mat: 0, pps: '', adders: {} }, hvac: { brand: 'Mitsubishi', tier: 'auto', scope: 'whole', hyper: true, rows: [{ room: 'Living room', type: 'w', btu: 12000 }, { room: 'Primary bedroom', type: 'w', btu: 9000 }], od: [], pumps: 0, adders: {} }, discount: 0, notes: '', tab: 'build' }; };
let QB = null;
function qbLoad(id, params) {
  if (id) { const e = db.estimates.find(x => x.id === id); if (e && e.proposal && e.proposal.input && (!QB || QB.id !== id)) QB = { ...qbNew(), ...JSON.parse(JSON.stringify(e.proposal.input)), id }; else if (e && (!QB || QB.id !== id)) { QB = qbNew(); QB.id = id; QB.customerId = e.customerId; QB.svc = { solar: e.division === 'solar', roofing: e.division === 'roofing', hvac: e.division === 'hvac' }; } }
  if (!id && QB && QB.id) QB = null;
  if (!QB) QB = qbNew();
  if (params) { const lead = params.get('lead') && db.leads.find(l => l.id === params.get('lead')); if (lead && QB.leadId !== lead.id) { QB = qbNew(); QB.leadId = lead.id; QB.customerId = lead.customerId; if (lead.division && QB.svc[lead.division] != null) QB.svc = { solar: false, roofing: false, hvac: false, [lead.division]: true }; } const cid = params.get('customer'); if (cid && !QB.id && QB.customerId !== cid) { QB = qbNew(); QB.customerId = cid; } }
  return QB;
}
const qbParams = () => new URLSearchParams(location.hash.split('?')[1] || '');

/* ---- Pantalla ---- */
const qbHeadTxt = s => !s || !s.price ? '' : s.div === 'solar' ? `${kw(s.W)} kW · ${money(s.price)}` : s.div === 'roofing' ? `${s.adj} sq · ${money(s.price)}` : `${s.tons.toFixed(1)} tons · ${money(s.price)}`;
const qIn = (path, val, attrs = '') => `<input class="inp" data-q="${path}" value="${esc(val ?? '')}" ${attrs}>`;
const qNum = (path, val, attrs = '') => qIn(path, val, `type="number" step="any" inputmode="decimal" ${attrs}`);
function qbAdderList(d, sel, W) {
  return `<div class="qb-adders">${prAdders(d).map(([k, name, unit, price, note]) => { const v = (sel || {})[k], on = v !== undefined && v !== '' && v !== 0 && v !== false;
    const unitTxt = unit === 'w' ? `${money2(price)}/W${W ? ` · ${money(price * W)}` : ''}` : unit === 'fix' ? money(price) : unit === 'var' ? 'enter price' : `${money(price)} ${unit === 'ft' ? '/ft' : unit === 'sq' ? '/sq' : 'each'}`;
    const ctl = unit === 'w' || unit === 'fix' ? `<input type="checkbox" data-q="${d}.adders.${k}" ${on ? 'checked' : ''}>` : `<input class="inp sm" type="number" min="0" step="any" data-q="${d}.adders.${k}" value="${on ? esc(v) : ''}" placeholder="${unit === 'var' ? '$' : 'qty'}">`;
    return `<label class="qb-ad ${on ? 'on' : ''}">${ctl}<span class="n">${esc(name)}${note ? `<small>${esc(note)}</small>` : ''}</span><span class="p">${unitTxt}</span></label>`; }).join('')}</div>`;
}
function qbSolarCard(q, c) {
  const s = q.solar, r = c.sv.find(x => x.div === 'solar') || {}, P = c.P.solar;
  return `<div class="card mb qb-svc"><div class="card-h"><h3>☀ Solar</h3><span class="small muted" id="qbP-solar">${qbHeadTxt(r)}</span></div><div class="card-b">
    <div class="qb-grid"><label class="f">Panels${qNum('solar.panels', s.panels, 'min="0"')}</label><label class="f">Panel watts${qNum('solar.panelW', s.panelW)}</label>
    <label class="f">Price per watt <span class="small muted">floor ${money2(P.floor)}</span>${qNum('solar.ppw', s.ppw, 'step="0.01"')}</label><label class="f">Batteries (${esc(P.battery)})${qNum('solar.batteries', s.batteries, 'min="0"')}</label>
    ${num(s.batteries) ? `<label class="f">Price per battery${qNum('solar.batteryPrice', s.batteryPrice)}</label>` : ''}<label class="f">Yearly usage (kWh) <span class="small muted">optional</span>${qNum('solar.usage', s.usage, 'placeholder="from utility bill"')}</label>
    <label class="f full">Panel model${qIn('solar.panelModel', s.panelModel)}</label></div>
    <div class="qb-pp">${[3.3, 3.4, 3.5, 3.6, 3.75].map(v => `<button class="btn sm ${num(s.ppw) === v ? 'primary' : ''}" data-act="qbSet" data-p="solar.ppw" data-v="${v}">${money2(v)}/W</button>`).join('')}</div>
    <details ${Object.keys(s.adders || {}).some(k => s.adders[k]) ? 'open' : ''}><summary class="b">Adders</summary>${qbAdderList('solar', s.adders, r.W)}</details></div></div>`;
}
function qbRoofCard(q, c) {
  const r = q.roofing, x = c.sv.find(y => y.div === 'roofing') || {}, R = c.P.roofing;
  return `<div class="card mb qb-svc"><div class="card-h"><h3>⌂ Roofing</h3><span class="small muted" id="qbP-roofing">${qbHeadTxt(x)}</span></div><div class="card-b">
    <div class="qb-grid"><label class="f">Roof squares (from report)${qNum('roofing.sq', r.sq, 'min="0" placeholder="e.g. 28"')}</label><label class="f">Waste %${qNum('roofing.waste', r.waste)}</label>
    <label class="f full">Material<select class="inp" data-q="roofing.mat">${R.materials.map((m, i) => `<option value="${i}" ${num(r.mat) === i ? 'selected' : ''}>${esc(m[0])} — ${money(m[1])}/sq</option>`).join('')}</select></label>
    <label class="f">Price per square <span class="small muted">floor ${money(x.mat ? x.mat[2] : 0)}</span>${qNum('roofing.pps', r.pps, `placeholder="${x.mat ? x.mat[1] : ''}"`)}</label></div>
    <details ${Object.keys(r.adders || {}).some(k => r.adders[k]) ? 'open' : ''}><summary class="b">Extras & decking</summary>${qbAdderList('roofing', r.adders, 0)}</details></div></div>`;
}
function qbHvacCard(q, c) {
  const h = q.hvac, x = c.sv.find(y => y.div === 'hvac') || { rows: [], out: [] }, types = hvTypes(h.brand);
  return `<div class="card mb qb-svc"><div class="card-h"><h3>❄ HVAC — heat pumps</h3><span class="small muted" id="qbP-hvac">${qbHeadTxt(x)}</span></div><div class="card-b">
    <div class="qb-grid"><label class="f">Brand<select class="inp" data-q="hvac.brand">${HV_BRANDS.map(b => `<option ${h.brand === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
    <label class="f">Pricing tier<select class="inp" data-q="hvac.tier">${[['auto', 'Auto (Mitsubishi = premium)'], ['standard', 'Standard'], ['premium', 'Premium']].map(([k, v]) => `<option value="${k}" ${h.tier === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="f">Mass Save rebate<select class="inp" data-q="hvac.scope">${[['whole', 'Whole-home'], ['partial', 'Partial-home'], ['none', 'Not eligible']].map(([k, v]) => `<option value="${k}" ${h.scope === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="f">Condensate pumps${qNum('hvac.pumps', h.pumps, 'min="0"')}</label><label class="check full"><input type="checkbox" data-q="hvac.hyper" ${h.hyper ? 'checked' : ''}><span>Prefer cold-climate (hyper-heat) outdoor units</span></label></div>
    <div class="qb-h">Indoor units — one per room/zone</div>
    <div class="qb-rows">${(h.rows || []).map((r, i) => { const u = x.rows.find(y => y.i === i); return `<div class="qb-row"><input class="inp" data-q="hvac.rows.${i}.room" value="${esc(r.room || '')}" placeholder="Room">
      <select class="inp" data-q="hvac.rows.${i}.type">${types.map(([t, l]) => `<option value="${t}" ${r.type === t ? 'selected' : ''}>${l}</option>`).join('')}${types.some(t => t[0] === r.type) ? '' : `<option selected value="${r.type}">${HV_TYPE[r.type]} (n/a)</option>`}</select>
      <select class="inp" data-q="hvac.rows.${i}.btu">${hvBtus(h.brand, r.type).map(b => `<option value="${b}" ${num(r.btu) === b ? 'selected' : ''}>${b / 1000}K BTU</option>`).join('')}</select>
      <span class="small muted qb-model">${u ? esc(u.unit.m) : '—'}</span><button class="btn ghost sm danger" data-act="qbRowDel" data-i="${i}" title="Remove">✕</button></div>`; }).join('')}</div>
    <div class="row mt"><button class="btn sm" data-act="qbRowAdd" data-t="w">＋ Wall unit</button>${types.some(t => t[0] === 'a') ? '<button class="btn sm" data-act="qbRowAdd" data-t="a">＋ Ducted air handler</button>' : ''}${types.some(t => t[0] === 'f') ? '<button class="btn sm" data-act="qbRowAdd" data-t="f">＋ Floor console</button>' : ''}</div>
    ${x.out.length ? `<div class="qb-h">Outdoor units <span class="small muted">picked automatically — change if needed</span></div>${x.out.map((o, i) => `<div class="qb-row od"><select class="inp" data-q="hvac.od.${i}">${HV_CAT.filter(y => y.b === h.brand && ['s', 'm', 'd'].includes(y.c)).sort((a, b) => a.c.localeCompare(b.c) || a.btu - b.btu).map(y => `<option value="${y.m}" ${y.m === o.unit.m ? 'selected' : ''}>${y.m} · ${y.btu / 1000}K · ${y.c === 'm' ? y.z + ' zones' : y.c === 'd' ? 'ducted' : 'single'}${y.hyper ? ' · hyper' : ''}</option>`).join('')}</select><span class="small muted">serves ${o.rows.map(i2 => esc((h.rows[i2] || {}).room || 'unit ' + (i2 + 1))).join(', ')}</span></div>`).join('')}` : ''}
    <details ${Object.keys(h.adders || {}).some(k => h.adders[k]) ? 'open' : ''}><summary class="b">Adders (entered at cost)</summary>${qbAdderList('hvac', h.adders, 0)}</details></div></div>`;
}
function qbNums(q, c) {
  const rep = c.sv.length ? `<div class="qb-int"><div class="small b">Internal — not shown to the customer</div>
    ${c.sv.map(s => `<div class="qb-l"><span>${DIV[s.div].name} ${s.div === 'roofing' ? `· ${s.tier}% tier (${s.netM.toFixed(0)}% net)` : s.div === 'hvac' ? `· ${s.prem ? 'premium' : 'standard'} · cost ${money(s.cogs)}` : `· floor ${money2(c.P.solar.floor)}/W`}</span><b>${money2(s.comm)}</b></div>`).join('')}
    <div class="qb-l"><span>Your commission (est.)</span><b class="up">${money2(c.comm)}</b></div><div class="qb-l"><span>Gross margin</span><b>${c.total ? Math.round((c.total - c.cost) / c.total * 100) + '%' : '—'}</b></div></div>` : '';
  return `${c.sv.map(s => `<div class="qb-l"><span>${DIV[s.div].name}</span><b>${money(s.price)}</b></div>`).join('') || '<div class="small muted">Pick at least one service.</div>'}
    ${c.bundle ? `<div class="qb-l up"><span>Bundle savings</span><b>−${money(c.bundle)}</b></div>` : ''}
    ${c.extra ? `<div class="qb-l up"><span>Extra discount</span><b>−${money(c.extra)}</b></div>` : ''}
    <div class="qb-tot"><span>Total</span><b>${money(c.total)}</b></div>
    ${c.rebate ? `<div class="qb-l up"><span>Est. rebates</span><b>−${money(c.rebate)}</b></div><div class="qb-l b"><span>After rebates</span><b>${money(c.net)}</b></div>` : ''}
    ${c.deposit ? `<div class="qb-l small muted"><span>Deposit to start</span><span>${money(c.deposit)}</span></div>` : ''}
    ${c.warn.map(w => `<div class="qb-warn">⚠ ${esc(w)}</div>`).join('')}
    ${rep}`;
}
function qbSummary(q, c) {
  return `<div class="card qb-sum"><div class="card-h"><h3>Customer price</h3></div><div class="card-b"><div id="qbNums">${qbNums(q, c)}</div>
    <label class="f mt">Extra discount ($) <span class="small muted">up to ${c.P.discountCapPct}% without approval</span><input class="inp" type="number" min="0" step="any" data-q="discount" value="${num(q.discount) || ''}" placeholder="0"></label>
    <label class="f mt">Note for the customer<textarea class="inp" data-q="notes" rows="2" placeholder="Optional">${esc(q.notes || '')}</textarea></label>
    <div class="qb-act"><button class="btn" data-act="qbPreview">👁 Preview</button><button class="btn primary" data-act="qbSave">${q.id ? 'Update proposal' : 'Save proposal'}</button></div>
  </div></div>`;
}
ROUTES.quote = id => {
  const q = qbLoad(id, qbParams()), c = qbCalc(q);
  if (q.tab === 'pricing' && canPricing()) return qbHead(q) + qbPricing();
  const svcBtn = (k, l) => `<button class="qb-chip ${q.svc[k] ? 'on' : ''}" data-act="qbSvc" data-k="${k}">${q.svc[k] ? '✓ ' : ''}${l}</button>`;
  return qbHead(q) + `<div class="card mb"><div class="card-b qb-top">
      <label class="f" style="flex:1;min-width:220px">Customer<select class="inp" data-q="customerId"><option value="">Choose a customer…</option>${custOptions().map(([k, v]) => `<option value="${k}" ${q.customerId === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <div><div class="small muted" style="margin-bottom:4px">Services ${c.sv.length > 1 ? `<span class="up">· bundle saves ${money(c.bundle)}</span>` : '· add another for a bundle discount'}</div><div class="row">${svcBtn('solar', '☀ Solar')}${svcBtn('roofing', '⌂ Roofing')}${svcBtn('hvac', '❄ HVAC')}</div></div></div></div>
    <div class="qb-wrap"><div>${q.svc.solar ? qbSolarCard(q, c) : ''}${q.svc.roofing ? qbRoofCard(q, c) : ''}${q.svc.hvac ? qbHvacCard(q, c) : ''}</div><div id="qbSum">${qbSummary(q, c)}</div></div>`;
};
const qbHead = q => head(q.id ? `Proposal · ${esc((db.estimates.find(e => e.id === q.id) || {}).number || '')}` : 'New proposal', 'Price solar, roofing and HVAC in one place — the customer gets a clean, branded proposal',
  `${q.id ? `<a class="btn" href="#/estimate/${q.id}">Open estimate</a>` : ''}<button class="btn" data-act="qbNew">＋ Start over</button>${canPricing() ? `<button class="btn ${q.tab === 'pricing' ? 'primary' : ''}" data-act="qbTab" data-t="${q.tab === 'pricing' ? 'build' : 'pricing'}">${q.tab === 'pricing' ? '← Back to builder' : '⚙ Pricing'}</button>` : ''}`);
function qbSetPath(o, path, v) { const p = path.split('.'); let t = o; for (let i = 0; i < p.length - 1; i++) { if (t[p[i]] == null) t[p[i]] = /^\d+$/.test(p[i + 1]) ? [] : {}; t = t[p[i]]; } t[p[p.length - 1]] = v; }
function qbVal(el) { if (el.type === 'checkbox') return el.checked ? 1 : 0; if (el.type === 'number') return el.value === '' ? '' : num(el.value); return el.value; }
ROUTES['quote:after'] = () => {
  const root = $('#view'); if (!root || !QB) return;
  root.oninput = e => { const el = e.target.closest('[data-q]'); if (!el || el.tagName === 'SELECT' || el.type === 'checkbox') return; qbSetPath(QB, el.dataset.q, qbVal(el)); const c = qbCalc(QB), box = $('#qbNums'); if (box) box.innerHTML = qbNums(QB, c); c.sv.forEach(s => { const h = $('#qbP-' + s.div); if (h) h.textContent = qbHeadTxt(s); }); };
  root.onchange = e => { const el = e.target.closest('[data-q]'); if (!el) return; qbSetPath(QB, el.dataset.q, qbVal(el));
    // Los campos de texto ya actualizaron los totales al escribir; re-dibujar aquí se comería el siguiente clic.
    if (el.tagName !== 'SELECT' && el.type !== 'checkbox' && el.dataset.q !== 'solar.batteries') { const a = el.closest('.qb-ad'); if (a) a.classList.toggle('on', !!num(el.value)); return; } if (el.dataset.q === 'hvac.brand') { QB.hvac.od = []; QB.hvac.rows.forEach(r => { if (!hvTypes(QB.hvac.brand).some(t => t[0] === r.type)) r.type = 'w'; const b = hvBtus(QB.hvac.brand, r.type); if (!b.includes(num(r.btu))) r.btu = b.find(x => x >= num(r.btu)) || b[b.length - 1]; }); }
    if (/^hvac\.rows\.\d+\.type$/.test(el.dataset.q)) { const r = QB.hvac.rows[+el.dataset.q.split('.')[2]], b = hvBtus(QB.hvac.brand, r.type); if (!b.includes(num(r.btu))) r.btu = b.find(x => x >= num(r.btu)) || b[b.length - 1]; QB.hvac.od = []; }
    if (/^hvac\.rows/.test(el.dataset.q) || el.dataset.q === 'hvac.hyper') QB.hvac.od = el.dataset.q.startsWith('hvac.od') ? QB.hvac.od : [];
    const y = scrollY; render(); scrollTo(0, y); };
};
function qbSave(go) {
  const q = QB, c = qbCalc(q);
  if (!q.customerId) { toast('Choose a customer first'); return null; }
  if (!c.sv.length || !c.total) { toast('Add a service with a price first'); return null; }
  const pub = qbPub(q, c), items = c.sv.flatMap(s => s.items).map(it => ({ id: uid(), ...it, price: Math.round(it.price * 100) / 100, cost: Math.round(it.cost * 100) / 100 }));
  if (c.bundle) items.push({ id: uid(), name: 'Bundle savings (multiple services)', qty: 1, price: -c.bundle, cost: 0 });
  if (c.extra) items.push({ id: uid(), name: 'Special savings', qty: 1, price: -c.extra, cost: 0 });
  const title = c.sv.map(s => s.div === 'solar' ? `Solar ${kw(s.W)} kW` : s.div === 'roofing' ? `Roof replacement ${s.sq} sq` : `Heat pumps ${s.heads} zone${s.heads === 1 ? '' : 's'}`).join(' + ');
  let e = q.id && db.estimates.find(x => x.id === q.id);
  if (e && e.status === 'approved') { toast('This proposal is already signed — start a new one to change it'); return null; }
  if (!e) { e = createEstimate({ customerId: q.customerId, division: c.sv[0].div, title, items }); q.id = e.id; }
  else { e.customerId = q.customerId; e.division = c.sv[0].div; e.title = title; e.options = [{ id: e.options[0]?.id || uid(), name: 'Proposal', items }]; }
  e.options[0].name = 'Proposal';
  e.deposit = c.total ? Math.round(c.deposit / c.total * 1e8) / 1e6 : 0; // % exacto para que el depósito salga en dólares redondos
  e.notes = q.notes || '';
  const author = (cloud.on && (db.techs.find(t => t.id === cloud.techId) || {}).name) || '';
  e.proposal = { v: 1, input: JSON.parse(JSON.stringify({ ...q, id: undefined, tab: 'build' })), pub, internal: { comm: Math.round(c.comm * 100) / 100, cost: Math.round(c.cost * 100) / 100, rebate: c.rebate, services: c.sv.map(s => ({ div: s.div, price: s.price, comm: s.comm })) }, by: author || me(), at: iso(new Date()) };
  if (q.leadId) { const l = db.leads.find(x => x.id === q.leadId); if (l) { l.estimateId = e.id; l.value = c.total; if (!CLOSED.includes(l.stage)) { l.stage = 'proposal'; l.stageAt = iso(new Date()); } } }
  log(`Proposal ${e.number} saved for ${cust(e.customerId).name} — ${money(c.total)}`); save(); toast(`Proposal ${e.number} saved`);
  if (go) location.hash = go.replace('{id}', e.id);
  return e;
}
const propCtx = e => { const s = db.settings, c = cust(e.customerId); return { company: { name: s.company, phone: s.phone, email: s.email, address: s.address, license: s.license, terms: s.terms }, customer: c, number: e.number, date: e.createdAt, validUntil: e.validUntil, preparedBy: e.proposal && e.proposal.by && !String(e.proposal.by).includes('@') && e.proposal.by !== 'local' ? e.proposal.by : '' }; };
ROUTES.proposal = id => {
  const e = db.estimates.find(x => x.id === id); if (!e || !e.proposal) return '<div class="empty">Proposal not found</div>';
  return `<div class="no-print row mb" style="justify-content:space-between;flex-wrap:wrap"><div class="small muted"><a href="#/estimate/${e.id}">${esc(e.number)}</a> / Customer proposal</div><div class="row">${e.status !== 'approved' ? `<a class="btn" href="#/quote/${e.id}">✎ Edit pricing</a>` : ''}${e.status !== 'declined' ? `<button class="btn" data-act="portalLink" data-kind="estimate" data-id="${e.id}">🔗 Send signing link</button>` : ''}<button class="btn primary" onclick="window.print()">⎙ Print / PDF</button></div></div><div id="portalInfo" class="mb no-print" hidden></div><div class="qb-doc">${window.NexisProposal.html(e.proposal.pub, propCtx(e))}</div>`;
};
ROUTES['proposal:after'] = id => { if (typeof portalInfo === 'function') portalInfo('estimate', id); };

/* ---- Pricing (admins) ---- */
const PR_FIELDS = [
  ['Solar', [['solar.floor', 'Floor price ($/W)'], ['solar.ppw', 'Default sell price ($/W)'], ['solar.panelW', 'Default panel watts'], ['solar.panelModel', 'Default panel model', 'text'], ['solar.inverter', 'Inverter', 'text'], ['solar.battery', 'Battery', 'text'], ['solar.batteryPrice', 'Default battery price ($)'], ['solar.deposit', 'Deposit ($)'], ['solar.prodPerKw', 'Production (kWh per kW per year)'], ['solar.rate', 'Utility rate ($/kWh)'], ['solar.escalation', 'Utility rate increase (%/yr)'], ['solar.warranty', 'Warranty text', 'text']]],
  ['Roofing', [['roofing.waste', 'Default waste (%)'], ['roofing.cost', 'Install cost ($/sq)'], ['roofing.deposit', 'Deposit ($)'], ['roofing.warranty', 'Warranty text', 'text']]],
  ['HVAC', [['hvac.marginStd', 'Target margin — standard (%)'], ['hvac.marginPrem', 'Target margin — premium (%)'], ['hvac.comm', 'Rep commission (%)'], ['hvac.premBonus', 'Premium commission bonus (%)'], ['hvac.tax', 'Sales tax on materials (%)'], ['hvac.laborBase', 'Labor — per job ($)'], ['hvac.laborHead', 'Labor — per indoor unit ($)'], ['hvac.laborCond', 'Labor — per outdoor unit ($)'], ['hvac.lineSet', 'Line set per indoor unit ($)'], ['hvac.lineHide', 'Line-hide per indoor unit ($)'], ['hvac.cable', 'Cable per indoor unit ($)'], ['hvac.drain', 'Drain per indoor unit ($)'], ['hvac.pump', 'Condensate pump ($)'], ['hvac.wholeTon', 'Mass Save whole-home ($/ton)'], ['hvac.partialTon', 'Mass Save partial-home ($/ton)'], ['hvac.rebateCap', 'Rebate cap ($)'], ['hvac.heatTerm', 'HEAT Loan term (months)'], ['hvac.deposit', 'Deposit ($)'], ['hvac.warranty', 'Warranty text', 'text']]],
  ['Bundle & brand', [['bundle.per', 'Bundle discount per extra service ($)'], ['bundle.max', 'Bundle discount max ($)'], ['discountCapPct', 'Extra discount cap (%)'], ['brand.web', 'Website', 'text']]],
];
function qbPricing() {
  const P = PR(), get = p => p.split('.').reduce((o, k) => o == null ? o : o[k], P);
  return `<div class="auth-msg mb">${cloud.company && !cloud.company.home ? 'Set your own prices here.' : 'Prices come from the Nexis Command Center.'} Changes apply to new and edited proposals; saved proposals keep their price.</div>
  <div class="grid g2">${PR_FIELDS.map(([t, fs]) => `<div class="card mb"><div class="card-h"><h3>${t}</h3></div><div class="card-b qb-grid">${fs.map(([p, l, ty]) => `<label class="f ${ty === 'text' ? 'full' : ''}">${l}<input class="inp" data-act-input="prSet" data-p="${p}" ${ty === 'text' ? '' : ty === 'color' ? 'type="color"' : 'type="number" step="any"'} value="${esc(get(p))}"></label>`).join('')}</div></div>`).join('')}
  <div class="card mb"><div class="card-h"><h3>Roofing materials</h3><button class="btn sm" data-act="prMat">＋ Material</button></div><div class="card-b">${P.roofing.materials.map((m, i) => `<div class="qb-row"><input class="inp" data-act-input="prMatSet" data-i="${i}" data-f="0" value="${esc(m[0])}"><label class="small">$/sq<input class="inp sm" type="number" data-act-input="prMatSet" data-i="${i}" data-f="1" value="${m[1]}"></label><label class="small">floor<input class="inp sm" type="number" data-act-input="prMatSet" data-i="${i}" data-f="2" value="${m[2]}"></label>${i ? `<button class="btn ghost sm danger" data-act="prMatDel" data-i="${i}">✕</button>` : ''}</div>`).join('')}</div></div>
  ${['solar', 'roofing', 'hvac'].map(d => `<div class="card mb"><div class="card-h"><h3>${DIV[d].name} adders</h3></div><div class="card-b">${prAdders(d).filter(a => a[2] !== 'var').map(([k, n, u, p]) => `<div class="qb-l"><span>${esc(n)} <span class="small muted">${u === 'w' ? '$/W' : u === 'fix' ? 'flat $' : u === 'sq' ? '$/sq' : u === 'ft' ? '$/ft' : '$ each'}</span></span><input class="inp sm" style="width:100px;text-align:right" type="number" step="any" data-act-input="prAdd" data-d="${d}" data-k="${k}" value="${p}"></div>`).join('')}</div></div>`).join('')}</div>`;
}
function prStore() { return db.settings.pricing = db.settings.pricing || {}; }
Object.assign(INPUT, {
  prSet: el => { const s = prStore(), [a, b] = el.dataset.p.split('.'), v = el.type === 'number' ? num(el.value) : el.value; if (b) { s[a] = s[a] || {}; s[a][b] = v; } else s[a] = v; runLog('settings', `Pricing ${el.dataset.p} = ${v} (${me()})`); save(); toast('Pricing saved'); },
  prAdd: el => { const s = prStore(); s.adders = s.adders || {}; s.adders[el.dataset.d] = s.adders[el.dataset.d] || {}; s.adders[el.dataset.d][el.dataset.k] = num(el.value); runLog('settings', `Pricing adder ${el.dataset.d}.${el.dataset.k} = ${el.value} (${me()})`); save(); toast('Pricing saved'); },
  prMatSet: el => { const s = prStore(); s.roofing = s.roofing || {}; const m = s.roofing.materials = JSON.parse(JSON.stringify(PR().roofing.materials)); m[+el.dataset.i][+el.dataset.f] = el.dataset.f === '0' ? el.value : num(el.value); save(); toast('Pricing saved'); },
});
Object.assign(ACT, {
  qbSvc: el => { QB.svc[el.dataset.k] = !QB.svc[el.dataset.k]; render(); },
  qbSet: el => { qbSetPath(QB, el.dataset.p, num(el.dataset.v)); render(); },
  qbRowAdd: el => { const t = el.dataset.t, b = hvBtus(QB.hvac.brand, t); QB.hvac.rows.push({ room: t === 'a' ? 'Whole floor (ducted)' : 'Room ' + (QB.hvac.rows.length + 1), type: t, btu: t === 'a' ? (b.find(x => x >= 24000) || b[0]) : (b.find(x => x >= 9000) || b[0]) }); QB.hvac.od = []; render(); },
  qbRowDel: el => { QB.hvac.rows.splice(+el.dataset.i, 1); QB.hvac.od = []; render(); },
  qbNew: () => { QB = qbNew(); location.hash = '#/quote'; render(); },
  qbTab: el => { QB.tab = el.dataset.t; render(); },
  qbSave: () => qbSave('#/proposal/{id}'),
  qbPreview: () => { const c = qbCalc(QB); if (!c.sv.length) { toast('Pick a service first'); return; } const fake = { number: 'DRAFT', createdAt: iso(new Date()), validUntil: ymd(addDays(new Date(), 30)), customerId: QB.customerId, proposal: { by: '' } };
    modal({ title: 'Customer view (draft)', wide: true, body: `<div class="qb-doc">${window.NexisProposal.html(qbPub(QB, c), propCtx(fake))}</div>`, foot: `<button class="btn" data-dismiss>Close</button><button class="btn primary" id="qbPvSave">Save proposal</button>`, onMount(bg, close) { $('#qbPvSave', bg).onclick = () => { close(); qbSave('#/proposal/{id}'); }; } }); },
  prMat: () => { const s = prStore(); s.roofing = s.roofing || {}; s.roofing.materials = [...JSON.parse(JSON.stringify(PR().roofing.materials)), ['New material', 700, 643]]; save(); render(); },
  prMatDel: el => { const s = prStore(); s.roofing = s.roofing || {}; const m = JSON.parse(JSON.stringify(PR().roofing.materials)); m.splice(+el.dataset.i, 1); s.roofing.materials = m; save(); render(); },
  qbFromLead: el => { QB = null; location.hash = '#/quote?lead=' + el.dataset.id; },
});
// La vista previa de un estimado con propuesta abre la propuesta con marca.
const _previewEstimate = previewEstimate;
previewEstimate = e => { if (e && e.proposal) { location.hash = '#/proposal/' + e.id; return; } _previewEstimate(e); };
// Botones en el estimado.
const _estRoute = ROUTES.estimate;
ROUTES.estimate = id => { const html = _estRoute(id), e = db.estimates.find(x => x.id === id); if (!e) return html;
  const btns = e.proposal ? `<a class="btn" href="#/proposal/${e.id}">✦ Customer proposal</a>${e.status !== 'approved' ? `<a class="btn" href="#/quote/${e.id}">✎ Edit pricing</a>` : ''}` : (e.status !== 'approved' ? `<a class="btn" href="#/quote/${e.id}">✦ Build proposal</a>` : '');
  return html.replace('<button class="btn" data-act="previewEst"', btns + '<button class="btn" data-act="previewEst"'); };


/* ═════════════ Contrato y envío de propuestas por email ═════════════ */
// Términos por defecto del contrato (Massachusetts). Editables en Proposal builder → Pricing → Agreement.
// Marcadores: {company} {email} {phone} {address} {hic} {number} {total} {deposit} {balance} {warranties}
const AGR_DEFAULT = `## Scope of work
{company} ("Contractor") will furnish all labor, materials, equipment and permits needed to complete the work described in Proposal {number} (the "Proposal"), which is part of this Agreement. Materials will be new and of the brands and models listed in the Proposal, or of equal or better quality if a listed item is unavailable.

## Contract price and payments
The contract price is {total}. A deposit of {deposit} is due when you sign this Agreement, and the balance of {balance} is due upon substantial completion of the work. If you finance the project, payments follow your financing agreement. As required by Massachusetts law, no deposit will exceed one-third of the contract price, except for special-order materials.

## Schedule
Work is expected to start within 60 days after all permits and any utility, financing or HOA approvals are received, weather permitting. Contractor will keep you informed of the schedule. Delays caused by permitting, utilities, weather, material supply or other conditions outside Contractor's control are not a breach of this Agreement.

## Permits, inspections and access
Contractor obtains the required permits and schedules inspections. You agree to give reasonable access to the property, electrical panel, attic and utilities during working hours, and to keep pets and vehicles clear of the work area.

## Changes and hidden conditions
Any change to the work or the price must be agreed in writing in a change order signed by both parties. If hidden conditions are found once work begins (for example rotted decking, structural issues or code-required electrical upgrades), Contractor will explain them and price them at the unit rates in the Proposal before going ahead.

## Rebates, incentives and savings
Rebates, incentives, energy production and savings shown in the Proposal are estimates. Their approval and amounts are decided by third parties and are not guaranteed, and they do not change the contract price unless agreed in writing. Contractor will help prepare the rebate paperwork.

## Warranties
{warranties} Manufacturer warranties are passed through to you and handled under each manufacturer's terms.

## Insurance and registration
Contractor carries general liability and workers' compensation insurance. Massachusetts Home Improvement Contractor registration #{hic}.

NOTICE: All home improvement contractors and subcontractors shall be registered with the Office of Consumer Affairs and Business Regulation. Any inquiries about a contractor's registration should be directed to that office. Homeowners who contract with a registered contractor may have access to the Residential Contractors' Guaranty Fund (M.G.L. c. 142A).

## Your right to cancel
NOTICE OF RIGHT TO CANCEL: You may cancel this Agreement without any penalty or obligation within three (3) business days from the date you sign it, by sending a written notice (email is fine) to {company} at {email} or {address}. If you cancel, any deposit you paid will be returned within ten (10) business days after we receive your notice.

## Electronic signature and entire agreement
You agree to sign this Agreement electronically, and your electronic signature has the same effect as a handwritten one. This Agreement and the Proposal are the entire agreement between you and Contractor and replace any earlier statements. Massachusetts law governs this Agreement.`;
const agrTerms = () => { const c = (db.settings.pricing || {}).contract || {}; return { hic: c.hic || '', title: c.title || 'Home Improvement Agreement', text: c.terms || AGR_DEFAULT }; };
function agrBuild(pub, e) {
  const s = db.settings, t = agrTerms(), bal = Math.max(0, num(pub.total) - num(pub.deposit));
  const vals = { company: s.company || 'Contractor', email: s.email || '', phone: s.phone || '', address: s.address || '', hic: t.hic || '__________', number: e ? e.number : '', total: money2(pub.total), deposit: money2(pub.deposit), balance: money2(bal),
    warranties: (pub.services || []).map(x => x.warranty ? `${x.short}: ${x.warranty}` : '').filter(Boolean).join(' ') || 'Workmanship and manufacturer warranties as stated in the Proposal.' };
  const fill = x => x.replace(/\{(\w+)\}/g, (m, k) => vals[k] ?? m);
  const sections = fill(t.text).split(/^## /m).map(x => x.trim()).filter(Boolean).map(x => { const i = x.indexOf('\n'); return i < 0 ? [x, ''] : [x.slice(0, i).trim(), x.slice(i + 1).trim()]; });
  return { title: t.title, hic: t.hic, sections };
}
// La propuesta lleva su contrato (se congela al guardar; lo que el cliente firma es exactamente esto).
const _qbPub = qbPub;
qbPub = (q, c) => { const pub = _qbPub(q, c); const e = q.id && db.estimates.find(x => x.id === q.id); pub.agreement = agrBuild(pub, e || { number: '(new)' }); return pub; };
const _qbSave = qbSave;
qbSave = go => { const e = _qbSave(null); if (!e) return null; if (e.proposal && e.proposal.pub) { e.proposal.pub.agreement = agrBuild(e.proposal.pub, e); save(); } if (go) location.hash = go.replace('{id}', e.id); return e; };

// Contrato en Tasquill (firmado o por firmar). La firma (imagen) se lee del registro del portal.
const agrSigned = e => e.status === 'approved' ? { name: e.signedBy || (e.agreement && e.agreement.name) || '', at: e.signedAt || e.approvedAt, image: state.agrSig && state.agrSig[e.id] } : null;
ROUTES.agreement = id => {
  const e = db.estimates.find(x => x.id === id); if (!e || !e.proposal || !e.proposal.pub) return '<div class="empty">Agreement not found</div>';
  const pub = (e.agreement && e.agreement.pub) || e.proposal.pub, signed = agrSigned(e);
  if (!pub.agreement) pub.agreement = agrBuild(pub, e);
  return `<div class="no-print row mb" style="justify-content:space-between;flex-wrap:wrap"><div class="small muted"><a href="#/estimate/${e.id}">${esc(e.number)}</a> / <a href="#/proposal/${e.id}">Proposal</a> / Agreement</div><div class="row">${signed ? `<span class="pill ok">✍ Signed by ${esc(signed.name)} · ${fDate(signed.at)}</span>` : '<span class="pill warn">Waiting for signature</span>'}${e.status !== 'approved' && e.status !== 'declined' ? `<button class="btn" data-act="propEmail" data-id="${e.id}">✉ Email to customer</button>` : ''}<button class="btn primary" onclick="window.print()">⎙ Print / PDF</button></div></div>
  <div class="qb-doc">${window.NexisProposal.agreement(pub, { ...propCtx(e), signed })}</div>`;
};
ROUTES['agreement:after'] = async id => {
  const e = db.estimates.find(x => x.id === id); if (!e || e.status !== 'approved' || !cloud.on || (state.agrSig && state.agrSig[id] !== undefined)) return;
  state.agrSig = state.agrSig || {}; state.agrSig[id] = '';
  try { const { data } = await cloud.sb.from('opsboss_portal_events').select('signature,created_at').eq('record_id', id).eq('event', 'approved').order('created_at', { ascending: false }).limit(1);
    const sig = data && data[0] && data[0].signature; if (sig && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig)) { state.agrSig[id] = sig; if (location.hash === '#/agreement/' + id) render(); } } catch (err) { /* sin firma visible */ }
};

// Enviar propuesta por email (Resend vía opsboss-email; si no está configurado: HighLevel o la app de correo).
async function emailCall(action, payload = {}) {
  const { data: { session } } = await cloud.sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/opsboss-email`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session ? session.access_token : ''}` }, body: JSON.stringify({ action, ...payload }) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw Object.assign(new Error(out.message || { not_configured: 'Email sending isn’t set up yet', bad_email: 'Check the email address', bad_base: 'This page must be served over https to email links', closed: 'This proposal was declined' }[out.error] || out.error || 'Email failed'), { code: out.error, out });
  return out;
}
const portalBase = () => location.origin + location.pathname.replace(/[^/]*$/, '') + 'portal.html';
const repName = () => (cloud.on && (db.techs.find(t => t.id === cloud.techId) || {}).name) || '';
function propEmailText(e) {
  const c = cust(e.customerId), first = String(c.name || '').split(' ')[0] || 'there', pub = e.proposal && e.proposal.pub, rn = repName();
  return `Hi ${first},\n\nThank you for the time you spent with us. Your ${pub ? (pub.services || []).map(s => s.short.toLowerCase()).join(' + ') : ''} proposal from ${db.settings.company} is ready. It shows exactly what's included, your price${pub && num(pub.rebate) ? ', the rebates you can expect' : ''} and your payment options.\n\nWhen you're ready, click the button below to review it and sign your agreement online — it only takes a minute. If you have any questions, just reply to this email or call me${db.settings.phone ? ' at ' + db.settings.phone : ''}.\n\n${rn ? 'Best,\n' + rn : 'Best regards'}`;
}
async function propEmailModal(e) {
  const c = cust(e.customerId), subj = `Your ${db.settings.company} proposal ${e.number}`;
  let status = null;
  if (cloud.on) { try { status = await emailCall('status'); } catch (err) { status = { configured: false }; } }
  const direct = !!(status && status.configured);
  const m = form({ title: `Email proposal ${e.number}`, wide: true, saveLabel: direct ? '✉ Send email' : ghlOn() ? '⚡ Send via HighLevel' : '@ Open in my email app',
    fields: [
      { type: 'html', html: `<div class="f full small ${direct ? 'muted' : ''}">${direct ? `Sends a branded email from <b>${esc(status.from)}</b> with a button to review the proposal and sign the agreement. Replies go to you.` : cloud.on ? `<div class="auth-msg">Direct email isn’t set up yet (an admin adds a Resend key — see README). ${ghlOn() ? 'This will send through HighLevel.' : 'This opens your email app with the message and the signing link ready.'}</div>` : '<div class="auth-msg">Demo mode: opens your email app with the message.</div>'}</div>` },
      { k: 'to', label: 'To', required: true, value: c.email || '', ph: 'customer@email.com' },
      { k: 'cc', label: 'CC (optional)', value: '' },
      { k: 'subject', label: 'Subject', full: true, required: true, value: subj },
      { k: 'message', label: 'Message', type: 'textarea', full: true, value: propEmailText(e) },
    ],
    onSave(v) {
      (async () => {
        const btn = $('.modal [data-save]'); if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
        try {
          let how = '', link = '';
          if (direct) { const r = await emailCall('send', { estimateId: e.id, to: v.to, cc: v.cc, subject: v.subject, message: v.message, base: portalBase(), repName: repName() }); how = 'email'; link = r.link; }
          else {
            if (cloud.on) { const { data, error } = await cloud.sb.rpc('opsboss_portal_link', { p_kind: 'estimate', p_id: e.id }); if (error) throw error; link = portalUrl(data); }
            const body = `${v.message}\n\nReview and sign your proposal:\n${link || '(link available once you sign in)'}`;
            if (ghlOn() && c.id) { await ghlSend(c, 'Email', body, v.subject); how = 'HighLevel'; }
            else { location.href = `mailto:${encodeURIComponent(v.to)}?${v.cc ? 'cc=' + encodeURIComponent(v.cc) + '&' : ''}subject=${encodeURIComponent(v.subject)}&body=${encodeURIComponent(body)}`; how = 'email app'; }
          }
          if (e.status === 'draft') { e.status = 'sent'; e.sentAt = iso(new Date()); emit('estimate.sent', 'estimate', e); }
          (e.emails = e.emails || []).push({ at: iso(new Date()), to: v.to, cc: v.cc || '', subject: v.subject, via: how, by: me() });
          log(`Proposal ${e.number} emailed to ${v.to} (${how})`); save(); m.close(); render();
          toast(how === 'email app' ? 'Email app opened — press send there' : `✉ Proposal sent to ${v.to}`);
        } catch (err) { if (btn) { btn.disabled = false; btn.textContent = direct ? '✉ Send email' : 'Try again'; } toast('Not sent: ' + err.message); }
      })();
      return false;
    } });
}
Object.assign(ACT, { propEmail: el => propEmailModal(byId('estimates', el.dataset.id)) });

// Botones: email y contrato en la propuesta y en el estimado.
const _propRoute = ROUTES.proposal;
ROUTES.proposal = id => { const html = _propRoute(id), e = db.estimates.find(x => x.id === id); if (!e || !e.proposal) return html;
  const sent = (e.emails || []).slice(-1)[0];
  return html.replace('<button class="btn primary" onclick="window.print()">', `<a class="btn" href="#/agreement/${e.id}">📄 Agreement${e.status === 'approved' ? ' ✓' : ''}</a>${e.status !== 'approved' && e.status !== 'declined' ? `<button class="btn ok" data-act="propEmail" data-id="${e.id}">✉ Email to customer</button>` : ''}<button class="btn primary" onclick="window.print()">`)
    .replace('<div id="portalInfo"', `${sent ? `<div class="small muted mb no-print">Last emailed to ${esc(sent.to)} · ${fDate(sent.at)} ${fTime(sent.at)} (${esc(sent.via)})</div>` : ''}<div id="portalInfo"`); };
const _estRoute2 = ROUTES.estimate;
ROUTES.estimate = id => { const html = _estRoute2(id), e = db.estimates.find(x => x.id === id); if (!e || !e.proposal) return html;
  return html.replace('<a class="btn" href="#/proposal/', `${e.status !== 'approved' && e.status !== 'declined' ? `<button class="btn ok" data-act="propEmail" data-id="${e.id}">✉ Email proposal</button>` : ''}<a class="btn" href="#/agreement/${e.id}">📄 Agreement${e.status === 'approved' ? ' ✓' : ''}</a><a class="btn" href="#/proposal/`); };
ROLE_DENY.tech.push('agreement');

// Pricing → contrato (registro HIC y términos).
const _qbPricing = qbPricing;
qbPricing = () => { const t = agrTerms(); return _qbPricing() + `<div class="card mb"><div class="card-h"><h3>Customer agreement</h3><button class="btn sm" data-act="agrReset">Restore default terms</button></div><div class="card-b">
  <div class="qb-grid"><label class="f">MA Home Improvement Contractor reg. #<input class="inp" data-act-input="agrSet" data-k="hic" value="${esc(t.hic)}" placeholder="e.g. 123456"></label><label class="f">Agreement title<input class="inp" data-act-input="agrSet" data-k="title" value="${esc(t.title)}"></label></div>
  <label class="f mt">Terms <span class="small muted">· each section starts with “## Title”. Placeholders: {company} {email} {phone} {address} {hic} {number} {total} {deposit} {balance} {warranties}. A paragraph starting with NOTICE is boxed.</span><textarea class="inp" rows="16" style="font-family:ui-monospace,monospace;font-size:12.5px" data-act-input="agrSet" data-k="terms">${esc(t.text)}</textarea></label>
  <p class="small muted">Applies to proposals saved from now on; proposals already sent keep the terms the customer saw. Have your attorney review these terms before using them.</p></div></div>`; };
Object.assign(INPUT, { agrSet: el => { const s = prStore(); s.contract = s.contract || {}; s.contract[el.dataset.k] = el.value; runLog('settings', `Agreement ${el.dataset.k} updated (${me()})`); save(); toast('Agreement saved'); } });
Object.assign(ACT, { agrReset: () => confirmDlg('Restore the default agreement terms?', () => { const s = prStore(); s.contract = s.contract || {}; delete s.contract.terms; }) });

/* ───────────── PROPOSAL PHOTOS (portada y equipos) ─────────────
   Portada según el servicio (HVAC: foto de la marca elegida si existe) y sección “Your equipment”.
   Las fotos de marca se suben en ⚙ Pricing al bucket público opsboss-brand; por defecto se usan imágenes genéricas. */
const PH_SLOTS = [
  ['Cover photos', [['hero.solar', 'Solar cover'], ['hero.roofing', 'Roofing cover'], ['hero.hvac', 'HVAC cover (any brand)']]],
  ['Solar equipment', [['solar.panel', 'Solar panel'], ['solar.inverter', 'Inverter'], ['solar.battery', 'Battery']]],
  ['Roofing & HVAC (generic)', [['roofing.material', 'Roofing material'], ['hvac.w', 'Wall unit (any brand)'], ['hvac.out', 'Outdoor unit (any brand)']]],
];
const phAbs = u => { u = String(u || '').trim(); if (!u) return ''; try { return new URL(u, location.href).href; } catch (e) { return ''; } };
const phGet = (P, k) => phAbs((P.photos || {})[k]);
function phEquipment(q, c) {
  const P = c.P, eq = []; let hero = '';
  for (const s of c.sv) {
    if (s.div === 'solar') {
      hero = hero || phGet(P, 'hero.solar');
      eq.push({ div: 'solar', label: 'Solar panels', name: q.solar.panelModel || P.solar.panelModel, spec: `${num(q.solar.panels)} panels · ${kw(s.W)} kW system`, img: phGet(P, 'solar.panel') });
      eq.push({ div: 'solar', label: 'Inverters', name: P.solar.inverter, spec: /micro/i.test(P.solar.inverter) ? 'One under every panel — panel-level monitoring' : 'Converts solar power for your home', img: phGet(P, 'solar.inverter') });
      if (num(q.solar.batteries)) eq.push({ div: 'solar', label: 'Battery backup', name: P.solar.battery, spec: `${num(q.solar.batteries)} batter${num(q.solar.batteries) === 1 ? 'y' : 'ies'} · keeps power on in an outage`, img: phGet(P, 'solar.battery') });
    }
    if (s.div === 'roofing') {
      hero = hero || phGet(P, 'hero.roofing');
      eq.push({ div: 'roofing', label: 'Roofing system', name: s.mat[0], spec: `${s.adj} squares · full tear-off & replace`, img: phGet(P, 'roofing.material') || phGet(P, 'hero.roofing') });
    }
    if (s.div === 'hvac') {
      const b = q.hvac.brand, bk = `hvac.${b}.`;
      hero = hero || phGet(P, bk + 'hero') || phGet(P, 'hero.hvac');
      const byType = {};
      s.rows.forEach(r => { (byType[r.type] = byType[r.type] || []).push(r); });
      for (const [t, rs] of Object.entries(byType)) {
        const models = [...new Set(rs.map(r => r.unit.m))];
        eq.push({ div: 'hvac', label: `Indoor · ${HV_TYPE[t] || t}${rs.length > 1 ? ` × ${rs.length}` : ''}`, name: `${b} ${models.join(' / ')}`, spec: rs.map(r => `${(r.unit.btu / 1000).toFixed(0)}K BTU${r.room ? ' · ' + r.room : ''}`).join(', '), img: phGet(P, bk + t) || (t === 'w' ? phGet(P, 'hvac.w') : '') });
      }
      const byM = {};
      s.out.forEach(o => { (byM[o.unit.m] = byM[o.unit.m] || []).push(o); });
      for (const [m, os] of Object.entries(byM)) eq.push({ div: 'hvac', label: `Outdoor unit${os.length > 1 ? ` × ${os.length}` : ''}`, name: `${b} ${m}`, spec: [os[0].unit.z > 1 ? `Multi-zone (up to ${os[0].unit.z} rooms)` : 'Single-zone', os[0].unit.hyper ? 'cold-climate heat pump' : 'heat pump'].join(' · '), img: phGet(P, bk + 'out') || phGet(P, 'hvac.out') });
    }
  }
  return { hero, equipment: eq };
}
const _qbPubPh = qbPub;
qbPub = (q, c) => { const pub = _qbPubPh(q, c); try { Object.assign(pub, phEquipment(q, c)); } catch (e) { console.warn('photos', e); } return pub; };

// ⚙ Pricing → biblioteca de fotos.
const phSlot = (P, k, label) => { const v = (P.photos || {})[k] || '', def = (PR_DEF.photos || {})[k] || '', set = ((db.settings.pricing || {}).photos || {})[k] !== undefined, u = phAbs(v);
  return `<div class="qb-ph"><div class="th">${u ? `<img src="${esc(u)}" alt="">` : '<span>No photo</span>'}</div><div class="bd"><b>${esc(label)}</b>
    <input class="inp sm" data-act-input="phSet" data-k="${esc(k)}" value="${esc(v)}" placeholder="Image URL (https://…)">
    <div class="row"><label class="btn sm">⇧ Upload<input type="file" accept="image/jpeg,image/png,image/webp" hidden data-ph-up="${esc(k)}"></label>${set && v !== def ? `<button class="btn ghost sm" data-act="phReset" data-k="${esc(k)}">${def ? 'Use default' : 'Remove'}</button>` : ''}</div></div></div>`; };
const _qbPricingPh = qbPricing;
qbPricing = () => { const P = PR(); return _qbPricingPh() + `<div class="card mb"><div class="card-h"><h3>Proposal photos</h3></div><div class="card-b">
  <p class="small muted" style="margin-top:0">The cover photo and the “Your equipment” section of each proposal use these photos. For brand equipment (Midea, Mitsubishi…) upload the official product photos from the manufacturer’s dealer marketing kit. Use landscape photos (4:3 or 16:9), at least 1200 px wide.</p>
  ${PH_SLOTS.map(([t, ks]) => `<div class="qb-phh">${t}</div><div class="qb-phs">${ks.map(([k, l]) => phSlot(P, k, l)).join('')}</div>`).join('')}
  ${HV_BRANDS.map(b => `<details class="mt"><summary class="b">${esc(b)} photos</summary><div class="qb-phs">${[['hero', 'Cover (indoor + outdoor)'], ['out', 'Outdoor unit'], ...HV_TYPES].map(([t, l]) => phSlot(P, `hvac.${b}.${t}`, l)).join('')}</div></details>`).join('')}
  <p class="small muted">Saved proposals keep the photos they were saved with; open and save a proposal again to use new photos.</p></div></div>`; };
Object.assign(INPUT, { phSet: el => { const s = prStore(); s.photos = s.photos || {}; s.photos[el.dataset.k] = el.value.trim(); runLog('settings', `Proposal photo ${el.dataset.k} updated (${me()})`); save(); toast('Photo saved'); render(); } });
Object.assign(ACT, { phReset: el => { const s = prStore(); if (s.photos) delete s.photos[el.dataset.k]; save(); render(); } });
function phResize(file) {
  return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file); img.onload = () => { const sc = Math.min(1, 1800 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc); const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); cv.toBlob(b => b ? res(b) : rej(new Error('Could not process the photo')), 'image/jpeg', 0.86); }; img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('That file is not an image')); }; img.src = u; });
}
document.addEventListener('change', async e => {
  const inp = e.target.closest && e.target.closest('[data-ph-up]'); if (!inp || !inp.files || !inp.files[0]) return;
  const k = inp.dataset.phUp, f = inp.files[0]; inp.value = '';
  if (!cloud.on) { toast('Sign in to upload photos'); return; }
  if (f.size > 15e6) { toast('Photo is too large (max 15 MB)'); return; }
  const btn = inp.closest('label'); if (btn) btn.firstChild.textContent = 'Uploading…';
  try {
    const blob = await phResize(f), path = cpath(`proposal/${k.replace(/[^\w.-]/g, '_')}-${Date.now()}.jpg`);
    const { error } = await cloud.sb.storage.from('opsboss-brand').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;
    const { data } = cloud.sb.storage.from('opsboss-brand').getPublicUrl(path);
    const s = prStore(); s.photos = s.photos || {}; s.photos[k] = data.publicUrl; runLog('settings', `Proposal photo ${k} uploaded (${me()})`); save(); toast('Photo uploaded'); render();
  } catch (err) { toast('Upload failed: ' + (err.message || err)); if (btn) btn.firstChild.textContent = '⇧ Upload'; }
});

/* ───────────── PROPOSAL v2: marca de la cuenta, perfil de empresa y biblioteca de productos ─────────────
   Marca (tema): por ahora Tasquill; cada cuenta puede poner su logo y colores en ⚙ Pricing → Proposal branding.
   Productos: fotos reales y contenido de marca (GAF, Enphase, Mitsubishi…) en ⚙ Pricing → Product library. */
const THEME_DEF = { name: 'Tasquill', logo: '', accent: '#4f46e5', dark: '#14151c', highlight: '#f59e0b' };
const CO_DEF = {
  headline: 'One licensed team, start to finish', place: 'Woburn, MA · Since 2021',
  intro: '{company} installs solar, roofing and heat pumps across Massachusetts with one licensed team: we measure and design before we price, install with our own crews, and get every detail right. Thinking about more than one project? One accountable team handles them all.',
  stats: 'Forbes | #1 in Boston | Best Solar Company · 2024 & 2025\nReviews | 5.0 ★ · 139+ | Verified homeowner reviews\nLicensed & insured | 5 trades | Solar · storage · HVAC · roofing · electrical\nInstalled in | 85+ towns | Across Massachusetts, plus CT, NH & RI',
  creds: 'Fully licensed and fully insured. All electrical work is done by licensed electricians and Master Electricians.',
  lic: 'MA HIC #209646 · CSL CS-106943 · Master Electrician 8785 A1 · Mass Save HPIN installer',
  photo: 'img/proposal/job-roof-crew.jpg', photoCap: 'Our crew · new shingles going on',
  photoSolar: 'img/proposal/job-solar-crew.jpg', photoSolarCap: 'Our crew · panels going on in Massachusetts',
  photoHvac: 'img/proposal/job-hvac-tech.jpg', photoHvacCap: 'Our technician · cold-climate heat pump install',
  reviews: '“One team did our roof and solar together. One timeline, one warranty, no finger-pointing.” | James P. | South Shore, MA | Roof + solar\n“They handled the rebates and the town permit start to finish. Approved and installed in about six weeks.” | Diane M. | Hingham, MA |',
  workRoofing: '10', workSolar: '', workHvac: '',
};
const LIB_DEF = [
  { key: 'gaf-hdz', match: 'Timberline HDZ', div: 'roofing', brand: 'GAF', name: 'Timberline HDZ®', kind: 'Shingle', logo: 'img/proposal/logo-gaf.png', photo: 'img/proposal/roof-shingle-detail.jpg', cover: 'img/proposal/roof-cover.jpg',
    desc: 'Timberline HDZ® architectural shingles from GAF, made with LayerLock™ Technology and the StrikeZone™ nailing area for a more secure installation, with a Class A fire rating and wind protection with no maximum wind speed limit.',
    why: { title: 'Why Timberline HDZ®', sub: 'Timberline HDZ® · LayerLock™ Technology', kicker: 'LayerLock™ Technology', head: 'Every nail where it belongs, and layers that hold together',
      body: 'LayerLock™ mechanically fuses the common bond between the overlapping layers of each shingle. That added strength makes room for the StrikeZone™ nailing area, which GAF calls the industry’s widest, so our crew can nail each shingle exactly where it should be.',
      bullets: ['StrikeZone™ nailing area, the widest in the industry per GAF', 'Up to 99.9% nailing accuracy in GAF’s test*', 'Layers mechanically fused, not just glued', 'Unlocks GAF’s WindProven™ wind warranty'],
      tiles: [['No max', 'WindProven™ wind warranty', '15 years with no maximum wind speed limit, when installed with at least four qualifying GAF accessories.'], ['10 years', 'Smart Choice® Protection', 'For the first 10 years GAF covers replacement shingles and accessories plus reasonable labor for manufacturing defects.'], ['Lifetime', 'Lifetime limited warranty', 'Against manufacturing defects, for the original owner of a single-family home (or an eligible second owner).'], ['25 years', 'StainGuard Plus™ algae protection', 'Against blue-green algae discoloration, on shingles in packages bearing the StainGuard Plus™ logo.'], ['Class A', 'Fire rating', 'UL 790 Class A, the highest fire rating for a roof covering.'], ['Class F · H', 'Wind rating', 'Tested to ASTM D3161 Class F and ASTM D7158 Class H wind standards.']],
      foot: '*GAF’s test by Home Innovation Research Labs (HDZ vs. HD shingles, 16-square deck, 4-nail pattern); actual results may vary. WindProven™ applies to LayerLock™-labeled shingles installed with at least four qualifying GAF accessories. StainGuard Plus™ applies only to packages with its logo. Source: gaf.com. See GAF’s limited warranty for complete coverage and restrictions.' },
    mfg: { brand: 'GAF', title: 'GAF Lifetime Limited Warranty with Smart Choice® Protection', body: 'Your Timberline HDZ® shingles carry GAF’s standard limited warranty against manufacturing defects. It comes with the product, so no registration or contractor certification is needed. For the first 10 years, GAF supplies replacement shingles and accessories and pays reasonable labor to install them.',
      bullets: ['Lifetime coverage for the original owner of a single-family home (40 years otherwise)', '10-year Smart Choice® Protection: materials and labor, not prorated', 'WindProven™: 15 years, no maximum wind speed, with qualifying GAF accessories', 'StainGuard Plus™: 25 years against algae discoloration, where labeled'] },
    warr: [['GAF shingles · manufacturing defects', 'Lifetime limited'], ['GAF Smart Choice® (materials + labor)', 'First 10 years'], ['GAF WindProven™ wind', '15 years, no max speed*'], ['GAF StainGuard Plus™ algae', '25 years*']] },
  { key: 'enphase-iq8', match: 'Enphase IQ8', div: 'solar', brand: 'Enphase', name: 'IQ8 Microinverters', kind: 'Inverter', logo: 'img/proposal/logo-enphase.png', photo: 'img/proposal/solar-microinverter.jpg',
    desc: 'Enphase IQ8 microinverters convert power at every panel, so one shaded or dirty panel doesn’t pull down the rest of the system, and you can watch each panel’s production in the Enphase App.',
    why: { title: 'Why Enphase', sub: 'IQ8 Microinverters', kicker: 'Microinverter technology', head: 'A small inverter under every panel, not one big box on the wall',
      body: 'Each panel gets its own IQ8 microinverter. If one panel is shaded or has an issue, the others keep producing at full power, and there is no single central inverter that can take the whole system down.',
      bullets: ['Panel-level power conversion and monitoring', 'No single point of failure for the whole system', 'Designed for rapid-shutdown safety requirements', 'Pairs with Enphase IQ Batteries for backup'],
      tiles: [['25 years', 'Limited warranty', 'Enphase IQ8 microinverters carry a 25-year limited warranty from Enphase.'], ['Every panel', 'Monitoring', 'See your whole system and each panel in the Enphase App.']],
      foot: 'Source: enphase.com. See Enphase’s limited warranty for complete coverage and restrictions.' },
    mfg: { brand: 'Enphase', title: 'Enphase 25-year limited warranty', body: 'Your IQ8 microinverters are covered by Enphase’s 25-year limited warranty.', bullets: [] },
    warr: [['Enphase IQ8 microinverters', '25 years']] },
  { key: 'mitsubishi', match: 'Mitsubishi', div: 'hvac', brand: 'Mitsubishi Electric', name: 'Hyper-Heat heat pumps', kind: 'Heat pump', logo: 'img/proposal/logo-mitsubishi.png', photo: 'img/proposal/hvac-outdoor-winter.jpg',
    desc: 'Ductless and ducted heat pumps from Mitsubishi Electric that heat and cool your home room by room, with inverter-driven compressors that adjust their speed instead of switching on and off.',
    why: { title: 'Why Mitsubishi Electric', sub: 'Hyper-Heat (H2i®) technology', kicker: 'Hyper-Heat technology', head: 'Built for New England winters',
      body: 'Mitsubishi Electric Hyper-Heat (H2i®) outdoor units are designed to keep heating your home on the coldest days, while the same system cools in summer.',
      bullets: ['Hyper-Heat models are designed to heat in outdoor temperatures as low as -13°F', 'Inverter-driven compressors run quietly and efficiently', 'Each room can have its own temperature', 'One system for heating and cooling'],
      tiles: [['-13°F', 'Cold-climate heating', 'Hyper-Heat outdoor units are designed to operate in temperatures down to -13°F.'], ['Room by room', 'Zoned comfort', 'Each indoor unit has its own controls and setpoint.']],
      foot: 'Performance varies by model, installation and conditions. Source: mitsubishicomfort.com. See Mitsubishi Electric’s limited warranty for coverage and registration requirements.' } },
  { key: 'midea', match: 'Midea', div: 'hvac', brand: 'Midea', name: 'ductless heat pumps', kind: 'Heat pump', logo: 'img/proposal/logo-midea.png', photo: 'img/proposal/hvac-outdoor-winter.jpg',
    desc: 'Ductless heat pumps from Midea that heat and cool your home room by room, with inverter compressors that adjust their speed to hold a steady temperature.',
    why: { title: 'Why Midea', sub: 'Inverter heat pumps', kicker: 'Inverter heat pump technology', head: 'Efficient comfort in every season',
      body: 'Midea heat pumps use variable-speed inverter compressors, so they heat in winter and cool in summer with one quiet, efficient system.',
      bullets: ['Inverter compressors adjust speed instead of switching on and off', 'Cold-climate models available for New England winters', 'Each room can have its own temperature', 'One system for heating and cooling'],
      tiles: [['Inverter', 'Variable speed', 'The compressor ramps up and down to match what each room needs.'], ['Room by room', 'Zoned comfort', 'Each indoor unit has its own controls and setpoint.']],
      foot: 'Performance varies by model, installation and conditions. Source: midea.com. See Midea’s limited warranty for coverage and registration requirements.' } },
  { key: 'fujitsu', match: 'Fujitsu', div: 'hvac', brand: 'Fujitsu General', name: 'AIRSTAGE heat pumps', kind: 'Heat pump', logo: 'img/proposal/logo-fujitsu.png', photo: 'img/proposal/hvac-outdoor-winter.jpg',
    desc: 'Ductless and ducted heat pumps from Fujitsu General that heat and cool your home room by room, with inverter compressors and cold-climate models built for New England.',
    why: { title: 'Why Fujitsu General', sub: 'Inverter heat pumps', kicker: 'Inverter heat pump technology', head: 'Quiet, efficient heating and cooling',
      body: 'Fujitsu General heat pumps use inverter-driven compressors, and their cold-climate models are designed to keep heating through New England winters while the same system cools in summer.',
      bullets: ['Cold-climate models designed for low outdoor temperatures', 'Inverter-driven compressors run quietly and efficiently', 'Each room can have its own temperature', 'One system for heating and cooling'],
      tiles: [['Cold climate', 'Winter heating', 'Cold-climate outdoor units are designed for New England winters.'], ['Room by room', 'Zoned comfort', 'Each indoor unit has its own controls and setpoint.']],
      foot: 'Performance varies by model, installation and conditions. Source: fujitsugeneral.com. See Fujitsu General’s limited warranty for coverage and registration requirements.' } },
];
const BRAND_LOGOS = [[/Enphase/i, 'img/proposal/logo-enphase.png'], [/Mitsubishi/i, 'img/proposal/logo-mitsubishi.png'], [/Midea/i, 'img/proposal/logo-midea.png'], [/Fujitsu/i, 'img/proposal/logo-fujitsu.png'], [/GAF|Timberline/i, 'img/proposal/logo-gaf.png']];
const brandLogo = name => { const t = String(name || ''); const L = libAll().find(x => x.logo && x.match && t.toLowerCase().includes(String(x.match).toLowerCase())); if (L) return phAbs(L.logo); const m = BRAND_LOGOS.find(([re]) => re.test(t)); return m ? phAbs(m[1]) : ''; };
const ROOF_LAYERS = m => [['Tear-off', 'Old shingles and underlayment removed to the deck and hauled away'], ['Deck check', 'Deck inspected; any rotted wood replaced at your agreement’s unit prices'], ['Leak barrier', 'Ice & water barrier along the eaves and in the valleys'], ['Underlayment', 'Synthetic roof deck protection over the rest of the roof'], ['Starter strip', 'Starter shingles at the eaves and rakes for a sealed first course'], ['Shingles', `${m}, nailed to the manufacturer’s instructions`], ['Ridge & flashing', 'Ridge cap shingles, new drip edge, step and headwall flashing']];
const INCL = {
  roofing: [['Measure & plan', ['Roof measurement report for every plane, pitch and edge', 'Material ordered to your roof, with cutting waste', 'Start date scheduled around the weather']], ['Permits & protection', ['Building permit pulled and inspection scheduled', 'Tarps over landscaping, walkways and siding', 'Dumpster placed and hauled away', 'Cleanup at the end of every work day']], ['Tear-off & deck', ['Existing roofing removed down to the deck', 'Deck inspected before anything new goes on', 'Rotted decking replaced only with your OK', 'Ice & water barrier at the eaves and valleys']], ['Your new roof', ['Shingles, starter strip and ridge cap', 'New drip edge, step and headwall flashing', 'Installed to the manufacturer’s instructions']], ['Cleanup & handoff', ['Magnetic nail sweep of the yard and driveway', 'Final walkthrough with you', 'Warranty documents for your records']], ['After the job', ['{company} workmanship warranty', 'One point of contact, and a local team that answers', 'Manufacturer warranty claims coordinated by {company}', 'Ready for solar when you are']]],
  solar: [['Design & engineering', ['Site survey of your roof, electrical panel and shading', 'Custom panel layout and production estimate', 'Structural and electrical engineering']], ['Permits & utility', ['Building and electrical permits', 'Utility interconnection application', 'Inspections scheduled and attended']], ['Installation', ['Panels, racking and roof flashing', 'Microinverters and wiring', 'Electrical connection by licensed electricians']], ['Turn-on', ['Utility approval and permission to operate', 'Monitoring app set up with you', 'Final walkthrough']], ['Incentives', ['Incentive and rebate paperwork guidance', 'Production documentation for your records']], ['After the job', ['{company} workmanship warranty', 'Manufacturer warranty claims coordinated by {company}', 'A local team that answers']]],
  hvac: [['Design', ['Heat-loss based sizing for each room', 'Indoor unit placement planned with you', 'Outdoor unit location and electrical plan']], ['Installation', ['Indoor and outdoor units mounted', 'Line sets, line-hide covers and condensate drains', 'Electrical connection and disconnects']], ['Start-up', ['System charged, tested and commissioned', 'Controls set up and explained', 'Final walkthrough']], ['Permits & rebates', ['Permits and inspections', 'Mass Save rebate paperwork handled for you']], ['After the job', ['{company} workmanship warranty', 'Manufacturer warranty registration', 'A local team that answers']]],
};
const NOT_INCL = { roofing: 'Not included unless listed in your quote: replacement of rotted decking beyond any listed add-ons (billed at the unit prices in your agreement), gutters, siding, skylights, chimney rebuilding or masonry, and attic ventilation changes. If we find any of these are needed, we explain them and propose a written Change Order before work begins.', solar: 'Not included unless listed in your quote: main panel upgrades, roof repairs, tree removal and trenching. If any are needed, we explain them and propose a written Change Order before work begins.', hvac: 'Not included unless listed in your quote: electrical panel upgrades, removal of existing heating equipment, ductwork modifications and drywall or paint repairs. If any are needed, we explain them and propose a written Change Order before work begins.' };
const STEPS2 = { solar: [['Sign & schedule', 'E-sign your agreement; your deposit holds your price.'], ['Site survey & design', 'We confirm your roof, electrical and shading and finalize the design.'], ['Permits & utility', 'We file permits and your utility interconnection.'], ['Install', 'Our crews install your system, usually in one to two days.'], ['Turn on & save', 'After inspection and utility approval, your system goes live.']], roofing: [['Sign & schedule', 'E-sign your agreement; your deposit holds the date and price.'], ['Permit & materials', 'We pull the permit and order your shingles.'], ['Install', 'Tear-off, deck check and your new roof, weather permitting.'], ['Walkthrough', 'Nail sweep, final walkthrough and your warranty documents.']], hvac: [['Sign & schedule', 'E-sign your agreement; your deposit holds the date and price.'], ['Home visit', 'We confirm the placement of every unit with you.'], ['Install', 'Indoor and outdoor units installed, usually in one to three days.'], ['Start-up & rebates', 'We commission the system and file your Mass Save rebate.']] };
const lines2 = t => String(t || '').split('\n').map(l => l.split('|').map(x => x.trim())).filter(r => r[0]);
const brandTheme = () => ({ ...THEME_DEF, ...((db.settings.pricing || {}).theme || {}) });
const coProfile = () => ({ ...CO_DEF, ...((db.settings.pricing || {}).profile || {}) });
const libAll = () => { const o = (db.settings.pricing || {}).lib || {}, custom = Array.isArray(o._custom) ? o._custom : []; return [...LIB_DEF.map(x => ({ ...x, ...(o[x.key] || {}) })), ...custom]; };
const libFind = (div, text) => { const t = String(text || '').toLowerCase(); return libAll().find(x => x.match && (!x.div || x.div === div) && t.includes(String(x.match).toLowerCase())) || null; };
const fillCo = (v, co) => typeof v === 'string' ? v.replace(/\{company\}/g, co) : Array.isArray(v) ? v.map(x => fillCo(x, co)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillCo(x, co)])) : v;
function propV2(q, c, pub) {
  const P = c.P, coName = db.settings.company || 'Our company', C = coProfile(), T = brandTheme();
  pub.theme = { ...T, logo: phAbs(T.logo) };
  pub.co = fillCo({ headline: C.headline, place: C.place, intro: C.intro, stats: lines2(C.stats), creds: C.creds, lic: C.lic, photo: phAbs(C.photo), photoCap: C.photoCap, reviews: lines2(C.reviews) }, coName);
  const rn = repName(); pub.rep = { name: rn, email: cloud.on && cloud.user ? cloud.user.email : '', phone: ((db.techs.find(t => t.id === cloud.techId) || {}).phone) || '' };
  const work = d => { const y = { roofing: C.workRoofing, solar: C.workSolar, hvac: C.workHvac }[d]; return { years: y || '', title: 'If our installation fails, we fix it', body: y ? `Every ${d === 'roofing' ? 'roof' : d === 'solar' ? 'system' : 'system'} we install is backed by a ${y}-year workmanship warranty from the date of completion. It covers defects in the installation, on top of the manufacturer’s warranty on the materials.` : 'Your installation is backed by our workmanship warranty, as set out in your agreement, on top of the manufacturer’s warranty on the materials.', bullets: [...(y ? [`${y} years from completion`] : []), 'Covers installation defects', 'One local team to call, no runaround', 'Manufacturer claims coordinated by ' + coName], fine: 'Workmanship warranty terms are set out in your agreement. It doesn’t cover damage from storms, hail, falling objects, foot traffic, alterations by others or lack of maintenance. Manufacturer warranties cover manufacturing defects and are governed by the manufacturer’s written warranty.' }; };
  const prodOf = (L, fb) => L ? { brand: L.brand, name: L.name, kind: L.kind, logo: phAbs(L.logo), photo: phAbs(L.photo), desc: L.desc } : fb;
  let hero = '';
  for (const s of pub.services) {
    const sv = c.sv.find(x => x.div === s.div) || {};
    s.work = fillCo(work(s.div), coName); s.incl = fillCo(INCL[s.div], coName); s.notIncl = NOT_INCL[s.div];
    if (s.div === 'roofing') {
      const L = libFind('roofing', sv.mat[0]), pr = prodOf(L, { brand: '', name: sv.mat[0], kind: 'Shingle', desc: '' });
      s.noun = 'roof'; s.pageTitle = 'Your new roof'; s.coverKick = 'Roof replacement'; s.product = pr;
      s.glance = [['Your roof', pr.brand || 'New roof', pr.brand ? pr.name : pr.name], ['Roof area', `${sv.sq} sq`, 'full replacement'], ['Your price', money(s.price), 'installed']];
      s.stats = [['Roof area', `${sv.sq} squares`, 'measured from your roof report'], ['Material ordered', `${sv.adj} squares`, 'includes cutting waste'], ['Scope', 'Full replacement', 'tear-off to the deck']];
      s.layersTitle = 'Your roof system, layer by layer'; s.layers = ROOF_LAYERS([pr.brand, pr.name].filter(Boolean).join(' ')); s.layersNote = 'Squares come from your roof measurement report; final measurements are confirmed before work begins.';
      s.lines = s.lines.map((l, i) => i ? l : [`Roof replacement · ${[pr.brand, pr.name].filter(Boolean).join(' ')}`, l[1], `${sv.sq} squares of roof area`]);
      if (L) { s.why = L.why; s.mfg = L.mfg; s.warr = [...(L.warr || [])]; }
      s.warr = [...(s.warr || []), [`${coName} workmanship`, C.workRoofing ? `${C.workRoofing} years` : 'Per agreement']];
      hero = hero || (L && L.cover ? phAbs(L.cover) : '') || pr.photo || phGet(P, 'hero.roofing');
    }
    if (s.div === 'solar') {
      const L = libFind('solar', P.solar.inverter), panel = libFind('solar', q.solar.panelModel || P.solar.panelModel);
      s.noun = 'solar system'; s.pageTitle = s.title.replace(/^\w/, ch => ch.toUpperCase()); s.coverKick = 'Solar energy system';
      s.product = prodOf(panel || L, { brand: '', name: q.solar.panelModel || P.solar.panelModel, kind: 'Solar panels', desc: `${num(q.solar.panels)} high-efficiency panels with ${P.solar.inverter}.` });
      s.glance = [['Your system', `${kw(sv.W)} kW`, `${num(q.solar.panels)} panels`], ['Est. production', `${Math.round(sv.prod).toLocaleString('en-US')} kWh`, 'per year'], ['Your price', money(s.price), 'installed']];
      s.stats = s.specs.map(([l, v]) => [l, v]);
      s.layersTitle = 'Your system, piece by piece'; s.layers = [['Solar panels', `${num(q.solar.panels)} × ${q.solar.panelModel || P.solar.panelModel}`], ['Racking & flashing', 'Rails and flashed roof attachments that keep your roof watertight'], ['Inverters', P.solar.inverter], ...(num(q.solar.batteries) ? [['Battery backup', `${num(q.solar.batteries)} × ${P.solar.battery}`]] : []), ['Monitoring', 'Production monitoring app on your phone'], ['Utility connection', 'Interconnection and net metering with your utility']];
      s.lines = s.lines.map((l, i) => i ? l : [l[0], l[1], `${num(q.solar.panels)} panels · ${P.solar.inverter}`]);
      if (L) { s.why = L.why; s.mfg = L.mfg; s.warr = [...(L.warr || [])]; }
      s.warr = [...(s.warr || []), [`${coName} workmanship`, C.workSolar ? `${C.workSolar} years` : 'Per agreement']];
      hero = hero || phGet(P, 'hero.solar');
    }
    if (s.div === 'hvac') {
      const L = libFind('hvac', q.hvac.brand);
      s.noun = 'heat pump system'; s.pageTitle = s.title; s.coverKick = 'Heat pump system';
      s.product = prodOf(L, { brand: q.hvac.brand, name: 'heat pump system', kind: 'Heat pump', desc: s.headline });
      if (L && !s.product.photo) s.product.photo = phGet(P, `hvac.${q.hvac.brand}.hero`);
      s.glance = [['Your system', q.hvac.brand, `${sv.heads} indoor · ${sv.conds} outdoor`], ['Capacity', `${sv.tons.toFixed(1)} tons`, `${sv.heads} room${sv.heads === 1 ? '' : 's'}`], ['Your price', money(s.price), s.rebate ? `before ${money(s.rebate.amount)} rebate` : 'installed']];
      s.stats = [['Indoor units', String(sv.heads), 'one per zone'], ['Outdoor units', String(sv.conds), q.hvac.hyper ? 'cold-climate' : ''], ['Capacity', `${sv.tons.toFixed(1)} tons`, `${(sv.btu / 1000).toFixed(0)}K BTU`]];
      s.layersTitle = 'Your rooms'; s.layers = sv.rows.map(r => [r.room || HV_TYPE[r.type], `${(r.unit.btu / 1000).toFixed(0)}K BTU ${HV_TYPE[r.type].toLowerCase()} · ${q.hvac.brand} ${r.unit.m}`]);
      if (L) { s.why = L.why; s.mfg = L.mfg; s.warr = [...(L.warr || [])]; }
      s.warr = [...(s.warr || []), [`${q.hvac.brand} parts & compressor`, 'Per manufacturer'], [`${coName} workmanship`, C.workHvac ? `${C.workHvac} years` : 'Per agreement']];
      hero = hero || phGet(P, `hvac.${q.hvac.brand}.hero`) || phGet(P, 'hero.hvac');
    }
  }
  if (pub.services.length === 1 || !pub.hero) pub.hero = hero || pub.hero;
  else if (pub.services[0].div === 'roofing') pub.hero = hero;
  { const d0 = pub.services[0] && pub.services[0].div, k = d0 === 'solar' ? 'photoSolar' : d0 === 'hvac' ? 'photoHvac' : '';
    if (k && phAbs(C[k])) { pub.co.photo = phAbs(C[k]); pub.co.photoCap = fillCo(C[k + 'Cap'] || '', coName); } }
  pub.equipment = (pub.equipment || []).filter(x => x.div !== 'roofing').map(x => ({ ...x, logo: x.logo || brandLogo(x.name) }));
  pub.steps = pub.services.length === 1 ? STEPS2[pub.services[0].div] : [['Sign & schedule', 'E-sign your agreement; your deposit holds your dates and price.'], ['Site visit', 'We confirm measurements and placement for every part of the project.'], ['Permits & materials', 'We pull permits and order your materials.'], ['Install', 'One team installs each part of your project in the right order.'], ['Walkthrough', 'Final walkthrough, warranty documents and turn-on.']];
  pub.payNote = pub.deposit ? 'Pay the deposit by card or ACH when you sign; the balance is due when the job is complete. Financing is subject to credit approval.' : '';
  return pub;
}
const _qbPubV2 = qbPub;
qbPub = (q, c) => { const pub = _qbPubV2(q, c); try { propV2(q, c, pub); } catch (e) { console.warn('proposal v2', e); } return pub; };

// ⚙ Pricing → marca, perfil de empresa y biblioteca de productos.
const prGetPath = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
function prSetPath(p, v) { const s = prStore(), ks = p.split('.'); let o = s; ks.slice(0, -1).forEach(k => { o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}; o = o[k]; }); o[ks[ks.length - 1]] = v; }
const upBtn = path => `<label class="btn sm">⇧ Upload<input type="file" accept="image/jpeg,image/png,image/webp" hidden data-up="${esc(path)}"></label>`;
const pf = (path, label, val, type = 'text', full = false) => type === 'area' ? `<label class="f full">${label}<textarea class="inp" rows="4" data-act-input="propSet" data-p="${esc(path)}">${esc(val || '')}</textarea></label>` : `<label class="f ${full ? 'full' : ''}">${label}<input class="inp" ${type === 'color' ? 'type="color"' : ''} data-act-input="propSet" data-p="${esc(path)}" value="${esc(val || '')}"></label>`;
const imgField = (path, label, val) => `<div class="qb-ph" style="grid-column:1/-1"><div class="th">${phAbs(val) ? `<img src="${esc(phAbs(val))}" alt="">` : '<span>None</span>'}</div><div class="bd"><b>${label}</b><input class="inp sm" data-act-input="propSet" data-p="${esc(path)}" value="${esc(val || '')}" placeholder="Image URL (https://…)"><div class="row">${upBtn(path)}</div></div></div>`;
const _qbPricingV2 = qbPricing;
qbPricing = () => { const T = brandTheme(), C = coProfile(), L = libAll();
  return `<div class="card mb"><div class="card-h"><h3>Proposal branding</h3><button class="btn sm" data-act="pvPreview">👁 Preview a sample proposal</button></div><div class="card-b"><p class="small muted" style="margin-top:0">Logo and colors on every proposal. Each account can use its own brand; leave the logo empty to use the ${esc(THEME_DEF.name)} wordmark.</p><div class="qb-grid">
    ${pf('theme.name', 'Brand name (wordmark)', T.name)}${pf('theme.accent', 'Accent color', T.accent, 'color')}${pf('theme.dark', 'Dark color', T.dark, 'color')}${pf('theme.highlight', 'Highlight color', T.highlight, 'color')}${imgField('theme.logo', 'Logo (PNG with transparent background)', T.logo)}</div></div></div>
  <div class="card mb"><div class="card-h"><h3>Company profile (“Why us” page)</h3></div><div class="card-b"><p class="small muted" style="margin-top:0">Use {company} for your company name. Stats: one per line as <code>LABEL | value | detail</code>. Reviews: <code>quote | name | town | tag</code>.</p><div class="qb-grid">
    ${pf('profile.headline', 'Headline', C.headline)}${pf('profile.place', 'Location line', C.place)}${pf('profile.intro', 'Intro paragraph', C.intro, 'area')}${pf('profile.stats', 'Stats (up to 4)', C.stats, 'area')}${pf('profile.creds', 'Credentials', C.creds, 'text', true)}${pf('profile.lic', 'Licenses line', C.lic, 'text', true)}${imgField('profile.photo', 'Job photo — roofing', C.photo)}${pf('profile.photoCap', 'Photo caption — roofing', C.photoCap, 'text', true)}${imgField('profile.photoSolar', 'Job photo — solar', C.photoSolar)}${pf('profile.photoSolarCap', 'Photo caption — solar', C.photoSolarCap, 'text', true)}${imgField('profile.photoHvac', 'Job photo — HVAC', C.photoHvac)}${pf('profile.photoHvacCap', 'Photo caption — HVAC', C.photoHvacCap, 'text', true)}${pf('profile.reviews', 'Reviews', C.reviews, 'area')}
    ${pf('profile.workRoofing', 'Workmanship warranty — roofing (years)', C.workRoofing)}${pf('profile.workSolar', 'Workmanship warranty — solar (years)', C.workSolar)}${pf('profile.workHvac', 'Workmanship warranty — HVAC (years)', C.workHvac)}</div></div></div>
  <div class="card mb"><div class="card-h"><h3>Product library</h3></div><div class="card-b"><p class="small muted" style="margin-top:0">Real product photos and brand logos for the materials you sell. A product is used when its “match” text appears in the roofing material, panel/inverter model or HVAC brand. Upload official photos from each manufacturer’s dealer marketing kit.</p>
    ${L.map((x, i) => { const base = x.custom ? `lib._custom.${i - LIB_DEF.length}` : `lib.${x.key}`; return `<details class="mt"><summary class="b">${esc([x.brand, x.name].filter(Boolean).join(' ') || x.match)} <span class="small muted">· ${esc(DIV[x.div] ? DIV[x.div].name : 'Any')} · matches “${esc(x.match)}”</span></summary><div class="qb-grid mt">
      ${pf(base + '.match', 'Match text', x.match)}${pf(base + '.brand', 'Brand', x.brand)}${pf(base + '.name', 'Product name', x.name)}${pf(base + '.kind', 'Type label', x.kind)}${pf(base + '.desc', 'Description', x.desc, 'area')}${imgField(base + '.logo', 'Brand logo', x.logo)}${imgField(base + '.photo', 'Product photo (shown large)', x.photo)}</div></details>`; }).join('')}
    <div class="row mt"><button class="btn sm" data-act="libAdd" data-d="hvac">＋ HVAC brand</button><button class="btn sm" data-act="libAdd" data-d="roofing">＋ Roofing material</button><button class="btn sm" data-act="libAdd" data-d="solar">＋ Solar product</button></div></div></div>` + _qbPricingV2(); };
Object.assign(INPUT, { propSet: el => { const p = el.dataset.p; if (/^lib\._custom\./.test(p)) { const s = prStore(); s.lib = s.lib || {}; s.lib._custom = s.lib._custom || []; const [, , i, f] = p.split('.'); s.lib._custom[+i] = { ...s.lib._custom[+i], [f]: el.value }; } else prSetPath(p, el.value); runLog('settings', `Proposal ${p} updated (${me()})`); save(); toast('Saved'); if (el.tagName !== 'TEXTAREA' && /logo|photo/.test(p)) render(); } });
Object.assign(ACT, {
  libAdd: el => { const s = prStore(); s.lib = s.lib || {}; s.lib._custom = s.lib._custom || []; s.lib._custom.push({ key: 'c' + uid(), custom: true, div: el.dataset.d, match: el.dataset.d === 'hvac' ? 'Midea' : '', brand: '', name: '', kind: el.dataset.d === 'hvac' ? 'Heat pump' : el.dataset.d === 'roofing' ? 'Shingle' : 'Solar panel', logo: '', photo: '', desc: '' }); save(); render(); },
  pvPreview: () => { const qq = { ...qbNew(), svc: { solar: false, roofing: true, hvac: false }, roofing: { sq: 20, waste: 10, mat: 0, pps: '', adders: {} } }, cc = qbCalc(qq); const pub = qbPub(qq, cc); modal({ title: 'Sample proposal', wide: true, body: `<div class="qb-doc">${window.NexisProposal.html(pub, { company: { name: db.settings.company, phone: db.settings.phone, email: db.settings.email }, customer: { name: 'Sample Customer', address: '12 Main Street', city: 'Boston, MA', zip: '02124' }, number: 'E-SAMPLE', date: iso(new Date()), validUntil: ymd(addDays(new Date(), 15)) })}</div>`, foot: '<button class="btn" data-dismiss>Close</button>' }); },
});
document.addEventListener('change', async e => {
  const inp = e.target.closest && e.target.closest('[data-up]'); if (!inp || !inp.files || !inp.files[0]) return;
  const path = inp.dataset.up, f = inp.files[0]; inp.value = '';
  if (!cloud.on) { toast('Sign in to upload images'); return; }
  if (!/^image\//.test(f.type)) { toast('Choose an image file (PNG or JPG)'); return; }
  if (f.size > 15e6) { toast('Image is too large (max 15 MB)'); return; }
  const btn = inp.closest('label'); if (btn) btn.firstChild.textContent = 'Uploading…';
  try {
    const png = f.type === 'image/png' && /logo/.test(path), blob = png ? f : await phResize(f), ext = png ? 'png' : 'jpg';
    const key = cpath(`proposal/${path.replace(/[^\w.-]/g, '_')}-${Date.now()}.${ext}`);
    const { error } = await cloud.sb.storage.from('opsboss-brand').upload(key, blob, { contentType: png ? 'image/png' : 'image/jpeg', upsert: false }); if (error) throw error;
    const url = cloud.sb.storage.from('opsboss-brand').getPublicUrl(key).data.publicUrl;
    if (path === 'company.logo') { db.settings.logo = url; const ps = prStore(); ps.brand = { ...(ps.brand || {}), logo: url }; runLog('settings', `Company logo updated (${me()})`); save(); render(); toast('Logo uploaded ✓'); return; }
    const fake = { dataset: { p: path }, value: url, tagName: 'INPUT' }; INPUT.propSet(fake); toast('Image uploaded');
  } catch (err) { toast('Upload failed: ' + (err.message || err)); if (btn) btn.firstChild.textContent = '⇧ Upload'; }
});

/* ───────────── Empresas (multi-empresa) ───────────── */
// Llaves de Stripe y HubSpot de esta empresa: se guardan en el servidor y nunca se vuelven a mostrar (solo los últimos 4 caracteres).
async function keysLoad() {
  const box = $('#keysBox'); if (!box) return;
  const { data: k, error } = await cloud.sb.rpc('opsboss_keys_status');
  if (!$('#keysBox')) return;
  if (error || !k) { box.innerHTML = `<div class="auth-msg bad">${esc(error ? error.message : 'Keys are not available yet')}</div>`; return; }
  const hint = v => v ? `<span class="pill ok">saved ${esc(v)}</span>` : '<span class="pill">not set</span>';
  const row = (kind, field, label, ph, v) => `<div class="list-item" style="flex-wrap:wrap"><div style="flex:1;min-width:180px"><div class="b small">${label} ${hint(v)}</div><input class="inp mt" type="password" autocomplete="off" id="key_${kind}_${field}" placeholder="${v ? 'Paste a new value to replace it' : ph}"></div><div class="row"><button class="btn sm primary" data-act="keySave" data-kind="${kind}" data-field="${field}">Save</button>${v ? `<button class="btn sm ghost danger" data-act="keyDel" data-kind="${kind}" data-field="${field}">Remove</button>` : ''}</div></div>`;
  const wh = `${CFG.url}/functions/v1/opsboss-stripe-webhook?c=${k.company}`;
  box.innerHTML = `<p class="small muted" style="margin-top:0">Each company connects its own accounts. Keys are write-only: they’re stored on the server and never shown again.${k.home ? ' If a key is not set here, the keys saved in Supabase secrets are used.' : ''}</p>
    <div class="b mt">Stripe (online payments)</div>
    ${row('stripe', 'secretKey', 'Secret key', 'sk_live_… or rk_live_…', k.stripe && k.stripe.secretKey)}
    ${row('stripe', 'webhookSecret', 'Webhook signing secret', 'whsec_…', k.stripe && k.stripe.webhookSecret)}
    <label class="f mt">Webhook URL — in Stripe → Developers → Webhooks, add this endpoint with the events <code>checkout.session.completed</code> and <code>checkout.session.async_payment_succeeded</code><input class="inp" readonly onclick="this.select()" value="${esc(wh)}"></label>
    <div class="b mt">HubSpot (import deals)</div>
    ${row('hubspot', 'token', 'Private app token', 'pat-…', k.hubspot && k.hubspot.token)}
    <p class="small muted">HighLevel, QuickBooks and Google Calendar are connected in their own cards on this page.</p>`;
}
async function keyWrite(kind, field, value) {
  const { error } = await cloud.sb.rpc('opsboss_keys_save', { p_kind: kind, p_field: field, p_value: value });
  if (error) { toast(error.message); return false; }
  runLog('settings', `${kind} ${field} ${value ? 'saved' : 'removed'} (${me()})`); keysLoad(); return true;
}
Object.assign(ACT, {
  keySave: async el => { const i = $(`#key_${el.dataset.kind}_${el.dataset.field}`), v = (i && i.value || '').trim(); if (!v) { toast('Paste the key first'); return; } if (await keyWrite(el.dataset.kind, el.dataset.field, v)) toast('Key saved ✓'); },
  keyDel: el => confirmDlg('Remove this key? The integration stops working until a new key is saved.', async () => { if (await keyWrite(el.dataset.kind, el.dataset.field, '')) toast('Key removed'); }),
  coLogoDel: () => confirmDlg('Remove the company logo?', () => { const ps = prStore(); if (ps.brand && ps.brand.logo === db.settings.logo) ps.brand.logo = ''; db.settings.logo = ''; }),
});

/* ───────────── Planes y cobro ───────────── */
// [clave, nombre, usuarios incluidos, $/mes, $/usuario extra/mes, consultas de IA/mes] — igual que la base de datos y opsboss-billing.
const PLAN_LIST = [['starter', 'Starter', 3, 99, 25, 50], ['pro', 'Pro', 10, 249, 20, 200], ['business', 'Business', 25, 499, 15, 600]];
const PLAN_STATUS = { trialing: ['Free trial', 'warn'], active: ['Active', 'ok'], past_due: ['Payment failed', 'bad'], canceled: ['Canceled', 'bad'], free: ['Billed by Tasquill', 'ok'] };
const daysLeft = d => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 864e5));
const planMoney = n => '$' + Math.round(n).toLocaleString();
function billingBanner() {
  const b = cloud.billing, v = $('#view');
  if (!cloud.on || !b || !cloud.company || cloud.company.home || !v || $('#billBanner')) return;
  const adm = canAdmin(), own = cloud.role === 'owner';
  let cls = '', msg = '', btn = 'Choose a plan';
  if (b.writable === false) { cls = 'bad'; msg = `<b>Your Tasquill account is read-only.</b> Your data is safe — ${own ? 'choose a plan to keep working.' : 'ask the owner to choose a plan.'}`; }
  else if (b.status === 'past_due' && adm) { cls = 'bad'; btn = 'Update payment'; msg = `<b>Payment failed.</b> Update the card${b.graceUntil ? ` within ${daysLeft(b.graceUntil)} day${daysLeft(b.graceUntil) === 1 ? '' : 's'}` : ''} or the account becomes read-only. No data is deleted.`; }
  else if (b.status === 'canceled' && b.graceUntil && adm) { cls = 'bad'; msg = `<b>Your plan was canceled.</b> The account becomes read-only in ${daysLeft(b.graceUntil)} day${daysLeft(b.graceUntil) === 1 ? '' : 's'}.`; }
  else if (b.status === 'trialing' && b.trialEndsAt && adm) { const d = daysLeft(b.trialEndsAt); cls = d <= 3 ? 'warn' : 'info'; msg = `<b>Free trial:</b> ${d} day${d === 1 ? '' : 's'} left · ${b.used} of ${b.included} users.`; }
  if (!msg) return;
  const link = adm && !/^#\/settings/.test(location.hash) ? `<a class="btn sm ${cls === 'bad' ? 'primary' : ''}" href="#/settings">${btn}</a>` : '';
  v.insertAdjacentHTML('afterbegin', `<div class="auth-msg ${cls} mb row" id="billBanner" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><span>${msg}</span>${link}</div>`);
}
function planCard() {
  const b = cloud.billing;
  if (!cloud.on || !b || !cloud.company || cloud.company.home || !canAdmin()) return '';
  const own = cloud.role === 'owner', yr = cloud.planYear != null ? cloud.planYear : b.interval === 'year';
  const st = PLAN_STATUS[b.status] || [b.status, ''];
  const paying = b.hasSubscription && ['active', 'past_due'].includes(b.status);
  const users = `<b>${b.used}</b> of ${b.included == null ? 'unlimited' : b.included} users${b.techs ? ` · ${b.techs} field tech${b.techs === 1 ? '' : 's'} (count as ½)` : ''}${b.subs ? ` · ${b.subs} subcontractor${b.subs === 1 ? '' : 's'} (free)` : ''}`;
  const head_ = `<div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div><div class="b">${esc(b.plan === 'trial' ? 'All features during your trial (up to 10 users)' : b.planName || b.plan)}${b.plan !== 'trial' && b.plan !== 'enterprise' && b.status !== 'free' ? ` · ${b.interval === 'year' ? 'annual' : 'monthly'}` : ''} <span class="pill ${st[1]}">${st[0]}</span></div>
    <div class="small">${users}</div>
    <div class="small muted">${b.status === 'trialing' && b.trialEndsAt ? `Trial ends ${esc(String(b.trialEndsAt).slice(0, 10))} (${daysLeft(b.trialEndsAt)} days). ` : ''}${b.graceUntil && b.status !== 'active' ? `Read-only after ${esc(String(b.graceUntil).slice(0, 10))}. ` : ''}AI assistant: ${b.aiQuota == null ? 'unlimited' : b.aiQuota + ' requests / month'}.</div></div>
    ${b.hasSubscription && own ? '<button class="btn sm" data-act="planPortal">Manage billing</button>' : ''}</div>`;
  if (b.plan === 'enterprise' || b.status === 'free') return `<div class="card mb" id="planCard"><div class="card-h"><h3>💳 Plan & billing</h3></div><div class="card-b">${head_}<p class="small muted mt">Your plan is managed by Tasquill. Contact us to change it.</p></div></div>`;
  const opts = PLAN_LIST.map(([k, name, inc, base, extra, ai]) => {
    const cur = k === b.plan && paying && (b.interval === 'year') === yr, ext = Math.max(0, b.used - inc), total = (base + ext * extra) * (yr ? 10 : 1);
    return `<div class="plan-opt ${cur ? 'cur' : ''}"><div class="b">${name}</div><div class="pr">${planMoney(base * (yr ? 10 : 1))}<span class="small muted">/${yr ? 'year' : 'month'}</span></div>
      <div class="small">${inc} users included</div><div class="small muted">+${planMoney(extra * (yr ? 10 : 1))}/${yr ? 'year' : 'month'} per extra user · ${ai} AI requests/month</div>
      ${ext ? `<div class="small">With your ${b.used} users: <b>${planMoney(total)}</b>/${yr ? 'year' : 'month'}</div>` : ''}
      ${cur ? '<button class="btn sm" disabled>Current plan</button>' : own ? `<button class="btn sm ${k === 'pro' ? 'primary' : ''}" data-act="planPick" data-plan="${k}" data-name="${name}">${paying ? 'Switch' : 'Choose'} ${name}</button>` : '<span class="small muted">Only an owner can change the plan</span>'}</div>`;
  }).join('');
  return `<div class="card mb" id="planCard"><div class="card-h"><h3>💳 Plan & billing</h3><div class="seg"><button class="${yr ? '' : 'on'}" data-act="planYear" data-y="0">Monthly</button><button class="${yr ? 'on' : ''}" data-act="planYear" data-y="1">Annual · 2 months free</button></div></div><div class="card-b">
    ${head_}<div class="plan-grid mt">${opts}</div>
    <p class="small muted mt">Field techs count as half a user; subcontractors and customers are free. Extra users are added to your bill automatically and prorated. Need more than 25 users? Ask us about Enterprise. If a payment fails you have 7 days to fix it before the account becomes read-only — data is never deleted.</p></div></div>`;
}
async function billingCall(action, payload = {}) {
  const { data: { session } } = await cloud.sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/opsboss-billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session ? session.access_token : ''}` }, body: JSON.stringify({ action, ...payload }) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error(out.message || { not_configured: 'Online billing isn’t set up yet. Contact Tasquill.', forbidden: 'Only an owner can do this' }[out.error] || out.error || 'Billing request failed');
  return out;
}
async function refreshAccess() {
  try { const { data: acc } = await cloud.sb.rpc('opsboss_my_access'); if (acc) { cloud.billing = acc.billing || null; cloud.company = acc.company || cloud.company; } } catch (e) { /* ignore */ }
}
async function billingAfterTeamChange() {
  if (!cloud.on || !cloud.company || cloud.company.home) return;
  await refreshAccess();
  if (cloud.billing && cloud.billing.hasSubscription) billingCall('sync').catch(e => console.warn('billing sync', e));
  const c = $('#planCard'); if (c) c.outerHTML = planCard();
}
function planReturn() {
  const q = new URLSearchParams(location.hash.split('?')[1] || ''), r = q.get('billing'); if (!r) return;
  history.replaceState(null, '', location.pathname + location.search + '#/settings');
  if (r !== 'success') { toast('Checkout canceled — nothing was charged'); return; }
  toast('Thanks! Your plan is being activated…');
  let n = 0; const tick = async () => { await refreshAccess(); if (cloud.billing && cloud.billing.hasSubscription) { toast('Plan active ✓'); if (/^#\/settings/.test(location.hash)) render(); return; } if (++n < 6) setTimeout(tick, 2500); };
  setTimeout(tick, 1500);
}
function seatLimitModal(msg) {
  if (!/SEAT_LIMIT/.test(String(msg || ''))) return false;
  const text = String(msg).replace(/^[\s\S]*SEAT_LIMIT:\s*/, '');
  modal({ title: 'User limit reached', body: `<p>${esc(text)}</p><p class="small muted">Field techs count as half a user and subcontractors are free.</p>`,
    foot: `<button class="btn" data-dismiss>Close</button>${cloud.role === 'owner' ? '<button class="btn primary" id="slPlans">See plans</button>' : ''}`,
    onMount(bg, close) { const b = $('#slPlans', bg); if (b) b.onclick = () => { close(); if (!/^#\/settings/.test(location.hash)) location.hash = '#/settings'; setTimeout(() => { const c = $('#planCard'); if (c) c.scrollIntoView({ behavior: 'smooth' }); }, 200); }; } });
  return true;
}
Object.assign(ACT, {
  planYear: el => { cloud.planYear = el.dataset.y === '1'; const c = $('#planCard'); if (c) c.outerHTML = planCard(); },
  planPick: el => {
    const b = cloud.billing, yr = cloud.planYear != null ? cloud.planYear : b.interval === 'year', interval = yr ? 'year' : 'month';
    const go = async () => {
      el.disabled = true; const t = el.textContent; el.textContent = 'Opening…';
      try { const out = await billingCall('checkout', { plan: el.dataset.plan, interval }); if (out.url) { location.href = out.url; return; } toast(`Plan changed to ${el.dataset.name} ✓`); await refreshAccess(); render(); }
      catch (e) { toast(e.message); el.disabled = false; el.textContent = t; }
    };
    if (b.hasSubscription && ['active', 'past_due'].includes(b.status)) confirmDlg(`Switch to <b>${esc(el.dataset.name)}</b> (${yr ? 'annual' : 'monthly'})? The difference is prorated on your next invoice.`, go); else go();
  },
  planPortal: async el => { el.disabled = true; try { const out = await billingCall('portal'); location.href = out.url; } catch (e) { toast(e.message); el.disabled = false; } },
});

// Panel del super-admin de Tasquill: crear empresas, reenviar la invitación al dueño, suspender.
ROUTES.companies = () => head('Companies', 'Each company has its own data, team, settings, pipelines, workflows and integrations') + `
  <div class="card mb"><div class="card-h"><h3>New company</h3></div><div class="card-b">
    <form class="form" id="coForm" style="grid-template-columns:1fr 1fr 1fr"><label class="f">Company name<input class="inp" name="company" required minlength="2" maxlength="120" placeholder="Acme Roofing"></label><label class="f">Owner name<input class="inp" name="name" maxlength="120" placeholder="Jane Smith"></label><label class="f">Owner email<input class="inp" type="email" name="email" required placeholder="owner@company.com"></label>
    <div class="full row"><button class="btn primary" type="submit">Create company & email the owner</button></div></form>
    <p class="small muted">The owner gets an email to create a password. They start with an editable template: Solar, HVAC and Roofing pipelines, basic workflows, a starter price book and a generic contract — no data from other companies. They add their logo, team, integrations and settings themselves.</p>
  </div></div>
  <div class="card"><div class="card-h"><h3>Companies</h3></div><div class="card-b" id="coList"><span class="muted small">Loading…</span></div></div>`;
ROUTES['companies:after'] = async () => {
  const f = $('#coForm');
  if (f) f.onsubmit = async ev => {
    ev.preventDefault(); const b = f.querySelector('button'); b.disabled = true; b.textContent = 'Creating…';
    try {
      const out = await emailRaw('company', { company: f.company.value.trim(), name: f.name.value.trim(), email: f.email.value.trim().toLowerCase(), base: appBase() });
      runLog('settings', `Company created: ${f.company.value.trim()} (${me()})`);
      coInviteResult(out, f.email.value.trim()); f.reset(); ROUTES['companies:after']();
    } catch (e) { toast(e.message || String(e)); } finally { b.disabled = false; b.textContent = 'Create company & email the owner'; }
  };
  const box = $('#coList'); if (!box) return;
  const { data, error } = await cloud.sb.rpc('opsboss_admin_companies');
  if (!$('#coList')) return;
  if (error) { box.innerHTML = `<div class="auth-msg bad">${esc(error.message)}</div>`; return; }
  cloud.coList = data || [];
  const paying = cloud.coList.filter(c => !c.home && c.billing && c.billing.status === 'active' && num(c.billing.mrr) > 0), mrr = sumBy(paying, c => num(c.billing.mrr));
  const trials = cloud.coList.filter(c => c.billing && c.billing.status === 'trialing').length, late = cloud.coList.filter(c => c.billing && ['past_due', 'canceled'].includes(c.billing.status)).length;
  const kpis = `<div class="grid g4 mb">${kpi('Monthly recurring revenue', planMoney(mrr), `${paying.length} paying compan${paying.length === 1 ? 'y' : 'ies'}`)}${kpi('Annual run rate', planMoney(mrr * 12))}${kpi('On free trial', trials)}${kpi('Payment problems', late, late ? '<span class="down">past due or canceled</span>' : 'none')}</div>`;
  const billLine = b => !b ? '' : `<div class="small"><span class="pill ${(PLAN_STATUS[b.status] || [])[1] || ''}">${esc(b.planName || b.plan)} · ${esc((PLAN_STATUS[b.status] || [b.status])[0])}</span> ${b.used} / ${b.included == null ? '∞' : b.included} users${num(b.mrr) ? ` · ${planMoney(b.mrr)}/mo` : ''}${b.status === 'trialing' && b.trialEndsAt ? ` · trial ends ${esc(String(b.trialEndsAt).slice(0, 10))}` : ''}${b.graceUntil && b.status !== 'active' ? ` · read-only after ${esc(String(b.graceUntil).slice(0, 10))}` : ''}${b.writable === false ? ' · <span class="down">read-only</span>' : ''}</div>`;
  box.innerHTML = kpis + (data || []).map(c => `<div class="list-item" style="flex-wrap:wrap;align-items:flex-start"><div style="flex:1;min-width:220px"><div class="b">${esc(c.name)} ${c.home ? '<span class="pill brand">Main</span>' : ''} <span class="pill ${c.status === 'active' ? 'ok' : 'bad'}">${esc(c.status)}</span></div>
    <div class="small muted">${c.users} user${c.users === 1 ? '' : 's'} · ${num(c.records).toLocaleString()} records · since ${esc(String(c.createdAt || '').slice(0, 10))}</div>${c.home ? '<div class="small">Internal plan · unlimited users · no charge</div>' : billLine(c.billing)}
    ${(c.owners || []).length ? `<div class="small">Owner: ${c.owners.map(o => esc(o.name ? `${o.name} (${o.email})` : o.email)).join(', ')}</div>` : ''}
    ${(c.pending || []).map(p => `<div class="small">Invited: ${esc(p.email)} · ${esc(ROLE_LABEL[p.role] || p.role)}${p.expires && new Date(p.expires) < new Date() ? ' · <span class="down">link expired</span>' : ''} ${p.role === 'owner' ? `<button class="btn sm" data-act="coReinvite" data-id="${c.id}" data-email="${esc(p.email)}">Resend invite</button>` : ''}</div>`).join('')}</div>
    ${c.home ? '' : `<button class="btn sm" data-act="coPlan" data-id="${c.id}">Plan</button>`}${c.home ? '' : `<button class="btn sm ${c.status === 'active' ? 'ghost danger' : ''}" data-act="coStatus" data-id="${c.id}" data-s="${c.status === 'active' ? 'suspended' : 'active'}" data-name="${esc(c.name)}">${c.status === 'active' ? 'Suspend' : 'Reactivate'}</button>`}</div>`).join('') || '<div class="empty">No companies yet</div>';
};
// Igual que emailCall, pero devuelve el link aunque el email no se haya podido enviar.
async function emailRaw(action, payload = {}) {
  const { data: { session } } = await cloud.sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/opsboss-email`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: `Bearer ${session ? session.access_token : ''}` }, body: JSON.stringify({ action, ...payload }) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.message || { bad_email: 'Check the email address', unauthorized: 'Only a Tasquill super-admin can do this' }[out.error] || out.error || 'Request failed');
  return out;
}
const appBase = () => location.origin + location.pathname.replace(/[^/]*$/, '');
function coInviteResult(out, email) {
  if (out && out.ok) { toast(`Invitation emailed to ${email} ✓`); return; }
  modal({ title: 'Send this link to the owner', body: `<p>${out && out.error === 'not_configured' ? 'Email isn’t set up, so send this link yourself (text or email).' : 'The email could not be sent' + (out && out.message ? ': ' + esc(out.message) : '') + '. Send this link yourself.'}</p><input class="inp" readonly onclick="this.select()" value="${esc((out && out.link) || '')}"><p class="small muted">Personal link for ${esc(email)} — works once and expires in 14 days.</p>`, foot: '<button class="btn primary" data-dismiss>Done</button>' });
}
function coPlanModal(c) {
  const b = c.billing || {};
  modal({ title: `Plan — ${esc(c.name)}`, body: `<div class="form" style="grid-template-columns:1fr 1fr">
      <label class="f">Plan<select class="inp" id="cpPlan">${[['trial', 'Free trial'], ...PLAN_LIST.map(p => [p[0], p[1]]), ['enterprise', 'Enterprise']].map(([k, v]) => `<option value="${k}" ${b.plan === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="f">Billing<select class="inp" id="cpStatus">${Object.entries(PLAN_STATUS).map(([k, v]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label>
      <label class="f">User limit <span class="muted">(blank = plan default)</span><input class="inp" id="cpSeats" type="number" min="1" value="${b.plan === 'enterprise' && b.included != null ? esc(b.included) : ''}"></label>
      <label class="f">AI requests / month <span class="muted">(blank = plan default)</span><input class="inp" id="cpAi" type="number" min="0"></label>
      <label class="f">Trial: days from today <span class="muted">(blank = keep)</span><input class="inp" id="cpTrial" type="number" min="0" max="365"></label></div>
      <p class="small muted mt">Use this for Enterprise deals, companies you bill outside Stripe (“Billed by Tasquill”) or to extend a trial. Companies paying by card change their own plan in Settings; this doesn’t change their Stripe subscription.</p>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="cpSave">Save</button>',
    onMount(bg, close) { $('#cpSave', bg).onclick = async () => {
      const v = id => { const x = $(id, bg).value.trim(); return x === '' ? null : parseInt(x, 10); };
      const { error } = await cloud.sb.rpc('opsboss_admin_set_plan', { p_company: c.id, p_plan: $('#cpPlan', bg).value, p_billing: $('#cpStatus', bg).value, p_seat_limit: v('#cpSeats'), p_trial_days: v('#cpTrial'), p_ai_quota: v('#cpAi') });
      if (error) { toast(error.message); return; }
      runLog('settings', `Plan changed for ${c.name}: ${$('#cpPlan', bg).value} / ${$('#cpStatus', bg).value} (${me()})`);
      close(); toast('Plan saved ✓'); ROUTES['companies:after']();
    }; } });
}
Object.assign(ACT, {
  coPlan: el => { const c = (cloud.coList || []).find(x => x.id === el.dataset.id); if (c) coPlanModal(c); },
  coReinvite: async el => { try { const out = await emailRaw('reinvite', { companyId: el.dataset.id, email: el.dataset.email, base: appBase() }); coInviteResult(out, el.dataset.email); ROUTES['companies:after'](); } catch (e) { toast(e.message || String(e)); } },
  coStatus: el => confirmDlg(el.dataset.s === 'suspended' ? `Suspend <b>${esc(el.dataset.name)}</b>? Its users can’t sign in and its customer portal links stop working until you reactivate it. No data is deleted.` : `Reactivate <b>${esc(el.dataset.name)}</b>?`, async () => {
    const { error } = await cloud.sb.rpc('opsboss_admin_set_status', { p_company: el.dataset.id, p_status: el.dataset.s });
    toast(error ? error.message : el.dataset.s === 'suspended' ? 'Company suspended' : 'Company reactivated'); ROUTES['companies:after']();
  }),
});

/* ═════════════ Tasquill redesign · 1: icons, menu, top bar, Chats panel ═════════════ */
// Line icons (24×24, stroke = currentColor). Never emojis in the chrome.
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  pipeline: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18.5 14.8c1.7.7 2.8 2.4 3.1 5.2"/>',
  userPlus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M19 8v6M16 11h6"/>',
  file: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h5"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M3 12.5h18"/>',
  receipt: '<path d="M5 3h14v18l-2.3-1.5L14.3 21 12 19.5 9.7 21l-2.4-1.5L5 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/><path d="M9 7.5h7"/>',
  inbox: '<path d="M3 13.5 5.5 5h13l2.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19z"/><path d="M3 13.5h5l1.5 2.5h5l1.5-2.5h5"/>',
  dollar: '<path d="M12 2.5v19"/><path d="M16.5 6.5c-.8-1.3-2.4-2-4.5-2-2.6 0-4.3 1.3-4.3 3.2 0 4.5 9 2.4 9 7.1 0 2-1.9 3.4-4.7 3.4-2.3 0-4-.8-4.9-2.3"/>',
  megaphone: '<path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 16v-4M11 16V8M15 16v-6M19 16V5"/>',
  team: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20.5c.7-3.8 3.4-6 7-6s6.3 2.2 7 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  checkSquare: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12 3 3 5-6"/>',
  chat: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  chevL: '<path d="m15 6-6 6 6 6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  sms: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z"/><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5M12 17h.01"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>',
  booking: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M8.5 15l2.5 2.5 4.5-4.5"/>',
  google: '<path d="M20.5 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h4.8a4.2 4.2 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.6-3.9 2.6-6.6z"/><path d="M12 21c2.4 0 4.5-.8 5.9-2.2L15 16.6c-.8.5-1.8.9-3 .9-2.3 0-4.3-1.6-5-3.7H4v2.3A9 9 0 0 0 12 21zM7 13.8a5.4 5.4 0 0 1 0-3.5V8H4a9 9 0 0 0 0 8.1zM12 6.6c1.3 0 2.5.5 3.4 1.3L18 5.4A9 9 0 0 0 4 8l3 2.3c.7-2.1 2.7-3.7 5-3.7z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
  logout: '<path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  shield: '<path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z"/>',
  phone: '<path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5L16 14l4 1.5V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  truck: '<path d="M2.5 6h11v10h-11zM13.5 10h4l3 3v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V16"/>',
  filter: '<path d="M3.5 5h17l-6.5 8v6l-4 2v-8z"/>',
  map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z"/>',
  battery: '<rect x="2.5" y="7" width="17" height="10" rx="2"/><path d="M21.5 10.5v3M6 10v4M9.5 10v4"/>',
  plug: '<path d="M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0zM12 16.5V21"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  roof: '<path d="M2.5 12 12 4l9.5 8"/><path d="M5 10v10h14V10"/><path d="M8 14h8"/>',
  tag: '<path d="M3 12V4.5A1.5 1.5 0 0 1 4.5 3H12l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2M10 21v-3h4v3"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h8"/>',
};
const ico = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ICONS.more}</svg>`;
const hydrateIcons = (root = document) => $$('[data-ico]', root).forEach(el => { el.outerHTML = ico(el.dataset.ico); });

// Menu: two fixed groups, then collapsible areas. Each link is shown only if the role may open it.
const NAV_LABEL = { home: 'Home', schedule: 'Schedule', pipeline: 'Pipeline', customers: 'Customers', leads: 'Leads', estimates: 'Estimates', jobs: 'Jobs', invoices: 'Invoices', pricebook: 'Price book', mywork: 'My work', tasks: 'Tasks', alerts: 'Notifications', money: 'Overview', finance: 'Finance', accounting: 'Accounting (QuickBooks)', exceptions: 'Exceptions', purchasing: 'Purchasing & bills', commissions: 'Commissions', mycomm: 'My commissions', plans: 'Memberships', rebates: 'Rebates & incentives', workflows: 'Workflows', quote: 'Proposal builder', tools: 'Calculators', dashboard: 'Dashboard', boards: 'Team dashboards', reports: 'Reports', runs: 'Automation log', audit: 'Audit log', team: 'Team', field: 'Field work orders', permits: 'Permits & inspections', service: 'Service & warranties', compdocs: 'Company documents', mydocs: 'My documents', setup: 'Setup', settings: 'Settings', companies: 'Companies', platform: 'Platform' };
const NAV_ICON = { home: 'home', schedule: 'calendar', pipeline: 'pipeline', customers: 'users', leads: 'userPlus', estimates: 'file', jobs: 'briefcase', invoices: 'receipt', pricebook: 'book' };
const NAV_GROUPS = [
  { k: 'inbox', label: 'Inbox', ic: 'inbox', items: ['mywork', 'tasks', 'alerts'] },
  { k: 'money', label: 'Money', ic: 'dollar', items: ['money', 'finance', 'accounting', 'exceptions', 'purchasing', 'commissions', 'mycomm', 'plans', 'rebates'] },
  { k: 'marketing', label: 'Marketing', ic: 'megaphone', items: ['workflows', 'quote', 'tools'] },
  { k: 'reporting', label: 'Reporting', ic: 'chart', items: ['dashboard', 'boards', 'reports', 'runs', 'audit'] },
  { k: 'team', label: 'Team', ic: 'team', items: ['team', 'field', 'permits', 'service', 'compdocs', 'mydocs', 'setup', 'settings', 'platform', 'companies'] },
];
const NAV_PARENT = { deal: 'pipeline', workflow: 'workflows', pipelinesEdit: 'pipeline', sheet: 'jobs', customer: 'customers', lead: 'leads', estimate: 'estimates', job: 'jobs', invoice: 'invoices', photos: 'field', wo: 'field', ticket: 'service', duplicates: 'customers', proposal: 'quote' };
const navOK = r => (ROUTES[r] || r === 'money') && routeAllowed(r);
function navBadges() {
  let exN = 0; try { exN = isFin() ? exceptionsOpen().length : 0; } catch (e) { exN = 0; }
  const today = ymd(new Date());
  return { service: (db.tickets || []).filter(t => t.status === 'new').length, tasks: (db.tasks || []).filter(t => !t.done && t.due <= today).length, schedule: db.jobs.filter(j => j.status === 'unscheduled').length, invoices: db.invoices.filter(i => invStatus(i) === 'overdue').length, leads: db.leads.filter(l => l.stage === 'new').length, permits: db.permits.filter(p => ['todo', 'rejected'].includes(p.status)).length, exceptions: exN, money: exN, runs: (db.runs || []).filter(r => r.status === 'error').length };
}
let navOpen = null;
function renderNav() {
  const route = (location.hash.slice(2).split('?')[0] || 'home').split('/')[0], active = NAV_PARENT[route] || route, B = navBadges();
  if (!navOpen) { navOpen = {}; try { navOpen = JSON.parse(localStorage.getItem('tasquill.navOpen') || '{}') || {}; } catch (e) { navOpen = {}; } }
  const link = (r, sub) => `<a href="#/${r}" class="${active === r ? 'active' : ''}"${active === r ? ' aria-current="page"' : ''}>${sub ? '' : `<span class="ic">${ico(NAV_ICON[r] || 'more')}</span>`}<span>${NAV_LABEL[r] || (NAV_ITEMS[r] ? NAV_ITEMS[r][2] : r)}</span>${B[r] ? `<span class="badge" aria-label="${B[r]} pending">${B[r]}</span>` : ''}</a>`;
  const g1 = ['home', 'schedule', 'pipeline'].filter(navOK), g2 = ['customers', 'leads', 'estimates', 'jobs', 'invoices', 'pricebook'].filter(navOK);
  const groups = NAV_GROUPS.map(g => ({ ...g, items: g.items.filter(navOK) })).filter(g => g.items.length);
  const grp = g => { const has = g.items.includes(active), open = has || navOpen[g.k] === true || (navOpen[g.k] === undefined && !g1.length); return `<details class="nav-g${has ? ' has-active' : ''}" data-navg="${g.k}" ${open ? 'open' : ''}><summary><span class="ic">${ico(g.ic)}</span><span>${g.label}</span><span class="chev">${ico('chev')}</span></summary><div class="sub">${g.items.map(r => link(r, true)).join('')}</div></details>`; };
  $('#nav').innerHTML = g1.map(r => link(r)).join('') + (g1.length && g2.length ? '<div class="nav-sep" role="separator"></div>' : '') + g2.map(r => link(r)).join('') + (groups.length ? '<div class="nav-sep" role="separator"></div>' : '') + groups.map(grp).join('');
  $$('#nav .nav-g').forEach(d => { d.ontoggle = () => { navOpen[d.dataset.navg] = d.open; try { localStorage.setItem('tasquill.navOpen', JSON.stringify(navOpen)); } catch (e) { /* ignore */ } }; });
  $('#divFilter').innerHTML = [['all', 'All'], ...divOptions()].map(([k, v]) => `<button data-div="${k}" class="${state.div === k ? 'on' : ''}" aria-pressed="${state.div === k}">${k !== 'all' ? `<span class="div-dot d-${k}"></span> ` : ''}${v}</button>`).join('');
  const tn = $('#tasksN'); if (tn) { tn.textContent = B.tasks > 99 ? '99+' : B.tasks; tn.hidden = !B.tasks; }
  // Mobile bottom bar: Home, Schedule, Inbox, Jobs, More
  const tb = $('#tabbar'); if (tb) {
    const inboxR = ['mywork', 'tasks', 'alerts'].find(navOK), un = chatUnread();
    const tab = (r, ic, l, cnt) => r && navOK(r) ? `<a href="#/${r}" class="${active === r || (l === 'Inbox' && ['mywork', 'tasks', 'alerts', 'inbox'].includes(active)) ? 'on' : ''}">${ico(ic)}<span>${l}</span>${cnt ? `<span class="cnt">${cnt > 99 ? '99+' : cnt}</span>` : ''}</a>` : '';
    tb.innerHTML = tab('home', 'home', 'Home') + tab('schedule', 'calendar', 'Schedule') + tab(ROUTES.inbox ? 'inbox' : inboxR, 'inbox', 'Inbox', un) + tab('jobs', 'briefcase', 'Jobs') + `<button data-tab-more aria-label="More: open the full menu">${ico('menu')}<span>More</span></button>`;
  }
  const fab = $('#fab'); if (fab) fab.hidden = cloud.on && ['sub'].includes(cloud.role);
  renderChats();
}

// ── Chats panel (right): conversations from HighLevel replies, messages to send and website leads ──
const chatState = { ch: 'all', unread: false };
const chatOpenPref = () => { try { const v = localStorage.getItem('tasquill.chats'); return v === null ? null : v === '1'; } catch (e) { return null; } };
const chatAllowed = () => !cloud.on || !['sub'].includes(cloud.role);
function chatThreads() {
  const by = {}, add = (key, m) => { (by[key] = by[key] || { key, cid: m.cid || '', name: m.name, msgs: [] }).msgs.push(m); };
  (db.tasks || []).forEach(t => {
    const c = t.customerId ? byId('customers', t.customerId) : null;
    if (t.wf === 'HighLevel' && /^Reply to /.test(t.title || '')) { const nm = c ? c.name : t.title.replace(/^Reply to | \(HighLevel\)$/g, ''); add(c ? c.id : 'n:' + nm, { cid: c ? c.id : '', name: nm, ch: 'sms', inbound: true, text: t.notes || '', ts: t.createdAt, unread: !t.done, task: t.id }); }
    else if (t.type === 'message' && c) add(c.id, { cid: c.id, name: c.name, ch: t.channel === 'email' ? 'email' : 'sms', inbound: false, text: (t.done ? 'You: ' : 'Draft: ') + (t.body || ''), ts: t.doneAt || t.createdAt, unread: false, task: t.id });
  });
  (db.leads || []).forEach(l => {
    if (!/chat|web|form|book/i.test(l.source || '') || !(l.notes || l.message)) return;
    const c = l.customerId ? byId('customers', l.customerId) : null, nm = c ? c.name : (l.name || l.title || 'Website visitor');
    add(c ? c.id : 'l:' + l.id, { cid: c ? c.id : '', lead: l.id, name: nm, ch: 'web', inbound: true, text: l.message || l.notes, ts: l.createdAt, unread: l.stage === 'new' });
  });
  return Object.values(by).map(t => { t.msgs.sort((a, b) => new Date(b.ts || 0) - new Date(a.ts || 0)); t.last = t.msgs[0]; t.unread = t.msgs.filter(m => m.unread).length; return t; }).sort((a, b) => new Date(b.last.ts || 0) - new Date(a.last.ts || 0));
}
const chatUnread = () => { if (!chatAllowed()) return 0; try { return chatThreads().reduce((s, t) => s + (t.unread ? 1 : 0), 0); } catch (e) { return 0; } };
const LEAD_SOURCES = [['Lead form', 'form', /form|website|web site|portal/i], ['Website chat', 'chat', /chat/i], ['Online booking', 'booking', /book/i], ['Google', 'google', /google/i], ['Reviews', 'star', /review|yelp/i], ['API leads', 'code', /api|highlevel|hubspot|zapier/i]];
const chDate = d => { if (!d) return ''; const x = new Date(d), n = new Date(); return x.toDateString() === n.toDateString() ? x.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : x.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
function renderChats() {
  const el = $('#chats'); if (!el || !db) return;
  const allowed = chatAllowed(), wide = matchMedia('(min-width:1280px)').matches, pref = chatOpenPref();
  const btn = $('#chatsBtn'); if (btn) btn.hidden = !allowed;
  const all = allowed ? chatThreads() : [], un = all.filter(t => t.unread).length;
  const cn = $('#chatsN'); if (cn) { cn.textContent = un > 99 ? '99+' : un; cn.hidden = !un; }
  if (!allowed) { el.hidden = true; return; }
  if (!chatState.touched) el.hidden = !(wide && pref !== false);
  if (btn) btn.setAttribute('aria-expanded', el.hidden ? 'false' : 'true');
  if (el.hidden) return;
  const list = all.filter(t => (chatState.ch === 'all' || t.msgs.some(m => m.ch === chatState.ch)) && (!chatState.unread || t.unread));
  const chIco = { sms: 'sms', email: 'mail', web: 'globe' };
  const row = t => { const m = t.last, href = t.cid ? '#/customer/' + t.cid : m.lead ? '#/deal/' + m.lead : '#/tasks'; return `<a class="ch-row${t.unread ? ' unread' : ''}" href="${href}"><span class="ch-av" aria-hidden="true">${esc(initials(t.name))}</span><div class="ch-mid"><div class="ch-name">${esc(t.name)}</div><div class="ch-prev">${ico(chIco[m.ch] || 'sms')} ${esc(String(m.text || '').slice(0, 90))}</div></div><div class="ch-meta"><span>${chDate(m.ts)}</span>${t.unread ? `<span class="ch-un" aria-label="${t.unread} unread">${t.unread}</span>` : ''}</div></a>`; };
  const src = LEAD_SOURCES.map(([l, ic, re]) => [l, ic, (db.leads || []).filter(x => re.test(srcEN(x.source))).length]);
  el.innerHTML = `<div class="ch-h"><h2>Chats ${un ? `<span class="ch-badge" aria-label="${un} unread">${un}</span>` : ''}</h2><span style="flex:1"></span><button class="icon-btn" data-act="chatNew" aria-label="New message" title="New message">${ico('edit')}</button><button class="icon-btn" data-act="chatClose" aria-label="Close chats" title="Close">${ico('x')}</button></div>
    <div class="ch-quick"><button class="btn sm" data-act="chatAi">${ico('sparkle')} AI assistant</button><button class="btn sm" data-act="chatSupport">${ico('help')} Support</button></div>
    <div class="ch-filters"><select data-act-input="chatCh" aria-label="Channel">${[['all', 'All'], ['sms', 'SMS'], ['email', 'Email'], ['web', 'Web chat']].map(([k, v]) => `<option value="${k}" ${chatState.ch === k ? 'selected' : ''}>${v}</option>`).join('')}</select><label class="switch"><input type="checkbox" data-act-input="chatUnread" ${chatState.unread ? 'checked' : ''}> Unread</label></div>
    <div class="ch-list">${list.slice(0, 60).map(row).join('') || `<div class="ch-empty">${all.length ? 'No conversations match these filters.' : 'No conversations yet. Customer replies from HighLevel and messages from your website show up here.'}</div>`}</div>
    <div class="ch-src"><h3>Lead sources</h3>${src.map(([l, ic, n]) => `<a href="#/${ROUTES.leads ? 'leads' : 'pipeline'}?source=${encodeURIComponent(l)}">${ico(ic)}<span>${l}</span><b>${n}</b></a>`).join('')}</div>`;
}
function chatsToggle(force) {
  const el = $('#chats'); if (!el) return;
  const show = force === undefined ? el.hidden : force;
  chatState.touched = true; el.hidden = !show;
  if (matchMedia('(min-width:1280px)').matches) { try { localStorage.setItem('tasquill.chats', show ? '1' : '0'); } catch (e) { /* ignore */ } }
  renderChats(); if (show) { const f = $('#chats .icon-btn'); if (f) f.focus(); }
}
window.addEventListener('resize', () => { if (!chatState.touched) renderChats(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#chats').hidden && !matchMedia('(min-width:1280px)').matches && !$('.modal-bg')) chatsToggle(false); });
Object.assign(INPUT, {
  chatCh: el => { chatState.ch = el.value; renderChats(); },
  chatUnread: el => { chatState.unread = el.checked; renderChats(); },
});
Object.assign(ACT, {
  chatClose: () => chatsToggle(false),
  chatNew: () => {
    const cs = custOptions();
    modal({ title: 'New message', body: `<div class="form"><label class="f full">Customer<select class="inp" id="cmC"><option value="">Choose a customer…</option>${cs.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <label class="f">Channel<select class="inp" id="cmCh"><option value="sms">SMS</option><option value="email">Email</option></select></label><label class="f" id="cmSubjW" hidden>Subject<input class="inp" id="cmSubj"></label>
      <label class="f full">Message<textarea class="inp" id="cmT" rows="4"></textarea></label></div><p class="small muted">${ghlOn() ? 'Sent now through HighLevel.' : 'HighLevel isn’t connected, so the message is saved as a task to send.'}</p>`,
      foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="cmGo">Send</button>',
      onMount(bg, close) {
        $('#cmCh', bg).onchange = () => { $('#cmSubjW', bg).hidden = $('#cmCh', bg).value !== 'email'; };
        $('#cmGo', bg).onclick = async () => {
          const c = byId('customers', $('#cmC', bg).value), ch = $('#cmCh', bg).value, text = $('#cmT', bg).value.trim();
          if (!c || !text) { toast('Choose a customer and write a message'); return; }
          const t = { id: uid(), type: 'message', channel: ch, body: text, title: `${ch === 'email' ? 'Send email' : 'Send SMS'} to ${c.name}`, due: ymd(new Date()), assignee: cloud.techId || '', done: false, customerId: c.id, link: { kind: 'customer', id: c.id }, wf: 'Chats', createdAt: iso(new Date()) };
          if (ghlOn()) { try { $('#cmGo', bg).disabled = true; await ghlSend(c, ch === 'email' ? 'Email' : 'SMS', text, $('#cmSubj', bg).value); t.done = true; t.doneAt = iso(new Date()); } catch (er) { $('#cmGo', bg).disabled = false; toast(er.message); return; } }
          db.tasks.unshift(t); save(); close(); render(); toast(t.done ? 'Message sent' : 'Saved to Tasks');
        };
      } });
  },
  chatAi: () => {
    const js = db.jobs.filter(j => j.status !== 'cancelled').slice(0, 300);
    modal({ title: 'AI assistant', body: `<p class="small muted">The assistant works on one job at a time: it summarizes the file, reads documents and drafts customer messages for you to review.</p><label class="f">Job<select class="inp" id="aiJ">${js.map(j => `<option value="${j.id}">${esc(j.number)} · ${esc(cust(j.customerId).name)} · ${esc(j.title || '')}</option>`).join('')}</select></label>`,
      foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="aiGo" ${js.length ? '' : 'disabled'}>Open assistant</button>`,
      onMount(bg, close) { $('#aiGo', bg).onclick = () => { const j = byId('jobs', $('#aiJ', bg).value); close(); if (j) aiModal(j, 'draft'); }; } });
  },
  chatSupport: () => modal({ title: 'Support', body: `<p>Need help with Tasquill? Write to us and include what you were doing and a screenshot if you can.</p><div class="row"><a class="btn primary" href="mailto:support@tasquill.com?subject=${encodeURIComponent('Tasquill help — ' + (db.settings.company || ''))}">${ico('mail')} Email support</a></div><p class="small muted mt">Press <kbd>Ctrl K</kbd> anywhere to search customers, jobs and invoices.</p>`, foot: '<button class="btn" data-dismiss>Close</button>' }),
});

hydrateIcons();
boot();
})();
