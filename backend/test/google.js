// Test helper: signs Google-style ID tokens with a local RSA key and builds a
// REAL google-auth-library OAuth2Client whose public-key fetch is stubbed to
// return that key. Signature, audience, issuer and expiry checks are the
// library's own.
import { generateKeyPairSync, createSign } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { makeGoogleVerifier } from '../src/auth.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const { privateKey: otherKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const KID = 'test-kid';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

export function signIdToken(overrides = {}, { key = privateKey, kid = KID } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '1000001', email: 'student@example.com', email_verified: true, name: 'Test Student', iat: now - 10, exp: now + 3600, ...overrides };
  const head = b64({ alg: 'RS256', typ: 'JWT', kid });
  const body = b64(payload);
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(key).toString('base64url');
  return `${head}.${body}.${sig}`;
}
export const signWithWrongKey = (o) => signIdToken(o, { key: otherKey });

export function testVerifier() {
  const client = new OAuth2Client();
  client.getFederatedSignonCertsAsync = async () => ({ certs: { [KID]: publicKey.export({ type: 'spki', format: 'pem' }) }, format: 'PEM' });
  return makeGoogleVerifier(CLIENT_ID, client);
}
