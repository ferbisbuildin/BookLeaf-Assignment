// Turns a BookLeaf dataset into CSVs for Bubble's App data upload (Data tab > App data > Upload).
// Bubble's free plan has no Data API, so this replaces an API importer.
// Run: node scripts/make_csv.js                                   (sample data, statuses as of 2026-01-01)
//      DATASET=their.json AS_OF=2026-12-21 node scripts/make_csv.js (another dataset; AS_OF defaults to today)
// Upload order: Author.csv, Book.csv, Payout.csv. Links between types use the text ids (author_id, book_id),
// which CSV upload can set and privacy rules can compare.
const fs = require('fs');
const path = require('path');
const { summarise, asOfDate } = require('./royalty_logic');

const file = process.env.DATASET ? path.resolve(process.env.DATASET) : path.join(__dirname, '..', 'bookleaf_sample_data.json');
const asOf = asOfDate(process.env.AS_OF || (process.env.DATASET ? '' : '2026-01-01'));
const AS_OF = asOf.toISOString().slice(0, 10);
const { authors } = JSON.parse(fs.readFileSync(file, 'utf8'));
const out = path.join(__dirname, '..', 'data');
fs.mkdirSync(out, { recursive: true });

const cell = v => { const s = Array.isArray(v) ? v.join(', ') : String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const write = (name, rows) => {
  const cols = Object.keys(rows[0]);
  fs.writeFileSync(path.join(out, name), [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n') + '\r\n');
  return rows.length;
};

const A = [], B = [], P = [];
const ids = new Set();
for (const a of authors) {
  if (!a.author_id || !a.name || !a.email) throw new Error(`author missing author_id/name/email: ${JSON.stringify(a).slice(0, 80)}`);
  if (ids.has(a.author_id)) throw new Error(`duplicate author_id ${a.author_id}`);
  ids.add(a.author_id);
  const books = a.books || [];
  const s = summarise(a, books, asOf);
  A.push({ author_id: a.author_id, name: a.name, email: a.email.trim().toLowerCase(), phone: a.phone, city: a.city, joined_date: a.joined_date,
    total_books: books.length, total_earned: s.totals.earned, total_paid: s.totals.paid, total_pending: s.totals.pending,
    payout_status: s.payout_status, status_as_of: AS_OF });
  for (const b of books) {
    const row = s.published_books.find(r => r.title === b.title && r.publication_date === (b.publication_date || null));
    B.push({ author_id: a.author_id, book_id: b.book_id, title: b.title, isbn: b.isbn, genre: b.genre, publication_date: b.publication_date,
      status: b.status, mrp: b.mrp, author_royalty_per_copy: b.author_royalty_per_copy, total_copies_sold: b.total_copies_sold,
      total_royalty_earned: b.total_royalty_earned, royalty_paid: b.royalty_paid, royalty_pending: b.royalty_pending,
      last_royalty_payout_date: b.last_royalty_payout_date, print_partner: b.print_partner, available_on: b.available_on || [],
      payout_status: row ? row.payout_status : 'Not Published' });
    // The dataset has no payout ledger, so each paid book gets one Payout at its last payout date.
    if (b.royalty_paid > 0 && b.last_royalty_payout_date)
      P.push({ author_id: a.author_id, book_id: b.book_id, amount: b.royalty_paid, payout_date: b.last_royalty_payout_date });
  }
}
console.log(`data/: Author ${write('Author.csv', A)}, Book ${write('Book.csv', B)}, Payout ${write('Payout.csv', P)} rows (statuses as of ${AS_OF})`);
