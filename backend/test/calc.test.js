import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateActivity, summarize } from '../src/calc.js';
import { listFactors } from '../src/factors.js';
const FACTORS = listFactors();

test('known inputs produce known kg CO2e', () => {
  assert.equal(calculateActivity({ factorId: 'car_petrol_km', quantity: 10 }).kgCO2e, 1.4); // 10 * 0.140
  assert.equal(calculateActivity({ factorId: 'electricity_kwh', quantity: 5 }).kgCO2e, 3.375); // 5 * 0.675
  assert.equal(calculateActivity({ factorId: 'bus_km', quantity: 12 }).kgCO2e, 0.182); // 12 * 0.015161
  assert.equal(calculateActivity({ factorId: 'avoided_bus_vs_car_km', quantity: 10 }).kgCO2e, 1.248); // 10 * (0.140-0.015161)
  assert.equal(calculateActivity({ factorId: 'electricity_kwh', quantity: 500, unit: 'Wh' }).kgCO2e, 0.338); // 0.5 kWh * 0.675
  assert.throws(() => calculateActivity({ factorId: 'electricity_kwh', quantity: 1, unit: 'km' }));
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
  assert.equal(s.emittedKg, 4.775); // 1.4 + 3.375
  assert.equal(s.avoidedKg, 0.56); // 4 * 0.140
  assert.equal(s.removedKg, 1);
  assert.deepEqual(s.daily.map((d) => d.date), ['2026-12-15', '2026-12-16']);
  assert.equal(s.daily[1].emittedKg, 3.375);
  const energy = s.byCategory.find((c) => c.category === 'energy');
  assert.equal(energy.emittedKg, 3.375);
});

test('every factor has the contract fields and a labeled status', () => {
  const ids = new Set();
  for (const f of FACTORS) {
    for (const k of ['id', 'label', 'category', 'kind', 'unit', 'kgPerUnit', 'source', 'assumptions', 'status']) assert.ok(f[k] !== undefined, `${f.id}.${k}`);
    assert.ok(['emitted', 'avoided', 'removed'].includes(f.kind));
    assert.ok(['documented', 'illustrative'].includes(f.status));
    assert.ok(f.kgPerUnit >= 0 && Number.isFinite(f.kgPerUnit));
    if (f.kgPerUnit === 0) assert.equal(f.provenance, 'definition');
    if (f.kind === 'avoided') assert.match(f.assumptions, /baseline/i);
    assert.ok(!ids.has(f.id)); ids.add(f.id);
  }
});
