import { round3 } from '../calc.js';
import { getFactor } from '../factors.js';
import { compare } from '../comparison.js';

const ref = (f) => ({ type: 'factor', factorId: f.id, factorVersion: f.version, datasetId: f.datasetId });

// Rule-based candidates computed only from the user's own logged data and the
// versioned catalog. Impacts are deterministic; AI may only rephrase/select them.
export function buildCandidates({ summary, activities, days = 7 }) {
  const out = [];
  const qtyBy = (ids) => activities.filter((a) => ids.includes(a.factorId) && a.kind === 'emitted').reduce((s, a) => s + a.quantity, 0);
  const add = (c) => out.push({ id: `c${out.length + 1}`, source: 'rule', ...c });

  if (activities.length === 0) {
    add({ title: 'Start with one day of logging', action: 'Log your travel, electricity use and meals for today.', reason: 'There are no activities in this period yet, so there is nothing to compare.', suggestedActivity: null, estimatedImpactKg: null, impactPeriod: null, constraints: [], references: [] });
    return out;
  }

  const carKm = qtyBy(['car_petrol_km']);
  if (carKm > 0) {
    const shift = carKm * 0.25;
    const bus = compare({ baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: shift });
    add({
      title: 'Move a quarter of your car kilometres to the bus',
      action: `Take the city bus for about ${round3(shift)} km of the ${round3(carKm)} km you drove in this period.`,
      reason: `Your car trips are a large share of your transport emissions. A solo petrol car emits ${bus.baseline.factor.kgPerUnit} kg CO2 per km; the city bus emits ${bus.alternative.factor.kgPerUnit} kg per passenger-km.`,
      suggestedActivity: { factorId: 'bus_km', replaces: 'car_petrol_km', quantity: round3(shift), unit: 'km' },
      estimatedImpactKg: bus.differenceKg,
      impactType: bus.differenceType,
      impactPeriod: `${days} days`,
      constraints: ['Assumes a bus route exists for these trips', 'Car occupancy assumed to be 1'],
      references: [ref(getFactor('car_petrol_km')), ref(getFactor('bus_km')), { type: 'scenario', endpoint: 'POST /api/v2/scenarios/simulate', params: { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: round3(shift), frequencyPerMonth: 1, months: 1 } }],
    });
    const avgDaily = carKm / Math.max(1, new Set(activities.filter((a) => a.factorId === 'car_petrol_km').map((a) => a.date)).size);
    if (avgDaily <= 8) {
      const walk = compare({ baselineFactorId: 'car_petrol_km', alternativeFactorId: 'walk_cycle_km', quantity: shift });
      add({
        title: 'Walk or cycle your short car trips',
        action: `Your car trips average ${round3(avgDaily)} km a day. Try walking or cycling for ${round3(shift)} km of them.`,
        reason: 'Short trips are the easiest to switch, and walking or cycling has zero direct emissions.',
        suggestedActivity: { factorId: 'walk_cycle_km', replaces: 'car_petrol_km', quantity: round3(shift), unit: 'km' },
        estimatedImpactKg: walk.differenceKg,
        impactType: walk.differenceType,
        impactPeriod: `${days} days`,
        constraints: ['Only where a safe walking or cycling route exists', 'Limited to trips under about 8 km'],
        references: [ref(getFactor('car_petrol_km')), ref(getFactor('walk_cycle_km'))],
      });
    }
  }

  const twoWheelKm = qtyBy(['motorbike_km', 'scooter_km']);
  if (twoWheelKm > 0) {
    const c = compare({ baselineFactorId: 'motorbike_km', alternativeFactorId: 'bus_km', quantity: twoWheelKm * 0.25 });
    add({
      title: 'Swap some two-wheeler rides for the bus',
      action: `Take the bus for about ${round3(twoWheelKm * 0.25)} km of your ${round3(twoWheelKm)} km on two wheels.`,
      reason: `A motorcycle emits ${c.baseline.factor.kgPerUnit} kg CO2 per km; the city bus emits ${c.alternative.factor.kgPerUnit} kg per passenger-km.`,
      suggestedActivity: { factorId: 'bus_km', replaces: 'motorbike_km', quantity: round3(twoWheelKm * 0.25), unit: 'km' },
      estimatedImpactKg: c.differenceKg,
      impactType: c.differenceType,
      impactPeriod: `${days} days`,
      constraints: ['Assumes a bus route exists'],
      references: [ref(getFactor('motorbike_km')), ref(getFactor('bus_km'))],
    });
  }

  const kwh = qtyBy(['electricity_kwh']);
  if (kwh > 0) {
    const f = getFactor('electricity_kwh');
    add({
      title: 'Cut electricity use by 10%',
      action: 'Switch off standby devices, set the AC to 24-26 °C and use fans where possible.',
      reason: `You logged ${round3(kwh)} kWh. The Indian grid averages ${f.kgPerUnit} kg CO2 per kWh (CEA ${f.datasetVersion}).`,
      suggestedActivity: { factorId: 'electricity_kwh', change: '-10%', quantity: round3(kwh * 0.1), unit: 'kWh' },
      estimatedImpactKg: round3(kwh * 0.1 * f.kgPerUnit),
      impactType: 'reduction',
      impactPeriod: `${days} days`,
      constraints: ['A 10% saving is an assumed target, not a measured result'],
      references: [ref(f)],
    });
  }

  const meat = qtyBy(['meal_meat_heavy']);
  if (meat > 0) {
    const swaps = Math.max(1, Math.round(meat / 2));
    const m = getFactor('meal_meat_heavy');
    const v = getFactor('meal_vegetarian');
    add({
      title: 'Swap some chicken meals for vegetarian ones',
      action: `Replace ${swaps} of your ${meat} chicken meals with a vegetarian meal.`,
      reason: `Standard recipes: chicken meal ${m.kgPerUnit} kg CO2e, vegetarian meal ${v.kgPerUnit} kg CO2e (global average ingredient factors, illustrative recipes).`,
      suggestedActivity: { factorId: 'meal_vegetarian', replaces: 'meal_meat_heavy', quantity: swaps, unit: 'meal' },
      estimatedImpactKg: round3(swaps * (m.kgPerUnit - v.kgPerUnit)),
      impactType: 'reduction',
      impactPeriod: `${days} days`,
      constraints: ['Recipe quantities are illustrative'],
      references: [ref(m), ref(v)],
    });
  }

  const flightKm = qtyBy(['flight_domestic_km']);
  if (flightKm > 0) {
    const c = compare({ baselineFactorId: 'flight_domestic_km', alternativeFactorId: 'rail_long_distance_km', quantity: flightKm });
    add({
      title: 'Consider the train for your next domestic trip',
      action: 'Check train options before booking a short domestic flight.',
      reason: `Flight factor ${c.baseline.factor.kgPerUnit} kg CO2e per passenger-km (UK proxy) vs long-distance rail ${c.alternative.factor.kgPerUnit} kg CO2 (India, 2014-15).`,
      suggestedActivity: { factorId: 'rail_long_distance_km', replaces: 'flight_domestic_km', quantity: round3(flightKm), unit: 'km' },
      estimatedImpactKg: c.differenceKg,
      impactType: c.differenceType,
      impactPeriod: `${days} days`,
      constraints: ['Mixed greenhouse-gas bases (CO2e vs CO2)', 'Train journeys take longer'],
      references: [ref(getFactor('flight_domestic_km')), ref(getFactor('rail_long_distance_km'))],
    });
  }

  if (summary.avoidedKg > 0) {
    add({ title: 'Keep up your climate-positive habits', action: 'Repeat the low-carbon choices you logged this period.', reason: `You logged about ${summary.avoidedKg} kg of estimated avoided emissions compared with your stated baselines. This is an estimate, not a removal.`, suggestedActivity: null, estimatedImpactKg: null, impactPeriod: null, constraints: [], references: [] });
  }

  if (out.length === 0) {
    const top = summary.byCategory[0];
    add({ title: `Look at your ${top?.category ?? 'largest'} emissions`, action: 'Pick one activity in this category and try a lower-carbon alternative this week.', reason: top ? `${top.category} is your largest category at ${top.emittedKg} kg in this period.` : 'This is where most of your footprint comes from.', suggestedActivity: null, estimatedImpactKg: null, impactPeriod: null, constraints: [], references: [] });
  }
  return out.slice(0, 6);
}

// v0.1-compatible helper.
export function deterministicRecommendations(input) {
  return buildCandidates(input).slice(0, 5);
}
