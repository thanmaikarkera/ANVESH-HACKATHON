// Runs the validation fixture against the real API (in-process server, in-memory
// database) and writes validation/results.json and docs/VALIDATION_REPORT.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { getCatalog } from '../src/factors.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(fs.readFileSync(path.join(here, 'fixture.json'), 'utf8'));

export async function runValidation() {
  const repo = openDb(':memory:');
  const app = createApp({ repo, env: {} });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  const { id: profileId } = await post('/api/profile', { name: 'Validation', city: 'Test' });
  const cat = getCatalog();
  const results = [];
  for (const c of fixture.cases) {
    let actual;
    let factorUsed = null;
    if (c.type === 'activity') {
      const a = await post('/api/activities', { profileId, factorId: c.factorId, quantity: c.quantity, unit: c.unit, date: '2026-12-16' });
      actual = a.kgCO2e;
      factorUsed = `${a.factorId}@${a.factorVersion} = ${a.kgPerUnit} kg/${a.unit}`;
      if (c.sourceValue !== null && a.kgPerUnit !== c.sourceValue) actual = { error: `catalog value ${a.kgPerUnit} != source ${c.sourceValue}` };
    } else {
      const s = await post('/api/v2/scenarios/simulate', c.request);
      actual = c.field.split('.').reduce((o, k) => o?.[k], s);
      factorUsed = `${s.baseline.factor.factorId}@${s.baseline.factor.factorVersion} vs ${s.alternative.factor.factorId}@${s.alternative.factor.factorVersion}`;
    }
    const ok = typeof actual === 'number';
    const diff = ok ? Math.round((actual - c.expectedKg) * 1e6) / 1e6 : null;
    results.push({ id: c.id, type: c.type, factorId: c.factorId ?? `${c.request.baselineFactorId} vs ${c.request.alternativeFactorId}`, factorUsed, source: c.source, input: c.type === 'activity' ? `${c.quantity} ${c.unit}` : JSON.stringify(c.request), working: c.working, expectedKg: c.expectedKg, actualKg: ok ? actual : null, differenceKg: diff, pass: ok && Math.abs(diff) <= fixture.tolerance, error: ok ? null : actual?.error ?? 'no result' });
  }
  // Food factors must match the downloaded CSV snapshot exactly.
  const csv = fs.readFileSync(path.join(here, '../catalog/raw/owid-ghg-per-kg-poore.csv'), 'utf8').trim().split('\n').slice(1).map((l) => { const i = l.lastIndexOf(','); const j = l.lastIndexOf(',', i - 1); return [l.slice(0, j), Number(l.slice(i + 1))]; });
  const csvMap = new Map(csv);
  const foodChecks = cat.current.filter((f) => f.id.startsWith('food_')).map((f) => {
    const entity = f.reference.match(/row "(.+)"/)[1];
    return { factorId: f.id, entity, catalog: f.kgPerUnit, csv: csvMap.get(entity), pass: csvMap.get(entity) === f.kgPerUnit };
  });
  await new Promise((r) => { server.close(r); server.closeAllConnections(); });
  repo.close();
  return { generatedAt: new Date().toISOString(), catalogVersion: cat.catalogVersion, tolerance: fixture.tolerance, description: fixture.description, passed: results.filter((r) => r.pass).length, total: results.length, results, foodSnapshotChecks: foodChecks };
}

function toMarkdown(r) {
  const lines = [
    '# Validation report',
    '',
    `Generated: ${r.generatedAt} by \`npm run validate\`. Catalog version: ${r.catalogVersion}.`,
    '',
    `**Result: ${r.passed} of ${r.total} arithmetic cases passed** (tolerance ${r.tolerance} kg, for rounding to 3 decimals).`,
    '',
    `> ${r.description}`,
    '',
    '| Case | Factor used | Input | Working (independent) | Expected kg | API kg | Difference | Pass |',
    '|---|---|---|---|---|---|---|---|',
    ...r.results.map((x) => `| ${x.id} | ${x.factorUsed ?? x.factorId} | ${x.input.replace(/\|/g, '/')} | ${x.working} | ${x.expectedKg} | ${x.actualKg ?? x.error} | ${x.differenceKg ?? '-'} | ${x.pass ? 'PASS' : 'FAIL'} |`),
    '',
    '## Sources per case',
    '',
    ...r.results.map((x) => `- ${x.id}: ${x.source}`),
    '',
    '## Food factor snapshot check',
    '',
    `Every catalog food factor was compared with the downloaded OWID CSV snapshot (backend/catalog/raw): ${r.foodSnapshotChecks.filter((c) => c.pass).length} of ${r.foodSnapshotChecks.length} match exactly.`,
    '',
    '## What this does and does not show',
    '',
    '- It shows the API multiplies quantities by the documented factor values, converts units correctly, and computes derived and scenario values as documented.',
    '- It does not show that the factors describe any individual journey, meal or appliance accurately, or that estimates match measured emissions.',
    '- The CEA and India GHG Program values were extracted from the official PDFs by automated text extraction. A person has not yet cross-checked them against the documents (see DATA_SOURCES.md).',
    '',
  ];
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await runValidation();
  fs.writeFileSync(path.join(here, 'results.json'), JSON.stringify(r, null, 2) + '\n');
  fs.writeFileSync(path.join(here, '../../docs/VALIDATION_REPORT.md'), toMarkdown(r));
  console.log(`Validation: ${r.passed}/${r.total} passed; food snapshot ${r.foodSnapshotChecks.filter((c) => c.pass).length}/${r.foodSnapshotChecks.length}`);
  for (const x of r.results) if (!x.pass) console.log('FAIL', x);
  process.exitCode = r.passed === r.total ? 0 : 1;
}
