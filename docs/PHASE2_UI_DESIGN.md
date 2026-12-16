# Carbon Compass — Phase 2 UI handoff (draft)
Date: 2026-12-16. Team NEXORA. Source: updated 13-slide pitch and Phase 1 judge feedback. This is a design specification, not a verified application; major visual decisions remain subject to team approval.
## Product
Personal Climate Decision Engine: Measure → Simulate → Decide → Record. Current backend PR #1 head ad2d724, 21 tests reported passed, not independently rerun. Frontend branch contained starter files only at inspection. No backend or shared contract changes made here.
## Proposed interface
Editorial climate-tech styling: forest green / warm ivory / muted sage / restrained rust, original compass-inspired identity. Responsive sidebar, clear typography, accessible keyboard navigation, no unnecessary animations. Visual styling is a draft.
- Onboarding: local name/city demo profile, not authentication.
- Overview: separate emitted, avoided vs baseline, and removed ledgers, week/month/year filters, trends using real activity data, recent decisions, recommendation mode. Empty states until records exist. Do not imply offsets or carbon neutrality.
- Log impact: factor selector, explicit activity unit, quantity/date, calculation preview, factor source drawer, save to existing API. Separate emitted/avoided/removed flows; distinguish unverified certificate claims.
- Carbon Time Machine: baseline/alternative, distance, frequency, months, chart of cumulative conditional estimates, difference (increase or decrease), factor provenance. Simulation never changes completed totals.
- Decision Engine: compare carbon/cost/time, set feasible options and preferences, show rejected options with reasons, AI/rule-based explanation, plan action only. Costs/time are user-provided estimates unless live sources exist.
- Carbon Wallet: planned vs completed, receipt detail with baseline, alternative, factor snapshot, unit/basis, assumptions and evidence status. Confirm completed action atomically; prevent duplicates. Wallet is not financial or carbon-credit trading.
- Data & Evidence: source registry and factor details, version, original row/table reference, geography, unit, gas basis, system boundary, verification status, proxy status, formula, actual validation cases with expected/actual/difference. No fabricated accuracy or source counts. National per-capita territorial CO2 is optional context, not a directly comparable personal CO2e benchmark.
- Carbon Sentinel: conditional hardware feature; disconnected state until observed events; nominal wattage and LED time are estimated energy, not actual metering; distinguish simulated from observed. No mains.
- Collective Impact: stretch, opt-in aggregate goals, unique event IDs and explicit allocation; no fake group data.
## Candidate source URLs (availability identified; factors not yet extracted/verified)
CEA v22: https://cea.nic.in/cdm-co2-baseline-view?lang=en&mappingId=234
India GHG Program transport: https://indiaghgp.org/transport-emission-factors
UK DESNZ 2026: https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026
Poore/Nemecek food: https://ourworldindata.org/grapher/ghg-per-kg-poore
Global Carbon Budget/OWID context: https://ourworldindata.org/grapher/co-emissions-per-capita?country=IND
GHG Protocol comparison methodology: https://ghgprotocol.org/estimating-and-reporting-avoided-emissions
## Integration
Existing v0.1 contract and additive calculate endpoint remain baseline. Request exact new endpoint schemas from backend for source registry/validation, scenario, ranking, planned action/confirm, receipt and sensor events. UI must consume backend-calculated results, not hardcode slide numbers. Use explicit loading, empty, error, unavailable states. Legacy deck examples are UK 2025 proxies pending verification. All sample data must be labeled as such.
## Acceptance
Test desktop/mobile navigation and accessibility, live profile/log/summary/recommendations, simulation read-only, feasibility ranking, atomic confirmation and deduplication, receipt snapshots, source trace, restart persistence, error and no-provider fallback. Hardware and group integration optional. Open PR only after review; no merge or deployment without approval.
## Status
HC-02 draft design and Phase 2 requirements; frontend implementation and end-to-end testing pending. Shared development journal URL and official deadline/rubric not available here.