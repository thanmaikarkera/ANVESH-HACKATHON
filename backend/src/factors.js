// Emission factor catalog (shared/api-contract.md "Factor").
//
// kind:
//   "emitted" - activity that emits CO2e (counts toward the footprint)
//   "avoided" - emissions avoided versus a documented baseline. NOT a removal
//               and never subtracted from emitted totals.
//   "removed" - carbon removal the user reports from a certificate
//               (self-reported, not verified by ANVESH)
//
// status:
//   "documented"   - value taken from the cited source
//   "illustrative" - rough demo estimate, explicitly labeled; not from a dataset
//
// All values are kg CO2e per unit.

const DESNZ_2025 = {
  source: 'UK DESNZ/DEFRA GHG Conversion Factors 2025 (values as reproduced by greencalculus.com; check against the official spreadsheet before final demo)',
  sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025',
  geography: 'United Kingdom',
  year: 2025,
  methodology: 'DESNZ conversion factors, AR5 GWP100',
};

const CEA_V20 = {
  source: 'Central Electricity Authority (India), CO2 Baseline Database for the Indian Power Sector v20.0: weighted average 0.727 tCO2/MWh for FY2023-24',
  sourceUrl: 'https://cea.nic.in/cdm-co2-baseline-database/',
  geography: 'India',
  year: 2024,
  methodology: 'CEA weighted average grid emission factor (CO2 only), adjusted for renewables',
};

const ILLUSTRATIVE = {
  source: 'Illustrative demo estimate (not from an authoritative dataset)',
  sourceUrl: null,
  geography: 'Generic',
  year: null,
  methodology: 'Rounded rough estimate for demo purposes only',
};

const GRID_INDIA = 0.727; // kg CO2 per kWh
const CAR_PETROL = 0.16272; // kg CO2e per vehicle-km
const BUS = 0.10385; // kg CO2e per passenger-km

const UK_NOTE = 'UK average factor used as a proxy; Indian vehicle and occupancy mix may differ.';

function f(id, kind, category, label, unit, kgPerUnit, status, meta, assumptions) {
  return { id, label, category, kind, unit, kgPerUnit, status, ...meta, assumptions };
}

export const FACTORS = [
  // ---- Emitted: transport ----
  f('car_petrol_km', 'emitted', 'transport', 'Car (petrol)', 'km', CAR_PETROL, 'documented', DESNZ_2025, `Per vehicle-km, average-size petrol car. ${UK_NOTE}`),
  f('car_diesel_km', 'emitted', 'transport', 'Car (diesel)', 'km', 0.17304, 'documented', DESNZ_2025, `Per vehicle-km, average-size diesel car. ${UK_NOTE}`),
  f('motorbike_km', 'emitted', 'transport', 'Motorbike / scooter', 'km', 0.11367, 'documented', DESNZ_2025, `Per vehicle-km, average motorbike. ${UK_NOTE}`),
  f('bus_km', 'emitted', 'transport', 'Bus', 'km', BUS, 'documented', DESNZ_2025, `Per passenger-km, average local bus. ${UK_NOTE}`),
  f('rail_km', 'emitted', 'transport', 'Train', 'km', 0.03546, 'documented', DESNZ_2025, `Per passenger-km, UK national rail average. ${UK_NOTE}`),
  f('metro_km', 'emitted', 'transport', 'Metro', 'km', 0.0278, 'documented', DESNZ_2025, `Per passenger-km, London Underground average. ${UK_NOTE}`),
  f('flight_domestic_km', 'emitted', 'transport', 'Domestic flight', 'km', 0.229, 'documented', DESNZ_2025, `Per passenger-km, includes radiative forcing uplift. ${UK_NOTE}`),

  // ---- Emitted: energy ----
  f('electricity_kwh', 'emitted', 'energy', 'Grid electricity (India)', 'kWh', GRID_INDIA, 'documented', CEA_V20, 'India national grid average; CO2 only; state grids differ.'),
  f('lpg_kg', 'emitted', 'energy', 'LPG cooking gas', 'kg', 2.94, 'illustrative', ILLUSTRATIVE, 'Close to published LPG combustion factors (~2.9-3.0 kg CO2e/kg) but not yet checked against a cited table.'),

  // ---- Emitted: food (per meal) ----
  f('meal_meat_heavy', 'emitted', 'food', 'Meat-heavy meal', 'meal', 3.5, 'illustrative', ILLUSTRATIVE, 'Rough per-meal estimate; real values vary widely by ingredients and sourcing.'),
  f('meal_vegetarian', 'emitted', 'food', 'Vegetarian meal', 'meal', 1.0, 'illustrative', ILLUSTRATIVE, 'Rough per-meal estimate; dairy-heavy meals can be higher.'),
  f('meal_vegan', 'emitted', 'food', 'Vegan meal', 'meal', 0.6, 'illustrative', ILLUSTRATIVE, 'Rough per-meal estimate.'),

  // ---- Avoided (relative to a documented baseline) ----
  f('avoided_walk_cycle_vs_car_km', 'avoided', 'transport', 'Walked or cycled instead of driving', 'km', CAR_PETROL, 'documented', DESNZ_2025, 'Baseline: the same distance in an average petrol car (0.16272 kg/km). Hypothetical saving, not a removal.'),
  f('avoided_bus_vs_car_km', 'avoided', 'transport', 'Took the bus instead of driving', 'km', Math.round((CAR_PETROL - BUS) * 100000) / 100000, 'documented', DESNZ_2025, 'Baseline: petrol car minus bus per km. Log the bus trip itself as an emitted activity too. Hypothetical saving, not a removal.'),
  f('avoided_solar_kwh', 'avoided', 'energy', 'Used rooftop solar instead of grid power', 'kWh', GRID_INDIA, 'documented', CEA_V20, 'Baseline: India grid average per kWh. Hypothetical saving, not a removal.'),

  // ---- Removed (self-reported) ----
  f('removal_certificate_kg', 'removed', 'removal', 'Carbon removal from a certificate', 'kg CO2', 1, 'documented', {
    source: 'User-reported quantity stated on a carbon removal certificate',
    sourceUrl: null,
    geography: 'n/a',
    year: null,
    methodology: '1 kg reported = 1 kg logged; no conversion',
  }, 'Self-reported. ANVESH does not verify certificates or their permanence.'),
];

const byId = new Map(FACTORS.map((x) => [x.id, x]));

export function getFactor(id) {
  return byId.get(id);
}
