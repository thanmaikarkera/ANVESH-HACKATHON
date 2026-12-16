import { getFactor } from './factors.js';
import { toCanonical } from './units.js';

export function round3(n) {
  return Math.round(n * 1000) / 1000;
}

// The full provenance snapshot saved with every activity / receipt line.
export function factorSnapshot(f) {
  return {
    factorId: f.id,
    factorVersion: f.version,
    kgPerUnit: f.kgPerUnit,
    unit: f.unit,
    basis: f.basis,
    gasBasis: f.gasBasis,
    datasetId: f.datasetId,
    datasetName: f.datasetName,
    datasetVersion: f.datasetVersion,
    organization: f.organization,
    sourceUrl: f.sourceUrl,
    reference: f.reference,
    geography: f.geography,
    geographyStatus: f.geographyStatus,
    provenance: f.provenance,
    systemBoundary: f.systemBoundary,
    assumptions: f.assumptions,
    derivedFrom: f.derivedFrom,
  };
}

// Deterministic: emissions = quantity (canonical unit) x factor. Never AI.
export function calculateActivity({ factorId, quantity, unit }) {
  const factor = getFactor(factorId);
  if (!factor) throw new Error(`Unknown factorId: ${factorId}`);
  const q = toCanonical(quantity, unit, factor.unit);
  if (q === null) throw new Error(`Unit ${unit} is not compatible with ${factor.unit}`);
  return {
    factorId,
    factorVersion: factor.version,
    label: factor.label,
    category: factor.category,
    kind: factor.kind,
    quantity: q,
    unit: factor.unit,
    inputQuantity: quantity,
    inputUnit: unit ?? factor.unit,
    kgPerUnit: factor.kgPerUnit,
    kgCO2e: round3(q * factor.kgPerUnit),
    gasBasis: factor.gasBasis,
    status: factor.status,
    source: factor.source,
    assumptions: factor.assumptions,
    snapshot: factorSnapshot(factor),
  };
}

const KEY = { emitted: 'emittedKg', avoided: 'avoidedKg', removed: 'removedKg' };
const zero = () => ({ emittedKg: 0, avoidedKg: 0, removedKg: 0 });

function roundAll(o) {
  for (const k of Object.values(KEY)) o[k] = round3(o[k]);
  return o;
}

// emitted, avoided and removed stay independent. Avoided is never subtracted.
export function summarize(activities) {
  const totals = zero();
  const cats = new Map();
  const days = new Map();
  const gas = new Set();
  for (const a of activities) {
    const key = KEY[a.kind];
    totals[key] += a.kgCO2e;
    if (!cats.has(a.category)) cats.set(a.category, { category: a.category, ...zero() });
    cats.get(a.category)[key] += a.kgCO2e;
    if (!days.has(a.date)) days.set(a.date, { date: a.date, ...zero() });
    days.get(a.date)[key] += a.kgCO2e;
    if (a.gasBasis) gas.add(a.gasBasis);
  }
  const gasBases = [...gas].sort();
  return {
    ...roundAll(totals),
    byCategory: [...cats.values()].map(roundAll).sort((x, y) => y.emittedKg - x.emittedKg || x.category.localeCompare(y.category)),
    daily: [...days.values()].map(roundAll).sort((x, y) => x.date.localeCompare(y.date)),
    activityCount: activities.length,
    gasBases,
    gasBasisNote: gasBases.length > 1
      ? 'Totals combine CO2-only factors (Indian grid and transport) with CO2e factors (food, proxies). Treat them as an approximate kg CO2e figure.'
      : null,
  };
}
