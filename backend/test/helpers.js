import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';

export async function startServer({ dbFile = ':memory:', env = {}, fetchImpl, googleVerifier } = {}) {
  const repo = openDb(dbFile);
  const app = createApp({ repo, env, fetchImpl, googleVerifier });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  server.unref();
  const base = `http://127.0.0.1:${server.address().port}`;
  const req = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const stop = () => new Promise((r) => { server.close(() => { repo.close(); r(); }); server.closeAllConnections(); });
  return { req, stop, base };
}
