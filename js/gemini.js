// Gemini compare call. The key is typed by the user in Settings and stays on this device.
// It is never bundled, never in the ZIP or the repo, and never in a backup.
export const DEFAULT_MODEL = 'gemini-2.5-flash';
export const SUGGESTED_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'];
export const KEY_SETTING = 'aiCfg';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';

// The settings record is keyed by `key: 'aiCfg'`, so the API key itself is stored as `apiKey`.
export const aiCfg = stored => {
  const v = stored || {};
  return {
    apiKey: String(v.apiKey || ''),
    model: String(v.model || '') || DEFAULT_MODEL,
    calls: { date: String((v.calls && v.calls.date) || ''), count: Number((v.calls && v.calls.count) || 0) }
  };
};
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// One call per press. No retry loop, so a network problem cannot multiply the cost.
// The Testbank asks for a larger output; the reader uses the 1,200 token default.
export async function generateJson({ key, model, prompt, signal, maxOutputTokens = 1200, temperature = 0.2 }) {
  const k = String(key || '').trim(), m = String(model || '').trim() || DEFAULT_MODEL;
  if (!k) throw new Error('Add your Gemini key in Settings first.');
  if (!prompt) throw new Error('Nothing to send.');
  let res;
  try {
    res = await fetch(ENDPOINT + encodeURIComponent(m) + ':generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': k },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens, responseMimeType: 'application/json' }
      }),
      signal
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('The request was cancelled.');
    throw new Error('Could not reach Gemini. Check your connection and try again.');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    let msg = '';
    try { msg = JSON.parse(body).error.message || ''; } catch (e) { /* plain text */ }
    if (res.status === 400 && /API key/i.test(msg)) throw new Error('Gemini did not accept the key. Check it in Settings.');
    if (res.status === 403) throw new Error('This key is not allowed to use that model, or it has no quota left.');
    if (res.status === 404) throw new Error(`The model "${m}" was not found. Check the model name in Settings.`);
    if (res.status === 429) throw new Error('Too many requests to Gemini. Wait a minute and try again.');
    throw new Error(`Gemini returned ${res.status}${msg ? ': ' + msg.slice(0, 160) : '.'}`);
  }
  const data = await res.json();
  const text = ((data.candidates || [])[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
  if (!text) throw new Error('Gemini sent an empty answer. Try again.');
  return text;
}

// The note reader keeps its own name for the same call.
export const compareWithGemini = opts => generateJson(opts);
