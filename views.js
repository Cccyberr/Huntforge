// Server-rendered page shells. Interactive parts live in /public/*.js.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (o) => JSON.stringify(o).replace(/</g, '\\x3c');

function layout({ title, body, scripts = [], bodyClass = '', data = null }) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="theme-color" content="#f4efe6">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🧭</text></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,800&family=JetBrains+Mono:wght@500;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/static/style.css">
</head><body class="${bodyClass}">
${body}
${data ? `<script>window.HF=${json(data)};</script>` : ''}
${scripts.map((s) => `<script src="/static/${s}" defer></script>`).join('')}
</body></html>`;
}

const brand = `<a class="brand" href="/"><span class="brand-mark">◎</span> HuntForge</a>`;

export function home({ baseUrl, demoKey }) {
  const mcp = `${baseUrl}/mcp`;
  return layout({
    title: 'HuntForge: your Claude writes the hunt, we run it live',
    bodyClass: 'home',
    body: `
<header class="topbar">${brand}<nav><a href="#connect">Connect Claude</a><a href="#demo">Try the demo</a><a href="#pricing">Pricing</a></nav></header>
<main>
<section class="hero">
  <p class="eyebrow">Live treasure hunts for fests, offsites, classrooms and cafés</p>
  <h1>Your Claude writes the hunt.<br><span class="hl">HuntForge runs it.</span></h1>
  <p class="lede">Tell Claude: <em>"Make a 40-minute hunt around our campus for 30 freshers."</em> In under a minute it's a live game. Teams join on their phones with a code, answers are checked instantly, hints cost points, and the leaderboard moves on the big screen.</p>
  <form class="joinbox" action="/join"><label for="jc">Got a join code?</label><div><input id="jc" name="code" placeholder="e.g. DEMO42" maxlength="8" autocomplete="off" autocapitalize="characters"><button>Join hunt →</button></div></form>
  <p class="noai">⚡ No AI inside HuntForge. The writing comes from <b>your</b> Claude plan, so we can price hunts like a utility.</p>
</section>

<section class="steps">
  <div class="step"><span>1</span><h3>Ask Claude</h3><p>Claude writes the story, riddles, answers and hints for your venue and crowd, then saves them to HuntForge.</p></div>
  <div class="step"><span>2</span><h3>Review &amp; edit</h3><p>Open the organiser link. Tweak any clue, reorder, set the timer, print the join poster, press <b>Start</b>.</p></div>
  <div class="step"><span>3</span><h3>Play live</h3><p>Teams play on their phones. HuntForge checks answers, forgives typos, sells hints, runs the clock and keeps the leaderboard live.</p></div>
  <div class="step"><span>4</span><h3>Ask "how did it go?"</h3><p>Claude pulls the results back: winners, the clue nobody cracked, funniest wrong guesses. Recap written.</p></div>
</section>

<section id="connect" class="card connect">
  <h2>Connect HuntForge to Claude</h2>
  <ol>
    <li>In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.</li>
    <li>Name it <b>HuntForge</b> and paste this URL:
      <div class="copyrow"><code id="mcpurl">${esc(mcp)}</code><button class="ghost" data-copy="#mcpurl">Copy</button></div></li>
    <li>In a new chat, enable HuntForge from the tools menu and ask: <em>"Create a 30-minute treasure hunt for our team offsite at a beach resort. 6 clues, funny tone."</em></li>
  </ol>
  <p class="muted">No sign-up and no API key. Claude gets back an organiser link (your private editor) and a join code for players.</p>
</section>

<section id="demo" class="card demo">
  <h2>Try it in 60 seconds</h2>
  <p>A demo hunt is running right now: <b>The Case of the Missing Receipt</b>, join code <code class="code">DEMO42</code>.</p>
  <div class="btnrow">
    <a class="btn" href="/play/DEMO42" target="_blank">Play on your phone</a>
    <a class="btn ghost" href="/live/DEMO42" target="_blank">Open the live screen</a>
    <a class="btn ghost" href="/admin/DEMO42?key=${esc(demoKey)}" target="_blank">Open the organiser editor</a>
  </div>
</section>

<section id="pricing" class="pricing">
  <div class="plan"><h3>Free</h3><p class="price">₹0</p><p>1 live hunt · up to 5 teams · HuntForge branding</p></div>
  <div class="plan featured"><h3>Event</h3><p class="price">₹999<small>/hunt</small></p><p>Up to 100 teams · live screen · printable poster · results export</p></div>
  <div class="plan"><h3>Pro</h3><p class="price">₹2,499<small>/month</small></p><p>Unlimited hunts · your logo · for event agencies, schools and HR teams</p></div>
</section>
</main>
<footer>HuntForge · runs on your Claude, with no AI inside · <a href="/healthz">status</a></footer>`,
    scripts: ['common.js'],
  });
}

export function play(h) {
  return layout({
    title: `${h.title} · HuntForge`,
    bodyClass: 'play',
    data: { code: h.code, title: h.title },
    body: `<header class="topbar slim">${brand}<span class="code">${esc(h.code)}</span></header><main id="app" class="playwrap"><p class="muted center">Loading…</p></main>`,
    scripts: ['common.js', 'play.js'],
  });
}

export function live(h, baseUrl) {
  return layout({
    title: `LIVE · ${h.title}`,
    bodyClass: 'live',
    data: { code: h.code, joinUrl: `${baseUrl}/play/${h.code}` },
    body: `
<main class="livewrap">
  <aside class="livejoin">
    ${brand}
    <h1 id="ltitle">${esc(h.title)}</h1>
    <img class="qr" src="/qr/${esc(h.code)}.svg" alt="QR code to join">
    <p class="big">Join at <b>${esc(baseUrl.replace(/^https?:\/\//, ''))}/play</b></p>
    <p class="joincode">${esc(h.code)}</p>
    <div id="lclock" class="clock"></div>
  </aside>
  <section class="liveboard"><h2>Leaderboard</h2><ol id="board" class="board"></ol></section>
  <section class="livefeed"><h2>Just cracked</h2><ul id="feed" class="feed"></ul></section>
</main>`,
    scripts: ['common.js', 'live.js'],
  });
}

export function admin(h, baseUrl) {
  return layout({
    title: `Edit · ${h.title}`,
    bodyClass: 'admin',
    data: { code: h.code, key: h.adminKey, baseUrl },
    body: `
<header class="topbar">${brand}<nav><a href="/play/${esc(h.code)}" target="_blank">Player view ↗</a><a href="/live/${esc(h.code)}" target="_blank">Live screen ↗</a><a href="/poster/${esc(h.code)}" target="_blank">Poster ↗</a></nav></header>
<main id="app" class="adminwrap"><p class="muted">Loading…</p></main>`,
    scripts: ['common.js', 'admin.js'],
  });
}

export function poster(h, baseUrl) {
  return layout({
    title: `Poster · ${h.title}`,
    bodyClass: 'poster',
    body: `
<main class="posterwrap">
  <p class="eyebrow">Treasure hunt</p>
  <h1>${esc(h.title)}</h1>
  ${h.theme ? `<p class="lede">${esc(h.theme)}</p>` : ''}
  <img class="qr" src="/qr/${esc(h.code)}.svg" alt="QR code">
  <p>Scan, or open <b>${esc(baseUrl.replace(/^https?:\/\//, ''))}/play</b> and enter</p>
  <p class="joincode">${esc(h.code)}</p>
  <p class="muted">Form a team · pick a name · solve the clues before time runs out</p>
  <button class="btn noprint" onclick="print()">Print poster</button>
</main>`,
  });
}

export const notFound = (code) => layout({
  title: 'Hunt not found',
  body: `<header class="topbar">${brand}</header><main class="card narrow"><h2>No hunt called “${esc(code)}”</h2><p>Check the join code with your organiser.</p><form class="joinbox" action="/join"><div><input name="code" placeholder="Join code" maxlength="8"><button>Join →</button></div></form></main>`,
});
export const forbidden = () => layout({
  title: 'Organiser link needed',
  body: `<header class="topbar">${brand}</header><main class="card narrow"><h2>This page needs the organiser link</h2><p>Ask Claude for the hunt's organiser link. It includes the private key.</p></main>`,
});
