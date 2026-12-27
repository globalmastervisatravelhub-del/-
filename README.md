# Ayan Play

A virtual-points arcade platform built with React, Express, tRPC, Drizzle, and MySQL.

## Run locally

Use Node.js 22 and pnpm 10.18.0. Copy `.env.example` to `.env` and configure
the database and Better Auth values before starting the app.

```bash
corepack enable && corepack prepare pnpm@10.18.0 --activate
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm start
```

`pnpm start` applies pending checked-in Drizzle migrations before serving
`dist/` on `PORT` (default 3000). `pnpm db:migrate` can also be run explicitly.

## Deploy

- **Docker Compose:** configure the required values in `.env`, then run
  `docker compose -f deploy/docker-compose.yml up -d --build`.
- **Railway:** deploy from the repository root using the included `Dockerfile`
  and root `railway.json`; configure `DATABASE_URL`, `BETTER_AUTH_SECRET`,
  and `BETTER_AUTH_URL` in the Railway service variables. Use TLS for external
  MySQL connections; only use `allowPublicKeyRetrieval=true` over a trusted
  private connection when the database requires it.

Both deployments run the pending migrations at startup and expose
`/api/health` for health checks. See `DEPLOY_HANDOFF.md` for environment,
domain, and post-deploy guidance.
