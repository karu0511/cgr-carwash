'use strict';
let CFG = null;
const app = $('#app');
let stream = null;

const NAV = [['/', 'Home'], ['/services', 'Services'], ['/book', 'Book Now'], ['/track', 'Track Booking'], ['/contact', 'Contact'], ['/account', 'Account / Loyalty']];
const lastRef = () => localStorage.getItem('cgr_ref');

function path() { return location.pathname.replace(/\/+$/, '') || '/'; }
function go(to) { history.pushState({}, '', to); route(); window.scrollTo(0, 0); }

/* ---------- chrome ---------- */
function renderChrome() {
  const p = path();
  const act = (to) => (to === '/' ? p === '/' : p.startsWith(to)) ? 'active' : '';
  const grouped = {};
  for (const s of CFG.services) (grouped[s.group] = grouped[s.group] || []).push(s);
  const from = (s) => Math.min(...Object.values(s.prices));
  const ref = lastRef();
  $('#nav').innerHTML = `<div class="wrap">
    <a class="brand" href="/" data-link aria-label="CGR Carwash & Autodetailing"><img src="/img/logo-full.png" alt="CGR Carwash & Autodetailing"></a>
    <nav class="nav-links" aria-label="Primary">
      <a href="/" data-link class="${act('/')}">Home</a>
      <div class="dd"><button type="button" aria-haspopup="true">Services ▾</button>
        <div class="dd-menu">${CFG.services.map((s) => `<a href="/services#${s.id}" data-link>${esc(s.name)}<span>from ${peso(from(s))}</span></a>`).join('')}</div></div>
      <a href="/book" data-link class="${act('/book')}">Book Now</a>
      <a href="/track" data-link class="${act('/track')}">Track Booking</a>
      <a href="/contact" data-link class="${act('/contact')}">Contact</a>
    <a href="/account" data-link class="${act('/account')}">Account</a>
    </nav>
    <div class="nav-right">
      <span class="open-badge" id="openBadge"></span>
      <form class="track-mini" id="miniTrack"><input placeholder="Reference no." aria-label="Reference number" autocomplete="off"><button aria-label="Track">${ic.track}</button></form>
      <a class="btn primary" href="/book" data-link>Book Now</a>
      <button class="menu-btn" id="menuBtn" aria-label="Menu">${ic.menu}</button>
    </div></div>`;
  $('#tabbar').innerHTML = `
    <a href="/" data-link class="${act('/')}">${ic.home}<span>Home</span></a>
    <a href="/services" data-link class="${act('/services')}">${ic.svc}<span>Services</span></a>
    <a href="/book" data-link class="book"><span class="ic">${ic.cal}</span><span>Book</span></a>
    <a href="/track" data-link class="${act('/track')}">${ic.track}<span>Track</span>${ref ? '<i class="pip"></i>' : ''}</a>
    <a href="${CFG.business.phone ? 'tel:' + esc(CFG.business.phone) : '/contact'}" ${CFG.business.phone ? '' : 'data-link'}>${ic.call}<span>Call</span></a>`;
  $('#drawer').innerHTML = `<div class="scrim" data-close></div><div class="panel">
    <img src="/img/logo-mark.png" alt="CGR" style="height:38px;width:auto;align-self:flex-start;margin-bottom:10px">
    ${NAV.map(([to, l]) => `<a href="${to}" data-link>${l}</a>`).join('')}
    ${ref ? `<a href="/track/${esc(ref)}" data-link>My booking · ${esc(ref)}</a>` : ''}
    <hr style="border:0;border-top:1px solid var(--line);width:100%">
    ${CFG.business.phone ? `<a href="tel:${esc(CFG.business.phone)}">Call ${esc(CFG.business.phone)}</a>` : ''}
    ${dirUrl() ? `<a target="_blank" rel="noopener" href="${esc(dirUrl())}">Get directions</a>` : ''}
    ${CFG.business.facebook ? `<a target="_blank" rel="noopener" href="${esc(CFG.business.facebook)}">Message us on Facebook</a>` : ''}</div>`;
  $('#foot').innerHTML = `<div>© ${new Date().getFullYear()} ${esc(CFG.business.name)}${CFG.business.address ? ' · ' + esc(CFG.business.address) : ''}${CFG.business.phone ? ' · ' + esc(CFG.business.phone) : ''}</div>`;
  updateOpen();
}
function updateOpen() {
  const s = openState(CFG), el = $('#openBadge');
  if (el && s) { el.className = 'open-badge' + (s.open ? ' open' : ''); el.innerHTML = `<i class="dot"></i>${s.text}`; }
}
setInterval(() => CFG && updateOpen(), 60000);

let lastY = 0;
addEventListener('scroll', () => {
  const nav = $('#nav'), y = scrollY;
  nav.classList.toggle('scrolled', y > 4);
  nav.classList.toggle('hide', y > lastY && y > 120);
  lastY = y;
}, { passive: true });

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); $('#drawer').classList.remove('open'); go(a.getAttribute('href')); return; }
  if (e.target.closest('#menuBtn')) $('#drawer').classList.add('open');
  if (e.target.closest('[data-close]')) $('#drawer').classList.remove('open');
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'miniTrack' || e.target.classList.contains('trackForm')) {
    e.preventDefault();
    const v = e.target.querySelector('input').value.trim().toUpperCase();
    if (v) go('/track/' + encodeURIComponent(v));
  }
});
addEventListener('popstate', route);

/* ---------- pages ---------- */
const minPrice = (s) => Math.min(...Object.values(s.prices));
function serviceCards(withIncludes) {
  const groups = {};
  for (const s of CFG.services) (groups[s.group] = groups[s.group] || []).push(s);
  return Object.entries(groups).map(([g, list]) => `<div class="group-title">${esc(g)}</div><div class="grid">${list.map((s) => `
    <div class="card svc" id="${s.id}"><h3 style="margin:0">${esc(s.name)}${s.popular ? ' <span class="tag">Popular</span>' : ''}</h3><div class="muted small">${esc(s.tagline || '')}${s.warranty ? ' · ' + esc(s.warranty) + ' warranty' : ''}</div>
    ${s.description ? `<p class="small" style="margin:8px 0 0">${esc(s.description)}</p>` : ''}
    <div class="price">${s.priceNote ? esc(s.priceNote) : 'from ' + peso(minPrice(s))}</div>
    ${s.priceNote ? '' : `<table class="small"><tr>${CFG.sizes.map((z) => `<th>${z.id}</th>`).join('')}</tr><tr>${CFG.sizes.map((z) => `<td>${peso(s.prices[z.id])}</td>`).join('')}</tr></table>`}
    ${withIncludes && s.includes.length ? `<details style="margin-top:8px" open><summary class="small muted" style="cursor:pointer">What's included</summary><ul>${s.includes.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></details>` : ''}
    ${withIncludes && s.notes ? `<p class="muted small">Note: ${esc(s.notes)}</p>` : ''}
    <div style="margin-top:auto;padding-top:10px"><a class="btn sm" href="/book?s=${s.id}" data-link>Book this</a></div></div>`).join('')}</div>`).join('');
}

function pageHome() {
  const ref = lastRef();
  app.innerHTML = `<section class="hero">
    <img class="logo" src="/img/logo-full.png" alt="CGR Carwash & Autodetailing">
    <p class="lead">Book in about a minute. No account needed. Track your booking with a reference number.</p>
    <div class="actions"><a class="btn primary" href="/book" data-link>Book a service</a><a class="btn" href="/services" data-link>View services &amp; prices</a></div>
    <form class="card trackbox trackForm"><label style="margin-top:0" for="hr">Already booked? Track your booking</label>
      <div class="row" style="flex-wrap:nowrap"><input id="hr" placeholder="CGR-250112-7K4P" autocomplete="off" style="text-transform:uppercase" value="${esc(ref || '')}"><button class="btn primary" style="flex:0 0 auto">Track</button></div></form>
  </section>
  <h2 style="margin-top:44px">Popular services</h2>
  <div class="grid">${CFG.services.filter((s) => ['signature', 'interior', 'ceramic', 'polish'].includes(s.id)).map((s) => `
    <a class="card svc" href="/services#${s.id}" data-link><h3 style="margin:0">${esc(s.name)}</h3><div class="muted small">${esc(s.tagline || '')}</div><div class="price">from ${peso(minPrice(s))}</div></a>`).join('')}</div>
  <h2 style="margin-top:44px">How it works</h2>
  <div class="grid">${[['1', 'Choose a service', 'Pick your service and vehicle size. The price updates instantly.'], ['2', 'Pick a time', 'Only open slots are shown.'], ['3', 'Get your reference number', 'Keep it. Check approval and your invoice any time.'], ['4', 'We call you', 'Our staff will call to verify details and payment.']].map(([n, t, d]) => `<div class="card"><div class="muted small">Step ${n}</div><h3>${t}</h3><p class="muted small">${d}</p></div>`).join('')}</div>`;
}

function pageServices() {
  app.innerHTML = `<h1>Services &amp; prices</h1><p class="muted">Prices depend on your vehicle size. S = Small, M = Medium, L = Large, XL = Extra Large.</p>
    <p class="muted small">${CFG.sizes.map((z) => `<b>${z.id}</b> ${esc(z.hint)}`).join(' · ')}</p>${serviceCards(true)}
    <p class="muted small" style="margin-top:24px">${esc(CFG.homeServiceNote)}</p>`;
  if (location.hash) $(location.hash)?.scrollIntoView();
}

function pageContact() {
  const b = CFG.business, days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  app.innerHTML = `<div class="narrow"><h1>Contact</h1><div class="card stack">
    ${b.phone ? `<p><b>Phone</b><br><a href="tel:${esc(b.phone)}">${esc(b.phone)}</a></p>` : ''}
    ${dirUrl() ? `<p><b>Address</b><br>${esc(b.address || 'Open the pin below')}<br><a class="muted small" target="_blank" rel="noopener" href="${esc(dirUrl())}">📍 Open pin &amp; get directions</a></p>` : ''}
    ${b.facebook ? `<p><b>Facebook</b><br><a target="_blank" rel="noopener" href="${esc(b.facebook)}">${esc(b.facebook)}</a></p>` : ''}
    <div><b>Opening hours</b><table>${[1, 2, 3, 4, 5, 6, 0].map((d) => { const h = CFG.hours[d]; return `<tr><td>${days[d]}</td><td class="num">${h.closed ? 'Closed' : fmtTime(h.open) + ' – ' + fmtTime(h.close)}</td></tr>`; }).join('')}</table></div>
    ${!b.phone && !b.address ? '<p class="muted small">Contact details will appear here once the shop adds them in Admin → Settings.</p>' : ''}
  </div></div>`;
}

/* ---------- account / loyalty ---------- */
let ACCT = null, acctTab = 'card';
const loadScript = (src) => new Promise((ok, no) => {
  if (document.querySelector(`script[src="${src}"]`)) return ok();
  const s = document.createElement('script');
  s.src = src; s.async = true; s.onload = ok; s.onerror = () => no(new Error('Could not load the sign-in service.'));
  document.head.appendChild(s);
});
const stampsHtml = (c) => {
  const cols = c.goal <= 5 ? c.goal : Math.min(7, Math.ceil(c.goal / 2)), got = Math.min(c.stamps, c.goal);
  let h = `<div class="lc-stamps" style="grid-template-columns:repeat(${cols},1fr)">`;
  for (let i = 1; i <= c.goal; i++) h += `<div class="lc-s ${i <= got ? 'f' : ''}">${i <= got ? '&#10003;' : i}</div>`;
  return h + '</div>';
};

async function pageAccount() {
  app.innerHTML = '<div class="narrow"><p class="muted">Loading&hellip;</p></div>';
  try { ACCT = await api('/me'); localStorage.setItem('cgr_acct', '1'); renderAccount(); }
  catch (ex) {
    if (ex.status !== 401) { app.innerHTML = `<div class="narrow"><p class="err">${esc(ex.message)}</p></div>`; return; }
    ACCT = null; localStorage.removeItem('cgr_acct'); renderSignIn();
  }
}

async function acctSignIn(pathName, body) {
  const ref = localStorage.getItem('cgr_refcode');
  ACCT = await api(pathName, { method: 'POST', body: { ...body, ...(ref ? { ref } : {}) } });
  localStorage.setItem('cgr_acct', '1');
  acctTab = 'card';
  renderAccount();
}

async function renderSignIn() {
  let c;
  try { c = await api('/auth/config'); } catch { c = { google: null, apple: null }; }
  const ref = localStorage.getItem('cgr_refcode');
  app.innerHTML = `<div class="narrow"><h1>Account &amp; loyalty</h1><div class="card stack">
    <p class="muted" style="margin-top:0">Sign in to see your loyalty card, your bookings and your referral code. You do not need an account to book or track.</p>
    ${ref ? `<p class="small">Referral code <b>${esc(ref)}</b> will be applied to your new account.</p>` : ''}
    <div id="emailbox" class="stack"></div>
    <p class="muted small center" style="margin:4px 0">&mdash; or &mdash;</p>
    ${c.google ? '<div id="gbtn" style="min-height:44px"></div>' : ''}
    ${c.apple ? '<button class="btn block" id="abtn" type="button">Sign in with Apple</button>' : ''}
    ${c.dev ? '<form id="devf" class="stack"><p class="tag">Dev login</p><input id="devemail" type="email" placeholder="email" required><input id="devname" placeholder="name"><button class="btn block">Dev sign in</button></form>' : ''}
    <div class="err" id="err"></div>
    <p class="small center"><a href="/book" data-link class="muted">Book without an account</a></p></div></div>`;
  const err = (m) => { const e = $('#err'); if (e) e.textContent = m; };
  let mail = '', cool = 0, coolT = null;
  const emailStep1 = () => {
    clearInterval(coolT);
    $('#emailbox').innerHTML = '<form id="emf" class="stack"><label for="emailin">Email</label><input id="emailin" type="email" autocomplete="email" placeholder="you@example.com" required value="' + esc(mail) + '"><button class="btn primary block" id="emsend">Send code</button></form>';
  };
  const tick = () => {
    const b = $('#emresend'); if (!b) return clearInterval(coolT);
    b.disabled = cool > 0; b.textContent = cool > 0 ? 'Resend code (' + cool + 's)' : 'Resend code';
    if (cool > 0) cool--; else clearInterval(coolT);
  };
  const emailStep2 = (note) => {
    $('#emailbox').innerHTML = '<form id="emv" class="stack"><p class="small" style="margin:0">' + esc(note || 'We sent a 6-digit code to') + ' <b>' + esc(mail) + '</b>. Check your spam folder.</p><input id="emcode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="123456" required style="letter-spacing:4px;text-align:center;font-size:20px"><button class="btn primary block">Verify</button>'
      + '<div class="row" style="justify-content:space-between"><button type="button" class="btn" id="emresend" style="flex:0 0 auto"></button><button type="button" class="btn" id="emchange" style="flex:0 0 auto">Use a different email</button></div></form>';
    clearInterval(coolT); cool = 30; tick(); coolT = setInterval(tick, 1000);
    $('#emcode').focus();
  };
  const emailSend = async (resend) => {
    err('');
    const r = await api('/auth/email/start', { method: 'POST', body: { email: mail } });
    emailStep2(r.devCode ? 'Dev code ' + r.devCode + ' for' : resend ? 'New code sent to' : '');
  };
  emailStep1();
  if (c.google) {
    loadScript('https://accounts.google.com/gsi/client').then(() => {
      google.accounts.id.initialize({ client_id: c.google, callback: (r) => acctSignIn('/auth/google', { credential: r.credential }).catch((ex) => err(ex.message)) });
      google.accounts.id.renderButton($('#gbtn'), { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'rectangular', width: Math.min(320, ($('#gbtn').clientWidth || 320)) });
    }).catch((ex) => err(ex.message));
  }
  app.onclick = async (e) => {
    if (e.target.closest('#emchange')) { err(''); return emailStep1(); }
    if (e.target.closest('#emresend')) { try { await emailSend(true); } catch (ex) { err(ex.message); } return; }
    if (!e.target.closest('#abtn')) return;
    try {
      await loadScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js');
      AppleID.auth.init({ clientId: c.apple, scope: 'name email', redirectURI: location.origin + '/account', usePopup: true });
      const r = await AppleID.auth.signIn();
      const n = r.user && r.user.name;
      await acctSignIn('/auth/apple', { id_token: r.authorization.id_token, name: n ? [n.firstName, n.lastName].filter(Boolean).join(' ') : '' });
    } catch (ex) { if (!ex || ex.error !== 'popup_closed_by_user') err((ex && ex.message) || 'Apple sign-in was cancelled.'); }
  };
  app.onsubmit = async (e) => {
    if (e.target.id === 'emf') {
      e.preventDefault(); mail = $('#emailin').value.trim().toLowerCase();
      const b = $('#emsend'); b.disabled = true;
      try { await emailSend(false); } catch (ex) { err(ex.message); b.disabled = false; }
      return;
    }
    if (e.target.id === 'emv') {
      e.preventDefault(); const b = e.target.querySelector('button.primary'); b.disabled = true;
      try { await acctSignIn('/auth/email/verify', { email: mail, code: $('#emcode').value.trim() }); } catch (ex) { err(ex.message); b.disabled = false; }
      return;
    }
    if (e.target.id !== 'devf') return;
    e.preventDefault();
    try { await acctSignIn('/auth/dev', { email: $('#devemail').value, name: $('#devname').value }); } catch (ex) { err(ex.message); }
  };
}

function renderAccount() {
  const a = ACCT, c = a.card, me = a.customer;
  const tabs = [['card', 'Loyalty card'], ['bk', 'My bookings'], ['ref', 'Refer a friend'], ['me', 'Account']];
  const inv = `${location.origin}/book?ref=${me.code}`;
  let body = '';
  if (acctTab === 'card') {
    const left = Math.max(0, c.goal - c.stamps);
    body = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:nowrap"><div><h2 style="margin:0">Hi, ${esc(me.name.split(' ')[0])}</h2><span class="muted small">Loyalty card</span></div><span class="tag">${c.visits} visit${c.visits === 1 ? '' : 's'}</span></div>
      ${c.enabled ? `${stampsHtml(c)}<div class="lc-bar"><i style="width:${Math.min(100, c.stamps / c.goal * 100)}%"></i></div>
      ${c.ready ? `<div class="lc-reward"><b>&#127873; ${esc(c.reward)} unlocked!</b><div class="muted small">Show the QR code below to redeem.</div></div>` : `<p class="muted" style="margin:12px 0 0">${left} more stamp${left === 1 ? '' : 's'} to: <b style="color:var(--text)">${esc(c.reward)}</b></p>`}
      ${c.note ? `<p class="muted small" style="margin:6px 0 0">${esc(c.note)}</p>` : ''}` : '<p class="muted">Loyalty stamps are paused right now.</p>'}</div>
      <div class="card center"><h3>Show this at the shop</h3><div class="lc-qr">${qrSvg(`${location.origin}/admin#/loyalty/${c.token}`)}</div><p class="muted small" style="margin:0">Staff scan this to add a stamp or redeem your reward.</p></div>
      <div class="card"><h3>History</h3>${c.log.map((l) => `<div class="lc-row"><div>${esc(l.text)}<div class="muted small">${fmtStamp(l.at)}</div></div><span class="tag">${l.delta > 0 ? '+' : ''}${l.delta}</span></div>`).join('') || '<p class="muted small">No stamps yet. You earn 1 stamp for every completed service.</p>'}</div>`;
  } else if (acctTab === 'bk') {
    body = `<div class="card"><h3>My bookings</h3>${a.bookings.map((b) => `<a class="lc-row" href="/track/${esc(b.ref)}" data-link><div><b>${esc(b.services)}</b><div class="muted small">${esc(b.ref)} · ${fmtDate(b.date)} ${fmtTime(b.time)}</div></div>${badge(b.status)}</a>`).join('') || '<p class="muted small">No bookings found yet.</p>'}
      <p class="muted small">Bookings are matched by your account email or the mobile number saved under Account.</p><a class="btn primary" href="/book" data-link style="margin-top:8px">+ Book again</a></div>`;
  } else if (acctTab === 'ref') {
    body = `<div class="card"><h2>Refer a friend</h2><p class="muted">When your friend completes their first job, you both get 1 stamp.</p>
      <div class="lc-code">${esc(me.code)}</div><button class="btn primary block" data-copy="${esc(inv)}" type="button">Copy invite link</button></div>
      ${me.canRefer ? `<div class="card"><h3>Have a friend's code?</h3><div class="row" style="flex-wrap:nowrap"><input id="refin" placeholder="CGR-XXXXX" style="text-transform:uppercase" value="${esc(localStorage.getItem('cgr_refcode') || '')}"><button class="btn" id="refgo" style="flex:0 0 auto" type="button">Apply</button></div><div class="err" id="err"></div></div>` : ''}
      <div class="card"><h3>Your referrals</h3>${a.referrals.map((r) => `<div class="lc-row"><b>${esc(r.name)}</b><span class="muted small">${r.done ? 'Joined, 1st job done (+1 stamp)' : 'Joined, waiting for 1st job'}</span></div>`).join('') || '<p class="muted small">No referrals yet.</p>'}</div>`;
  } else {
    body = `<div class="card stack"><h3>Account</h3><dl class="lc-kv"><dt>Name</dt><dd>${esc(me.name)}</dd><dt>Email</dt><dd>${esc(me.email || '—')}</dd><dt>Sign-in</dt><dd>${esc(me.provider)}</dd></dl>
      <form id="pf"><label for="phone">Mobile number (used to find your bookings)</label><div class="row" style="flex-wrap:nowrap"><input id="phone" type="tel" autocomplete="tel" placeholder="0917 123 4567" value="${esc(me.phone)}"><button class="btn primary" style="flex:0 0 auto">Save</button></div><div class="err" id="err"></div></form>
      <button class="btn block" id="signout" type="button">Sign out</button></div>`;
  }
  app.innerHTML = `<div class="narrow"><div class="lc-tabs">${tabs.map(([k, l]) => `<button type="button" class="${acctTab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>${body}</div>`;
  const err = (m) => { const e = $('#err'); if (e) e.textContent = m; };
  app.onclick = async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.tab) { acctTab = t.dataset.tab; renderAccount(); }
    if (t.dataset.copy) copy(t.dataset.copy);
    if (t.id === 'signout') { try { await api('/auth/logout', { method: 'POST', body: {} }); } catch { /* ignore */ } localStorage.removeItem('cgr_acct'); ACCT = null; acctTab = 'card'; renderSignIn(); }
    if (t.id === 'refgo') {
      try { ACCT = await api('/me/referral', { method: 'POST', body: { code: $('#refin').value } }); localStorage.removeItem('cgr_refcode'); toast('Referral applied'); renderAccount(); } catch (ex) { err(ex.message); }
    }
  };
  app.onsubmit = async (e) => {
    if (e.target.id !== 'pf') return;
    e.preventDefault();
    try { ACCT = await api('/me', { method: 'PUT', body: { phone: $('#phone').value } }); toast('Saved'); renderAccount(); } catch (ex) { err(ex.message); }
  };
}

/* ---------- booking ---------- */
function pageBook() {
  const pre = new URLSearchParams(location.search).get('s');
  const st = { step: 1, ids: new Set(pre ? [pre] : []), size: '', date: '', time: '', slots: null, hours: 1, geo: null, form: { home: false } };
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: CFG.timezone });
  if (localStorage.getItem('cgr_acct')) api('/me').then((a) => { const f = st.form; if (!f.name) f.name = a.customer.name; if (!f.phone) f.phone = a.customer.phone; for (const k of ['name', 'phone']) { const el = $('#' + k); if (el && !el.value) el.value = f[k] || ''; } }).catch(() => {});
  const svcTotal = () => [...st.ids].reduce((a, id) => a + (st.size ? CFG.services.find((s) => s.id === id).prices[st.size] : 0), 0);
  const fee = () => (st.form.home ? CFG.homeServiceFee || 0 : 0);
  const disc = () => (st.promo ? st.promo.discount : 0);
  const total = () => Math.max(0, svcTotal() - disc()) + fee();

  async function loadSlots() {
    st.slots = null; draw();
    try { const r = await api(`/slots?date=${st.date}&services=${[...st.ids].join(',')}`); st.slots = r.slots; st.hours = r.hours; } catch { st.slots = []; }
    draw();
  }

  function draw() {
    const stepper = `<div class="stepper">${[1, 2, 3].map((i) => `<div class="${i <= st.step ? 'done' : ''}"></div>`).join('')}</div>`;
    let body = '';
    if (st.step === 1) {
      const groups = {};
      for (const s of CFG.services) (groups[s.group] = groups[s.group] || []).push(s);
      body = `<div class="step-label">Step 1 of 3 · Service &amp; vehicle</div><h1>What do you need?</h1>
        <h3>Vehicle size</h3><div class="pick-list sizes">${CFG.sizes.map((z) => `<label class="pick"><input type="radio" name="size" value="${z.id}" ${st.size === z.id ? 'checked' : ''}><span class="box"><span><span class="t">${z.id} · ${z.label}</span><br><span class="d">${esc(z.hint)}</span></span></span></label>`).join('')}</div>
        <h3 style="margin-top:24px">Services <span class="muted small">(choose one or more)</span></h3>
        ${Object.entries(groups).map(([g, l]) => `<div class="group-title">${esc(g)}</div><div class="pick-list">${l.map((s) => `<label class="pick"><input type="checkbox" name="svc" value="${s.id}" ${st.ids.has(s.id) ? 'checked' : ''}><span class="box"><span><span class="t">${esc(s.name)}</span><br><span class="d">${esc(s.tagline || '')} · ~${s.hours}h${s.warranty ? ' · ' + esc(s.warranty) + ' warranty' : ''}</span></span><span class="p">${st.size ? (s.priceNote ? esc(s.priceNote) : peso(s.prices[st.size])) : (s.priceNote ? esc(s.priceNote) : 'from ' + peso(minPrice(s)))}</span></span></label>`).join('')}</div>`).join('')}
        <label class="pick" style="margin-top:20px"><input type="checkbox" id="home" ${st.form.home ? 'checked' : ''}><span class="box"><span><span class="t">Home service</span><br><span class="d">${esc(CFG.homeServiceNote)}</span></span><span class="p">${CFG.homeServiceFee ? '+' + peso(CFG.homeServiceFee) : ''}</span></span></label>
        <div class="err" id="err"></div>
        <div class="summary"><div><div class="muted small">Estimated total</div><b style="font-size:1.25rem">${peso(total())}</b></div><button class="btn primary" id="next">Choose date</button></div>`;
    } else if (st.step === 2) {
      body = `<div class="step-label">Step 2 of 3 · Date &amp; time</div><h1>When?</h1>
        <label for="date">Date</label><input type="date" id="date" min="${today}" value="${st.date}">
        <div style="margin-top:16px">${!st.date ? '<p class="muted">Pick a date to see available times.</p>' : st.slots === null ? '<p class="muted">Loading…</p>' : !st.slots.length ? '<p class="muted">We are closed or fully booked that day. Please try another date.</p>' : `<div class="slots">${st.slots.map((s) => `<button type="button" class="slot ${st.time === s.time ? 'sel' : ''}" data-time="${s.time}" ${s.free ? '' : 'disabled'}>${fmtTime(s.time)}</button>`).join('')}</div><p class="muted small" style="margin-top:12px">Estimated duration: ~${st.hours} hour${st.hours > 1 ? 's' : ''}. Large jobs may continue to the next day.</p>`}</div>
        <div class="err" id="err"></div>
        <div class="summary"><button class="btn" id="back">Back</button><button class="btn primary" id="next">Your details</button></div>`;
    } else {
      const f = st.form;
      body = `<div class="step-label">Step 3 of 3 · Your details</div><h1>Almost done</h1>
        <div class="card muted small">${[...st.ids].map((id) => esc(CFG.services.find((s) => s.id === id).name)).join(' + ')} · ${st.size} · ${fmtDate(st.date)} ${fmtTime(st.time)} · est. <b style="color:var(--text)">${peso(total())}</b></div>
        <form id="f"><label for="name">Full name</label><input id="name" required autocomplete="name" value="${esc(f.name || '')}">
        <label for="phone">Mobile number</label><input id="phone" type="tel" required autocomplete="tel" inputmode="tel" value="${esc(f.phone || '')}">
        <div class="row"><div><label for="make">Car make &amp; model</label><input id="make" placeholder="e.g. Toyota Vios" value="${esc(f.make || '')}"></div><div><label for="plate">Plate no. (optional)</label><input id="plate" style="text-transform:uppercase" value="${esc(f.plate || '')}"></div></div>
        ${st.form.home ? `<label for="address">Home service address</label><textarea id="address" required>${esc(f.address || '')}</textarea>
        <div class="row" style="flex-wrap:nowrap;align-items:center;margin-top:8px"><button type="button" class="btn" id="pinme" style="flex:0 0 auto">📍 Pin my location</button><span class="muted small" id="pinmsg">${st.geo ? 'Pinned ✓ Check the map below. Wrong spot? Paste a Google Maps link instead.' : 'Tap to share your exact location on Google Maps.'}</span></div>
        ${st.geo ? `<iframe class="mapframe" title="Your pinned location" loading="lazy" referrerpolicy="no-referrer" src="https://maps.google.com/maps?q=${st.geo.lat},${st.geo.lng}&z=17&output=embed"></iframe>` : ''}
        <div class="row" style="flex-wrap:nowrap;margin-top:8px"><input id="maplink" placeholder="Or paste a Google Maps link (Share → Copy link)" autocomplete="off"><button type="button" class="btn" id="usemap" style="flex:0 0 auto">Use link</button></div>` : ''}
        <div style="position:absolute;left:-9999px" aria-hidden="true"><input id="website" tabindex="-1" autocomplete="off"></div>
        <label for="notes">Notes (optional)</label><textarea id="notes" placeholder="Scratches, heavy dirt, pet hair…">${esc(f.notes || '')}</textarea>
        <label for="promo">Promo code (optional)</label>
        <div class="row" style="flex-wrap:nowrap"><input id="promo" autocomplete="off" style="text-transform:uppercase" value="${esc(f.promo || '')}"><button type="button" class="btn" id="applypromo" style="flex:0 0 auto">Apply</button></div>
        <div class="muted small" id="promomsg">${st.promo ? 'Code ' + esc(st.promo.code) + ' applied: −' + peso(st.promo.discount) : ''}</div>
        <p class="muted small">By booking, you agree that our staff may call you about this booking. Keep your reference number to check your status anytime.</p>
        <div class="err" id="err"></div>
        <div class="summary"><button type="button" class="btn" id="back">Back</button><button class="btn primary" id="submit">Submit booking</button></div></form>`;
    }
    app.innerHTML = `<div class="narrow" style="margin:0 auto">${stepper}${body}</div>`;
  }

  const err = (m) => { const e = $('#err'); if (e) e.textContent = m; };
  const grab = () => { for (const k of ['name', 'phone', 'make', 'plate', 'address', 'notes', 'promo']) { const el = $('#' + k); if (el) st.form[k] = el.value; } };
  app.onchange = (e) => {
    const t = e.target;
    if (t.name === 'size') { st.size = t.value; st.promo = null; draw(); }
    if (t.name === 'svc') { t.checked ? st.ids.add(t.value) : st.ids.delete(t.value); st.time = ''; st.promo = null; draw(); }
    if (t.id === 'home') { st.form.home = t.checked; draw(); }
    if (t.id === 'date') { st.date = t.value; st.time = ''; if (st.date) loadSlots(); else draw(); }
  };
  app.onclick = async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.time) { st.time = t.dataset.time; draw(); }
    if (t.id === 'usemap') {
      grab(); const v = ($('#maplink') || {}).value || '';
      if (!v.trim()) return toast('Paste a Google Maps link first.');
      t.disabled = true;
      api('/geo/resolve', { method: 'POST', body: { url: v } }).then((g) => { st.geo = g; draw(); toast('Location pinned'); }).catch((ex) => { t.disabled = false; toast(ex.message); });
    }
    if (t.id === 'pinme') {
      grab(); t.disabled = true; $('#pinmsg').textContent = 'Getting your location…';
      if (!navigator.geolocation) { t.disabled = false; $('#pinmsg').textContent = 'Location is not supported. Please type your full address.'; return; }
      navigator.geolocation.getCurrentPosition(
        (p) => { st.geo = { lat: p.coords.latitude, lng: p.coords.longitude }; draw(); },
        () => { t.disabled = false; $('#pinmsg').textContent = 'Could not get location. Allow location access, or type your full address.'; },
        { enableHighAccuracy: true, timeout: 15000 });
    }
    if (t.id === 'applypromo') {
      grab(); const code = (st.form.promo || '').trim();
      if (!code) { st.promo = null; return draw(); }
      try { st.promo = await api('/promo/check', { method: 'POST', body: { code, size: st.size, serviceIds: [...st.ids] } }); draw(); }
      catch (ex) { st.promo = null; draw(); err(ex.message); }
    }
    if (t.id === 'back') { grab(); st.step--; draw(); }
    if (t.id === 'next') {
      if (st.step === 1) { if (!st.size) return err('Please choose your vehicle size.'); if (!st.ids.size) return err('Please choose at least one service.'); st.step = 2; draw(); if (st.date) loadSlots(); }
      else { if (!st.date || !st.time) return err('Please choose a date and time.'); st.step = 3; draw(); }
    }
  };
  app.onsubmit = async (e) => {
    if (e.target.id !== 'f') return;
    e.preventDefault(); grab();
    const btn = $('#submit'); btn.disabled = true;
    try {
      const r = await api('/bookings', { method: 'POST', body: { serviceIds: [...st.ids], size: st.size, date: st.date, time: st.time, name: st.form.name, phone: st.form.phone, make: st.form.make, plate: st.form.plate, homeService: st.form.home, address: st.form.address, geo: st.form.home ? st.geo : null, website: ($('#website') || {}).value || '', notes: st.form.notes, promo: st.promo ? st.promo.code : '', ref: localStorage.getItem('cgr_refcode') || undefined } });
      localStorage.setItem('cgr_ref', r.ref);
      renderChrome();
      go('/track/' + r.ref + '?new=1');
    } catch (ex) { err(ex.message); btn.disabled = false; }
  };
  draw();
}

/* ---------- track ---------- */
const FLOW = [['pending', 'Pending'], ['approved', 'Approved'], ['confirmed', 'Confirmed'], ['in_service', 'In service'], ['ready', 'Ready'], ['completed', 'Done']];

function pageTrackSearch() {
  const ref = lastRef();
  app.innerHTML = `<div class="narrow" style="margin:0 auto"><h1>Track your booking</h1><p class="muted">Enter the reference number you received when you booked.</p>
    <form class="card trackForm"><label for="tr" style="margin-top:0">Reference number</label><input id="tr" placeholder="CGR-250112-7K4P" autocomplete="off" style="text-transform:uppercase" autofocus>
    <button class="btn primary block" style="margin-top:14px">Track</button></form>
    ${ref ? `<a class="card" style="display:block;margin-top:14px" href="/track/${esc(ref)}" data-link><span class="muted small">Your last booking</span><br><b>${esc(ref)}</b></a>` : ''}</div>`;
}

function dirUrl() {
  const b = (CFG && CFG.business) || {};
  if (b.mapLink) return b.mapLink;
  return b.address ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(b.address) : '';
}

function inspectionHtml(v) {
  const i = v.inspection; if (!i) return '';
  const L = { g: ['Good', 'ok'], m: ['Moderate', 'mid'], p: ['Poor', 'bad'] };
  const rows = INSP_ITEMS.concat([i.custom || 'Custom']).map((l, k) => [l, i.items[k + 1]]).filter((r) => r[1]);
  const flagged = rows.filter((r) => r[1] !== 'g'), good = rows.length - flagged.length;
  return `<div class="card"><h3 style="margin-top:0">Pre-service inspection ${i.signed ? '<span class="tag">&#10003; Signed</span>' : ''}</h3>
    <p class="muted small">The condition of your vehicle recorded before service${i.detailer ? ' by ' + esc(i.detailer) : ''}.</p>
    ${rows.length ? `<p class="small"><b>${good}</b> items in good condition${flagged.length ? ', <b>' + flagged.length + '</b> noted' : ''}.</p>${flagged.map((r) => `<div class="row small" style="justify-content:space-between;border-top:1px solid #2a2a2a;padding:6px 0"><span>${esc(r[0])}</span><span class="tag">${L[r[1]][0]}</span></div>`).join('')}` : '<p class="muted small">No items recorded yet.</p>'}
    ${(i.pins || []).length ? `<div class="muted small" style="margin:10px 0 6px">Damage map</div><div class="dmap"><img src="/img/insp/${esc(i.body)}.jpg" alt="Damage map">${i.pins.map((p) => `<i class="pin" style="left:${+p.x}%;top:${+p.y}%">${+p.n}</i>`).join('')}</div><p class="muted small">${[...new Set(i.pins.map((p) => +p.n))].sort((x, y) => x - y).map((n) => n + ' = ' + esc(n === 31 ? (i.custom || 'Custom') : INSP_ITEMS[n - 1])).join(' &middot; ')}</p>` : ''}${i.notes ? '<p class="small"><b>Notes:</b> ' + esc(i.notes) + '</p>' : ''}${i.recs ? '<p class="small"><b>Recommendations:</b> ' + esc(i.recs) + '</p>' : ''}</div>`;
}
async function pageTrack(ref, isNew) {
  app.innerHTML = '<p class="muted center">Loading…</p>';
  let v, last = '', stars = 0;
  const load = async () => {
    v = await api('/track/' + encodeURIComponent(ref)); localStorage.setItem('cgr_ref', v.ref);
    const j = JSON.stringify(v);
    if (j !== last) { last = j; draw(); }
  };
  const photosHtml = () => {
    const ph = v.photos || [];
    if (!ph.length) return '';
    const grp = (k, l) => { const x = ph.filter((p) => p.kind === k); return x.length ? `<div class="muted small" style="margin:10px 0 6px">${l}</div><div class="photos">${x.map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener"><img src="${esc(p.url)}" alt="${l} photo" loading="lazy"></a>`).join('')}</div>` : ''; };
    return `<div class="card"><b>Before &amp; after</b>${grp('before', 'Before')}${grp('after', 'After')}</div>`;
  };
  const reviewHtml = () => {
    if (v.status !== 'completed') return '';
    if (v.review) return `<div class="card center"><b>Thanks for your review!</b><div class="stars on">${'★'.repeat(v.review.rating)}${'☆'.repeat(5 - v.review.rating)}</div>${v.review.comment ? `<p class="muted">“${esc(v.review.comment)}”</p>` : ''}</div>`;
    return `<div class="card center"><b>Rate your service</b><p class="muted small">How was your visit?</p>
      <div class="stars" id="stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" aria-label="${n} stars" class="${n <= stars ? 'on' : ''}">★</button>`).join('')}</div>
      <textarea id="rvc" placeholder="Comments (optional)" maxlength="500"></textarea>
      <button class="btn primary" data-do="review" style="margin-top:10px">Submit review</button></div>`;
  };
  const draw = () => {
    const idx = FLOW.findIndex(([s]) => s === v.status);
    const off = ['declined', 'cancelled', 'reschedule'].includes(v.status);
    const visited = new Set(v.timeline.map((t) => t.status));
    const tl = off ? '' : `<div class="timeline" aria-label="Progress">${FLOW.map(([s, l], i) => `<div class="st ${i <= idx ? 'done' : ''} ${i === idx ? 'now' : ''}"><i></i>${l}</div>`).join('')}</div>`;
    const phone = CFG.business.phone;
    app.innerHTML = `<div class="narrow stack" style="margin:0 auto">
      ${isNew ? `<div class="card center"><h2>Booking received 🎉</h2><p class="muted">Save your reference number. You will need it to check your status.</p><div class="refbox">${esc(v.ref)}</div>
        <div class="row" style="margin-top:12px"><button class="btn" data-copy="${esc(v.ref)}">Copy number</button><button class="btn" data-copy="${esc(location.origin + '/track/' + v.ref)}">Copy link</button></div></div>` : ''}
      <div class="card"><div class="row" style="align-items:center;justify-content:space-between"><div><div class="muted small">Reference</div><b style="font-family:ui-monospace,Consolas,monospace;font-size:1.15rem">${esc(v.ref)}</b></div><div style="flex:0 0 auto">${badge(v.status)}</div></div>
        ${tl}
        <div class="callout"><b>${esc(v.statusText)}</b>${v.publicNote ? `<p>${esc(v.publicNote)}</p>` : ''}${['pending', 'approved'].includes(v.status) && phone ? `<p class="small muted">Questions? Call <a href="tel:${esc(phone)}" style="text-decoration:underline">${esc(phone)}</a></p>` : ''}</div>
        ${v.proposed ? `<div class="card" style="margin-top:14px"><b>Proposed new time</b><p>${fmtDate(v.proposed.date)} at ${fmtTime(v.proposed.time)}</p><div class="row"><button class="btn primary" data-do="accept">Accept new time</button><button class="btn" data-do="cancel">Cancel booking</button></div></div>` : ''}
        <dl class="kv" style="margin-top:18px"><dt>Name</dt><dd>${esc(v.firstName)}</dd><dt>Schedule</dt><dd>${fmtDate(v.date)} · ${fmtTime(v.time)}</dd>${v.durationHours ? `<dt>Duration</dt><dd>About ${v.durationHours} hour${v.durationHours === 1 ? '' : 's'}</dd>` : ''}${v.startedAt ? `<dt>Started</dt><dd>${fmtTime(v.startedAt.time)}</dd>` : ''}${v.eta && !['ready'].includes(v.status) ? `<dt>${v.status === 'in_service' ? 'Ready around' : 'Estimated finish'}</dt><dd><b>${v.eta.date === v.date ? '' : fmtDate(v.eta.date) + ' · '}${fmtTime(v.eta.time)}</b></dd>` : ''}<dt>Vehicle</dt><dd>${esc([v.vehicle.make, v.vehicle.plate].filter(Boolean).join(' · ') || '—')} (${v.size})</dd>        ${v.homeService ? `<dt>Location</dt><dd>Home service ${v.pinned ? '· 📍 pinned ✓' : ''}</dd>` : `<dt>Location</dt><dd>${esc(CFG.business.address || 'Our shop')}${dirUrl() ? `<br><a class="muted small" target="_blank" rel="noopener" href="${esc(dirUrl())}">📍 Get directions</a>` : ''}</dd>`}</dl>
        ${['pending', 'approved'].includes(v.status) ? '<div class="no-print" style="margin-top:14px"><button class="btn sm danger" data-do="cancel">Cancel booking</button></div>' : ''}</div>
              ${photosHtml()}${reviewHtml()}
      ${v.deposit && !v.deposit.paid && ['approved', 'confirmed'].includes(v.status) ? `<div class="card"><b>Deposit to secure your slot: ${peso(v.deposit.amount)}</b><p class="muted small" style="margin:6px 0 0">${esc(v.deposit.note || 'Our staff will tell you how to pay when they call.')}</p></div>` : ''}
      ${v.deposit && v.deposit.paid ? `<div class="card"><b>✓ Deposit received</b></div>` : ''}
      ${inspectionHtml(v)}
      ${v.invoice ? invoiceHtml(v) : '<div class="card muted">Your invoice will appear here after our staff verify your booking.</div>'}
      <p class="muted small center no-print">Last updated ${fmtStamp(v.updatedAt)} · This page updates automatically.</p></div>`;
  };
  app.onclick = async (e) => {
    const c = e.target.closest('[data-copy]'); if (c) return copy(c.dataset.copy);
    const sb = e.target.closest('[data-star]');
    if (sb) { stars = +sb.dataset.star; document.querySelectorAll('#stars button').forEach((x) => x.classList.toggle('on', +x.dataset.star <= stars)); return; }
    const d = e.target.closest('[data-do]'); if (!d) return;
    if (d.dataset.do === 'review') {
      if (!stars) return toast('Please tap the stars first.');
      try { v = await api(`/track/${ref}/review`, { method: 'POST', body: { rating: stars, comment: ($('#rvc') || {}).value || '' } }); last = JSON.stringify(v); draw(); toast('Thank you!'); } catch (ex) { toast(ex.message); }
      return;
    }
    if (d.dataset.do === 'cancel' && !confirm('Cancel this booking?')) return;
    try { v = await api(`/track/${ref}/${d.dataset.do}`, { method: 'POST', body: {} }); last = JSON.stringify(v); draw(); } catch (ex) { toast(ex.message); }
  };
  try { await load(); } catch (ex) {
    app.innerHTML = `<div class="narrow card center" style="margin:0 auto"><h2>Not found</h2><p class="muted">${esc(ex.message)}</p><p class="muted small">Check the reference number. It looks like CGR-250112-7K4P.</p><a class="btn" href="/track" data-link>Try again</a></div>`;
    return;
  }
  const t = setInterval(() => { if (!document.hidden) load().catch(() => {}); }, 15000);
  stream = { close: () => clearInterval(t) };
}

/* ---------- router ---------- */
let navCount = 0;
function setBack(p) {
  navCount++;
  let bar = document.getElementById('backbar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'backbar'; app.before(bar); }
  bar.hidden = p === '/';
  bar.innerHTML = p === '/' ? '' : '<button class="backbtn" type="button">&#8592; Back</button>';
  if (bar.firstChild) bar.firstChild.onclick = () => { if (navCount > 1) history.back(); else go('/'); };
}
function route() {
  const rq = new URLSearchParams(location.search).get('ref');
  if (rq && /^[A-Za-z0-9-]{4,20}$/.test(rq)) localStorage.setItem('cgr_refcode', rq.toUpperCase());
  if (stream) { stream.close(); stream = null; }
  app.onclick = app.onchange = app.onsubmit = null;
  renderChrome();
  const p = path();
  setBack(p);
  const t = /^\/track\/([^/]+)$/.exec(p);
  document.title = 'CGR Carwash & Autodetailing';
  if (p === '/') pageHome();
  else if (p === '/services') pageServices();
  else if (p === '/book') pageBook();
  else if (p === '/contact') pageContact();
  else if (p === '/account') pageAccount();
  else if (p === '/track') pageTrackSearch();
  else if (t) pageTrack(decodeURIComponent(t[1]).toUpperCase(), new URLSearchParams(location.search).get('new') === '1');
  else go('/');
}

api('/config').then((c) => { CFG = c; route(); }).catch(() => { app.innerHTML = '<p class="center muted">Cannot reach the server. Please try again.</p>'; });
