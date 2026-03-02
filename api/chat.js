/**
 * /api/chat.js  —  Vercel Serverless Function
 *
 * Accepts: POST { provider, model, system, userMsg }
 * Returns: { text, usage: { input_tokens, output_tokens } }
 *
 * API keys are read from Vercel environment variables (never exposed to client):
 *   GEMINI_API_KEY
 *   PERPLEXITY_API_KEY
 *   ANTHROPIC_API_KEY
 */

export const config = { runtime: "edge" }; // Edge runtime = faster cold starts

export default async function handler(req) {
  // ── CORS preflight ──────────────────────────────────────────────────────────
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(),
    });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const { provider, model, system, userMsg } = body;

  if (!provider || !model || !system || !userMsg) {
    return json({ error: "Missing required fields: provider, model, system, userMsg" }, 400);
  }

  try {
    let result;
    switch (provider) {
      case "gemini":
        result = await callGemini(model, system, userMsg);
        break;
      case "perplexity":
        result = await callPerplexity(model, system, userMsg);
        break;
      case "anthropic":
        result = await callAnthropic(model, system, userMsg);
        break;
      default:
        return json({ error: `Unknown provider: ${provider}` }, 400);
    }
    return json(result, 200);
  } catch (err) {
    console.error(`[${provider}] error:`, err.message);
    return json({ error: err.message || "Internal server error" }, 500);
  }
}

// ── Provider callers ──────────────────────────────────────────────────────────

async function callGemini(modelId, system, userMsg) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set in environment variables");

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
  if (data.error) throw new Error(data.error.message);

  return {
    text: data.candidates?.[0]?.content?.parts?.[0]?.text || "",
    usage: {
      input_tokens: data.usageMetadata?.promptTokenCount || 0,
      output_tokens: data.usageMetadata?.candidatesTokenCount || 0,
    },
  };
}

async function callPerplexity(modelId, system, userMsg) {
  const apiKey = process.env.PERPLEXITY_API_KEY;
  if (!apiKey) throw new Error("PERPLEXITY_API_KEY is not set in environment variables");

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
  if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));

  return {
    text: data.choices?.[0]?.message?.content || "",
    usage: {
      input_tokens: data.usage?.prompt_tokens || 0,
      output_tokens: data.usage?.completion_tokens || 0,
    },
  };
}

async function callAnthropic(modelId, system, userMsg) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set in environment variables");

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
  if (data.error) throw new Error(data.error.message);

  return {
    text: data.content?.[0]?.text || "",
    usage: {
      input_tokens: data.usage?.input_tokens || 0,
      output_tokens: data.usage?.output_tokens || 0,
    },
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders() },
  });
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}
