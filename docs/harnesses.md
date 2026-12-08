# Connecting a harness

Any agent harness, SDK, or tool that speaks the Anthropic Messages API can use
the proxy. It needs three things:

- Base URL `https://claude.raygen.dev`. Harnesses that append only `/messages`
  need `https://claude.raygen.dev/v1`.
- A proxy key of its own, sent as `x-api-key` or `Authorization: Bearer`. Get
  one by following [Adding a proxy key](keys.md); never reuse another client's
  key, so each client can be revoked alone.
- A model ID from `GET /v1/models`, such as `claude-sonnet-5-5` or
  `claude-haiku-5-5`. IDs with an `anthropic/` prefix also work.

The proxy has no OpenAI Chat Completions or Responses routes and answers them
with `404`. Point tools that only speak those APIs at a gateway that translates
to Anthropic Messages.

## What the harness should expect

The proxy puts the Claude Code identity in front of every system prompt, so the
harness's own system prompt arrives second and unchanged. Requests for fast mode
(`speed: "fast"`) run at standard speed. Streaming, tools, thinking, prompt
caching, `count_tokens`, and the model list work as they do on the Anthropic
API. Usage limits are the subscription's, reported in the
`anthropic-ratelimit-unified-*` response headers. See
[upstream.md](upstream.md) for every change the proxy makes.

## Check the key first

```sh
export CLAUDE_PROXY_KEY=…   # the client's proxy key
curl -sS https://claude.raygen.dev/v1/models -H "x-api-key: $CLAUDE_PROXY_KEY"
```

A list of models means the key works; a `401` means it does not.

## Anthropic SDKs

```ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({
  baseURL: "https://claude.raygen.dev",
  apiKey: process.env.CLAUDE_PROXY_KEY,
});
```

The Python SDK takes the same `base_url` and `api_key`. Tools built on the SDKs
usually also read `ANTHROPIC_BASE_URL` and `ANTHROPIC_API_KEY` from the
environment.

## Claude Code

```sh
export ANTHROPIC_BASE_URL=https://claude.raygen.dev
export ANTHROPIC_AUTH_TOKEN="$CLAUDE_PROXY_KEY"
claude
```

`ANTHROPIC_AUTH_TOKEN` sends the key as a bearer token without Claude Code's
prompt to approve a custom API key.

## fx

fx (Vercel Labs' coding agent) connects through a custom model connection with
the `anthropic-messages` protocol. Add this to `~/.fx/settings.json` (custom
connections cannot go in a project's `.fx.json`):

```json
{
  "provider": "claude-proxy",
  "providers": {
    "claude-proxy": {
      "protocol": "anthropic-messages",
      "base_url": "https://claude.raygen.dev/v1",
      "auth": { "type": "bearer", "env": "CLAUDE_PROXY_KEY" },
      "fetch_models": true,
      "model_defaults": {
        "context_window": 200000,
        "max_output_tokens": 32000,
        "supports_tool_use": true,
        "supports_vision": true
      }
    }
  },
  "models": { "claude-proxy": "claude-sonnet-5-5" }
}
```

Then run it with the `fx` key in the environment:

```sh
export CLAUDE_PROXY_KEY=…   # value of PROXY_KEY_FX
fx models                    # lists the proxy's models
fx ask "Summarize this repository"
```

`fetch_models` fills the model picker from the proxy. `context_window` drives
fx's automatic compaction; raise it per model under `model_metadata` to use a
model's full window. To offer effort levels, declare them per model, for
example `"reasoning_efforts": { "high": { "thinking": { "type": "enabled",
"budget_tokens": 8192 } } }`.
