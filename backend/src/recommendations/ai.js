// Optional AI recommendations via Groq or Gemini.
// Only aggregate numbers and a coarse location are sent: never the user's name.
// Output is validated; any failure falls back to deterministic tips.

const DEFAULT_TIMEOUT_MS = 8000;

export function pickProvider(env = process.env) {
  const pref = (env.AI_PROVIDER || '').toLowerCase();
  const groq = env.GROQ_API_KEY ? { name: 'groq', key: env.GROQ_API_KEY, model: env.GROQ_MODEL || 'llama-3.3-70b-versatile' } : null;
  const gemini = env.GEMINI_API_KEY ? { name: 'gemini', key: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || 'gemini-2.5-flash' } : null;
  if (pref === 'none') return null;
  if (pref === 'gemini') return gemini || groq;
  return groq || gemini;
}

export function buildPrompt({ city, from, to, summary }) {
  const data = {
    location: city,
    period: { from, to },
    totalsKgCO2e: { emitted: summary.emittedKg, avoided: summary.avoidedKg, removed: summary.removedKg },
    byCategory: summary.byCategory,
  };
  return [
    'You are a concise climate coach. Using ONLY the data below, give 3 practical, specific recommendations to lower this person\'s carbon footprint.',
    'Do not invent numbers or totals. Do not claim offsets make anyone carbon neutral. Avoided emissions are estimated savings, not removals.',
    'Reply with JSON only, exactly: {"recommendations":[{"title":"...","action":"...","reason":"..."}]}',
    'Keep title under 60 characters, action and reason under 200 characters each.',
    `DATA: ${JSON.stringify(data)}`,
  ].join('\n');
}

export function parseRecommendations(text) {
  if (typeof text !== 'string') throw new Error('empty response');
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object in response');
  const obj = JSON.parse(cleaned.slice(start, end + 1));
  const list = obj?.recommendations;
  if (!Array.isArray(list) || list.length === 0) throw new Error('recommendations missing');
  const out = list.slice(0, 5).map((r) => {
    const item = {};
    for (const [k, max] of [['title', 80], ['action', 300], ['reason', 300]]) {
      if (typeof r?.[k] !== 'string' || !r[k].trim()) throw new Error(`recommendation.${k} missing`);
      item[k] = r[k].trim().slice(0, max);
    }
    return item;
  });
  return out;
}

async function callGroq(p, prompt, signal, fetchImpl) {
  const res = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.key}` },
    body: JSON.stringify({
      model: p.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4,
      max_tokens: 600,
      response_format: { type: 'json_object' },
    }),
    signal,
  });
  if (!res.ok) throw httpError(res.status);
  const json = await res.json();
  return json?.choices?.[0]?.message?.content;
}

async function callGemini(p, prompt, signal, fetchImpl) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': p.key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 600, responseMimeType: 'application/json' },
    }),
    signal,
  });
  if (!res.ok) throw httpError(res.status);
  const json = await res.json();
  return json?.candidates?.[0]?.content?.parts?.map((x) => x.text).join('');
}

function codedError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function httpError(status) {
  const e = new Error(status === 429 ? 'rate limited' : `provider HTTP ${status}`);
  e.code = status === 429 ? 'RATE_LIMITED' : status === 401 || status === 403 ? 'AUTH_FAILED' : 'PROVIDER_ERROR';
  return e;
}

// Returns { provider, model, recommendations } or throws with e.code set.
export async function aiRecommendations(input, { env = process.env, fetchImpl = fetch, timeoutMs } = {}) {
  const p = pickProvider(env);
  if (!p) throw codedError('NO_PROVIDER', 'no AI provider key configured');
  const prompt = buildPrompt(input);
  const signal = AbortSignal.timeout(timeoutMs ?? Number(env.AI_TIMEOUT_MS || DEFAULT_TIMEOUT_MS));
  let text;
  try {
    text = p.name === 'groq' ? await callGroq(p, prompt, signal, fetchImpl) : await callGemini(p, prompt, signal, fetchImpl);
  } catch (err) {
    // Wrap instead of mutating: DOMException (timeout/abort) has a read-only `code`.
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw codedError('TIMEOUT', `provider timed out: ${err.message}`);
    if (typeof err?.code === 'string' && ['RATE_LIMITED', 'AUTH_FAILED', 'PROVIDER_ERROR'].includes(err.code)) throw err;
    throw codedError('NETWORK_ERROR', err?.message || 'network error');
  }
  try {
    return { provider: p.name, model: p.model, recommendations: parseRecommendations(text) };
  } catch (err) {
    throw codedError('INVALID_RESPONSE', err.message);
  }
}
