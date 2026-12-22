// Loads bookleaf_sample_data.json into Bubble via the Data API, then creates login users via the
// `seed_user` backend workflow (the Data API cannot set passwords).
// Prereqs: schema from docs/BUBBLE_BUILD_GUIDE.md, Data API enabled for author/book/payout, an admin API token.
// Run: BUBBLE_BASE=https://<app>.bubbleapps.io/version-test BUBBLE_TOKEN=xxx SEED_PASSWORD=xxx node scripts/import_to_bubble.js
// Re-running is safe: authors already present (matched on author_id) are skipped.
const { summarise } = require('./royalty_logic');
const { authors } = require('../bookleaf_sample_data.json');

const { BUBBLE_BASE, BUBBLE_TOKEN, SEED_PASSWORD, ADMIN_EMAIL = 'admin@bookleaf.test' } = process.env;
if (!BUBBLE_BASE || !BUBBLE_TOKEN || !SEED_PASSWORD) {
  console.error('Set BUBBLE_BASE, BUBBLE_TOKEN and SEED_PASSWORD');
  process.exit(1);
}

async function call(method, path, body) {
  const res = await fetch(`${BUBBLE_BASE}/api/1.1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${BUBBLE_TOKEN}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} failed ${res.status}: ${await res.text()}`);
  return res.json();
}
// Bubble rejects null for typed fields, so drop empties.
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

(async () => {
  const existing = new Set((await call('GET', 'obj/author?limit=100')).response.results.map(a => a.author_id));
  const n = { author: 0, book: 0, payout: 0, user: 0, skipped: 0 };

  for (const a of authors) {
    if (existing.has(a.author_id)) { n.skipped++; continue; }
    const s = summarise(a, a.books);
    const authorId = (await call('POST', 'obj/author', clean({
      author_id: a.author_id, name: a.name, email: a.email, phone: a.phone, city: a.city, joined_date: a.joined_date,
      total_books: a.books.length, total_earned: s.totals.earned, total_paid: s.totals.paid,
      total_pending: s.totals.pending, payout_status: s.payout_status,
    }))).id; n.author++;

    for (const b of a.books) {
      const row = s.published_books.find(r => r.title === b.title);
      const bookId = (await call('POST', 'obj/book', clean({
        author: authorId, book_id: b.book_id, title: b.title, isbn: b.isbn, genre: b.genre, status: b.status,
        publication_date: b.publication_date, mrp: b.mrp, author_royalty_per_copy: b.author_royalty_per_copy,
        total_copies_sold: b.total_copies_sold, total_royalty_earned: b.total_royalty_earned,
        royalty_paid: b.royalty_paid, royalty_pending: b.royalty_pending,
        last_royalty_payout_date: b.last_royalty_payout_date, print_partner: b.print_partner,
        available_on: b.available_on, payout_status: row ? row.payout_status : 'Not Published',
      }))).id; n.book++;

      // The dataset holds only the cumulative paid amount and last payout date, so history is one row per paid book.
      if (b.royalty_paid > 0) {
        await call('POST', 'obj/payout', { author: authorId, book: bookId, amount: b.royalty_paid, payout_date: b.last_royalty_payout_date });
        n.payout++;
      }
    }
    await call('POST', 'wf/seed_user', { email: a.email, password: SEED_PASSWORD, role: 'Author', author: authorId });
    n.user++;
  }
  if (!n.skipped) { await call('POST', 'wf/seed_user', { email: ADMIN_EMAIL, password: SEED_PASSWORD, role: 'Admin' }); n.user++; }
  console.log('Imported', n);
})().catch(e => { console.error(e.message); process.exit(1); });
