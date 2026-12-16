import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { parseRecommendations, buildPrompt } from '../src/recommendations/ai.js';

// NOTE: these tests use a MOCKED fetch for the provider. They verify request
// handling, output validation and fallback logic, not a live Groq/Gemini call.

const D = '2026-12-15';
const GOOD = { recommendations: [{ candidateId: 'c1', title: 'Ride the bus', action: 'Take the bus twice a week.', reason: 'Transport is your largest category.', estimatedImpactKg: 9999 }] };

function groqMock(reply, { status = 200, delayMs = 0, onCall } = {}) {
  return async (url, init) => {
    onCall?.(url, init);
    if (delayMs) await new Promise((r, j) => { const t = setTimeout(r, delayMs); init.signal?.addEventListener('abort', () => { clearTimeout(t); j(init.signal.reason); }); });
    return new Response(JSON.stringify({ choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }] }), { status });
  };
}

async function setup(opts) {
  const s = await startServer(opts);
  const { body: p } = await s.req('POST', '/api/profile', { name: 'Secret Name', city: 'Mysuru' });
  await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'car_petrol_km', quantity: 20, date: D });
  await s.req('POST', '/api/activities', { profileId: p.id, factorId: 'electricity_kwh', quantity: 8, date: D });
  const rec = () => s.req('POST', '/api/recommendations', { profileId: p.id, from: D, to: D });
  return { s, p, rec };
}

function assertShape(body) {
  assert.ok(Array.isArray(body.recommendations) && body.recommendations.length > 0);
  for (const r of body.recommendations) for (const k of ['title', 'action', 'reason']) assert.equal(typeof r[k], 'string');
}

test('missing keys -> deterministic fallback', async () => {
  const { s, rec } = await setup({ env: {} });
  const r = await rec();
  assert.equal(r.status, 200);
  assert.equal(r.body.mode, 'fallback');
  assert.equal(r.body.fallbackReason, 'NO_PROVIDER');
  assertShape(r.body);
  assert.ok(r.body.recommendations.some((x) => /car/i.test(x.title)));
  assert.ok(r.body.recommendations.every((x) => x.source === 'rule'));
  await s.stop();
});

test('mocked provider success -> mode ai; name not sent, city sent', async () => {
  let sent;
  const { s, rec } = await setup({ env: { GROQ_API_KEY: 'test' }, fetchImpl: groqMock(GOOD, { onCall: (u, i) => { sent = i.body; } }) });
  const r = await rec();
  assert.equal(r.body.mode, 'ai');
  assert.equal(r.body.provider, 'groq');
  assertShape(r.body);
  // Impact comes from the deterministic candidate, never from the AI text.
  assert.equal(r.body.recommendations[0].source, 'ai');
  assert.equal(r.body.recommendations[0].estimatedImpactKg, 0.624); // 25% of 20 km: 5 x (0.140 - 0.015161) = 0.624195 -> 0.624
  assert.ok(r.body.recommendations[0].references.length > 0);
  assert.ok(!sent.includes('Secret Name'));
  assert.ok(sent.includes('Mysuru'));
  await s.stop();
});

test('provider 429 -> fallback RATE_LIMITED', async () => {
  const { s, rec } = await setup({ env: { GROQ_API_KEY: 'test' }, fetchImpl: groqMock({}, { status: 429 }) });
  const r = await rec();
  assert.equal(r.body.mode, 'fallback');
  assert.equal(r.body.fallbackReason, 'RATE_LIMITED');
  assertShape(r.body);
  await s.stop();
});

test('invalid provider output -> fallback INVALID_RESPONSE', async () => {
  const { s, rec } = await setup({ env: { GROQ_API_KEY: 'test' }, fetchImpl: groqMock('sorry, I cannot help') });
  const r = await rec();
  assert.equal(r.body.fallbackReason, 'INVALID_RESPONSE');
  assertShape(r.body);
  await s.stop();
});

test('timeout -> fallback TIMEOUT', async () => {
  const { s, rec } = await setup({ env: { GROQ_API_KEY: 'test', AI_TIMEOUT_MS: '100' }, fetchImpl: groqMock(GOOD, { delayMs: 2000 }) });
  const t0 = Date.now();
  const r = await rec();
  assert.equal(r.body.fallbackReason, 'TIMEOUT');
  assert.ok(Date.now() - t0 < 1500);
  await s.stop();
});

test('network error (offline) -> fallback NETWORK_ERROR', async () => {
  const offline = async () => { throw new TypeError('fetch failed'); };
  const { s, rec } = await setup({ env: { GEMINI_API_KEY: 'test' }, fetchImpl: offline });
  const r = await rec();
  assert.equal(r.body.fallbackReason, 'NETWORK_ERROR');
  assertShape(r.body);
  await s.stop();
});

test('no activities -> fallback NO_DATA without calling provider', async () => {
  let called = false;
  const s = await startServer({ env: { GROQ_API_KEY: 'test' }, fetchImpl: async () => { called = true; } });
  const { body: p } = await s.req('POST', '/api/profile', { name: 'A', city: 'Mysuru' });
  const r = await s.req('POST', '/api/recommendations', { profileId: p.id });
  assert.equal(r.body.fallbackReason, 'NO_DATA');
  assert.equal(called, false);
  await s.stop();
});

test('parseRecommendations handles fenced JSON and rejects bad items', () => {
  assert.equal(parseRecommendations('```json\n' + JSON.stringify(GOOD) + '\n```').length, 1);
  assert.throws(() => parseRecommendations('{"recommendations":[{"title":"x"}]}'));
  assert.throws(() => parseRecommendations('{"recommendations":[]}'));
  // Unknown candidate ids are rejected (AI cannot invent actions or numbers).
  assert.throws(() => parseRecommendations(JSON.stringify({ recommendations: [{ candidateId: 'zz', title: 'a', action: 'b', reason: 'c' }] }), [{ id: 'c1' }]));
});

test('prompt contains aggregates only', () => {
  const p = buildPrompt({ city: 'Mysuru', from: D, to: D, summary: { emittedKg: 1, avoidedKg: 0, removedKg: 0, byCategory: [] }, candidates: [{ id: 'c1', title: 't', action: 'a', estimatedImpactKg: 1, constraints: [] }] });
  assert.match(p, /Mysuru/);
  assert.match(p, /JSON only/);
});
