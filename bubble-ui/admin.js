// Admin portal. Generate & Send calls the Bubble workflow bubble_fn_generate([author_id, trigger_type]);
// that workflow writes a Pending NotificationLog, calls n8n and records Success or Failed from n8n's reply.
// Bubble re-renders this element whenever the log changes, so statuses update live.
(function () {
  const root = blRoot();
  const S = window.BL_STATE;
  S.q = S.q || ''; S.city = S.city || ''; S.status = S.status || 'All'; S.recent = S.recent || {};
  const TIMEOUT_MS = 90000;   // a Pending log older than this shows as timed out (n8n's AI chain gives up well before)
  const BULK_GAP_MS = 8000;   // spacing between bulk sends, inside the free AI tiers' per-minute limits

  function render() {
    const me = blRead('me')[0] || {};
    const books = blRead('books'), payouts = blRead('payouts');
    const logs = blRead('logs').sort((a, b) => (toDate(b.created) || 0) - (toDate(a.created) || 0));
    const views = blRead('authors').map(a => authorView(a, books, payouts));
    const byId = Object.fromEntries(views.map(v => [v.author.author_id, v]));
    const now = Date.now();
    const logState = l => l.status === 'Pending' && now - (toDate(l.created) || now) > TIMEOUT_MS ? 'Timed out' : l.status;
    const lastLog = id => logs.find(l => l.author_id === id);
    // Busy from the click until Bubble's log for this request shows up (15 s cap), then for as long as that log is Pending.
    const sending = id => { const l = lastLog(id), fresh = l && (toDate(l.created) || 0) >= (S.recent[id] || 0) - 5000;
      return (S.recent[id] && now - S.recent[id] < 15000 && !fresh) || (l && logState(l) === 'Pending'); };

    const tot = k => views.reduce((t, v) => t + v.s.totals[k], 0);
    // Only the overdue books' pending counts as overdue; the rest of an author's balance may still be on schedule.
    const overAmt = v => v.rows.reduce((t, r) => t + (r.row && r.row.payout_status === 'Overdue' ? r.row.royalty_pending : 0), 0);
    const over = views.filter(v => v.s.any_overdue).sort((a, b) => overAmt(b) - overAmt(a));
    // Bulk skips anyone who already got a summary in the last 24 hours, single sends included.
    const sentToday = id => logs.some(l => l.author_id === id && l.status === 'Success' && now - (toDate(l.created) || 0) < 86400000);
    const owed = views.filter(v => v.s.totals.pending > 0), eligible = owed.filter(v => !sentToday(v.author.author_id));
    S.eligibleIds = eligible.map(v => v.author.author_id);
    const cities = [...new Set(views.map(v => v.author.city).filter(Boolean))].sort();
    const list = views.filter(v => (!S.q || v.author.name.toLowerCase().includes(S.q.toLowerCase()))
      && (!S.city || v.author.city === S.city) && (S.status === 'All' || v.s.payout_status === S.status))
      .sort((a, b) => a.author.name.localeCompare(b.author.name));
    const bulk = S.bulk;
    // After a bulk run, tally each author's newest log from this run (a missing log still counts as sending).
    const bulkDone = bulk && bulk.i >= bulk.ids.length && bulk.ids.reduce((t, id) => {
      const l = logs.find(x => x.author_id === id && (toDate(x.created) || 0) >= bulk.started - 5000), st = l ? logState(l) : 'Pending';
      t[st === 'Success' ? 'sent' : st === 'Pending' ? 'waiting' : 'failed']++; return t; }, { sent: 0, failed: 0, waiting: 0 });
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

    const logStatusBadge = st => `<span class="bl-badge ${st === 'Success' ? 's-paid' : st === 'Pending' ? 's-pend' : 's-over'}">${esc(st === 'Success' ? 'Sent' : st === 'Pending' ? 'Sending' : st)}</span>`;
    const grid = '2.2fr 1fr .7fr 1fr 1fr 1fr 1.1fr 88px';

    const prev = root.querySelector('.bl-drawer'), prevTop = prev ? prev.scrollTop : 0;
    root.innerHTML = nav([{ label: 'Authors', href: '#bl-authors', on: true }, { label: 'Notification log', href: '#bl-log' }], me) + `
    <main class="bl-page" id="bl-top">
      ${views.length ? asOfNote(views[0].asOf) : ''}
      <section class="bl-hero">
        <div><h1 class="bl-hello">${hello}, ${esc(firstName(me.name || 'team'))}</h1>
          <p class="bl-lede">${over.length ? `${over.length} ${over.length === 1 ? 'author is' : 'authors are'} waiting on overdue royalties, ${inr(over.reduce((t, v) => t + overAmt(v), 0))} in total. Start there.` : 'No overdue royalties right now.'}
          ${eligible.length} ${eligible.length === 1 ? 'author has' : 'authors have'} pending royalties to summarise.</p>
          <div class="bl-chips"><span class="bl-chip">${views.length} authors</span><span class="bl-chip">${books.length} books</span>
            <span class="bl-chip">${(n => `${n} ${n === 1 ? 'summary' : 'summaries'} sent`)(logs.filter(l => l.status === 'Success').length)}</span></div>
          <div style="margin-top:20px;display:flex;gap:12px;align-items:center;flex-wrap:wrap">
            ${bulk && bulk.i < bulk.ids.length
              ? `<button class="bl-btn" disabled>Sending ${bulk.i + 1} of ${bulk.ids.length}…</button><button class="bl-btn ghost" data-act="bulk-stop">Stop</button>`
              : bulkDone
              ? `<button class="bl-btn ghost" data-act="bulk" ${eligible.length ? '' : 'disabled'}>Send again</button>
                 <span class="bl-sub">${bulkDone.waiting ? `Bulk send: ${bulkDone.waiting} still sending…` : `Bulk send finished ${fmtTime(new Date(bulk.started).toISOString())}:`}</span>
                 ${bulkDone.sent ? `<span class="bl-badge s-paid">${bulkDone.sent} sent</span>` : ''}${bulkDone.failed ? `<span class="bl-badge s-over">${bulkDone.failed} failed</span>` : ''}`
              : `<button class="bl-btn" data-act="bulk" ${eligible.length ? '' : 'disabled'}>Send summaries to ${eligible.length} ${eligible.length === 1 ? 'author' : 'authors'} with pending royalties</button>
                 ${owed.length > eligible.length ? `<span class="bl-sub">${owed.length - eligible.length} already sent in the last 24 hours</span>` : ''}`}
          </div></div>
        ${donut(tot('paid'), tot('pending'), 'All royalties')}
      </section>

      ${over.length ? `<section class="bl-card"><div class="bl-card-h"><h2>Needs attention</h2><span class="bl-sub">Overdue: pending for more than 90 days since the last payout, or never paid</span></div>
        ${over.map(v => `<div class="bl-row click" data-open="${esc(v.author.author_id)}" style="grid-template-columns:1fr auto auto">
          <div><div class="bl-name">${esc(v.author.name)}</div><div class="bl-sub">Late on ${v.rows.filter(r => r.row && r.row.payout_status === 'Overdue').map(r => esc(r.title)).join(', ')}</div></div>
          <span class="bl-badge s-over bl-num">Overdue ${inr(overAmt(v))}</span>
          <button class="bl-btn ghost sm" data-open="${esc(v.author.author_id)}">Open</button></div>`).join('')}</section>` : ''}

      <section class="bl-card bl-kpis" aria-label="Totals across all authors">
        <div class="bl-kpi" style="--kpi:var(--ink)"><span>Royalty earned</span><b class="bl-num">${inr(tot('earned'))}</b></div>
        <div class="bl-kpi" style="--kpi:var(--paid)"><span>Paid out</span><b class="bl-num">${inr(tot('paid'))}</b></div>
        <div class="bl-kpi" style="--kpi:var(--coral)"><span>Pending payouts</span><b class="bl-num">${inr(tot('pending'))}</b></div>
        <div class="bl-kpi" style="--kpi:var(--over)"><span>Overdue authors</span><b class="bl-num">${over.length}</b></div></section>

      <section class="bl-card" id="bl-authors"><div class="bl-card-h"><h2>Authors</h2>
        <div class="bl-tools">
          <input class="bl-input" type="search" placeholder="Search by author name" aria-label="Search by author name" value="${esc(S.q)}" data-f="q">
          <select class="bl-input" style="min-width:150px" aria-label="Filter by city" data-f="city"><option value="">All cities</option>
            ${cities.map(c => `<option${c === S.city ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
          <div class="bl-seg" role="group" aria-label="Filter by payout status">${['All', 'Overdue', 'Pending', 'Fully Paid'].map(x =>
            `<button data-status="${x}" aria-pressed="${S.status === x}">${x}</button>`).join('')}</div></div></div>
        <div class="bl-row head" style="grid-template-columns:${grid}"><span>Author</span><span class="bl-hide-sm">City</span><span class="bl-hide-sm r">Books</span>
          <span class="bl-hide-sm r">Earned</span><span class="bl-hide-sm r">Pending</span><span>Status</span><span class="bl-hide-sm">Last summary</span><span></span></div>
        ${list.length ? list.map(v => { const l = lastLog(v.author.author_id); return `<div class="bl-row click" data-open="${esc(v.author.author_id)}" style="grid-template-columns:${grid}">
          <div><div class="bl-name">${esc(v.author.name)}</div><div class="bl-sub">${esc(v.author.email)}</div></div>
          <span class="bl-hide-sm">${esc(v.author.city)}</span><span class="bl-hide-sm r bl-num">${v.rows.length}</span>
          <span class="bl-hide-sm r bl-num">${inr(v.s.totals.earned)}</span><span class="bl-hide-sm r bl-num">${inr(v.s.totals.pending)}</span>
          <span>${badge(v.s.payout_status)}</span>
          <span class="bl-hide-sm bl-sub">${l ? `${logStatusBadge(logState(l))}` : 'Not sent'}</span>
          <button class="bl-btn ghost sm" data-open="${esc(v.author.author_id)}">Open</button></div>`; }).join('')
          : `<div class="bl-empty">No authors match these filters. <button class="bl-btn ghost sm" data-act="clear">Clear filters</button></div>`}
      </section>

      <section class="bl-card" id="bl-log"><div class="bl-card-h"><h2>Notification log</h2><span class="bl-sub">Every royalty summary request and what n8n reported back</span></div>
        ${logs.length ? `<div class="bl-row head" style="grid-template-columns:1.4fr .8fr .9fr 1.1fr 1.1fr 2.2fr"><span>Author</span><span class="bl-hide-sm">Trigger</span><span>Status</span><span class="bl-hide-sm">Requested</span><span class="bl-hide-sm">Completed</span><span class="bl-hide-sm">Email subject or error</span></div>` +
          logs.slice(0, S.logAll ? logs.length : 12).map(l => `<div class="bl-row click" data-log="${esc(l.log_id)}" style="grid-template-columns:1.4fr .8fr .9fr 1.1fr 1.1fr 2.2fr">
            <span class="bl-name">${esc((byId[l.author_id] || { author: { name: l.author_id } }).author.name)}</span><span class="bl-hide-sm">${esc(l.trigger_type || 'Single')}</span>
            <span>${logStatusBadge(logState(l))}</span><span class="bl-hide-sm bl-sub">${fmtTime(l.created)}</span><span class="bl-hide-sm bl-sub">${l.completed_at ? fmtTime(l.completed_at) : '—'}</span>
            <span class="bl-hide-sm ${l.status === 'Failed' ? '' : 'bl-sub'}" style="${l.status === 'Failed' ? 'color:var(--over)' : ''}">${esc(l.status === 'Failed' ? l.error_message : logState(l) === 'Timed out' ? 'No reply from n8n within 90 seconds' : l.email_subject || '')}</span></div>`).join('') +
          (logs.length > 12 && !S.logAll ? `<div class="bl-empty" style="padding:14px"><button class="bl-btn ghost sm" data-act="log-all">Show all ${logs.length}</button></div>` : '')
          : `<div class="bl-empty">No summaries sent yet. Open an author and choose Generate &amp; Send, or use the bulk button above.</div>`}
      </section>
    </main>
    ${S.open && byId[S.open] ? drawer(byId[S.open]) : ''}${S.log ? logDrawer(logs.find(l => l.log_id === S.log)) : ''}`;
    // A live update keeps the open drawer where it was instead of sliding it in again.
    const d = root.querySelector('.bl-drawer');
    if (d && prev && prev.getAttribute('aria-label') === d.getAttribute('aria-label')) { d.style.animation = 'none'; d.scrollTop = prevTop; }

    function drawer(v) {
      const id = v.author.author_id, mine = logs.filter(l => l.author_id === id), l = mine[0];
      const busy = sending(id);
      const result = !l || busy ? '' : logState(l) === 'Success'
        ? `<div class="bl-note s-paid">Sent ${fmtTime(l.completed_at || l.created)}: “${esc(l.email_subject)}”</div>`
        : `<div class="bl-note bl-err">${logState(l) === 'Timed out' ? 'No reply from n8n within 90 seconds. Try again; duplicates are blocked for 2 minutes.' : `Failed ${fmtTime(l.completed_at || l.created)}: ${esc(l.error_message)}`}</div>`;
      return `<div class="bl-scrim" data-act="close"></div><aside class="bl-drawer" role="dialog" aria-modal="true" aria-label="${esc(v.author.name)}">
        <button class="bl-close" data-act="close" aria-label="Close">×</button>
        <div class="bl-drawer-h"><div>${badge(v.s.payout_status)}</div><h2>${esc(v.author.name)}</h2>
          <div class="bl-meta"><span>${esc(v.author.email)}</span><span>${esc(v.author.phone)}</span><span>${esc(v.author.city)}</span><span>Joined ${fmtDate(v.author.joined_date)}</span></div>
          <p style="margin:0">${statusLine(v, false)}</p>
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
            <button class="bl-btn" data-gen="${esc(id)}" ${busy ? 'disabled' : ''}>${busy ? 'Generating summary…' : 'Generate &amp; Send Royalty Summary'}</button>
            ${busy ? '<span class="bl-sub">Usually 5 to 20 seconds</span>' : ''}</div>${result}</div>
        <div class="bl-drawer-b">${kpisHtml(v.s)}
          <section class="bl-card"><div class="bl-card-h"><h2>Books</h2></div>${booksHtml(v)}</section>
          <section class="bl-card"><div class="bl-card-h"><h2>Payout history</h2></div>${payoutsHtml(v)}</section>
          ${l && l.email_body ? `<section class="bl-card"><div class="bl-card-h"><h2>Latest summary</h2><span class="bl-sub">${esc(l.email_subject)}</span></div><div class="bl-email">${esc(l.email_body)}</div></section>` : ''}
        </div></aside>`;
    }
    function logDrawer(l) {
      if (!l) return '';
      return `<div class="bl-scrim" data-act="close"></div><aside class="bl-drawer" role="dialog" aria-modal="true" aria-label="Notification">
        <button class="bl-close" data-act="close" aria-label="Close">×</button>
        <div class="bl-drawer-h"><div>${logStatusBadge(logState(l))}</div><h2>${esc((byId[l.author_id] || { author: { name: l.author_id } }).author.name)}</h2>
          <div class="bl-meta"><span>${esc(l.trigger_type || 'Single')} trigger</span><span>Requested ${fmtTime(l.created)}</span><span>Completed ${l.completed_at ? fmtTime(l.completed_at) : '—'}</span><span>By ${esc(l.triggered_by)}</span></div></div>
        <div class="bl-drawer-b">${l.status === 'Failed' ? `<div class="bl-note bl-err">${esc(l.error_message)}</div>` : ''}
          ${l.email_body ? `<section class="bl-card"><div class="bl-card-h"><h2>${esc(l.email_subject)}</h2></div><div class="bl-email">${esc(l.email_body)}</div></section>` : ''}
          <button class="bl-btn ghost" data-open="${esc(l.author_id)}">Open author</button></div></aside>`;
    }
  }

  // The webhook payload is built here from the data Bubble already gave this admin, so Bubble passes it to n8n as is.
  function send(id, trigger) {
    const a = blRead('authors').find(x => x.author_id === id);
    if (!a) return;
    const books = blRead('books').filter(b => b.author_id === id).map(({ author_id, ...b }) => b);
    S.recent[id] = Date.now();
    bubbleCall('generate', [id, trigger, JSON.stringify({ author: { author_id: a.author_id, name: a.name, email: a.email, city: a.city }, books, as_of_date: a.status_as_of || null })]);
  }
  function bulkStep() {
    const b = S.bulk;
    if (!b || b.stopped || b.i >= b.ids.length) return render();
    send(b.ids[b.i], 'Bulk'); b.i++; render();
    if (b.i < b.ids.length) S.bulkTimer = setTimeout(bulkStep, BULK_GAP_MS);
  }

  window.BL_render = render;
  if (!S.wired) {
    S.wired = true;
    // Events are delegated on the persistent root, so they survive every re-render.
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-open],[data-gen],[data-log],[data-act],[data-status]');
      if (!t) return;
      if (t.dataset.gen) { send(t.dataset.gen, 'Single'); }
      else if (t.dataset.open) { S.open = t.dataset.open; S.log = null; }
      else if (t.dataset.log) { S.log = t.dataset.log; S.open = null; }
      else if (t.dataset.status) { S.status = t.dataset.status; }
      else if (t.dataset.act === 'close') { S.open = S.log = null; }
      else if (t.dataset.act === 'clear') { S.q = ''; S.city = ''; S.status = 'All'; }
      else if (t.dataset.act === 'log-all') { S.logAll = true; }
      else if (t.dataset.act === 'logout') { return bubbleCall('logout', 'x'); }
      else if (t.dataset.act === 'bulk-stop') { if (S.bulk) S.bulk.stopped = true; clearTimeout(S.bulkTimer); S.bulk = null; }
      else if (t.dataset.act === 'bulk') {
        const ids = S.eligibleIds || []; if (!ids.length) return;
        S.bulk = { ids, i: 0, started: Date.now() }; return bulkStep();
      } else return;
      render();
    });
    root.addEventListener('input', e => {
      const f = e.target.dataset.f; if (!f) return;
      S[f] = e.target.value; const pos = e.target.selectionStart; render();
      const el = root.querySelector(`[data-f="${f}"]`); el.focus(); if (f === 'q') el.setSelectionRange(pos, pos);
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && (S.open || S.log)) { S.open = S.log = null; render(); } });
    // While a request is pending, re-check every 10 s so a stuck one flips to "Timed out" without a reload.
    setInterval(() => { if (document.activeElement?.tagName !== 'INPUT' && blRead('logs').some(l => l.status === 'Pending')) window.BL_render(); }, 10000);
  }
  render();
})();
