/**
 * /api/generate.js — PromptCraft backend
 *
 * Single serverless function that proxies requests to Gemini, Perplexity,
 * or Anthropic. API keys live here as environment variables — never exposed
 * to the frontend.
 *
 * POST /api/generate
 * Body: { provider: "gemini"|"perplexity"|"anthropic", modelId, system, userMsg }
 * Returns: { text, usage: { input_tokens, output_tokens } }
 */

export const config = { runtime: "edge" };

const ALLOWED_MODELS = {
  gemini: [
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
    "gemini-1.5-flash-latest",
    "gemini-1.5-flash-8b-latest",
    "gemini-1.5-pro-latest",
  ],
  perplexity: [
    "llama-3.1-sonar-small-128k-online",
    "llama-3.1-sonar-large-128k-online",
    "llama-3.1-sonar-huge-128k-online",
  ],
  anthropic: [
    "claude-haiku-4-5-20251001",
    "claude-sonnet-4-20250514",
  ],
};

// ── Provider callers ──────────────────────────────────────────────────────────

async function callGemini(apiKey, modelId, system, userMsg) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: userMsg }] }],
      generationConfig: { maxOutputTokens: 1000, temperature: 0.7 },
    }),
  });
  const data = await res.json();
  if (data.error) throw new Error(`Gemini: ${data.error.message}`);
  return {
    text: data.candidates?.[0]?.content?.parts?.[0]?.text || "",
    usage: {
      input_tokens: data.usageMetadata?.promptTokenCount || 0,
      output_tokens: data.usageMetadata?.candidatesTokenCount || 0,
    },
  };
}

async function callPerplexity(apiKey, modelId, system, userMsg) {
  const res = await fetch("https://api.perplexity.ai/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        { role: "system", content: system },
        { role: "user", content: userMsg },
      ],
      max_tokens: 1000,
    }),
  });
  const data = await res.json();
  if (data.error) throw new Error(`Perplexity: ${JSON.stringify(data.error)}`);
  return {
    text: data.choices?.[0]?.message?.content || "",
    usage: {
      input_tokens: data.usage?.prompt_tokens || 0,
      output_tokens: data.usage?.completion_tokens || 0,
    },
  };
}

async function callAnthropic(apiKey, modelId, system, userMsg) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: modelId,
      max_tokens: 1000,
      system,
      messages: [{ role: "user", content: userMsg }],
    }),
  });
  const data = await res.json();
  if (data.error) throw new Error(`Anthropic: ${data.error.message}`);
  return {
    text: data.content?.[0]?.text || "",
    usage: {
      input_tokens: data.usage?.input_tokens || 0,
      output_tokens: data.usage?.output_tokens || 0,
    },
  };
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req) {
  // CORS headers
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json",
  };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: cors });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), { status: 400, headers: cors });
  }

  const { provider, modelId, system, userMsg } = body;

  // Validate provider + model (whitelist — prevents abuse)
  if (!ALLOWED_MODELS[provider]) {
    return new Response(JSON.stringify({ error: `Unknown provider: ${provider}` }), { status: 400, headers: cors });
  }
  if (!ALLOWED_MODELS[provider].includes(modelId)) {
    return new Response(JSON.stringify({ error: `Model ${modelId} not allowed for ${provider}` }), { status: 400, headers: cors });
  }
  if (!system || !userMsg) {
    return new Response(JSON.stringify({ error: "system and userMsg are required" }), { status: 400, headers: cors });
  }

  // Resolve API key from environment
  const KEY_MAP = {
    gemini:     process.env.GEMINI_API_KEY,
    perplexity: process.env.PERPLEXITY_API_KEY,
    anthropic:  process.env.ANTHROPIC_API_KEY,
  };
  const apiKey = KEY_MAP[provider];
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: `${provider} API key not configured on server. Add it as an environment variable.` }),
      { status: 503, headers: cors }
    );
  }

  try {
    let result;
    if (provider === "gemini")     result = await callGemini(apiKey, modelId, system, userMsg);
    if (provider === "perplexity") result = await callPerplexity(apiKey, modelId, system, userMsg);
    if (provider === "anthropic")  result = await callAnthropic(apiKey, modelId, system, userMsg);

    return new Response(JSON.stringify(result), { status: 200, headers: cors });
  } catch (err) {
    console.error("[PromptCraft API error]", err.message);
    return new Response(JSON.stringify({ error: err.message }), { status: 502, headers: cors });
  }
}
