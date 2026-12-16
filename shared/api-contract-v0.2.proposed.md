# Carbon Compass API contract v0.2 (PROPOSED, additive)

Status: **proposed by Claude Code (backend), 2026-12-16. Not yet approved by ChatGPT (frontend) or the team.**
`shared/api-contract.md` (v0.1) is unchanged and still fully supported. Everything here is additive.

## Conventions
- Base path `/api`. JSON in and out. Errors: `{"error":{"code","message","details?"}}`.
- All emissions are kg, rounded to 3 decimals. Each factor states `gasBasis` (`CO2` or `CO2e`). Totals that mix bases include `gasBasisNote`.
- Emitted, avoided and removed quantities are always separate fields. A negative difference is an emissions **increase** (`differenceType: "increase"`), never a removal.
- Numbers come from the deterministic engine and the versioned catalog. The AI never computes numbers.

## Authentication and sessions
- `GET /api/auth/config` returns `{googleEnabled, googleClientId, guestEnabled}`. Use `googleClientId` to render the Google button.
- `POST /api/auth/google` `{credential}`: send the ID token from Google Identity Services (`callback` response `.credential`). Returns `{authenticated, kind:"user", user, profile, needsOnboarding, newUser, csrfToken, expiresAt}` and sets the cookies.
- `POST /api/auth/onboarding` `{name, city}`: first-time onboarding for signed-in users, which creates or updates their profile.
- `POST /api/auth/guest` `{name?, city?}`: an isolated guest profile and session.
- `GET /api/auth/me`: the current session, with the same shape (`authenticated:false, kind:null` when anonymous).
- `POST /api/auth/logout`
- `GET/PATCH /api/me/profile`
- Cookies: `cc_session` (HttpOnly, SameSite=Lax, Secure in production) and `cc_csrf` (readable by JS).
- **Every POST, PATCH or DELETE made with a session must send the header `X-CSRF-Token: <csrfToken>`** (from the auth response, `/api/auth/me` or the `cc_csrf` cookie).
- Frontend `fetch` calls must use `credentials: "include"` (or same-origin through the Vite proxy).
- With a session, **omit `profileId`**. The server uses the session's profile. If a `profileId` that isn't the session's own is sent, the response is 403.
- Without a session, the v0.1 routes still accept `profileId` for legacy demo profiles only. Account and guest profiles are never reachable that way.
- Status codes: 401 `AUTH_REQUIRED`, 401 `INVALID_TOKEN`, 403 `CSRF_FAILED`, 403 `FORBIDDEN`, 409 `ONBOARDING_REQUIRED`, 503 `AUTH_NOT_CONFIGURED`.

## New endpoints
| Method and path | Purpose |
|---|---|
| GET /api/v2/factors?includeSuperseded=&category=&kind= | Full versioned catalog with provenance |
| GET /api/v2/factors/:id | Current version plus all versions |
| GET /api/v2/datasets | Source manifest with current factor counts |
| GET /api/v2/validation | Latest validation results (from `npm run validate`) |
| POST /api/v2/scenarios/simulate | Carbon Time Machine (read-only) |
| GET /api/v2/decisions/transport/modes | Supported modes and the ranking method |
| POST /api/v2/decisions/transport | Decision Engine (filter and rank) |
| POST /api/v2/actions | Plan an action (not counted in totals) |
| GET /api/v2/actions?status= | List actions |
| POST /api/v2/actions/:id/cancel | Cancel a planned action |
| POST /api/v2/actions/:id/confirm | Atomically record the activity, the estimated avoidance and a receipt (idempotent) |
| GET /api/v2/receipts | Carbon Wallet receipts |
| GET /api/v2/receipts/:id[?format=html] | Receipt detail, or a printable HTML page |
| GET /api/v2/wallet | Wallet summary |

## Additive changes to v0.1 endpoints
- `POST /api/activities` accepts an optional `unit` (km, m, mi / kWh, Wh, MWh / kg, g, t) and `clientRequestId` (idempotent: a repeat returns 200 with `duplicate:true`). Responses add `factorVersion`, `gasBasis`, `snapshot`, `origin` and `actionId`.
- `GET /api/summary` adds `gasBases` and `gasBasisNote`.
- `POST /api/recommendations`: each item adds `source` ("ai" or "rule"), `suggestedActivity`, `estimatedImpactKg`, `impactType`, `impactPeriod`, `constraints` and `references`. The top level adds `source`.
- `DELETE /api/activities/:id` returns 409 `LINKED_TO_RECEIPT` for activities that belong to a receipt.
- `GET /api/factors` items add the provenance fields (`version`, `gasBasis`, `basis`, `datasetName`, `reference`, `provenance`, `geographyStatus` and so on).

## Exact examples (captured from the running API on 2026-12-16 with a guest session; long arrays are shortened with "...N more")

### Start guest session
`POST /api/auth/guest` returns **201**
Request:
```json
{
  "name": "Asha",
  "city": "Mysuru"
}
```
Response:
```json
{
  "authenticated": false,
  "kind": "guest",
  "user": null,
  "profile": {
    "id": "be0ceb42-1b1d-41a8-8fa3-0c44b3323d37",
    "name": "Asha",
    "city": "Mysuru",
    "kind": "guest",
    "createdAt": "2026-12-16T09:00:36.347Z"
  },
  "needsOnboarding": false,
  "csrfToken": "ktoolm6pQ7ku5dovAtfEaXdHXVibLWQb",
  "expiresAt": "2026-12-23T09:00:36.347Z"
}
```

### Current session
`GET /api/auth/me` returns **200**
Response:
```json
{
  "authenticated": false,
  "kind": "guest",
  "user": null,
  "profile": {
    "id": "be0ceb42-1b1d-41a8-8fa3-0c44b3323d37",
    "name": "Asha",
    "city": "Mysuru",
    "kind": "guest",
    "createdAt": "2026-12-16T09:00:36.347Z"
  },
  "needsOnboarding": false,
  "csrfToken": "ktoolm6pQ7ku5dovAtfEaXdHXVibLWQb",
  "expiresAt": "2026-12-23T09:00:36.347Z"
}
```

### Factor detail with versions
`GET /api/v2/factors/bus_km` returns **200**
Response:
```json
{
  "current": {
    "id": "bus_km",
    "label": "City bus (intracity)",
    "category": "transport",
    "kind": "emitted",
    "unit": "km",
    "kgPerUnit": 0.015161,
    "source": "India GHG Program (WRI India, CII, TERI): India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
    "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
    "version": "v2",
    "factorStatus": "current",
    "enabled": true,
    "value": 0.015161,
    "basis": "passenger-km",
    "gasBasis": "CO2",
    "datasetId": "india-ghgp-road-2015",
    "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
    "organization": "India GHG Program (WRI India, CII, TERI)",
    "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
    "documentUrl": "https://indiaghgp.org/sites/default/files/Road%20Transport%20Technical%20Paper.pdf",
    "datasetVersion": "1.0",
    "publicationYear": 2015,
    "geography": "India",
    "geographyStatus": "national",
    "reference": "Section 5.4.1, p.30 (intracity buses)",
    "methodology": "State transport utility fuel use / passenger-km",
    "systemBoundary": "Tank-to-wheel combustion CO2",
    "provenance": "verified_primary",
    "ageNote": "Published 2015.",
    "retrievedAt": "2026-12-16",
    "supersededBy": null,
    "derivedFrom": null,
    "status": "documented"
  },
  "versions": [
    {
      "id": "bus_km",
      "label": "City bus (intracity)",
      "category": "transport",
      "kind": "emitted",
      "unit": "km",
      "kgPerUnit": 0.015161,
      "source": "India GHG Program (WRI India, CII, TERI): India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
      "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
      "version": "v2",
      "factorStatus": "current",
      "enabled": true,
      "value": 0.015161,
      "basis": "passenger-km",
      "gasBasis": "CO2",
      "datasetId": "india-ghgp-road-2015",
      "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
      "organization": "India GHG Program (WRI India, CII, TERI)",
      "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
      "documentUrl": "https://indiaghgp.org/sites/default/files/Road%20Transport%20Technical%20Paper.pdf",
      "datasetVersion": "1.0",
      "publicationYear": 2015,
      "geography": "India",
      "geographyStatus": "national",
      "reference": "Section 5.4.1, p.30 (intracity buses)",
      "methodology": "State transport utility fuel use / passenger-km",
      "systemBoundary": "Tank-to-wheel combustion CO2",
      "provenance": "verified_primary",
      "ageNote": "Published 2015.",
      "retrievedAt": "2026-12-16",
      "supersededBy": null,
      "derivedFrom": null,
      "status": "documented"
    },
    {
      "id": "bus_km",
      "label": "Bus",
      "category": "transport",
      "kind": "emitted",
      "unit": "km",
      "kgPerUnit": 0.10385,
      "source": "UK Department for Energy Security and Net Zero (DESNZ): UK Government GHG Conversion Factors for Company Reporting 2025 (values as reproduced by greencalculus.com)",
      "assumptions": "UK factor used as an international proxy; not Indian data.",
      "version": "v1",
      "factorStatus": "superseded",
      "enabled": true,
      "value": 0.10385,
      "basis": "passenger-km",
      "gasBasis": "CO2e",
      "datasetId": "desnz-ghg-2025-secondary",
      "datasetName": "UK Government GHG Conversion Factors for Company Reporting 2025 (values as reproduced by greencalculus.com)",
      "organization": "UK Department for Energy Security and Net Zero (DESNZ)",
      "sourceUrl": "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025",
      "documentUrl": "https://greencalculus.com/data/business-travel-freight-logistics-emission-factors/",
      "datasetVersion": "2025",
      "publicationYear": 2025,
      "geography": "United Kingdom",
      "geographyStatus": "international_proxy",
      "reference": "Average local bus (as reproduced)",
      "methodology": "DESNZ conversion factors",
      "systemBoundary": "Tank-to-wheel (direct)",
      "provenance": "secondary",
      "ageNote": null,
      "retrievedAt": "2026-12-16",
      "supersededBy": "v2",
      "derivedFrom": null,
      "status": "documented"
    }
  ]
}
```

### Log activity (session)
`POST /api/activities` returns **201**
Request:
```json
{
  "factorId": "car_petrol_km",
  "quantity": 12,
  "date": "2026-12-15",
  "clientRequestId": "log-001"
}
```
Response:
```json
{
  "id": "aa46b414-2f61-4708-a58b-ed9145f6c6be",
  "profileId": "be0ceb42-1b1d-41a8-8fa3-0c44b3323d37",
  "factorId": "car_petrol_km",
  "factorVersion": "v2",
  "label": "Car (petrol hatchback, <1400 cc)",
  "category": "transport",
  "kind": "emitted",
  "quantity": 12,
  "unit": "km",
  "kgPerUnit": 0.14,
  "kgCO2e": 1.68,
  "gasBasis": "CO2",
  "date": "2026-12-15",
  "source": "India GHG Program (WRI India, CII, TERI): India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
  "assumptions": "Per vehicle-km. Divide by occupancy for per-person comparisons. Default occupancy is 1 (solo driver).",
  "status": "documented",
  "note": null,
  "origin": "manual",
  "actionId": null,
  "snapshot": {
    "factorId": "car_petrol_km",
    "factorVersion": "v2",
    "kgPerUnit": 0.14,
    "unit": "km",
    "basis": "vehicle-km",
    "gasBasis": "CO2",
    "datasetId": "india-ghgp-road-2015",
    "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
    "datasetVersion": "1.0",
    "organization": "India GHG Program (WRI India, CII, TERI)",
    "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
    "reference": "Section 5.3.1, p.28, row 5 (Hatchback <1400 CC, Gasoline), with 8% uplift",
    "geography": "India",
    "geographyStatus": "national",
    "provenance": "verified_primary",
    "systemBoundary": "Tank-to-wheel combustion CO2",
    "assumptions": "Per vehicle-km. Divide by occupancy for per-person comparisons. Default occupancy is 1 (solo driver).",
    "derivedFrom": null
  },
  "createdAt": "2026-12-16T09:00:36.363Z"
}
```

### Carbon Time Machine
`POST /api/v2/scenarios/simulate` returns **200**
Request:
```json
{
  "baselineFactorId": "car_petrol_km",
  "alternativeFactorId": "bus_km",
  "quantity": 12,
  "frequencyPerMonth": 20,
  "months": 3
}
```
Response:
```json
{
  "type": "conditional_projection",
  "inputs": {
    "baselineFactorId": "car_petrol_km",
    "alternativeFactorId": "bus_km",
    "quantity": 12,
    "unit": "km",
    "frequencyPerMonth": 20,
    "months": 3,
    "baselineOccupancy": 1,
    "alternativeOccupancy": null
  },
  "perOccurrence": {
    "baselineKg": 1.68,
    "alternativeKg": 0.182,
    "differenceKg": 1.498
  },
  "baseline": {
    "label": "Car (petrol hatchback, <1400 cc)",
    "monthlyKg": 33.6,
    "cumulativeKg": 100.8,
    "factor": {
      "factorId": "car_petrol_km",
      "factorVersion": "v2",
      "kgPerUnit": 0.14,
      "unit": "km",
      "basis": "vehicle-km",
      "gasBasis": "CO2",
      "datasetId": "india-ghgp-road-2015",
      "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
      "datasetVersion": "1.0",
      "organization": "India GHG Program (WRI India, CII, TERI)",
      "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
      "reference": "Section 5.3.1, p.28, row 5 (Hatchback <1400 CC, Gasoline), with 8% uplift",
      "geography": "India",
      "geographyStatus": "national",
      "provenance": "verified_primary",
      "systemBoundary": "Tank-to-wheel combustion CO2",
      "assumptions": "Per vehicle-km. Divide by occupancy for per-person comparisons. Default occupancy is 1 (solo driver).",
      "derivedFrom": null
    }
  },
  "alternative": {
    "label": "City bus (intracity)",
    "monthlyKg": 3.639,
    "cumulativeKg": 10.916,
    "factor": {
      "factorId": "bus_km",
      "factorVersion": "v2",
      "kgPerUnit": 0.015161,
      "unit": "km",
      "basis": "passenger-km",
      "gasBasis": "CO2",
      "datasetId": "india-ghgp-road-2015",
      "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
      "datasetVersion": "1.0",
      "organization": "India GHG Program (WRI India, CII, TERI)",
      "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
      "reference": "Section 5.4.1, p.30 (intracity buses)",
      "geography": "India",
      "geographyStatus": "national",
      "provenance": "verified_primary",
      "systemBoundary": "Tank-to-wheel combustion CO2",
      "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
      "derivedFrom": null
    }
  },
  "difference": {
    "monthlyKg": 29.961,
    "cumulativeKg": 89.884,
    "type": "reduction",
    "description": "Estimated 89.884 kg lower than the baseline over 3 month(s)."
  },
  "series": [
    {
      "month": 1,
      "baselineKg": 33.6,
      "alternativeKg": 3.639,
      "cumulativeBaselineKg": 33.6,
      "cumulativeAlternativeKg": 3.639,
      "cumulativeDifferenceKg": 29.961
    },
    {
      "month": 2,
      "baselineKg": 33.6,
      "alternativeKg": 3.639,
      "cumulativeBaselineKg": 67.2,
      "cumulativeAlternativeKg": 7.277,
      "cumulativeDifferenceKg": 59.923
    },
    {
      "month": 3,
      "baselineKg": 33.6,
      "alternativeKg": 3.639,
      "cumulativeBaselineKg": 100.8,
      "cumulativeAlternativeKg": 10.916,
      "cumulativeDifferenceKg": 89.884
    }
  ],
  "formula": "monthly = quantity x factor / occupancy (vehicle-km only) x frequencyPerMonth; cumulative(m) = monthly x m; difference = baseline - alternative",
  "assumptions": [
    "Vehicle-km factors divided by occupancy (baseline 1, alternative n/a); passenger-km factors already include average occupancy.",
    "Per vehicle-km. Divide by occupancy for per-person comparisons. Default occupancy is 1 (solo driver).",
    "...1 more"
  ],
  "warnings": [],
  "limitations": [
    "This is a conditional projection based on the inputs you entered, not a prediction of your actual future emissions.",
    "It assumes the same quantity and frequency every month, with no seasonal or behavioural change.",
    "...2 more"
  ]
}
```

### Decision Engine
`POST /api/v2/decisions/transport` returns **200**
Request:
```json
{
  "dailyDistanceKm": 12,
  "daysPerMonth": 20,
  "maxTimeMinutes": 60,
  "dailyBudget": 100,
  "priority": "balanced",
  "currentMode": "car_petrol",
  "options": [
    {
      "mode": "car_petrol",
      "costPerDay": 120,
      "durationMinutes": 25
    },
    {
      "mode": "motorbike",
      "costPerDay": 40,
      "durationMinutes": 22
    },
    {
      "mode": "bus",
      "costPerDay": 30,
      "durationMinutes": 45
    },
    {
      "mode": "walk_cycle",
      "costPerDay": 0,
      "durationMinutes": 70
    }
  ]
}
```
Response:
```json
{
  "priority": "balanced",
  "inputs": {
    "dailyDistanceKm": 12,
    "daysPerMonth": 20,
    "maxTimeMinutes": 60,
    "dailyBudget": 100,
    "maxWalkCycleKm": 8,
    "currentMode": "car_petrol"
  },
  "ranked": [
    {
      "rank": 1,
      "mode": "bus",
      "factorId": "bus_km",
      "label": "City bus (intracity)",
      "dailyKg": 0.182,
      "monthlyKg": 3.639,
      "costPerDay": 30,
      "durationMinutes": 45,
      "occupancy": null,
      "balancedScore": 0.333,
      "missingValues": [],
      "vsCurrent": {
        "currentMode": "car_petrol",
        "monthlyDifferenceKg": 29.961,
        "type": "reduction"
      },
      "factor": {
        "factorId": "bus_km",
        "factorVersion": "v2",
        "kgPerUnit": 0.015161,
        "unit": "km",
        "basis": "passenger-km",
        "gasBasis": "CO2",
        "datasetId": "india-ghgp-road-2015",
        "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
        "datasetVersion": "1.0",
        "organization": "India GHG Program (WRI India, CII, TERI)",
        "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
        "reference": "Section 5.4.1, p.30 (intracity buses)",
        "geography": "India",
        "geographyStatus": "national",
        "provenance": "verified_primary",
        "systemBoundary": "Tank-to-wheel combustion CO2",
        "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
        "derivedFrom": null
      }
    },
    {
      "rank": 2,
      "mode": "motorbike",
      "factorId": "motorbike_km",
      "label": "Motorcycle (<125 cc)",
      "dailyKg": 0.383,
      "monthlyKg": 7.656,
      "costPerDay": 40,
      "durationMinutes": 22,
      "occupancy": 1,
      "balancedScore": 0.667,
      "missingValues": [],
      "vsCurrent": {
        "currentMode": "car_petrol",
        "monthlyDifferenceKg": 25.944,
        "type": "reduction"
      },
      "factor": {
        "factorId": "motorbike_km",
        "factorVersion": "v2",
        "kgPerUnit": 0.0319,
        "unit": "km",
        "basis": "vehicle-km",
        "gasBasis": "CO2",
        "datasetId": "india-ghgp-road-2015",
        "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
        "datasetVersion": "1.0",
        "organization": "India GHG Program (WRI India, CII, TERI)",
        "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
        "reference": "Section 5.1.1, p.24, row 4 (Motorcycle <125 CC), with 10% uplift",
        "geography": "India",
        "geographyStatus": "national",
        "provenance": "verified_primary",
        "systemBoundary": "Tank-to-wheel combustion CO2",
        "assumptions": "Per vehicle-km; default occupancy 1 (rider only).",
        "derivedFrom": null
      }
    }
  ],
  "excluded": [
    {
      "mode": "car_petrol",
      "label": "Car (petrol hatchback, <1400 cc)",
      "reasons": [
        "Costs 120 per day, more than the 100 budget"
      ]
    },
    {
      "mode": "walk_cycle",
      "label": "Walking or cycling",
      "reasons": [
        "Takes 70 min, more than the 60 min limit",
        "12 km is beyond the 8 km walking/cycling limit"
      ]
    }
  ],
  "recommendation": {
    "mode": "bus",
    "label": "City bus (intracity)",
    "explanation": "City bus (intracity) ranks first for \"balanced\" (best balance of emissions, cost and time): about 0.182 kg per day, 3.639 kg per month."
  },
  "noFeasibleOption": false,
  "message": null,
  "method": [
    "1. Each option has per-person kg CO2e = daily distance x factor / occupancy (vehicle-km factors only).",
    "2. Exclude options that are unavailable, exceed maxTimeMinutes, exceed dailyBudget, or are walk/cycle beyond maxWalkCycleKm.",
    "...4 more"
  ],
  "disclaimer": "Costs, journey times and availability are your own estimates, not live data. Emission factors come from the cited catalog versions."
}
```

### Plan action
`POST /api/v2/actions` returns **201**
Request:
```json
{
  "baselineFactorId": "car_petrol_km",
  "alternativeFactorId": "bus_km",
  "quantity": 12,
  "plannedDate": "2026-12-16",
  "clientRequestId": "plan-001"
}
```
Response:
```json
{
  "id": "ed170ee8-7ca8-495e-a110-a832301269a9",
  "profileId": "be0ceb42-1b1d-41a8-8fa3-0c44b3323d37",
  "status": "planned",
  "baselineFactorId": "car_petrol_km",
  "alternativeFactorId": "bus_km",
  "quantity": 12,
  "unit": "km",
  "plannedDate": "2026-12-16",
  "note": null,
  "plan": {
    "evidenceState": "planned",
    "estimateAtPlanning": {
      "baselineKg": 1.68,
      "alternativeKg": 0.182,
      "differenceKg": 1.498,
      "differenceType": "reduction"
    },
    "baseline": {
      "factorId": "car_petrol_km",
      "label": "Car (petrol hatchback, <1400 cc)",
      "kgCO2e": 1.68,
      "occupancy": 1,
      "factor": {
        "factorId": "car_petrol_km",
        "factorVersion": "v2",
        "kgPerUnit": 0.14,
        "unit": "km",
        "basis": "vehicle-km",
        "gasBasis": "CO2",
        "datasetId": "india-ghgp-road-2015",
        "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
        "datasetVersion": "1.0",
        "organization": "India GHG Program (WRI India, CII, TERI)",
        "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
        "reference": "Section 5.3.1, p.28, row 5 (Hatchback <1400 CC, Gasoline), with 8% uplift",
        "geography": "India",
        "geographyStatus": "national",
        "provenance": "verified_primary",
        "systemBoundary": "Tank-to-wheel combustion CO2",
        "assumptions": "Per vehicle-km. Divide by occupancy for per-person comparisons. Default occupancy is 1 (solo driver).",
        "derivedFrom": null
      }
    },
    "alternative": {
      "factorId": "bus_km",
      "label": "City bus (intracity)",
      "kgCO2e": 0.182,
      "occupancy": null,
      "factor": {
        "factorId": "bus_km",
        "factorVersion": "v2",
        "kgPerUnit": 0.015161,
        "unit": "km",
        "basis": "passenger-km",
        "gasBasis": "CO2",
        "datasetId": "india-ghgp-road-2015",
        "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
        "datasetVersion": "1.0",
        "organization": "India GHG Program (WRI India, CII, TERI)",
        "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
        "reference": "Section 5.4.1, p.30 (intracity buses)",
        "geography": "India",
        "geographyStatus": "national",
        "provenance": "verified_primary",
        "systemBoundary": "Tank-to-wheel combustion CO2",
        "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
        "derivedFrom": null
      }
    },
    "baselineOccupancy": 1,
    "alternativeOccupancy": 1,
    "warnings": [],
    "plannedAt": "2026-12-16T09:00:36.372Z"
  },
  "createdAt": "2026-12-16T09:00:36.372Z",
  "completedAt": null,
  "duplicate": false
}
```

### Confirm action (creates receipt)
`POST /api/v2/actions/ed170ee8-7ca8-495e-a110-a832301269a9/confirm` returns **201**
Request:
```json
{
  "date": "2026-12-16",
  "evidenceRef": "bus ticket photo",
  "note": "Took route 201"
}
```
Response:
```json
{
  "duplicate": false,
  "receipt": {
    "id": "RCPT-11f03204-5edc-4f85-a9bd-233106ee8cff",
    "profileId": "be0ceb42-1b1d-41a8-8fa3-0c44b3323d37",
    "actionId": "ed170ee8-7ca8-495e-a110-a832301269a9",
    "activityId": "1657653a-52a9-4fc9-b249-35477a643d86",
    "avoidedActivityId": "0ad3ac11-a802-4571-b3d7-5182e660b1c5",
    "date": "2026-12-16",
    "createdAt": "2026-12-16T09:00:36.376Z",
    "evidenceState": "user_reported",
    "evidenceRef": "bus ticket photo",
    "note": "Took route 201",
    "baseline": {
      "label": "Car (petrol hatchback, <1400 cc)",
      "factorId": "car_petrol_km",
      "kgCO2e": 1.68,
      "occupancy": 1,
      "factor": {
        "factorId": "car_petrol_km",
        "factorVersion": "v2",
        "kgPerUnit": 0.14,
        "unit": "km",
        "basis": "vehicle-km",
        "gasBasis": "CO2",
        "datasetId": "india-ghgp-road-2015",
        "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
        "datasetVersion": "1.0",
        "organization": "India GHG Program (WRI India, CII, TERI)",
        "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
        "reference": "Section 5.3.1, p.28, row 5 (Hatchback <1400 CC, Gasoline), with 8% uplift",
        "geography": "India",
        "geographyStatus": "national",
        "provenance": "verified_primary",
        "systemBoundary": "Tank-to-wheel combustion CO2",
        "assumptions": "Per vehicle-km. Divide by occupancy for per-person comparisons. Default occupancy is 1 (solo driver).",
        "derivedFrom": null
      }
    },
    "alternative": {
      "label": "City bus (intracity)",
      "factorId": "bus_km",
      "kgCO2e": 0.182,
      "occupancy": null,
      "factor": {
        "factorId": "bus_km",
        "factorVersion": "v2",
        "kgPerUnit": 0.015161,
        "unit": "km",
        "basis": "passenger-km",
        "gasBasis": "CO2",
        "datasetId": "india-ghgp-road-2015",
        "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
        "datasetVersion": "1.0",
        "organization": "India GHG Program (WRI India, CII, TERI)",
        "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
        "reference": "Section 5.4.1, p.30 (intracity buses)",
        "geography": "India",
        "geographyStatus": "national",
        "provenance": "verified_primary",
        "systemBoundary": "Tank-to-wheel combustion CO2",
        "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
        "derivedFrom": null
      }
    },
    "quantity": 12,
    "unit": "km",
    "differenceKg": 1.498,
    "differenceType": "reduction",
    "differenceLabel": "Estimated avoided emissions: 1.498 kg",
    "estimateAtPlanning": {
      "baselineKg": 1.68,
      "alternativeKg": 0.182,
      "differenceKg": 1.498,
      "differenceType": "reduction"
    },
    "warnings": [],
    "disclaimer": "Estimate based on average emission factors and your report. A user report or sensor observation is not independent verification of carbon savings. This is a record of an action, not a carbon credit."
  },
  "activity": {
    "id": "1657653a-52a9-4fc9-b249-35477a643d86",
    "profileId": "be0ceb42-1b1d-41a8-8fa3-0c44b3323d37",
    "factorId": "bus_km",
    "factorVersion": "v2",
    "label": "City bus (intracity)",
    "category": "transport",
    "kind": "emitted",
    "quantity": 12,
    "unit": "km",
    "kgPerUnit": 0.015161,
    "kgCO2e": 0.182,
    "gasBasis": "CO2",
    "date": "2026-12-16",
    "source": "India GHG Program (WRI India, CII, TERI): India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
    "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
    "status": "documented",
    "note": "Took route 201",
    "origin": "action_confirmation",
    "actionId": "ed170ee8-7ca8-495e-a110-a832301269a9",
    "snapshot": {
      "factorId": "bus_km",
      "factorVersion": "v2",
      "kgPerUnit": 0.015161,
      "unit": "km",
      "basis": "passenger-km",
      "gasBasis": "CO2",
      "datasetId": "india-ghgp-road-2015",
      "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
      "datasetVersion": "1.0",
      "organization": "India GHG Program (WRI India, CII, TERI)",
      "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
      "reference": "Section 5.4.1, p.30 (intracity buses)",
      "geography": "India",
      "geographyStatus": "national",
      "provenance": "verified_primary",
      "systemBoundary": "Tank-to-wheel combustion CO2",
      "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
      "derivedFrom": null,
      "occupancy": null
    },
    "createdAt": "2026-12-16T09:00:36.375Z"
  },
  "avoidedActivity": {
    "id": "0ad3ac11-a802-4571-b3d7-5182e660b1c5",
    "profileId": "be0ceb42-1b1d-41a8-8fa3-0c44b3323d37",
    "factorId": "scenario:car_petrol_km->bus_km",
    "factorVersion": "v2|v2",
    "label": "Avoided vs Car (petrol hatchback, <1400 cc) (estimate)",
    "category": "transport",
    "kind": "avoided",
    "quantity": 12,
    "unit": "km",
    "kgPerUnit": 0.125,
    "kgCO2e": 1.498,
    "gasBasis": "CO2",
    "date": "2026-12-16",
    "source": "Estimated difference: baseline minus adopted alternative (see receipt)",
    "assumptions": "Hypothetical saving versus the explicitly selected baseline. Not a removal and not independently verified.",
    "status": "documented",
    "note": null,
    "origin": "action_confirmation",
    "actionId": "ed170ee8-7ca8-495e-a110-a832301269a9",
    "snapshot": {
      "baseline": {
        "factorId": "car_petrol_km",
        "factorVersion": "v2",
        "kgPerUnit": 0.14,
        "unit": "km",
        "basis": "vehicle-km",
        "gasBasis": "CO2",
        "datasetId": "india-ghgp-road-2015",
        "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
        "datasetVersion": "1.0",
        "organization": "India GHG Program (WRI India, CII, TERI)",
        "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
        "reference": "Section 5.3.1, p.28, row 5 (Hatchback <1400 CC, Gasoline), with 8% uplift",
        "geography": "India",
        "geographyStatus": "national",
        "provenance": "verified_primary",
        "systemBoundary": "Tank-to-wheel combustion CO2",
        "assumptions": "Per vehicle-km. Divide by occupancy for per-person comparisons. Default occupancy is 1 (solo driver).",
        "derivedFrom": null
      },
      "alternative": {
        "factorId": "bus_km",
        "factorVersion": "v2",
        "kgPerUnit": 0.015161,
        "unit": "km",
        "basis": "passenger-km",
        "gasBasis": "CO2",
        "datasetId": "india-ghgp-road-2015",
        "datasetName": "India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)",
        "datasetVersion": "1.0",
        "organization": "India GHG Program (WRI India, CII, TERI)",
        "sourceUrl": "https://indiaghgp.org/transport-emission-factors",
        "reference": "Section 5.4.1, p.30 (intracity buses)",
        "geography": "India",
        "geographyStatus": "national",
        "provenance": "verified_primary",
        "systemBoundary": "Tank-to-wheel combustion CO2",
        "assumptions": "Per passenger-km; average occupancy already included. Not for BRTS or intercity buses.",
        "derivedFrom": null
      }
    },
    "createdAt": "2026-12-16T09:00:36.375Z"
  }
}
```

### Wallet summary
`GET /api/v2/wallet` returns **200**
Response:
```json
{
  "plannedActions": 0,
  "completedActions": 1,
  "estimatedAvoidedKg": 1.498,
  "estimatedIncreaseKg": 0,
  "byEvidenceState": {
    "user_reported": 1,
    "sensor_observed": 0
  },
  "note": "A record of environmental actions with estimated impacts. Not a financial wallet and not carbon credits."
}
```

### Summary (session)
`GET /api/summary?from=2026-12-15&to=2026-12-16` returns **200**
Response:
```json
{
  "from": "2026-12-15",
  "to": "2026-12-16",
  "emittedKg": 1.862,
  "avoidedKg": 1.498,
  "removedKg": 0,
  "byCategory": [
    {
      "category": "transport",
      "emittedKg": 1.862,
      "avoidedKg": 1.498,
      "removedKg": 0
    }
  ],
  "daily": [
    {
      "date": "2026-12-15",
      "emittedKg": 1.68,
      "avoidedKg": 0,
      "removedKg": 0
    },
    {
      "date": "2026-12-16",
      "emittedKg": 0.182,
      "avoidedKg": 1.498,
      "removedKg": 0
    }
  ],
  "activityCount": 3,
  "gasBases": [
    "CO2"
  ],
  "gasBasisNote": null
}
```

### Recommendations (no AI key -> rule-based)
`POST /api/recommendations` returns **200**
Request:
```json
{
  "from": "2026-12-15",
  "to": "2026-12-16"
}
```
Response:
```json
{
  "mode": "fallback",
  "source": "rule",
  "fallbackReason": "NO_PROVIDER",
  "recommendations": [
    {
      "id": "c1",
      "source": "rule",
      "title": "Move a quarter of your car kilometres to the bus",
      "action": "Take the city bus for about 3 km of the 12 km you drove in this period.",
      "reason": "Your car trips are a large share of your transport emissions. A solo petrol car emits 0.14 kg CO2 per km; the city bus emits 0.015161 kg per passenger-km.",
      "suggestedActivity": {
        "factorId": "bus_km",
        "replaces": "car_petrol_km",
        "quantity": 3,
        "unit": "km"
      },
      "estimatedImpactKg": 0.375,
      "impactType": "reduction",
      "impactPeriod": "2 days",
      "constraints": [
        "Assumes a bus route exists for these trips",
        "Car occupancy assumed to be 1"
      ],
      "references": [
        {
          "type": "factor",
          "factorId": "car_petrol_km",
          "factorVersion": "v2",
          "datasetId": "india-ghgp-road-2015"
        },
        {
          "type": "factor",
          "factorId": "bus_km",
          "factorVersion": "v2",
          "datasetId": "india-ghgp-road-2015"
        },
        "...1 more"
      ]
    },
    {
      "id": "c2",
      "source": "rule",
      "title": "Keep up your climate-positive habits",
      "action": "Repeat the low-carbon choices you logged this period.",
      "reason": "You logged about 1.498 kg of estimated avoided emissions compared with your stated baselines. This is an estimate, not a removal.",
      "suggestedActivity": null,
      "estimatedImpactKg": null,
      "impactPeriod": null,
      "constraints": [],
      "references": []
    }
  ]
}
```

### Validation error example
`POST /api/v2/actions` returns **400**
Request:
```json
{
  "baselineFactorId": "car_petrol_km",
  "alternativeFactorId": "bus_km",
  "quantity": -3
}
```
Response:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid action",
    "details": [
      {
        "field": "quantity",
        "message": "must be > 0 and <= 10000"
      }
    ]
  }
}
```
