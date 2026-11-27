// Pure game logic. Deterministic: no AI anywhere. Claude writes the hunt; this code runs it.
import crypto from 'node:crypto';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no O/0/I/1 confusion on posters

export function randomCode(len = 6) {
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}
export const randomKey = () => crypto.randomBytes(12).toString('base64url');
export const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

// ---------- answer matching ----------
export function normalize(s) {
  return String(s ?? '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/\s+/g, '');
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** True if the guess matches the answer or any accepted variant, forgiving small typos. */
export function isCorrect(guess, clue) {
  const g = normalize(guess);
  if (!g) return false;
  const targets = [clue.answer, ...(clue.acceptedAnswers || [])].map(normalize).filter(Boolean);
  return targets.some((t) => {
    if (t === g) return true;
    if (/^\d+$/.test(t)) return false; // numbers must be exact
    const allowed = t.length >= 10 ? 2 : t.length >= 5 ? 1 : 0;
    return allowed > 0 && levenshtein(t, g) <= allowed;
  });
}

// ---------- hunt shape ----------
const clamp = (n, lo, hi, d) => (Number.isFinite(+n) ? Math.min(hi, Math.max(lo, Math.round(+n))) : d);
const str = (v, max = 2000) => String(v ?? '').trim().slice(0, max);
const strList = (v, maxItems, maxLen = 200) =>
  (Array.isArray(v) ? v : String(v ?? '').split(/\n|,/)).map((x) => str(x, maxLen)).filter(Boolean).slice(0, maxItems);

export function cleanClue(c, existingIds = new Set()) {
  const id = c.id && existingIds.has(c.id) ? c.id : newId('c');
  return {
    id,
    title: str(c.title, 120) || 'Untitled clue',
    riddle: str(c.riddle, 2000),
    answer: str(c.answer, 200),
    acceptedAnswers: strList(c.acceptedAnswers ?? c.accepted_answers, 15),
    hints: strList(c.hints, 3, 500),
    points: clamp(c.points, 0, 1000, 100),
    locationNote: str(c.locationNote ?? c.location_note, 300),
  };
}

/** Applies a partial update (from Claude or the editor) to a hunt. Keeps clue ids so team progress survives edits. */
export function applyHuntPatch(hunt, patch) {
  const h = structuredClone(hunt);
  if (patch.title !== undefined) h.title = str(patch.title, 120) || h.title;
  if (patch.theme !== undefined) h.theme = str(patch.theme, 300);
  if (patch.intro !== undefined) h.intro = str(patch.intro, 3000);
  if (patch.finaleMessage !== undefined) h.finaleMessage = str(patch.finaleMessage, 2000);
  if (patch.location !== undefined) h.location = str(patch.location, 200);
  if (patch.durationMinutes !== undefined) h.durationMinutes = clamp(patch.durationMinutes, 5, 600, 45);
  if (patch.hintPenaltyPercent !== undefined) h.hintPenaltyPercent = clamp(patch.hintPenaltyPercent, 0, 100, 25);
  if (patch.clues !== undefined) {
    const ids = new Set(h.clues.map((c) => c.id));
    h.clues = patch.clues.slice(0, 30).map((c) => cleanClue(c, ids));
    // de-duplicate ids if the same id was passed twice
    const seen = new Set();
    for (const c of h.clues) { if (seen.has(c.id)) c.id = newId('c'); seen.add(c.id); }
  }
  h.updatedAt = new Date().toISOString();
  return h;
}

export function newHunt(input) {
  const now = new Date().toISOString();
  const base = {
    code: input.code || randomCode(),
    adminKey: input.adminKey || randomKey(),
    title: 'Untitled hunt', theme: '', intro: '', finaleMessage: '', location: '',
    durationMinutes: 45, hintPenaltyPercent: 25,
    status: 'draft', startedAt: null, endedAt: null,
    clues: [], createdAt: now, updatedAt: now, createdVia: input.createdVia || 'claude',
  };
  return applyHuntPatch(base, input);
}

// ---------- timing ----------
export function endsAt(hunt) {
  if (!hunt.startedAt) return null;
  return new Date(new Date(hunt.startedAt).getTime() + hunt.durationMinutes * 60000).toISOString();
}
/** Effective status: a live hunt whose timer ran out counts as ended. */
export function effectiveStatus(hunt, now = Date.now()) {
  if (hunt.status === 'live' && hunt.startedAt && now > new Date(endsAt(hunt)).getTime()) return 'ended';
  return hunt.status;
}

// ---------- team progress ----------
export function newTeam(huntCode, name) {
  return {
    id: newId('t'), token: randomKey(), huntCode, name: str(name, 40),
    joinedAt: new Date().toISOString(),
    solved: [],          // [{clueId, points, hintsUsed, at}]
    hintsUsed: {},       // clueId -> number revealed
    wrong: {},           // clueId -> [last few wrong guesses]
    wrongCount: 0, lastGuessAt: 0, finishedAt: null,
  };
}

export function currentClue(hunt, team) {
  const done = new Set(team.solved.map((s) => s.clueId));
  return hunt.clues.find((c) => !done.has(c.id)) || null;
}

export function clueValue(hunt, clue, hintsUsed) {
  const penalty = Math.round(clue.points * (hunt.hintPenaltyPercent / 100) * hintsUsed);
  return Math.max(0, clue.points - penalty);
}

export function teamScore(hunt, team) {
  const live = new Set(hunt.clues.map((c) => c.id));
  return team.solved.filter((s) => live.has(s.clueId)).reduce((a, s) => a + s.points, 0);
}

export function leaderboard(hunt, teams) {
  const live = new Set(hunt.clues.map((c) => c.id));
  return teams
    .map((t) => {
      const solved = t.solved.filter((s) => live.has(s.clueId));
      const last = solved.length ? solved[solved.length - 1].at : null;
      return {
        team: t.name, score: teamScore(hunt, t), solved: solved.length, total: hunt.clues.length,
        hintsUsed: Object.values(t.hintsUsed).reduce((a, b) => a + b, 0),
        finished: solved.length === hunt.clues.length && hunt.clues.length > 0,
        lastSolvedAt: last, joinedAt: t.joinedAt,
      };
    })
    .sort((a, b) => b.score - a.score || b.solved - a.solved ||
      (a.lastSolvedAt || '9').localeCompare(b.lastSolvedAt || '9') || a.joinedAt.localeCompare(b.joinedAt))
    .map((row, i) => ({ rank: i + 1, ...row }));
}

export function recentSolves(hunt, teams, limit = 8) {
  const byId = Object.fromEntries(hunt.clues.map((c, i) => [c.id, { title: c.title, n: i + 1 }]));
  return teams
    .flatMap((t) => t.solved.filter((s) => byId[s.clueId]).map((s) => ({ team: t.name, clue: byId[s.clueId].title, clueNumber: byId[s.clueId].n, at: s.at })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

/** Per-clue analytics for the organiser / for Claude to write a recap. */
export function clueStats(hunt, teams) {
  return hunt.clues.map((c, i) => {
    const solves = teams.flatMap((t) => t.solved.filter((s) => s.clueId === c.id));
    const reached = teams.filter((t) => t.solved.some((s) => s.clueId === c.id) || currentClue(hunt, t)?.id === c.id).length;
    const wrongGuesses = teams.flatMap((t) => t.wrong[c.id] || []);
    return {
      number: i + 1, title: c.title, answer: c.answer,
      teamsReached: reached, teamsSolved: solves.length,
      hintsUsed: teams.reduce((a, t) => a + (t.hintsUsed[c.id] || 0), 0),
      commonWrongGuesses: topCounts(wrongGuesses, 5),
    };
  });
}

function topCounts(list, n) {
  const m = new Map();
  for (const x of list) { const k = x.toLowerCase(); m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([guess, count]) => ({ guess, count }));
}

/** What a player is allowed to see. Never includes answers. */
export function playerView(hunt, team, teams) {
  const status = effectiveStatus(hunt);
  const clue = currentClue(hunt, team);
  const idx = clue ? hunt.clues.findIndex((c) => c.id === clue.id) : hunt.clues.length;
  const used = clue ? team.hintsUsed[clue.id] || 0 : 0;
  const board = leaderboard(hunt, teams);
  return {
    hunt: { code: hunt.code, title: hunt.title, intro: hunt.intro, status, endsAt: endsAt(hunt), totalClues: hunt.clues.length, hintPenaltyPercent: hunt.hintPenaltyPercent },
    team: { name: team.name, score: teamScore(hunt, team), solved: idx, rank: board.find((r) => r.team === team.name)?.rank ?? null, teams: board.length },
    clue: clue && status === 'live' ? {
      number: idx + 1, title: clue.title, riddle: clue.riddle, locationNote: clue.locationNote,
      points: clue.points, worthNow: clueValue(hunt, clue, used),
      hints: clue.hints.slice(0, used), hintsLeft: clue.hints.length - used,
      nextHintCost: used < clue.hints.length ? Math.round(clue.points * hunt.hintPenaltyPercent / 100) : 0,
    } : null,
    finished: !clue && hunt.clues.length > 0,
    finaleMessage: !clue && hunt.clues.length > 0 ? hunt.finaleMessage : '',
  };
}
