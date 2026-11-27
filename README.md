# HuntForge

**Your Claude writes the treasure hunt. HuntForge runs it live.**

Organisers of college fests, team offsites, classrooms and cafés ask Claude for a hunt ("40 minutes, around our campus, 30 freshers, funny tone"). Claude writes the story, riddles, answers and hints, and saves them to HuntForge over MCP. HuntForge does everything Claude can't do once the chat ends: it hosts the game behind a join code, lets teams play on their phones, checks answers (forgiving typos), sells hints for points, runs the clock, and shows a live leaderboard on the big screen. Afterwards Claude can pull the results back to announce winners and write a recap.

**No AI inside.** No OpenAI, Anthropic or other AI keys anywhere in the code. All the writing is done by the customer's own Claude plan.

## Links

| What | Where |
|---|---|
| Live app | `https://<your-app>.onrender.com` |
| MCP URL (paste into Claude) | `https://<your-app>.onrender.com/mcp` |
| Demo hunt (play) | `https://<your-app>.onrender.com/play/DEMO42` |
| Demo live screen | `https://<your-app>.onrender.com/live/DEMO42` |
| Demo organiser editor | `https://<your-app>.onrender.com/admin/DEMO42?key=demo-organiser` |

No login is needed. Each hunt has a private organiser link (it contains the hunt's key), which Claude returns when it creates the hunt.

## Connect it to Claude

1. In Claude, open **Settings → Connectors → Add custom connector**.
2. Name: `HuntForge`. URL: `https://<your-app>.onrender.com/mcp`. Save (no auth needed).
3. Start a new chat, make sure HuntForge is turned on in the tools menu, and try:
   > Create a 30-minute treasure hunt for a 20-person team offsite at a beach resort in Goa. 6 clues, funny tone, answers people can find around the resort.
4. Open the **organiser link** Claude gives you. Edit any clue, press **Start**, and join from your phone with the join code.
5. Later, in the same chat: *"How did my hunt go? Which clue was hardest? Write a recap for our Slack."*

## MCP tools

| Tool | What it does |
|---|---|
| `create_hunt` | Saves a hunt Claude has written (title, intro, finale, timer, hint cost, clues). Returns join code, organiser link, player link, live-screen link. |
| `get_hunt` | Reads the full hunt (with answers and clue ids) so Claude can edit it. |
| `update_hunt` | Changes any field. Clue ids are kept, so teams don't lose progress even during a live hunt. |
| `set_hunt_status` | `live` (starts the timer), `ended`, or `draft`. |
| `get_hunt_results` | Leaderboard plus per-clue analytics: teams reached/solved, hints used, most common wrong guesses. |

## The app

- `/admin/:code?key=…`: organiser editor. Edit title, intro, timer, hint cost and every clue; add, delete and reorder clues; start or end the hunt; see teams and a per-clue "heatmap" (solve rate plus wrong guesses) update live. Edits made by Claude show up here on their own.
- `/play/:code`: player view (mobile). Join with a team name, then clue → answer → next clue. Hints cost a percentage of the clue's points, and the finale screen shows the team's rank.
- `/live/:code`: projector view with QR code, join code, countdown, leaderboard and a "just cracked" feed.
- `/poster/:code`: printable join poster with a QR code.

Answer checking is plain code: it normalises case, punctuation and articles, accepts listed variants, and allows 1–2 letter typos on longer words. Numbers must match exactly. Answers are never sent to players' phones.

## Run locally

```bash
npm install
npm start            # http://localhost:3000, stores data in data/db.json
```
Set `DATABASE_URL` to use Postgres instead (tables are created automatically).

## Deploy (Render, free)

1. Push this folder to a GitLab or GitHub repo.
2. On render.com: **New → Blueprint**, pick the repo. `render.yaml` creates the web service and a free Postgres database.
3. Wait for the deploy, then open `https://<your-app>.onrender.com/healthz`. It should show `"store":"postgres"`.

Note: free Render services sleep after 15 minutes idle, and the first request takes about 50 seconds to wake them. Open the site a minute before demoing or connecting Claude.

## Stack

Node 22, Express, `@modelcontextprotocol/sdk` (Streamable HTTP, stateless), Postgres (`pg`), `qrcode`. No front-end build step: plain HTML, CSS and JS.
