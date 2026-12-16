# ANVESH backend

Express 5 + SQLite (Node's built-in `node:sqlite`, so there is nothing native to compile). Implements `shared/api-contract.md` v0.1.

## Requirements
- Node.js **22.13 or newer** (`node:sqlite` with no flag). Check with `node -v`.

## Run
```bash
cd backend
npm install
cp .env.example .env      # optional: add GROQ_API_KEY or GEMINI_API_KEY
npm start                 # http://localhost:3001
npm test                  # node:test suite
```
The database is created at `backend/data/anvesh.db`. Git ignores it. Set `DB_PATH` to move it.

## Frontend integration
Point the Vite dev proxy at the backend:
```js
// vite.config.js
server: { proxy: { '/api': 'http://localhost:3001' } }
```

## Notes
- Profiles are **local demo profiles, not authentication**.
- Emitted, avoided and removed totals are always separate. Avoided emissions are estimated savings against a stated baseline, never removals.
- Each factor has `status: "documented" | "illustrative"`, `source`, `sourceUrl`, `geography`, `year` and `assumptions`.
- AI gets aggregate totals and the city only, never the name. Its output is validated. A missing key, timeout, 429, network error or bad output falls back to deterministic tips (`mode: "fallback"`, plus `fallbackReason`).
