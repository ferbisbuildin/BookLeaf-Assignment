// Single source of the royalty rules. Used by import_to_bubble.js (stores statuses in Bubble)
// and inlined into the n8n "Build AI Prompt" Code node by build_workflow.js.
// Field names are the dataset's own; Bubble fields use the same names, so the Data API returns them unchanged.

const DAY = 86400000;
const MIN_PAYOUT = 1000; // KB: balances under ₹1,000 roll over to the next quarter
// "Today" for the badge rules. The importer stores it on each Author (status_as_of) and Bubble sends it
// to n8n, so the dashboard badges and the email always agree. Missing or malformed: the real current date.
const asOfDate = s => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(s + 'T00:00:00Z') : new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z'));
const isPublished = b => String(b.status || '').startsWith('Published');
const pendingOf = b => Math.max(0, (b.total_royalty_earned || 0) - (b.royalty_paid || 0));

// Badge rule (brief A2) plus the KB threshold: an author whose total pending is under ₹1,000
// is waiting on rollover, not overdue. Returns 'Fully Paid' | 'Pending' | 'Overdue' | 'Not Published'.
function bookStatus(book, authorPending, today) {
  if (!isPublished(book)) return 'Not Published';
  if (pendingOf(book) <= 0) return 'Fully Paid';
  if (authorPending < MIN_PAYOUT) return 'Pending';
  const last = book.last_royalty_payout_date && new Date(book.last_royalty_payout_date);
  const pub = book.publication_date && new Date(book.publication_date);
  if (last ? today - last > 90 * DAY : pub && today - pub > 90 * DAY) return 'Overdue';
  return 'Pending';
}

// KB: royalties are calculated quarterly and paid within 45 days of the quarter ending.
// Next payout = the earliest quarter-end + 45 days that is still >= today.
function nextPayoutDate(today) {
  const q = Math.floor(today.getUTCMonth() / 3);
  for (let i = 0; ; i++) {
    const due = new Date(Date.UTC(today.getUTCFullYear(), (q + i) * 3, 0) + 45 * DAY);
    if (due >= today) return due;
  }
}

function summarise(author, books, today = asOfDate()) {
  const authorPending = books.reduce((s, b) => s + pendingOf(b), 0);
  const rows = books.map(b => ({
    title: b.title,
    status: b.status,
    genre: b.genre,
    publication_date: b.publication_date || null,
    copies_sold: b.total_copies_sold || 0,
    royalty_per_copy: b.author_royalty_per_copy || null,
    royalty_earned: b.total_royalty_earned || 0,
    royalty_paid: b.royalty_paid || 0,
    royalty_pending: pendingOf(b),
    last_payout_date: b.last_royalty_payout_date || null,
    available_on: b.available_on || [],
    payout_status: bookStatus(b, authorPending, today),
  }));
  const sum = k => rows.reduce((s, r) => s + r[k], 0);
  const statuses = rows.map(r => r.payout_status);
  return {
    author_name: author.name,
    author_email: author.email,
    as_of_date: today.toISOString().slice(0, 10),
    published_books: rows.filter(isPublished),
    in_production_books: rows.filter(r => !isPublished(r))
      .map(r => ({ title: r.title, genre: r.genre, stage: String(r.status || 'Not started').replace(/^In Production\s*-\s*/, '') })),
    totals: { earned: sum('royalty_earned'), paid: sum('royalty_paid'), pending: authorPending },
    // Nothing published yet (no books, or all in production) is not "Fully Paid".
    payout_status: !rows.some(isPublished) ? 'Not Published'
      : statuses.includes('Overdue') ? 'Overdue' : authorPending > 0 ? 'Pending' : 'Fully Paid',
    below_minimum_threshold: authorPending > 0 && authorPending < MIN_PAYOUT,
    minimum_payout: MIN_PAYOUT,
    next_payout_date: nextPayoutDate(today).toISOString().slice(0, 10),
    any_overdue: statuses.includes('Overdue'),
  };
}

if (typeof module !== 'undefined') module.exports = { bookStatus, nextPayoutDate, summarise, pendingOf, asOfDate, MIN_PAYOUT };
