# PromptCraft 🪄

> Turn vague ideas into perfect AI prompts — in seconds.

PromptCraft is a multi-provider prompt engineering assistant. Type a rough idea, answer a few smart clarifying questions, and get a detailed, production-ready prompt optimised for your target AI tool.

![PromptCraft Screenshot](https://via.placeholder.com/800x400/0a0a0f/7c5cfc?text=PromptCraft)

---

## Features

- **Multi-provider** — Switch between Google Gemini, Perplexity, and Anthropic Claude
- **9 models** — From ultra-cheap Gemini Flash-8B to powerful Claude Sonnet
- **Smart gap analysis** — Automatically identifies what's vague in your prompt
- **Clarifying questions** — Asks only the most impactful questions (max 4)
- **Cost dashboard** — Real-time cost tracking with cross-model comparison
- **Secure** — API keys stored in server environment variables, never sent to client
- **Fast** — Vercel Edge Functions for minimal latency

## Supported Providers & Models

| Provider | Models | Price (input/output per 1M tokens) |
|---|---|---|
| 🔵 Google Gemini | Gemini 1.5 Flash *(default)* | $0.075 / $0.30 |
| 🔵 Google Gemini | Gemini 1.5 Flash-8B | $0.0375 / $0.15 |
| 🔵 Google Gemini | Gemini 1.5 Pro | $1.25 / $5.00 |
| 🔵 Google Gemini | Gemini 2.0 Flash (exp) | $0.075 / $0.30 |
| 🟣 Perplexity | Sonar Small (8B) | $0.20 / $0.20 |
| 🟣 Perplexity | Sonar Large (70B) | $1.00 / $1.00 |
| 🟣 Perplexity | Sonar Huge (405B) | $5.00 / $5.00 |
| 🟠 Anthropic | Claude Haiku 3.5 | $0.80 / $4.00 |
| 🟠 Anthropic | Claude Sonnet 4 | $3.00 / $15.00 |

---

## Quick Start (Local Development)

### 1. Clone & install

```bash
git clone https://github.com/YOUR_USERNAME/promptcraft.git
cd promptcraft
npm install
```

### 2. Set up environment variables

```bash
cp .env.example .env.local
```

Edit `.env.local` and add your API keys:

```env
GEMINI_API_KEY=AIza...
PERPLEXITY_API_KEY=pplx-...
ANTHROPIC_API_KEY=sk-ant-...
```

You only need keys for providers you want to use. **Gemini has a free tier** — great to start with.

### 3. Run locally

Open two terminals:

**Terminal 1 — API server:**
```bash
node dev-server.js
```

**Terminal 2 — Frontend:**
```bash
npm run dev
```

Visit `http://localhost:5173`

---

## Deploy to Vercel

### Option A — Vercel CLI (fastest)

```bash
npm install -g vercel
vercel
```

Follow the prompts. Then add environment variables:

```bash
vercel env add GEMINI_API_KEY
vercel env add PERPLEXITY_API_KEY
vercel env add ANTHROPIC_API_KEY
```

Redeploy to pick up the env vars:
```bash
vercel --prod
```

### Option B — Vercel Dashboard

1. Push this repo to GitHub
2. Go to [vercel.com/new](https://vercel.com/new)
3. Import your GitHub repository
4. Vercel auto-detects Vite — no config needed
5. Go to **Project Settings → Environment Variables**
6. Add `GEMINI_API_KEY`, `PERPLEXITY_API_KEY`, `ANTHROPIC_API_KEY`
7. Click **Redeploy**

---

## Project Structure

```
promptcraft/
├── api/
│   └── chat.js          # Vercel Edge Function — handles all 3 providers
├── src/
│   ├── App.jsx           # Main React component
│   └── main.jsx          # React entry point
├── index.html            # HTML shell
├── dev-server.js         # Local dev API server (simulates Vercel functions)
├── vite.config.js        # Vite build config
├── vercel.json           # Vercel routing config
├── .env.example          # Environment variable template
└── package.json
```

## How It Works

```
User types short prompt
        ↓
POST /api/chat  →  api/chat.js (Edge Function)
        ↓
Routes to provider (Gemini / Perplexity / Anthropic)
        ↓
Returns gap analysis as JSON
        ↓
User answers clarifying questions
        ↓
POST /api/chat  →  api/chat.js
        ↓
Returns detailed final prompt
        ↓
Cost dashboard shows session spend + cross-model comparison
```

## Cost Estimates

A typical session = 2 API calls ≈ 800 input + 400 output tokens.

| Setup | Cost per session | Cost per 1,000 users/day |
|---|---|---|
| Gemini 1.5 Flash (default) | ~$0.0002 | ~$0.20 |
| Gemini 1.5 Flash-8B | ~$0.0001 | ~$0.10 |
| Claude Haiku 3.5 | ~$0.0024 | ~$2.40 |
| Claude Sonnet 4 | ~$0.0108 | ~$10.80 |

## Adding More Providers

To add a new provider (e.g. OpenAI):

1. Add a caller function in `api/chat.js`
2. Add the provider config in `src/App.jsx` under `PROVIDERS`
3. Add the env var to `.env.example` and Vercel

---

## License

MIT — free to use and modify.
