import { loadEnvFile } from 'node:process';
import fs from 'node:fs';
import { createApp } from './app.js';
import { openDb } from './db.js';

if (fs.existsSync('.env')) loadEnvFile('.env');

const port = Number(process.env.PORT || 3001);
const repo = openDb();
const app = createApp({ repo });
const server = app.listen(port, () => {
  const ai = process.env.GROQ_API_KEY ? 'groq' : process.env.GEMINI_API_KEY ? 'gemini' : 'none (deterministic fallback)';
  console.log(`ANVESH backend listening on http://localhost:${port} (AI provider: ${ai})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => { repo.close(); process.exit(0); }));
}
