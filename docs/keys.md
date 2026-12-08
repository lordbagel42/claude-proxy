# Adding a proxy key

Each client of the proxy gets its own Worker secret named `PROXY_KEY_<NAME>`.
This page is a runbook an agent can follow to add, rotate, or revoke one. Adding
a key needs no code change, commit, or deploy: `wrangler secret put` publishes a
new Worker version with the secret immediately.

## Before you start

- Work from a checkout of this repository with dependencies installed
  (`pnpm install`).
- Wrangler must be authenticated to the Cloudflare account that owns the
  `claude-proxy` Worker. Check with `pnpm exec wrangler whoami`. In an Amp orb,
  the `CLOUDFLARE_API_KEY` and `CLOUDFLARE_EMAIL` environment variables
  authenticate it; do not run `wrangler login` there.
- Pick a name for the client, such as `fx` for the fx coding agent. The secret is
  `PROXY_KEY_` plus the name in upper case. The lowercased suffix labels the
  client in request logs and Analytics Engine; it never appears on the public
  usage page. List the names already in use with
  `pnpm exec wrangler secret list`, and pick a new one unless you mean to rotate.

## Add the key

Generate the key into a private file, upload it, and keep the file until the
key has reached the person or harness that will use it. Never print the key
into a transcript, log, commit, or chat message.

```sh
umask 077
openssl rand -hex 32 | tr -d '\n' > /tmp/proxy-key-fx
pnpm exec wrangler secret put PROXY_KEY_FX < /tmp/proxy-key-fx
```

Cloudflare cannot show a secret's value after it is set, so this file is the
only copy. Hand it over through a secret store, such as an Amp secret, the
harness's own credential store, or a password manager, then delete the file.

## Verify it

Wait a few seconds for the new version to roll out, then send a small Haiku
request with the new key and one with a wrong key:

```sh
curl -sS https://claude.raygen.dev/v1/messages \
  -H "x-api-key: $(cat /tmp/proxy-key-fx)" -H "content-type: application/json" \
  -d '{"model":"claude-haiku-5-5","max_tokens":10,
       "messages":[{"role":"user","content":"Say ok"}]}'

curl -sS -o /dev/null -w '%{http_code}\n' https://claude.raygen.dev/v1/messages \
  -H "x-api-key: wrong" -H "content-type: application/json" -d '{}'
```

The first returns a `message` object; the second prints `401`. A `401` for the
new key usually means the secret name lacks the `PROXY_KEY_` prefix or the
key file had a stray character.

## Rotate or revoke

To rotate, run the same `secret put` with the same name and a new value; the old
value stops working as soon as the new version is live. To revoke:

```sh
pnpm exec wrangler secret delete PROXY_KEY_FX
```

Ask the owner before revoking or rotating a key someone else uses, because it
cuts that client off.

## Keys in use

`PROXY_KEY_PI`, `PROXY_KEY_VERCEL`, `PROXY_KEY_CLOUDFLARE-AI-GATEWAY`,
`PROXY_KEY_FX` (the fx coding agent), and the legacy `PROXY_API_KEYS`. Update
this list when you add or revoke a key.
