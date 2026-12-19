const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
// Tasquill redesign: menu, Chats panel, Home, Leads (+CSV import), Job detail steps, Schedule (drag & drop, bulk, optimize), Pipeline, Customers, Price book.
// Run: serve the repo root on :8765 (python3 -m http.server 8765) then `node opsboss/tests/redesign.js`.
const ok = (c, m) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept('VIP'));
  await p.goto('http://localhost:8765/opsboss/?demo'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForFunction(() => localStorage.getItem('opsboss.v1'), null, { timeout: 30000 }); await p.waitForTimeout(800);
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(350); };
  const text = s => p.textContent(s);
  // Menu
  const nav = await p.$$eval('#nav > a', a => a.map(x => x.textContent.trim().replace(/\d+$/, '')));
  ok(nav.slice(0, 3).join(',') === 'Home,Schedule,Pipeline' && !nav.includes('Leads') && nav.includes('Price book'), 'menu groups: Home/Schedule/Pipeline then Customers…Price book (' + nav.join(', ') + ')');
  ok((await p.$$eval('#nav .nav-g summary', s => s.map(x => x.textContent.trim()))).join(',') === 'Inbox,Money,Marketing,Reporting,Team', 'collapsible groups Inbox, Money, Marketing, Reporting, Team');
  ok(!(await p.$('#nav .ic:not(:has(svg))')) && await p.$('#nav svg.ico'), 'menu uses SVG line icons');
  await p.click('#newBtn'); ok(await p.isVisible('#newMenu [data-new=invoice]'), '+ Create menu offers Customer, Lead, Estimate, Job, Invoice'); await p.click('#view');
  ok(await p.isVisible('#chats') && /Lead sources/.test(await text('#chats')) && /Website chat/.test(await text('#chats')), 'Chats panel open on wide screens with lead sources');
  await p.click('[data-act=chatClose]'); ok(!(await p.isVisible('#chats')), 'Chats panel closes'); await p.click('#chatsBtn'); ok(await p.isVisible('#chats'), 'and reopens from the top bar');
  // Home
  await go('#/home');
  const home = await text('#view');
  ok(/Hi, there/.test(home) && /Estimates awaiting approval/.test(home) && /Jobs unscheduled/.test(home) && /Invoices outstanding/.test(home) && /Service plan visits/.test(home), 'Home: greeting and the 4 cards');
  ok(/Week to date/.test(home) && /Revenue/.test(home) && /Close rate/.test(home) && /Team status/.test(home) && /Recent activity/.test(home) && /Schedule · today/.test(home), 'Home: week to date, team status, activity, schedule');
  await p.selectOption('[data-act-input=hmP]', 'month'); ok(/Month to date/.test(await text('#view')), 'period selector');
  await p.click('[data-act=hmTeam][data-v=tomorrow]'); ok(await p.$('[data-act=hmTeam][data-v=tomorrow].on'), 'team status Tomorrow toggle');
  // Leads
  await go('#/leads');
  const tabs = await p.$$eval('[data-act=ldTab]', t => t.map(x => x.textContent.replace(/\d+/g, '').trim()));
  ok(tabs.join(',') === 'All,New,Contacted,Estimate sent,Won,Lost', 'Leads tabs with counts');
  ok(/Last contact/.test(await text('.ld-table thead')) && await p.$('.ld-table .chip'), 'Leads table with stage chips');
  const before = await p.$$eval('.ld-table tbody tr', r => r.length);
  await p.fill('#ldQ', 'Vargas'); await p.waitForTimeout(400); ok((await p.$$eval('.ld-table tbody tr', r => r.length)) === 1 && (await p.evaluate(() => document.activeElement.id)) === 'ldQ', 'search filters and keeps focus');
  await p.fill('#ldQ', ''); await p.waitForTimeout(400);
  const csv = path.join(os.tmpdir(), 'tq-leads.csv'); fs.writeFileSync(csv, 'First Name,Last Name,Phone,Email,City,Source,Value\nZed,Imported,(555) 999-0001,zed@x.com,Lowell,Google,12000\nAna,Castillo,(555) 412-1444,,Ontario,Yelp,500\n');
  await p.click('[data-act=leadImport]'); await p.setInputFiles('#csvF', csv); await p.waitForTimeout(200); await p.click('#csvGo'); await p.waitForTimeout(300);
  const after = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); return { leads: d.leads.length, zed: d.customers.filter(c => c.name === 'Zed Imported').length, ana: d.customers.filter(c => c.name === 'Ana Castillo').length }; });
  ok(after.zed === 1 && after.ana === 1, 'CSV import creates new customers and reuses existing ones (same phone)');
  ok((await p.$$eval('.ld-table tbody tr', r => r.length)) === Math.min(25, before + 2), 'CSV import adds 2 leads');
  // Job detail
  const jid = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')).jobs.find(j => j.status === 'scheduled').id);
  await go('#/job/' + jid);
  ok(/Jobs/.test(await text('.crumbs')) && /Job #/.test(await text('.crumbs')), 'breadcrumb Jobs / Job #');
  ok((await p.$$eval('.jt-step .jt-lbl', s => s.map(x => x.textContent))).join(',') === 'Scheduled,On my way,Started,Finished,Invoiced,Paid', '6-step progress');
  ok(/On my way/.test(await text('[data-act=jobStep]')) && await p.$('[data-act=jobMsg]'), 'primary button advances; Message customer');
  await p.click('[data-act=jobStep]'); await p.waitForTimeout(300); if (await p.$('.modal-bg')) { await p.keyboard.press('Escape'); await p.waitForTimeout(200); }
  ok(/Start job/.test(await text('[data-act=jobStep]')) && /On my way.*·/.test(await text('.jt-step:nth-child(2)')), 'step logged with date and user; next is Start job');
  ok(/Line items/.test(await text('.jd-right')) && /Add item/.test(await text('.jd-right')) && /Activity/.test(await text('.jd-right')) && /Private notes/.test(await text('.jd-left')), 'two columns: customer/schedule/notes and items/activity');
  // Schedule
  await go('#/schedule');
  ok(await p.$('.sch-col.today') && await p.$('.sch-dh.today .dnum') && /7 AM/.test(await text('.sch-body .sch-gut')), 'week grid 7 AM–6 PM with today highlighted');
  ok(/Unscheduled jobs/.test(await text('.sch-bar')) && await p.$('.sch-bar .red-badge'), 'Unscheduled jobs button with red badge');
  const uj = await p.$eval('.tray [data-job]', e => e.dataset.job);
  const col = await p.$('.sch-col.today'); const box = await col.boundingBox();
  await p.dragAndDrop(`.tray [data-job="${uj}"]`, '.sch-col.today', { targetPosition: { x: 20, y: 52 * 3 + 10 } }); await p.waitForTimeout(400);
  const moved = await p.evaluate(id => { const j = JSON.parse(localStorage.getItem('opsboss.v1')).jobs.find(x => x.id === id); return j.start ? new Date(j.start).getHours() + ':' + new Date(j.start).getMinutes() + ':' + j.status : null; }, uj);
  ok(moved === '10:0:scheduled', 'drag from tray onto the calendar schedules at the drop time (' + moved + ')');
  await p.click('[data-act=schView][data-v=day]'); await p.waitForTimeout(300);
  ok((await p.$$('.sch-dh.tech')).length >= 2 && /Unassigned/.test(await text('.sch-head')), 'Day view: one column per person');
  const techCol = await p.$eval('.sch-col[data-sdrop^="tech|t"]', e => e.dataset.sdrop);
  // the grid scrolls, so drive the HTML5 drag events directly (a real mouse drag would scroll mid-gesture)
  await p.evaluate(([uj, techCol]) => { const src = document.querySelector(`.sch-job[data-job="${uj}"]`), dst = document.querySelector(`.sch-col[data-sdrop="${techCol}"]`), dt = new DataTransfer();
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); const r = dst.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + 52 + 8 };
    dst.dispatchEvent(new DragEvent('dragover', o)); dst.dispatchEvent(new DragEvent('drop', o)); }, [uj, techCol]); await p.waitForTimeout(400);
  const re = await p.evaluate(id => JSON.parse(localStorage.getItem('opsboss.v1')).jobs.find(x => x.id === id), uj);
  ok(re.techIds.includes(techCol.split('|')[1]) && new Date(re.start).getHours() === 8, 'drag in Day view reassigns and moves the time');
  ok((re.history || []).some(h => /Rescheduled/.test(h.text)), 'move is logged in the job history');
  await p.click('[data-act=schView][data-v=map]'); await p.waitForTimeout(300); ok(await p.$('.sch-map'), 'Map view');
  await p.click('[data-act=schView][data-v=week]'); await p.waitForTimeout(200);
  await p.selectOption('[data-act-input=schColor]', 'type'); await p.waitForTimeout(200); ok(/Solar/.test(await text('.sch-legend')), 'Color by job type');
  await p.click('[data-act=schBulk]'); await p.waitForTimeout(200);
  await p.click(`[data-bsel="${uj}"]`); await p.waitForTimeout(200); ok(/1 selected/.test(await text('.sch-bulk')), 'bulk select');
  await p.click('[data-act=schBulkUn]'); await p.click('#cfYes'); await p.waitForTimeout(300);
  ok(await p.evaluate(id => JSON.parse(localStorage.getItem('opsboss.v1')).jobs.find(x => x.id === id).status === 'unscheduled', uj), 'bulk unschedule');
  await p.click('[data-act=schBulk]');
  // optimize: two stops for one tech, wrong order by ZIP
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); const t = d.techs[0].id, day = new Date(); day.setDate(day.getDate() + 1); day.setHours(8, 0, 0, 0);
    const c1 = d.customers[0], c2 = d.customers[1], c3 = d.customers[2]; c1.zip = '01850'; c2.zip = '02130'; c3.zip = '01851'; c1.city = 'Lowell'; c2.city = 'Boston'; c3.city = 'Lowell';
    d.jobs = d.jobs.filter(j => !(j.techIds || []).includes(t) || !j.start || new Date(j.start).toDateString() !== day.toDateString());
    [[c1, 0], [c2, 2], [c3, 4]].forEach(([c, h], i) => d.jobs.push({ id: 'op' + i, number: 'J-90' + i, customerId: c.id, division: 'hvac', title: 'Opt ' + i, techIds: [t], status: 'scheduled', start: new Date(day.getTime() + h * 36e5).toISOString(), duration: 1.5, items: [], checklist: [], photos: [] }));
    localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForTimeout(1200); await go('#/schedule');
  await p.click('[data-act=schOpt]'); await p.waitForTimeout(200);
  const tmr = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  await p.fill('#soDay', tmr); await p.dispatchEvent('#soDay', 'change'); await p.waitForTimeout(200);
  ok(/New order/.test(await text('#soBox')) && /ZIP codes/.test(await text('.modal')), 'Optimize by drive time proposes a new order and explains the ZIP estimate');
  await p.click('#soGo'); await p.waitForTimeout(300);
  const ord = await p.evaluate(() => JSON.parse(localStorage.getItem('opsboss.v1')).jobs.filter(j => /^op/.test(j.id)).sort((a, b) => new Date(a.start) - new Date(b.start)).map(j => j.id).join(','));
  ok(ord === 'op0,op2,op1', 'stops in the same town are grouped (' + ord + ')');
  // Pipeline
  await go('#/pipeline');
  ok(/Pipeline/.test(await text('.hs-title')) && /Edit stages/.test(await text('.hs-head')) && /New deal/.test(await text('.hs-add')), 'Pipeline header: Edit stages and New deal');
  ok(await p.$('.kcard .kc-stage-sel') && /Status updated/.test(await text('.kcard')) && /\$/.test(await text('.kcol-h .ktot')), 'cards: stage selector and status updated; column $ total');
  const lid = await p.$eval('.kcard', e => e.dataset.lead), opts = await p.$$eval(`.kcard[data-lead="${lid}"] .kc-stage-sel option`, o => o.map(x => x.value));
  await p.selectOption(`.kcard[data-lead="${lid}"] .kc-stage-sel`, opts[2]); await p.waitForTimeout(300);
  ok(await p.evaluate(([id, st]) => { const l = JSON.parse(localStorage.getItem('opsboss.v1')).leads.find(x => x.id === id); return l.stage === st && /Stage/.test(l.history[0].text); }, [lid, opts[2]]), 'stage selector moves the deal and logs it');
  ok(/No deals here/.test(await text('.kanban')), 'empty column says No deals here');
  await p.selectOption('[data-act-input=pvQf]', 'addr'); ok(/Street/.test(await p.getAttribute('#pvQ', 'placeholder')), 'search field selector (Address)');
  // Customers
  await go('#/customers');
  ok((await p.$$eval('.cu-table th', t => t.map(x => x.textContent.trim()))).slice(1).join(',') === 'Customer name,Company,Address,Mobile phone,Email,Lead source,Notes,Tags', 'Customers table columns');
  ok((await p.$$eval('[data-act=cuTab]', t => t.map(x => x.textContent.replace(/\d+/g, '').trim()))).join(',') === 'All,Service area,Do not service', 'tabs All / Service area / Do not service');
  ok(!(await p.$('.cu-import')), 'import banner hidden once customers exist');
  await p.check('.cu-table tbody tr:first-child [data-act-input=cuSel]'); await p.waitForTimeout(150);
  await p.click('[data-act=cuActions]'); await p.click('[data-act=cuTag]'); await p.waitForTimeout(200);
  ok(/VIP/.test(await text('.cu-table tbody tr:first-child')), 'Actions → tag selected');
  await p.check('.cu-table tbody tr:first-child [data-act-input=cuSel]'); await p.click('[data-act=cuActions]'); await p.click('[data-act=cuDns]'); await p.waitForTimeout(200);
  await p.click('[data-act=cuTab][data-v=dns]'); ok((await p.$$('.cu-table tbody tr .chip.lost')).length === 1, 'Do not service tab');
  // empty company: import banner
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); d._cu = d.customers; d.customers = []; localStorage.setItem('opsboss.v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForTimeout(1000); await go('#/customers');
  ok(/Import your customer list/.test(await text('#view')) && /QuickBooks/.test(await text('.cu-import')) && /Google Contacts/.test(await text('.cu-import')) && /I don’t have a customer list/.test(await text('.cu-import')), 'empty company sees the import banner');
  await p.click('[data-act=cuNoImport]'); await p.waitForTimeout(200); ok(!(await p.$('.cu-import')), 'banner can be dismissed');
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('opsboss.v1')); d.customers = d._cu; delete d._cu; localStorage.setItem('opsboss.v1', JSON.stringify(d)); }); await p.reload(); await p.waitForTimeout(1000);
  // Price book
  await go('#/pricebook');
  ok((await p.$$eval('[data-act=pbTab]', t => t.map(x => x.textContent))).join(',') === 'Services,Materials,Pricing forms,Estimate templates,Discounts', 'Price book tabs');
  ok(['Solar PV', 'Battery storage', 'EV chargers', 'Electrical', 'Roofing'].every(n => (async () => true)()) && /Solar PV/.test(await text('.pb-cats')) && /Battery storage/.test(await text('.pb-cats')) && /EV chargers/.test(await text('.pb-cats')) && /Electrical/.test(await text('.pb-cats')) && /Roofing/.test(await text('.pb-cats')), 'default categories');
  await p.click('[data-act=pbCatNew]'); await p.fill('.modal [name=name], .modal #f_name', 'Generators').catch(() => {}); 
  if (await p.$('.modal')) { const inp = await p.$('.modal input'); await inp.fill('Generators'); await p.click('.modal .btn.primary'); await p.waitForTimeout(200); }
  ok(/Generators/.test(await text('.pb-cats')), '+ Category');
  await p.click('.pb-cat-main:has-text("Solar PV")'); await p.waitForTimeout(200); ok(/Solar PV/.test(await text('.crumbs')), 'open a category');
  await p.click('[data-act=pbTab][data-v=discounts]'); await p.click('[data-act=discNew]'); await p.waitForTimeout(150);
  const di = await p.$$('.modal input'); await di[0].fill('Veteran'); await p.click('.modal .btn.primary'); await p.waitForTimeout(200);
  ok(/Veteran/.test(await text('#view')), 'discount created');
  await go('#/job/' + jid); const sub0 = await p.evaluate(id => JSON.parse(localStorage.getItem('opsboss.v1')).jobs.find(j => j.id === id).items.reduce((s, i) => s + i.qty * i.price, 0), jid);
  await p.click('.jd-right [data-act=liBook]'); await p.waitForTimeout(200); await p.click('[data-disc]'); await p.waitForTimeout(300);
  const sub1 = await p.evaluate(id => JSON.parse(localStorage.getItem('opsboss.v1')).jobs.find(j => j.id === id).items.reduce((s, i) => s + i.qty * i.price, 0), jid);
  ok(Math.abs(sub1 - sub0 * 0.9) < 0.02, `discount added to the job as 10% off (${sub0} → ${sub1})`);
  await p.keyboard.press('Escape');
  await go('#/pricebook'); await p.click('[data-act=pbTab][data-v=templates]'); ok(/No estimate templates yet/.test(await text('#view')), 'estimate templates tab');
  // Mobile
  await p.setViewportSize({ width: 390, height: 844 }); await go('#/home'); await p.waitForTimeout(300);
  ok(await p.isVisible('#tabbar') && (await p.$$eval('#tabbar a, #tabbar button', a => a.map(x => x.textContent.trim()))).join(',') === 'Home,Schedule,Inbox,Jobs,Contacts' && await p.isVisible('#menuBtn') && /More/.test(await p.textContent('#menuBtn')), 'mobile bottom bar Home, Schedule, Inbox, Jobs, Contacts; More is top-left');
  ok(await p.isVisible('#fab') && !(await p.isVisible('#sidebar .create-btn').catch(() => false) && (await p.$eval('#sidebar', e => e.getBoundingClientRect().left)) >= 0), 'purple + button on mobile; menu hidden');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll on mobile');
  ok(await p.isVisible('.hm-mob') && !(await p.isVisible('.hm-desk')) && (await p.$$eval('.hm-tile .l', e => e.map(x => x.textContent))).join(',') === 'Jobs today,Proposals,Invoices,New leads', 'mobile Home: 2×2 Jobs / Proposals / Invoices / New leads');
  ok(/Today/.test(await text('.hm-mob')) && /Unread chats/.test(await text('.hm-mob')), 'mobile Home: Today and Unread chats');
  const tw = await p.$eval('.hm-tile', e => e.getBoundingClientRect().width); ok(tw > 140 && tw < 200, 'tiles are two per row: ' + tw);
  await p.click('[data-act=chatOpenM]'); await p.waitForTimeout(200); ok(await p.isVisible('#chats'), 'Open chats from mobile Home');
  await p.click('[data-act=chatClose]').catch(() => {}); await p.waitForTimeout(150);
  for (const [r, t] of [['#/leads', '.ld-table'], ['#/jobs', '.jb-table']]) {
    await go(r); await p.waitForTimeout(250);
    const lay = await p.evaluate(t => { const th = document.querySelector(t + ' thead'), tr = document.querySelector(t + ' tbody tr'); return { head: th && getComputedStyle(th).display, w: tr && tr.getBoundingClientRect().width, sw: document.documentElement.scrollWidth <= innerWidth + 1 }; }, t);
    ok(lay.head === 'none' && lay.w <= 390 && lay.sw, `${r} is one column of cards on mobile`);
  }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(process.exitCode ? 'REDESIGN CHECKS FAILED' : 'REDESIGN CHECKS PASSED');
})();
