# Share backend

A Cloudflare Worker that lets the desktop app publish an exported HTML board at a link, public or behind a
password, for 1 to 30 days. Storage: **R2** for the files, **KV** for everything else. The desktop app talks to it only when the person uses File > Share online
(see [docs/SHARING.md](../docs/SHARING.md)).

## How a person gets access without registering

1. `POST /v1/auth/start {email}` emails an 8-digit code (valid 10 minutes).
2. `POST /v1/auth/verify {email, code}` returns a device **token** (`vt_...`, valid 30 days). The app keeps it
   in the OS credential store and sends `Authorization: Bearer <token>` on every other call.

No password, no account page. The service stores a keyed hash of the address (HMAC), never the address.

## Why the API is not open to anyone

| Layer | What it does |
| --- | --- |
| Verified email | Every `/v1/shares*` call needs a token that only a verified inbox can obtain. |
| Code hygiene | 8 digits, single use, 5 guesses, 10 min life, 60 s resend cooldown, 5 codes per address per hour. Codes are stored as HMACs. |
| Per-IP throttles | Workers Rate Limiting bindings `RL_AUTH` / `RL_API` / `RL_VIEW` (per Cloudflare location). |
| Quotas | `MAX_ACTIVE_SHARES` (50), `MAX_SHARES_PER_DAY` (20), `MAX_UPLOAD_BYTES` (10 MB) per person. |
| Optional allowlist | `ALLOWED_EMAIL_DOMAINS=corp.com,partner.com` restricts who can sign in (empty = anyone). |
| Content check | Only a standalone HTML page containing an `<svg>` (the app's export shape) is accepted. |
| Revocation | `POST /v1/auth/logout` deletes the token. Tokens are stored only as SHA-256 hashes. |

A secret baked into a desktop app can be extracted, so there is deliberately no shared "app key". The gate is
the mailbox. Limits are approximate: KV is eventually consistent and the rate limiter is per location.

## API

All JSON. Errors: `{"error":{"code","message"}}`.

| Call | Auth | Notes |
| --- | --- | --- |
| `GET /v1/config` | - | `expiryOptions` (`1d 3d 7d 14d 30d`), `maxUploadBytes`, `maxActiveShares` |
| `POST /v1/auth/start` | - | `{email}` -> 202 `{retryAfter}` |
| `POST /v1/auth/verify` | - | `{email, code}` -> `{token, expiresAt}` |
| `POST /v1/auth/logout` | Bearer | 204 |
| `POST /v1/shares` | Bearer | `{html, expiresIn, title?, password?}` -> 201 `{id, url, expiresAt, protected}` |
| `GET /v1/shares` | Bearer | the caller's active shares |
| `PUT /v1/shares/:id` | Bearer | `{html, title?}` -> `{id, url, expiresAt, protected}`; replaces the page, keeps link, expiry and password |
| `DELETE /v1/shares/:id` | Bearer | 204; someone else's id is a 404 |
| `GET /s/:id` | - | the page (or a password form) |
| `POST /s/:id/unlock` | - | form field `password`; sets a 1 h cookie scoped to `/s/:id` |

Share ids are 128-bit random, so a public link cannot be guessed.

## Expiry

The share record in KV carries `expiresAt` and a matching KV TTL, and every read checks it, so a link dies on
time. The R2 object is stored under `<tier>/<id>.html` and a lifecycle rule per tier removes stragglers (for
example after a failed upload) a day later. Deleting a share removes the object at once.

## Password protection

The password is PBKDF2-SHA256 (100,000 rounds, the Workers maximum) hashed with a random salt. The file is
withheld until `/unlock` succeeds; 10 wrong guesses per IP per share lock that IP out for 15 minutes. The file
is not encrypted at rest, so the operator of the Cloudflare account can read it.

## Safety of the served page

The export contains script and is user-supplied, so it is served with
`Content-Security-Policy: sandbox allow-scripts; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; ...`.
It runs in an opaque origin, cannot reach this Worker or its cookies, cannot post data out and cannot be framed.
Responses are `no-store`, `noindex`, `nosniff`, `no-referrer`. Serve `/s/*` from a domain that does not share
cookies with anything sensitive.

## Deploy

```powershell
cd backend
npm install
npx wrangler kv namespace create KV          # put the id in wrangler.jsonc
npx wrangler r2 bucket create visual-thinker-shares
foreach ($d in 1,3,7,14,30) { npx wrangler r2 bucket lifecycle add visual-thinker-shares "expire-$($d)d" "$($d)d/" --expire-days ($d + 1) }
npx wrangler secret put SERVER_SECRET        # 32+ random characters
# set PUBLIC_BASE_URL and MAIL_FROM in wrangler.jsonc, then:
npx wrangler deploy
```

Deploys now go through `cf` (`cf deploy`; the config lives in `cloudflare.config.ts`). `wrangler.jsonc` is kept only
because the vitest plugin reads it for the test bindings; change a binding or variable in both files.

Mail goes out through Cloudflare Email Service (the `EMAIL` `send_email` binding, `src/mail.ts`). The sending domain
of `MAIL_FROM` must be onboarded under Email Service (`cf email-sending subdomains`), and the binding only allows
that sender. On the Workers Free plan it can send only to verified destination addresses; arbitrary recipients
need the Workers Paid plan.
(typecheck plus the vitest suite, which runs inside the Workers runtime).

## Not covered

Desktop-app UI and the host-side HTTP client, abuse reporting or an admin takedown endpoint, and changing a
share's password or expiry after creation (delete and re-share instead). Updating replaces only the page.
