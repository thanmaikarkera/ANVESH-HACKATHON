// Versioned emission factor catalog.
//
// Source of truth: backend/catalog/factors.json and backend/catalog/sources.json.
// Derived factors (recipes, avoided-emission differences) are recomputed at load
// time from the CURRENT versions of the factors they depend on, so a dataset update
// automatically flows into them. Saved activities keep their own snapshot, so
// historical records never change silently.
//
// kind: "emitted" | "avoided" | "removed"
// provenance: verified_primary | secondary | illustrative | derived | definition | user_reported
// geographyStatus: local | national | international_proxy | global_average

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_DIR = path.resolve(here, '../catalog');

const round6 = (n) => Math.round(n * 1e6) / 1e6;

export function loadCatalog(dir = CATALOG_DIR) {
  const { catalogVersion, factors: raw } = JSON.parse(fs.readFileSync(path.join(dir, 'factors.json'), 'utf8'));
  const { sources } = JSON.parse(fs.readFileSync(path.join(dir, 'sources.json'), 'utf8'));
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  const all = raw.map((f) => ({ ...f }));
  const current = new Map();
  for (const f of all) if (f.status === 'current') {
    if (current.has(f.id)) throw new Error(`Duplicate current factor ${f.id}`);
    current.set(f.id, f);
  }

  // Resolve derived values from current versions.
  const resolving = new Set();
  function resolve(f) {
    if (typeof f.value === 'number') return f.value;
    if (resolving.has(f.id)) throw new Error(`Circular derived factor ${f.id}`);
    resolving.add(f.id);
    const d = f.derived;
    const dep = (id) => {
      const x = current.get(id);
      if (!x) throw new Error(`${f.id} depends on missing factor ${id}`);
      resolve(x);
      return x;
    };
    if (d?.type === 'recipe') {
      const parts = Object.entries(d.components).map(([id, kg]) => {
        const x = dep(id);
        return { factorId: id, factorVersion: x.version, kg, kgPerKg: x.value, kgCO2e: round6(kg * x.value) };
      });
      f.value = round6(parts.reduce((s, p) => s + p.kgCO2e, 0));
      f.derivedFrom = parts;
    } else if (d?.type === 'difference') {
      const b = dep(d.baseline);
      const a = d.alternative ? dep(d.alternative) : null;
      const occ = d.baselineOccupancy || 1;
      f.value = round6(b.value / occ - (a ? a.value : 0));
      f.derivedFrom = [
        { role: 'baseline', factorId: b.id, factorVersion: b.version, value: b.value, basis: b.basis, occupancy: occ },
        ...(a ? [{ role: 'alternative', factorId: a.id, factorVersion: a.version, value: a.value, basis: a.basis }] : []),
      ];
      const bases = new Set([b.gasBasis, a?.gasBasis].filter(Boolean));
      f.gasBasis = bases.size === 1 ? [...bases][0] : 'mixed';
      f.datasetId = b.datasetId;
      f.version = `derived(${b.id}@${b.version}${a ? `,${a.id}@${a.version}` : ''})`;
    } else {
      throw new Error(`Factor ${f.id}@${f.version} has no value`);
    }
    resolving.delete(f.id);
    return f.value;
  }
  for (const f of all) if (f.status === 'current' || typeof f.value === 'number') resolve(f);

  const decorate = (f) => {
    const s = f.datasetId ? sourceById.get(f.datasetId) : null;
    return Object.freeze({
      // v0.1 contract fields
      id: f.id,
      label: f.label,
      category: f.category,
      kind: f.kind,
      unit: f.unit,
      kgPerUnit: f.value,
      source: s ? `${s.organization}: ${s.name}` : f.provenance === 'definition' ? 'Definition (zero direct emissions)' : f.provenance === 'user_reported' ? 'User-reported certificate quantity' : 'Illustrative estimate (no authoritative source)',
      assumptions: f.assumptions,
      // v0.2 provenance fields
      version: f.version,
      factorStatus: f.status,
      enabled: f.enabled !== false,
      value: f.value,
      basis: f.basis,
      gasBasis: f.gasBasis,
      datasetId: f.datasetId ?? null,
      datasetName: s?.name ?? null,
      organization: s?.organization ?? null,
      sourceUrl: s?.url ?? null,
      documentUrl: s?.documentUrl ?? null,
      datasetVersion: s?.version ?? null,
      publicationYear: s?.publicationYear ?? null,
      geography: s?.geography ?? 'n/a',
      geographyStatus: f.geographyStatus,
      reference: f.reference,
      methodology: f.methodology,
      systemBoundary: f.systemBoundary,
      provenance: f.provenance,
      ageNote: f.ageNote ?? null,
      retrievedAt: f.retrievedAt ?? null,
      supersededBy: f.supersededBy ?? null,
      derivedFrom: f.derivedFrom ?? null,
      // backward-compatible alias used by v0.1 responses
      status: f.provenance === 'illustrative' ? 'illustrative' : 'documented',
    });
  };

  const allDecorated = all.map(decorate);
  const currentDecorated = allDecorated.filter((f) => f.factorStatus === 'current');
  const byKey = new Map(allDecorated.map((f) => [`${f.id}@${f.version}`, f]));
  const byId = new Map(currentDecorated.map((f) => [f.id, f]));
  return { catalogVersion, sources, all: allDecorated, current: currentDecorated, byId, byKey, sourceById };
}

let catalog = loadCatalog();

export function getCatalog() {
  return catalog;
}

// Test hook.
export function reloadCatalog(dir) {
  catalog = loadCatalog(dir);
  return catalog;
}

export function getFactor(id) {
  const f = catalog.byId.get(id);
  return f && f.enabled ? f : undefined;
}

export function getFactorVersion(id, version) {
  return catalog.byKey.get(`${id}@${version}`);
}

// Kept for v0.1 compatibility: current, enabled factors.
export function listFactors() {
  return catalog.current.filter((f) => f.enabled);
}
