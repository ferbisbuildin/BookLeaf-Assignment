// Author dashboard. Bubble's privacy rules mean the searches only ever return this author's own records.
(function () {
  const root = blRoot();
  const S = window.BL_STATE;
  const me = blRead('me')[0] || {};
  const author = blRead('authors')[0];
  if (!author) {
    // Signed in, but no author profile on this email yet: explain how the portal works instead of an empty page.
    const who = firstName(me.name) !== 'there' ? firstName(me.name) : String(me.email || '').split('@')[0];
    root.innerHTML = nav([{ label: 'Overview', href: '#bl-top', on: true }, { label: 'How payouts work', href: '#bl-how' }, { label: 'Book journey', href: '#bl-journey' }], me) + `
    <main class="bl-page" id="bl-top">
      <section class="bl-hero"><div>
        <h1 class="bl-hello">Welcome, ${esc(who)}</h1>
        <p class="bl-lede">Your account is ready, but no books are linked to ${esc(me.email || 'this email')} yet. Once a manuscript is with us, every book, sale and payout shows up here automatically.</p>
        <div class="bl-chips"><span class="bl-chip">0 books linked</span><span class="bl-chip">Royalties paid quarterly</span><span class="bl-chip">Minimum payout ${inr(MIN_PAYOUT)}</span></div></div>
      </section>
      <section class="bl-card bl-kpis" aria-label="Royalty totals">
        <div class="bl-kpi" style="--kpi:var(--ink)"><span>Total earned</span><b class="bl-num">${inr(0)}</b></div>
        <div class="bl-kpi" style="--kpi:var(--paid)"><span>Paid to date</span><b class="bl-num">${inr(0)}</b></div>
        <div class="bl-kpi" style="--kpi:var(--coral)"><span>Pending</span><b class="bl-num">${inr(0)}</b></div></section>
      <section class="bl-card" id="bl-how"><div class="bl-card-h"><h2>How payouts work</h2><span class="bl-sub">The same rules your dashboard and royalty emails use</span></div>
        <div class="bl-row" style="grid-template-columns:150px 1fr"><b>Every quarter</b><span>We total the royalties each of your books earned in the quarter.</span></div>
        <div class="bl-row" style="grid-template-columns:150px 1fr"><b>Within 45 days</b><span>The money reaches your bank account within 45 days of the quarter ending. The next payout date is shown on your dashboard.</span></div>
        <div class="bl-row" style="grid-template-columns:150px 1fr"><b>${inr(MIN_PAYOUT)} minimum</b><span>Smaller balances roll over to the next quarter, so nothing is lost.</span></div>
        <div class="bl-row" style="grid-template-columns:150px 1fr"><span>${badge('Fully Paid')}</span><span>Everything earned has been paid.</span></div>
        <div class="bl-row" style="grid-template-columns:150px 1fr"><span>${badge('Pending')}</span><span>Earned and on its way within the normal payout cycle.</span></div>
        <div class="bl-row" style="grid-template-columns:150px 1fr"><span>${badge('Overdue')}</span><span>Unpaid for more than 90 days. That's on us, and our royalties team follows up.</span></div>
      </section>
      <section class="bl-card" id="bl-journey"><div class="bl-card-h"><h2>Your book's journey</h2><span class="bl-sub">Each book in production shows its current stage like this</span></div>
        <div style="padding:18px 22px">${track('Cover Design')}</div></section>
      <p class="bl-sub" style="text-align:center;margin:8px 0 0">Publishing with us under a different email? Reply to any BookLeaf email and we'll link your books to this account.</p>
    </main>`;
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
  ].filter(Boolean);

  root.innerHTML = nav([{ label: 'Overview', href: '#bl-top', on: true }, { label: 'My books', href: '#bl-books' }, { label: 'Payouts', href: '#bl-payouts' }], me) + `
  <main class="bl-page" id="bl-top">
    ${asOfNote(v.asOf)}
    <section class="bl-hero">
      <div><h1 class="bl-hello">Hi ${esc(firstName(author.name))}</h1>
        <p class="bl-lede">${statusLine(v)}</p>
        <div class="bl-chips">${chips.map(c => `<span class="bl-chip">${c}</span>`).join('')}</div></div>
      ${live ? donut(s.totals.paid, s.totals.pending, 'Earned') : ''}
    </section>
    ${live ? kpisHtml(s) : ''}
    <section class="bl-card" id="bl-books"><div class="bl-card-h"><h2>My books</h2>
      <span class="bl-sub">Green: paid up. Amber: pending, within the payout cycle. Red: overdue.</span>
      ${v.rows.length ? `<div class="bl-seg" role="group" aria-label="Book view">${['Cards', 'Table'].map(x => `<button data-books="${x}" aria-pressed="${(S.booksView || 'Cards') === x}">${x}</button>`).join('')}</div>` : ''}</div>
      ${(S.booksView || 'Cards') === 'Table' ? booksTableHtml(v) : booksHtml(v)}</section>
    <section class="bl-card" id="bl-payouts"><div class="bl-card-h"><h2>Payout history</h2>
      <span class="bl-sub">Paid by bank transfer, within 45 days of each quarter ending</span></div>${payoutsHtml(v)}</section>
    <p class="bl-sub" style="text-align:center;margin:8px 0 0">BookLeaf author dashboard. Questions about a figure? Reply to any royalty email and our author relations team will help.</p>
  </main>`;
  wire();

  function wire() {
    root.querySelector('[data-act=logout]')?.addEventListener('click', () => bubbleCall('logout', 'x'));
    root.querySelectorAll('[data-books]').forEach(b => b.addEventListener('click', () => { S.booksView = b.dataset.books; VIEW.dashboard(); }));
  }
})();
