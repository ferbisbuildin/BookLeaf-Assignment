// Author dashboard. Bubble's privacy rules mean the searches only ever return this author's own records.
(function () {
  const root = blRoot();
  const me = blRead('me')[0] || {};
  const author = blRead('authors')[0];
  if (!author) {
    root.innerHTML = nav([], me) + `<main class="bl-page"><div class="bl-card bl-empty">Loading your royalties…<br>
      <span class="bl-sub">If this stays empty, your login isn't linked to an author profile yet. Reply to any BookLeaf email and we'll link it.</span></div></main>`;
    return wire();
  }
  const v = authorView(author, blRead('books'), blRead('payouts'));
  const { s } = v;
  const live = s.published_books.length, prod = v.rows.length - live;
  const overdue = s.any_overdue;
  const chips = [
    live && `${live} ${live === 1 ? 'book' : 'books'} live`,
    prod && `${prod} in production`,
    s.totals.pending > 0 && !overdue && !s.below_minimum_threshold && `Next payout by ${fmtDate(s.next_payout_date)}`,
    `Figures as of ${fmtDate(v.asOf.toISOString().slice(0, 10))}`,
  ].filter(Boolean);

  root.innerHTML = nav([{ label: 'Overview', href: '#bl-top', on: true }, { label: 'My books', href: '#bl-books' }, { label: 'Payouts', href: '#bl-payouts' }], me) + `
  <main class="bl-page" id="bl-top">
    <section class="bl-hero">
      <div><h1 class="bl-hello">Hi ${esc(firstName(author.name))}</h1>
        <p class="bl-lede">${statusLine(v)}</p>
        <div class="bl-chips">${chips.map(c => `<span class="bl-chip">${c}</span>`).join('')}</div></div>
      ${live ? donut(s.totals.paid, s.totals.pending, 'Earned') : ''}
    </section>
    ${live ? kpisHtml(s) : ''}
    <section class="bl-card" id="bl-books"><div class="bl-card-h"><h2>My books</h2>
      <span class="bl-sub">Green: paid up. Amber: pending, within the payout cycle. Red: overdue.</span></div>${booksHtml(v)}</section>
    <section class="bl-card" id="bl-payouts"><div class="bl-card-h"><h2>Payout history</h2>
      <span class="bl-sub">Paid by bank transfer, within 45 days of each quarter ending</span></div>${payoutsHtml(v)}</section>
    <p class="bl-sub" style="text-align:center;margin:8px 0 0">BookLeaf author dashboard. Questions about a figure? Reply to any royalty email and our author relations team will help.</p>
  </main>`;
  wire();

  function wire() {
    root.querySelector('[data-act=logout]')?.addEventListener('click', () => bubbleCall('logout', 'x'));
  }
})();
