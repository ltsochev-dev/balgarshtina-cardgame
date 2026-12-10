# Deployment

Target: a **~$10 VPS running k3s**, a custom domain, **one pod**. The database is external (Neon), so no database pod is needed.

```
Deployment  app   replicas: 1, strategy: Recreate      (Fastify: client + /admin + /api + /ws)
Ingress     example.bg → app:3000                       (Traefik, k3s's built-in ingress; WebSockets work without extra config)
TLS         cert-manager + Let's Encrypt
Secrets     DATABASE_URL (Neon pooled), ADMIN_COOKIE_SECRET, …
```

## Why `replicas: 1` and `Recreate`

Rooms live in memory. A rolling update would run two pods at once, and players in the same room could end up on different pods.
With Recreate: on `SIGTERM` the server saves every room to `room_snapshots`, the new pod loads them, and clients reconnect with a 2–3 second blip.
Set `terminationGracePeriodSeconds` long enough for the snapshot to finish.
Several replicas only become possible with room routing (see [architecture.md](architecture.md)).

## Docker image

- Multi-stage build: install with pnpm → `pnpm build` (Vite builds `apps/web/dist`, then tsdown bundles the server together with `game-core` and `protocol`) → **`pnpm deploy --filter @balgarshtina/server --prod /out`** → copy `/out` into a slim Node 24 image.
- **Bundle AdminJS's frontend during the build.** Bundling at startup is slow and uses too much memory on the VPS.
- Migrations run at startup: `buildApp` opens the pool and applies pending migrations with Drizzle's built-in migrator (`src/db/migrate.ts`) before rooms are restored and before the server listens. If they fail, the process exits and the pod restarts. tsdown copies `src/db/migrations` to `dist/migrations`, so the image needs no drizzle-kit.
- Copy `apps/web/dist` into the image and point `WEB_DIST_DIR` at it (the default, `../../web/dist` from the bundle, only matches the repo layout). Without an `index.html` there the server logs it and serves only the API.
- Healthcheck route: `GET /healthz`.

## Local development

`compose.yaml` runs `postgres:18.1-alpine` on port 5432 with fixed credentials (`balgarshtina` / `balgarshtina`, database `balgarshtina`), so `apps/server/.env.example` works as is.
Data lives in the `postgres-data` volume and survives `docker compose down`; `docker compose down -v` wipes it.
`pnpm dev` loads `apps/server/.env` with Node's `--env-file-if-exists`. In production the variables come from the pod's environment.

## Operations

- **Memory:** k3s itself uses ~500 MB, and the app is expected to use ~150–250 MB including AdminJS.
- **Backups:** Neon handles them (point-in-time restore; the window is short on the free tier). The cards are the real asset, so occasionally run `pg_dump` to somewhere you control.
- **Raw database access:** connect with any Postgres client using the Neon connection string, or use `drizzle-kit studio` locally.
- **CI (optional):** GitHub Actions builds the image → pushes it to GHCR → k3s pulls it.
- Validate environment variables with zod at startup; refuse to start if any are missing.
- Set `TRUST_PROXY=true` in the pod: requests come through Traefik, and without it every client shares the proxy's IP for rate limiting.
