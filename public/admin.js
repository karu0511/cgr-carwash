'use strict';
const root = $('#root');
const dlg = $('#dlg');
let ME = null, COUNTS = { pending: 0, approved: 0 }, ES = null, CFGA = null;
let collapsed = localStorage.getItem('cgr_side') === '1';

const PAGES = [
  ['dashboard', 'Dashboard', '<path d="M3 12l9-8 9 8M5 10v10h14V10"/>'],
  ['pending', 'Pending Approvals', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'],
  ['calendar', 'Calendar', '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
  ['bookings', 'Bookings', '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'],
  ['walkin', 'Walk-ins', '<path d="M12 5v14M5 12h14"/>'],
  ['loyalty', 'Loyalty', '<circle cx="12" cy="12" r="9"/><path d="M8 12.500l3 3 5-6"/>'],
  ['reminders', 'Reminders', '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.700 21a2 2 0 0 1-3.400 0"/>'],
  ['services', 'Services & Prices', '<path d="M12 3c3 4 6 6.5 6 10a6 6 0 0 1-12 0c0-3.500 3-6 6-10z"/>'],
  ['promos', 'Promo Codes', '<path d="M20 12l-8 8-9-9V3h8l9 9z"/><circle cx="7.500" cy="7.500" r="1"/>'],
  ['reports', 'Reports', '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>'],
  ['settings', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M19.400 15a1.700 1.700 0 0 0 .3 1.800l.1.1a2 2 0 1 1-2.800 2.800l-.1-.1a1.700 1.700 0 0 0-1.800-.3 1.700 1.700 0 0 0-1 1.500V21a2 2 0 1 1-4 0v-.1a1.700 1.700 0 0 0-1.100-1.500 1.700 1.700 0 0 0-1.800.3l-.1.1a2 2 0 1 1-2.800-2.800l.1-.1a1.700 1.700 0 0 0 .3-1.800 1.700 1.700 0 0 0-1.500-1H3a2 2 0 1 1 0-4h.1A1.700 1.700 0 0 0 4.600 9a1.700 1.700 0 0 0-.3-1.800l-.1-.1a2 2 0 1 1 2.800-2.800l.1.100a1.700 1.700 0 0 0 1.800.3H9a1.700 1.700 0 0 0 1-1.500V3a2 2 0 1 1 4 0v.1a1.700 1.700 0 0 0 1 1.500 1.700 1.700 0 0 0 1.800-.3l.1-.1a2 2 0 1 1 2.800 2.800l-.1.100a1.700 1.700 0 0 0-.3 1.800V9a1.700 1.700 0 0 0 1.500 1H21a2 2 0 1 1 0 4h-.1a1.700 1.700 0 0 0-1.500 1z"/>'],
];
const SECTIONS = { dashboard: 'Operations', services: 'Business', settings: 'System' };
const svg = (p) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const todayStr = () => new Date().toLocaleDateString('sv-SE', { timeZone: (CFGA && CFGA.settings.timezone) || 'Asia/Manila' });

/* ---------- dialog helper ---------- */
function ask(title, html, okLabel = 'Save') {
  return new Promise((resolve) => {
    dlg.innerHTML = `<form method="dialog" id="dform"><h3>${esc(title)}</h3>${html}<div class="row" style="margin-top:18px"><button type="button" class="btn" value="x" data-x>Cancel</button><button class="btn primary">${esc(okLabel)}</button></div></form>`;
    const done = (v) => { dlg.close(); resolve(v); };
    dlg.querySelector('[data-x]').onclick = () => done(null);
    dlg.querySelector('#dform').onsubmit = (e) => { e.preventDefault(); const o = {}; new FormData(e.target).forEach((v, k) => { o[k] = v; }); done(o); };
    dlg.oncancel = () => resolve(null);
    dlg.showModal();
  });
}

/* ---------- boot / login ---------- */
async function boot() {
  try { ME = (await api('/admin/me')).user; } catch { return renderLogin(); }
  CFGA = { settings: (await api('/admin/settings')).settings };
  renderShell();
  connect();
  route();
}
function renderLogin(msg = '') {
  root.innerHTML = `<div class="login"><form class="card" id="lf"><img src="/img/logo-full.png" alt="CGR"><h2 class="center" style="font-size:1.2rem">Admin login</h2>
    <label for="u">Username</label><input id="u" autocomplete="username" required autofocus>
    <label for="p">Password</label><input id="p" type="password" autocomplete="current-password" required>
    <div class="err" id="le">${esc(msg)}</div><button class="btn primary block" style="margin-top:16px">Log in</button></form></div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/admin/login', { method: 'POST', body: { username: $('#u').value, password: $('#p').value } }); boot(); }
    catch (ex) { $('#le').textContent = ex.message; }
  };
}
function connect() {
  if (ES) ES.close();
  const t = setInterval(async () => {
    if (document.hidden) return;
    const before = JSON.stringify(COUNTS);
    await refreshCounts();
    if (before !== JSON.stringify(COUNTS) && !/^#\/(walkin|settings|services|promos|reports|inspect|loyalty)/.test(location.hash) && !dlg.open) route(true);
  }, 20000);
  ES = { close: () => clearInterval(t) };
}
async function refreshCounts() {
  try { const r = await api('/admin/bookings?status=none'); const old = COUNTS.pending; COUNTS = r.counts; renderCounts(old); } catch { /* ignore */ }
}
function renderCounts(old) {
  $$('.count-pending').forEach((el) => { el.textContent = COUNTS.pending; el.style.display = COUNTS.pending ? '' : 'none'; });
  const b = $('#bell .pip'); if (b) { b.textContent = COUNTS.pending; b.style.display = COUNTS.pending ? '' : 'none'; }
  if (old != null && COUNTS.pending > old) { toast('New booking request'); try { new Audio('data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YRAAAACAgICAgICAgICAgICAgIA=').play(); } catch { /* ignore */ } }
}

function renderShell() {
  root.innerHTML = `<div class="shell ${collapsed ? 'collapsed' : ''}" id="shell">
    <aside class="side"><div class="logo"><img src="/img/${collapsed ? 'logo-mark' : 'logo-full'}.png" alt="CGR"></div>
      ${PAGES.map(([id, l, p]) => `${SECTIONS[id] ? `<div class="sec">${SECTIONS[id]}</div>` : ''}<a href="#/${id}" data-p="${id}" title="${l}">${svg(p)}<span class="lbl">${l}</span>${id === 'pending' ? '<span class="count count-pending" style="display:none"></span>' : ''}</a>`).join('')}
      <div class="spacer"></div>
      <a href="#" id="collapse">${svg('<path d="M15 6l-6 6 6 6"/>')}<span class="lbl">Collapse</span></a>
      <a href="/" target="_blank">${svg('<path d="M14 3h7v7M10 14L21 3M19 14v7H3V5h7"/>')}<span class="lbl">View website</span></a></aside>
    <div><div class="top">
      <form class="search" id="gs"><input id="gq" placeholder="Search reference, name, phone, plate" autocomplete="off"><kbd>/</kbd></form>
      <span class="grow"></span>
      <a class="btn primary sm" href="#/walkin">+ New Booking</a>
      <a class="iconbtn" id="bell" href="#/pending" title="Pending approvals">${svg('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.700 21a2 2 0 0 1-3.400 0"/>')}<span class="pip" style="display:none"></span></a>
      <div style="position:relative"><button class="iconbtn" id="prof" aria-label="Account">${svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')}</button></div>
    </div><div class="content" id="view"></div></div>
    <nav class="mtabs"><a href="#/dashboard" data-p="dashboard">${svg(PAGES[0][2])}Home</a><a href="#/pending" data-p="pending">${svg(PAGES[1][2])}Pending<span class="count count-pending" style="display:none"></span></a><a href="#/calendar" data-p="calendar">${svg(PAGES[2][2])}Calendar</a><a href="#/bookings" data-p="bookings">${svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>')}Bookings</a><button id="mmenu">${svg('<path d="M4 7h16M4 12h16M4 17h16"/>')}Menu</button></nav></div>`;
  $('#collapse').onclick = (e) => { e.preventDefault(); collapsed = !collapsed; localStorage.setItem('cgr_side', collapsed ? '1' : '0'); renderShell(); route(); renderCounts(); };
  $('#gs').onsubmit = (e) => { e.preventDefault(); const q = $('#gq').value.trim(); if (q) { location.hash = '#/bookings?q=' + encodeURIComponent(q); $('#gq').value = ''; } };
  $('#prof').onclick = (e) => {
    e.stopPropagation();
    const ex = $('.pop'); if (ex) return ex.remove();
    const d = document.createElement('div'); d.className = 'pop';
    d.innerHTML = `<div class="muted small" style="padding:8px 12px">Signed in as <b>${esc(ME)}</b></div><a href="#/settings">Account & security</a><button id="lo">Log out</button>`;
    e.currentTarget.parentNode.appendChild(d);
    $('#lo').onclick = async () => { await api('/admin/logout', { method: 'POST', body: {} }); if (ES) ES.close(); ME = null; renderLogin(); };
  };
  $('#mmenu').onclick = async () => {
    await ask('Menu', `<div class="stack">${PAGES.map(([id, l]) => `<a class="btn block" href="#/${id}">${l}</a>`).join('')}<a class="btn block" href="#/walkin">+ New booking</a><button type="button" class="btn block danger" id="mlo">Log out</button></div>`, 'Close');
  };
  renderCounts(); refreshCounts();
}
document.addEventListener('click', (e) => {
  $('.pop')?.remove();
  if (e.target.closest('#mlo')) { dlg.close(); api('/admin/logout', { method: 'POST', body: {} }).then(() => { if (ES) ES.close(); ME = null; renderLogin(); }); }
  else if (dlg.open && e.target.closest('dialog a[href^="#/"]')) dlg.close();
});
document.addEventListener('keydown', (e) => {
  if (!ME || /input|textarea|select/i.test(e.target.tagName)) return;
  if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); $('#gq')?.focus(); }
  else if (e.key === 'n') { location.hash = '#/walkin'; }
  else if (e.key.toLowerCase() === 'g') {
    const h = (ev) => { const m = { p: 'pending', c: 'calendar', b: 'bookings', d: 'dashboard', r: 'reports' }[ev.key.toLowerCase()]; if (m) location.hash = '#/' + m; document.removeEventListener('keydown', h, true); };
    document.addEventListener('keydown', h, true); setTimeout(() => document.removeEventListener('keydown', h, true), 1500);
  }
});

/* ---------- router ---------- */
addEventListener('hashchange', () => route());
let routeSeq = 0, navCount = 0;
function setBack(page, arg) {
  let bar = $('#backbar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'backbar'; $('#view').before(bar); }
  const parent = page === 'inspect' ? '#/b/' + arg : page === 'b' ? '#/bookings' : page === 'loyalty' ? '#/loyalty' : '#/dashboard';
  const home = !page || page === 'dashboard';
  bar.hidden = home;
  bar.innerHTML = home ? '' : '<button class="backbtn" type="button">&#8592; Back</button>';
  if (bar.firstChild) bar.firstChild.onclick = () => { if (navCount > 1) history.back(); else location.hash = parent; };
}
async function route(silent) {
  if (!ME) return;
  const h = location.hash.slice(2) || 'dashboard';
  const [pathPart, qs] = h.split('?');
  const [page, arg] = pathPart.split('/');
  $$('[data-p]').forEach((a) => a.classList.toggle('active', a.dataset.p === (page === 'b' ? 'bookings' : page)));
  const view = $('#view');
  const seq = ++routeSeq;
  if (!silent) { navCount++; setBack(page, arg); }
  try {
    const html = await ({ dashboard: vDashboard, pending: vPending, calendar: vCalendar, bookings: vBookings, walkin: vWalkin, reminders: vReminders, services: vServices, promos: vPromos, reports: vReports, settings: vSettings, loyalty: vLoyalty, b: vBooking, inspect: vInspect }[page] || vDashboard)(arg, new URLSearchParams(qs || ''));
    if (seq !== routeSeq) return;
    if (html != null) { if (silent && document.activeElement && /input|textarea|select/i.test(document.activeElement.tagName)) return; view.innerHTML = html; }
  } catch (ex) {
    if (ex.status === 401) { ME = null; return renderLogin('Session expired. Please log in again.'); }
    view.innerHTML = `<div class="card"><p class="err">${esc(ex.message)}</p></div>`;
  }
}
const act = async (ref, body) => { const b = await api('/admin/bookings/' + ref, { method: 'PATCH', body }); return b; };
const svcName = (b) => b.invoice.lines.filter((l) => l.kind === 'service').map((l) => l.desc).join(' + ') || b.invoice.lines.map((l) => l.desc).join(' + ');

/* ---------- list rows ---------- */
function rowHtml(b, quick) {
  const t = b.totals;
  return `<div class="brow s-${b.status}" data-open="${b.ref}"><div class="main"><div><b>${esc(b.name)}</b> ${badge(b.status)} ${b.homeService ? '<span class="tag">Home</span>' : ''} ${b.checklist.called ? '' : (b.status === 'approved' ? '<span class="tag">Call needed</span>' : '')}</div>
    <div class="muted small">${esc(b.ref)} · ${fmtDate(b.date)} ${fmtTime(b.time)} · ${esc(svcName(b))} (${b.size})</div>
    <div class="muted small">${esc(b.phone)}${b.vehicle.plate ? ' · ' + esc(b.vehicle.plate) : ''}${b.vehicle.make ? ' · ' + esc(b.vehicle.make) : ''} · ${peso(t.total)}${t.payStatus !== 'unpaid' ? ' · ' + t.payStatus : ''}</div></div>
    ${quick ? `<div class="acts">${b.status === 'pending' ? `<button class="btn sm primary" data-q="approve" data-ref="${b.ref}">Approve</button><button class="btn sm" data-q="propose" data-ref="${b.ref}">Other time</button><button class="btn sm danger" data-q="decline" data-ref="${b.ref}">Decline</button>` : ''}<a class="btn sm" href="tel:${esc(b.phone)}">Call</a></div>` : ''}</div>`;
}
async function quickAction(k, ref) {
  if (k === 'approve') {
    const o = await ask('Approve ' + ref, '<label>Note to customer (optional)</label><input name="note" placeholder="e.g. Please bring your OR/CR if needed">', 'Approve');
    if (o) { await act(ref, { action: 'status', status: 'approved', note: o.note }); toast('Approved'); }
  } else if (k === 'decline') {
    const o = await ask('Decline ' + ref, '<label>Reason shown to customer</label><input name="note" required>', 'Decline');
    if (o) { await act(ref, { action: 'status', status: 'declined', note: o.note }); toast('Declined'); }
  } else if (k === 'propose') {
    const o = await ask('Propose another time', `<label>Date</label><input type="date" name="date" min="${todayStr()}" required><label>Time</label><input type="time" name="time" required><label>Note (optional)</label><input name="note">`, 'Send proposal');
    if (o) { await act(ref, { action: 'propose', ...o }); toast('Proposal shown on customer page'); }
  }
  refreshCounts(); route();
}
document.addEventListener('click', (e) => {
  const q = e.target.closest('[data-q]'); if (q) { e.stopPropagation(); quickAction(q.dataset.q, q.dataset.ref).catch((x) => toast(x.message)); return; }
  const o = e.target.closest('[data-open]'); if (o && !e.target.closest('a,button')) location.hash = '#/b/' + o.dataset.open;
}, true);

/* ---------- pages ---------- */
async function vDashboard() {
  const today = todayStr();
  const [all, tod] = await Promise.all([api('/admin/bookings'), api('/admin/bookings?filter=today')]);
  COUNTS = all.counts; renderCounts();
  const unpaid = all.bookings.filter((b) => ['confirmed', 'in_service', 'ready', 'completed'].includes(b.status) && b.totals.balance > 0);
  const pend = all.bookings.filter((b) => b.status === 'pending').slice(0, 5);
  const depDue = all.bookings.filter((b) => b.deposit && !b.deposit.paid && ['approved', 'confirmed'].includes(b.status)).length;
  const attn = [[all.counts.pending, 'pending approval', '#/pending'], [all.counts.approved, 'need a verification call', '#/bookings?filter=callpending'], [depDue, 'deposit not received', '#/bookings?filter=upcoming']].filter((x) => x[0]);
  return `<div class="pagehead"><div><h1>Dashboard</h1><div class="muted">${fmtDate(today)}</div></div></div>
    ${attn.length ? `<div class="attn">${attn.map(([n, l, h]) => `<a href="${h}"><b>${n}</b> ${l}</a>`).join('')}</div>` : '<div class="attn ok">All caught up 🎉</div>'}
    <div class="stats">
    <a class="card stat" href="#/pending"><span class="muted small">Pending approval</span><b>${all.counts.pending}</b></a>
    <a class="card stat" href="#/bookings?filter=callpending"><span class="muted small">Need verification call</span><b>${all.counts.approved}</b></a>
    <a class="card stat" href="#/bookings?filter=today"><span class="muted small">Today's jobs</span><b>${tod.bookings.length}</b></a>
    <div class="card stat"><span class="muted small">Unpaid balances</span><b>${peso(unpaid.reduce((a, b) => a + b.totals.balance, 0))}</b></div></div>
    <div class="cols"><div><h3>Pending requests</h3><div class="blist">${pend.map((b) => rowHtml(b, true)).join('') || '<div class="card muted">No pending requests 🎉</div>'}</div></div>
    <div><h3>Today · ${fmtDate(today)}</h3><div class="blist">${tod.bookings.map((b) => rowHtml(b)).join('') || '<div class="card muted">Nothing scheduled today.</div>'}</div></div></div>`;
}
async function vReminders() {
  const d = new Date(todayStr() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
  const tomorrow = d.toISOString().slice(0, 10);
  const [a, b2] = await Promise.all([api('/admin/bookings?date=' + todayStr()), api('/admin/bookings?date=' + tomorrow)]);
  const row = (b, label) => {
    const msg = `Hi ${String(b.name).split(' ')[0]}, this is CGR Carwash & Autodetailing. Friendly reminder of your appointment ${label} ${fmtTime(b.time)} (${b.ref}). Reply or call us if you need to reschedule.`;
    return `<div class="card" data-rem="${b.ref}"><div class="row" style="align-items:center;justify-content:space-between"><div><b>${esc(b.name)}</b> ${badge(b.status)}<div class="muted small">${fmtTime(b.time)} · ${esc(b.phone)} · ${esc(svcName(b))}</div></div>
      <div style="flex:0 0 auto;display:flex;gap:6px;flex-wrap:wrap"><a class="btn sm" href="sms:${esc(b.phone)}?body=${encodeURIComponent(msg)}" data-remsent>💬 SMS</a><button class="btn sm" data-remcopy="${esc(msg)}">Copy</button><button class="btn sm ${b.reminded ? '' : 'primary'}" data-remdone="${b.ref}" data-v="${b.reminded ? 0 : 1}">${b.reminded ? '✓ Reminded (undo)' : 'Mark reminded'}</button></div></div></div>`;
  };
  const ok = (x) => x.bookings.filter((b) => ['approved', 'confirmed'].includes(b.status)).sort((p, q) => p.time.localeCompare(q.time));
  const A = ok(a), B = ok(b2);
  return `<h1>Reminders</h1><p class="muted">Send a reminder to customers with upcoming approved or confirmed bookings.</p>
    <h3>Tomorrow · ${fmtDate(tomorrow)}</h3><div class="stack">${B.map((b) => row(b, 'tomorrow')).join('') || '<div class="card muted">None.</div>'}</div>
    <h3 style="margin-top:24px">Today</h3><div class="stack">${A.map((b) => row(b, 'today')).join('') || '<div class="card muted">None.</div>'}</div>`;
}
document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-remcopy]'); if (c) return copy(c.dataset.remcopy);
  const d = e.target.closest('[data-remdone]');
  if (d) { try { await act(d.dataset.remdone, { action: 'reminded', value: d.dataset.v === '1' }); route(); } catch (ex) { toast(ex.message); } }
});
async function vPending() {
  const r = await api('/admin/bookings?status=pending'); const c = await api('/admin/bookings?filter=callpending');
  COUNTS = r.counts; renderCounts();
  return `<h1>Pending approvals</h1><div class="blist">${r.bookings.map((b) => rowHtml(b, true)).join('') || '<div class="card muted">Nothing waiting. 🎉</div>'}</div>
    <h3 style="margin-top:28px">Approved · call to verify</h3><div class="blist">${c.bookings.map((b) => rowHtml(b, true)).join('') || '<div class="card muted">No calls pending.</div>'}</div>`;
}
async function vBookings(_, q) {
  const filter = q.get('filter') || '', status = q.get('status') || '', text = q.get('q') || '';
  const r = await api(`/admin/bookings?filter=${filter}&status=${status}&q=${encodeURIComponent(text)}`);
  const tabs = [['', 'All'], ['filter=today', 'Today'], ['filter=upcoming', 'Upcoming'], ['filter=callpending', 'Call pending'], ['status=pending', 'Pending'], ['status=completed', 'Completed'], ['status=cancelled', 'Cancelled']];
  const cur = filter ? 'filter=' + filter : status ? 'status=' + status : '';
  return `<div class="row" style="align-items:center;justify-content:space-between"><h1 style="margin:0">Bookings</h1><a class="btn sm" style="flex:0 0 auto" href="/api/admin/export.csv">Export CSV</a></div>
    <div class="tabs">${tabs.map(([k, l]) => `<a href="#/bookings${k ? '?' + k : ''}" class="${cur === k ? 'active' : ''}">${l}</a>`).join('')}</div>
    <form id="bq" class="row" style="margin-bottom:14px"><input name="q" placeholder="Search reference, name, phone, plate" value="${esc(text)}"></form>
    <div class="blist">${r.bookings.map((b) => rowHtml(b)).join('') || '<div class="card muted">No bookings found.</div>'}</div>`;
}
document.addEventListener('submit', (e) => { if (e.target.id === 'bq') { e.preventDefault(); location.hash = '#/bookings?q=' + encodeURIComponent(new FormData(e.target).get('q')); } });

let calOffset = 0;
async function vCalendar() {
  const r = await api('/admin/bookings');
  const base = new Date(todayStr() + 'T12:00:00'); base.setDate(base.getDate() - base.getDay() + calOffset * 7);
  const days = [...Array(7)].map((_, i) => { const d = new Date(base); d.setDate(d.getDate() + i); return d.toLocaleDateString('sv-SE'); });
  const hasBlackout = (d) => CFGA.settings.blackout.includes(d);
  const html = days.map((d) => {
    const list = r.bookings.filter((b) => b.date === d && !['declined', 'cancelled'].includes(b.status)).sort((a, b) => a.time.localeCompare(b.time));
    return `<div class="day ${d === todayStr() ? 'today' : ''}"><h4>${new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })}${hasBlackout(d) ? ' · closed' : ''}</h4>${list.map((b) => `<a class="chip s-${b.status}" href="#/b/${b.ref}">${fmtTime(b.time)} · ${esc(b.name)}<small>${esc(svcName(b)).slice(0, 40)}</small></a>`).join('') || '<span class="hint">—</span>'}</div>`;
  }).join('');
  return `<div class="row" style="align-items:center;justify-content:space-between"><h1 style="margin:0">Calendar</h1><div style="flex:0 0 auto;display:flex;gap:8px"><button class="btn sm" data-cal="-1">‹ Prev</button><button class="btn sm" data-cal="0">Today</button><button class="btn sm" data-cal="1">Next ›</button></div></div><br><div class="week">${html}</div>`;
}
document.addEventListener('click', (e) => { const c = e.target.closest('[data-cal]'); if (c) { calOffset = c.dataset.cal === '0' ? 0 : calOffset + +c.dataset.cal; route(); } });

/* ---------- new booking ---------- */
async function vWalkin() {
  const { services, sizes } = await api('/admin/services');
  const st = { size: 'S' };
  setTimeout(() => {
    const f = $('#wf'); if (!f) return;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(f);
      const body = Object.fromEntries(fd.entries());
      body.serviceIds = fd.getAll('svc'); body.homeService = !!fd.get('homeService');
      try { const b = await api('/admin/bookings', { method: 'POST', body }); location.hash = '#/b/' + b.ref; toast('Created ' + b.ref); } catch (ex) { $('#we').textContent = ex.message; }
    };
  });
  return `<h1>New booking</h1><p class="muted">For walk-ins and phone bookings. Capacity limits are not enforced for staff.</p>
    <form id="wf" class="card" style="max-width:720px"><div class="row"><div><label>Name</label><input name="name" required></div><div><label>Phone</label><input name="phone" type="tel" required></div></div>
    <div class="row"><div><label>Car make &amp; model</label><input name="make"></div><div><label>Plate</label><input name="plate"></div></div>
    <label>Vehicle size</label><select name="size">${sizes.map((z) => `<option value="${z.id}">${z.id} · ${z.label} (${esc(z.hint)})</option>`).join('')}</select>
    <label>Services</label>${services.map((s) => `<label class="chk"><input type="checkbox" name="svc" value="${s.id}"> ${esc(s.name)}</label>`).join('')}
    <div class="row"><div><label>Date</label><input type="date" name="date" value="${todayStr()}" required></div><div><label>Time</label><input type="time" name="time" value="09:00" required></div><div><label>Status</label><select name="status"><option value="confirmed">Confirmed</option><option value="approved">Approved</option><option value="pending">Pending</option><option value="in_service">In service</option></select></div></div>
    <label class="chk"><input type="checkbox" name="homeService"> Home service</label><label>Address (home service)</label><input name="address">
    <label>Notes</label><textarea name="notes"></textarea><div class="err" id="we"></div><button class="btn primary" style="margin-top:14px">Create booking</button></form>`;
}

/* ---------- booking detail ---------- */
const QR = (b, S) => {
  const biz = S.business || {}, link = `${location.origin}/track/${b.ref}`, nm = String(b.name).split(' ')[0];
  const bal = Math.max(b.totals.balance, 0).toLocaleString('en-PH'), when = `${fmtDate(b.date)} ${fmtTime(b.time)}`;
  const map = biz.mapLink || (biz.address ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(biz.address) : '');
  const hi = `Hi ${nm}, this is CGR Carwash & Autodetailing. `;
  return [
    ['received', 'Booking received', ['pending'], `${hi}We received your booking ${b.ref}. Our staff will review it and call you soon. Track it here: ${link}`],
    ['approved', 'Approved - will call', ['approved'], `${hi}Your booking ${b.ref} is APPROVED. Our staff will call you shortly to verify details and payment. Track: ${link}`],
    ['confirmed', 'Confirmed', ['confirmed'], `${hi}Your booking ${b.ref} is CONFIRMED for ${when}. ${biz.address ? 'Location: ' + biz.address + '. ' : ''}${map ? 'Map: ' + map + ' ' : ''}See you!`],
    ['reminder', 'Reminder', ['confirmed'], `${hi}Friendly reminder of your appointment ${when} (${b.ref}). Reply or call us if you need to reschedule.`],
    ['payment', 'Payment / deposit', ['approved', 'confirmed', 'ready'], `${hi}${b.deposit && !b.deposit.paid ? `To secure your slot for ${b.ref}, please send a deposit of ₱${b.deposit.amount.toLocaleString('en-PH')}.${b.deposit.note ? ' ' + b.deposit.note : ''} ` : ''}Balance for ${b.ref} is ₱${bal}. We accept Cash, GCash, Maya and Card.`],
    ['reschedule', 'Suggest new time', ['reschedule'], `${hi}We can't do ${b.ref} at that time. Please check our suggested time here: ${link}`],
    ['declined', 'Cannot accommodate', ['declined'], `${hi}Sorry, we cannot accommodate booking ${b.ref}. Please call us${biz.phone ? ' at ' + biz.phone : ''} so we can help you rebook.`],
    ['onway', 'Home service on the way', ['confirmed', 'in_service'], `${hi}Our team is on the way to your address for ${b.ref}. Please have the vehicle accessible. Thank you!`],
    ['late', 'Running late', ['confirmed', 'in_service'], `${hi}Sorry, we are running a little late for ${b.ref}. Thank you for your patience!`],
    ['inservice', 'Service started', ['in_service'], `${hi}We have started working on your vehicle (${b.ref}). We will message you once it's ready.`],
    ['ready', 'Ready for pickup', ['ready'], `${hi}Your vehicle (${b.ref}) is ready for pickup. Balance: ₱${bal}.${map ? ' Map: ' + map : ''}`],
    ['thanks', 'Thank you + review', ['completed'], `${hi}Thank you for choosing us! We'd love your feedback. Rate your service here: ${link}`],
    ['noshow', 'No-show follow up', ['cancelled'], `${hi}We missed you for ${b.ref} on ${when}. Would you like to rebook? Just reply or call us.`],
    ['faq-hours', 'FAQ: hours & location', [], `We are open ${Object.values(S.hours || {}).find((h) => !h.closed) ? `${fmtTime(Object.values(S.hours).find((h) => !h.closed).open)} - ${fmtTime(Object.values(S.hours).find((h) => !h.closed).close)}` : 'by schedule'}. ${biz.address ? 'Address: ' + biz.address + '. ' : ''}${map ? 'Map: ' + map : ''}`],
    ['faq-pay', 'FAQ: payment', [], 'We accept Cash, GCash, Maya, Card and Bank Transfer. Our staff will confirm the final amount after checking your vehicle.'],
    ['faq-time', 'FAQ: how long', [], 'Service time depends on your vehicle size and package, usually 1 to 4 hours. We will confirm when you book.'],
    ['faq-home', 'FAQ: home service', [], `Yes, we offer home service${S.homeServiceFee ? ' with a fee of ₱' + S.homeServiceFee : ''}. Please share your address and pin your location when booking.`],
  ];
};
const DEFAULT_ADDONS = [{ name: 'Pet hair removal', price: 300 }, { name: 'Heavy dirt surcharge', price: 200 }, { name: 'Odor / smoke treatment', price: 500 }, { name: 'Engine bay wash', price: 400 }, { name: 'Express service (rush)', price: 150 }];
let ADDONS = DEFAULT_ADDONS;
let INV = null, QRS = null;
function calcTotals(inv) {
  const sub = inv.lines.reduce((a, l) => a + l.qty * l.price, 0);
  let d = inv.discount.type === 'percent' ? sub * inv.discount.value / 100 : +inv.discount.value || 0;
  d = Math.min(Math.max(d, 0), sub);
  const vat = (sub - d) * (inv.vatPercent || 0) / 100;
  return { sub, d, vat, total: sub - d + vat };
}
function invEditor() {
  const t = calcTotals(INV);
  return `<div id="inv">${INV.lines.map((l, i) => `<div class="inv-line"><input data-l="${i}" data-k="desc" value="${esc(l.desc)}" aria-label="Description"><input data-l="${i}" data-k="qty" type="number" min="0" step="1" value="${l.qty}" aria-label="Qty"><input data-l="${i}" data-k="price" type="number" step="0.01" value="${l.price}" aria-label="Price"><button class="btn sm" data-rl="${i}" aria-label="Remove">✕</button></div>`).join('')}
    <div class="muted small" style="margin:10px 0 4px">Quick add-ons</div><div class="row" style="gap:6px">${ADDONS.map((a, i) => `<button type="button" class="btn sm" data-addon="${i}">+ ${esc(a.name)}${a.price ? ' · ' + peso(a.price) : ''}</button>`).join('')}<button class="btn sm" data-addline>+ Custom line</button></div>
    <p class="muted small">For a discount or deduction, enter a negative price on a line.</p>
    <div class="row" style="margin-top:12px"><div><label>Discount</label><div class="row" style="flex-wrap:nowrap"><select data-d="type" style="max-width:90px"><option value="amount" ${INV.discount.type === 'amount' ? 'selected' : ''}>₱</option><option value="percent" ${INV.discount.type === 'percent' ? 'selected' : ''}>%</option></select><input data-d="value" type="number" min="0" step="0.01" value="${INV.discount.value}"></div></div>
    <div><label>VAT %</label><input data-vat type="number" min="0" step="0.5" value="${INV.vatPercent}"></div></div>
    <label>Note on invoice</label><input data-notes value="${esc(INV.notes)}" placeholder="e.g. Price may change after inspection">
    <label class="chk"><input type="checkbox" data-vis ${INV.visible ? 'checked' : ''}> Show invoice to customer on track page</label>
    <table style="margin-top:8px"><tr><td class="muted">Subtotal</td><td class="num">${peso(t.sub)}</td></tr>${t.d ? `<tr><td class="muted">Discount</td><td class="num">${peso(-t.d)}</td></tr>` : ''}${t.vat ? `<tr><td class="muted">VAT</td><td class="num">${peso(t.vat)}</td></tr>` : ''}<tr class="total"><td>Total</td><td class="num">${peso(t.total)}</td></tr></table>
    <button class="btn primary" data-saveinv style="margin-top:10px">Save invoice</button></div>`;
}
async function vBooking(ref) {
  const b = await api('/admin/bookings/' + ref);
  INV = JSON.parse(JSON.stringify(b.invoice));
  const t = b.totals, phone = esc(b.phone);
  const flow = { pending: [['approved', 'Approve', 1], ['propose', 'Propose time'], ['declined', 'Decline', 0, 1]], approved: [['confirmed', 'Confirm booking', 1], ['propose', 'Propose time'], ['declined', 'Decline', 0, 1]], confirmed: [['in_service', 'Start service', 1]], in_service: [['ready', 'Mark ready', 1]], ready: [['completed', 'Complete', 1]], reschedule: [['approved', 'Approve original time'], ['declined', 'Decline', 0, 1]] }[b.status] || [];
  const S = (await api('/admin/settings')).settings;
  QRS = QR(b, S);
  ADDONS = S.addons || DEFAULT_ADDONS;
  const rec = QRS.find((q) => q[2].includes(b.status)) || QRS[0];
  const sorted = [rec, ...QRS.filter((q) => q !== rec)];
  const photoGrid = (k) => (b.photos || []).filter((p) => p.kind === k).map((p) => `<div class="ph"><img src="${esc(p.url)}" alt="${k}"><button class="btn sm" data-delph="${p.id}" aria-label="Delete photo">✕</button></div>`).join('');
  const tpl = null;
  return `<div data-ref="${b.ref}" data-status="${b.status}" data-dur="${b.durationHours}" id="bd">
    <div class="row" style="align-items:center;justify-content:space-between;margin-top:6px"><div><h1 style="margin:0">${esc(b.name)}</h1><div class="muted">${esc(b.ref)} ${badge(b.status)}</div></div>
    <div style="flex:0 0 auto;display:flex;gap:8px;flex-wrap:wrap">${flow.map(([s, l, p, d]) => `<button class="btn ${p ? 'primary' : ''} ${d ? 'danger' : ''}" data-st="${s}">${l}</button>`).join('')}</div></div>
    ${(() => { const ST = ['pending', 'approved', 'confirmed', 'in_service', 'ready', 'completed'], LB = ['Pending', 'Approved', 'Confirmed', 'In service', 'Ready', 'Done'], i = ST.indexOf(b.status); return i < 0 ? '' : `<div class="steps">${ST.map((s, k) => `<div class="step ${k < i ? 'done' : ''} ${k === i ? 'cur' : ''}"><i></i><span>${LB[k]}</span></div>`).join('')}</div>`; })()}
    <div class="cols" style="margin-top:18px"><div class="stack">
      <div class="card"><h3>Customer &amp; schedule</h3><dl class="kv"><dt>Phone</dt><dd>${phone}</dd>${b.email ? `<dt>Email</dt><dd>${esc(b.email)}</dd>` : ''}<dt>Vehicle</dt><dd>${esc([b.vehicle.make, b.vehicle.plate].filter(Boolean).join(' · ') || '—')} (${b.size})</dd><dt>Schedule</dt><dd>${fmtDate(b.date)} · ${fmtTime(b.time)} · ~${b.durationHours}h</dd>${b.startedAt ? `<dt>Started</dt><dd>${fmtStamp(b.startedAt)}</dd>` : ''}${b.finishedAt ? `<dt>Finished</dt><dd>${fmtStamp(b.finishedAt)}</dd>` : ''}<dt>Duration</dt><dd><b>${b.durationHours}h</b> <span class="row" style="display:inline-flex;gap:6px;flex-wrap:wrap;margin-left:6px"><button class="btn sm" data-dur="-0.5">-30m</button><button class="btn sm" data-dur="0.5">+30m</button><button class="btn sm" data-dur="1">+1h</button><button class="btn sm" data-dur="set">Set&hellip;</button></span></dd>${b.proposed ? `<dt>Proposed</dt><dd>${fmtDate(b.proposed.date)} ${fmtTime(b.proposed.time)}</dd>` : ''}${b.homeService ? `<dt>Home service</dt><dd>${esc(b.address || '—')}${b.geo ? `<br><a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${b.geo.lat},${b.geo.lng}">📍 Open in Google Maps</a><br><iframe class="mapframe" title="Customer location" loading="lazy" referrerpolicy="no-referrer" src="https://maps.google.com/maps?q=${b.geo.lat},${b.geo.lng}&z=17&output=embed"></iframe>` : '<br><a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(b.address || '') + '">Search address in Google Maps</a> <span class="muted small">(no pin shared)</span>'}</dd>` : ''}${b.customerNote ? `<dt>Customer note</dt><dd>${esc(b.customerNote)}</dd>` : ''}</dl>
        <div class="row" style="margin-top:14px"><a class="btn" href="tel:${phone}">📞 Call</a><a class="btn" href="sms:${phone}">💬 SMS</a>${b.email ? `<a class="btn" href="mailto:${esc(b.email)}">✉ Email</a>` : ''}<button class="btn" data-resched>Change date/time</button></div></div>
      ${loyaltyCard(b)}
      <div class="card"><h3>Invoice <span class="tag">${t.payStatus}</span></h3>${invEditor()}
        <h3 style="margin-top:22px">Payments</h3>${b.invoice.payments.map((p, i) => `<div class="row" style="align-items:center"><span>${peso(p.amount)} · ${esc(p.method)} · ${fmtDate(p.date)}</span><button class="btn sm" style="flex:0 0 auto" data-rp="${i}">Remove</button></div>`).join('') || '<p class="muted small">No payments yet.</p>'}
        <div class="row" style="margin-top:8px"><input id="pamt" type="number" min="0" step="0.01" placeholder="Amount"><select id="pmeth"><option>Cash</option><option>GCash</option><option>Maya</option><option>Card</option><option>Bank Transfer</option></select><button class="btn" data-pay style="flex:0 0 auto">Record payment</button></div>
        <p class="muted small" style="margin-top:8px">Balance due: <b style="color:var(--text)">${peso(Math.max(t.balance, 0))}</b> of ${peso(t.total)}</p>
        ${b.deposit ? `<p class="small" style="margin-top:6px">Deposit (${b.deposit.percent}%): <b>${peso(b.deposit.amount)}</b> · ${b.deposit.paid ? '<span class="tag">✓ Received</span>' : `<span class="tag">Not received</span> <button class="btn sm" data-dep="${b.deposit.amount}">Record deposit</button>`}</p>` : ''}
        <a class="btn sm" target="_blank" href="/track/${b.ref}">View customer page / print invoice</a></div>
      ${CFGA.settings.inspectionEnabled === false ? '' : `<div class="card"><h3>Pre-inspection ${b.inspection && b.inspection.custSig ? '<span class="tag">✓ Signed</span>' : b.inspection ? '<span class="tag">Draft</span>' : ''}</h3><p class="muted small">Record the car's condition before service, with damage pins and customer signature.</p><a class="btn" href="#/inspect/${b.ref}">${b.inspection ? 'Open inspection' : 'Start inspection'}</a></div>`}</div>
    <div class="stack">
      <div class="card"><h3>Verification call</h3>${[['called', 'Called customer'], ['details', 'Details confirmed'], ['payment', 'Payment arranged']].map(([k, l]) => `<label class="chk"><input type="checkbox" data-ck="${k}" ${b.checklist[k] ? 'checked' : ''}> ${l}</label>`).join('')}
        <label>Contact log</label>${b.contactLog.map((c) => `<p class="small"><span class="muted">${fmtStamp(c.at)} · ${esc(c.by)}</span><br>${esc(c.text)}</p>`).join('')}
        <div class="row" style="flex-wrap:nowrap"><input id="logt" placeholder="e.g. Called 2:15 PM, confirmed"><button class="btn" data-log style="flex:0 0 auto">Add</button></div></div>
      <div class="card"><h3>Quick replies</h3><p class="muted small">Pick a reply, edit if needed, then send. Nothing is sent automatically.</p>
        <select id="qrsel">${sorted.map((q, i) => `<option value="${q[0]}">${i === 0 ? '★ Recommended: ' : ''}${q[1]}</option>`).join('')}</select>
        <textarea id="qrtxt" rows="5" style="margin-top:8px">${esc(rec[3])}</textarea>
        <div class="row" style="margin-top:8px"><button class="btn sm" data-qrcopy>Copy</button><a class="btn sm" id="qrsms" href="sms:${phone}?body=${encodeURIComponent(rec[3])}">SMS</a>${b.email ? `<a class="btn sm" id="qrmail" href="mailto:${esc(b.email)}?subject=${encodeURIComponent('CGR Carwash ' + b.ref)}&body=${encodeURIComponent(rec[3])}">Email</a>` : ''}</div></div>
      <div class="card"><h3>Before &amp; after photos</h3>
        <div class="muted small">Before</div><div class="photos">${photoGrid('before') || '<span class="muted small">None</span>'}</div>
        <div class="muted small" style="margin-top:8px">After</div><div class="photos">${photoGrid('after') || '<span class="muted small">None</span>'}</div>
        <div class="row" style="margin-top:10px"><label class="btn sm">+ Before<input type="file" accept="image/*" data-up="before" hidden></label><label class="btn sm">+ After<input type="file" accept="image/*" data-up="after" hidden></label></div></div>
      ${b.review ? `<div class="card"><h3>Customer review</h3><div class="stars on">${'★'.repeat(b.review.rating)}${'☆'.repeat(5 - b.review.rating)}</div>${b.review.comment ? `<p>${esc(b.review.comment)}</p>` : ''}</div>` : ''}
      <div class="card"><h3>Internal note</h3><textarea id="inote">${esc(b.adminNote)}</textarea><button class="btn sm" data-note style="margin-top:8px">Save note</button>
        <label>Set status manually</label><select id="stsel">${Object.entries(STATUS_LABEL).map(([k, l]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn sm danger" data-delbooking style="margin-top:14px">🗑 Delete booking</button></div>
      <div class="card"><h3>History</h3>${b.history.slice().reverse().map((h) => `<p class="small"><span class="muted">${fmtStamp(h.at)} · ${esc(h.by)}</span><br>${esc(h.text)}</p>`).join('')}</div>
    </div></div></div>`;
}

document.addEventListener('click', async (e) => {
  const bd = e.target.closest('#bd'); if (!bd) return;
  const ref = bd.dataset.ref, t = e.target;
  const go = async (body, msg) => { try { await act(ref, body); if (msg) toast(msg); refreshCounts(); route(); } catch (ex) { toast(ex.message); } };
  const st = t.closest('[data-st]');
  if (st) {
    const s = st.dataset.st;
    if (s === 'propose') return quickAction('propose', ref);
    if (s === 'confirmed' && !(bd.querySelectorAll('[data-ck]:checked').length === 3) && !confirm('The verification checklist is not complete. Confirm anyway?')) return;
    if (s === 'approved' && bd.dataset.status === 'pending') return quickAction('approve', ref);
    if (s === 'declined') return quickAction('decline', ref);
    return go({ action: 'status', status: s, note: '' }, 'Updated');
  }
  const du = t.closest('[data-dur]');
  if (du) {
    let h;
    if (du.dataset.dur === 'set') { const o = await ask('Job duration', `<label>Hours (e.g. 2.5)</label><input type="number" name="h" min="0.5" max="48" step="0.5" value="${bd.dataset.dur}" required>`); if (!o) return; h = +o.h; }
    else h = Math.max(0.5, +bd.dataset.dur + +du.dataset.dur);
    try { await act(ref, { action: 'duration', hours: h }); }
    catch (ex) { if (/clash/i.test(ex.message) && confirm(ex.message)) { try { await act(ref, { action: 'duration', hours: h, force: true }); } catch (e2) { return toast(e2.message); } } else return toast(ex.message); }
    toast('Duration updated'); route(); return;
  }
  if (t.closest('[data-resched]')) {
    const o = await ask('Change date / time', `<label>Date</label><input type="date" name="date" required><label>Time</label><input type="time" name="time" required>`);
    if (o) go({ action: 'schedule', ...o }, 'Schedule updated');
  }
  const l = t.closest('[data-log]'); if (l) { const v = $('#logt').value; if (v.trim()) go({ action: 'log', text: v }); }
  if (t.closest('[data-note]')) go({ action: 'note', text: $('#inote').value }, 'Saved');
  if (t.closest('[data-qrcopy]')) copy($('#qrtxt').value);
  if (t.closest('[data-delbooking]') && confirm(`Permanently delete booking ${ref}? This cannot be undone. (To keep a record, cancel it instead.)`)) {
    try { await api('/admin/bookings/' + ref, { method: 'DELETE' }); toast('Booking deleted'); refreshCounts(); location.hash = '#/bookings'; } catch (ex) { toast(ex.message); }
    return;
  }
  const dp = t.closest('[data-delph]');
  if (dp && confirm('Delete this photo?')) { try { await api(`/admin/bookings/${ref}/photos/${dp.dataset.delph}`, { method: 'DELETE' }); route(); } catch (ex) { toast(ex.message); } }
  const dep = t.closest('[data-dep]');
  if (dep) { const m = $('#pmeth').value; go({ action: 'payment', amount: dep.dataset.dep, method: m }, 'Deposit recorded'); }
  if (t.closest('[data-pay]')) go({ action: 'payment', amount: $('#pamt').value, method: $('#pmeth').value }, 'Payment recorded');
  const rp = t.closest('[data-rp]'); if (rp && confirm('Remove this payment?')) go({ action: 'removePayment', index: +rp.dataset.rp });
  const ad = t.closest('[data-addon]'); if (ad) { const a = ADDONS[+ad.dataset.addon]; INV.lines.push({ desc: a.name, qty: 1, price: a.price, kind: 'custom' }); $('#inv').outerHTML = invEditor(); }
  if (t.closest('[data-addline]')) { INV.lines.push({ desc: 'Custom charge', qty: 1, price: 0, kind: 'custom' }); $('#inv').outerHTML = invEditor(); }
  const rl = t.closest('[data-rl]'); if (rl) { INV.lines.splice(+rl.dataset.rl, 1); $('#inv').outerHTML = invEditor(); }
  if (t.closest('[data-saveinv]')) go({ action: 'invoice', lines: INV.lines, discount: INV.discount, vatPercent: INV.vatPercent, visible: INV.visible, notes: INV.notes }, 'Invoice saved');
});
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      resolve(c.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => reject(new Error('Could not read that image.'));
    img.src = u;
  });
}
document.addEventListener('change', async (e) => {
  const bd = e.target.closest('#bd'); if (!bd) return;
  const ref = bd.dataset.ref, t = e.target;
  if (t.id === 'qrsel') {
    const q = QRS.find((x) => x[0] === t.value); $('#qrtxt').value = q[3];
  }
  if (t.dataset.up && t.files[0]) {
    try { toast('Uploading…'); await api(`/admin/bookings/${ref}/photos`, { method: 'POST', body: { kind: t.dataset.up, data: await shrinkImage(t.files[0]) } }); toast('Photo added'); route(); } catch (ex) { toast(ex.message); }
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'qrtxt') return;
  const v = encodeURIComponent(e.target.value), s = $('#qrsms'), m = $('#qrmail');
  if (s) s.href = s.href.split('?')[0] + '?body=' + v;
  if (m) m.href = m.href.split('&body=')[0] + '&body=' + v;
});
document.addEventListener('change', (e) => {
  const bd = e.target.closest('#bd'); if (!bd) return;
  const ref = bd.dataset.ref, t = e.target;
  if (t.dataset.ck) act(ref, { action: 'checklist', [t.dataset.ck]: t.checked }).catch((x) => toast(x.message));
  if (t.id === 'stsel') act(ref, { action: 'status', status: t.value }).then(() => { toast('Status updated'); refreshCounts(); route(); });
});
document.addEventListener('input', (e) => {
  const t = e.target; if (!INV || !t.closest('#inv')) return;
  if (t.dataset.l != null) { const l = INV.lines[+t.dataset.l]; l[t.dataset.k] = t.dataset.k === 'desc' ? t.value : Number(t.value); }
  else if (t.dataset.d) INV.discount[t.dataset.d] = t.dataset.d === 'value' ? Number(t.value) : t.value;
  else if ('vat' in t.dataset) INV.vatPercent = Number(t.value);
  else if ('notes' in t.dataset) INV.notes = t.value;
  else if ('vis' in t.dataset) INV.visible = t.checked;
  const tt = calcTotals(INV); const tr = $('#inv table'); if (tr) tr.querySelector('.total .num').textContent = peso(tt.total);
});

/* ---------- services / settings / reports ---------- */
async function vServices() {
  const { services } = await api('/admin/services');
  const sizes = ['S', 'M', 'L', 'XL'], groups = ['Wash', 'Detailing', 'Coating', 'Add-on'];
  const card = (s, isNew) => `<details class="svcedit card" data-sid="${s.id}" ${isNew ? 'data-new="1" open' : ''}>
    <summary><b>${esc(s.name || 'New service')}</b> <span class="muted small">${esc(s.group || '')}${s.popular ? ' · Popular' : ''}${s.disabled ? ' · Hidden' : ''}</span></summary>
    <div class="row"><div><label>Name</label><input data-f="name" value="${esc(s.name)}"></div><div><label>Group</label><select data-f="group">${groups.map((g) => `<option ${g === s.group ? 'selected' : ''}>${g}</option>`).join('')}</select></div></div>
    <div class="row"><div><label>Tagline (short one-liner)</label><input data-f="tagline" value="${esc(s.tagline || '')}"></div><div><label>Warranty (optional)</label><input data-f="warranty" value="${esc(s.warranty || '')}"></div></div>
    <label>Description</label><textarea data-f="description" rows="3" placeholder="What is this service and what result will the customer get?">${esc(s.description || '')}</textarea>
    <label>What's included (one per line)</label><textarea data-f="includes" rows="5">${esc((s.includes || []).join('\n'))}</textarea>
    <label>Not included / notes</label><textarea data-f="notes" rows="2" placeholder="e.g. Heavy mud or pet hair may cost extra.">${esc(s.notes || '')}</textarea>
    <div class="row">${sizes.map((k) => `<div><label>Price ${k} (₱)</label><input type="number" min="0" data-p="${k}" value="${(s.prices || {})[k] || 0}"></div>`).join('')}<div><label>Hours</label><input type="number" min="1" data-f="hours" value="${s.hours || 1}"></div></div>
    <label>Price note (optional, replaces the price table, e.g. ₱700–800 depending on condition)</label><input data-f="priceNote" value="${esc(s.priceNote || '')}">
    <div class="row" style="margin-top:12px;align-items:center"><label class="chk" style="margin:0"><input type="checkbox" data-f="popular" ${s.popular ? 'checked' : ''}> Popular badge</label><label class="chk" style="margin:0"><input type="checkbox" data-f="disabled" ${s.disabled ? 'checked' : ''}> Hidden from customers</label><button type="button" class="btn sm danger" data-svdel style="flex:0 0 auto">Delete service</button></div></details>`;
  setTimeout(() => {
    const list = $('#svlist');
    $('#svadd').onclick = () => { list.insertAdjacentHTML('beforeend', card({ id: 'new' + Date.now(), group: 'Wash', prices: {}, hours: 1 }, true)); };
    list.onclick = (e) => {
      if (!e.target.closest('[data-svdel]')) return;
      const d = e.target.closest('details');
      if (!confirm('Delete this service? Existing bookings keep their invoice lines. (Tip: use "Hidden" to just stop customers from booking it.)')) return;
      if (d.dataset.new) d.remove(); else { d.dataset.remove = '1'; d.style.display = 'none'; }
    };
    $('#sf').onsubmit = async (e) => {
      e.preventDefault();
      const out = [...list.querySelectorAll('details')].map((d) => {
        const v = (n) => d.querySelector(`[data-f="${n}"]`);
        if (d.dataset.remove) return { id: d.dataset.sid, remove: true };
        return {
          id: d.dataset.sid, isNew: !!d.dataset.new, name: v('name').value, group: v('group').value, tagline: v('tagline').value, warranty: v('warranty').value,
          description: v('description').value, includes: v('includes').value.split('\n'), notes: v('notes').value, priceNote: v('priceNote').value,
          popular: v('popular').checked, disabled: v('disabled').checked, hours: +v('hours').value,
          prices: Object.fromEntries(sizes.map((k) => [k, +d.querySelector(`[data-p="${k}"]`).value])),
        };
      });
      try { await api('/admin/services', { method: 'PUT', body: { services: out } }); toast('Services saved'); route(true); } catch (ex) { toast(ex.message); }
    };
  });
  return `<h1>Services &amp; prices</h1><form id="sf"><div id="svlist" class="stack">${services.map((s) => card(s)).join('')}</div>
    <div class="row" style="margin-top:16px"><button type="button" class="btn" id="svadd" style="flex:0 0 auto">+ Add service</button><button class="btn primary" style="flex:0 0 auto">Save changes</button></div>
    <p class="muted small">Hours = estimated duration used for slot availability. Changing a service does not change existing bookings' prices.</p></form>`;
}
async function vPromos() {
  const { promos } = await api('/admin/promos');
  setTimeout(() => {
    $('#pf').onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target);
      try { await api('/admin/promos', { method: 'POST', body: Object.fromEntries(f) }); toast('Promo saved'); route(true); } catch (ex) { $('#pe').textContent = ex.message; }
    };
    $('#plist').onclick = async (e) => {
      const b = e.target.closest('button[data-code]'); if (!b) return;
      const code = b.dataset.code;
      if (b.dataset.act === 'del' && !confirm('Delete ' + code + '?')) return;
      await api('/admin/promos/' + code, { method: b.dataset.act === 'del' ? 'DELETE' : 'PUT' }); route(true);
    };
  });
  return `<h1>Promo codes</h1>
    <form id="pf" class="card stack" style="max-width:720px"><h3>New promo code</h3>
      <div class="row"><div><label>Code</label><input name="code" placeholder="SUMMER10" style="text-transform:uppercase" required></div><div><label>Type</label><select name="type"><option value="percent">Percent off (%)</option><option value="amount">Peso off (₱)</option></select></div><div><label>Value</label><input type="number" name="value" min="1" step="any" required></div></div>
      <div class="row"><div><label>Expires (optional)</label><input type="date" name="expires"></div><div><label>Max uses (0 = unlimited)</label><input type="number" name="maxUses" min="0" value="0"></div><div><label>Minimum spend ₱ (0 = none)</label><input type="number" name="minSpend" min="0" value="0"></div></div>
      <div class="err" id="pe"></div><button class="btn primary">Save promo</button>
      <p class="muted small">Saving an existing code updates it. The discount applies to services only, not the home service fee.</p></form>
    <div class="card" id="plist" style="margin-top:16px;overflow-x:auto"><table><thead><tr><th>Code</th><th>Discount</th><th>Used</th><th>Expires</th><th>Min</th><th></th></tr></thead><tbody>${promos.map((p) => `<tr><td><b>${esc(p.code)}</b> ${p.active ? '' : '<span class="muted small">(off)</span>'}</td><td>${p.type === 'percent' ? p.value + '%' : peso(p.value)}</td><td>${p.used || 0}${p.maxUses ? ' / ' + p.maxUses : ''}</td><td>${p.expires || '—'}</td><td>${p.minSpend ? peso(p.minSpend) : '—'}</td><td><button class="btn" data-code="${esc(p.code)}" data-act="tog">${p.active ? 'Turn off' : 'Turn on'}</button> <button class="btn" data-code="${esc(p.code)}" data-act="del">Delete</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No promo codes yet.</td></tr>'}</tbody></table></div>`;
}
async function vReports() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const from = q.get('from') || todayStr().slice(0, 8) + '01', to = q.get('to') || '9999-12-31';
  const r = await api(`/admin/reports?from=${from}&to=${to}`);
  const max = Math.max(1, ...r.byService.map((s) => s.count));
  const maxH = Math.max(1, ...r.byHour.map((s) => s.count));
  return `<h1>Reports</h1><form class="row" id="rf" style="margin-bottom:16px;align-items:end"><div><label>From</label><input type="date" name="from" value="${from}"></div><div><label>To</label><input type="date" name="to" value="${to === '9999-12-31' ? '' : to}"></div><button class="btn" style="flex:0 0 auto">Apply</button></form>
    <div class="stats"><div class="card stat"><span class="muted small">Bookings</span><b>${r.totalBookings}</b></div><div class="card stat"><span class="muted small">Completed</span><b>${r.completed}</b></div><div class="card stat"><span class="muted small">Collected</span><b>${peso(r.revenueCollected)}</b></div><div class="card stat"><span class="muted small">Unpaid balance</span><b>${peso(r.unpaidBalance)}</b></div><div class="card stat"><span class="muted small">Discounts given</span><b>${peso(r.discounts)}</b></div><div class="card stat"><span class="muted small">Cancelled / declined</span><b>${r.cancelled} / ${r.declined}</b></div><div class="card stat"><span class="muted small">Rating</span><b>${r.reviewCount ? '★ ' + r.avgRating + ' (' + r.reviewCount + ')' : '—'}</b></div></div>
    <div class="cols"><div class="card"><h3>Most booked</h3>${r.byService.map((s) => `<p class="small" style="margin-bottom:2px">${esc(s.name)} · ${s.count}</p><div class="bar"><i style="width:${s.count / max * 100}%"></i></div>`).join('') || '<p class="muted">No data</p>'}</div>
    <div class="card"><h3>Busy hours</h3>${r.byHour.map((s) => `<p class="small" style="margin-bottom:2px">${fmtTime(s.hour)} · ${s.count}</p><div class="bar"><i style="width:${s.count / maxH * 100}%"></i></div>`).join('') || '<p class="muted">No data</p>'}</div></div>`;
}
document.addEventListener('submit', (e) => { if (e.target.id === 'rf') { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/reports?from=${f.get('from')}&to=${f.get('to') || ''}`; } });

async function vSettings() {
  const s = (await api('/admin/settings')).settings; CFGA.settings = s;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  setTimeout(() => {
    $('#setf').onsubmit = async (e) => {
      e.preventDefault();
      const g = (n) => $(`[name="${n}"]`);
      const hours = {}; for (let d = 0; d < 7; d++) hours[d] = { open: g('o' + d).value, close: g('c' + d).value, closed: g('x' + d).checked };
      const body = { business: { name: g('bname').value, phone: g('bphone').value, address: g('baddr').value, facebook: g('bfb').value, mapLink: g('bmap').value }, blockedPhones: g('blocked').value, addons: g('addons').value, hours, emailProvider: g('eprov').value, emailApiKey: g('ekey').value, emailFrom: g('efrom').value, googleClientId: g('gid').value, appleClientId: g('aid').value, loyaltyGoal: +g('lgoal').value, loyaltyReward: g('lrew').value, loyaltyNote: g('lnote').value, loyaltyEnabled: g('lon').checked, bays: +g('bays').value, vatPercent: +g('vat').value, homeServiceNote: g('hsn').value, homeServiceFee: +g('hsf').value || 0, depositPercent: +g('dpct').value || 0, depositNote: g('dnote').value, inspectionEnabled: g('inspon').checked, inspectionOnTrack: g('inspshow').checked, blackout: g('blackout').value.split(/[\s,]+/).filter(Boolean) };
      try { CFGA.settings = (await api('/admin/settings', { method: 'PUT', body: { settings: body } })).settings; toast('Settings saved'); } catch (ex) { toast(ex.message); }
    };
    $('#etest').onclick = async () => {
      const to = $('#etto').value.trim();
      if (!to) return toast('Enter an email to send the test to');
      try { await api('/admin/email/test', { method: 'POST', body: { to } }); toast('Test email sent. Check the inbox and spam folder.'); } catch (ex) { toast(ex.message); }
    };
    $('#pwf').onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target);
      try { await api('/admin/password', { method: 'POST', body: { current: f.get('current'), next: f.get('next') } }); toast('Password changed'); e.target.reset(); } catch (ex) { $('#pwe').textContent = ex.message; }
    };
  });
  return `<h1>Settings</h1><form id="setf" class="card stack" style="max-width:720px"><h3>Business</h3>
    <div><label>Name</label><input name="bname" value="${esc(s.business.name)}"></div>
    <div class="row"><div><label>Phone (shown to customers)</label><input name="bphone" value="${esc(s.business.phone)}"></div><div><label>Facebook / Messenger link</label><input name="bfb" value="${esc(s.business.facebook)}"></div></div>
    <div><label>Address</label><input name="baddr" value="${esc(s.business.address)}"></div>
    <div><label>Google Maps pin link (open Google Maps, find your shop, Share, Copy link)</label><input name="bmap" placeholder="https://maps.app.goo.gl/..." value="${esc(s.business.mapLink || '')}"></div>
    <h3>Opening hours</h3>${days.map((d, i) => `<div class="row" style="align-items:center"><span style="min-width:100px;flex:0 0 100px">${d}</span><input type="time" name="o${i}" value="${s.hours[i].open}"><input type="time" name="c${i}" value="${s.hours[i].close}"><label class="chk" style="margin:0;flex:0 0 90px"><input type="checkbox" name="x${i}" ${s.hours[i].closed ? 'checked' : ''}> Closed</label></div>`).join('')}
    <div class="row"><div><label>Bays / cars at the same time</label><input type="number" min="1" name="bays" value="${s.bays}"></div><div><label>VAT % (0 = none)</label><input type="number" min="0" step="0.5" name="vat" value="${s.vatPercent}"></div></div>
    <div><label>Blackout dates (YYYY-MM-DD, separated by comma or space)</label><textarea name="blackout">${esc(s.blackout.join(', '))}</textarea></div>
    <div class="row"><div><label>Deposit % to secure a booking (0 = off)</label><input type="number" min="0" max="100" name="dpct" value="${s.depositPercent || 0}"></div><div><label>Deposit payment instructions (e.g. GCash number)</label><input name="dnote" value="${esc(s.depositNote || '')}"></div></div>
    <div class="row"><label class="chk"><input type="checkbox" name="inspon" ${s.inspectionEnabled !== false ? 'checked' : ''}> Use pre-inspection checklist</label><label class="chk"><input type="checkbox" name="inspshow" ${s.inspectionOnTrack ? 'checked' : ''}> Show inspection on customer track page by default</label></div>
    <div class="row"><div><label>Home service fee (₱, 0 = staff quotes later)</label><input type="number" min="0" name="hsf" value="${s.homeServiceFee || 0}"></div><div><label>Home service note</label><input name="hsn" value="${esc(s.homeServiceNote)}"></div></div>
    <div><label>Invoice add-ons (one per line: Name | Price). Shown as quick buttons on each invoice.</label><textarea name="addons" rows="5">${esc((s.addons || DEFAULT_ADDONS).map((a) => a.name + ' | ' + a.price).join('\n'))}</textarea></div>
    <div><label>Blocked phone numbers (fake bookers, separated by comma or space)</label><textarea name="blocked">${esc((s.blockedPhones || []).join(', '))}</textarea></div>
    <h3>Email sign-in</h3>
    <p class="muted small" style="margin:0">Customers sign in with a 6-digit code sent by email. Save settings first, then send a test.</p>
    <div class="row"><div><label>Provider</label><select name="eprov"><option value="">Not set</option><option value="brevo" ${s.emailProvider === 'brevo' ? 'selected' : ''}>Brevo (300/day free)</option><option value="resend" ${s.emailProvider === 'resend' ? 'selected' : ''}>Resend (3000/month free)</option></select></div><div><label>API key</label><input type="password" name="ekey" autocomplete="new-password" value="${esc(s.emailApiKey || '')}"></div></div>
    <div><label>From address (verified sender, e.g. CGR Carwash &lt;hello@yourdomain.com&gt;)</label><input name="efrom" autocomplete="off" value="${esc(s.emailFrom || '')}"></div>
    <div class="row" style="align-items:flex-end"><div><label>Send test email to</label><input type="email" id="etto" autocomplete="off"></div><button type="button" class="btn" id="etest" style="flex:0 0 auto">Send test email</button></div>
    <h3>Customer sign-in &amp; loyalty</h3>
    <div class="row"><div><label>Google client ID</label><input name="gid" autocomplete="off" value="${esc(s.googleClientId || '')}"></div><div><label>Apple Services ID</label><input name="aid" autocomplete="off" value="${esc(s.appleClientId || '')}"></div></div>
    <div class="row"><div><label>Stamps needed</label><input type="number" min="1" max="50" name="lgoal" value="${s.loyaltyGoal || 5}"></div><div><label>Reward</label><input name="lrew" value="${esc(s.loyaltyReward || 'Free Interior Detail')}"></div></div>
    <div><label>Loyalty terms</label><input name="lnote" value="${esc(s.loyaltyNote || '')}"></div>
    <label class="chk"><input type="checkbox" name="lon" ${s.loyaltyEnabled !== false ? 'checked' : ''}> Loyalty program enabled</label>
    <button class="btn primary">Save settings</button></form>
    <form id="pwf" class="card" style="max-width:720px;margin-top:16px"><h3>Change password</h3><label>Current password</label><input type="password" name="current" autocomplete="current-password" required><label>New password (min 8)</label><input type="password" name="next" autocomplete="new-password" minlength="8" required><div class="err" id="pwe"></div><button class="btn" style="margin-top:12px">Change password</button></form>`;
}

/* ---------- loyalty ---------- */
let LQ = '';
async function vLoyalty(token) {
  return token ? vCard(token) : vLoyaltyList();
}
async function vLoyaltyList() {
  const r = await api('/admin/loyalty?q=' + encodeURIComponent(LQ));
  const L = r.settings;
  setTimeout(() => {
    const go2 = () => { LQ = $('#lq').value.trim(); route(); };
    $('#lq').onkeydown = (e) => { if (e.key === 'Enter') go2(); };
    $('#lgo').onclick = go2;
    $('#lscan').onclick = async () => {
      if (!('BarcodeDetector' in window)) return toast('Scanning is not supported in this browser. Use your phone camera to scan the customer QR code.');
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const v = document.createElement('video'); v.srcObject = stream; v.setAttribute('playsinline', ''); await v.play();
        dlg.innerHTML = '<div id="scanbox"></div><div class="row" style="margin-top:12px"><button type="button" class="btn" data-x>Cancel</button></div>';
        dlg.querySelector('#scanbox').appendChild(v); v.style.width = '100%';
        let stop = false;
        const end = () => { stop = true; stream.getTracks().forEach((t) => t.stop()); dlg.close(); };
        dlg.querySelector('[data-x]').onclick = end; dlg.oncancel = () => { stop = true; stream.getTracks().forEach((t) => t.stop()); };
        dlg.showModal();
        const det = new BarcodeDetector({ formats: ['qr_code'] });
        while (!stop) {
          const codes = await det.detect(v).catch(() => []);
          const m = codes.map((c) => /#\/loyalty\/([A-Za-z0-9_-]+)/.exec(c.rawValue)).find(Boolean);
          if (m) { end(); location.hash = '#/loyalty/' + m[1]; return; }
          await new Promise((ok) => setTimeout(ok, 300));
        }
      } catch { if (stream) stream.getTracks().forEach((t) => t.stop()); toast('Could not open the camera. Use your phone camera to scan the customer QR code.'); }
    };
    $('#lsf').onsubmit = async (e) => {
      e.preventDefault();
      const g = (n) => $(`#lsf [name="${n}"]`);
      try { await api('/admin/settings', { method: 'PUT', body: { settings: { loyaltyGoal: +g('goal').value, loyaltyReward: g('reward').value, loyaltyNote: g('note').value, loyaltyEnabled: g('on').checked } } }); toast('Loyalty settings saved'); route(); } catch (ex) { toast(ex.message); }
    };
  });
  return `<h1>Loyalty</h1>
    <div class="card"><div class="row" style="flex-wrap:nowrap"><input id="lq" placeholder="Search name, email, phone or code" value="${esc(LQ)}"><button class="btn" id="lgo" style="flex:0 0 auto">Search</button><button class="btn primary" id="lscan" style="flex:0 0 auto">Scan QR</button></div>
    <p class="muted small">${r.total} member${r.total === 1 ? '' : 's'}. Customers sign in on the website (Account) to get a card.</p>
    ${r.customers.map((c) => `<a class="brow" href="#/loyalty/${c.token}"><div><b>${esc(c.name)}</b><div class="muted small">${esc(c.email || c.phone || '')} &middot; ${esc(c.code)}</div></div><span class="tag">${c.stamps}/${L.goal}${c.ready ? ' &#127873; ready' : ''}</span></a>`).join('') || '<p class="muted">No customers found.</p>'}</div>
    <form id="lsf" class="card stack" style="max-width:720px;margin-top:16px"><h3>Loyalty settings</h3>
    <div class="row"><div><label>Stamps needed</label><input type="number" min="1" max="50" name="goal" value="${L.goal}"></div><div><label>Reward</label><input name="reward" value="${esc(L.reward)}"></div></div>
    <div><label>Terms shown to customers</label><textarea name="note" rows="3">${esc(L.note)}</textarea></div>
    <label class="chk"><input type="checkbox" name="on" ${L.enabled ? 'checked' : ''}> Loyalty program enabled</label><button class="btn primary">Save</button></form>`;
}
async function vCard(token) {
  const r = await api('/admin/loyalty/' + encodeURIComponent(token));
  const c = r.card, cu = r.customer;
  setTimeout(() => {
    const post = async (body, msg) => { try { await api('/admin/loyalty/' + encodeURIComponent(token), { method: 'POST', body }); toast(msg); route(); } catch (ex) { toast(ex.message); } };
    $('#ladd').onclick = () => post({ action: 'add' }, 'Stamp added');
    $('#lrem').onclick = () => post({ action: 'remove' }, 'Stamp removed');
    $('#lred').onclick = async () => {
      const o = await ask('Redeem reward', `<p>${esc(c.reward)} for ${esc(cu.name)}. This uses ${c.goal} stamps.</p><label>Note (optional)</label><input name="note">`, 'Redeem');
      if (o) post({ action: 'redeem', note: o.note }, 'Reward redeemed');
    };
  });
  return `<h1 style="margin:6px 0">${esc(cu.name)}</h1><div class="muted">${esc(cu.email || '')} ${cu.phone ? '&middot; ' + esc(cu.phone) : ''} &middot; ${esc(cu.code)} &middot; ${esc(cu.provider)}${cu.referredBy ? ' &middot; referred by ' + esc(cu.referredBy) : ''}</div>
    <div class="cols" style="margin-top:18px"><div class="stack"><div class="card"><h3>Card: ${c.stamps} / ${c.goal} ${c.ready ? '<span class="tag">Reward ready</span>' : ''}</h3>
      <div class="lc-stamps" style="grid-template-columns:repeat(${Math.min(c.goal, 7)},1fr)">${Array.from({ length: c.goal }, (_, i) => `<div class="lc-s ${i < c.stamps ? 'f' : ''}">${i < c.stamps ? '&#10003;' : i + 1}</div>`).join('')}</div>
      <p class="muted small">${esc(c.reward)}</p>
      <div class="row"><button class="btn primary" id="ladd">+ Stamp</button><button class="btn" id="lrem">&minus; Stamp</button><button class="btn ${c.ready ? 'primary' : ''}" id="lred" ${c.ready ? '' : 'disabled'}>Redeem reward</button></div></div>
      <div class="card"><h3>Recent bookings</h3>${r.bookings.map((b) => `<a class="brow" href="#/b/${esc(b.ref)}"><div><b>${esc(b.services)}</b><div class="muted small">${esc(b.ref)} &middot; ${fmtDate(b.date)}</div></div>${badge(b.status)}</a>`).join('') || '<p class="muted small">None</p>'}</div></div>
    <div class="stack"><div class="card"><h3>History</h3>${c.log.map((l) => `<p class="small" style="display:flex;justify-content:space-between;gap:8px"><span>${esc(l.text)}<br><span class="muted">${fmtStamp(l.at)}</span></span><span class="tag">${l.delta > 0 ? '+' : ''}${l.delta}</span></p>`).join('') || '<p class="muted small">Nothing yet</p>'}</div>
    <div class="card"><h3>Referrals</h3>${r.referrals.map((x) => `<p class="small">${esc(x.name)} <span class="muted">${x.done ? '&middot; 1st job done' : '&middot; waiting'}</span></p>`).join('') || '<p class="muted small">None</p>'}</div></div></div>`;
}

const loyaltyCard = (b) => {
  const l = b.loyalty;
  if (!l || !l.enabled) return '';
  return `<div class="card"><h3>Loyalty <a class="tag" href="#/loyalty/${l.token}">${esc(l.name)}</a></h3><p style="margin:0">Stamps: <b>${l.stamps} / ${l.goal}</b> ${b.status === 'completed' ? '' : '<span class="muted small">(stamp is added when completed)</span>'}</p>${l.ready && !l.applied ? `<button class="btn sm primary" data-lredeem="${l.token}" style="margin-top:8px">Redeem on this invoice: ${esc(l.reward)}</button>` : l.applied ? '<p class="muted small" style="margin:8px 0 0">Reward applied to this invoice.</p>' : ''}</div>`;
};
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-lredeem]'); if (!t) return;
  const ref = $('#bd') && $('#bd').dataset.ref; if (!ref) return;
  t.disabled = true;
  try { await api('/admin/loyalty/' + t.dataset.lredeem, { method: 'POST', body: { action: 'redeem', ref } }); toast('Reward applied'); route(); } catch (ex) { toast(ex.message); t.disabled = false; }
});
/* ---------- pre-inspection ---------- */
const BODY_TYPES = { sedan: 'Sedan', hatchback: 'Hatchback', suv: 'SUV', auv: 'AUV / MPV', pickup: 'Pickup truck', van: 'Van / Minibus' };
const INSP_RECS = ['Full detail advised', 'Clay bar + polish advised', 'Ceramic coating advised', 'Headlight restoration advised', 'Interior deep clean advised', 'Pet hair removal extra charge', 'Pre-existing damage noted, not caused by service'];
let INSP = null, ACTIVE = 1, LOCK = false;
// top view: [length, windshield y1, y2, rear glass y1, y2, bed y]
function drawInsp() {
  const dia = $('#idia'), chk = $('#ichk'); if (!dia || !chk) return;
  const pins = INSP.pins.map((p, i) => p.view === 'sheet' ? `<i class="pin" data-pi="${i}" style="left:${p.x}%;top:${p.y}%">${p.n}</i>` : '').join('');
  dia.innerHTML = `<div class="vw" data-view="sheet"><img src="/img/insp/${INSP.body}.jpg" alt="${esc(BODY_TYPES[INSP.body] || '')} inspection sheet" draggable="false">${pins}</div>`;
  chk.innerHTML = INSP_ITEMS.concat(['']).map((l, i) => {
    const n = i + 1, v = INSP.items[n], cnt = INSP.pins.filter((p) => p.n === n).length;
    return `<div class="irow"><button type="button" class="inum ${ACTIVE === n ? 'on' : ''}" data-n="${n}" title="Select to place damage pins">${n}</button><span class="il">${n === 31 ? `<input id="icust" class="icust" maxlength="60" placeholder="Custom item (type here)" value="${esc(INSP.custom || '')}" ${LOCK ? 'disabled' : ''}>` : esc(l)}${cnt ? ` <span class="muted small">· ${cnt} pin${cnt > 1 ? 's' : ''}</span>` : ''}</span><span class="cond">${[['g', 'Good'], ['m', 'Mod'], ['p', 'Poor']].map(([k, t]) => `<button type="button" class="c-${k} ${v === k ? 'on' : ''}" data-i="${n}" data-v="${k}">${t}</button>`).join('')}</span></div>`;
  }).join('');
}
function initSig() {
  $$('.sigc').forEach((c) => {
    if (c.dataset.img) return;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.strokeStyle = '#000'; x.lineWidth = 2.5; x.lineCap = 'round';
    let down = false;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    c.onpointerdown = (e) => { down = true; c.setPointerCapture(e.pointerId); const [a, b] = pos(e); x.beginPath(); x.moveTo(a, b); c.dataset.drawn = '1'; };
    c.onpointermove = (e) => { if (!down) return; const [a, b] = pos(e); x.lineTo(a, b); x.stroke(); };
    c.onpointerup = c.onpointercancel = () => { down = false; };
  });
}
async function vInspect(ref) {
  const b = await api('/admin/bookings/' + ref);
  const ins = b.inspection || {};
  LOCK = !!ins.custSig;
  INSP = { body: ins.body || { S: 'hatchback', M: 'sedan', L: 'suv', XL: 'van' }[b.size] || 'sedan', items: { ...(ins.items || {}) }, custom: ins.custom || '', pins: [...(ins.pins || [])] };
  ACTIVE = 1;
  const dis = LOCK ? 'disabled' : '';
  const sig = (id, img, label) => `<div><label>${label}</label>${img ? `<img class="sigimg" src="${img}" alt="${label}">` : `<canvas class="sigc" id="${id}" width="320" height="110"></canvas><button type="button" class="btn sm noprint" data-sigclear="${id}">Clear</button>`}</div>`;
  setTimeout(() => { drawInsp(); if (!LOCK) initSig(); });
  const v = b.vehicle || {};
  return `<div id="ib" data-ref="${b.ref}">
    <div class="printhead"><img src="/img/logo-full.png" alt="CGR" style="height:44px"><div><b>CGR Carwash &amp; Autodetailing</b><br><span class="small">Pre-Inspection Checklist</span></div></div>
    <div class="row noprint" style="align-items:center;justify-content:space-between;margin-top:6px"><h1 style="margin:0">Pre-inspection ${LOCK ? '<span class="tag">✓ Signed &amp; locked</span>' : ''}</h1><div style="flex:0 0 auto;display:flex;gap:8px"><button class="btn" data-print>🖨 Print / PDF</button>${LOCK ? '<button class="btn danger" data-unlock>Unlock to edit</button>' : ''}</div></div>
    <div class="card" style="margin-top:12px"><dl class="kv"><dt>Order</dt><dd>${esc(b.ref)}</dd><dt>Customer</dt><dd>${esc(b.name)}</dd><dt>Vehicle</dt><dd>${esc([v.make, v.plate].filter(Boolean).join(' · ') || '—')} (size ${b.size})</dd><dt>Date</dt><dd>${fmtDate(b.date)}</dd></dl>
      <div class="row"><div><label>Vehicle type (changes the photo)</label><select id="ibody" ${dis}>${Object.entries(BODY_TYPES).map(([k, l]) => `<option value="${k}" ${INSP.body === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div><label>Detailer</label><input id="idet" value="${esc(ins.detailer || '')}" ${dis}></div><div><label>Mileage (optional)</label><input id="imil" value="${esc(ins.mileage || '')}" ${dis}></div></div></div>
    <div class="card"><label class="chk noprint"><input type="checkbox" id="ishare" ${(ins.showCust !== undefined ? ins.showCust : CFGA.settings.inspectionOnTrack) ? 'checked' : ''}> Show this inspection on the customer's track page</label></div>
    <div class="card"><h3>Damage map</h3><p class="muted small noprint">${LOCK ? 'Locked.' : 'Select a number on the checklist, then tap the photo to drop a pin. Tap a pin to remove it.'}</p><div id="idia"></div></div>
    <div class="card"><h3>Condition <span class="muted small">· Good / Moderate / Poor</span></h3><div id="ichk"></div></div>
    <div class="card"><label>Notes</label><textarea id="inotes" rows="3" ${dis}>${esc(ins.notes || '')}</textarea>
      <label>Recommendations</label><textarea id="irecs" rows="3" ${dis}>${esc(ins.recs || '')}</textarea>
      ${LOCK ? '' : `<div class="noprint" style="margin-top:6px">${INSP_RECS.map((r, i) => `<button type="button" class="btn sm" data-rec="${i}" style="margin:0 6px 6px 0">+ ${esc(r)}</button>`).join('')}</div>`}</div>
    <div class="card"><p class="small">We have checked these qualities to acknowledge their presence and condition prior to service.</p><div class="row">${sig('sigc', ins.custSig, 'Customer signature')}${sig('sigd', ins.detSig, 'Detailer signature')}</div>
      ${LOCK ? `<p class="muted small">Signed ${fmtStamp(ins.signedAt)}</p>` : '<div class="row noprint" style="margin-top:12px"><button class="btn" data-isave style="flex:0 0 auto">Save draft</button><button class="btn primary" data-isign style="flex:0 0 auto">Sign &amp; lock</button></div><p class="muted small noprint">Signing locks the record. Drafts do not keep signatures.</p>'}</div></div>`;
}
document.addEventListener('click', async (e) => {
  const ib = e.target.closest('#ib'); if (!ib) return;
  const t = e.target, ref = ib.dataset.ref;
  if (t.closest('[data-print]')) return window.print();
  if (t.closest('[data-unlock]')) {
    if (!confirm('Unlock this inspection? The signatures will be cleared and must be signed again.')) return;
    try { await act(ref, { action: 'inspection', unlock: true }); route(); } catch (ex) { toast(ex.message); }
    return;
  }
  if (LOCK) return;
  const clr = t.closest('[data-sigclear]');
  if (clr) { const c = document.getElementById(clr.dataset.sigclear), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); delete c.dataset.drawn; return; }
  const n = t.closest('[data-n]'); if (n) { ACTIVE = +n.dataset.n; return drawInsp(); }
  const cv = t.closest('[data-i]');
  if (cv) { const i = cv.dataset.i; if (INSP.items[i] === cv.dataset.v) delete INSP.items[i]; else INSP.items[i] = cv.dataset.v; return drawInsp(); }
  const rc = t.closest('[data-rec]');
  if (rc) { const a = $('#irecs'), r = INSP_RECS[+rc.dataset.rec]; a.value = (a.value ? a.value + '\n' : '') + r; return; }
  const pin = t.closest('[data-pi]');
  if (pin) { INSP.pins.splice(+pin.dataset.pi, 1); return drawInsp(); }
  const vw = t.closest('.vw');
  if (vw) {
    const r = vw.getBoundingClientRect();
    INSP.pins.push({ n: ACTIVE, view: 'sheet', x: Math.round((e.clientX - r.left) / r.width * 1000) / 10, y: Math.round((e.clientY - r.top) / r.height * 1000) / 10 });
    if (!INSP.items[ACTIVE]) INSP.items[ACTIVE] = 'p';
    return drawInsp();
  }
  const save = t.closest('[data-isave]') || t.closest('[data-isign]');
  if (save) {
    const signing = !!t.closest('[data-isign]'), cs = $('#sigc'), ds = $('#sigd');
    if (signing && !cs.dataset.drawn) return toast('Customer signature is required.');
    const body = { action: 'inspection', ...INSP, detailer: $('#idet').value, mileage: $('#imil').value, share: $('#ishare').checked, notes: $('#inotes').value, recs: $('#irecs').value };
    if (signing) { body.custSig = cs.toDataURL('image/png'); if (ds.dataset.drawn) body.detSig = ds.toDataURL('image/png'); if (!confirm('Sign and lock this inspection?')) return; }
    try { await act(ref, body); toast(signing ? 'Signed & locked' : 'Draft saved'); route(); } catch (ex) { toast(ex.message); }
  }
});
document.addEventListener('change', async (e) => {
  if (e.target.id === 'ishare') { const ib = e.target.closest('#ib'); if (LOCK) { try { await act(ib.dataset.ref, { action: 'inspection', share: e.target.checked }); toast('Saved'); } catch (ex) { toast(ex.message); e.target.checked = !e.target.checked; } } }
  if (e.target.id === 'icust' && INSP) INSP.custom = e.target.value;
  if (e.target.id === 'ibody' && INSP) { INSP.body = e.target.value; drawInsp(); }
});

boot();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
