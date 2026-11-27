// Big-screen leaderboard for projectors.
(() => {
  const { code } = window.HF;
  const { esc, api, countdown, ago } = window.hf;
  let data = null;

  async function tick() {
    try { data = await api('GET', `/api/hunts/${code}/leaderboard`); render(); } catch { /* retry next tick */ }
  }
  function render() {
    document.getElementById('ltitle').textContent = data.title;
    const board = document.getElementById('board');
    board.innerHTML = data.leaderboard.length
      ? data.leaderboard.slice(0, 12).map((r) => `
        <li class="${r.rank <= 3 ? `top top${r.rank}` : ''}">
          <span class="rk">${r.rank}</span>
          <span class="nm">${esc(r.team)}${r.finished ? ' <em>✓ done</em>' : ''}</span>
          <span class="bar"><i style="width:${r.total ? (r.solved / r.total) * 100 : 0}%"></i></span>
          <span class="sc">${r.score}</span>
        </li>`).join('')
      : '<li class="empty">Waiting for teams to join… scan the code!</li>';
    document.getElementById('feed').innerHTML = data.recent.length
      ? data.recent.map((x) => `<li><b>${esc(x.team)}</b> cracked <span>#${x.clueNumber} ${esc(x.clue)}</span><time>${ago(x.at)}</time></li>`).join('')
      : '<li class="empty">No clues cracked yet.</li>';
    clock();
  }
  function clock() {
    const el = document.getElementById('lclock');
    if (!data) return;
    el.className = 'clock';
    if (data.status === 'live') el.textContent = countdown(data.endsAt);
    else if (data.status === 'ended') { el.textContent = 'Finished'; el.classList.add('done'); }
    else { el.textContent = 'Starting soon'; el.classList.add('soon'); }
  }
  tick();
  setInterval(tick, 3000);
  setInterval(clock, 1000);
})();
