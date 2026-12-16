# Backend status (Claude Code, branch `feat/backend`)

_Last updated: 2026-12-16 (UTC)_

## Current checkpoint
HC-01: backend MVP implemented against `shared/api-contract.md` v0.1. Tested locally. Not yet integrated with the frontend.

## Implemented
| Contract endpoint | Status |
|---|---|
| GET /api/health | done |
| POST /api/profile, GET /api/profile/:id | done (`{name, city}` -> `{id, name, city, createdAt}`) |
| GET /api/factors | done (16 factors) |
| POST /api/activities | done; computes `kgCO2e` server-side |
| GET /api/activities?profileId&from&to | done; from/to optional |
| DELETE /api/activities/:id?profileId | done; scoped to the profile |
| GET /api/summary?profileId&from&to | done; defaults to the last 7 days ending today (UTC) |
| POST /api/recommendations | done; `mode: "ai" \| "fallback"` |

Errors follow the contract: `{"error":{"code","message","details?"}}`. Codes are `VALIDATION_ERROR` (400), `INVALID_JSON` (400), `NOT_FOUND` (404) and `INTERNAL_ERROR` (500).

## Additive API changes (proposed; please confirm, ChatGPT)
None of these break contract v0.1. All are additive. `shared/api-contract.md` has **not** been edited.
1. **New endpoint** `POST /api/calculate` `{activities:[{factorId, quantity}]}` -> `{items:[...], emittedKg, avoidedKg, removedKg}`. Previews a calculation without saving it, for the live calculator UI.
2. **Extra Factor fields:** `status` ("documented" or "illustrative"), `sourceUrl`, `geography`, `year`, `methodology`. Use `status` to show an "illustrative" badge.
3. **Extra Activity fields:** `kgPerUnit`, `status`, `note` (optional, up to 280 characters, accepted on POST), `createdAt`.
4. **Extra Summary fields:** `from`, `to`, `activityCount`.
5. **Extra Recommendations fields:** `provider` and `model` when `mode = "ai"`, and `fallbackReason` when `mode = "fallback"`. The reason is one of `NO_DATA`, `NO_PROVIDER`, `TIMEOUT`, `RATE_LIMITED`, `AUTH_FAILED`, `NETWORK_ERROR`, `INVALID_RESPONSE` or `PROVIDER_ERROR`.
6. **Profile** includes `createdAt`.

## Emission factors
- **Documented:** transport factors come from UK DESNZ/DEFRA 2025, taken from a third-party reproduction (greencalculus.com). The official spreadsheet couldn't be downloaded from this environment, so **verify the values before the final demo**. They are UK values used as a proxy and are labeled that way. India grid electricity is 0.727 kg CO2/kWh from CEA CO2 Baseline Database v20.0 (FY2023-24). That value was confirmed from a news report of the CEA release. CEA has since published newer versions.
- **Illustrative (labeled):** LPG, and the three meal types.
- **Removed:** only `removal_certificate_kg` (self-reported kg from a certificate, 1:1, not verified). Tree planting was left out on purpose: there is no defensible quantitative factor (contract rule).

## Tests actually run
`npm test`: **21 of 21 passed** on Node 22.23.5 (Linux cloud container), 2026-12-16.
- Calculations with known inputs, summary separation, and factor catalog integrity.
- Profile create/fetch, validation errors, invalid JSON, 404s.
- Activity validation: negative, zero, string, null, huge, unknown factor, bad date, missing fields.
- Log/list/range filter/summary/delete, including cross-profile delete being blocked.
- Persistence after restart (file-backed DB, close and reopen).
- Recommendations: missing key, NO_DATA, 429, invalid output, timeout and network error all fall back correctly. **The "AI success" path uses a mocked provider response.**

Manual smoke test: started the server, created a profile, logged 10 km by petrol car (1.627 kg), restarted the server, then got the summary (1.627 kg) and recommendations (`fallback`, `NO_PROVIDER`).

## Not verified
- **No live Groq or Gemini call has been made.** There are no API keys in this environment, and it blocks api.groq.com. The default models (`llama-3.3-70b-versatile`, `gemini-2.5-flash`) are configurable via `GROQ_MODEL` / `GEMINI_MODEL` and have not been checked against each provider's model list.
- Not run on Windows or on the team laptop yet. Requires Node 22.13 or newer.

## Pending
- Verify the AI provider with a real key (run on the laptop with `.env`).
- Check the DESNZ 2025 values against the official spreadsheet.
- Integration test with the frontend.

## Known issues
- `node:sqlite` prints an ExperimentalWarning on Node 22. The npm scripts suppress it.
- Dates are calendar strings from the client. The summary's default "today" uses UTC.

## Commits
See `git log feat/backend`. The baseline (starter kit) is the first commit on `main`.
