import { compare } from './comparison.js';
import { round3 } from './calc.js';
import { badRequest } from './errors.js';

const LIMITATIONS = [
  'This is a conditional projection based on the inputs you entered, not a prediction of your actual future emissions.',
  'It assumes the same quantity and frequency every month, with no seasonal or behavioural change.',
  'Factors are averages for the stated geography and year; your vehicle, route and occupancy may differ.',
  'The simulation is read-only and does not change any logged activity or total.',
];

export function validateScenario(body) {
  const errors = [];
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  if (typeof body?.baselineFactorId !== 'string') errors.push({ field: 'baselineFactorId', message: 'required' });
  if (typeof body?.alternativeFactorId !== 'string') errors.push({ field: 'alternativeFactorId', message: 'required' });
  if (!num(body?.quantity) || body.quantity <= 0 || body.quantity > 10000) errors.push({ field: 'quantity', message: 'quantity per occurrence must be > 0 and <= 10000' });
  if (!num(body?.frequencyPerMonth) || body.frequencyPerMonth <= 0 || body.frequencyPerMonth > 100) errors.push({ field: 'frequencyPerMonth', message: 'must be > 0 and <= 100' });
  if (!Number.isInteger(body?.months) || body.months < 1 || body.months > 12) errors.push({ field: 'months', message: 'must be an integer from 1 to 12' });
  for (const k of ['baselineOccupancy', 'alternativeOccupancy']) {
    if (body?.[k] !== undefined && (!Number.isInteger(body[k]) || body[k] < 1 || body[k] > 60)) errors.push({ field: k, message: 'must be an integer from 1 to 60' });
  }
  if (errors.length) throw badRequest('Invalid scenario', errors);
  return body;
}

// Carbon Time Machine: deterministic, read-only.
export function simulate(body) {
  const s = validateScenario(body);
  const c = compare(s);
  const monthlyBaseline = c.raw.baselineKg * s.frequencyPerMonth;
  const monthlyAlternative = c.raw.alternativeKg * s.frequencyPerMonth;
  const series = [];
  for (let m = 1; m <= s.months; m++) {
    series.push({
      month: m,
      baselineKg: round3(monthlyBaseline),
      alternativeKg: round3(monthlyAlternative),
      cumulativeBaselineKg: round3(monthlyBaseline * m),
      cumulativeAlternativeKg: round3(monthlyAlternative * m),
      cumulativeDifferenceKg: round3((monthlyBaseline - monthlyAlternative) * m),
    });
  }
  const totalDiff = (monthlyBaseline - monthlyAlternative) * s.months;
  return {
    type: 'conditional_projection',
    inputs: { baselineFactorId: s.baselineFactorId, alternativeFactorId: s.alternativeFactorId, quantity: c.quantity, unit: c.unit, frequencyPerMonth: s.frequencyPerMonth, months: s.months, baselineOccupancy: c.baseline.occupancy, alternativeOccupancy: c.alternative.occupancy },
    perOccurrence: { baselineKg: c.baseline.kgCO2e, alternativeKg: c.alternative.kgCO2e, differenceKg: c.differenceKg },
    baseline: { label: c.baseline.label, monthlyKg: round3(monthlyBaseline), cumulativeKg: round3(monthlyBaseline * s.months), factor: c.baseline.factor },
    alternative: { label: c.alternative.label, monthlyKg: round3(monthlyAlternative), cumulativeKg: round3(monthlyAlternative * s.months), factor: c.alternative.factor },
    difference: {
      monthlyKg: round3(monthlyBaseline - monthlyAlternative),
      cumulativeKg: round3(totalDiff),
      type: c.differenceType,
      description: c.differenceType === 'reduction'
        ? `Estimated ${round3(totalDiff)} kg lower than the baseline over ${s.months} month(s).`
        : c.differenceType === 'increase'
          ? `Estimated emissions INCREASE of ${round3(-totalDiff)} kg compared with the baseline over ${s.months} month(s).`
          : 'No estimated difference.',
    },
    series,
    formula: 'monthly = quantity x factor / occupancy (vehicle-km only) x frequencyPerMonth; cumulative(m) = monthly x m; difference = baseline - alternative',
    assumptions: [
      `Vehicle-km factors divided by occupancy (baseline ${c.baseline.occupancy ?? 'n/a'}, alternative ${c.alternative.occupancy ?? 'n/a'}); passenger-km factors already include average occupancy.`,
      c.baseline.factor.assumptions,
      c.alternative.factor.assumptions,
    ],
    warnings: c.warnings,
    limitations: LIMITATIONS,
  };
}
