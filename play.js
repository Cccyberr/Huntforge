// Player screen: join → clue → answer/hint → next clue → finale.
(() => {
  const { code } = window.HF;
  const { esc, nl2br, store, api, countdown, toast } = window.hf;
  const app = document.getElementById('app');
  const KEY = `hf-team-${code}`;
  let creds = store.get(KEY);
  let state = null;
  let busy = false;

  const headers = () => (creds ? { 'x-team-id': creds.teamId, 'x-team-token': creds.token } : {});

  async function boot() {
    if (creds) {
      try { state = await api('GET', `/api/play/${code}/state`, undefined, headers()); return render(); }
      catch (e) { if (e.status === 401 || e.status === 404) { store.del(KEY); creds = null; } else return renderError(e); }
    }
    try { renderJoin(await api('GET', `/api/hunts/${code}`)); } catch (e) { renderError(e); }
  }

  function renderError(e) { app.innerHTML = `<div class="card"><h2>Hmm.</h2><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div>`; }

  function renderJoin(h) {
    const ended = h.status === 'ended';
    app.innerHTML = `
      <div class="card join">
        <p class="eyebrow">Treasure hunt · ${h.totalClues} clues</p>
        <h1>${esc(h.title)}</h1>
        <div class="intro">${nl2br(h.intro)}</div>
        ${ended ? '<p class="banner">This hunt has ended.</p>' : `
        <form id="jf">
          <label for="tn">Team name</label>
          <input id="tn" maxlength="40" placeholder="e.g. The Debuggers" required autocomplete="off">
          <button class="btn wide">Join the hunt →</button>
          ${h.status === 'draft' ? '<p class="muted center">The organiser hasn\'t started yet. Join now and the first clue appears when they press Start.</p>' : ''}
        </form>`}
      </div>`;
    document.getElementById('jf')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('tn').value.trim();
      try {
        const r = await api('POST', `/api/hunts/${code}/join`, { name });
        creds = { teamId: r.teamId, token: r.token }; store.set(KEY, creds);
        state = r.state; render();
      } catch (err) { toast(err.message, 'bad'); }
    });
  }

  function render() {
    const s = state, h = s.hunt;
    const head = `
      <div class="hud">
        <div><span class="lbl">Team</span><b>${esc(s.team.name)}</b></div>
        <div><span class="lbl">Score</span><b>${s.team.score}</b></div>
        <div><span class="lbl">Rank</span><b>${s.team.rank ? `${s.team.rank}/${s.team.teams}` : '–'}</b></div>
        <div><span class="lbl">Time</span><b id="clock">${h.status === 'live' ? countdown(h.endsAt) : '–'}</b></div>
      </div>
      <div class="progress"><i style="width:${h.totalClues ? (s.team.solved / h.totalClues) * 100 : 0}%"></i></div>`;

    if (s.finished) {
      app.innerHTML = `${head}<div class="card finale"><div class="burst">🏆</div><h1>You finished!</h1><p class="score">${s.team.score} points · rank ${s.team.rank} of ${s.team.teams}</p><div class="intro">${nl2br(s.finaleMessage || 'Well played. Head back to the organiser.')}</div><a class="btn ghost" href="/live/${code}">See the leaderboard</a></div>`;
      return;
    }
    if (h.status === 'draft') {
      app.innerHTML = `${head}<div class="card"><h2>You're in, ${esc(s.team.name)}.</h2><p>Waiting for the organiser to press <b>Start</b>. This screen updates by itself.</p><div class="pulse"></div></div>`;
      return;
    }
    if (h.status === 'ended') {
      app.innerHTML = `${head}<div class="card"><h2>Time's up!</h2><p>You solved ${s.team.solved} of ${h.totalClues} clues for <b>${s.team.score}</b> points.</p><a class="btn ghost" href="/live/${code}">Final leaderboard</a></div>`;
      return;
    }
    const c = s.clue;
    app.innerHTML = `${head}
      <article class="card clue">
        <p class="eyebrow">Clue ${c.number} of ${h.totalClues} · worth <b>${c.worthNow}</b> pts</p>
        <h2>${esc(c.title)}</h2>
        ${c.locationNote ? `<p class="where">📍 ${esc(c.locationNote)}</p>` : ''}
        <div class="riddle">${nl2br(c.riddle)}</div>
        ${c.hints.length ? `<ul class="hints">${c.hints.map((x, i) => `<li><span>Hint ${i + 1}</span>${esc(x)}</li>`).join('')}</ul>` : ''}
        <form id="af" class="answer">
          <input id="ans" placeholder="Your answer" autocomplete="off" autocapitalize="off" spellcheck="false" required>
          <button class="btn">Check</button>
        </form>
        ${c.hintsLeft ? `<button id="hint" class="btn ghost wide">Reveal a hint (−${c.nextHintCost} pts) · ${c.hintsLeft} left</button>` : '<p class="muted center">No hints left on this one.</p>'}
      </article>`;
    document.getElementById('ans').focus({ preventScroll: true });
    document.getElementById('af').addEventListener('submit', onAnswer);
    document.getElementById('hint')?.addEventListener('click', onHint);
  }

  async function onAnswer(e) {
    e.preventDefault();
    if (busy) return; busy = true;
    const input = document.getElementById('ans');
    try {
      const r = await api('POST', `/api/play/${code}/answer`, { answer: input.value }, headers());
      if (r.correct) { toast('Correct! 🎉', 'good'); state = r.state; render(); }
      else {
        state = r.state;
        input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake');
        toast('Not quite. Try again.', 'bad'); input.select();
      }
    } catch (err) { toast(err.message, 'bad'); }
    finally { busy = false; }
  }

  async function onHint() {
    if (!confirmHint()) return;
    try { state = await api('POST', `/api/play/${code}/hint`, {}, headers()); render(); } catch (err) { toast(err.message, 'bad'); }
  }
  function confirmHint() {
    const b = document.getElementById('hint');
    if (b.dataset.armed) return true;
    b.dataset.armed = '1'; b.textContent = 'Tap again to confirm the hint';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; render(); } }, 3000);
    return false;
  }

  // keep status/rank fresh without clobbering what the player is typing
  setInterval(async () => {
    if (!creds || !state) return;
    try {
      const next = await api('GET', `/api/play/${code}/state`, undefined, headers());
      const changed = next.hunt.status !== state.hunt.status || next.clue?.number !== state.clue?.number || next.clue?.riddle !== state.clue?.riddle || next.hunt.totalClues !== state.hunt.totalClues;
      state = next;
      if (changed) render();
      else {
        const hud = document.querySelectorAll('.hud b');
        if (hud.length) { hud[1].textContent = next.team.score; hud[2].textContent = next.team.rank ? `${next.team.rank}/${next.team.teams}` : '–'; }
      }
    } catch { /* offline: try again next tick */ }
  }, 5000);
  setInterval(() => {
    const el = document.getElementById('clock');
    if (el && state?.hunt.status === 'live') {
      el.textContent = countdown(state.hunt.endsAt);
      if (state.hunt.endsAt && new Date(state.hunt.endsAt) < new Date()) { state.hunt.status = 'ended'; render(); }
    }
  }, 1000);

  boot();
})();
