// ── CareCompanion Vercel Serverless Function: Gemini Proxy ───────────
// Secures your GEMINI_API_KEY on the server so it is NEVER exposed to the browser.
// Configure GEMINI_API_KEY in: Vercel Dashboard -> Project -> Settings -> Environment Variables

module.exports = async function handler(req, res) {
  // CORS configuration
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, x-gemini-key'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // 1. Primary: Server environment variable configured in Vercel
  // 2. Fallback: Client personal key passed via header if user customized it
  const apiKey = process.env.GEMINI_API_KEY || req.headers['x-gemini-key'];

  if (!apiKey) {
    return res.status(401).json({
      error: 'GEMINI_KEY_NOT_CONFIGURED',
      message: 'Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Vercel Project Settings > Environment Variables.'
    });
  }

  const { model = 'gemini-3.8-flash', body } = req.body || {};
  if (!body) {
    return res.status(400).json({ error: 'Missing request body' });
  }

  const PRIMARY_MODEL = model || 'gemini-3.8-flash';
  const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

  async function requestGemini(m) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  }

  try {
    let geminiRes = await requestGemini(PRIMARY_MODEL);

    // Auto-fallback if primary model is rate limited or temporarily unavailable
    if ((geminiRes.status === 503 || geminiRes.status === 429 || geminiRes.status === 404) && FALLBACK_MODEL) {
      console.warn(`Primary model ${PRIMARY_MODEL} returned ${geminiRes.status}. Retrying with fallback model ${FALLBACK_MODEL}...`);
      geminiRes = await requestGemini(FALLBACK_MODEL);
    }

    const data = await geminiRes.json();
    return res.status(geminiRes.status).json(data);
  } catch (err) {
    console.error('Gemini serverless proxy error:', err);
    return res.status(500).json({
      error: 'PROXY_REQUEST_FAILED',
      message: 'Failed to communicate with Gemini API: ' + (err.message || err)
    });
  }
};
