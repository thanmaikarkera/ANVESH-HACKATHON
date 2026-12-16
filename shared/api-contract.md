# Proposed API contract v0.1
Base `/api`; JSON; local-only single-user demo with profile ID, not authentication. Frontend uses same-origin /api via Vite proxy. No provider keys in client. UTC timestamps, local calendar dates YYYY-MM-DD; units explicit. Reject invalid/negative/nonfinite quantities. All estimates in kg CO2e.

| Method/path | Request | Successful response |
|---|---|---|
| GET /api/health | — | {"ok":true} |
| POST /api/profile | {"name":"Demo", "city":"Mysuru"} | {"id":"...", "name":"Demo", "city":"Mysuru"} |
| GET /api/profile/:id | — | profile object |
| GET /api/factors | — | {"factors":[Factor]} |
| POST /api/activities | {"profileId":"...", "factorId":"...", "quantity":5, "date":"2026-12-16"} | Activity |
| GET /api/activities?profileId=...&from=YYYY-MM-DD&to=YYYY-MM-DD | — | {"activities":[Activity]} |
| DELETE /api/activities/:id?profileId=... | — | {"ok":true} |
| GET /api/summary?profileId=...&from=YYYY-MM-DD&to=YYYY-MM-DD | — | {"emittedKg":0,"avoidedKg":0,"removedKg":0,"byCategory":[],"daily":[]} |
| POST /api/recommendations | {"profileId":"...","from":"YYYY-MM-DD","to":"YYYY-MM-DD"} | {"mode":"ai" or "fallback", "recommendations":[{"title":"...","action":"...","reason":"..."}]} |

Factor: {id,label,category,kind,unit,kgPerUnit,source,assumptions}; kind is emitted, avoided or removed. Avoided factors require a clearly documented baseline; do not imply verified removal. If no defensible removal factor exists, disable quantitative removal and log the action qualitatively in a future version. Activity: {id,profileId,factorId,label,category,kind,quantity,unit,kgCO2e,date,source,assumptions}. Summary byCategory: [{category,emittedKg,avoidedKg,removedKg}]; daily: [{date,emittedKg,avoidedKg,removedKg}]. Errors: {"error":{"code":"...","message":"..."}} with appropriate HTTP status. Use verified factors with geography, year, methodology and units; illustrative demo factors must be explicitly labeled. No unqualified claims about carbon neutrality or offsetting. AI gets only necessary activity aggregates and coarse location, not name; validate provider output, time out and fall back to deterministic recommendations. AI never calculates authoritative totals.
