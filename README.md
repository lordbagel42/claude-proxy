# claude-proxy

A Cloudflare Worker that exposes an Anthropic Messages API–compatible endpoint
backed by your Claude subscription (Pro/Max) instead of API credits. Point any
Anthropic SDK or tool at it with a proxy key; the Worker swaps in your
subscription OAuth token and shapes requests the way Claude Code does.

```diagram
┌────────────┐  x-api-key: <proxy key>   ┌──────────────┐  Bearer <OAuth token>   ┌───────────────────┐
│ SDK / tool │ ────────────────────────▶ │ claude-proxy │ ──────────────────────▶ │ api.anthropic.com │
└────────────┘ ◀──── SSE / JSON ──────── └──────────────┘ ◀──── SSE / JSON ────── └───────────────────┘
```

Supported routes: `POST /v1/messages` (streaming and non-streaming),
`POST /v1/messages/count_tokens`, `GET /v1/models`, `GET /v1/models/:id`, and
an unauthenticated `GET /health`. See [docs/upstream.md](docs/upstream.md) for
exactly what the proxy changes.

> Using a subscription through a proxy is subject to Anthropic's terms for
> your plan. Keep the proxy private: anyone with a proxy key spends your
> subscription's usage limits.

## Setup

Requires Node.js 24+ and pnpm.

```sh
pnpm install
claude setup-token          # prints a one-year sk-ant-oat01-… token
```

### Local development

```sh
cp .dev.vars.example .dev.vars   # fill in the token and a proxy key
pnpm dev                          # http://localhost:8787
```

### Deploy

```sh
pnpm exec wrangler login
pnpm exec wrangler secret put CLAUDE_CODE_OAUTH_TOKEN
pnpm exec wrangler secret put PROXY_KEY_LAPTOP # one secret per client
pnpm run deploy
```

The Worker is served at `https://claude.raygen.dev` through a Cloudflare
custom domain (`routes` in `wrangler.jsonc`), which requires the `raygen.dev`
zone to be in the same Cloudflare account. Wrangler creates the DNS record and
certificate on deploy. To use a different hostname, change that route.

Generate proxy keys with `openssl rand -hex 32`. Each client gets its own
`PROXY_KEY_<NAME>` secret, so adding or revoking one never touches the others:

```sh
openssl rand -hex 32 | pnpm exec wrangler secret put PROXY_KEY_PI   # add
pnpm exec wrangler secret delete PROXY_KEY_PI                       # revoke
```

[docs/keys.md](docs/keys.md) is the step-by-step runbook, and
[docs/harnesses.md](docs/harnesses.md) shows how to point SDKs, Claude Code,
and fx at the proxy. The lowercased `<NAME>` labels that client in analytics.
The older comma-separated `PROXY_API_KEYS` secret still works; its keys appear as
`legacy-1`, `legacy-2`, … in order. The proxy refuses all API requests when no
key is configured.

| Name | Kind | Purpose |
| --- | --- | --- |
| `CLAUDE_CODE_OAUTH_TOKEN` | secret | Subscription token from `claude setup-token`. |
| `PROXY_KEY_<NAME>` | secret | One client key per secret; `<NAME>` labels analytics. |
| `PROXY_API_KEYS` | secret | Legacy comma-separated client keys. |
| `ANALYTICS` | Analytics Engine | Dataset `claude_proxy_requests`; optional. |
| `STATS` | Durable Object | `StatsStore`, backs the usage page; optional. |
| `UPSTREAM_BASE_URL` | var | Defaults to `https://api.anthropic.com`. |
| `CLAUDE_CODE_VERSION` | var | Version in the upstream `User-Agent`. |

## Usage

Clients send the proxy key as `x-api-key` or `Authorization: Bearer`.

```sh
curl https://claude.raygen.dev/v1/messages \
  -H "x-api-key: $PROXY_KEY" -H "content-type: application/json" \
  -d '{"model":"claude-sonnet-5-5","max_tokens":1024,
       "messages":[{"role":"user","content":"Hello"}]}'
```

```ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({
  baseURL: "https://claude.raygen.dev",
  apiKey: process.env.PROXY_KEY,
});
```

Every request gets the Claude Code identity as its first system block (the
subscription requires it for non-Haiku models); your own system prompt follows
it unchanged. Subscription usage is reported in the
`anthropic-ratelimit-unified-*` response headers.

Fast mode is disabled: requests with `speed: "fast"` silently run at standard
speed with the same model and reasoning settings. Fast-mode beta flags are
also removed before forwarding.

## Development

```sh
pnpm check   # biome lint/format check, tsc, vitest
pnpm format
```

See [AGENTS.md](AGENTS.md) for the workflow: trunk-based development on
`main` with small Conventional Commits.

### Continuous deployment

`.github/workflows/ci.yml` runs `pnpm check` on every push to `main`. To also
deploy from CI, set the repository variable `CLOUDFLARE_DEPLOY=true` and the
secrets `CLOUDFLARE_API_TOKEN` (Workers edit permission) and
`CLOUDFLARE_ACCOUNT_ID`. Worker secrets stay managed with `wrangler secret`.

## Usage page

`https://claude.raygen.dev/` (also `/stats`) is a public dashboard of
aggregate usage: requests, input/output/cache tokens (plus an overall total),
tool calls by tool name, models, clients, stop reasons, errors, thinking and effort
settings, latency and time to first token (including per-model trend panels for spend, requests, tokens, and median TTFT), subscription rate-limit utilization
(5-hour and 7-day windows), what the traffic would have cost at pay-as-you-go
API prices (`src/pricing.ts`; requests on models it doesn't know are counted
as unpriced), and the 50 most recent requests. The raw data is at
`/stats.json?range=12h|24h|7d|30d|90d|365d`. It never shows usage per proxy key or
key names, and never stores prompt or completion text.

Each proxied request writes one metadata row to the `StatsStore` Durable Object
(SQLite storage, a single instance; schema in `src/stats.ts`). It needs no
setup beyond deploying; the `migrations` entry in `wrangler.jsonc` creates it.

Durable Objects bill every row a query reads, and the Free plan stops all of
an account's Durable Objects for the rest of the UTC day after 5M. So the page
never aggregates the whole table: completed days are folded once into 6-hour
rollups, each computation reads the rows it needs once, results are cached for
5 to 60 minutes depending on the range, and once the page's queries have read
1M rows in a UTC day it serves cached results until midnight.

## Analytics Engine

Every `/v1/messages` and `count_tokens` request also writes one data point to the
`claude_proxy_requests` Analytics Engine dataset: key name, path, model,
stream flag, status, duration, and for successful messages the input, output,
cache-read and cache-write token counts. Prompts and completions are never
recorded. Summarize usage per key and model with:

```sh
CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… scripts/usage.sh 30   # last 30 days
```

The token needs **Account Analytics: Read**. Columns: `index1`/`blob1` key,
`blob2` path, `blob3` model, `blob4` `stream`|`json`, `double1` status,
`double2` ms, `double3`–`double6` input, output, cache-read, cache-write
tokens. Pass `--sql "…"` to run your own query.
