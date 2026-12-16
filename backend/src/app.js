import express from 'express';
import cors from 'cors';
import { FACTORS } from './factors.js';
import { calculateActivity, summarize } from './calc.js';
import { errorHandler, notFound, ApiError } from './errors.js';
import { validateProfile, validateActivity, validateCalculate, validateRange, requireProfileId } from './validation.js';
import { deterministicRecommendations } from './recommendations/deterministic.js';
import { aiRecommendations } from './recommendations/ai.js';

export function createApp({ repo, env = process.env, fetchImpl = fetch } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (env.CORS_ORIGIN) app.use(cors({ origin: env.CORS_ORIGIN.split(',') }));
  app.use(express.json({ limit: '32kb' }));

  const loadProfile = (id) => {
    const p = repo.getProfile(requireProfileId(id));
    if (!p) throw notFound('Profile not found');
    return p;
  };

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  // Local demo profile: NOT authentication.
  app.post('/api/profile', (req, res) => {
    res.status(201).json(repo.createProfile(validateProfile(req.body)));
  });
  app.get('/api/profile/:id', (req, res) => res.json(loadProfile(req.params.id)));

  app.get('/api/factors', (req, res) => res.json({ factors: FACTORS }));

  // Proposed addition (not in contract v0.1): preview calculation without saving.
  app.post('/api/calculate', (req, res) => {
    const items = validateCalculate(req.body).map(calculateActivity);
    const s = summarize(items.map((i) => ({ ...i, date: 'preview' })));
    res.json({ items, emittedKg: s.emittedKg, avoidedKg: s.avoidedKg, removedKg: s.removedKg });
  });

  app.post('/api/activities', (req, res) => {
    const input = validateActivity(req.body);
    loadProfile(input.profileId);
    const calc = calculateActivity(input);
    const saved = repo.insertActivity({ ...calc, profileId: input.profileId, date: input.date, note: input.note });
    res.status(201).json(saved);
  });

  app.get('/api/activities', (req, res) => {
    const profile = loadProfile(req.query.profileId);
    const range = req.query.from || req.query.to ? validateRange(req.query) : {};
    res.json({ activities: repo.listActivities(profile.id, range) });
  });

  app.delete('/api/activities/:id', (req, res) => {
    const profile = loadProfile(req.query.profileId);
    if (!repo.deleteActivity(req.params.id, profile.id)) throw notFound('Activity not found');
    res.json({ ok: true });
  });

  app.get('/api/summary', (req, res) => {
    const profile = loadProfile(req.query.profileId);
    const range = validateRange(req.query);
    res.json({ ...range, ...summarize(repo.listActivities(profile.id, range)) });
  });

  app.post('/api/recommendations', async (req, res) => {
    const profile = loadProfile(req.body?.profileId);
    const range = validateRange(req.body ?? {});
    const activities = repo.listActivities(profile.id, range);
    const summary = summarize(activities);
    if (activities.length > 0) {
      try {
        const ai = await aiRecommendations({ city: profile.city, ...range, summary }, { env, fetchImpl });
        return res.json({ mode: 'ai', provider: ai.provider, model: ai.model, recommendations: ai.recommendations });
      } catch (err) {
        if (err.code !== 'NO_PROVIDER') console.warn(`[recommendations] AI fallback: ${err.code} ${err.message}`);
        return res.json({ mode: 'fallback', fallbackReason: err.code || 'PROVIDER_ERROR', recommendations: deterministicRecommendations({ summary, activities }) });
      }
    }
    return res.json({ mode: 'fallback', fallbackReason: 'NO_DATA', recommendations: deterministicRecommendations({ summary, activities }) });
  });

  app.use('/api', (req, res, next) => next(new ApiError(404, 'NOT_FOUND', `No route for ${req.method} ${req.originalUrl}`)));
  app.use(errorHandler);
  return app;
}
