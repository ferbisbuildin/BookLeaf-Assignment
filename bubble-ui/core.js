// Shared helpers for every page. royalty_logic.js is inlined above this file by scripts/build_ui.js,
// so the badges here use exactly the rules the n8n email uses.

// Bubble writes each list into a hidden <textarea data-bl="name">: records split by ␞, fields by ␟.
// Plain text (not JSON) so quotes, commas or line breaks in a title can never break the page.
const BL_FIELDS = {
  me: ['name', 'email', 'role'],
  authors: ['author_id', 'name', 'email', 'phone', 'city', 'joined_date', 'status_as_of'],
  books: ['author_id', 'book_id', 'title', 'isbn', 'genre', 'publication_date', 'status', 'mrp', 'author_royalty_per_copy',
    'total_copies_sold', 'total_royalty_earned', 'royalty_paid', 'last_royalty_payout_date', 'print_partner', 'available_on'],
  payouts: ['author_id', 'book_id', 'amount', 'payout_date'],
  logs: ['log_id', 'author_id', 'status', 'trigger_type', 'triggered_by', 'created', 'completed_at', 'email_subject', 'email_body', 'error_message'],
};
// Calendar dates are kept as yyyy-mm-dd whatever format Bubble prints them in (read in local time, so IST never shifts a day).
const BL_DAY = ['joined_date', 'status_as_of', 'publication_date', 'last_royalty_payout_date', 'payout_date'];
const dayOnly = v => { if (!v || /^\d{4}-\d{2}-\d{2}$/.test(v)) return v || ''; const d = new Date(/^\d{10,}$/.test(v) ? Number(v) : v);
  return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const BL_NUM = new Set(['mrp', 'author_royalty_per_copy', 'total_copies_sold', 'total_royalty_earned', 'royalty_paid', 'amount']);

function blRead(name) {
  const el = document.querySelector(`textarea[data-bl="${name}"]`);
  const raw = el ? el.value.trim() : '';
  if (!raw) return [];
  return raw.split('\u241E').filter(r => r.trim()).map(rec => {
    const vals = rec.split('\u241F');
    const o = {};
    BL_FIELDS[name].forEach((k, i) => {
      const v = (vals[i] || '').trim();
      o[k] = BL_NUM.has(k) ? (v === '' ? null : Number(v.replace(/[^\d.-]/g, ''))) : v;
    });
    if (name === 'books') o.available_on = o.available_on ? o.available_on.split(/\s*,\s*/).filter(Boolean) : [];
    for (const k of BL_DAY) if (k in o) o[k] = dayOnly(o[k]);
    return o;
  });
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
// Dates arrive as yyyy-mm-dd, ISO or Unix milliseconds; anything unreadable shows as a dash.
const toDate = v => { if (!v) return null; const d = /^\d{10,}$/.test(v) ? new Date(Number(v)) : new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T00:00:00Z' : v); return isNaN(d) ? null : d; };
const fmtDate = v => { const d = toDate(v); return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—'; };
const fmtTime = v => { const d = toDate(v); return d ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'; };
const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'there';
const initials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

const STATUS_CLASS = { 'Fully Paid': 's-paid', 'Pending': 's-pend', 'Overdue': 's-over', 'Not Published': 's-np' };
const STATUS_COLOR = { 'Fully Paid': 'var(--paid)', 'Pending': '#e0a21a', 'Overdue': 'var(--over)', 'Not Published': '#bdb5b2' };
const badge = s => `<span class="bl-badge ${STATUS_CLASS[s] || 's-np'}">${esc(s)}</span>`;

// Production stages from the BookLeaf knowledge base, in order.
const STAGES = ['Manuscript Received', 'Editing', 'Cover Design', 'Typesetting', 'Proofreading', 'ISBN Assignment', 'Printing', 'Distribution Setup', 'Published & Live'];
function track(stage) {
  const at = Math.max(0, STAGES.findIndex(s => s.toLowerCase() === String(stage).toLowerCase()));
  return `<div class="bl-track" role="img" aria-label="Stage ${at + 1} of ${STAGES.length}: ${esc(STAGES[at])}">${STAGES.map((s, i) =>
    `<i class="${i < at ? 'done' : i === at ? 'now' : ''}" title="${esc(s)}"></i>`).join('')}</div>
    <div class="bl-track-l"><span>Manuscript</span><span>${esc(STAGES[at])}</span><span>Live</span></div>`;
}

// Donut of paid vs pending; the ring reads clockwise from 12 o'clock.
function donut(paid, pending, label) {
  const total = paid + pending, r = 52, c = 2 * Math.PI * r;
  const seg = (v, off, col) => v > 0 ? `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${col}" stroke-width="18"
    stroke-dasharray="${(v / total) * c} ${c}" stroke-dashoffset="${-off / total * c}" transform="rotate(-90 70 70)"/>` : '';
  return `<div class="bl-donut"><svg viewBox="0 0 140 140" role="img" aria-label="${esc(label)}: ${inr(paid)} paid, ${inr(pending)} pending">
    <circle r="${r}" cx="70" cy="70" fill="none" stroke="#f3e6e1" stroke-width="18"/>
    ${total ? seg(paid, 0, 'var(--paid)') + seg(pending, paid, 'var(--coral)') : ''}
    <text x="70" y="66" text-anchor="middle" font-size="11" fill="#6b6464">${esc(label)}</text>
    <text x="70" y="84" text-anchor="middle" font-size="16" font-weight="700" fill="#2a2024">${inr(total)}</text></svg>
    <div class="bl-legend"><span><i style="background:var(--paid)"></i>Paid <b class="bl-num">${inr(paid)}</b></span>
    <span><i style="background:var(--coral)"></i>Pending <b class="bl-num">${inr(pending)}</b></span></div></div>`;
}

function nav(tabs, me) {
  return `<header class="bl-nav"><div class="bl-nav-in">
    <a class="bl-logo" href="#" aria-label="BookLeaf Publishing"><span class="bl-mark"></span><span class="bl-word">BookLeaf<small>Publishing</small></span></a>
    <nav class="bl-tabs">${tabs.map(t => `<a class="bl-tab" href="${t.href}"${t.on ? ' aria-current="page"' : ''}>${esc(t.label)}</a>`).join('')}</nav>
    <div class="bl-user"><span class="bl-hide-sm" style="opacity:.8">${esc(me.name || me.email || '')}</span>
      <span class="bl-avatar" aria-hidden="true">${esc(initials(me.name || me.email))}</span>
      <button class="bl-link-btn" data-act="logout">Log out</button></div></div></header>`;
}

// Calls a Bubble workflow through the Toolbox "Javascript to Bubble" element (bubble_fn_<name>).
function bubbleCall(name, value) {
  const fn = window['bubble_fn_' + name];
  if (typeof fn === 'function') { fn(value); return true; }
  console.warn('Bubble bridge missing: bubble_fn_' + name);
  return false;
}

// One persistent root on <body>, so Bubble re-rendering the HTML element (on any data change) keeps scroll and UI state.
function blRoot() {
  let root = document.getElementById('bl-root');
  if (!root) { root = document.createElement('div'); root.id = 'bl-root'; document.body.appendChild(root); }
  return root;
}
window.BL_STATE = window.BL_STATE || {};

// Nav tabs for every view: click scrolls to the section; scrolling marks the section in view as current.
// Listeners sit on document, so they survive Bubble re-rendering #bl-root.
(function () {
  if (window.blTabSpy) return; window.blTabSpy = 1;
  const root = () => document.getElementById('bl-root');
  const mark = id => root().querySelectorAll('.bl-tab').forEach(t => t.toggleAttribute('aria-current', t.getAttribute('href') === '#' + id));
  let clickedAt = 0;
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('#bl-root .bl-tab'), t = a && root().querySelector(a.getAttribute('href'));
    if (!t) return;
    e.preventDefault(); e.stopImmediatePropagation();
    mark(t.id); clickedAt = Date.now();
    t.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, true);
  document.addEventListener('scroll', e => {
    const r = root();
    if (e.target !== r || Date.now() - clickedAt < 900) return; // let a tab click's smooth scroll finish
    const tabs = [...r.querySelectorAll('.bl-tab')], nav = r.querySelector('.bl-nav');
    if (!tabs.length) return;
    const line = (nav ? nav.offsetHeight : 0) + 24;
    let cur = tabs[0].getAttribute('href').slice(1);
    for (const t of tabs) { const s = r.querySelector(t.getAttribute('href')); if (s && s.getBoundingClientRect().top <= line) cur = s.id; }
    if (r.scrollTop + r.clientHeight >= r.scrollHeight - 4) cur = tabs[tabs.length - 1].getAttribute('href').slice(1); // short last section
    mark(cur);
  }, true);
})();

// Everything an author's view needs, computed once with the shared rules.
function authorView(author, allBooks, allPayouts) {
  const books = allBooks.filter(b => b.author_id === author.author_id);
  const asOf = asOfDate(author.status_as_of);
  const s = summarise(author, books, asOf);
  const rows = books.map((b, i) => {
    const r = s.published_books.find(p => p.title === b.title && p.publication_date === (b.publication_date || null));
    return { ...b, row: r || null, stage: String(b.status || '').replace(/^In Production\s*-\s*/, '') };
  });
  const payouts = allPayouts.filter(p => p.author_id === author.author_id)
    .map(p => ({ ...p, title: (books.find(b => b.book_id === p.book_id) || {}).title || p.book_id }))
    .sort((a, b) => (toDate(b.payout_date) || 0) - (toDate(a.payout_date) || 0));
  return { author, s, rows, payouts, asOf };
}

// The personal line under "Hi <name>". Mirrors the email's payout rules.
function statusLine(v, you = true) {
  const { s, rows } = v;
  const over = rows.filter(r => r.row && r.row.payout_status === 'Overdue');
  const overAmt = over.reduce((t, r) => t + r.row.royalty_pending, 0);
  const prod = rows.filter(r => !r.row);
  const Y = you ? 'you' : 'them', Yr = you ? 'your' : 'their';
  if (s.payout_status === 'Not Published')
    return prod.length ? `${esc(prod[0].title)} is in ${esc(prod[0].stage)}. Royalties start the day it goes live.` : `No books yet. Royalties start the day ${Yr} first book goes live.`;
  if (over.length)
    { const rest = s.totals.pending - overAmt;
      return `We owe ${Y} ${inr(overAmt)} on ${over.map(r => esc(r.title)).join(' and ')}, and it's late. That's on us. Our royalties team is reviewing it and will get back to ${Y} within 48 hours.`
        + (rest > 0 ? ` The other ${inr(rest)} is on track for ${fmtDate(s.next_payout_date)}.` : ''); }
  if (s.below_minimum_threshold)
    return `${inr(s.totals.pending)} is building up. Payouts start at ${inr(s.minimum_payout)}, so it rolls into next quarter and goes out once ${Yr} balance crosses that.`;
  if (s.totals.pending > 0)
    return `${inr(s.totals.pending)} is on its way. Expect it in ${Yr} bank account by ${fmtDate(s.next_payout_date)}.`;
  return `${you ? "You're" : "They're"} fully paid up: ${inr(s.totals.paid)} across ${s.published_books.length} ${s.published_books.length === 1 ? 'book' : 'books'}, nothing outstanding.`;
}

function kpisHtml(s) {
  return `<section class="bl-card bl-kpis" aria-label="Royalty totals">
    <div class="bl-kpi" style="--kpi:var(--ink)"><span>Total earned</span><b class="bl-num">${inr(s.totals.earned)}</b></div>
    <div class="bl-kpi" style="--kpi:var(--paid)"><span>Paid to date</span><b class="bl-num">${inr(s.totals.paid)}</b></div>
    <div class="bl-kpi" style="--kpi:var(--coral)"><span>Pending</span><b class="bl-num">${inr(s.totals.pending)}</b></div></section>`;
}

// "Today" is pinned to the sample dataset's as-of date (see README); this line says so wherever figures appear.
const asOfNote = d => `<p class="bl-asof">Sample dataset · royalties calculated as of ${fmtDate(d.toISOString().slice(0, 10))}</p>`;

// The brief's listing: title, ISBN, genre, status, publication date, MRP, platforms. Scrolls sideways on phones.
function booksTableHtml(v) {
  if (!v.rows.length) return '';
  return `<div class="bl-table-wrap"><table class="bl-table"><thead><tr><th>Title</th><th>ISBN</th><th>Genre</th><th>Status</th><th>Published</th><th class="r">MRP</th><th>Available on</th></tr></thead><tbody>
    ${v.rows.map(b => `<tr><td class="bl-name">${esc(b.title)}</td><td class="bl-num">${esc(b.isbn || '—')}</td><td>${esc(b.genre)}</td><td>${badge(b.row ? b.row.payout_status : 'Not Published')}<div class="bl-sub">${esc(b.status)}</div></td>
      <td>${b.publication_date ? fmtDate(b.publication_date) : '—'}</td><td class="r bl-num">${b.mrp != null ? inr(b.mrp) : '—'}</td><td>${b.available_on.length ? b.available_on.map(esc).join(', ') : '—'}</td></tr>`).join('')}
  </tbody></table></div>`;
}

function booksHtml(v) {
  if (!v.rows.length) return `<div class="bl-empty">No books yet. Once a manuscript is with us it shows up here.</div>`;
  return v.rows.map(b => {
    const r = b.row, st = r ? r.payout_status : 'Not Published';
    const meta = [b.isbn && `ISBN ${esc(b.isbn)}`, esc(b.genre), b.publication_date && `Published ${fmtDate(b.publication_date)}`,
      b.mrp != null && `MRP ${inr(b.mrp)}`].filter(Boolean).map(x => `<span>${x}</span>`).join('');
    const body = r ? `<div class="bl-figs bl-num">
        <div><span>Copies sold</span><b>${r.copies_sold.toLocaleString('en-IN')}</b></div>
        <div><span>Royalty earned</span><b>${inr(r.royalty_earned)}</b></div>
        <div><span>Paid</span><b>${inr(r.royalty_paid)}</b></div>
        <div><span>Pending</span><b>${inr(r.royalty_pending)}</b></div>
        <div><span>Last payout</span><b>${r.last_payout_date ? fmtDate(r.last_payout_date) : 'None yet'}</b></div></div>
        ${b.available_on.length ? `<div class="bl-plat" aria-label="Available on">${b.available_on.map(p => `<span>${esc(p)}</span>`).join('')}</div>` : ''}`
      : `<div class="bl-sub" style="margin-top:10px">In production: ${esc(b.stage || 'not started')}</div>${track(b.stage)}`;
    return `<article class="bl-book" style="--spine:${STATUS_COLOR[st]}"><div class="bl-spine"></div>
      <div><h3>${esc(b.title)}</h3><div class="bl-meta">${meta}</div>${body}</div><div>${badge(st)}</div></article>`;
  }).join('');
}

function payoutsHtml(v) {
  if (!v.payouts.length) return `<div class="bl-empty">No payouts yet.</div>`;
  return `<div class="bl-row head" style="grid-template-columns:1fr 2fr 1fr"><span>Date</span><span>Book</span><span class="r">Amount</span></div>` +
    v.payouts.map(p => `<div class="bl-row" style="grid-template-columns:1fr 2fr 1fr"><span>${fmtDate(p.payout_date)}</span><span>${esc(p.title)}</span><span class="r bl-num">${inr(p.amount)}</span></div>`).join('');
}
