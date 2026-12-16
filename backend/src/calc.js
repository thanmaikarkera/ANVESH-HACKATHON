import { getFactor } from './factors.js';

export function round3(n) {
  return Math.round(n * 1000) / 1000;
}

// Deterministic calculation for one activity. The AI never computes totals.
export function calculateActivity({ factorId, quantity }) {
  const factor = getFactor(factorId);
  if (!factor) throw new Error(`Unknown factorId: ${factorId}`);
  return {
    factorId,
    label: factor.label,
    category: factor.category,
    kind: factor.kind,
    quantity,
    unit: factor.unit,
    kgPerUnit: factor.kgPerUnit,
    kgCO2e: round3(quantity * factor.kgPerUnit),
    status: factor.status,
    source: factor.source,
    assumptions: factor.assumptions,
  };
}

const KEY = { emitted: 'emittedKg', avoided: 'avoidedKg', removed: 'removedKg' };
const zero = () => ({ emittedKg: 0, avoidedKg: 0, removedKg: 0 });

function roundAll(o) {
  for (const k of Object.keys(KEY).map((x) => KEY[x])) o[k] = round3(o[k]);
  return o;
}

// Contract summary: emitted, avoided and removed stay separate. Avoided is
// never subtracted from emitted.
export function summarize(activities) {
  const totals = zero();
  const cats = new Map();
  const days = new Map();
  for (const a of activities) {
    const key = KEY[a.kind];
    totals[key] += a.kgCO2e;
    if (!cats.has(a.category)) cats.set(a.category, { category: a.category, ...zero() });
    cats.get(a.category)[key] += a.kgCO2e;
    if (!days.has(a.date)) days.set(a.date, { date: a.date, ...zero() });
    days.get(a.date)[key] += a.kgCO2e;
  }
  return {
    ...roundAll(totals),
    byCategory: [...cats.values()].map(roundAll).sort((x, y) => y.emittedKg - x.emittedKg || x.category.localeCompare(y.category)),
    daily: [...days.values()].map(roundAll).sort((x, y) => x.date.localeCompare(y.date)),
    activityCount: activities.length,
  };
}
