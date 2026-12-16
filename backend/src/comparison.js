import { getFactor } from './factors.js';
import { factorSnapshot, round3 } from './calc.js';
import { toCanonical } from './units.js';
import { badRequest } from './errors.js';

// Per-person kg CO2e for one trip/unit of an emitted factor.
// vehicle-km factors are divided by occupancy; passenger-km factors already
// include average occupancy, so occupancy must not be applied again.
export function perPersonKg(factor, quantity, occupancy = 1) {
  const occ = factor.basis === 'vehicle-km' ? occupancy : 1;
  return (quantity * factor.kgPerUnit) / occ;
}

export function requireComparableFactor(id, field) {
  const f = getFactor(id);
  if (!f) throw badRequest(`Unknown ${field}`, [{ field, message: 'must be an enabled factor id from GET /api/factors' }]);
  if (f.kind !== 'emitted') throw badRequest(`${field} must be an emitted-activity factor`, [{ field, message: 'avoided and removed factors cannot be used as a baseline or an alternative' }]);
  return f;
}

// Compares one baseline and one alternative for the same quantity.
// Estimated difference = baseline - alternative. A negative difference is an
// emissions INCREASE, never a removal.
export function compare({ baselineFactorId, alternativeFactorId, quantity, unit, baselineOccupancy = 1, alternativeOccupancy = 1 }) {
  const b = requireComparableFactor(baselineFactorId, 'baselineFactorId');
  const a = requireComparableFactor(alternativeFactorId, 'alternativeFactorId');
  if (b.unit !== a.unit) throw badRequest('Baseline and alternative use different units and cannot be compared', [{ field: 'alternativeFactorId', message: `${b.unit} vs ${a.unit}` }]);
  const q = toCanonical(quantity, unit, b.unit);
  if (q === null) throw badRequest(`unit ${unit} is not compatible with ${b.unit}`, [{ field: 'unit', message: 'incompatible unit' }]);
  const baselineKg = perPersonKg(b, q, baselineOccupancy);
  const alternativeKg = perPersonKg(a, q, alternativeOccupancy);
  const diff = baselineKg - alternativeKg;
  const warnings = [];
  if (b.gasBasis !== a.gasBasis) warnings.push(`Baseline is ${b.gasBasis} and alternative is ${a.gasBasis}; the difference mixes greenhouse-gas bases.`);
  if (b.systemBoundary !== a.systemBoundary) warnings.push('Baseline and alternative factors use different system boundaries (see each factor).');
  for (const f of [b, a]) {
    if (f.geographyStatus === 'international_proxy') warnings.push(`${f.label} uses a ${f.geography} factor as an international proxy.`);
    if (f.provenance === 'illustrative') warnings.push(`${f.label} uses an illustrative factor.`);
  }
  return {
    quantity: q,
    unit: b.unit,
    baseline: { factorId: b.id, label: b.label, kgCO2e: round3(baselineKg), occupancy: b.basis === 'vehicle-km' ? baselineOccupancy : null, factor: factorSnapshot(b) },
    alternative: { factorId: a.id, label: a.label, kgCO2e: round3(alternativeKg), occupancy: a.basis === 'vehicle-km' ? alternativeOccupancy : null, factor: factorSnapshot(a) },
    differenceKg: round3(diff),
    differenceType: diff > 1e-9 ? 'reduction' : diff < -1e-9 ? 'increase' : 'none',
    warnings,
    raw: { baselineKg, alternativeKg, diff },
  };
}
