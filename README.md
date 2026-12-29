# OmniChat AI — Unified Multi-Provider AI Chat Platform

OmniChat AI is a full-stack, multi-provider AI workspace featuring two distinct visual experiences (**ChatGPT-inspired** and **Claude-inspired**, each with **Dark** and **Light** themes) powered by **one shared conversation history engine**, a **centralized AI Provider Hub**, a **Custom API Endpoint Builder**, **model management**, **real SSE streaming**, **usage analytics**, and **production-grade security**.

## Architecture

```text
Frontend (React 19 + Vite + Tailwind v4 + Zustand)
   │  REST + SSE (credentials: include)
   ▼
Backend API (Express 5 + TypeScript + Zod)
   │
   ▼
Unified AI Gateway (context windowing, truncation, capability checks, transparent fallback, usage tracking)
   │
   ▼
Provider Registry & Adapters (OpenAI, Anthropic, Gemini, Grok, Custom REST/SSE)
   │
   ▼
External AI APIs (SSRF-guarded fetch + timeout + exponential retry)

Shared SQLite Database (Node.js built-in node:sqlite, WAL mode, FK constraints, versioned SQL migrations)
```

## Key Features

- **Dual Visual Interface Modes (Decoupled from Providers)**
  - **ChatGPT Mode**: Pure black / crisp white palette, slim collapsed icon rail, pill composer with `Think` toggle, voice input, vibrant blue send/stop circle, sky-blue user bubble in light mode.
  - **Claude Mode**: Warm charcoal / parchment white palette, serif editorial display typography, terracotta starburst greeting, tall rounded card composer with `Chat | Work` toggle, active-chat footer with disclaimer + model selector.
  - Switch between **ChatGPT** and **Claude** modes or **Light** and **Dark** themes at any time **without losing or duplicating conversation history**.
- **Shared Conversation History Engine**
  - Single unified database of conversations and messages across all modes and providers.
  - Create, rename, pin/unpin, archive/restore, delete, global search (`Ctrl+K`), in-chat search, Markdown/JSON export, and public read-only sharing (with instant revoke).
  - Switching providers mid-conversation (e.g., OpenAI → Anthropic → Gemini) preserves full chronological context and tags every assistant message with its provider and model.
- **Centralized AI Provider Hub**
  - Built-in adapters for **OpenAI**, **Anthropic**, **Google Gemini**, **xAI Grok**, plus **Custom AI Providers**.
  - Per-user AES-256-GCM encrypted API keys and custom headers (keys are never returned to the frontend; only masked hints are exposed).
  - Enable/disable, set default, test connection, live model discovery, timeout/retry policy, and error tracking.
- **Custom API Endpoint Builder**
  - Supports OpenAI-compatible, Anthropic-compatible, Gemini-compatible, and non-standard Custom REST APIs.
  - Configurable dot-path request/response mappings, SSE streaming content paths, token usage paths, custom headers, HTTP method, auth type (`Bearer`, `x-api-key`, custom header, query param, Basic, none), and optional JSON body templates.
  - Protected server-side by an **SSRF guard** blocking loopback, RFC1918 private ranges, link-local / cloud metadata (`169.254.169.254`), IPv6 private addresses, embedded credentials, non-HTTP schemes, and unsafe redirects.
- **Advanced Chat & Multimodal Features**
  - Real SSE streaming with Stop Generation (`AbortController`), Regenerate, inline Edit-and-Resend, Thumbs Up/Down feedback, Copy message & code blocks, Read Aloud (Web Speech API), and Voice Dictation.
  - File attachments with image support (validated against model `vision` capability), text/code uploads, and automatic **PDF text extraction** (`pdf-parse`).
- **Usage & Analytics Dashboard**
  - Tracks real provider-reported token counts (never fabricated), requests, success/failure rates, daily trend chart, and provider/model breakdowns. Clearly distinguishes estimated costs from confirmed provider billing.
- **Authentication & User Isolation**
  - Email/password auth (`scrypt` + timing-safe verification), SHA-256 hashed opaque session cookies (`HttpOnly`, `SameSite=Lax`), password reset token flow, active session management/revocation, and optional **Google OAuth 2.0**.
  - Strict per-user isolation on every conversation, attachment, provider, credential, model, setting, and usage query.

## Project Structure

```text
packages/shared/   # Shared TypeScript interfaces (messages, providers, models, SSE events)
apps/api/          # Express 5 backend, SQLite migrations, security, provider adapters, gateway, tests
apps/web/          # React 19 + Vite + Tailwind v4 dual-mode frontend & Vitest component tests
e2e/               # Playwright end-to-end tests
```

## Local Setup

### Prerequisites
- **Node.js >= 22.0.0** (uses built-in `node:sqlite`)
- **pnpm >= 10**

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```
Edit `.env` to set `ENCRYPTION_KEY` (64 hex chars for production) and optional provider keys / Google OAuth credentials:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> **Note:** Setting `ALLOW_LOCAL_CUSTOM_ENDPOINTS=true` allows connecting custom providers to local runtimes like Ollama (`http://localhost:11434/v1`) during local development. Keep it `false` in production.

### 3. Run Database Migrations
Migrations also run automatically on server boot. To run explicitly:
```bash
pnpm db:migrate
```

### 4. Start Development Servers
```bash
pnpm dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001/api/health`

## Provider Setup

After registering/signing in, open **Providers** in the sidebar to enter API keys (stored encrypted per account), or set optional system-level fallback keys in `.env`:

| Provider | Env Variable (Optional) | Default Base URL | Auth Method |
| --- | --- | --- | --- |
| OpenAI | `OPENAI_API_KEY` | `https://api.openai.com/v1` | `Authorization: Bearer` |
| Anthropic | `ANTHROPIC_API_KEY` | `https://api.anthropic.com/v1` | `x-api-key` |
| Google Gemini | `GEMINI_API_KEY` | `https://generativelanguage.googleapis.com/v1beta` | `?key=...` |
| xAI Grok | `XAI_API_KEY` | `https://api.x.ai/v1` | `Authorization: Bearer` |
| Custom API | Configured per user in UI | Any HTTPS external URL | Configurable |

## Testing & Verification Commands

```bash
# Typecheck and build all packages
pnpm build

# Run backend unit, security, adapter, and API integration tests (mocked upstream fetch)
pnpm test:api

# Run frontend component tests
pnpm test:web

# Run Playwright E2E tests
pnpm test:e2e
```

## Production Deployment Checklist

1. Set `NODE_ENV=production`, a strong 64-hex-char `ENCRYPTION_KEY`, `COOKIE_SECURE=true`, and exact `CORS_ORIGIN` / `PUBLIC_APP_URL`.
2. Ensure `ALLOW_LOCAL_CUSTOM_ENDPOINTS=false`.
3. Configure HTTPS reverse proxy (Nginx/Caddy/Cloudflare) with SSE buffering disabled (`X-Accel-Buffering: no` is already sent by `/api/chat/stream`).
4. Build with `pnpm build` and start the API with `pnpm --filter @omnichat/api start`, serving `apps/web/dist` via your web server or CDN.
5. Configure periodic backups for `DATABASE_PATH` (`data/omnichat.sqlite`) and `UPLOAD_DIR`.
6. Optionally configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL` to enable Google OAuth 2.0.
