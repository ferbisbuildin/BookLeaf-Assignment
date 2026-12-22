// Run: node scripts/royalty_logic.test.js — checks the rules against the real dataset.
const assert = require('assert');
const { summarise, nextPayoutDate, pendingOf } = require('./royalty_logic');
const { authors } = require('../bookleaf_sample_data.json');

const today = new Date('2026-01-01T00:00:00Z');

// Dataset sanity: stored pending always equals earned - paid, so deriving it is safe.
for (const a of authors) for (const b of a.books) assert.strictEqual(pendingOf(b), b.royalty_pending, b.book_id);

const expected = {
  AUTH001: ['Pending', ['Pending', 'Fully Paid']],
  AUTH002: ['Overdue', ['Overdue', 'Pending']],   // BK003 last paid 2025-09-01 (>90 days)
  AUTH003: ['Overdue', ['Overdue']],              // never paid, published 2024
  AUTH004: ['Overdue', ['Overdue', 'Fully Paid']],
  AUTH005: ['Pending', ['Fully Paid', 'Pending']],
  AUTH006: ['Overdue', ['Overdue']],
  AUTH007: ['Pending', ['Pending', 'Pending', 'Not Published']],
  AUTH008: ['Fully Paid', ['Fully Paid']],
  AUTH009: ['Pending', ['Not Published', 'Pending']], // ₹850 < ₹1,000 threshold: rollover, not overdue
  AUTH010: ['Overdue', ['Pending', 'Overdue']],
};
for (const a of authors) {
  const s = summarise(a, a.books, today);
  assert.strictEqual(s.payout_status, expected[a.author_id][0], a.author_id);
  const byBook = a.books.map(b => (s.published_books.find(r => r.title === b.title) || { payout_status: 'Not Published' }).payout_status);
  assert.deepStrictEqual(byBook, expected[a.author_id][1], a.author_id);
}

const kavita = summarise(authors[8], authors[8].books, today);
assert.strictEqual(kavita.below_minimum_threshold, true);
assert.deepStrictEqual(kavita.in_production_books, [{ title: 'Raising Roots', genre: 'Parenting / Non-Fiction', stage: 'Typesetting' }]);
assert.deepStrictEqual(summarise(authors[1], authors[1].books, today).totals, { earned: 84024, paid: 71000, pending: 13024 });

// Jan 1: Q4 ended Dec 31, due by Feb 14. Mid-Feb after the window: next is Q1 end + 45 = May 15.
assert.strictEqual(nextPayoutDate(today).toISOString().slice(0, 10), '2026-02-14');
assert.strictEqual(nextPayoutDate(new Date('2026-02-20T00:00:00Z')).toISOString().slice(0, 10), '2026-05-15');
assert.strictEqual(nextPayoutDate(new Date('2026-12-21T00:00:00Z')).toISOString().slice(0, 10), '2027-02-14');
// Nothing published: no books at all, or only in production, is never "Fully Paid".
assert.strictEqual(summarise({ name: 'X' }, [], today).payout_status, 'Not Published');
assert.strictEqual(summarise({ name: 'X' }, [authors[8].books[0]], today).payout_status, 'Not Published');
// as-of input: a valid date string is used, anything else falls back to the real date.
const { asOfDate } = require('./royalty_logic');
assert.strictEqual(asOfDate('2026-01-01').toISOString().slice(0, 10), '2026-01-01');
assert.strictEqual(asOfDate('garbage').toISOString().slice(0, 10), new Date().toISOString().slice(0, 10));
console.log('all royalty logic tests passed');
