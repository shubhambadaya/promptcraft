/**
 * dev-server.js — Local development server
 * Simulates Vercel serverless functions for local testing.
 *
 * Usage:
 *   node dev-server.js
 *
 * Then in another terminal:
 *   npm run dev
 *
 * The Vite dev server proxies /api/* → this server (port 3001).
 */

import http from "http";
import { readFileSync } from "fs";
import { config } from "dotenv";

config({ path: ".env.local" });

const PORT = 3001;

const server = http.createServer(async (req, res) => {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === "/api/chat" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => (body += chunk));
    req.on("end", async () => {
      try {
        // Dynamically import the handler
        const { default: handler } = await import(`./api/chat.js?t=${Date.now()}`);
        // Wrap into a minimal Request object
        const mockReq = new Request(`http://localhost:${PORT}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        const response = await handler(mockReq);
        const text = await response.text();
        res.writeHead(response.status, { "Content-Type": "application/json" });
        res.end(text);
      } catch (err) {
        console.error(err);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
  } else {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  }
});

server.listen(PORT, () => {
  console.log(`\n🚀 Dev API server running at http://localhost:${PORT}`);
  console.log(`   Proxying /api/chat → this server`);
  console.log(`\n   Make sure .env.local has your API keys:`);
  console.log(`   GEMINI_API_KEY=...`);
  console.log(`   PERPLEXITY_API_KEY=...`);
  console.log(`   ANTHROPIC_API_KEY=...\n`);
});
