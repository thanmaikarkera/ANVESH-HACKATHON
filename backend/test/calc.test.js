import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateActivity, summarize } from '../src/calc.js';
import { FACTORS } from '../src/factors.js';

test('known inputs produce known kg CO2e', () => {
  assert.equal(calculateActivity({ factorId: 'car_petrol_km', quantity: 10 }).kgCO2e, 1.627); // 10 * 0.16272
  assert.equal(calculateActivity({ factorId: 'electricity_kwh', quantity: 5 }).kgCO2e, 3.635); // 5 * 0.727
  assert.equal(calculateActivity({ factorId: 'bus_km', quantity: 12 }).kgCO2e, 1.246); // 12 * 0.10385
  assert.equal(calculateActivity({ factorId: 'avoided_bus_vs_car_km', quantity: 10 }).kgCO2e, 0.589); // 10 * (0.16272-0.10385)
  assert.equal(calculateActivity({ factorId: 'removal_certificate_kg', quantity: 2.5 }).kgCO2e, 2.5);
});

test('unknown factor throws', () => {
  assert.throws(() => calculateActivity({ factorId: 'nope', quantity: 1 }));
});

test('summary keeps emitted, avoided and removed separate', () => {
  const items = [
    { ...calculateActivity({ factorId: 'car_petrol_km', quantity: 10 }), date: '2026-12-15' },
    { ...calculateActivity({ factorId: 'electricity_kwh', quantity: 5 }), date: '2026-12-16' },
    { ...calculateActivity({ factorId: 'avoided_walk_cycle_vs_car_km', quantity: 4 }), date: '2026-12-16' },
    { ...calculateActivity({ factorId: 'removal_certificate_kg', quantity: 1 }), date: '2026-12-16' },
  ];
  const s = summarize(items);
  assert.equal(s.emittedKg, 5.262); // 1.627 + 3.635
  assert.equal(s.avoidedKg, 0.651); // 4 * 0.16272 = 0.65088
  assert.equal(s.removedKg, 1);
  assert.deepEqual(s.daily.map((d) => d.date), ['2026-12-15', '2026-12-16']);
  assert.equal(s.daily[1].emittedKg, 3.635);
  const energy = s.byCategory.find((c) => c.category === 'energy');
  assert.equal(energy.emittedKg, 3.635);
});

test('every factor has the contract fields and a labeled status', () => {
  const ids = new Set();
  for (const f of FACTORS) {
    for (const k of ['id', 'label', 'category', 'kind', 'unit', 'kgPerUnit', 'source', 'assumptions', 'status']) assert.ok(f[k] !== undefined, `${f.id}.${k}`);
    assert.ok(['emitted', 'avoided', 'removed'].includes(f.kind));
    assert.ok(['documented', 'illustrative'].includes(f.status));
    assert.ok(f.kgPerUnit > 0 && Number.isFinite(f.kgPerUnit));
    if (f.status === 'illustrative') assert.match(f.source, /illustrative/i);
    if (f.kind === 'avoided') assert.match(f.assumptions, /baseline/i);
    assert.ok(!ids.has(f.id)); ids.add(f.id);
  }
});
