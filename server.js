'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC = path.join(__dirname, 'public');

/* ---------- seed data ---------- */
const SIZES = [
  { id: 'S', label: 'Small', hint: 'Hatchback / sedan' },
  { id: 'M', label: 'Medium', hint: 'Crossover / compact SUV' },
  { id: 'L', label: 'Large', hint: 'SUV / MPV / pickup' },
  { id: 'XL', label: 'Extra Large', hint: 'Van / large pickup' },
];
const sz = (s, m, l, x) => ({ S: s, M: m, L: l, XL: x });
const SEED_SERVICES = [
  { id: 'ceramic', group: 'Coating', name: 'Ceramic Coating', tagline: '2-Layer Pro-Grade SiO₂', warranty: '2 Years', hours: 8, prices: sz(9500, 11500, 13500, 15500), includes: [] },
  { id: 'graphene', group: 'Coating', name: 'Graphene Coating', tagline: '2-Layer Graphene-Ceramic Hybrid', warranty: '3 Years', hours: 8, prices: sz(11500, 13500, 15500, 18000), includes: [] },
  { id: 'exterior', group: 'Detailing', name: 'Exterior Detailing', tagline: 'Full paint correction and seal', hours: 6, prices: sz(3800, 4100, 4400, 4800), includes: ['Double Shampoo', 'Tire and mags cleaning', 'Acid rain removal on glass and paint', 'Light Interior detailing', 'Tire Black', 'Vacuum', 'Armor all', '3 Step polish Paint Correction', 'Graphene seal', 'Asphalt removal'] },
  { id: 'interior', group: 'Detailing', name: 'Interior Detailing', tagline: 'Deep cleaning', hours: 5, prices: sz(3700, 4000, 4500, 5100), includes: ['Deep Interior Detail', 'Fabric Upholstery Deep Clean', 'Premium Leather Care', 'Ceiling Deep Cleaning', 'Detailed Surface Clean', 'Fog-to-Zero Disinfection', 'BONUS: Includes a Free Exterior Carwash'] },
  { id: 'polish', group: 'Detailing', name: 'One Step Polish', tagline: 'Paint enhancement', hours: 3, prices: sz(2000, 2400, 2700, 3100), includes: ['Paint enhancement', 'Double Shampoo', 'Light Interior detailing', 'Tire Black', 'Vacuum', 'Armor all', 'Graphene seal', 'Asphalt removal'] },
  { id: 'signature', group: 'Wash', name: 'Signature Wash', tagline: 'Our complete wash', hours: 2, prices: sz(650, 750, 850, 1000), includes: ['Carwash', 'Vacuum', 'Light interior detail', 'Tireblack', 'Wax', 'Mags and tire cleaning', 'Fog to zero disinfection', 'Asphalt removal', 'Acid rain removal on glass', 'Dirt stuck on paint removal'] },
  { id: 'engine', group: 'Wash', name: 'Engine Wash', tagline: 'Engine bay clean', hours: 1, prices: sz(400, 550, 650, 750), includes: ['Free carwash', 'Engine deep cleaning', 'Tire Black', 'Vacuum', 'Armor all'] },
  { id: 'headlight', group: 'Add-on', name: 'Headlight Restoration', tagline: 'Clear, bright lenses', hours: 1, prices: sz(700, 700, 700, 700), priceNote: '₱700–800 depending on condition', includes: [] },
];
const DEFAULT_HOURS = {};
for (let d = 0; d < 7; d++) DEFAULT_HOURS[d] = { open: '08:00', close: '18:00', closed: false };

function seedDb() {
  return {
    settings: {
      business: { name: 'CGR Carwash & Autodetailing', phone: '', address: '', facebook: '' },
      timezone: 'Asia/Manila',
      hours: DEFAULT_HOURS,
      bays: 2,
      slotMinutes: 60,
      blackout: [],
      vatPercent: 0,
      homeServiceNote: 'Home service fee depends on distance. Our staff will quote it during the verification call.',
    },
    services: SEED_SERVICES,
    bookings: [],
    admins: [],
  };
}

/* Storage: local JSON file, or Supabase (when SUPABASE_URL is set) for serverless hosting */
function normUrl(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try { return new URL(v).origin; } catch { return ''; }
}
const SB_URL = normUrl(process.env.SUPABASE_URL);
const SB_KEY = (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();
const USE_SB = !!SB_URL;
let db, dbVersion = 0, dirty = false, fileLoaded = false;
async function sb(method, query, body, extra = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/cgr_store${query}`, {
    method,
    headers: { apikey: SB_KEY, ...(SB_KEY.startsWith('eyJ') ? { Authorization: 'Bearer ' + SB_KEY } : {}), 'Content-Type': 'application/json', ...extra },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error('Database error ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.status === 204 ? null : r.json();
}
async function loadDb() {
  dirty = false;
  if (!USE_SB) {
    if (fileLoaded) return;
    fileLoaded = true;
    try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { db = seedDb(); }
  } else {
    const rows = await sb('GET', '?id=eq.1&select=data,version');
    if (rows.length) { db = rows[0].data; dbVersion = rows[0].version; }
    else { db = seedDb(); dbVersion = 0; dirty = true; await seedAdmin(); await flushDb(true); return; }
  }
  db.customers = db.customers || [];
  db.csessions = db.csessions || {};
  if (!db.admins.length) { await seedAdmin(); if (USE_SB) await flushDb(); }
  if (fillDefaultDescriptions()) { dirty = true; if (!USE_SB) save(); else await flushDb(); }
}
const DEFAULT_INFO = {
  ceramic: { description: 'A long-lasting protective layer bonded to your paint. It gives deep gloss, makes washing easier and helps repel water, dirt and UV.', includes: ['Full exterior wash and decontamination', 'Paint prep and polish', '2-layer SiO₂ ceramic coating', 'Curing and final inspection'], notes: 'Paint condition may affect final results. Avoid washing for the first few days.' },
  graphene: { description: 'A graphene-ceramic hybrid coating with stronger heat and water-spot resistance and a slick, glossy finish.', includes: ['Full exterior wash and decontamination', 'Paint prep and polish', '2-layer graphene-ceramic coating', 'Curing and final inspection'], notes: 'Paint condition may affect final results. Avoid washing for the first few days.' },
  exterior: { description: 'Restores the look of your paint with polishing and a protective seal, plus a thorough exterior clean.', notes: 'Deep scratches may need extra work and a separate quote.' },
  interior: { description: 'A deep clean of your cabin to remove dirt, stains and odors, leaving it fresh and sanitized.', notes: 'Heavy stains, pet hair or odor treatment may be charged as add-ons.' },
  polish: { description: 'A single-step polish that boosts gloss and removes light swirl marks.' },
  signature: { description: 'Our complete wash, inside and out. A great regular clean for any car.', notes: 'Heavy mud or pet hair may be charged extra.' },
  engine: { description: 'Safe cleaning of the engine bay to remove grease and dust.' },
  headlight: { description: 'Removes yellowing and haze from headlight lenses for clearer, brighter light.' },
};
function fillDefaultDescriptions() {
  let changed = false;
  for (const s of db.services) {
    const d = DEFAULT_INFO[s.id];
    if (!d || s.description !== undefined) continue;
    s.description = d.description;
    if (d.notes && s.notes === undefined) s.notes = d.notes;
    if (d.includes && (!s.includes || !s.includes.length)) s.includes = d.includes;
    changed = true;
  }
  return changed;
}
function save() {
  if (USE_SB) { dirty = true; return; }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, DB_FILE);
}
async function flushDb(insert) {
  if (!USE_SB || !dirty) return;
  dirty = false;
  if (insert) { await sb('POST', '', { id: 1, data: db, version: 1 }, { Prefer: 'resolution=ignore-duplicates' }); dbVersion = 1; return; }
  const rows = await sb('PATCH', `?id=eq.1&version=eq.${dbVersion}`, { data: db, version: dbVersion + 1 }, { Prefer: 'return=representation' });
  if (!rows.length) throw Object.assign(new Error('conflict'), { conflict: true });
  dbVersion++;
}

/* ---------- photo storage ---------- */
const BUCKET = 'cgr-photos';
const sbHeaders = () => ({ apikey: SB_KEY, ...(SB_KEY.startsWith('eyJ') ? { Authorization: 'Bearer ' + SB_KEY } : {}) });
async function putPhoto(name, buf) {
  if (!USE_SB) {
    const dir = path.join(DATA_DIR, 'photos');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), buf);
    return '/photos/' + name;
  }
  const up = () => fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${name}`, { method: 'POST', headers: { ...sbHeaders(), 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: buf });
  let r = await up();
  if (r.status === 404 || r.status === 400) {
    await fetch(`${SB_URL}/storage/v1/bucket`, { method: 'POST', headers: { ...sbHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }) });
    r = await up();
  }
  if (!r.ok) throw new Error('Photo upload failed (' + r.status + '). ' + (await r.text()).slice(0, 120));
  return `${SB_URL}/storage/v1/object/public/${BUCKET}/${name}`;
}
async function delPhoto(name) {
  try {
    if (!USE_SB) return fs.unlinkSync(path.join(DATA_DIR, 'photos', name));
    await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${name}`, { method: 'DELETE', headers: sbHeaders() });
  } catch { /* best effort */ }
}

/* ---------- admin account ---------- */
function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPw(pw, rec) {
  const h = Buffer.from(crypto.scryptSync(pw, rec.salt, 64).toString('hex'));
  const e = Buffer.from(rec.hash);
  return h.length === e.length && crypto.timingSafeEqual(h, e);
}
async function seedAdmin() {
  const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
  db.admins.push({ username: 'admin', ...hashPw(pw) });
  dirty = true;
  if (!USE_SB) save();
  console.log('\n  First run: admin account created');
  console.log('  Username: admin');
  console.log('  Password: ' + pw + '   (change it in Settings after logging in)\n');
}

/* ---------- helpers ---------- */
const STATUSES = ['pending', 'approved', 'confirmed', 'in_service', 'ready', 'completed', 'reschedule', 'declined', 'cancelled'];
const ACTIVE = ['pending', 'approved', 'confirmed', 'in_service', 'ready', 'reschedule'];
const PUBLIC_TEXT = {
  pending: 'Waiting for our team to review your request.',
  approved: 'Approved. Our staff will call you to verify details and payment.',
  confirmed: 'Confirmed. We will see you on your scheduled date.',
  in_service: 'Your vehicle is being serviced.',
  ready: 'Your vehicle is ready for pickup.',
  completed: 'Completed. Thank you for choosing CGR!',
  reschedule: 'We suggest a different time. Please review below.',
  declined: 'Sorry, we could not accommodate this request.',
  cancelled: 'This booking was cancelled.',
};
const nowIso = () => new Date().toISOString();
const tzNow = () => {
  const p = new Date().toLocaleString('sv-SE', { timeZone: db.settings.timezone }).split(' ');
  return { date: p[0], time: p[1].slice(0, 5) };
};
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const dow = (date) => new Date(date + 'T12:00:00Z').getUTCDay();
const money = (n) => Math.round(Number(n) * 100) / 100;
const clean = (s, n = 200) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

function makeRef() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const d = tzNow().date.slice(2).replace(/-/g, '');
  for (;;) {
    let s = '';
    for (const b of crypto.randomBytes(4)) s += A[b % A.length];
    const ref = `CGR-${d}-${s}`;
    if (!db.bookings.some((b) => b.ref === ref)) return ref;
  }
}

function findService(id) { return db.services.find((s) => s.id === id); }
function priceFor(svc, size) { return svc.prices[size] != null ? svc.prices[size] : 0; }

function invoiceTotals(inv) {
  const subtotal = money(inv.lines.reduce((a, l) => a + l.qty * l.price, 0));
  const d = inv.discount || { type: 'amount', value: 0 };
  let discount = d.type === 'percent' ? subtotal * (Number(d.value) / 100) : Number(d.value) || 0;
  discount = money(Math.min(Math.max(discount, 0), subtotal));
  const taxable = subtotal - discount;
  const vat = money(taxable * ((inv.vatPercent || 0) / 100));
  const total = money(taxable + vat);
  const paid = money((inv.payments || []).reduce((a, p) => a + p.amount, 0));
  const balance = money(total - paid);
  const payStatus = total > 0 && balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
  return { subtotal, discount, vat, total, paid, balance, payStatus };
}

function sanitizeLines(lines) {
  if (!Array.isArray(lines)) return [];
  return lines.slice(0, 60).map((l) => ({
    desc: clean(l.desc, 120),
    qty: Math.max(0, Math.min(999, Number(l.qty) || 1)),
    price: money(Math.max(-1e7, Math.min(1e7, Number(l.price) || 0))),
    kind: l.kind === 'service' ? 'service' : 'custom',
  })).filter((l) => l.desc);
}

function addHistory(b, text, by, pub) {
  b.history.push({ at: nowIso(), status: b.status, text, by: by || 'system', ...(pub === false ? { public: false } : {}) });
  b.updatedAt = nowIso();
}

/* ---------- availability ---------- */
function daySlots(date, durationHours, ignoreRef) {
  const s = db.settings;
  const h = s.hours[dow(date)];
  if (!h || h.closed || s.blackout.includes(date)) return [];
  const open = toMin(h.open), close = toMin(h.close), step = s.slotMinutes;
  const dayLen = close - open;
  const need = Math.min(Math.max(durationHours, 1) * 60, dayLen);
  const usage = {};
  for (const b of db.bookings) {
    if (b.date !== date || !ACTIVE.includes(b.status) || b.ref === ignoreRef) continue;
    const start = toMin(b.time);
    const len = Math.min(b.durationHours * 60, close - start);
    for (let t = start; t < start + len; t += step) usage[t] = (usage[t] || 0) + 1;
  }
  const now = tzNow();
  const out = [];
  for (let t = open; t + need <= close; t += step) {
    let free = true;
    for (let u = t; u < t + need; u += step) if ((usage[u] || 0) >= s.bays) { free = false; break; }
    const past = date < now.date || (date === now.date && t < toMin(now.time) + 60);
    out.push({ time: fromMin(t), free: free && !past });
  }
  return out;
}

/* ---------- views ---------- */
function addMinutes(date, time, mins) {
  const d = new Date(date + 'T' + time + ':00Z');
  d.setUTCMinutes(d.getUTCMinutes() + Math.round(mins));
  const p = d.toISOString();
  return { date: p.slice(0, 10), time: p.slice(11, 16) };
}
function localParts(iso) {
  const p = new Date(iso).toLocaleString('sv-SE', { timeZone: db.settings.timezone }).split(' ');
  return { date: p[0], time: p[1].slice(0, 5) };
}
function etaFor(b) {
  if (!['approved', 'confirmed', 'in_service', 'ready', 'reschedule'].includes(b.status) || !b.durationHours) return null;
  const base = b.status === 'in_service' && b.startedAt ? localParts(b.startedAt) : { date: b.date, time: b.time };
  return addMinutes(base.date, base.time, b.durationHours * 60);
}
function depositInfo(b, totals) {
  const pct = Math.min(100, Math.max(0, Number(db.settings.depositPercent) || 0));
  if (!pct) return null;
  const amount = money(Math.ceil((totals.total * pct) / 100));
  return { percent: pct, amount, paid: totals.paid >= amount, note: db.settings.depositNote || '' };
}
function publicView(b) {
  const totals = invoiceTotals(b.invoice);
  const finalStates = ['confirmed', 'in_service', 'ready', 'completed'];
  const view = {
    ref: b.ref, status: b.status, statusText: PUBLIC_TEXT[b.status], publicNote: b.publicNote || '',
    firstName: b.name.split(' ')[0], vehicle: b.vehicle, size: b.size, homeService: b.homeService,
    date: b.date, time: b.time, durationHours: b.durationHours,
    startedAt: b.startedAt ? localParts(b.startedAt) : null, eta: etaFor(b),
    proposed: b.status === 'reschedule' ? b.proposed : null,
    createdAt: b.createdAt, updatedAt: b.updatedAt,
    timeline: b.history.filter((h) => h.public !== false).map((h) => ({ at: h.at, status: h.status })),
    invoiceVisible: b.invoice.visible,
    pinned: !!b.geo, review: b.review || null, deposit: depositInfo(b, totals),
    photos: (b.photos || []).map((x) => ({ id: x.id, kind: x.kind, url: x.url })),
  };
  const ins = b.inspection;
  if (ins && ins.showCust && db.settings.inspectionEnabled !== false) {
    view.inspection = { body: ins.body, items: ins.items, custom: ins.custom || '', pins: ins.pins.map((p) => ({ n: p.n, x: p.x, y: p.y })), notes: ins.notes, recs: ins.recs, detailer: ins.detailer, mileage: ins.mileage, signed: !!ins.custSig, signedAt: ins.signedAt };
  }
  if (b.invoice.visible) {
    view.invoice = {
      number: 'INV-' + b.ref,
      lines: b.invoice.lines.map((l) => {
        const s = l.kind === 'service' ? db.services.find((x) => l.desc.startsWith(x.name + ' (')) : null;
        return s && Array.isArray(s.includes) && s.includes.length ? { ...l, includes: s.includes } : l;
      }),
      discount: b.invoice.discount, vatPercent: b.invoice.vatPercent,
      payments: b.invoice.payments.map((p) => ({ amount: p.amount, method: p.method, date: p.date })),
      notes: b.invoice.notes, edited: b.invoice.edited, totals,
      stage: totals.payStatus === 'paid' ? 'receipt' : finalStates.includes(b.status) ? 'invoice' : 'estimate',
    };
  }
  return view;
}
const adminView = (b) => { const totals = invoiceTotals(b.invoice); return { ...b, totals, deposit: depositInfo(b, totals) }; };

/* ---------- realtime (clients poll; nothing to push) ---------- */
const emitBooking = () => {};
/* ---------- sessions / rate limiting ---------- */
const SESSION_MS = 8 * 3600 * 1000;
const SECRET = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || crypto.randomBytes(32).toString('hex');
const sign = (v) => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
function makeSession(user) {
  const v = Buffer.from(JSON.stringify({ u: user, e: Date.now() + SESSION_MS })).toString('base64url');
  return v + '.' + sign(v);
}
function getSession(req) {
  const m = /(?:^|;\s*)cgr_sid=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
  if (!m) return null;
  const good = Buffer.from(sign(m[1])), got = Buffer.from(m[2]);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(m[1], 'base64url').toString());
    if (s.e < Date.now() || !db.admins.some((a) => a.username === s.u)) return null;
    return { user: s.u };
  } catch { return null; }
}
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > max;
}
setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (!v.some((t) => n - t < 3600000)) hits.delete(k); }, 600000).unref();

/* ---------- http plumbing ---------- */
const send = (res, code, body, headers = {}) => {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(code, { 'Content-Type': isJson ? 'application/json' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isJson ? JSON.stringify(body) : body);
};
const fail = (res, code, msg) => send(res, code, { error: msg });
function readBody(req, max = 100000) {
  if (req.rawBody !== undefined) {
    return new Promise((resolve, reject) => {
      if (req.method === 'GET' || req.method === 'HEAD') return resolve({});
      if (req.rawBody && req.rawBody.length > max) return reject(new Error('Too large'));
      try { resolve(req.rawBody ? JSON.parse(req.rawBody) : {}); } catch { reject(new Error('Bad JSON')); }
    });
  }
  return new Promise((resolve, reject) => {
    if (req.method === 'GET' || req.method === 'HEAD') return resolve({});
    if (!/application\/json/.test(req.headers['content-type'] || '')) return reject(new Error('Bad content type'));
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > max) { reject(new Error('Too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { reject(new Error('Bad JSON')); } });
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  if (rel === '/admin') rel = '/admin.html';
  if (!path.extname(rel)) rel = '/index.html'; // SPA routes: /book /track /services ...
  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC)) return fail(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) return fail(res, 404, 'Not found');
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.png' ? 'public, max-age=86400' : 'no-cache' });
    res.end(data);
  });
}

/* ---------- google maps links ---------- */
const MAP_HOSTS = ['maps.app.goo.gl', 'goo.gl', 'google.com', 'www.google.com', 'maps.google.com'];
function coordsFrom(s) {
  s = decodeURIComponent(s);
  const m = /@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/.exec(s) || /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(s) || /[?&](?:q|ll|query|destination|center)=(-?\d{1,3}\.\d+)[,+ ](-?\d{1,3}\.\d+)/.exec(s);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
async function resolveMapLink(raw) {
  const direct = /^\s*(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/.exec(raw);
  if (direct) return { lat: +direct[1], lng: +direct[2] };
  let u;
  try { u = new URL(raw); } catch { return null; }
  for (let i = 0; i < 5; i++) {
    if (u.protocol !== 'https:' || !MAP_HOSTS.includes(u.hostname)) return null;
    const c = coordsFrom(u.href); if (c) return c;
    let r;
    try { r = await fetch(u.href, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000) }); } catch { return null; }
    const loc = r.headers.get('location');
    if (!loc) return null;
    try { u = new URL(loc, u); } catch { return null; }
  }
  return null;
}

/* ---------- spam protection ---------- */
function normPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('63')) d = '0' + d.slice(2);
  else if (d.length === 10 && d[0] === '9') d = '0' + d;
  return /^09\d{9}$/.test(d) ? d : null;
}
const samePhone = (a, b) => (normPhone(a) || String(a).replace(/\D/g, '')) === (normPhone(b) || String(b).replace(/\D/g, ''));
const blockedPhones = () => (db.settings.blockedPhones = db.settings.blockedPhones || []);

/* ---------- promo codes ---------- */
const promoList = () => (db.promos = db.promos || []);
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
function promoCheck(code, subtotal) {
  const pr = promoList().find((x) => x.code === normCode(code));
  if (!code || !pr || !pr.active) throw new Error('That promo code is not valid.');
  if (pr.expires && tzNow().date > pr.expires) throw new Error('That promo code has expired.');
  if (pr.maxUses > 0 && (pr.used || 0) >= pr.maxUses) throw new Error('That promo code has reached its limit.');
  if (pr.minSpend > 0 && subtotal < pr.minSpend) throw new Error(`Minimum spend for this code is ₱${pr.minSpend}.`);
  const raw = pr.type === 'percent' ? subtotal * pr.value / 100 : pr.value;
  return { pr, discount: money(Math.min(Math.max(raw, 0), subtotal)) };
}

/* ---------- booking creation ---------- */
function buildBooking(inp, byAdmin) {
  const size = SIZES.find((s) => s.id === inp.size) ? inp.size : null;
  if (!size) throw new Error('Choose a vehicle size.');
  const ids = Array.isArray(inp.serviceIds) ? [...new Set(inp.serviceIds)] : [];
  const svcs = ids.map(findService).filter(Boolean);
  if (!svcs.length) throw new Error('Choose at least one service.');
  let name = clean(inp.name, 80), phone = clean(inp.phone, 30);
  if (name.length < 2) throw new Error('Please enter your name.');
  if (phone.replace(/\D/g, '').length < 7) throw new Error('Please enter a valid phone number.');
  if (!byAdmin) {
    const np = normPhone(phone);
    if (!np) throw new Error('Please enter a valid Philippine mobile number (e.g. 0917 123 4567).');
    phone = np;
    if (/^(.)\1+$/.test(name.replace(/\s/g, '')) || !/[a-zA-Z]{2}/.test(name)) throw new Error('Please enter your real name.');
    if (blockedPhones().includes(np)) throw new Error('Sorry, we cannot take online bookings from this number. Please call us.');
    if (db.bookings.filter((b) => b.status === 'pending' && samePhone(b.phone, np)).length >= 2) throw new Error('You already have pending bookings. Please wait for our call, or track them with your reference number.');
    if (tzNow().date > clean(inp.date, 10) || clean(inp.date, 10) > new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10)) throw new Error('Please choose a date within the next 4 months.');
  }
  const date = clean(inp.date, 10), time = clean(inp.time, 5);
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time)) throw new Error('Choose a date and time.');
  const hours = svcs.reduce((a, s) => a + s.hours, 0);
  if (!byAdmin) {
    const slot = daySlots(date, hours).find((s) => s.time === time);
    if (!slot || !slot.free) throw new Error('That time is no longer available. Please pick another.');
  }
  const homeService = !!inp.homeService;
  const lines = svcs.map((s) => ({ desc: `${s.name} (${size})`, qty: 1, price: priceFor(s, size), kind: 'service' }));
  const fee = Math.max(0, Number(db.settings.homeServiceFee) || 0);
  const svcSubtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
  if (homeService) lines.push({ desc: fee > 0 ? 'Home service fee' : 'Home service fee (to be quoted by staff)', qty: 1, price: fee, kind: 'custom' });
  let discount = { type: 'amount', value: 0 }, promoCode = '';
  if (inp.promo) {
    const { pr, discount: amt } = promoCheck(inp.promo, svcSubtotal);
    discount = { type: 'amount', value: amt }; promoCode = pr.code; pr.used = (pr.used || 0) + 1;
  }
  return {
    ref: makeRef(), status: 'pending', createdAt: nowIso(), updatedAt: nowIso(),
    name, phone, email: clean(inp.email, 100),
    vehicle: { make: clean(inp.make, 60), plate: clean(inp.plate, 15).toUpperCase() },
    size, serviceIds: svcs.map((s) => s.id), durationHours: hours,
    date, time, homeService, address: homeService ? clean(inp.address, 200) : '',
    geo: homeService && inp.geo && Math.abs(Number(inp.geo.lat)) <= 90 && Math.abs(Number(inp.geo.lng)) <= 180 && inp.geo.lat !== '' && inp.geo.lng !== ''
      ? { lat: Math.round(Number(inp.geo.lat) * 1e6) / 1e6, lng: Math.round(Number(inp.geo.lng) * 1e6) / 1e6 } : null,
    customerNote: clean(inp.notes, 500), adminNote: '', publicNote: '', proposed: null,
    checklist: { called: false, details: false, payment: false }, contactLog: [], history: [],
    invoice: { lines, discount, promo: promoCode, vatPercent: db.settings.vatPercent || 0, payments: [], visible: true, notes: '', edited: false },
  };
}

/* ---------- customer accounts & loyalty ---------- */
const custs = () => (db.customers = db.customers || []);
const csess = () => (db.csessions = db.csessions || {});
const CSESSION_MS = 30 * 864e5;
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'Friend';
const bookingSvc = (b) => b.invoice.lines.filter((l) => l.kind === 'service').map((l) => l.desc).join(' + ') || 'Service';
const loy = () => {
  const s = db.settings;
  return { enabled: s.loyaltyEnabled !== false, goal: Math.min(50, Math.max(1, Math.floor(Number(s.loyaltyGoal)) || 5)), reward: clean(s.loyaltyReward, 100) || 'Free Interior Detail', note: clean(s.loyaltyNote, 400) };
};
const clientIds = () => ({
  google: clean(db.settings.googleClientId, 200) || String(process.env.GOOGLE_CLIENT_ID || '').trim(),
  apple: clean(db.settings.appleClientId, 200) || String(process.env.APPLE_CLIENT_ID || '').trim(),
});
const DEV_LOGIN = () => process.env.CGR_DEV_LOGIN === '1';
function isSecure(req) {
  return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || !!(req.socket && req.socket.encrypted) || !/^(localhost|127\.|\[::1\])/.test(req.headers.host || 'localhost');
}
function getCustomer(req) {
  const mt = /(?:^|;\s*)cgr_cid=([A-Za-z0-9_-]{20,})/.exec(req.headers.cookie || '');
  if (!mt) return null;
  const ss = csess()[sha(mt[1])];
  if (!ss || ss.exp < Date.now()) return null;
  return custs().find((c) => c.id === ss.cid) || null;
}
function startSession(req, c) {
  const now = Date.now(), ss = csess();
  for (const k of Object.keys(ss)) if (ss[k].exp < now) delete ss[k];
  const tok = crypto.randomBytes(32).toString('base64url');
  ss[sha(tok)] = { cid: c.id, exp: now + CSESSION_MS };
  return `cgr_cid=${tok}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${CSESSION_MS / 1000}${isSecure(req) ? '; Secure' : ''}`;
}
function endSession(req) {
  const mt = /(?:^|;\s*)cgr_cid=([A-Za-z0-9_-]{20,})/.exec(req.headers.cookie || '');
  if (mt) delete csess()[sha(mt[1])];
  return `cgr_cid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${isSecure(req) ? '; Secure' : ''}`;
}
function newCode() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (;;) {
    let s = '';
    for (const b of crypto.randomBytes(5)) s += A[b % A.length];
    if (!custs().some((c) => c.code === 'CGR-' + s)) return 'CGR-' + s;
  }
}
function upsertCustomer(provider, sub, email, name) {
  email = clean(email, 100).toLowerCase();
  let c = custs().find((x) => (x.identities || []).some((i) => i.provider === provider && i.sub === sub));
  if (!c && email) c = custs().find((x) => x.email === email);
  let created = false;
  if (!c) {
    c = { id: 'c' + crypto.randomBytes(6).toString('hex'), email, name: clean(name, 80) || email.split('@')[0] || 'Customer', provider, sub, identities: [], createdAt: nowIso(), phone: '', cardId: crypto.randomBytes(16).toString('base64url'), code: newCode(), stamps: 0, visits: 0, log: [], referredBy: null, refDone: false };
    custs().push(c); created = true;
  }
  if (!c.identities.some((i) => i.provider === provider && i.sub === sub)) c.identities.push({ provider, sub });
  if (!c.email && email) c.email = email;
  return { c, created };
}
const ownsBooking = (c, b) => b.customerId ? b.customerId === c.id
  : !!((c.email && b.email && String(b.email).trim().toLowerCase() === c.email) || (c.phone && b.phone && samePhone(c.phone, b.phone)));
const findOwner = (b) => (b.customerId ? custs().find((c) => c.id === b.customerId) : custs().find((c) => ownsBooking(c, b))) || null;
function logCard(c, text, delta) { c.log = c.log || []; c.log.unshift({ at: nowIso(), text: clean(text, 160), delta }); c.log = c.log.slice(0, 200); }
const referralEligible = (c) => !c.referredBy && !(c.visits > 0) && !db.bookings.some((b) => b.stamped && ownsBooking(c, b));
function attachReferral(c, code) {
  code = normCode(code);
  if (!code || !referralEligible(c)) return false;
  const r = custs().find((x) => x.code === code);
  if (!r || r.id === c.id || r.referredBy === c.id) return false;
  c.referredBy = r.id;
  return true;
}
function awardStamp(b) {
  if (b.stamped || b.status !== 'completed' || !loy().enabled) return;
  const c = findOwner(b);
  if (!c) return;
  b.stamped = true;
  c.stamps = (c.stamps || 0) + 1; c.visits = (c.visits || 0) + 1;
  logCard(c, `Stamp: ${bookingSvc(b)} (${b.ref})`, 1);
  addHistory(b, 'Loyalty stamp earned by ' + c.name, 'system', false);
  if (c.referredBy && !c.refDone) {
    c.refDone = true;
    const r = custs().find((x) => x.id === c.referredBy);
    c.stamps += 1; logCard(c, 'Welcome stamp (joined through a referral)', 1);
    if (r) { r.stamps = (r.stamps || 0) + 1; logCard(r, `Referral bonus: ${firstName(c.name)} completed a first job`, 1); }
  }
}
function redeemCard(c, who, ref) {
  const L = loy();
  if (c.stamps < L.goal) throw new Error(`Needs ${L.goal} stamps, this card has ${c.stamps}.`);
  let b = null, applied = 0;
  if (ref) {
    b = db.bookings.find((x) => x.ref === String(ref).toUpperCase());
    if (!b) throw new Error('Booking not found.');
    if (b.invoice.lines.some((l) => l.desc.startsWith('Loyalty reward'))) throw new Error('A loyalty reward is already on this invoice.');
    const line = b.invoice.lines.find((l) => l.kind === 'service' && l.desc.startsWith('Interior Detailing'));
    if (line) {
      const t = invoiceTotals(b.invoice);
      applied = money(Math.min(line.price * line.qty, Math.max(0, t.subtotal - t.discount)));
      if (applied > 0) { b.invoice.lines.push({ desc: 'Loyalty reward: ' + L.reward, qty: 1, price: -applied, kind: 'custom' }); b.invoice.edited = true; }
    }
    addHistory(b, `Loyalty reward redeemed by ${c.name}${applied ? ' (-₱' + applied + ')' : ''}`, who, false);
  }
  c.stamps -= L.goal;
  logCard(c, 'Redeemed: ' + L.reward + (b ? ' (' + b.ref + ')' : ''), -L.goal);
  return applied;
}
function cardView(c) {
  const L = loy();
  return { token: c.cardId, code: c.code, stamps: c.stamps || 0, goal: L.goal, ready: (c.stamps || 0) >= L.goal, reward: L.reward, note: L.note, enabled: L.enabled, visits: c.visits || 0, log: (c.log || []).slice(0, 50) };
}
const referralsOf = (c) => custs().filter((x) => x.referredBy === c.id).map((x) => ({ name: firstName(x.name) + ' ' + (String(x.name).trim().split(/\s+/)[1] || '').slice(0, 1), done: !!x.refDone }));
/* Customer-facing lists match only by account link or VERIFIED email; phone matches are unverified and never reveal booking refs. */
const viewsBooking = (c, b) => b.customerId ? b.customerId === c.id : !!(c.email && b.email && String(b.email).trim().toLowerCase() === c.email);
function bookingsOf(c, strict) {
  return db.bookings.filter((b) => (strict ? viewsBooking(c, b) : ownsBooking(c, b))).sort((a, z) => z.createdAt.localeCompare(a.createdAt)).slice(0, 50)
    .map((b) => ({ ref: b.ref, status: b.status, statusText: PUBLIC_TEXT[b.status], services: bookingSvc(b), date: b.date, time: b.time }));
}
function meView(c) {
  return {
    customer: { name: c.name, email: c.email, phone: c.phone || '', provider: c.provider, code: c.code, canRefer: referralEligible(c), referred: !!c.referredBy },
    card: cardView(c), referrals: referralsOf(c), bookings: bookingsOf(c, true),
  };
}
function loyaltyFor(b) {
  const c = findOwner(b);
  if (!c) return null;
  const v = cardView(c);
  return { token: c.cardId, name: c.name, stamps: v.stamps, goal: v.goal, ready: v.ready, reward: v.reward, enabled: v.enabled, applied: b.invoice.lines.some((l) => l.desc.startsWith('Loyalty reward')) };
}

/* ---------- email-code sign-in ---------- */
const EMAIL_TTL = () => Number(process.env.CGR_EMAIL_TTL_MS) || 600000;
const EMAIL_COOLDOWN = () => process.env.CGR_EMAIL_COOLDOWN_MS !== undefined ? Number(process.env.CGR_EMAIL_COOLDOWN_MS) : 30000;
const EMAIL_HOURLY = 5;
const validEmail = (e) => e.length <= 100 && /^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$/.test(e);
const emailCodes = () => (db.emailCodes = db.emailCodes || {});
function emailSecret() {
  if (!db.emailSecret) db.emailSecret = crypto.randomBytes(32).toString('hex');
  return db.emailSecret;
}
const codeHash = (email, code) => crypto.createHmac('sha256', SECRET + emailSecret()).update(email + ':' + code).digest('hex');
function emailCfg() {
  const s = db.settings, pv = clean(s.emailProvider, 20) || String(process.env.EMAIL_PROVIDER || '').trim();
  return {
    provider: ['brevo', 'resend'].includes(pv.toLowerCase()) ? pv.toLowerCase() : '',
    key: clean(s.emailApiKey, 300) || String(process.env.EMAIL_API_KEY || '').trim(),
    from: clean(s.emailFrom, 200) || String(process.env.EMAIL_FROM || '').trim(),
  };
}
const maskKey = (k) => (k ? '****' + String(k).slice(-4) : '');
const settingsView = () => ({ ...db.settings, emailApiKey: maskKey(db.settings.emailApiKey) });
async function sendEmail(to, subject, text, html) {
  const cfg = emailCfg();
  if (!cfg.provider || !cfg.key || !cfg.from) throw Object.assign(new Error('Email is not configured.'), { notConfigured: true });
  let r;
  if (cfg.provider === 'brevo') {
    const mt = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(cfg.from);
    const sender = mt ? { name: mt[1].trim() || undefined, email: mt[2].trim() } : { email: cfg.from };
    r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': cfg.key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ sender, to: [{ email: to }], subject, htmlContent: html, textContent: text }), signal: AbortSignal.timeout(10000) });
  } else {
    r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: cfg.from, to: [to], subject, html, text }), signal: AbortSignal.timeout(10000) });
  }
  if (!r.ok) throw new Error('Email provider error ' + r.status + ': ' + (await r.text()).slice(0, 200));
}
async function emailStart(email, ip) {
  const cfg = emailCfg(), configured = cfg.provider && cfg.key && cfg.from;
  if (!configured && !DEV_LOGIN()) return { code: 503, error: 'Email sign-in is being set up. Please check back soon, or use another sign-in option.' };
  const now = Date.now(), all = emailCodes();
  for (const k of Object.keys(all)) if (all[k].exp < now && now - (all[k].sentAt || 0) > 3600000) delete all[k];
  const key = sha(email);
  const rec = all[key] || { sends: [] };
  rec.sends = (rec.sends || []).filter((t) => now - t < 3600000);
  if (rec.sends.length && now - rec.sends[rec.sends.length - 1] < EMAIL_COOLDOWN()) return { code: 429, error: 'Please wait 30 seconds before asking for another code.' };
  if (rec.sends.length >= EMAIL_HOURLY) return { code: 429, error: 'Too many codes requested for this email. Please try again in an hour.' };
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const prev = { ...rec, sends: rec.sends.slice() };
  rec.sends.push(now);
  Object.assign(rec, { h: codeHash(email, code), exp: now + EMAIL_TTL(), att: 0, sentAt: now });
  all[key] = rec;
  if (configured) {
    const mins = Math.round(EMAIL_TTL() / 60000) || 1;
    const text = 'Your CGR Carwash code is ' + code + '. It expires in ' + mins + ' minutes.\n\nIf you did not ask for this, you can ignore this email.';
    const html = '<p>Your CGR Carwash code is <b style="font-size:20px;letter-spacing:2px">' + code + '</b>.</p><p>It expires in ' + mins + ' minutes.</p><p style="font-size:13px">If you did not ask for this, you can ignore this email.</p>';
    try { await sendEmail(email, 'Your CGR Carwash code: ' + code, text, html); }
    catch (e) { console.error('Email send failed:', e.message); all[key] = prev; if (!prev.h) delete all[key]; return { code: 502, error: 'We could not send the email right now. Please try again shortly.' }; }
  } else console.log('[dev] email sign-in code for ' + email + ': ' + code);
  save();
  return { code: 200, dev: configured ? undefined : code };
}
function emailVerify(email, code) {
  const all = emailCodes(), key = sha(email), rec = all[key];
  const bad = { error: 'That code is not right or has expired. Request a new one.' };
  if (!rec || !rec.h || rec.exp < Date.now()) return bad;
  const ok = /^\d{6}$/.test(code) && crypto.timingSafeEqual(Buffer.from(codeHash(email, code)), Buffer.from(rec.h));
  if (!ok) {
    rec.att = (rec.att || 0) + 1;
    if (rec.att >= 5) { rec.h = ''; rec.exp = 0; }
    save();
    return bad;
  }
  rec.h = ''; rec.exp = 0;
  return { ok: true };
}

let appleKeys = { at: 0, keys: [] };
const b64j = (x) => JSON.parse(Buffer.from(x, 'base64url').toString());
async function verifyGoogle(token) {
  const cid = clientIds().google;
  if (!cid) throw new Error('Google sign-in is not set up yet.');
  if (typeof token !== 'string' || token.length < 20 || token.length > 4000) throw new Error('Google sign-in failed. Please try again.');
  let j;
  try {
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('bad');
    j = await r.json();
  } catch { throw new Error('Google sign-in failed. Please try again.'); }
  if (j.aud !== cid || !['accounts.google.com', 'https://accounts.google.com'].includes(j.iss) || String(j.email_verified) !== 'true' || !(Number(j.exp) * 1000 > Date.now()) || !j.sub || !j.email) throw new Error('Google sign-in could not be verified.');
  return { provider: 'google', sub: String(j.sub), email: j.email, name: j.name || '' };
}
async function verifyApple(token) {
  const cid = clientIds().apple;
  if (!cid) throw new Error('Apple sign-in is not set up yet.');
  const bad = new Error('Apple sign-in could not be verified.');
  const parts = typeof token === 'string' && token.length < 6000 ? token.split('.') : [];
  if (parts.length !== 3) throw bad;
  let head, claims;
  try { head = b64j(parts[0]); claims = b64j(parts[1]); } catch { throw bad; }
  if (head.alg !== 'RS256' || !head.kid) throw bad;
  if (Date.now() - appleKeys.at > 3600000 || !appleKeys.keys.some((k) => k.kid === head.kid)) {
    try {
      const r = await fetch('https://appleid.apple.com/auth/keys', { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('bad');
      appleKeys = { at: Date.now(), keys: (await r.json()).keys || [] };
    } catch { throw new Error('Apple sign-in failed. Please try again.'); }
  }
  const jwk = appleKeys.keys.find((k) => k.kid === head.kid);
  if (!jwk) throw bad;
  let ok = false;
  try { ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url')); } catch { ok = false; }
  if (!ok || claims.iss !== 'https://appleid.apple.com' || claims.aud !== cid || !(Number(claims.exp) * 1000 > Date.now()) || !claims.sub) throw bad;
  return { provider: 'apple', sub: String(claims.sub), email: claims.email || '', name: '' };
}

/* ---------- routes ---------- */
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const ip = req.socket.remoteAddress;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', `default-src 'self'; img-src 'self' data: ${SB_URL}; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; script-src 'self' https://accounts.google.com/gsi/client https://appleid.cdn-apple.com; connect-src 'self' https://accounts.google.com/gsi/ https://appleid.apple.com; frame-src https://maps.google.com https://www.google.com https://accounts.google.com/gsi/ https://appleid.apple.com; frame-ancestors 'none'`);

  if (!USE_SB && /^\/photos\/[\w.-]+\.jpg$/.test(p)) {
    return fs.readFile(path.join(DATA_DIR, 'photos', path.basename(p)), (err, data) => {
      if (err) return fail(res, 404, 'Not found');
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
      res.end(data);
    });
  }

  if (!p.startsWith('/api/')) return serveStatic(req, res, p);

  let body;
  try { body = await readBody(req, /\/photos$/.test(p) ? 3500000 : 100000); } catch (e) { return fail(res, 400, e.message); }
  const m = req.method;

  /* --- public --- */
  if (p === '/api/geo/resolve' && m === 'POST') {
    if (limited('geo:' + ip, 30, 600000)) return fail(res, 429, 'Too many requests.');
    const g = await resolveMapLink(String(body.url || '').trim());
    return g ? send(res, 200, g) : fail(res, 400, 'Could not read a location from that link. Use Pin my location or copy the link from Google Maps.');
  }
  if (p === '/api/config' && m === 'GET') {
    return send(res, 200, {
      business: db.settings.business, timezone: db.settings.timezone, hours: db.settings.hours, sizes: SIZES,
      services: db.services.filter((s) => !s.disabled), homeServiceNote: db.settings.homeServiceNote, homeServiceFee: Number(db.settings.homeServiceFee) || 0,
    });
  }
  if (p === '/api/slots' && m === 'GET') {
    const date = url.searchParams.get('date') || '';
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) return fail(res, 400, 'Bad date');
    const ids = (url.searchParams.get('services') || '').split(',');
    const hours = ids.map(findService).filter(Boolean).reduce((a, s) => a + s.hours, 0) || 1;
    return send(res, 200, { slots: daySlots(date, hours), hours });
  }
  if (p === '/api/promo/check' && m === 'POST') {
    if (limited('promo:' + ip, 20, 600000)) return fail(res, 429, 'Too many attempts. Please wait a few minutes.');
    const ids = Array.isArray(body.serviceIds) ? body.serviceIds : [];
    const sub = ids.map(findService).filter(Boolean).reduce((a, s) => a + (priceFor(s, body.size) || 0), 0);
    try { const r = promoCheck(body.code, sub); return send(res, 200, { code: r.pr.code, discount: r.discount }); }
    catch (e) { return fail(res, 400, e.message); }
  }
  if (p === '/api/bookings' && m === 'POST') {
    if (limited('book:' + ip, 10, 3600000)) return fail(res, 429, 'Too many requests. Please try again later.');
    if (body.website) return send(res, 201, { ref: 'CGR-000000-0000' });
    try {
      const b = buildBooking(body, false);
      const cust = getCustomer(req);
      if (cust) { b.customerId = cust.id; if (!b.email) b.email = cust.email || ''; if (body.ref) attachReferral(cust, body.ref); }
      addHistory(b, 'Booking submitted', 'customer');
      db.bookings.push(b); save(); emitBooking(b);
      return send(res, 201, { ref: b.ref });
    } catch (e) { return fail(res, 400, e.message); }
  }
  let t = /^\/api\/track\/([A-Z0-9-]+)(\/(cancel|accept|stream|review))?$/i.exec(p);
  if (t) {
    if (limited('track:' + ip, 60, 60000)) return fail(res, 429, 'Too many lookups. Please wait a minute.');
    const b = db.bookings.find((x) => x.ref === t[1].toUpperCase());
    if (!b) return fail(res, 404, 'We could not find that reference number.');
    if (!t[3] && m === 'GET') return send(res, 200, publicView(b));
    if (t[3] === 'cancel' && m === 'POST') {
      if (!['pending', 'approved', 'reschedule'].includes(b.status)) return fail(res, 409, 'Please call us to cancel this booking.');
      b.status = 'cancelled'; addHistory(b, 'Cancelled by customer', 'customer'); save(); emitBooking(b);
      return send(res, 200, publicView(b));
    }
    if (t[3] === 'accept' && m === 'POST') {
      if (b.status !== 'reschedule' || !b.proposed) return fail(res, 409, 'No proposed time to accept.');
      b.date = b.proposed.date; b.time = b.proposed.time; b.proposed = null; b.status = 'approved';
      addHistory(b, 'Customer accepted new time', 'customer'); save(); emitBooking(b);
      return send(res, 200, publicView(b));
    }
    if (t[3] === 'review' && m === 'POST') {
      if (b.status !== 'completed') return fail(res, 409, 'You can leave a review once your service is done.');
      if (b.review) return fail(res, 409, 'Thank you, you already reviewed this service.');
      const rating = Math.round(Number(body.rating));
      if (!(rating >= 1 && rating <= 5)) return fail(res, 400, 'Please choose 1 to 5 stars.');
      b.review = { rating, comment: clean(body.comment, 500), at: nowIso() };
      addHistory(b, `Customer review: ${rating}★`, 'customer', false); save();
      return send(res, 200, publicView(b));
    }
    return fail(res, 405, 'Method not allowed');
  }

  /* --- customer accounts --- */
  if (p === '/api/auth/config' && m === 'GET') {
    const ids = clientIds(), L = loy();
    return send(res, 200, { google: ids.google || null, apple: ids.apple || null, dev: DEV_LOGIN(), goal: L.goal, reward: L.reward, note: L.note, enabled: L.enabled });
  }
  if (/^\/api\/auth\/(google|apple|dev|logout)$/.test(p) && m === 'POST') {
    if (limited('auth:' + ip, 30, 900000)) return fail(res, 429, 'Too many attempts. Please try again later.');
    const kind = p.split('/').pop();
    if (kind === 'logout') return send(res, 200, { ok: true }, { 'Set-Cookie': endSession(req) });
    try {
      let ident;
      if (kind === 'google') ident = await verifyGoogle(body.credential);
      else if (kind === 'apple') { ident = await verifyApple(body.id_token); ident.name = clean(body.name, 80); }
      else {
        if (!DEV_LOGIN()) return fail(res, 404, 'Not found');
        const email = clean(body.email, 100).toLowerCase();
        if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error('Enter an email.');
        ident = { provider: 'dev', sub: email, email, name: clean(body.name, 80) };
      }
      const { c } = upsertCustomer(ident.provider, ident.sub, ident.email, ident.name);
      if (body.ref) attachReferral(c, body.ref);
      save();
      return send(res, 200, meView(c), { 'Set-Cookie': startSession(req, c) });
    } catch (e) { return fail(res, 401, e.message); }
  }
  if (p === '/api/auth/email/start' && m === 'POST') {
    if (limited('estart:' + ip, 20, 3600000)) return fail(res, 429, 'Too many attempts. Please try again later.');
    const email = clean(body.email, 100).toLowerCase();
    if (!validEmail(email)) return fail(res, 400, 'Enter a valid email address.');
    const r = await emailStart(email, ip);
    if (r.error) return fail(res, r.code, r.error);
    return send(res, 200, { ok: true, message: 'If that email can receive mail, a 6-digit code is on its way. Check your spam folder.', ...(r.dev ? { devCode: r.dev } : {}) });
  }
  if (p === '/api/auth/email/verify' && m === 'POST') {
    if (limited('everify:' + ip, 30, 900000)) return fail(res, 429, 'Too many attempts. Please try again later.');
    const email = clean(body.email, 100).toLowerCase(), code = String(body.code || '').replace(/\s/g, '');
    if (!validEmail(email)) return fail(res, 400, 'Enter a valid email address.');
    const r = emailVerify(email, code);
    if (!r.ok) return fail(res, 401, r.error);
    const { c } = upsertCustomer('email', email, email, '');
    c.emailVerified = true;
    if (body.ref) attachReferral(c, body.ref);
    save();
    return send(res, 200, meView(c), { 'Set-Cookie': startSession(req, c) });
  }
  if (p === '/api/me' || p === '/api/me/referral') {
    const c = getCustomer(req);
    if (!c) return fail(res, 401, 'Please sign in.');
    if (p === '/api/me' && m === 'GET') return send(res, 200, meView(c));
    if (p === '/api/me' && m === 'PUT') {
      if (typeof body.name === 'string' && clean(body.name, 80).length >= 2) c.name = clean(body.name, 80);
      if (typeof body.phone === 'string') {
        if (!body.phone.trim()) c.phone = '';
        else {
          const np = normPhone(body.phone);
          if (!np) return fail(res, 400, 'Please enter a valid Philippine mobile number (e.g. 0917 123 4567).');
          if (custs().some((x) => x !== c && x.phone && samePhone(x.phone, np))) return fail(res, 400, 'That number is already linked to another account.');
          c.phone = np;
        }
      }
      save();
      return send(res, 200, meView(c));
    }
    if (p === '/api/me/referral' && m === 'POST') {
      if (!attachReferral(c, body.code)) return fail(res, 400, 'That referral code cannot be used. It must be a friend\'s code and you must be a new customer.');
      save();
      return send(res, 200, meView(c));
    }
    return fail(res, 405, 'Method not allowed');
  }

  /* --- admin auth --- */
  if (p === '/api/admin/login' && m === 'POST') {
    if (limited('login:' + ip, 8, 900000)) return fail(res, 429, 'Too many attempts. Try again in 15 minutes.');
    const a = db.admins.find((x) => x.username === clean(body.username, 40).toLowerCase());
    if (!a || !checkPw(String(body.password || ''), a)) return fail(res, 401, 'Wrong username or password.');
    return send(res, 200, { ok: true }, { 'Set-Cookie': `cgr_sid=${makeSession(a.username)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800` });
  }
  if (!p.startsWith('/api/admin/')) return fail(res, 404, 'Not found');
  const sess = getSession(req);
  if (p === '/api/admin/me') return sess ? send(res, 200, { user: sess.user }) : fail(res, 401, 'Not logged in');
  if (!sess) return fail(res, 401, 'Not logged in');
  const who = sess.user;

  if (p === '/api/admin/logout' && m === 'POST') {
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'cgr_sid=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0' });
  }
  if (p === '/api/admin/bookings' && m === 'GET') {
    const q = (url.searchParams.get('q') || '').toLowerCase().trim();
    const status = url.searchParams.get('status') || '';
    const date = url.searchParams.get('date') || '';
    const filter = url.searchParams.get('filter') || '';
    const today = tzNow().date;
    let list = db.bookings.filter((b) => {
      if (status && b.status !== status) return false;
      if (date && b.date !== date) return false;
      if (filter === 'today' && (b.date !== today || !ACTIVE.includes(b.status))) return false;
      if (filter === 'upcoming' && (b.date < today || !ACTIVE.includes(b.status))) return false;
      if (filter === 'callpending' && !(b.status === 'approved')) return false;
      if (q && !(b.ref.toLowerCase().includes(q) || b.name.toLowerCase().includes(q) || b.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000') || b.vehicle.plate.toLowerCase().includes(q))) return false;
      return true;
    });
    list.sort((a, b) => (filter === 'upcoming' || filter === 'today') ? (a.date + a.time).localeCompare(b.date + b.time) : b.createdAt.localeCompare(a.createdAt));
    const counts = { pending: 0, approved: 0 };
    for (const b of db.bookings) if (counts[b.status] != null) counts[b.status]++;
    return send(res, 200, { bookings: list.slice(0, 300).map((x) => { const v = adminView(x); if (v.inspection) v.inspection = { done: !!v.inspection.custSig }; return v; }), counts, today });
  }
  if (p === '/api/admin/bookings' && m === 'POST') {
    try {
      const b = buildBooking(body, true);
      b.status = STATUSES.includes(body.status) ? body.status : 'confirmed';
      addHistory(b, 'Created by staff (walk-in/phone)', who);
      awardStamp(b);
      db.bookings.push(b); save(); emitBooking(b);
      return send(res, 201, adminView(b));
    } catch (e) { return fail(res, 400, e.message); }
  }
  t = /^\/api\/admin\/bookings\/([A-Z0-9-]+)$/i.exec(p);
  if (t) {
    const b = db.bookings.find((x) => x.ref === t[1].toUpperCase());
    if (!b) return fail(res, 404, 'Not found');
    if (m === 'GET') return send(res, 200, { ...adminView(b), loyalty: loyaltyFor(b) });
    if (m === 'PATCH') {
      const was = b.status;
      try { applyAction(b, body, who); } catch (e) { return fail(res, 400, e.message); }
      if (body.action === 'status' && was !== 'completed') awardStamp(b);
      save(); emitBooking(b);
      return send(res, 200, adminView(b));
    }
    if (m === 'DELETE') {
      for (const ph of b.photos || []) await delPhoto(`${b.ref}-${ph.id}.jpg`);
      db.bookings = db.bookings.filter((x) => x !== b);
      save();
      return send(res, 200, { ok: true });
    }
  }
  let pm2 = /^\/api\/admin\/bookings\/([A-Z0-9-]+)\/photos(?:\/(\w+))?$/i.exec(p);
  if (pm2) {
    const b = db.bookings.find((x) => x.ref === pm2[1].toUpperCase());
    if (!b) return fail(res, 404, 'Not found');
    b.photos = b.photos || [];
    if (m === 'POST' && !pm2[2]) {
      const mt = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
      if (!mt) return fail(res, 400, 'Please upload a photo.');
      if (b.photos.length >= 8) return fail(res, 400, 'Maximum 8 photos per booking.');
      const buf = Buffer.from(mt[1], 'base64');
      if (buf.length > 2200000 || buf[0] !== 0xff || buf[1] !== 0xd8) return fail(res, 400, 'Photo is too large or not a JPEG.');
      const id = crypto.randomBytes(5).toString('hex');
      try {
        const urlp = await putPhoto(`${b.ref}-${id}.jpg`, buf);
        b.photos.push({ id, kind: body.kind === 'after' ? 'after' : 'before', url: urlp, at: nowIso() });
      } catch (e) { return fail(res, 500, e.message); }
      save();
      return send(res, 200, adminView(b));
    }
    if (m === 'DELETE' && pm2[2]) {
      const ph = b.photos.find((x) => x.id === pm2[2]);
      if (ph) { await delPhoto(`${b.ref}-${ph.id}.jpg`); b.photos = b.photos.filter((x) => x !== ph); save(); }
      return send(res, 200, adminView(b));
    }
    return fail(res, 405, 'Method not allowed');
  }
  if (p === '/api/admin/promos' && m === 'GET') return send(res, 200, { promos: promoList() });
  if (p === '/api/admin/promos' && m === 'POST') {
    const code = normCode(body.code), value = Number(body.value);
    if (code.length < 3) return fail(res, 400, 'Code must be at least 3 letters or numbers.');
    if (!(value > 0)) return fail(res, 400, 'Enter a discount value.');
    const type = body.type === 'percent' ? 'percent' : 'amount';
    if (type === 'percent' && value > 100) return fail(res, 400, 'Percent cannot be over 100.');
    const old = promoList().find((x) => x.code === code);
    const pr = old || { code, used: 0 };
    Object.assign(pr, {
      type, value, active: body.active !== false,
      expires: /^\d{4}-\d\d-\d\d$/.test(body.expires || '') ? body.expires : '',
      maxUses: Math.max(0, Math.floor(Number(body.maxUses) || 0)), minSpend: Math.max(0, Number(body.minSpend) || 0),
    });
    if (!old) promoList().push(pr);
    save();
    return send(res, 200, { promos: promoList() });
  }
  let pm = /^\/api\/admin\/promos\/([A-Z0-9_-]+)$/.exec(p);
  if (pm && (m === 'DELETE' || m === 'PUT')) {
    const pr = promoList().find((x) => x.code === pm[1]);
    if (!pr) return fail(res, 404, 'Code not found');
    if (m === 'DELETE') db.promos = promoList().filter((x) => x !== pr); else pr.active = !pr.active;
    save();
    return send(res, 200, { promos: promoList() });
  }
  if (p === '/api/admin/loyalty' && m === 'GET') {
    const q = (url.searchParams.get('q') || '').toLowerCase().trim();
    const L = loy();
    const list = custs().filter((c) => !q || [c.name, c.email, c.phone, c.code].some((x) => String(x || '').toLowerCase().includes(q)) || (q.replace(/\D/g, '') && c.phone && samePhone(c.phone, q)))
      .sort((a, z) => (z.stamps || 0) - (a.stamps || 0) || z.createdAt.localeCompare(a.createdAt)).slice(0, 300)
      .map((c) => ({ name: c.name, email: c.email, phone: c.phone || '', stamps: c.stamps || 0, visits: c.visits || 0, code: c.code, token: c.cardId, ready: (c.stamps || 0) >= L.goal }));
    return send(res, 200, { customers: list, total: custs().length, settings: L });
  }
  const lm = /^\/api\/admin\/loyalty\/([A-Za-z0-9_-]+)$/.exec(p);
  if (lm) {
    const c = custs().find((x) => x.cardId === lm[1] || x.code === lm[1].toUpperCase());
    if (!c) return fail(res, 404, 'Card not found');
    const detail = () => ({ customer: { name: c.name, email: c.email, phone: c.phone || '', provider: c.provider, createdAt: c.createdAt, code: c.code, referredBy: (custs().find((x) => x.id === c.referredBy) || {}).name || '' }, card: cardView(c), referrals: referralsOf(c), bookings: bookingsOf(c).slice(0, 10) });
    if (m === 'GET') return send(res, 200, detail());
    if (m === 'POST') {
      let applied = 0;
      try {
        if (body.action === 'add') { c.stamps = (c.stamps || 0) + 1; logCard(c, clean(body.note, 100) || 'Stamp added by ' + who, 1); }
        else if (body.action === 'remove') {
          if (!(c.stamps > 0)) throw new Error('No stamps to remove.');
          c.stamps -= 1; logCard(c, clean(body.note, 100) || 'Stamp removed by ' + who, -1);
        } else if (body.action === 'redeem') applied = redeemCard(c, who, clean(body.ref, 40));
        else throw new Error('Unknown action');
      } catch (e) { return fail(res, 400, e.message); }
      save();
      return send(res, 200, { ...detail(), applied });
    }
    return fail(res, 405, 'Method not allowed');
  }
  if (p === '/api/admin/services' && m === 'GET') return send(res, 200, { services: db.services, sizes: SIZES });
  if (p === '/api/admin/services' && m === 'PUT') {
    if (!Array.isArray(body.services)) return fail(res, 400, 'Bad data');
    const GROUPS = ['Wash', 'Detailing', 'Coating', 'Add-on'];
    for (const ns of body.services) {
      let s = findService(ns.id);
      if (ns.remove) { if (s) db.services = db.services.filter((x) => x !== s); continue; }
      if (!s) {
        if (!ns.isNew || !clean(ns.name, 80)) continue;
        s = { id: 's' + crypto.randomBytes(4).toString('hex'), group: 'Wash', name: '', hours: 1, prices: {}, includes: [] };
        for (const z of SIZES) s.prices[z.id] = 0;
        db.services.push(s);
      }
      s.disabled = !!ns.disabled;
      s.name = clean(ns.name, 80) || s.name;
      if (GROUPS.includes(ns.group)) s.group = ns.group;
      for (const k of ['tagline', 'warranty', 'priceNote']) if (typeof ns[k] === 'string') { const v = clean(ns[k], 120); if (v) s[k] = v; else delete s[k]; }
      for (const k of ['description', 'notes']) if (typeof ns[k] === 'string') s[k] = clean(ns[k], 1000);
      if (Array.isArray(ns.includes)) s.includes = ns.includes.map((x) => clean(x, 120)).filter(Boolean).slice(0, 30);
      if (typeof ns.popular === 'boolean') s.popular = ns.popular;
      for (const k of Object.keys(s.prices)) if (ns.prices && Number(ns.prices[k]) >= 0) s.prices[k] = Number(ns.prices[k]);
      if (ns.hours > 0) s.hours = Number(ns.hours);
    }
    save();
    return send(res, 200, { services: db.services });
  }
  if (p === '/api/admin/settings' && m === 'GET') return send(res, 200, { settings: settingsView() });
  if (p === '/api/admin/email/test' && m === 'POST') {
    const to = clean(body.to, 100).toLowerCase();
    if (!validEmail(to)) return fail(res, 400, 'Enter a valid email address.');
    if (limited('etest:' + who, 10, 3600000)) return fail(res, 429, 'Too many test emails. Try again later.');
    try { await sendEmail(to, 'CGR Carwash test email', 'This is a test email from CGR Carwash. Email sign-in is working.', '<p>This is a test email from CGR Carwash. Email sign-in is working.</p>'); }
    catch (e) { return fail(res, 400, e.notConfigured ? 'Set the provider, API key and from address, save settings, then try again.' : e.message); }
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/settings' && m === 'PUT') {
    const s = db.settings, n = body.settings || {};
    if (n.business) for (const k of ['name', 'phone', 'address', 'facebook']) s.business[k] = clean(n.business[k], 160);
    if (n.business && typeof n.business.mapLink === 'string') { const ml = clean(n.business.mapLink, 400); s.business.mapLink = /^https:\/\//i.test(ml) ? ml : ''; }
    if (n.hours) for (let d = 0; d < 7; d++) {
      const h = n.hours[d];
      if (h && /^\d\d:\d\d$/.test(h.open) && /^\d\d:\d\d$/.test(h.close) && toMin(h.open) < toMin(h.close)) s.hours[d] = { open: h.open, close: h.close, closed: !!h.closed };
    }
    if (n.bays >= 1) s.bays = Math.min(20, Math.floor(n.bays));
    if (Array.isArray(n.blackout)) s.blackout = n.blackout.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).slice(0, 400);
    if (n.vatPercent >= 0) s.vatPercent = Math.min(100, Number(n.vatPercent));
    if (typeof n.blockedPhones === 'string') s.blockedPhones = [...new Set(n.blockedPhones.split(/[,;\n]+/).map(normPhone).filter(Boolean))].slice(0, 500);
    if (typeof n.addons === 'string') s.addons = n.addons.split('\n').map((l) => l.split('|')).map(([d, p]) => ({ name: clean(d, 80), price: money(Math.max(-1e6, Math.min(1e6, Number(p) || 0))) })).filter((a) => a.name).slice(0, 40);
    if (n.depositPercent >= 0) s.depositPercent = Math.min(100, Math.round(Number(n.depositPercent)));
    if (typeof n.depositNote === 'string') s.depositNote = clean(n.depositNote, 300);
    if ('inspectionEnabled' in n) s.inspectionEnabled = !!n.inspectionEnabled;
    if ('inspectionOnTrack' in n) s.inspectionOnTrack = !!n.inspectionOnTrack;
    if (n.homeServiceFee >= 0) s.homeServiceFee = Math.min(100000, Number(n.homeServiceFee));
    if (typeof n.homeServiceNote === 'string') s.homeServiceNote = clean(n.homeServiceNote, 300);
    if (typeof n.emailProvider === 'string') s.emailProvider = ['brevo', 'resend'].includes(n.emailProvider) ? n.emailProvider : '';
    if (typeof n.emailApiKey === 'string' && !n.emailApiKey.startsWith('****')) s.emailApiKey = clean(n.emailApiKey, 300);
    if (typeof n.emailFrom === 'string') s.emailFrom = clean(n.emailFrom, 200);
    if (typeof n.googleClientId === 'string') s.googleClientId = clean(n.googleClientId, 200);
    if (typeof n.appleClientId === 'string') s.appleClientId = clean(n.appleClientId, 200);
    if (n.loyaltyGoal >= 1) s.loyaltyGoal = Math.min(50, Math.floor(Number(n.loyaltyGoal)));
    if (typeof n.loyaltyReward === 'string' && clean(n.loyaltyReward, 100)) s.loyaltyReward = clean(n.loyaltyReward, 100);
    if (typeof n.loyaltyNote === 'string') s.loyaltyNote = clean(n.loyaltyNote, 400);
    if ('loyaltyEnabled' in n) s.loyaltyEnabled = !!n.loyaltyEnabled;
    save();
    return send(res, 200, { settings: settingsView() });
  }
  if (p === '/api/admin/password' && m === 'POST') {
    const a = db.admins.find((x) => x.username === who);
    if (!checkPw(String(body.current || ''), a)) return fail(res, 400, 'Current password is wrong.');
    if (String(body.next || '').length < 8) return fail(res, 400, 'New password must be at least 8 characters.');
    Object.assign(a, hashPw(body.next)); save();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/reports' && m === 'GET') {
    const from = url.searchParams.get('from') || '0000-00-00', to = url.searchParams.get('to') || '9999-99-99';
    const inRange = db.bookings.filter((b) => b.date >= from && b.date <= to);
    const done = inRange.filter((b) => b.status === 'completed');
    const sum = (arr, f) => money(arr.reduce((a, b) => a + f(invoiceTotals(b.invoice)), 0));
    const byService = {}, byHour = {};
    for (const b of inRange.filter((x) => !['declined', 'cancelled'].includes(x.status))) {
      for (const id of b.serviceIds) byService[id] = (byService[id] || 0) + 1;
      const h = b.time.slice(0, 2); byHour[h] = (byHour[h] || 0) + 1;
    }
    const live = inRange.filter((b) => !['declined', 'cancelled'].includes(b.status));
    const rated = inRange.filter((b) => b.review);
    return send(res, 200, {
      avgRating: rated.length ? Math.round(rated.reduce((a, b) => a + b.review.rating, 0) / rated.length * 10) / 10 : 0, reviewCount: rated.length,
      totalBookings: inRange.length, completed: done.length,
      cancelled: inRange.filter((b) => b.status === 'cancelled').length, declined: inRange.filter((b) => b.status === 'declined').length,
      revenueCollected: sum(inRange, (t2) => t2.paid), unpaidBalance: sum(live, (t2) => Math.max(t2.balance, 0)),
      discounts: sum(inRange, (t2) => t2.discount),
      byService: Object.entries(byService).map(([id, n]) => ({ name: findService(id)?.name || id, count: n })).sort((a, b) => b.count - a.count),
      byHour: Object.entries(byHour).map(([h, n]) => ({ hour: h + ':00', count: n })).sort((a, b) => a.hour.localeCompare(b.hour)),
    });
  }
  if (p === '/api/admin/export.csv' && m === 'GET') {
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Reference', 'Status', 'Date', 'Time', 'Name', 'Phone', 'Plate', 'Size', 'Services', 'Total', 'Paid', 'Balance']];
    for (const b of db.bookings) {
      const t2 = invoiceTotals(b.invoice);
      rows.push([b.ref, b.status, b.date, b.time, b.name, b.phone, b.vehicle.plate, b.size, b.serviceIds.map((i) => findService(i)?.name || i).join(' + '), t2.total, t2.paid, t2.balance]);
    }
    return send(res, 200, '\ufeff' + rows.map((r) => r.map(esc).join(',')).join('\r\n'), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="cgr-bookings.csv"' });
  }
  return fail(res, 404, 'Not found');
}

function applyAction(b, body, who) {
  const a = body.action;
  if (a === 'status') {
    if (!STATUSES.includes(body.status)) throw new Error('Bad status');
    b.status = body.status;
    if (b.status === 'in_service' && !b.startedAt) b.startedAt = nowIso();
    if (b.status === 'ready' || b.status === 'completed') b.finishedAt = b.finishedAt || nowIso();
    if (typeof body.note === 'string') b.publicNote = clean(body.note, 300);
    if (b.status !== 'reschedule') b.proposed = null;
    addHistory(b, 'Status → ' + b.status + (b.publicNote ? ': ' + b.publicNote : ''), who);
  } else if (a === 'propose') {
    if (!/^\d{4}-\d\d-\d\d$/.test(body.date) || !/^\d\d:\d\d$/.test(body.time)) throw new Error('Choose date and time');
    b.proposed = { date: body.date, time: body.time };
    b.status = 'reschedule'; b.publicNote = clean(body.note, 300);
    addHistory(b, `Proposed ${body.date} ${body.time}`, who);
  } else if (a === 'schedule') {
    if (!/^\d{4}-\d\d-\d\d$/.test(body.date) || !/^\d\d:\d\d$/.test(body.time)) throw new Error('Choose date and time');
    b.date = body.date; b.time = body.time; b.proposed = null;
    addHistory(b, `Rescheduled to ${body.date} ${body.time}`, who);
  } else if (a === 'duration') {
    const h = Math.round(Number(body.hours) * 2) / 2;
    if (!(h >= 0.5 && h <= 48)) throw new Error('Duration must be between 0.5 and 48 hours');
    if (!body.force) {
      const s = db.settings, hh = s.hours[dow(b.date)];
      if (hh && !hh.closed) {
        const start = toMin(b.time), len = Math.min(h * 60, toMin(hh.close) - start), step = s.slotMinutes, usage = {};
        for (const o of db.bookings) {
          if (o.ref === b.ref || o.date !== b.date || !ACTIVE.includes(o.status)) continue;
          const os = toMin(o.time), ol = Math.min(o.durationHours * 60, toMin(hh.close) - os);
          for (let t = os; t < os + ol; t += step) usage[t] = (usage[t] || 0) + 1;
        }
        for (let t = start; t < start + len; t += step) if ((usage[t] || 0) >= s.bays) throw new Error('Schedule clash: all bays are busy at ' + fromMin(t) + '. Confirm to apply anyway.');
      }
    }
    b.durationHours = h;
    addHistory(b, `Duration set to ${h}h`, who, false);
  } else if (a === 'checklist') {
    for (const k of ['called', 'details', 'payment']) if (k in body) b.checklist[k] = !!body[k];
    b.updatedAt = nowIso();
  } else if (a === 'inspection') {
    const old = b.inspection || {};
    if (db.settings.inspectionEnabled === false) throw new Error('Pre-inspection is turned off in Settings');
    if (body.share !== undefined && !body.items) {
      if (!b.inspection) throw new Error('Start the inspection first');
      b.inspection.showCust = !!body.share; b.updatedAt = nowIso(); return;
    }
    if (body.unlock) {
      if (!old.custSig) throw new Error('Not signed');
      b.inspection = { ...old, custSig: '', detSig: '', signedAt: null };
      addHistory(b, 'Pre-inspection unlocked for editing', who, false);
      b.updatedAt = nowIso(); return;
    }
    if (old.custSig) throw new Error('Inspection is signed and locked. Unlock it to edit.');
    const items = {};
    for (let i = 1; i <= 31; i++) { const v = body.items && body.items[i]; if (['g', 'm', 'p'].includes(v)) items[i] = v; }
    const pins = (Array.isArray(body.pins) ? body.pins : []).slice(0, 40).map((p) => ({
      n: Math.min(31, Math.max(1, Math.round(Number(p.n)) || 1)), view: 'sheet',
      x: Math.min(100, Math.max(0, Number(p.x) || 0)), y: Math.min(100, Math.max(0, Number(p.y) || 0)),
    }));
    const sig = (s) => (typeof s === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 40000 ? s : '');
    const custSig = sig(body.custSig), detSig = sig(body.detSig);
    b.inspection = {
      body: ['sedan', 'hatchback', 'suv', 'auv', 'pickup', 'van'].includes(body.body) ? body.body : 'sedan', items, pins, custom: clean(body.custom, 60), notes: clean(body.notes, 1000), recs: clean(body.recs, 1000), detailer: clean(body.detailer, 60), mileage: clean(body.mileage, 20),
      custSig, detSig, signedAt: custSig ? nowIso() : null, updatedAt: nowIso(),
      showCust: body.share !== undefined ? !!body.share : old.showCust !== undefined ? old.showCust : !!db.settings.inspectionOnTrack,
    };
    if (custSig) addHistory(b, 'Pre-inspection signed by customer', who, false);
    b.updatedAt = nowIso();
  } else if (a === 'reminded') {
    b.reminded = body.value === false ? null : nowIso();
    b.updatedAt = nowIso();
  } else if (a === 'log') {
    const text = clean(body.text, 300);
    if (!text) throw new Error('Write a note');
    b.contactLog.push({ at: nowIso(), by: who, text });
    b.updatedAt = nowIso();
  } else if (a === 'note') {
    b.adminNote = clean(body.text, 1000); b.updatedAt = nowIso();
  } else if (a === 'invoice') {
    const inv = b.invoice;
    if ('lines' in body) { inv.lines = sanitizeLines(body.lines); inv.edited = true; }
    if (body.discount) { inv.discount = { type: body.discount.type === 'percent' ? 'percent' : 'amount', value: Math.max(0, Number(body.discount.value) || 0) }; inv.edited = true; }
    if ('vatPercent' in body) inv.vatPercent = Math.min(100, Math.max(0, Number(body.vatPercent) || 0));
    if ('visible' in body) inv.visible = !!body.visible;
    if ('notes' in body) inv.notes = clean(body.notes, 300);
    b.history.push({ at: nowIso(), status: b.status, text: 'Invoice edited', by: who, public: false });
    b.updatedAt = nowIso();
  } else if (a === 'payment') {
    const amount = money(Number(body.amount));
    if (!(amount > 0)) throw new Error('Enter an amount');
    b.invoice.payments.push({ amount, method: clean(body.method, 30) || 'Cash', date: tzNow().date, by: who });
    b.history.push({ at: nowIso(), status: b.status, text: `Payment ₱${amount} recorded`, by: who, public: false });
    b.updatedAt = nowIso();
  } else if (a === 'removePayment') {
    const i = Number(body.index);
    if (!b.invoice.payments[i]) throw new Error('Not found');
    b.invoice.payments.splice(i, 1); b.updatedAt = nowIso();
  } else throw new Error('Unknown action');
}

async function run(req, res) {
  if (req.url.startsWith('/api/')) await loadDb();
  await handle(req, res);
  await flushDb();
}
module.exports = { run };

if (require.main === module) {
  loadDb().then(() => {
    http.createServer((req, res) => {
      run(req, res).catch((e) => { console.error(e); if (!res.headersSent) fail(res, 500, 'Server error'); });
    }).listen(PORT, () => console.log(`CGR booking running on http://localhost:${PORT}`));
  });
}
