import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { ApiError } from './errors.js';

export const SESSION_COOKIE = 'cc_session';
export const CSRF_COOKIE = 'cc_csrf';
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const token = (bytes) => randomBytes(bytes).toString('base64url');

export function authConfig(env = process.env) {
  return {
    googleClientId: env.GOOGLE_CLIENT_ID || null,
    sessionTtlMs: Number(env.SESSION_TTL_HOURS || 168) * 3600 * 1000,
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production',
    legacyProfileAccess: (env.LEGACY_PROFILE_ACCESS ?? 'true') === 'true',
    appOrigins: env.APP_ORIGIN ? env.APP_ORIGIN.split(',').map((s) => s.trim()) : null,
  };
}

// Verifies a Google ID token with the official library: signature (Google's
// public keys), audience (our client ID), issuer (accounts.google.com) and expiry.
export function makeGoogleVerifier(clientId, client = new OAuth2Client()) {
  return async (idToken) => {
    const ticket = await client.verifyIdToken({ idToken, audience: clientId });
    const p = ticket.getPayload();
    if (!p?.sub) throw new Error('token has no subject');
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(p.iss)) throw new Error('wrong issuer');
    return p;
  };
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionMiddleware(repo, cfg) {
  return (req, res, next) => {
    req.auth = null;
    const raw = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (raw) {
      const tokenHash = sha256(raw);
      const session = repo.getSession(tokenHash);
      if (session) req.auth = { ...session, tokenHash };
    }
    // Origin check for state-changing requests when APP_ORIGIN is configured.
    if (UNSAFE.has(req.method) && cfg.appOrigins && req.headers.origin && !cfg.appOrigins.includes(req.headers.origin)) {
      return next(new ApiError(403, 'BAD_ORIGIN', 'Request origin not allowed'));
    }
    // CSRF: double-submit token required for cookie-authenticated unsafe requests.
    if (req.auth && UNSAFE.has(req.method) && !req.path.startsWith('/api/auth/google')) {
      const sent = req.get('x-csrf-token') || '';
      const a = Buffer.from(sent);
      const b = Buffer.from(req.auth.csrfToken);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return next(new ApiError(403, 'CSRF_FAILED', 'Missing or invalid X-CSRF-Token header'));
    }
    next();
  };
}

export function startSession(res, repo, cfg, { kind, userId = null, profileId = null }) {
  const raw = token(32);
  const csrfToken = token(24);
  const expiresAt = new Date(Date.now() + cfg.sessionTtlMs).toISOString();
  repo.createSession({ tokenHash: sha256(raw), kind, userId, profileId, csrfToken, expiresAt });
  const base = { secure: cfg.cookieSecure, sameSite: 'lax', path: '/', maxAge: cfg.sessionTtlMs };
  res.cookie(SESSION_COOKIE, raw, { ...base, httpOnly: true });
  res.cookie(CSRF_COOKIE, csrfToken, { ...base, httpOnly: false });
  return { csrfToken, expiresAt };
}

export function endSession(res, repo, cfg, auth) {
  if (auth) repo.deleteSession(auth.tokenHash);
  const base = { secure: cfg.cookieSecure, sameSite: 'lax', path: '/' };
  res.clearCookie(SESSION_COOKIE, { ...base, httpOnly: true });
  res.clearCookie(CSRF_COOKIE, base);
}

// Resolves the profile a request may act on. Client-supplied profile IDs are
// never trusted for signed-in or guest sessions.
export function resolveProfile(req, repo, cfg, suppliedProfileId, { legacy = false } = {}) {
  if (req.auth) {
    if (!req.auth.profileId) throw new ApiError(409, 'ONBOARDING_REQUIRED', 'Complete onboarding (name and city) first');
    if (suppliedProfileId && suppliedProfileId !== req.auth.profileId) throw new ApiError(403, 'FORBIDDEN', 'profileId does not belong to this session');
    const p = repo.getProfile(req.auth.profileId);
    if (!p) throw new ApiError(401, 'AUTH_REQUIRED', 'Session profile no longer exists');
    return p;
  }
  if (suppliedProfileId && cfg.legacyProfileAccess) {
    const row = repo.getProfileRow(suppliedProfileId);
    // Only legacy unauthenticated demo profiles are reachable by ID. Account
    // and guest profiles look identical to "not found".
    if (!row || row.kind !== 'demo' || row.user_id) throw new ApiError(404, 'NOT_FOUND', 'Profile not found');
    return repo.getProfile(row.id);
  }
  if (legacy && cfg.legacyProfileAccess && (suppliedProfileId === undefined || suppliedProfileId === '')) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'profileId is required (or sign in)', [{ field: 'profileId', message: 'profileId is required' }]);
  }
  throw new ApiError(401, 'AUTH_REQUIRED', 'Sign in or start a guest session');
}
