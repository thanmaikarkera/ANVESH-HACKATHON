import { getFactor } from './factors.js';
import { perPersonKg } from './comparison.js';
import { factorSnapshot, round3 } from './calc.js';
import { badRequest } from './errors.js';

export const TRANSPORT_MODES = {
  car_petrol: 'car_petrol_km',
  car_diesel: 'car_diesel_km',
  car_cng: 'car_cng_km',
  motorbike: 'motorbike_km',
  scooter: 'scooter_km',
  auto_rickshaw: 'auto_rickshaw_cng_km',
  bus: 'bus_km',
  rail: 'rail_km',
  metro: 'metro_km',
  walk_cycle: 'walk_cycle_km',
};
const PRIORITIES = ['emissions', 'cost', 'time', 'balanced'];

export const RANKING_METHOD = [
  '1. Each option has per-person kg CO2e = daily distance x factor / occupancy (vehicle-km factors only).',
  '2. Exclude options that are unavailable, exceed maxTimeMinutes, exceed dailyBudget, or are walk/cycle beyond maxWalkCycleKm.',
  '   A constraint is only checked when both the limit and the option value are provided.',
  '3. Priority "emissions" / "cost" / "time": sort ascending by that criterion; options missing that value go last.',
  '   Priority "balanced": score = mean of min-max normalised emissions, cost and time (0 = best, 1 = worst); a missing value scores 1.',
  '4. Ties (within 0.0005 for the main criterion) break by lower emissions, then lower cost, then shorter time, then mode name alphabetically.',
];

function num(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function validateDecision(body) {
  const errors = [];
  if (!num(body?.dailyDistanceKm) || body.dailyDistanceKm <= 0 || body.dailyDistanceKm > 1000) errors.push({ field: 'dailyDistanceKm', message: 'must be > 0 and <= 1000' });
  if (body?.daysPerMonth !== undefined && (!num(body.daysPerMonth) || body.daysPerMonth <= 0 || body.daysPerMonth > 31)) errors.push({ field: 'daysPerMonth', message: 'must be > 0 and <= 31' });
  for (const k of ['maxTimeMinutes', 'dailyBudget', 'maxWalkCycleKm']) if (body?.[k] !== undefined && body[k] !== null && (!num(body[k]) || body[k] < 0)) errors.push({ field: k, message: 'must be a non-negative number' });
  const priority = body?.priority ?? 'balanced';
  if (!PRIORITIES.includes(priority)) errors.push({ field: 'priority', message: `one of ${PRIORITIES.join(', ')}` });
  if (!Array.isArray(body?.options) || body.options.length === 0 || body.options.length > 12) errors.push({ field: 'options', message: 'provide 1 to 12 options' });
  else body.options.forEach((o, i) => {
    if (!(o?.mode in TRANSPORT_MODES)) errors.push({ field: `options[${i}].mode`, message: `one of ${Object.keys(TRANSPORT_MODES).join(', ')}` });
    for (const k of ['costPerDay', 'durationMinutes']) if (o?.[k] !== undefined && o[k] !== null && (!num(o[k]) || o[k] < 0)) errors.push({ field: `options[${i}].${k}`, message: 'must be a non-negative number or omitted' });
    if (o?.occupancy !== undefined && (!Number.isInteger(o.occupancy) || o.occupancy < 1 || o.occupancy > 60)) errors.push({ field: `options[${i}].occupancy`, message: 'integer 1-60' });
  });
  if (body?.currentMode !== undefined && !(body.currentMode in TRANSPORT_MODES)) errors.push({ field: 'currentMode', message: 'unknown mode' });
  if (errors.length) throw badRequest('Invalid decision request', errors);
  const modes = body.options.map((o) => o.mode);
  if (new Set(modes).size !== modes.length) throw badRequest('Each mode may appear only once', [{ field: 'options', message: 'duplicate mode' }]);
  return { ...body, priority, daysPerMonth: body.daysPerMonth ?? 22, maxWalkCycleKm: body.maxWalkCycleKm ?? 8 };
}

function normalise(values) {
  const known = values.filter((v) => v !== null);
  const min = Math.min(...known);
  const max = Math.max(...known);
  return values.map((v) => (v === null ? 1 : max === min ? 0 : (v - min) / (max - min)));
}

// Intelligent Climate Decision Engine (transport). Deterministic.
export function rankTransport(body) {
  const r = validateDecision(body);
  const evaluated = r.options.map((o) => {
    const f = getFactor(TRANSPORT_MODES[o.mode]);
    const kg = perPersonKg(f, r.dailyDistanceKm, o.occupancy ?? 1);
    const reasons = [];
    const missing = [];
    if (o.available === false) reasons.push('Marked as not available');
    if (o.durationMinutes === undefined || o.durationMinutes === null) missing.push('durationMinutes');
    else if (num(r.maxTimeMinutes) && o.durationMinutes > r.maxTimeMinutes) reasons.push(`Takes ${o.durationMinutes} min, more than the ${r.maxTimeMinutes} min limit`);
    if (o.costPerDay === undefined || o.costPerDay === null) missing.push('costPerDay');
    else if (num(r.dailyBudget) && o.costPerDay > r.dailyBudget) reasons.push(`Costs ${o.costPerDay} per day, more than the ${r.dailyBudget} budget`);
    if (o.mode === 'walk_cycle' && r.dailyDistanceKm > r.maxWalkCycleKm) reasons.push(`${r.dailyDistanceKm} km is beyond the ${r.maxWalkCycleKm} km walking/cycling limit`);
    return {
      mode: o.mode,
      factorId: f.id,
      label: f.label,
      dailyKg: kg,
      monthlyKg: kg * r.daysPerMonth,
      costPerDay: o.costPerDay ?? null,
      durationMinutes: o.durationMinutes ?? null,
      occupancy: f.basis === 'vehicle-km' ? (o.occupancy ?? 1) : null,
      missing,
      reasons,
      factor: factorSnapshot(f),
    };
  });
  const feasible = evaluated.filter((e) => e.reasons.length === 0);
  const excluded = evaluated.filter((e) => e.reasons.length > 0).map((e) => ({ mode: e.mode, label: e.label, reasons: e.reasons }));

  const nE = normalise(feasible.map((e) => e.dailyKg));
  const nC = normalise(feasible.map((e) => e.costPerDay));
  const nT = normalise(feasible.map((e) => e.durationMinutes));
  feasible.forEach((e, i) => { e.score = (nE[i] + nC[i] + nT[i]) / 3; });

  const val = (v) => (v === null ? Infinity : v);
  const key = { emissions: (e) => e.dailyKg, cost: (e) => val(e.costPerDay), time: (e) => val(e.durationMinutes), balanced: (e) => e.score }[r.priority];
  const cmp = (x, y) => {
    const d = key(x) - key(y);
    if (Number.isFinite(d) && Math.abs(d) > 0.0005) return d;
    if (!Number.isFinite(d) && key(x) !== key(y)) return key(x) === Infinity ? 1 : -1;
    return x.dailyKg - y.dailyKg || val(x.costPerDay) - val(y.costPerDay) || val(x.durationMinutes) - val(y.durationMinutes) || x.mode.localeCompare(y.mode);
  };
  feasible.sort(cmp);

  const current = r.currentMode ? evaluated.find((e) => e.mode === r.currentMode) : null;
  const ranked = feasible.map((e, i) => ({
    rank: i + 1,
    mode: e.mode,
    factorId: e.factorId,
    label: e.label,
    dailyKg: round3(e.dailyKg),
    monthlyKg: round3(e.monthlyKg),
    costPerDay: e.costPerDay,
    durationMinutes: e.durationMinutes,
    occupancy: e.occupancy,
    balancedScore: Math.round(e.score * 1000) / 1000,
    missingValues: e.missing,
    vsCurrent: current ? {
      currentMode: current.mode,
      monthlyDifferenceKg: round3(current.monthlyKg - e.monthlyKg),
      type: current.monthlyKg - e.monthlyKg > 1e-9 ? 'reduction' : current.monthlyKg - e.monthlyKg < -1e-9 ? 'increase' : 'none',
    } : null,
    factor: e.factor,
  }));

  return {
    priority: r.priority,
    inputs: { dailyDistanceKm: r.dailyDistanceKm, daysPerMonth: r.daysPerMonth, maxTimeMinutes: r.maxTimeMinutes ?? null, dailyBudget: r.dailyBudget ?? null, maxWalkCycleKm: r.maxWalkCycleKm, currentMode: r.currentMode ?? null },
    ranked,
    excluded,
    recommendation: ranked[0]
      ? { mode: ranked[0].mode, label: ranked[0].label, explanation: explain(ranked[0], r.priority) }
      : null,
    noFeasibleOption: ranked.length === 0,
    message: ranked.length === 0 ? 'No option meets all of your constraints. Relax the time limit or budget, or add another option.' : null,
    method: RANKING_METHOD,
    disclaimer: 'Costs, journey times and availability are your own estimates, not live data. Emission factors come from the cited catalog versions.',
  };
}

function explain(top, priority) {
  const why = { emissions: 'lowest estimated emissions', cost: 'lowest cost you entered', time: 'shortest journey time you entered', balanced: 'best balance of emissions, cost and time' }[priority];
  return `${top.label} ranks first for "${priority}" (${why}): about ${top.dailyKg} kg per day, ${top.monthlyKg} kg per month.`;
}
