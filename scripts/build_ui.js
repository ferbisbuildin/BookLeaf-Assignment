// Builds the Bubble UI from bubble-ui/:
//   bubble-ui/dist/app.bubble.html      paste into the HTML element on Bubble's index page; replace each {{list}} with its Bubble expression (README)
//   bubble-ui/dist/preview-<view>.html  open in a browser: the same block filled with a dataset, Bubble calls simulated
// One block serves every view: logged out shows the login, an Admin gets the admin portal, an Author their dashboard.
// Privacy rules decide what data Bubble puts in the block, so the view choice is presentation only.
// Run: node scripts/build_ui.js            (sample dataset, as of 2026-01-01)
//      DATASET=other.json AS_OF=2026-12-21 node scripts/build_ui.js
const fs = require('fs');
const path = require('path');
const ui = f => fs.readFileSync(path.join(__dirname, '..', 'bubble-ui', f), 'utf8');
const out = path.join(__dirname, '..', 'bubble-ui', 'dist');
fs.mkdirSync(out, { recursive: true });

const logic = fs.readFileSync(path.join(__dirname, 'royalty_logic.js'), 'utf8').replace(/^if \(typeof module.*$/m, '');
const css = ui('theme.css');
const core = ui('core.js');
const LISTS = ['me', 'authors', 'books', 'payouts', 'logs'];
const VIEWS = ['login', 'dashboard', 'admin'];

// Bubble's data first (so the {{placeholders}} sit at the top of the HTML element), then styles, then the script.
const block = fill => `${LISTS.map(l => `<textarea data-bl="${l}" hidden>${fill(l)}</textarea>`).join('\n')}
<style>${css}</style>
<script>(function(){${logic}\n${core}
const VIEW = { ${VIEWS.map(v => `${v}: () => {\n${ui(v + '.js')}\n}`).join(',\n')} };
const me = blRead('me')[0];
(!me || !me.email ? VIEW.login : me.role === 'Admin' ? VIEW.admin : VIEW.dashboard)();
})();</script>`;

fs.writeFileSync(path.join(out, 'app.bubble.html'), block(l => `{{${l}}}`));

// ---- Previews: encode a dataset the way Bubble's ":format as text" will (records ␞, fields ␟) ----
const file = process.env.DATASET ? path.resolve(process.env.DATASET) : path.join(__dirname, '..', 'bookleaf_sample_data.json');
const AS_OF = process.env.AS_OF || '2026-01-01';
const { authors } = JSON.parse(fs.readFileSync(file, 'utf8'));
const FIELDS = { // must match BL_FIELDS in core.js
  authors: a => [a.author_id, a.name, a.email, a.phone, a.city, a.joined_date, AS_OF],
  books: b => [b.author_id, b.book_id, b.title, b.isbn, b.genre, b.publication_date, b.status, b.mrp, b.author_royalty_per_copy,
    b.total_copies_sold, b.total_royalty_earned, b.royalty_paid, b.last_royalty_payout_date, b.print_partner, (b.available_on || []).join(', ')],
  payouts: p => [p.author_id, p.book_id, p.amount, p.payout_date],
};
const enc = (list, rows) => rows.map(r => FIELDS[list](r).map(v => (v ?? '')).join('\u241F')).join('\u241E');
const books = authors.flatMap(a => (a.books || []).map(b => ({ ...b, author_id: a.author_id })));
// One Payout per book that has been paid, dated at its last payout (the dataset has no fuller history).
const payouts = books.filter(b => b.royalty_paid > 0 && b.last_royalty_payout_date)
  .map(b => ({ author_id: b.author_id, book_id: b.book_id, amount: b.royalty_paid, payout_date: b.last_royalty_payout_date }));
const data = { authors: enc('authors', authors), books: enc('books', books), payouts: enc('payouts', payouts),
  byAuthor: Object.fromEntries(authors.map(a => [a.author_id, {
    authors: enc('authors', [a]), books: enc('books', books.filter(b => b.author_id === a.author_id)),
    payouts: enc('payouts', payouts.filter(p => p.author_id === a.author_id)), name: a.name, email: a.email }])) };

// Simulated Bubble: fills the textareas (respecting privacy for authors) and fakes the workflows.
const sim = page => `<script>
const DATA = ${JSON.stringify(data)};
const qs = new URLSearchParams(location.search);
const put = (l, v) => { const t = document.querySelector('textarea[data-bl="' + l + '"]'); if (t) t.value = v; };
${page === 'dashboard' ? `const a = DATA.byAuthor[qs.get('author')] || Object.values(DATA.byAuthor)[0];
put('me', [a.name, a.email, 'Author'].join('\\u241F')); put('authors', a.authors); put('books', a.books); put('payouts', a.payouts);` : ''}
${page === 'admin' ? `put('me', ['Musavir Khan', 'admin@bookleaf.test', 'Admin'].join('\\u241F')); put('authors', DATA.authors); put('books', DATA.books); put('payouts', DATA.payouts); put('logs', '');
window.bubble_fn_generate = ([id, trigger]) => {
  const t = document.querySelector('textarea[data-bl="logs"]'), lid = 'L' + Date.now() + id, now = new Date().toISOString();
  const rec = st => [lid, id, st, trigger, 'admin@bookleaf.test', now, st === 'Pending' ? '' : new Date().toISOString(),
    st === 'Success' ? 'Your royalty summary (preview)' : '', st === 'Success' ? 'Hi,\\n\\nThis is a simulated email in the preview. In Bubble, the text comes back from n8n.\\n\\nWarm regards,\\nThe BookLeaf Author Relations Team' : '',
    st === 'Failed' ? 'Simulated failure: all AI providers unavailable' : ''].join('\\u241F');
  const add = st => { const rows = t.value ? t.value.split('\\u241E').filter(r => !r.startsWith(lid)) : []; rows.push(rec(st)); t.value = rows.join('\\u241E'); window.BL_render(); };
  add('Pending'); setTimeout(() => add(Math.random() < 0.85 ? 'Success' : 'Failed'), 2500);
};` : ''}
${page === 'login' ? `window.bubble_fn_login = ([email]) => setTimeout(() => /admin/.test(email) ? location.href = 'preview-admin.html'
  : Object.entries(DATA.byAuthor).some(([id, a]) => a.email === email && (location.href = 'preview-dashboard.html?author=' + id)) || window.blLoginError(), 600);` : ''}
window.bubble_fn_logout = () => location.href = 'preview-login.html';
</script>`;

for (const page of VIEWS) {
  const body = block(() => '').replace('<script>(function(){', sim(page) + '\n<script>(function(){');
  fs.writeFileSync(path.join(out, `preview-${page}.html`), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>BookLeaf ${page} preview</title></head><body>${body}</body></html>`);
}
console.log(`built the Bubble block and ${VIEWS.length} previews from ${path.basename(file)} (${authors.length} authors, ${books.length} books), as of ${AS_OF}`);
