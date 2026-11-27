// The MCP "plug". Claude (on the customer's own plan) does all the creative writing;
// these tools only save, update and report. No AI calls happen in this file or anywhere else.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { newHunt, applyHuntPatch, leaderboard, clueStats, effectiveStatus, endsAt } from './game.js';

const INSTRUCTIONS = `HuntForge turns your writing into a live treasure hunt that teams play on their phones.
You (Claude) write the hunt: a theme, an intro, and 5-10 clues. HuntForge hosts it, checks answers, sells hints for points, runs the timer and shows a live leaderboard.
Good clues: each riddle has ONE clear answer of 1-3 words; it fits the organiser's real venue when they give one (clues can send teams to a place where the answer is written, e.g. "count the steps", "the name on the plaque"); list spelling variants in accepted_answers; give 2-3 hints that get progressively more direct.
After creating, always give the user the organiser link (to review/edit and press Start) and the player join code.
The organiser key is a password for that hunt: keep it in this chat to make later edits, and only show it inside the organiser link.`;

const clueSchema = z.object({
  id: z.string().optional().describe('Existing clue id. Pass it when editing so team progress on that clue is kept. Omit for new clues.'),
  title: z.string().describe('Short clue name shown on the leaderboard feed, e.g. "The Silent Library"'),
  riddle: z.string().describe('The clue text players read. Can be several lines.'),
  answer: z.string().describe('The canonical answer, 1-3 words.'),
  accepted_answers: z.array(z.string()).optional().describe('Other spellings/forms that should also count, e.g. ["7", "seven"]'),
  hints: z.array(z.string()).max(3).optional().describe('Up to 3 hints, from gentle to nearly giving it away. Each one costs points.'),
  points: z.number().int().min(0).max(1000).optional().describe('Points for solving. Default 100. Make harder clues worth more.'),
  location_note: z.string().optional().describe('Optional: where teams should physically go, e.g. "Main block, 2nd floor".'),
});

const toPatch = (a) => ({
  title: a.title, theme: a.theme, intro: a.intro, finaleMessage: a.finale_message, location: a.location,
  durationMinutes: a.duration_minutes, hintPenaltyPercent: a.hint_penalty_percent,
  clues: a.clues?.map((c) => ({ ...c, acceptedAnswers: c.accepted_answers, locationNote: c.location_note })),
});
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

const text = (t) => ({ content: [{ type: 'text', text: t }] });
const fail = (t) => ({ content: [{ type: 'text', text: t }], isError: true });

function links(baseUrl, h) {
  return {
    organiser_link: `${baseUrl}/admin/${h.code}?key=${h.adminKey}`,
    player_link: `${baseUrl}/play/${h.code}`,
    live_screen_link: `${baseUrl}/live/${h.code}`,
    join_code: h.code,
  };
}

export function buildMcpServer({ store, baseUrl }) {
  const server = new McpServer({ name: 'huntforge', version: '1.0.0' }, { instructions: INSTRUCTIONS });

  async function authed(code, key) {
    const h = await store.getHunt(String(code || '').toUpperCase().trim());
    if (!h) return { error: `No hunt with join code "${code}".` };
    if (h.adminKey !== key) return { error: 'Wrong organiser key for this hunt.' };
    return { hunt: h };
  }

  server.registerTool('create_hunt', {
    title: 'Create a treasure hunt',
    description: 'Save a treasure hunt you have written into HuntForge. It is created as a draft that the organiser reviews, edits and starts from the organiser link. Write all clues yourself before calling.',
    inputSchema: {
      title: z.string().describe('Hunt name, e.g. "Freshers Quest 2026"'),
      theme: z.string().optional().describe('One line on the theme/story'),
      location: z.string().optional().describe('Venue, e.g. "Amritapuri campus" or "Online"'),
      intro: z.string().describe('Story/briefing shown to teams before clue 1, including any rules'),
      finale_message: z.string().optional().describe('Shown to a team when they solve the last clue'),
      duration_minutes: z.number().int().min(5).max(600).optional().describe('Time limit once started. Default 45.'),
      hint_penalty_percent: z.number().int().min(0).max(100).optional().describe('Percent of a clue\'s points lost per hint. Default 25.'),
      clues: z.array(clueSchema).min(1).max(30),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (args) => {
    const h = newHunt(strip(toPatch(args)));
    await store.saveHunt(h);
    return text(JSON.stringify({
      created: true, status: 'draft', title: h.title, clues: h.clues.length,
      ...links(baseUrl, h), organiser_key: h.adminKey,
      next_step: 'Give the user the organiser_link to review, edit and press Start. Players join at player_link with the join_code. Put live_screen_link on a projector.',
    }, null, 2));
  });

  server.registerTool('get_hunt', {
    title: 'Read a hunt',
    description: 'Fetch a hunt in full (including answers and clue ids) so you can review or edit it. Needs the organiser key.',
    inputSchema: { join_code: z.string(), organiser_key: z.string() },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ join_code, organiser_key }) => {
    const { hunt, error } = await authed(join_code, organiser_key);
    if (error) return fail(error);
    const { adminKey, ...rest } = hunt;
    return text(JSON.stringify({ ...rest, status: effectiveStatus(hunt), endsAt: endsAt(hunt), ...links(baseUrl, hunt) }, null, 2));
  });

  server.registerTool('update_hunt', {
    title: 'Edit a hunt',
    description: 'Change a hunt. Only the fields you pass are changed. To change clues, pass the FULL new clue list (call get_hunt first and keep each existing clue\'s id). Safe to use during a live hunt.',
    inputSchema: {
      join_code: z.string(), organiser_key: z.string(),
      title: z.string().optional(), theme: z.string().optional(), location: z.string().optional(),
      intro: z.string().optional(), finale_message: z.string().optional(),
      duration_minutes: z.number().int().min(5).max(600).optional(),
      hint_penalty_percent: z.number().int().min(0).max(100).optional(),
      clues: z.array(clueSchema).min(1).max(30).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ join_code, organiser_key, ...rest }) => {
    const { hunt, error } = await authed(join_code, organiser_key);
    if (error) return fail(error);
    const updated = applyHuntPatch(hunt, strip(toPatch(rest)));
    await store.saveHunt(updated);
    return text(JSON.stringify({ updated: true, clues: updated.clues.length, ...links(baseUrl, updated) }, null, 2));
  });

  server.registerTool('set_hunt_status', {
    title: 'Start or end a hunt',
    description: 'Start the hunt (status "live", the timer begins), end it ("ended"), or move it back to "draft".',
    inputSchema: { join_code: z.string(), organiser_key: z.string(), status: z.enum(['live', 'ended', 'draft']) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ join_code, organiser_key, status }) => {
    const { hunt, error } = await authed(join_code, organiser_key);
    if (error) return fail(error);
    const updated = setStatus(hunt, status);
    await store.saveHunt(updated);
    return text(JSON.stringify({ status: effectiveStatus(updated), endsAt: endsAt(updated), ...links(baseUrl, updated) }, null, 2));
  });

  server.registerTool('get_hunt_results', {
    title: 'Get results and clue analytics',
    description: 'Live leaderboard plus per-clue stats (how many teams solved each clue, hints used, most common wrong guesses). Use it to announce winners, write a recap, or improve clues that were too hard.',
    inputSchema: { join_code: z.string(), organiser_key: z.string() },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ join_code, organiser_key }) => {
    const { hunt, error } = await authed(join_code, organiser_key);
    if (error) return fail(error);
    const teams = await store.getTeams(hunt.code);
    return text(JSON.stringify({
      title: hunt.title, status: effectiveStatus(hunt), startedAt: hunt.startedAt, endsAt: endsAt(hunt),
      teams: teams.length, leaderboard: leaderboard(hunt, teams), clues: clueStats(hunt, teams),
    }, null, 2));
  });

  return server;
}

export function setStatus(hunt, status) {
  const h = structuredClone(hunt);
  const now = new Date().toISOString();
  if (status === 'live') {
    if (effectiveStatus(h) !== 'live') { h.startedAt = now; h.endedAt = null; }
    h.status = 'live';
  } else if (status === 'ended') {
    h.status = 'ended'; h.endedAt = now;
  } else {
    h.status = 'draft'; h.startedAt = null; h.endedAt = null;
  }
  h.updatedAt = now;
  return h;
}
