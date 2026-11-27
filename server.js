import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createStore } from './store.js';
import { buildMcpServer, setStatus } from './mcp.js';
import {
  newHunt, applyHuntPatch, newTeam, currentClue, isCorrect, clueValue, playerView,
  leaderboard, recentSolves, clueStats, effectiveStatus, endsAt,
} from './game.js';
import * as views from './views.js';
import { DEMO_HUNT } from './demo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const store = await createStore();
const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
const STATIC = new Set(['style.css', 'common.js', 'play.js', 'live.js', 'admin.js']);
app.get('/static/:file', (req, res, next) => (STATIC.has(req.params.file) ? res.set('Cache-Control', 'public, max-age=3600').sendFile(path.join(__dirname, req.params.file)) : next()));

const baseUrlOf = (req) =>
  (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const codeOf = (req) => String(req.params.code || '').toUpperCase();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- seed a demo hunt so evaluators can try it without Claude ----------
const DEMO_KEY = process.env.DEMO_ADMIN_KEY || 'demo-organiser';
async function keepDemoLive() {
  const demo = await store.getHunt('DEMO42');
  if (!demo) {
    await store.saveHunt(setStatus(newHunt({ ...DEMO_HUNT, code: 'DEMO42', adminKey: DEMO_KEY, createdVia: 'seed', durationMinutes: 600 }), 'live'));
  } else if (effectiveStatus(demo) !== 'live' || new Date(endsAt(demo)).getTime() - Date.now() < 2 * 3600e3) {
    await store.saveHunt(setStatus({ ...demo, status: 'ended' }, 'live')); // restart the clock, keep any edits
  }
}
await keepDemoLive();
setInterval(() => keepDemoLive().catch(console.error), 15 * 60e3);

// ---------- MCP endpoint (stateless Streamable HTTP) ----------
app.post('/mcp', wrap(async (req, res) => {
  const server = buildMcpServer({ store, baseUrl: baseUrlOf(req) });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}));
const mcpNotAllowed = (req, res) =>
  res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed. Use POST.' }, id: null });
app.get('/mcp', mcpNotAllowed);
app.delete('/mcp', mcpNotAllowed);

// ---------- pages ----------
app.get('/', wrap(async (req, res) => res.send(views.home({ baseUrl: baseUrlOf(req), demoKey: DEMO_KEY }))));
app.get('/play/:code', wrap(async (req, res) => {
  const h = await store.getHunt(codeOf(req));
  if (!h) return res.status(404).send(views.notFound(codeOf(req)));
  res.send(views.play(h));
}));
app.get('/live/:code', wrap(async (req, res) => {
  const h = await store.getHunt(codeOf(req));
  if (!h) return res.status(404).send(views.notFound(codeOf(req)));
  res.send(views.live(h, baseUrlOf(req)));
}));
app.get('/admin/:code', wrap(async (req, res) => {
  const h = await store.getHunt(codeOf(req));
  if (!h) return res.status(404).send(views.notFound(codeOf(req)));
  if (req.query.key !== h.adminKey) return res.status(403).send(views.forbidden());
  res.send(views.admin(h, baseUrlOf(req)));
}));
app.get('/poster/:code', wrap(async (req, res) => {
  const h = await store.getHunt(codeOf(req));
  if (!h) return res.status(404).send(views.notFound(codeOf(req)));
  res.send(views.poster(h, baseUrlOf(req)));
}));
app.get('/join', (req, res) => res.redirect(`/play/${String(req.query.code || '').toUpperCase().trim()}`));
app.get('/qr/:code.svg', wrap(async (req, res) => {
  const svg = await QRCode.toString(`${baseUrlOf(req)}/play/${codeOf(req)}`, { type: 'svg', margin: 1, color: { dark: '#1b1a17', light: '#0000' } });
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(svg);
}));
app.get('/healthz', (req, res) => res.json({ ok: true, store: store.kind }));

// ---------- player API ----------
async function loadPlayer(req, res) {
  const hunt = await store.getHunt(codeOf(req));
  if (!hunt) { res.status(404).json({ error: 'Hunt not found' }); return {}; }
  const team = await store.getTeam(String(req.get('x-team-id') || ''));
  if (!team || team.huntCode !== hunt.code || team.token !== req.get('x-team-token')) {
    res.status(401).json({ error: 'not_joined' }); return {};
  }
  return { hunt, team };
}
const stateFor = async (hunt, team) => playerView(hunt, team, await store.getTeams(hunt.code));

app.get('/api/hunts/:code', wrap(async (req, res) => {
  const h = await store.getHunt(codeOf(req));
  if (!h) return res.status(404).json({ error: 'Hunt not found' });
  res.json({ code: h.code, title: h.title, intro: h.intro, status: effectiveStatus(h), endsAt: endsAt(h), totalClues: h.clues.length });
}));

app.post('/api/hunts/:code/join', wrap(async (req, res) => {
  const hunt = await store.getHunt(codeOf(req));
  if (!hunt) return res.status(404).json({ error: 'Hunt not found' });
  if (effectiveStatus(hunt) === 'ended') return res.status(400).json({ error: 'This hunt has ended.' });
  const name = String(req.body?.name || '').trim().slice(0, 40);
  if (name.length < 2) return res.status(400).json({ error: 'Pick a team name (2+ characters).' });
  const teams = await store.getTeams(hunt.code);
  if (teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) return res.status(409).json({ error: 'That team name is taken.' });
  if (teams.length >= 300) return res.status(400).json({ error: 'This hunt is full.' });
  const team = newTeam(hunt.code, name);
  await store.saveTeam(team);
  res.json({ teamId: team.id, token: team.token, state: await stateFor(hunt, team) });
}));

app.get('/api/play/:code/state', wrap(async (req, res) => {
  const { hunt, team } = await loadPlayer(req, res);
  if (hunt) res.json(await stateFor(hunt, team));
}));

app.post('/api/play/:code/answer', wrap(async (req, res) => {
  const { hunt, team } = await loadPlayer(req, res);
  if (!hunt) return;
  if (effectiveStatus(hunt) !== 'live') return res.status(400).json({ error: 'The hunt is not running right now.' });
  const clue = currentClue(hunt, team);
  if (!clue) return res.json({ correct: false, state: await stateFor(hunt, team) });
  const now = Date.now();
  if (now - team.lastGuessAt < 2000) return res.status(429).json({ error: 'Slow down: one guess every 2 seconds.' });
  team.lastGuessAt = now;
  const guess = String(req.body?.answer || '').slice(0, 200);
  const correct = isCorrect(guess, clue);
  if (correct) {
    const used = team.hintsUsed[clue.id] || 0;
    team.solved.push({ clueId: clue.id, points: clueValue(hunt, clue, used), hintsUsed: used, at: new Date().toISOString() });
    if (!currentClue(hunt, team)) team.finishedAt = new Date().toISOString();
  } else if (guess.trim()) {
    team.wrongCount++;
    team.wrong[clue.id] = [...(team.wrong[clue.id] || []), guess.trim().slice(0, 60)].slice(-5);
  }
  await store.saveTeam(team);
  res.json({ correct, state: await stateFor(hunt, team) });
}));

app.post('/api/play/:code/hint', wrap(async (req, res) => {
  const { hunt, team } = await loadPlayer(req, res);
  if (!hunt) return;
  if (effectiveStatus(hunt) !== 'live') return res.status(400).json({ error: 'The hunt is not running right now.' });
  const clue = currentClue(hunt, team);
  if (clue) {
    const used = team.hintsUsed[clue.id] || 0;
    if (used < clue.hints.length) { team.hintsUsed[clue.id] = used + 1; await store.saveTeam(team); }
  }
  res.json(await stateFor(hunt, team));
}));

app.get('/api/hunts/:code/leaderboard', wrap(async (req, res) => {
  const hunt = await store.getHunt(codeOf(req));
  if (!hunt) return res.status(404).json({ error: 'Hunt not found' });
  const teams = await store.getTeams(hunt.code);
  res.json({
    title: hunt.title, status: effectiveStatus(hunt), endsAt: endsAt(hunt), totalClues: hunt.clues.length,
    leaderboard: leaderboard(hunt, teams), recent: recentSolves(hunt, teams),
  });
}));

// ---------- organiser API ----------
async function loadAdmin(req, res) {
  const hunt = await store.getHunt(codeOf(req));
  if (!hunt) { res.status(404).json({ error: 'Hunt not found' }); return null; }
  if (req.get('x-admin-key') !== hunt.adminKey) { res.status(403).json({ error: 'Wrong organiser key' }); return null; }
  return hunt;
}
const adminPayload = async (hunt) => {
  const teams = await store.getTeams(hunt.code);
  const { adminKey, ...h } = hunt;
  return { hunt: { ...h, status: effectiveStatus(hunt), endsAt: endsAt(hunt) }, leaderboard: leaderboard(hunt, teams), stats: clueStats(hunt, teams) };
};

app.get('/api/admin/:code', wrap(async (req, res) => {
  const hunt = await loadAdmin(req, res);
  if (hunt) res.json(await adminPayload(hunt));
}));
app.put('/api/admin/:code', wrap(async (req, res) => {
  const hunt = await loadAdmin(req, res);
  if (!hunt) return;
  const b = req.body || {};
  if (Array.isArray(b.clues) && b.clues.length === 0) return res.status(400).json({ error: 'A hunt needs at least one clue.' });
  const updated = applyHuntPatch(hunt, {
    title: b.title, theme: b.theme, intro: b.intro, finaleMessage: b.finaleMessage, location: b.location,
    durationMinutes: b.durationMinutes, hintPenaltyPercent: b.hintPenaltyPercent, clues: b.clues,
  });
  updated.lastEditedBy = 'organiser';
  await store.saveHunt(updated);
  res.json(await adminPayload(updated));
}));
app.post('/api/admin/:code/status', wrap(async (req, res) => {
  const hunt = await loadAdmin(req, res);
  if (!hunt) return;
  const s = req.body?.status;
  if (!['live', 'ended', 'draft'].includes(s)) return res.status(400).json({ error: 'Bad status' });
  const updated = setStatus(hunt, s);
  await store.saveHunt(updated);
  res.json(await adminPayload(updated));
}));
app.post('/api/admin/:code/reset', wrap(async (req, res) => {
  const hunt = await loadAdmin(req, res);
  if (!hunt) return;
  await store.deleteTeams(hunt.code);
  res.json(await adminPayload(hunt));
}));

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Something went wrong' });
});

app.listen(PORT, () => console.log(`HuntForge on :${PORT} (store: ${store.kind})`));
