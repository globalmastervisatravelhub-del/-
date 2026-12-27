# Ayan Play — Deploy Handoff (copy-paste guide)

Virtual-points arcade platform. No real money is processed by the app:
deposit/withdraw are **manual TrxID review requests** only. Never put real
passwords, PIN/OTP, personal numbers, identity documents, remittance
receipts, or QR sticker codes in code, config, logs, or this ZIP.

## Exact versions

- Node.js: **22** (Dockerfile uses `node:22-bookworm-slim`; verified on Node v22.23.4)
- Package manager: **pnpm 10.18.0** (via Corepack; `packageManager` field in `package.json`)
- Database: **MySQL 8** (Compose example uses `mysql:8.4`)
- Key libraries: better-auth ^1.7.32, drizzle-orm ^0.45.4, drizzle-kit ^0.31.11, mysql2 ^3.27.0, express ^4.22.3, vite ^8.4.4, typescript 5.9.3

## What is in this ZIP

- `client/` + `server/` + `shared/` — frontend, API, games, `/admin` panel
- `drizzle/` — schema (`drizzle/schema.ts`), migrations `0000`–`0006` (0005 admin audit log, 0006 atomic wallet ledger), journal/snapshots
- `db/seed-admin.mjs` — safe admin-binding seed (no plaintext password)
- `.env.example` — copy to `.env` on the host and fill real values there
- `Dockerfile`, `deploy/docker-compose.yml`, `deploy/nginx.conf.example`,
  `deploy/render.yaml`, `deploy/railway.json`
- This file: `DEPLOY_HANDOFF.md`

Excluded on purpose: `node_modules/`, `.git/`, real `.env`, `dist/`,
logs, temp/cache, local uploads.

## 1. Prepare environment (owner only — secrets never go in the ZIP)

```bash
cp .env.example .env
# Edit .env on the host only. Required real values:
#   DATABASE_URL, BETTER_AUTH_SECRET (32+ chars, e.g. `openssl rand -base64 48`),
#   BETTER_AUTH_URL (public https URL, no trailing slash), MYSQL_PASSWORD,
#   MYSQL_ROOT_PASSWORD (for Compose), ADMIN_EMAIL / ADMIN_HANDLE (binding only)
```

Notes on names: the server code reads `BETTER_AUTH_SECRET` (falls back to
`MANUS_JWT_SECRET`), `BETTER_AUTH_URL`, `DATABASE_URL`, `PORT`,
`OWNER_ADMIN_EMAIL`, `OWNER_ADMIN_HANDLE`. `SESSION_COOKIE_NAME`,
`APP_URL`, and `CORS_ORIGINS` are documented in `.env.example`; the cookie
prefix is fixed as `ayanplay` in `server/_core/auth.ts` and CORS is not
read by the current same-origin server. Do not invent different names.

## 2. Custom domain DNS (so no `.manus.space` host is used)

- **A record:** create `A` → your server's public IPv4 for `@` (and `www` if used).
- **Or CNAME:** create `CNAME` → your hosting provider's target hostname.
- Wait for propagation, then enable TLS (e.g. `certbot --nginx` with
  `deploy/nginx.conf.example`, or your host's automatic HTTPS).
- Set `BETTER_AUTH_URL=https://your-domain.example` to match exactly.

## 3. Migrate, build, start, health-check

Docker Compose (app + DB):

```bash
docker compose -f deploy/docker-compose.yml up -d --build
curl -fsS http://localhost:3000/api/health        # expect {"status":"ok"}
curl -fsS http://localhost:3000/api/auth/ok       # expect {"ok":true}
```

Manual (existing MySQL 8):

```bash
corepack enable && corepack prepare pnpm@10.18.0 --activate
pnpm install --frozen-lockfile
pnpm db:migrate        # applies drizzle/0000..0006 incl. Better Auth, admin audit, atomic ledger
node db/seed-admin.mjs # binds ADMIN_EMAIL + ADMIN_HANDLE -> role ADMIN
pnpm check             # tsc --noEmit
pnpm build             # vite build + server bundle -> dist/
pnpm start             # NODE_ENV=production node dist/index.js (PORT env, default 3000)
curl -fsS http://localhost:3000/api/health
```

Admin binding detail: `drizzle/0004_better_auth.sql` already inserts the
binding row for `ayanahmedhasan9@gmail.com` + `33228800A` → `ADMIN`.
`db/seed-admin.mjs` re-asserts it idempotently. The account itself is
created by signing up in the app with that exact email + username; Better
Auth hashes the password. No password belongs in any file here.

## 4. Post-deploy smoke test

1. **Sign-up / login:** register a test account (email + username +
   password), sign out, sign in again; confirm session persists on reload.
2. **Guest preview lock:** open the app signed out; confirm guest preview
   is limited and playing/protected actions require sign-in.
3. **Deposit request:** submit a small manual TrxID deposit request;
   confirm it appears as `PENDING` in `/admin`.
4. **Approve / reject:** as admin, approve one request and check the
   balance increased after reload; reject another (if submitted) and
   confirm no balance change. Withdrawal holds must release on reject.
5. **Duplicate TrxID block:** resubmit the same TrxID; expect a conflict
   error and no second request/balance change.
6. **Reload balance:** refresh the page; wallet balance and ledger must
   match the approved amounts (append-only ledger, atomic updates).

## Boundaries (do not change silently)

- Virtual points only; no auto-payment and no ban bypass.
- Passwords are hashed by Better Auth; never store plaintext passwords,
  PIN/OTP, phone numbers, identity documents, receipts, or QR data.
- Balance changes happen only on admin approval inside a transaction
  with ledger + audit rows; duplicate TrxIDs are blocked by a unique key.

## Admin panel & PWA (added)

- `/admin` (authenticated ADMIN only, 401/403 otherwise): payment queue with
  duplicate-TrxID blocking and double-approve lock, player list with
  suspend/re-activate, manual balance adjustment, account reset, game
  on/off for all 32 games, min/max stake, animation speed, profit factor,
  and append-only audit logs (payments + account actions).
- PWA: `client/public/manifest.webmanifest` + `sw.js` (never caches `/api/`)
  and an optional "Add to Home Screen" banner. No APK is required; mobile
  Chrome works directly. If your host already serves its own manifest,
  remove the `<link rel="manifest">` in `client/index.html` or keep
  `application_owned` mode — the app manifest always wins when declared.

## Post-deploy smoke test (owner)

1. `curl https://YOUR-DOMAIN/api/health` → `{"status":"ok"}`
2. Guest: open `/` → lobby preview visible, games ask for sign-in.
3. Guest API: `admin.users.list` / `admin.settings.read` → FORBIDDEN (403).
4. Register a normal player, submit a small PENDING deposit, approve it in
   `/admin`, reload → balance increased; submit same TrxID again → blocked;
   try approving twice → second attempt blocked.
5. Admin: suspend the test player → sign-in blocked; re-activate → works.
   Adjust balance ±, then reset account → starting balance restored.
6. Toggle one game OFF in `/admin`, save, confirm it disappears from the
   lobby and playing it on the server is rejected; toggle back ON.
