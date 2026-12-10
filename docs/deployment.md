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

The `Dockerfile` at the repo root builds it:

```
docker build -t balgarshtina .                                  # for this machine
docker build --platform linux/amd64 -t balgarshtina .           # for an x86 VPS when building on an Apple Silicon Mac
docker run --rm -p 3000:3000 -e DATABASE_URL=… balgarshtina      # against the compose Postgres: add --network balgarshtina_default and use host `postgres`
```

- Multi-stage build on `node:24-slim`: install with pnpm (only the package manifests are copied first, so the install layer is cached) → `pnpm build` (Vite builds `apps/web/dist`, then tsdown bundles the server together with `game-core` and `protocol`) → **`pnpm deploy --legacy --filter @balgarshtina/server --prod /out`** → copy `/out` into a fresh `node:24-slim` and run it as the `node` user.
  `--legacy` because pnpm 10 otherwise wants `inject-workspace-packages`; the workspace packages are bundled, so nothing of theirs needs injecting. `pnpm deploy` leaves out git-ignored `dist/`, so the build copies the bundle in explicitly.
- `/app` holds `dist/` (bundle + migrations), `node_modules/` (production dependencies only, ~60 MB), `package.json` and `web/` (the client; `WEB_DIST_DIR=/app/web`). Most of the ~420 MB is the Node base image.
- Build on the same platform as the server, or pass `--platform`: `@node-rs/argon2` installs a native binary for the platform it is installed on, and the builder and runtime stages share it.
- **Bundle AdminJS's frontend during the build.** Bundling at startup is slow and uses too much memory on the VPS.
- Migrations run at startup: `buildApp` opens the pool and applies pending migrations with Drizzle's built-in migrator (`src/db/migrate.ts`) before rooms are restored and before the server listens. If they fail, the process exits and the pod restarts. tsdown copies `src/db/migrations` to `dist/migrations`, so the image needs no drizzle-kit.
- The image sets `WEB_DIST_DIR=/app/web`; the default, `../../web/dist` from the bundle, only matches the repo layout. Without an `index.html` there the server logs it and serves only the API.
- Healthcheck route: `GET /healthz`.

## Local development

**Sharing a local game with friends:** run `pnpm dev`, then `pnpm share` in a second terminal. It opens a Cloudflare quick tunnel (no account needed) to the Vite server on :5173 and prints a `https://….trycloudflare.com` URL;
Vite allows `.trycloudflare.com` hosts, and its proxy carries `/api` and `/ws` on to the server. `pnpm share:prod` tunnels :3000 instead, for the built app (`pnpm build && pnpm --filter @balgarshtina/server start`).
The URL changes every time and lives only while the command runs; a brand-new subdomain can take a minute to resolve. Everyone shares one IP as far as the server's rate limit is concerned (10 rooms created a minute), which is fine for a group of friends.
Needs `cloudflared` (`brew install cloudflared`).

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
