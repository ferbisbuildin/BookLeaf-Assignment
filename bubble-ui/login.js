// Login page. The form is ours; Bubble does the authentication:
// bubble_fn_login([email, password]) runs the "Log the user in" workflow, which then routes by role.
// If Bubble rejects the login, its workflow calls window.blLoginError(message).
(function () {
  const root = blRoot();
  const S = window.BL_STATE;
  const shelf = [[34, 150, '#f16876'], [26, 120, '#fdf1e5'], [40, 172, '#7d4a58'], [22, 104, '#e9b7a8'], [36, 160, '#c94f5f'],
    [28, 132, '#f6d5c4'], [44, 186, '#5c3a45'], [24, 116, '#f39a9f'], [32, 146, '#efe0d2'], [38, 168, '#a8545f']];
  root.innerHTML = `<div class="bl-login">
    <section class="bl-login-art">
      <a class="bl-logo" aria-label="BookLeaf Publishing"><span class="bl-mark"></span><span class="bl-word">BookLeaf<small>Publishing</small></span></a>
      <div>
        <h1>Every copy sold, accounted for.</h1>
        <p>See what each of your books has earned, what we've paid you, and when your next payout lands.</p>
        <div class="bl-shelf" aria-hidden="true">${shelf.map(([w, h, c]) => `<span style="--w:${w}px;--h:${h}px;--c:${c}"></span>`).join('')}</div>
        <div class="bl-shelf-base" aria-hidden="true"></div>
      </div>
      <p style="font-size:14px">Royalty portal for BookLeaf authors and the operations team.</p>
    </section>
    <section class="bl-login-form">
      <form class="bl-form" novalidate>
        <div><h2>Log in</h2><p class="bl-sub" style="margin:6px 0 0">Use the email address you publish with.</p></div>
        <label>Email<input name="email" type="email" autocomplete="username" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
        <div class="bl-note bl-err" role="alert" hidden></div>
        <button class="bl-btn" type="submit">Log in</button>
        <p class="bl-help">Trouble logging in? Reply to any royalty email from us and we'll sort it out.</p>
      </form>
    </section></div>`;

  const form = root.querySelector('form'), err = root.querySelector('[role=alert]'), btn = form.querySelector('button');
  const showError = msg => { err.textContent = msg; err.hidden = false; btn.disabled = false; btn.textContent = 'Log in'; };
  window.blLoginError = msg => showError(msg || 'That email and password don\'t match an account. Check both and try again.');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const email = form.email.value.trim(), password = form.password.value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return showError('Enter the email address you publish with.');
    if (!password) return showError('Enter your password.');
    err.hidden = true; btn.disabled = true; btn.textContent = 'Logging in…';
    if (!bubbleCall('login', [email, password])) showError('The portal is still loading. Try again in a moment.');
  });
  if (S.loginError) { showError(S.loginError); S.loginError = null; }
})();
