import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { getCatalog, getFactorVersion } from '../src/factors.js';

const D = '2026-12-15';

async function withProfile() {
  const s = await startServer();
  const { body: p } = await s.req('POST', '/api/profile', { name: 'Demo', city: 'Mysuru' });
  return { s, p };
}

test('catalog: every current factor carries the required provenance fields', () => {
  const c = getCatalog();
  const required = ['id', 'version', 'label', 'category', 'value', 'unit', 'basis', 'gasBasis', 'reference', 'methodology', 'systemBoundary', 'assumptions', 'provenance', 'geographyStatus', 'geography'];
  for (const f of c.current) {
    for (const k of required) assert.ok(f[k] !== undefined && f[k] !== null && f[k] !== '', `${f.id}.${k}`);
    if (['verified_primary', 'secondary'].includes(f.provenance)) {
      for (const k of ['datasetName', 'organization', 'sourceUrl', 'datasetVersion', 'publicationYear', 'retrievedAt']) assert.ok(f[k], `${f.id}.${k}`);
    }
    if (f.geographyStatus === 'international_proxy') assert.match(f.assumptions, /proxy/i);
  }
  // UK values are never labelled as Indian data.
  for (const f of c.current.filter((x) => x.datasetId?.startsWith('desnz'))) assert.equal(f.geographyStatus, 'international_proxy');
});

test('catalog: superseded versions are preserved and derived factors follow current versions', () => {
  assert.equal(getFactorVersion('electricity_kwh', 'v1').kgPerUnit, 0.727);
  assert.equal(getFactorVersion('electricity_kwh', 'v2').kgPerUnit, 0.675);
  assert.equal(getFactorVersion('car_petrol_km', 'v1').kgPerUnit, 0.16272);
  const c = getCatalog();
  const avoided = c.byId.get('avoided_bus_vs_car_km');
  assert.equal(avoided.kgPerUnit, 0.124839); // 0.140 - 0.015161
  assert.match(avoided.version, /car_petrol_km@v2,bus_km@v2/);
  assert.equal(c.byId.get('avoided_solar_kwh').kgPerUnit, 0.675);
  assert.equal(c.byId.get('meal_vegetarian').kgPerUnit, 1.1515);
});

test('datasets, v2 factors and validation endpoints', async () => {
  const s = await startServer();
  const ds = await s.req('GET', '/api/v2/datasets');
  assert.ok(ds.body.datasets.find((d) => d.id === 'cea-co2-baseline-v22').currentFactorCount >= 1);
  assert.equal(ds.body.datasets.find((d) => d.id === 'desnz-ghg-2026').retrievedAt, null);
  const all = await s.req('GET', '/api/v2/factors?includeSuperseded=true');
  assert.ok(all.body.factors.some((f) => f.factorStatus === 'superseded'));
  const one = await s.req('GET', '/api/v2/factors/electricity_kwh');
  assert.equal(one.body.current.version, 'v2');
  assert.equal(one.body.versions.length, 2);
  const v = await s.req('GET', '/api/v2/validation');
  assert.equal(v.body.available, true);
  assert.equal(v.body.passed, v.body.total);
  await s.stop();
});

test('activity stores a factor snapshot', async () => {
  const { s, p } = await withProfile();
  const a = await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'electricity_kwh', quantity: 3000, unit: 'Wh', date: D });
  assert.equal(a.status, 201);
  assert.equal(a.body.quantity, 3);
  assert.equal(a.body.kgCO2e, 2.025);
  assert.equal(a.body.factorVersion, 'v2');
  assert.equal(a.body.snapshot.datasetId, 'cea-co2-baseline-v22');
  assert.equal(a.body.snapshot.gasBasis, 'CO2');
  const bad = await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'electricity_kwh', quantity: 3, unit: 'km', date: D });
  assert.equal(bad.status, 400);
  // Idempotent create with clientRequestId.
  const r1 = await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'bus_km', quantity: 5, date: D, clientRequestId: 'req-1' });
  const r2 = await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'bus_km', quantity: 5, date: D, clientRequestId: 'req-1' });
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 200);
  assert.equal(r2.body.duplicate, true);
  assert.equal(r2.body.id, r1.body.id);
  await s.stop();
});

test('Time Machine: monthly and cumulative series, increase shown as increase, read-only', async () => {
  const { s, p } = await withProfile();
  await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'car_petrol_km', quantity: 10, date: D });
  const before = (await s.req('GET', `/api/summary?profileId=${p.id}&from=${D}&to=${D}`)).body;
  const r = await s.req('POST', '/api/v2/scenarios/simulate', { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 10, frequencyPerMonth: 20, months: 3 });
  assert.equal(r.status, 200);
  assert.equal(r.body.type, 'conditional_projection');
  assert.equal(r.body.baseline.monthlyKg, 28);
  assert.equal(r.body.alternative.monthlyKg, 3.032);
  assert.equal(r.body.series.length, 3);
  assert.equal(r.body.series[2].cumulativeBaselineKg, 84);
  assert.equal(r.body.difference.cumulativeKg, 74.903);
  assert.equal(r.body.difference.type, 'reduction');
  assert.ok(r.body.limitations.length >= 3);
  assert.equal(r.body.baseline.factor.factorVersion, 'v2');
  const up = await s.req('POST', '/api/v2/scenarios/simulate', { baselineFactorId: 'bus_km', alternativeFactorId: 'car_petrol_km', quantity: 10, frequencyPerMonth: 4, months: 1 });
  assert.equal(up.body.difference.type, 'increase');
  assert.ok(up.body.difference.cumulativeKg < 0);
  assert.match(up.body.difference.description, /INCREASE/);
  const mixed = await s.req('POST', '/api/v2/scenarios/simulate', { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'metro_km', quantity: 10, frequencyPerMonth: 4, months: 1 });
  assert.ok(mixed.body.warnings.some((w) => /greenhouse-gas bases/.test(w)));
  assert.ok(mixed.body.warnings.some((w) => /proxy/.test(w)));
  for (const body of [
    { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 10, frequencyPerMonth: 4, months: 13 },
    { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'electricity_kwh', quantity: 10, frequencyPerMonth: 4, months: 1 },
    { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'avoided_bus_vs_car_km', quantity: 10, frequencyPerMonth: 4, months: 1 },
    { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: -1, frequencyPerMonth: 4, months: 1 },
  ]) assert.equal((await s.req('POST', '/api/v2/scenarios/simulate', body)).status, 400, JSON.stringify(body));
  const after = (await s.req('GET', `/api/summary?profileId=${p.id}&from=${D}&to=${D}`)).body;
  assert.deepEqual(after, before);
  await s.stop();
});

const OPTIONS = [
  { mode: 'car_petrol', costPerDay: 120, durationMinutes: 25 },
  { mode: 'motorbike', costPerDay: 40, durationMinutes: 22 },
  { mode: 'bus', costPerDay: 30, durationMinutes: 45 },
  { mode: 'walk_cycle', costPerDay: 0, durationMinutes: 70 },
  { mode: 'rail', available: false, costPerDay: 20, durationMinutes: 35 },
];

test('Decision Engine: filters infeasible options and ranks by priority', async () => {
  const s = await startServer();
  const r = await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 12, daysPerMonth: 20, maxTimeMinutes: 60, dailyBudget: 100, priority: 'emissions', currentMode: 'car_petrol', options: OPTIONS });
  assert.equal(r.status, 200);
  const excludedModes = r.body.excluded.map((e) => e.mode).sort();
  assert.deepEqual(excludedModes, ['car_petrol', 'rail', 'walk_cycle']); // budget, unavailable, distance+time
  assert.deepEqual(r.body.ranked.map((x) => x.mode), ['bus', 'motorbike']);
  assert.equal(r.body.ranked[0].dailyKg, 0.182); // 12 x 0.015161
  assert.equal(r.body.ranked[1].dailyKg, 0.383); // 12 x 0.0319
  assert.equal(r.body.ranked[0].vsCurrent.monthlyDifferenceKg, 29.961); // (1.68 - 0.181932) x 20 = 29.96136
  const time = await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 12, maxTimeMinutes: 60, dailyBudget: 100, priority: 'time', options: OPTIONS });
  assert.deepEqual(time.body.ranked.map((x) => x.mode), ['motorbike', 'bus']);
  const cost = await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 5, priority: 'cost', options: OPTIONS.slice(0, 4) });
  assert.deepEqual(cost.body.ranked.map((x) => x.mode), ['walk_cycle', 'bus', 'motorbike', 'car_petrol']);
  const balanced = await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 5, priority: 'balanced', options: OPTIONS.slice(0, 4) });
  assert.equal(balanced.body.ranked.length, 4);
  assert.ok(balanced.body.ranked.every((x, i, a) => i === 0 || a[i - 1].balancedScore <= x.balancedScore + 0.0005));
  await s.stop();
});

test('Decision Engine: ties, missing values and no feasible option', async () => {
  const s = await startServer();
  // Same cost: tie broken by lower emissions.
  const tie = await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 10, priority: 'cost', options: [{ mode: 'car_petrol', costPerDay: 50 }, { mode: 'bus', costPerDay: 50 }] });
  assert.deepEqual(tie.body.ranked.map((x) => x.mode), ['bus', 'car_petrol']);
  // Missing duration goes last for "time" and is reported.
  const miss = await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 10, priority: 'time', options: [{ mode: 'bus' }, { mode: 'motorbike', durationMinutes: 30 }] });
  assert.deepEqual(miss.body.ranked.map((x) => x.mode), ['motorbike', 'bus']);
  assert.deepEqual(miss.body.ranked[1].missingValues.sort(), ['costPerDay', 'durationMinutes']);
  const none = await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 10, maxTimeMinutes: 5, options: [{ mode: 'bus', durationMinutes: 40 }] });
  assert.equal(none.body.noFeasibleOption, true);
  assert.equal(none.body.ranked.length, 0);
  assert.ok(none.body.message);
  assert.equal((await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 10, options: [{ mode: 'teleport' }] })).status, 400);
  assert.equal((await s.req('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 10, options: [{ mode: 'bus' }, { mode: 'bus' }] })).status, 400);
  await s.stop();
});

test('Actions and receipts: planned excluded from totals, atomic confirm, no double counting', async () => {
  const { s, p } = await withProfile();
  const sum = async () => (await s.req('GET', `/api/summary?profileId=${p.id}&from=${D}&to=${D}`)).body;
  const plan = await s.req('POST', '/api/v2/actions', { profileId: p.id, baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 12, plannedDate: D, clientRequestId: 'plan-1' });
  assert.equal(plan.status, 201);
  assert.equal(plan.body.status, 'planned');
  assert.equal(plan.body.plan.evidenceState, 'planned');
  const dupPlan = await s.req('POST', '/api/v2/actions', { profileId: p.id, baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 12, clientRequestId: 'plan-1' });
  assert.equal(dupPlan.body.duplicate, true);
  assert.equal(dupPlan.body.id, plan.body.id);
  assert.equal((await sum()).activityCount, 0);

  const c1 = await s.req('POST', `/api/v2/actions/${plan.body.id}/confirm`, { profileId: p.id, date: D, evidenceRef: 'bus ticket #123', note: 'took the 201 bus' });
  assert.equal(c1.status, 201);
  const rc = c1.body.receipt;
  assert.match(rc.id, /^RCPT-/);
  assert.equal(rc.evidenceState, 'user_reported');
  assert.equal(rc.baseline.kgCO2e, 1.68); // 12 x 0.140
  assert.equal(rc.alternative.kgCO2e, 0.182); // 12 x 0.015161
  assert.equal(rc.differenceKg, 1.498);
  assert.equal(rc.differenceType, 'reduction');
  assert.equal(rc.baseline.factor.factorVersion, 'v2');
  assert.equal(rc.alternative.factor.datasetId, 'india-ghgp-road-2015');
  let s1 = await sum();
  assert.equal(s1.emittedKg, 0.182);
  assert.equal(s1.avoidedKg, 1.498);
  assert.equal(s1.removedKg, 0);

  // Confirming again does not double count.
  const c2 = await s.req('POST', `/api/v2/actions/${plan.body.id}/confirm`, { profileId: p.id, date: D });
  assert.equal(c2.status, 200);
  assert.equal(c2.body.duplicate, true);
  assert.equal(c2.body.receipt.id, rc.id);
  // Concurrent confirms of another action create exactly one receipt.
  const plan2 = await s.req('POST', '/api/v2/actions', { profileId: p.id, baselineFactorId: 'car_petrol_km', alternativeFactorId: 'walk_cycle_km', quantity: 2 });
  const both = await Promise.all([1, 2, 3].map(() => s.req('POST', `/api/v2/actions/${plan2.body.id}/confirm`, { profileId: p.id, date: D })));
  assert.equal(both.filter((x) => x.status === 201).length, 1);
  assert.equal(both.filter((x) => x.body.duplicate === true).length, 2);
  s1 = await sum();
  assert.equal(s1.emittedKg, 0.182);
  assert.equal(s1.avoidedKg, 1.778); // 1.498 + 2 x 0.140
  assert.equal((await s.req('GET', `/api/v2/receipts?profileId=${p.id}`)).body.receipts.length, 2);

  // Linked activities cannot be deleted on their own.
  assert.equal((await s.req('DELETE', `/api/activities/${rc.activityId}?profileId=${p.id}`)).status, 409);
  // Receipt detail and printable HTML.
  const detail = await s.req('GET', `/api/v2/receipts/${rc.id}?profileId=${p.id}`);
  assert.equal(detail.body.id, rc.id);
  const html = await fetch(`${s.base}/api/v2/receipts/${rc.id}?profileId=${p.id}&format=html`);
  assert.match(html.headers.get('content-type'), /text\/html/);
  const page = await html.text();
  assert.match(page, new RegExp(rc.id));
  assert.match(page, /not a carbon credit/);
  const wallet = await s.req('GET', `/api/v2/wallet?profileId=${p.id}`);
  assert.equal(wallet.body.completedActions, 2);
  assert.equal(wallet.body.estimatedAvoidedKg, 1.778);
  await s.stop();
});

test('Actions: increase receipt, cancel, sensor evidence rejected, existing activity linking', async () => {
  const { s, p } = await withProfile();
  const sum = async () => (await s.req('GET', `/api/summary?profileId=${p.id}&from=${D}&to=${D}`)).body;
  const worse = await s.req('POST', '/api/v2/actions', { profileId: p.id, baselineFactorId: 'bus_km', alternativeFactorId: 'car_petrol_km', quantity: 10 });
  const c = await s.req('POST', `/api/v2/actions/${worse.body.id}/confirm`, { profileId: p.id, date: D });
  assert.equal(c.body.receipt.differenceType, 'increase');
  assert.match(c.body.receipt.differenceLabel, /increase/i);
  assert.equal(c.body.avoidedActivity, null);
  const s1 = await sum();
  assert.equal(s1.avoidedKg, 0);
  assert.equal(s1.removedKg, 0);
  assert.equal(s1.emittedKg, 1.4);

  const cancel = await s.req('POST', '/api/v2/actions', { profileId: p.id, baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 3 });
  assert.equal((await s.req('POST', `/api/v2/actions/${cancel.body.id}/cancel`, { profileId: p.id })).body.status, 'cancelled');
  assert.equal((await s.req('POST', `/api/v2/actions/${cancel.body.id}/confirm`, { profileId: p.id, date: D })).status, 409);

  const sensor = await s.req('POST', '/api/v2/actions', { profileId: p.id, baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 3 });
  assert.equal((await s.req('POST', `/api/v2/actions/${sensor.body.id}/confirm`, { profileId: p.id, date: D, evidenceState: 'sensor_observed' })).status, 400);

  // Link an activity the user already logged instead of creating a duplicate.
  const logged = await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'bus_km', quantity: 3, date: D });
  const linked = await s.req('POST', `/api/v2/actions/${sensor.body.id}/confirm`, { profileId: p.id, date: D, existingActivityId: logged.body.id });
  assert.equal(linked.status, 201);
  assert.equal(linked.body.receipt.activityId, logged.body.id);
  const other = await s.req('POST', '/api/v2/actions', { profileId: p.id, baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 3 });
  assert.equal((await s.req('POST', `/api/v2/actions/${other.body.id}/confirm`, { profileId: p.id, date: D, existingActivityId: logged.body.id })).status, 409);
  const s2 = await sum();
  assert.equal(s2.emittedKg, 1.445); // 1.4 + 3 x 0.015161 (not counted twice)
  await s.stop();
});

test('recommendations include deterministic impact and references', async () => {
  const { s, p } = await withProfile();
  await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'car_petrol_km', quantity: 8, date: D });
  await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'electricity_kwh', quantity: 10, date: D });
  const r = await s.req('POST', '/api/recommendations', { profileId: p.id, from: D, to: D });
  assert.equal(r.body.source, 'rule');
  const bus = r.body.recommendations.find((x) => x.suggestedActivity?.factorId === 'bus_km');
  assert.equal(bus.estimatedImpactKg, 0.25); // 2 km x (0.140 - 0.015161) = 0.249678
  assert.ok(bus.references.some((x) => x.type === 'scenario'));
  const elec = r.body.recommendations.find((x) => x.suggestedActivity?.factorId === 'electricity_kwh');
  assert.equal(elec.estimatedImpactKg, 0.675); // 1 kWh x 0.675
  await s.stop();
});
