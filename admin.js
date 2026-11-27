// Organiser editor: review what Claude wrote, edit anything, start/stop, watch teams live.
(() => {
  const { code, key, baseUrl } = window.HF;
  const { esc, api, countdown, toast } = window.hf;
  const app = document.getElementById('app');
  const H = { 'x-admin-key': key };
  let hunt = null, board = [], stats = [], dirty = false;

  const playUrl = `${baseUrl}/play/${code}`;

  async function load() {
    try { apply(await api('GET', `/api/admin/${code}`, undefined, H)); renderAll(); }
    catch (e) { app.innerHTML = `<div class="card"><h2>Couldn't load</h2><p>${esc(e.message)}</p></div>`; }
  }
  function apply(p) { hunt = p.hunt; board = p.leaderboard; stats = p.stats; }

  // ---------- rendering ----------
  function renderAll() {
    app.innerHTML = `
      <section class="editor">
        <div class="edhead">
          <div>
            <p class="eyebrow">${hunt.createdVia === 'claude' ? '✦ Written by your Claude · ' : ''}Join code <b class="code">${esc(hunt.code)}</b></p>
            <input class="title-input" id="f-title" value="${esc(hunt.title)}" aria-label="Hunt title">
          </div>
          <div class="savebox"><span id="dirty" class="muted"></span><button id="save" class="btn">Save changes</button></div>
        </div>

        <div class="card settings">
          <div class="grid3">
            <label>Theme<input id="f-theme" value="${esc(hunt.theme)}"></label>
            <label>Venue<input id="f-location" value="${esc(hunt.location)}"></label>
            <div class="grid2">
              <label>Minutes<input id="f-duration" type="number" min="5" max="600" value="${hunt.durationMinutes}"></label>
              <label>Hint cost %<input id="f-penalty" type="number" min="0" max="100" value="${hunt.hintPenaltyPercent}"></label>
            </div>
          </div>
          <label>Intro shown to teams<textarea id="f-intro" rows="3">${esc(hunt.intro)}</textarea></label>
          <label>Finale message<textarea id="f-finale" rows="2">${esc(hunt.finaleMessage)}</textarea></label>
        </div>

        <div class="clues-head"><h2>Clues <span class="muted">(${hunt.clues.length})</span></h2><button id="add" class="btn ghost">+ Add clue</button></div>
        <div id="clues">${hunt.clues.map(clueCard).join('')}</div>
        <button id="add2" class="btn ghost wide">+ Add clue</button>
      </section>
      <aside class="side">
        <div class="card status" id="statuscard"></div>
        <div class="card share">
          <h3>Share with players</h3>
          <img class="qr" src="/qr/${esc(code)}.svg" alt="Join QR">
          <div class="copyrow"><code id="playurl">${esc(playUrl)}</code><button class="ghost" data-copy="#playurl">Copy</button></div>
          <div class="btnrow"><a class="btn ghost sm" href="/poster/${esc(code)}" target="_blank">Print poster</a><a class="btn ghost sm" href="/live/${esc(code)}" target="_blank">Live screen</a></div>
        </div>
        <div class="card"><h3>Teams <span class="muted" id="teamcount"></span></h3><ol class="mini" id="teams"></ol></div>
        <div class="card"><h3>Clue heatmap</h3><ul class="stats" id="stats"></ul></div>
      </aside>`;
    renderSide();
    bindEditor();
  }

  function clueCard(c, i) {
    return `
    <div class="card cluecard" data-id="${esc(c.id || '')}">
      <div class="cchead">
        <span class="num">${i + 1}</span>
        <input class="c-title" value="${esc(c.title)}" placeholder="Clue title">
        <label class="pts">pts<input class="c-points" type="number" min="0" max="1000" value="${c.points ?? 100}"></label>
        <div class="ccbtns">
          <button class="icon" data-act="up" title="Move up">↑</button>
          <button class="icon" data-act="down" title="Move down">↓</button>
          <button class="icon danger" data-act="del" title="Delete">✕</button>
        </div>
      </div>
      <label>Riddle<textarea class="c-riddle" rows="3">${esc(c.riddle)}</textarea></label>
      <div class="grid2">
        <label>Answer<input class="c-answer" value="${esc(c.answer)}"></label>
        <label>Also accept <small class="muted">(comma separated)</small><input class="c-accepted" value="${esc((c.acceptedAnswers || []).join(', '))}"></label>
      </div>
      <label>Hints <small class="muted">(one per line, max 3, gentlest first)</small><textarea class="c-hints" rows="2">${esc((c.hints || []).join('\n'))}</textarea></label>
      <label>Location note <small class="muted">(optional)</small><input class="c-location" value="${esc(c.locationNote || '')}"></label>
    </div>`;
  }

  function renderSide() {
    const s = hunt.status;
    const label = { draft: 'Draft', live: 'Live', ended: 'Ended' }[s];
    document.getElementById('statuscard').innerHTML = `
      <div class="pill ${s}">${label}</div>
      ${s === 'live' ? `<p class="bigclock" id="aclock">${countdown(hunt.endsAt)}</p><p class="muted">left on the clock</p>` : ''}
      ${s === 'draft' ? '<p>Review the clues, then start. Teams can join before you start.</p>' : ''}
      ${s === 'ended' ? '<p>Hunt over. Ask Claude: <em>"How did my hunt go?"</em> for a recap.</p>' : ''}
      <div class="btnrow">
        ${s !== 'live' ? `<button class="btn" data-status="live">${s === 'ended' ? 'Restart' : '▶ Start hunt'}</button>` : '<button class="btn danger" data-status="ended">■ End now</button>'}
        ${s !== 'draft' ? '<button class="btn ghost sm" data-status="draft">Back to draft</button>' : ''}
        <button class="btn ghost sm" id="reset">Clear teams</button>
      </div>`;
    document.getElementById('teamcount').textContent = `(${board.length})`;
    document.getElementById('teams').innerHTML = board.length
      ? board.map((r) => `<li><span class="rk">${r.rank}</span><span class="nm">${esc(r.team)}</span><span class="muted">${r.solved}/${r.total}</span><b>${r.score}</b></li>`).join('')
      : '<li class="muted">No teams yet. Share the code!</li>';
    const maxReach = Math.max(1, ...stats.map((x) => x.teamsReached));
    document.getElementById('stats').innerHTML = stats.map((x) => {
      const rate = x.teamsReached ? x.teamsSolved / x.teamsReached : 0;
      const tone = !x.teamsReached ? 'none' : rate >= 0.7 ? 'easy' : rate >= 0.35 ? 'mid' : 'hard';
      return `<li class="${tone}"><span>#${x.number} ${esc(x.title)}</span><span class="muted">${x.teamsSolved}/${x.teamsReached} solved · ${x.hintsUsed} hints</span>${x.commonWrongGuesses.length ? `<small>wrong: ${x.commonWrongGuesses.map((g) => `“${esc(g.guess)}”`).join(', ')}</small>` : ''}<i style="width:${(x.teamsReached / maxReach) * 100}%"></i></li>`;
    }).join('');
    document.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => setStatus(b.dataset.status)));
    document.getElementById('reset').addEventListener('click', resetTeams);
  }

  // ---------- editing ----------
  function readForm() {
    return {
      title: val('#f-title'), theme: val('#f-theme'), location: val('#f-location'),
      durationMinutes: +val('#f-duration'), hintPenaltyPercent: +val('#f-penalty'),
      intro: val('#f-intro'), finaleMessage: val('#f-finale'),
      clues: [...document.querySelectorAll('.cluecard')].map((el) => ({
        id: el.dataset.id || undefined,
        title: el.querySelector('.c-title').value, riddle: el.querySelector('.c-riddle').value,
        answer: el.querySelector('.c-answer').value,
        acceptedAnswers: el.querySelector('.c-accepted').value.split(',').map((s) => s.trim()).filter(Boolean),
        hints: el.querySelector('.c-hints').value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3),
        points: +el.querySelector('.c-points').value, locationNote: el.querySelector('.c-location').value,
      })),
    };
  }
  const val = (sel) => document.querySelector(sel).value;

  function markDirty(on = true) {
    dirty = on;
    document.getElementById('dirty').textContent = on ? 'Unsaved changes' : 'All changes saved';
    document.getElementById('save').disabled = !on;
  }

  function renumber() { document.querySelectorAll('.cluecard .num').forEach((n, i) => { n.textContent = i + 1; }); }

  function bindEditor() {
    markDirty(false);
    const ed = document.querySelector('.editor');
    ed.addEventListener('input', () => markDirty(true));
    document.getElementById('save').addEventListener('click', save);
    const add = () => {
      const wrap = document.getElementById('clues');
      wrap.insertAdjacentHTML('beforeend', clueCard({ title: '', riddle: '', answer: '', points: 100 }, wrap.children.length));
      wrap.lastElementChild.querySelector('.c-title').focus();
      markDirty(true);
    };
    document.getElementById('add').addEventListener('click', add);
    document.getElementById('add2').addEventListener('click', add);
    document.getElementById('clues').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const card = b.closest('.cluecard');
      if (b.dataset.act === 'up' && card.previousElementSibling) card.parentNode.insertBefore(card, card.previousElementSibling);
      if (b.dataset.act === 'down' && card.nextElementSibling) card.parentNode.insertBefore(card.nextElementSibling, card);
      if (b.dataset.act === 'del') {
        if (document.querySelectorAll('.cluecard').length === 1) return toast('A hunt needs at least one clue', 'bad');
        if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Sure?'; setTimeout(() => { b.textContent = '✕'; delete b.dataset.armed; }, 2500); return; }
        card.remove();
      }
      renumber(); markDirty(true);
    });
    window.onbeforeunload = () => (dirty ? true : undefined);
    document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (dirty) save(); } });
  }

  async function save() {
    const body = readForm();
    if (body.clues.some((c) => !c.answer.trim())) return toast('Every clue needs an answer', 'bad');
    try { apply(await api('PUT', `/api/admin/${code}`, body, H)); renderAll(); toast('Saved. Players see it right away.', 'good'); }
    catch (e) { toast(e.message, 'bad'); }
  }

  async function setStatus(status) {
    if (dirty) await save();
    try { apply(await api('POST', `/api/admin/${code}/status`, { status }, H)); renderSide(); toast(status === 'live' ? 'Hunt is live!' : status === 'ended' ? 'Hunt ended' : 'Back to draft', 'good'); }
    catch (e) { toast(e.message, 'bad'); }
  }
  async function resetTeams(e) {
    const b = e.currentTarget;
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again: removes all teams'; setTimeout(() => { b.textContent = 'Clear teams'; delete b.dataset.armed; }, 3000); return; }
    try { apply(await api('POST', `/api/admin/${code}/reset`, {}, H)); renderSide(); toast('Teams cleared'); } catch (err) { toast(err.message, 'bad'); }
  }

  // live refresh of the sidebar; if Claude edited the hunt and the organiser has no unsaved edits, reload the form too
  setInterval(async () => {
    if (!hunt) return;
    try {
      const p = await api('GET', `/api/admin/${code}`, undefined, H);
      const changedElsewhere = p.hunt.updatedAt !== hunt.updatedAt;
      apply(p);
      if (changedElsewhere && !dirty) { renderAll(); toast('Updated from Claude'); } else renderSide();
    } catch { /* retry */ }
  }, 5000);
  setInterval(() => { const el = document.getElementById('aclock'); if (el) el.textContent = countdown(hunt.endsAt); }, 1000);

  load();
})();
