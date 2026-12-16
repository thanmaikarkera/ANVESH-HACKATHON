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
npm run validate          # factor validation fixture -> docs/VALIDATION_REPORT.md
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

## Google Sign-In setup (Google Cloud)
1. In Google Cloud Console, open **APIs & Services**, then **OAuth consent screen**. Choose External, fill in the app name and support email, and add your test users while the app is in Testing.
2. Go to **Credentials**, then **Create credentials**, then **OAuth client ID**, and pick **Web application**.
   - Authorized JavaScript origins: `http://localhost`, `http://localhost:5173` (Google requires both for local testing), plus any real origin later.
   - Redirect URIs are not needed for the JavaScript callback flow.
3. Copy the Client ID into `backend/.env` as `GOOGLE_CLIENT_ID`. The frontend reads it from `GET /api/auth/config`, so it is never hard-coded.
4. Frontend: load `https://accounts.google.com/gsi/client`, call `google.accounts.id.initialize({ client_id, callback })`, then in `callback(resp)` POST `{ credential: resp.credential }` to `/api/auth/google` with `credentials: "include"`.
5. Store the returned `csrfToken` and send it as `X-CSRF-Token` on every POST, PATCH or DELETE.

The server verifies each ID token with `google-auth-library` (signature, audience, issuer, expiry) and identifies users by Google's stable `sub`.
