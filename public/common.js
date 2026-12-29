'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const peso = (n) => (n < 0 ? '−' : '') + '₱' + Math.abs(Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: Number.isInteger(+n) ? 0 : 2, maximumFractionDigits: 2 });
const STATUS_LABEL = { pending: 'Pending', approved: 'Approved', confirmed: 'Confirmed', in_service: 'In service', ready: 'Ready for pickup', completed: 'Completed', reschedule: 'New time proposed', declined: 'Declined', cancelled: 'Cancelled' };
const badge = (s) => `<span class="badge s-${s}"><i class="dot"></i>${STATUS_LABEL[s] || s}</span>`;
const fmtDate = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '';
const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const fmtStamp = (iso) => new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const ic = {
  home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-8 9 8M5 10v10h14V10"/></svg>',
  svc: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c3 4 6 6.5 6 10a6 6 0 0 1-12 0c0-3.500 3-6 6-10z"/></svg>',
  cal: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  track: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  call: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
  menu: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
};

async function api(path, opts = {}) {
  const o = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (opts.body !== undefined) { o.body = JSON.stringify(opts.body); o.headers['Content-Type'] = 'application/json'; }
  const r = await fetch('/api' + path, o);
  let data = {};
  try { data = await r.json(); } catch { /* empty */ }
  if (!r.ok) { const e = new Error(data.error || 'Something went wrong'); e.status = r.status; throw e; }
  return data;
}
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Press Ctrl+C to copy'); }
}
function openState(cfg) {
  if (!cfg) return null;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: cfg.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  const now = (+get('hour') % 24) * 60 + +get('minute');
  const h = cfg.hours[day];
  if (!h || h.closed) return { open: false, text: 'Closed today' };
  const [oh, om] = h.open.split(':').map(Number), [ch, cm] = h.close.split(':').map(Number);
  if (now >= oh * 60 + om && now < ch * 60 + cm) return { open: true, text: 'Open now · Closes ' + fmtTime(h.close) };
  return { open: false, text: now < oh * 60 + om ? 'Opens ' + fmtTime(h.open) : 'Closed now' };
}

/* Invoice card used on the public track page */
function invoiceHtml(v) {
  const inv = v.invoice;
  const t = inv.totals;
  const title = { estimate: 'Estimate', invoice: 'Invoice', receipt: 'Paid receipt' }[inv.stage];
  const payBadge = { unpaid: 'Unpaid', partial: 'Partial payment', paid: 'Paid' }[t.payStatus];
  const biz = (typeof CFG !== 'undefined' && CFG && CFG.business) || {};
  return `<div class="card" id="invoice">
    <div class="print-only" style="margin-bottom:14px;border-bottom:1px solid #ccc;padding-bottom:10px">
      <img src="/img/logo-full.png" alt="" style="height:60px;width:auto;filter:invert(1)">
      <div><b>${esc(biz.name || 'CGR Carwash & Autodetailing')}</b></div>
      <div class="small">${esc([biz.address, biz.phone].filter(Boolean).join(' · '))}</div>
      <div class="small" style="margin-top:6px">Customer: ${esc(v.firstName)} · ${esc([v.vehicle.make, v.vehicle.plate].filter(Boolean).join(' ') || 'Vehicle')} · ${fmtDate(v.date)}</div>
    </div>
    <div class="row" style="align-items:center;justify-content:space-between">
      <div><h2 style="margin:0">${title}</h2><div class="muted small">${esc(inv.number)}</div></div>
      <div style="flex:0 0 auto;text-align:right"><span class="tag">${payBadge}</span>${inv.edited && inv.stage !== 'estimate' || inv.edited ? ' <span class="tag">Updated by staff</span>' : ''}</div>
    </div>
    <table style="margin-top:12px">
      <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th></tr></thead>
      <tbody>
        ${inv.lines.map((l) => `<tr><td>${esc(l.desc)}${l.includes ? `<div class="muted small" style="margin-top:2px">${l.includes.map(esc).join(' · ')}</div>` : ''}</td><td class="num">${l.qty}</td><td class="num">${peso(l.price * l.qty)}</td></tr>`).join('')}
        <tr><td colspan="2" class="muted">Subtotal</td><td class="num">${peso(t.subtotal)}</td></tr>
        ${t.discount ? `<tr><td colspan="2" class="muted">Discount${inv.discount.type === 'percent' ? ` (${inv.discount.value}%)` : ''}</td><td class="num">${peso(-t.discount)}</td></tr>` : ''}
        ${inv.vatPercent ? `<tr><td colspan="2" class="muted">VAT (${inv.vatPercent}%)</td><td class="num">${peso(t.vat)}</td></tr>` : ''}
        <tr class="total"><td colspan="2">Total</td><td class="num">${peso(t.total)}</td></tr>
        ${inv.payments.map((p) => `<tr><td colspan="2" class="muted">Paid · ${esc(p.method)} · ${fmtDate(p.date)}</td><td class="num">${peso(-p.amount)}</td></tr>`).join('')}
        ${t.paid ? `<tr class="total"><td colspan="2">Balance due</td><td class="num">${peso(Math.max(t.balance, 0))}</td></tr>` : ''}
      </tbody>
    </table>
    ${inv.stage === 'estimate' ? '<p class="muted small">This is an estimate. Final price may change after inspection and your call with our staff.</p>' : ''}
    ${inv.notes ? `<p class="small">${esc(inv.notes)}</p>` : ''}
    <div class="row no-print" style="margin-top:12px"><button class="btn sm" data-act="print">Print / Save as PDF</button></div>
  </div>`;
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-act="print"]')) window.print(); });
const INSP_ITEMS = ['Deep Scratches', 'Light Scratches', 'Swirls / Holograms', 'Clear Coat Failure', 'Paint Chips', 'Paint Oxidation', 'Dents / Dings', 'Body Rust', 'Bumper Damage', 'Wheel Damage', 'Cracked Windshield', 'Trunk / Bed Damage', 'Ripped / Torn Flooring', 'Ripped / Torn Seating', 'Windshield Scratches / Chips', 'Emblem Damaged / Missing', 'Decal Damaged / Missing', 'Cracked Headlight / Tail Light', 'Fogged Headlight / Tail Light', 'Tire Pressure', 'Waterspot Density', 'Floor Cleanliness', 'Seat Cleanliness', 'Glass Cleanliness', 'Engine Bay Cleanliness', 'Interior Cleanliness', 'Exterior Cleanliness', 'Dash / Console Cleanliness', 'Interior Odor', 'Pet Hair'];
