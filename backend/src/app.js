import express from 'express';
import cors from 'cors';
import { getCatalog, listFactors } from './factors.js';
import { calculateActivity, summarize } from './calc.js';
import { errorHandler, notFound, ApiError, badRequest } from './errors.js';
import { validateProfile, validateActivity, validateCalculate, validateRange } from './validation.js';
import { buildCandidates } from './recommendations/deterministic.js';
import { aiRecommendations } from './recommendations/ai.js';
import { simulate } from './scenario.js';
import { rankTransport, TRANSPORT_MODES, RANKING_METHOD } from './decision.js';
import { planAction, confirmAction } from './actions.js';
import { authConfig, makeGoogleVerifier, sessionMiddleware, startSession, endSession, resolveProfile } from './auth.js';
import { renderReceiptHtml } from './receiptHtml.js';
import { loadValidationResults } from './validationReport.js';

export function createApp({ repo, env = process.env, fetchImpl = fetch, googleVerifier } = {}) {
  const cfg = authConfig(env);
  const verifyGoogle = googleVerifier ?? (cfg.googleClientId ? makeGoogleVerifier(cfg.googleClientId) : null);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  if (env.CORS_ORIGIN) app.use(cors({ origin: env.CORS_ORIGIN.split(','), credentials: true }));
  app.use(express.json({ limit: '32kb' }));
  app.use(sessionMiddleware(repo, cfg));

  const profileFor = (req, supplied) => resolveProfile(req, repo, cfg, supplied);
  const legacyProfileFor = (req, supplied) => resolveProfile(req, repo, cfg, supplied, { legacy: true });
  const authBody = (req, extra = {}) => {
    const a = req.auth;
    if (!a) return { authenticated: false, kind: null, user: null, profile: null, needsOnboarding: false, csrfToken: null };
    return {
      authenticated: a.kind === 'user',
      kind: a.kind,
      user: a.userId ? repo.getUser(a.userId) : null,
      profile: a.profileId ? repo.getProfile(a.profileId) : null,
      needsOnboarding: a.kind === 'user' && !a.profileId,
      csrfToken: a.csrfToken,
      expiresAt: a.expiresAt,
      ...extra,
    };
  };

  // ---------------- health ----------------
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  // ---------------- auth ----------------
  app.get('/api/auth/config', (req, res) => res.json({ googleEnabled: !!verifyGoogle, googleClientId: cfg.googleClientId, guestEnabled: true }));

  app.post('/api/auth/google', async (req, res) => {
    if (!verifyGoogle) throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Google Sign-In is not configured on the server (GOOGLE_CLIENT_ID missing)');
    const credential = req.body?.credential;
    if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) throw badRequest('credential (Google ID token) is required', [{ field: 'credential', message: 'required' }]);
    let payload;
    try {
      payload = await verifyGoogle(credential);
    } catch (e) {
      throw new ApiError(401, 'INVALID_TOKEN', 'Google ID token is invalid or expired');
    }
    if (req.auth) endSession(res, repo, cfg, req.auth);
    const { user, created } = repo.upsertGoogleUser({ sub: payload.sub, email: payload.email, emailVerified: payload.email_verified, name: payload.name });
    const profile = repo.getProfileByUser(user.id);
    const s = startSession(res, repo, cfg, { kind: 'user', userId: user.id, profileId: profile?.id ?? null });
    res.json({ authenticated: true, kind: 'user', user, profile, needsOnboarding: !profile, newUser: created, csrfToken: s.csrfToken, expiresAt: s.expiresAt });
  });

  app.post('/api/auth/guest', (req, res) => {
    if (req.auth) endSession(res, repo, cfg, req.auth);
    const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 80) : 'Guest';
    const city = typeof req.body?.city === 'string' && req.body.city.trim() ? req.body.city.trim().slice(0, 120) : 'Demo city';
    const profile = repo.createProfile({ name, city, kind: 'guest' });
    const s = startSession(res, repo, cfg, { kind: 'guest', profileId: profile.id });
    res.status(201).json({ authenticated: false, kind: 'guest', user: null, profile, needsOnboarding: false, csrfToken: s.csrfToken, expiresAt: s.expiresAt });
  });

  app.get('/api/auth/me', (req, res) => res.json(authBody(req)));

  app.post('/api/auth/onboarding', (req, res) => {
    if (!req.auth || req.auth.kind !== 'user') throw new ApiError(401, 'AUTH_REQUIRED', 'Sign in with Google first');
    const input = validateProfile(req.body);
    let profile = repo.getProfileByUser(req.auth.userId);
    profile = profile ? repo.updateProfile(profile.id, input) : repo.createProfile({ ...input, kind: 'user', userId: req.auth.userId });
    repo.setSessionProfile(req.auth.tokenHash, profile.id);
    req.auth.profileId = profile.id;
    res.json(authBody(req));
  });

  app.post('/api/auth/logout', (req, res) => {
    endSession(res, repo, cfg, req.auth);
    res.json({ ok: true });
  });

  app.get('/api/me/profile', (req, res) => res.json(profileFor(req)));
  app.patch('/api/me/profile', (req, res) => {
    const p = profileFor(req);
    res.json(repo.updateProfile(p.id, validateProfile(req.body)));
  });

  // ---------------- v0.1 profile (legacy demo) ----------------
  app.post('/api/profile', (req, res) => {
    res.status(201).json(repo.createProfile({ ...validateProfile(req.body), kind: 'demo' }));
  });
  app.get('/api/profile/:id', (req, res) => res.json(legacyProfileFor(req, req.params.id)));

  // ---------------- factors & datasets ----------------
  app.get('/api/factors', (req, res) => res.json({ factors: listFactors() }));

  app.get('/api/v2/factors', (req, res) => {
    const c = getCatalog();
    const includeSuperseded = req.query.includeSuperseded === 'true';
    let factors = includeSuperseded ? c.all : c.current;
    if (req.query.category) factors = factors.filter((f) => f.category === req.query.category);
    if (req.query.kind) factors = factors.filter((f) => f.kind === req.query.kind);
    res.json({ catalogVersion: c.catalogVersion, factors });
  });
  app.get('/api/v2/factors/:id', (req, res) => {
    const c = getCatalog();
    const versions = c.all.filter((f) => f.id === req.params.id);
    if (!versions.length) throw notFound('Factor not found');
    res.json({ current: c.byId.get(req.params.id) ?? null, versions });
  });
  app.get('/api/v2/datasets', (req, res) => {
    const c = getCatalog();
    const usage = (id) => c.current.filter((f) => f.datasetId === id).length;
    res.json({ catalogVersion: c.catalogVersion, datasets: c.sources.map((s) => ({ ...s, currentFactorCount: usage(s.id) })) });
  });
  app.get('/api/v2/validation', (req, res) => res.json(loadValidationResults()));

  // ---------------- calculation ----------------
  app.post('/api/calculate', (req, res) => {
    const items = validateCalculate(req.body).map(calculateActivity);
    const s = summarize(items.map((i) => ({ ...i, date: 'preview' })));
    res.json({ items, emittedKg: s.emittedKg, avoidedKg: s.avoidedKg, removedKg: s.removedKg, gasBases: s.gasBases, gasBasisNote: s.gasBasisNote });
  });

  // ---------------- activities ----------------
  app.post('/api/activities', (req, res) => {
    const input = validateActivity(req.body);
    const profile = legacyProfileFor(req, input.profileId);
    if (input.clientRequestId) {
      const existing = repo.findActivityByClientRequest(profile.id, input.clientRequestId);
      if (existing) return res.status(200).json({ ...existing, duplicate: true });
    }
    const calc = calculateActivity(input);
    const saved = repo.insertActivity({ ...calc, profileId: profile.id, date: input.date, note: input.note, clientRequestId: input.clientRequestId, origin: 'manual' });
    res.status(201).json(saved);
  });

  app.get('/api/activities', (req, res) => {
    const profile = legacyProfileFor(req, req.query.profileId);
    const range = req.query.from || req.query.to ? validateRange(req.query) : {};
    res.json({ activities: repo.listActivities(profile.id, range) });
  });

  app.delete('/api/activities/:id', (req, res) => {
    const profile = legacyProfileFor(req, req.query.profileId);
    const r = repo.deleteActivity(req.params.id, profile.id);
    if (r === 'linked') throw new ApiError(409, 'LINKED_TO_RECEIPT', 'This activity is part of a Carbon Receipt and cannot be deleted on its own');
    if (!r) throw notFound('Activity not found');
    res.json({ ok: true });
  });

  app.get('/api/summary', (req, res) => {
    const profile = legacyProfileFor(req, req.query.profileId);
    const range = validateRange(req.query);
    res.json({ ...range, ...summarize(repo.listActivities(profile.id, range)) });
  });

  // ---------------- recommendations ----------------
  app.post('/api/recommendations', async (req, res) => {
    const profile = legacyProfileFor(req, req.body?.profileId);
    const range = validateRange(req.body ?? {});
    const activities = repo.listActivities(profile.id, range);
    const summary = summarize(activities);
    const days = (new Date(`${range.to}T00:00:00Z`) - new Date(`${range.from}T00:00:00Z`)) / 86400000 + 1;
    const candidates = buildCandidates({ summary, activities, days });
    const fallback = (reason) => res.json({ mode: 'fallback', source: 'rule', fallbackReason: reason, recommendations: candidates.slice(0, 5) });
    if (activities.length === 0) return fallback('NO_DATA');
    try {
      const ai = await aiRecommendations({ city: profile.city, ...range, summary, candidates }, { env, fetchImpl });
      return res.json({ mode: 'ai', source: 'ai', provider: ai.provider, model: ai.model, recommendations: ai.recommendations });
    } catch (err) {
      if (err.code !== 'NO_PROVIDER') console.warn(`[recommendations] AI fallback: ${err.code} ${err.message}`);
      return fallback(err.code || 'PROVIDER_ERROR');
    }
  });

  // ---------------- Carbon Time Machine ----------------
  app.post('/api/v2/scenarios/simulate', (req, res) => res.json(simulate(req.body ?? {})));

  // ---------------- Decision Engine ----------------
  app.get('/api/v2/decisions/transport/modes', (req, res) => res.json({ modes: Object.entries(TRANSPORT_MODES).map(([mode, factorId]) => ({ mode, factorId })), method: RANKING_METHOD }));
  app.post('/api/v2/decisions/transport', (req, res) => res.json(rankTransport(req.body ?? {})));

  // ---------------- Actions & Carbon Wallet ----------------
  app.post('/api/v2/actions', (req, res) => {
    const profile = profileFor(req, req.body?.profileId);
    const { action, duplicate } = planAction(repo, profile, req.body ?? {});
    res.status(duplicate ? 200 : 201).json({ ...action, duplicate });
  });
  app.get('/api/v2/actions', (req, res) => {
    const profile = profileFor(req, req.query.profileId);
    const status = req.query.status;
    if (status && !['planned', 'completed', 'cancelled'].includes(status)) throw badRequest('status must be planned, completed or cancelled');
    res.json({ actions: repo.listActions(profile.id, status) });
  });
  app.post('/api/v2/actions/:id/cancel', (req, res) => {
    const profile = profileFor(req, req.body?.profileId);
    if (!repo.getAction(req.params.id, profile.id)) throw notFound('Action not found');
    if (!repo.cancelAction(req.params.id, profile.id)) throw new ApiError(409, 'NOT_PLANNED', 'Only planned actions can be cancelled');
    res.json(repo.getAction(req.params.id, profile.id));
  });
  app.post('/api/v2/actions/:id/confirm', (req, res) => {
    const profile = profileFor(req, req.body?.profileId);
    const out = confirmAction(repo, profile, req.params.id, req.body ?? {});
    res.status(out.duplicate ? 200 : 201).json(out);
  });

  app.get('/api/v2/receipts', (req, res) => {
    const profile = profileFor(req, req.query.profileId);
    res.json({ receipts: repo.listReceipts(profile.id) });
  });
  app.get('/api/v2/receipts/:id', (req, res) => {
    const profile = profileFor(req, req.query.profileId);
    const r = repo.getReceipt(req.params.id, profile.id);
    if (!r) throw notFound('Receipt not found');
    if (req.query.format === 'html') return res.type('html').send(renderReceiptHtml(r));
    res.json(r);
  });
  app.get('/api/v2/wallet', (req, res) => {
    const profile = profileFor(req, req.query.profileId);
    const receipts = repo.listReceipts(profile.id);
    const planned = repo.listActions(profile.id, 'planned');
    const sum = (arr, f) => Math.round(arr.reduce((s, x) => s + f(x), 0) * 1000) / 1000;
    res.json({
      plannedActions: planned.length,
      completedActions: receipts.length,
      estimatedAvoidedKg: sum(receipts.filter((r) => r.differenceType === 'reduction'), (r) => r.differenceKg),
      estimatedIncreaseKg: sum(receipts.filter((r) => r.differenceType === 'increase'), (r) => -r.differenceKg),
      byEvidenceState: { user_reported: receipts.filter((r) => r.evidenceState === 'user_reported').length, sensor_observed: receipts.filter((r) => r.evidenceState === 'sensor_observed').length },
      note: 'A record of environmental actions with estimated impacts. Not a financial wallet and not carbon credits.',
    });
  });

  app.use('/api', (req, res, next) => next(new ApiError(404, 'NOT_FOUND', `No route for ${req.method} ${req.originalUrl}`)));
  app.use(errorHandler);
  return app;
}
