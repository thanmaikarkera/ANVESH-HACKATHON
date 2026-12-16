# Backend status (Claude Code, branch `feat/backend`)

_Last updated: 2026-12-16 (UTC). Project: Carbon Compass (team NEXORA)._

## Current checkpoint
**HC-02: Phase 2 backend.** Authoritative factor catalog, validation, Carbon Time Machine, Decision Engine, actions, receipts and Wallet, Google Sign-In with sessions, and recommendations tied to calculated impacts. Tested locally. Not yet integrated with the frontend.

The previous checkpoint (HC-01, commit `ad2d724`) passed 21 of 21 tests. Those tests were re-run before any change and passed again (21 of 21).

## What's new
| Area | Status | Where |
|---|---|---|
| Versioned factor catalog (47 records, 8 sources, provenance on every record) | done | `backend/catalog/`, `src/factors.js`, docs/DATA_SOURCES.md |
| Factor snapshot stored with every activity and receipt | done | `src/calc.js`, `src/db.js` |
| Unit normalization (km/m/mi, kWh/Wh/MWh, kg/g/t) | done | `src/units.js` |
| Validation fixture (15 cases) and report | done, 15 of 15 pass | `backend/validation/`, docs/VALIDATION_REPORT.md |
| Carbon Time Machine | done | `src/scenario.js`, `POST /api/v2/scenarios/simulate` |
| Decision Engine (transport) | done | `src/decision.js`, `POST /api/v2/decisions/transport` |
| Planned actions, atomic confirmation, receipts, Wallet, printable receipt | done | `src/actions.js`, `/api/v2/actions`, `/api/v2/receipts`, `/api/v2/wallet` |
| Google Sign-In, HttpOnly sessions, CSRF, logout, ownership checks, guest mode | done | `src/auth.js`, `/api/auth/*` |
| Safe DB migration from the HC-01 schema | done, tested | `src/db.js` (`schema_migrations`) |
| Recommendations: deterministic candidates; AI may only pick and reword them | done | `src/recommendations/` |
| Email OTP | **not done** (optional; needs an email provider) | - |
| Carbon Sentinel (hardware) | **not started**: hardware availability not confirmed | - |
| Collective Impact Network | **not started** (stretch) | future feature |

API details and exact JSON examples: **`shared/api-contract-v0.2.proposed.md`** (new file; `shared/api-contract.md` v0.1 is untouched and still works).

## Key factor changes (v1 to v2)
| Factor | v1 (HC-01) | v2 now | Source |
|---|---|---|---|
| electricity_kwh | 0.727 (CEA FY23-24) | **0.675** kg CO2/kWh | CEA v22.0, FY2025-26 |
| car_petrol_km | 0.16272 (UK) | **0.140** per vehicle-km | India GHG Program 2015 (hatchback <1400cc) |
| car_diesel_km | 0.17304 (UK) | **0.126** | India GHG Program 2015 |
| motorbike_km | 0.11367 (UK) | **0.0319** | India GHG Program 2015 (<125cc) |
| bus_km | 0.10385 (UK) | **0.015161** per passenger-km | India GHG Program 2015 (intracity) |
| rail_km | 0.03546 (UK) | **0.007976** per passenger-km | India GHG Program 2015 (suburban) |
| meals | rough guesses | ingredient-based recipes (Poore & Nemecek) | recipe quantities are illustrative |
New factors: car_cng_km, scooter_km, auto_rickshaw_cng_km, rail_long_distance_km, walk_cycle_km, 15 `food_*_kg` ingredients, and avoided_rail_vs_car_km and avoided_bus_vs_motorbike_km.
**Old records keep their stored values.** v1 versions remain in the catalog.

## Tests actually run (2026-12-16, Node 22.23.5, Linux)
- `npm test`: **41 of 41 pass.** This includes the 21 earlier tests (expected values updated for the v2 factors) and 20 new ones.
  - Catalog provenance fields, superseded versions, derived recomputation, datasets and validation endpoints.
  - Snapshots, unit conversion, idempotent activity creation.
  - Time Machine: series maths, increases shown as increases, mixed-basis and proxy warnings, input validation, read-only (summary unchanged).
  - Decision Engine: exclusion reasons, emissions, time, cost and balanced ranking, ties, missing values, no feasible option.
  - Actions and receipts: planned actions stay out of totals, confirmation is atomic, repeat and 3 concurrent confirms produce one receipt, increase receipts, cancel, sensor evidence rejected, linking an existing activity, linked-activity delete blocked, printable HTML, Wallet totals.
  - Auth: **real google-auth-library verification** against a locally generated RSA key (only the Google public-key fetch is stubbed). Covers new and returning users, expired, wrong-audience, wrong-issuer and wrong-signature tokens, missing config (503), the CSRF requirement, cross-user isolation (403 or 404), guest isolation, logout and replay, session expiry, and migration from an HC-01 database.
  - Full demo flow: sign in, log, simulate, compare, plan, confirm, receipt, dashboard.
- `npm run validate`: **15 of 15 arithmetic cases pass.** All 15 food factors match the downloaded CSV.
- Manual smoke test on a real server: guest session, CSRF rejection without the header, plan an action, **restart the server**, confirm the action, receipt created, summary 1.862 emitted, 1.498 avoided, 0 removed.

## Not verified / limitations
- **No live Google sign-in has run.** There is no Google Client ID here, and the test uses a local signing key. To try it for real: set `GOOGLE_CLIENT_ID` (see backend/README.md) and sign in from the frontend.
- **No live Groq or Gemini call has run** (no keys here, and api.groq.com is blocked). The AI path is tested with mocked responses only.
- **DESNZ 2026 was not retrieved** (the host is blocked). Metro and domestic flight use DESNZ 2025 secondary values as labelled UK proxies.
- CEA and India GHG Program values come from automated PDF text extraction. A person still needs to cross-check them.
- India GHG Program transport factors date from 2015 (2011-15 data). Rail was computed with a 0.82 grid factor, so it's likely high today.
- CO2-only (India) and CO2e (food, proxies) factors are mixed in totals. Responses flag this with `gasBasisNote` and `warnings`.
- Not yet run on Windows or the team laptop. Requires Node 22.13 or newer.

## Instructions for ChatGPT integration
1. Use `fetch(url, { credentials: 'include' })` through the Vite proxy (`/api` to `http://localhost:3001`).
2. On load, call `GET /api/auth/config` and `GET /api/auth/me`. If anonymous, show Google Sign-In (if `googleEnabled`) and "Continue as guest" (`POST /api/auth/guest`).
3. After sign-in, if `needsOnboarding` is true, show the name and city form and send it to `POST /api/auth/onboarding`.
4. Keep `csrfToken`. Send `X-CSRF-Token` on every POST, PATCH or DELETE. Don't send `profileId` while you have a session.
5. Data & Evidence page: `GET /api/v2/datasets`, `GET /api/v2/factors?includeSuperseded=true` and `GET /api/v2/validation`.
6. Time Machine: `POST /api/v2/scenarios/simulate` (chart `series`, show `difference.type`, `warnings`, `limitations`).
7. Decision Engine: `POST /api/v2/decisions/transport` (show `ranked`, `excluded` with reasons, `method`, `disclaimer`).
8. Wallet: `POST /api/v2/actions`, then `POST /api/v2/actions/:id/confirm` (send a `clientRequestId` when planning). Then `GET /api/v2/receipts`, `/api/v2/receipts/:id?format=html` (print) and `/api/v2/wallet`.
9. Label `source: "ai"` vs `"rule"` on recommendations. `estimatedImpactKg` is always server-calculated.

## Pending / next actions
- Team review and approval of contract v0.2, then frontend integration and testing.
- Live checks: Google Client ID and an AI key on the laptop.
- Data: DESNZ 2026 download, manual PDF cross-check, an India metro factor, a cited LPG factor.
- Optional: email OTP (needs a provider), Carbon Sentinel once hardware is confirmed, Collective Impact (stretch).

## Known issues
- `node:sqlite` is experimental on Node 22 (the warning is suppressed in npm scripts).
- Summary defaults to the last 7 days ending today in UTC.
- Guest profiles and expired sessions are not purged automatically yet.

## Commits
See `git log origin/main..feat/backend`. Baseline: `5ddde2e` (main). HC-01: `0e3b479`, `ad2d724`.
