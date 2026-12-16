import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { signIdToken, signWithWrongKey, testVerifier, CLIENT_ID } from './google.js';

const ENV = { GOOGLE_CLIENT_ID: CLIENT_ID };
const D = '2026-12-15';

// Minimal cookie-aware client.
async function boot(opts = {}) {
  const repo = openDb(opts.dbFile ?? ':memory:');
  const app = createApp({ repo, env: { ...ENV, ...(opts.env || {}) }, googleVerifier: opts.noVerifier ? undefined : testVerifier() });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  server.unref();
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    const jar = {};
    let csrf = null;
    const c = async (method, p, body, { headers = {}, noCsrf = false } = {}) => {
      const h = { ...headers };
      if (body !== undefined) h['Content-Type'] = 'application/json';
      const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
      if (cookie) h.Cookie = cookie;
      if (csrf && !noCsrf && method !== 'GET') h['X-CSRF-Token'] = csrf;
      const res = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const sc of res.headers.getSetCookie()) {
        const [kv] = sc.split(';');
        const [k, v] = kv.split('=');
        if (/Expires=Thu, 01 Jan 1970/.test(sc) || v === '') delete jar[k]; else jar[k] = v;
      }
      const text = await res.text();
      const json = text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text;
      if (json?.csrfToken) csrf = json.csrfToken;
      return { status: res.status, body: json, headers: res.headers };
    };
    c.jar = jar;
    c.setCsrf = (v) => { csrf = v; };
    return c;
  };
  const stop = () => new Promise((r) => { server.close(() => { repo.close(); r(); }); server.closeAllConnections(); });
  return { client, stop, repo };
}

test('Google sign-in: new user, onboarding, returning user, cookie flags', async () => {
  const s = await boot();
  const c = s.client();
  const r = await c('POST', '/api/auth/google', { credential: signIdToken() });
  assert.equal(r.status, 200);
  assert.equal(r.body.newUser, true);
  assert.equal(r.body.needsOnboarding, true);
  assert.equal(r.body.user.email, 'student@example.com');
  const setCookie = r.headers.getSetCookie().join('\n');
  assert.match(setCookie, /cc_session=[^;]+;.*HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.doesNotMatch(setCookie.split('\n').find((x) => x.startsWith('cc_csrf')), /HttpOnly/);

  // Personal endpoints need onboarding first.
  assert.equal((await c('GET', '/api/activities')).status, 409);
  const ob = await c('POST', '/api/auth/onboarding', { name: 'Asha', city: 'Mysuru' });
  assert.equal(ob.status, 200);
  assert.equal(ob.body.profile.name, 'Asha');
  assert.equal(ob.body.needsOnboarding, false);
  const act = await c('POST', '/api/activities', { factorId: 'bus_km', quantity: 10, date: D });
  assert.equal(act.status, 201);

  // Returning user (new browser) gets the same profile and data.
  const c2 = s.client();
  const r2 = await c2('POST', '/api/auth/google', { credential: signIdToken({ name: 'Renamed' }) });
  assert.equal(r2.body.newUser, false);
  assert.equal(r2.body.needsOnboarding, false);
  assert.equal(r2.body.profile.id, ob.body.profile.id);
  assert.equal((await c2('GET', '/api/activities')).body.activities.length, 1);
  await s.stop();
});

test('invalid, expired, wrong-audience, wrong-issuer and wrong-signature tokens are rejected', async () => {
  const s = await boot();
  const c = s.client();
  const now = Math.floor(Date.now() / 1000);
  const bad = [
    signIdToken({ exp: now - 600, iat: now - 4000 }),
    signIdToken({ aud: 'someone-else.apps.googleusercontent.com' }),
    signIdToken({ iss: 'https://evil.example.com' }),
    signWithWrongKey(),
    'not-a-jwt-token-at-all-xxxxxxxx',
  ];
  for (const credential of bad) {
    const r = await c('POST', '/api/auth/google', { credential });
    assert.equal(r.status, 401, credential.slice(0, 30));
    assert.equal(r.body.error.code, 'INVALID_TOKEN');
  }
  assert.equal((await c('POST', '/api/auth/google', {})).status, 400);
  assert.equal(Object.keys(c.jar).length, 0);
  await s.stop();
});

test('Google sign-in not configured -> 503', async () => {
  const s = await boot({ env: { GOOGLE_CLIENT_ID: '' }, noVerifier: true });
  const r = await s.client()('POST', '/api/auth/google', { credential: signIdToken() });
  assert.equal(r.status, 503);
  assert.equal(r.body.error.code, 'AUTH_NOT_CONFIGURED');
  await s.stop();
});

test('CSRF token required for cookie-authenticated writes', async () => {
  const s = await boot();
  const c = s.client();
  await c('POST', '/api/auth/google', { credential: signIdToken() });
  const noToken = await c('POST', '/api/auth/onboarding', { name: 'A', city: 'B' }, { noCsrf: true });
  assert.equal(noToken.status, 403);
  assert.equal(noToken.body.error.code, 'CSRF_FAILED');
  c.setCsrf('wrong-token-value-wrong-token-v');
  assert.equal((await c('POST', '/api/auth/onboarding', { name: 'A', city: 'B' })).status, 403);
  await s.stop();
});

test('cross-user isolation and client-supplied profileId is not trusted', async () => {
  const s = await boot();
  const alice = s.client();
  const bob = s.client();
  await alice('POST', '/api/auth/google', { credential: signIdToken({ sub: 'alice-sub', email: 'a@example.com' }) });
  const { body: aProf } = await alice('POST', '/api/auth/onboarding', { name: 'Alice', city: 'Mysuru' });
  await bob('POST', '/api/auth/google', { credential: signIdToken({ sub: 'bob-sub', email: 'b@example.com' }) });
  await bob('POST', '/api/auth/onboarding', { name: 'Bob', city: 'Pune' });
  const a = await alice('POST', '/api/activities', { factorId: 'car_petrol_km', quantity: 10, date: D });
  const aliceId = aProf.profile.id;

  // Bob cannot reach Alice's data by passing her profileId.
  assert.equal((await bob('GET', `/api/activities?profileId=${aliceId}`)).status, 403);
  assert.equal((await bob('GET', `/api/summary?profileId=${aliceId}`)).status, 403);
  assert.equal((await bob('POST', '/api/activities', { profileId: aliceId, factorId: 'bus_km', quantity: 1, date: D })).status, 403);
  assert.equal((await bob('DELETE', `/api/activities/${a.body.id}`)).status, 404);
  assert.equal((await bob('GET', '/api/activities')).body.activities.length, 0);
  // Anonymous legacy access by ID cannot reach account profiles either.
  const anon = s.client();
  assert.equal((await anon('GET', `/api/activities?profileId=${aliceId}`)).status, 404);
  assert.equal((await anon('GET', `/api/profile/${aliceId}`)).status, 404);
  assert.equal((await anon('GET', '/api/v2/receipts')).status, 401);
  await s.stop();
});

test('guest mode is isolated from accounts and from other guests', async () => {
  const s = await boot();
  const alice = s.client();
  await alice('POST', '/api/auth/google', { credential: signIdToken({ sub: 'alice' }) });
  const { body: ap } = await alice('POST', '/api/auth/onboarding', { name: 'Alice', city: 'Mysuru' });
  await alice('POST', '/api/activities', { factorId: 'car_petrol_km', quantity: 10, date: D });
  const g1 = s.client();
  const g = await g1('POST', '/api/auth/guest', {});
  assert.equal(g.status, 201);
  assert.equal(g.body.kind, 'guest');
  assert.equal((await g1('GET', '/api/activities')).body.activities.length, 0);
  assert.equal((await g1('GET', `/api/activities?profileId=${ap.profile.id}`)).status, 403);
  await g1('POST', '/api/activities', { factorId: 'bus_km', quantity: 5, date: D });
  const g2 = s.client();
  await g2('POST', '/api/auth/guest', {});
  assert.equal((await g2('GET', '/api/activities')).body.activities.length, 0);
  assert.equal((await g2('GET', `/api/activities?profileId=${g.body.profile.id}`)).status, 403);
  // Guest profiles are not reachable through legacy profileId access.
  assert.equal((await s.client()('GET', `/api/activities?profileId=${g.body.profile.id}`)).status, 404);
  await s.stop();
});

test('logout ends the session', async () => {
  const s = await boot();
  const c = s.client();
  await c('POST', '/api/auth/google', { credential: signIdToken() });
  await c('POST', '/api/auth/onboarding', { name: 'A', city: 'B' });
  const stolen = { ...c.jar };
  const out = await c('POST', '/api/auth/logout', {});
  assert.deepEqual(out.body, { ok: true });
  assert.equal((await c('GET', '/api/auth/me')).body.authenticated, false);
  // The old cookie value no longer works even if replayed.
  const replay = s.client();
  Object.assign(replay.jar, stolen);
  assert.equal((await replay('GET', '/api/activities')).status, 400); // anonymous now: legacy v0.1 route asks for profileId
  assert.equal((await replay('GET', '/api/me/profile')).status, 401);
  await s.stop();
});

test('expired sessions are rejected', async () => {
  const s = await boot({ env: { SESSION_TTL_HOURS: '0.0000001' } });
  const c = s.client();
  await c('POST', '/api/auth/google', { credential: signIdToken() });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await c('GET', '/api/auth/me')).body.authenticated, false);
  await s.stop();
});

test('migration from the HC-01 schema keeps existing rows', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-mig-'));
  const file = path.join(dir, 'old.db');
  // Build a database with the exact HC-01 schema and one record.
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE profiles (id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE activities (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, factor_id TEXT NOT NULL, label TEXT NOT NULL, category TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('emitted','avoided','removed')), quantity REAL NOT NULL CHECK (quantity > 0), unit TEXT NOT NULL, kg_per_unit REAL NOT NULL, kg_co2e REAL NOT NULL,
      date TEXT NOT NULL, source TEXT NOT NULL, assumptions TEXT, status TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL);
    INSERT INTO profiles VALUES ('p-old', 'Old', 'Mysuru', '2026-12-16T00:00:00Z');
    INSERT INTO activities VALUES ('a-old', 'p-old', 'car_petrol_km', 'Car (petrol)', 'transport', 'emitted', 10, 'km', 0.16272, 1.627, '2026-12-15', 'DESNZ 2025', null, 'documented', null, '2026-12-16T00:00:00Z');`);
  old.close();
  const s = await boot({ dbFile: file });
  const anon = s.client();
  const list = await anon('GET', '/api/activities?profileId=p-old');
  assert.equal(list.status, 200);
  assert.equal(list.body.activities.length, 1);
  // Historical calculation is preserved, not recomputed with the new factor.
  assert.equal(list.body.activities[0].kgCO2e, 1.627);
  assert.equal(list.body.activities[0].kgPerUnit, 0.16272);
  assert.equal(list.body.activities[0].factorVersion, 'v1');
  await s.stop();
  // Re-opening is idempotent.
  const again = openDb(file);
  again.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('full demo flow: sign in -> log -> simulate -> compare -> plan -> confirm -> receipt -> dashboard', async () => {
  const s = await boot();
  const c = s.client();
  await c('POST', '/api/auth/google', { credential: signIdToken({ sub: 'demo-user' }) });
  await c('POST', '/api/auth/onboarding', { name: 'Demo Student', city: 'Mysuru' });
  // 1. Baseline activity: 12 km by petrol car.
  const base = await c('POST', '/api/activities', { factorId: 'car_petrol_km', quantity: 12, date: D });
  assert.equal(base.body.kgCO2e, 1.68);
  // 2. Simulate switching to the bus 20 times a month for 6 months.
  const sim = await c('POST', '/api/v2/scenarios/simulate', { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 12, frequencyPerMonth: 20, months: 6 });
  assert.equal(sim.body.difference.cumulativeKg, 179.768); // (33.6 - 3.63864) x 6 = 179.76816
  // 3. Compare options.
  const dec = await c('POST', '/api/v2/decisions/transport', { dailyDistanceKm: 12, priority: 'emissions', currentMode: 'car_petrol', options: [{ mode: 'car_petrol' }, { mode: 'bus' }, { mode: 'motorbike' }] });
  assert.equal(dec.body.recommendation.mode, 'bus');
  // 4. Adopt the action.
  const plan = await c('POST', '/api/v2/actions', { baselineFactorId: 'car_petrol_km', alternativeFactorId: 'bus_km', quantity: 12, plannedDate: '2026-12-16' });
  const before = (await c('GET', `/api/summary?from=${D}&to=2026-12-16`)).body;
  assert.equal(before.emittedKg, 1.68);
  // 5. Confirm it was done.
  const conf = await c('POST', `/api/v2/actions/${plan.body.id}/confirm`, { date: '2026-12-16' });
  assert.equal(conf.status, 201);
  // 6. Receipt in the wallet.
  const receipts = await c('GET', '/api/v2/receipts');
  assert.equal(receipts.body.receipts.length, 1);
  assert.equal(receipts.body.receipts[0].differenceKg, 1.498);
  // 7. Dashboard reflects it, with ledgers kept separate.
  const after = (await c('GET', `/api/summary?from=${D}&to=2026-12-16`)).body;
  assert.equal(after.emittedKg, 1.862); // 1.68 + 0.182
  assert.equal(after.avoidedKg, 1.498);
  assert.equal(after.removedKg, 0);
  assert.equal(after.daily.length, 2);
  await s.stop();
});
