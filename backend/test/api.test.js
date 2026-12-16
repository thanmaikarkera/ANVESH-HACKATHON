import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from './helpers.js';

const D1 = '2026-12-14';
const D2 = '2026-12-15';

test('health', async () => {
  const s = await startServer();
  assert.deepEqual((await s.req('GET', '/api/health')).body, { ok: true });
  await s.stop();
});

test('profile create and fetch; validation and 404', async () => {
  const s = await startServer();
  const c = await s.req('POST', '/api/profile', { name: ' Demo ', city: 'Mysuru' });
  assert.equal(c.status, 201);
  assert.equal(c.body.name, 'Demo');
  assert.equal(c.body.city, 'Mysuru');
  assert.ok(c.body.id);
  const g = await s.req('GET', `/api/profile/${c.body.id}`);
  assert.deepEqual(g.body, c.body);
  const bad = await s.req('POST', '/api/profile', { name: '', city: 5 });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
  assert.equal(bad.body.error.details.length, 2);
  assert.equal((await s.req('GET', '/api/profile/missing')).status, 404);
  const badJson = await s.req('POST', '/api/profile', '{bad');
  assert.equal(badJson.status, 400);
  assert.equal(badJson.body.error.code, 'INVALID_JSON');
  await s.stop();
});

test('factors catalog', async () => {
  const s = await startServer();
  const r = await s.req('GET', '/api/factors');
  assert.ok(r.body.factors.length >= 10);
  assert.ok(r.body.factors.some((f) => f.kind === 'avoided'));
  await s.stop();
});

test('activity rejects invalid input', async () => {
  const s = await startServer();
  const { body: p } = await s.req('POST', '/api/profile', { name: 'A', city: 'Mysuru' });
  const cases = [
    { profileId: p.id, factorId: 'car_petrol_km', quantity: -1, date: D1 },
    { profileId: p.id, factorId: 'car_petrol_km', quantity: 0, date: D1 },
    { profileId: p.id, factorId: 'car_petrol_km', quantity: '5', date: D1 },
    { profileId: p.id, factorId: 'car_petrol_km', quantity: 1e9, date: D1 },
    { profileId: p.id, factorId: 'unknown', quantity: 1, date: D1 },
    { profileId: p.id, factorId: 'car_petrol_km', quantity: 1, date: '2026-02-30' },
    { profileId: p.id, factorId: 'car_petrol_km', quantity: 1 },
    { factorId: 'car_petrol_km', quantity: 1, date: D1 },
  ];
  for (const body of cases) {
    const r = await s.req('POST', '/api/activities', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
  }
  // JSON cannot carry NaN/Infinity; they arrive as null and must be rejected.
  const nan = await s.req('POST', '/api/activities', `{"profileId":"${p.id}","factorId":"car_petrol_km","quantity":null,"date":"${D1}"}`);
  assert.equal(nan.status, 400);
  const ghost = await s.req('POST', '/api/activities', { profileId: 'ghost', factorId: 'car_petrol_km', quantity: 1, date: D1 });
  assert.equal(ghost.status, 404);
  await s.stop();
});

test('log, list, summarize and delete activities', async () => {
  const s = await startServer();
  const { body: p } = await s.req('POST', '/api/profile', { name: 'A', city: 'Mysuru' });
  const { body: other } = await s.req('POST', '/api/profile', { name: 'B', city: 'Pune' });
  const a1 = await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'car_petrol_km', quantity: 10, date: D1 });
  assert.equal(a1.status, 201);
  assert.equal(a1.body.kgCO2e, 1.4); // 10 x 0.140 (India GHG Program)
  assert.equal(a1.body.kind, 'emitted');
  for (const k of ['id', 'profileId', 'factorId', 'label', 'category', 'kind', 'quantity', 'unit', 'kgCO2e', 'date', 'source', 'assumptions']) assert.ok(k in a1.body, k);
  await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'electricity_kwh', quantity: 5, date: D2 });
  await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'avoided_walk_cycle_vs_car_km', quantity: 4, date: D2 });
  await s.req('POST', '/api/activities', { profileId: other.id, factorId: 'car_petrol_km', quantity: 100, date: D2 });

  const list = await s.req('GET', `/api/activities?profileId=${p.id}&from=${D1}&to=${D2}`);
  assert.equal(list.body.activities.length, 3);
  const onlyD2 = await s.req('GET', `/api/activities?profileId=${p.id}&from=${D2}&to=${D2}`);
  assert.equal(onlyD2.body.activities.length, 2);

  const sum = await s.req('GET', `/api/summary?profileId=${p.id}&from=${D1}&to=${D2}`);
  assert.equal(sum.body.emittedKg, 4.775); // 1.4 + 5 x 0.675
  assert.equal(sum.body.avoidedKg, 0.56); // 4 x (0.140 - 0)
  assert.equal(sum.body.removedKg, 0);
  assert.deepEqual(sum.body.daily, [
    { date: D1, emittedKg: 1.4, avoidedKg: 0, removedKg: 0 },
    { date: D2, emittedKg: 3.375, avoidedKg: 0.56, removedKg: 0 },
  ]);

  // Another profile cannot delete this activity.
  assert.equal((await s.req('DELETE', `/api/activities/${a1.body.id}?profileId=${other.id}`)).status, 404);
  const del = await s.req('DELETE', `/api/activities/${a1.body.id}?profileId=${p.id}`);
  assert.deepEqual(del.body, { ok: true });
  assert.equal((await s.req('DELETE', `/api/activities/${a1.body.id}?profileId=${p.id}`)).status, 404);
  const after = await s.req('GET', `/api/summary?profileId=${p.id}&from=${D1}&to=${D2}`);
  assert.equal(after.body.emittedKg, 3.375);

  const badRange = await s.req('GET', `/api/summary?profileId=${p.id}&from=${D2}&to=${D1}`);
  assert.equal(badRange.status, 400);
  await s.stop();
});

test('calculate preview does not store anything', async () => {
  const s = await startServer();
  const { body: p } = await s.req('POST', '/api/profile', { name: 'A', city: 'Mysuru' });
  const r = await s.req('POST', '/api/calculate', { activities: [{ factorId: 'car_petrol_km', quantity: 10 }, { factorId: 'avoided_solar_kwh', quantity: 2 }] });
  assert.equal(r.status, 200);
  assert.equal(r.body.emittedKg, 1.4);
  assert.equal(r.body.avoidedKg, 1.35); // 2 x 0.675
  assert.equal((await s.req('POST', '/api/calculate', { activities: [] })).status, 400);
  const list = await s.req('GET', `/api/activities?profileId=${p.id}`);
  assert.equal(list.body.activities.length, 0);
  await s.stop();
});

test('activities persist after a server restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anvesh-'));
  const dbFile = path.join(dir, 'test.db');
  let s = await startServer({ dbFile });
  const { body: p } = await s.req('POST', '/api/profile', { name: 'A', city: 'Mysuru' });
  await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'bus_km', quantity: 12, date: D1 });
  await s.stop();

  s = await startServer({ dbFile });
  assert.equal((await s.req('GET', `/api/profile/${p.id}`)).body.name, 'A');
  const list = await s.req('GET', `/api/activities?profileId=${p.id}`);
  assert.equal(list.body.activities.length, 1);
  assert.equal(list.body.activities[0].kgCO2e, 0.182); // 12 x 0.015161
  await s.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('unknown /api route returns structured 404', async () => {
  const s = await startServer();
  const r = await s.req('GET', '/api/nope');
  assert.equal(r.status, 404);
  assert.equal(r.body.error.code, 'NOT_FOUND');
  await s.stop();
});
