// Storage: Postgres when DATABASE_URL is set (production), a JSON file otherwise (local dev).
// Everything is stored as JSON documents: one row per hunt, one row per team.
// Tables are prefixed hf_ so HuntForge can safely share a database with other apps.
import fs from 'node:fs';
import path from 'node:path';

function makeFileStore(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let db = { hunts: {}, teams: {} };
  if (fs.existsSync(file)) {
    try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* start fresh */ }
  }
  const flush = () => fs.writeFileSync(file, JSON.stringify(db));
  const clone = (x) => (x == null ? null : structuredClone(x));
  return {
    kind: 'file',
    async init() {},
    async getHunt(code) { return clone(db.hunts[code]); },
    async saveHunt(h) { db.hunts[h.code] = clone(h); flush(); },
    async listHunts(limit = 20) {
      return Object.values(db.hunts).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map(clone);
    },
    async getTeams(code) { return Object.values(db.teams).filter((t) => t.huntCode === code).map(clone); },
    async getTeam(id) { return clone(db.teams[id]); },
    async saveTeam(t) { db.teams[t.id] = clone(t); flush(); },
    async deleteTeams(code) {
      for (const [id, t] of Object.entries(db.teams)) if (t.huntCode === code) delete db.teams[id];
      flush();
    },
  };
}

async function makePgStore(url) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({
    connectionString: url,
    ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
    max: 5,
  });
  return {
    kind: 'postgres',
    async init() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS hf_hunts (code TEXT PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
        CREATE TABLE IF NOT EXISTS hf_teams (id TEXT PRIMARY KEY, hunt_code TEXT NOT NULL, data JSONB NOT NULL);
        CREATE INDEX IF NOT EXISTS hf_teams_hunt_idx ON hf_teams(hunt_code);`);
    },
    async getHunt(code) {
      const r = await pool.query('SELECT data FROM hf_hunts WHERE code=$1', [code]);
      return r.rows[0]?.data ?? null;
    },
    async saveHunt(h) {
      await pool.query(
        'INSERT INTO hf_hunts(code,data) VALUES($1,$2) ON CONFLICT(code) DO UPDATE SET data=EXCLUDED.data',
        [h.code, h]);
    },
    async listHunts(limit = 20) {
      const r = await pool.query('SELECT data FROM hf_hunts ORDER BY created_at DESC LIMIT $1', [limit]);
      return r.rows.map((x) => x.data);
    },
    async getTeams(code) {
      const r = await pool.query('SELECT data FROM hf_teams WHERE hunt_code=$1', [code]);
      return r.rows.map((x) => x.data);
    },
    async getTeam(id) {
      const r = await pool.query('SELECT data FROM hf_teams WHERE id=$1', [id]);
      return r.rows[0]?.data ?? null;
    },
    async saveTeam(t) {
      await pool.query(
        'INSERT INTO hf_teams(id,hunt_code,data) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data',
        [t.id, t.huntCode, t]);
    },
    async deleteTeams(code) { await pool.query('DELETE FROM hf_teams WHERE hunt_code=$1', [code]); },
  };
}

export async function createStore() {
  const store = process.env.DATABASE_URL
    ? await makePgStore(process.env.DATABASE_URL)
    : makeFileStore(process.env.DATA_FILE || path.resolve('data/db.json'));
  await store.init();
  return store;
}
