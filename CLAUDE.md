# Българщина — multiplayer party card game

A browser game in the style of Cards Against Humanity, with our own cards (Bulgarian first, English later).
Friends play together on PCs and phones in real time over WebSockets. A native app may come later.

**Status:** `packages/game-core` (rules, decks, per-player views) and `packages/protocol` (game contract, WebSocket and HTTP schemas) are done and tested. `apps/server` serves `/healthz`, the room and pack routes (`http/`) and the `/ws` gateway (`ws/`) on top of `RoomManager` (`rooms/`). Rooms save to `room_snapshots` through `PostgresSnapshotStore` (`db/postgres-snapshot-store.ts`), so they survive a restart. Cards come from `CardCatalog` (`cards/catalog.ts`), which loads every active card into memory at startup and also builds the `GET /api/packs` list per locale; Packs travel as versioned `.pack.json` files (`packages/protocol/src/pack-file.ts`, served as `/pack.schema.json`): `db:seed` creates every missing pack in `db/seed/packs/` (the starter pack `base`), `cards:import` / `cards:export` and the admin's "Импорт на тесте" page and "Експорт" action import (dry run first, update by `cards.import_id`) and export them. The Drizzle schema (`db/schema.ts`: packs, pack_locales, cards, card_locales, card_requests, admin_users, room_snapshots, games, game_players, rounds, plays) and its migrations exist. `buildApp` opens the `pg` pool, applies pending migrations, loads the card catalog before restoring rooms, and closes the pool on shutdown. `apps/web` is the React client: home, create (packs + 18+), join by link or code, lobby, and the playing, judging and game-over screens, animated with Motion (fanned hand, thrown cards, flips; see docs/ui.md). Players can suggest cards from a modal on every screen (`POST /api/card-requests` → `card_requests`, rate-limited). The server serves its build at `/`.
AdminJS at `/admin` (`admin/`, on when `ADMIN_COOKIE_SECRET` is set) edits packs, cards, translations and admin users, approves or rejects suggestions, and shows live rooms with close and kick (`byAdmin`); card edits reload the catalog and refresh running games (`refreshCards`); `POST /api/cards/reload` (bearer `CARD_RELOAD_TOKEN`) does the same after changes outside AdminJS.
Game history: the reducer keeps the current game's round log in `GameState.log`; when a game reaches `gameOver` the Room saves it in the background through the `GameHistoryStore` port (`PostgresGameHistory`: `games`, `game_players`, `rounds`, `plays`, one transaction). The admin shows history read-only under "История" and a "Статистика на картите" page (plays, wins and win rate per response card; rounds, skips and average submissions per prompt). Players can swap their hand for a point (`swapHand`) and react to revealed cards (😂 🔥 💀 👎, `react`, anonymous counts; the Room rate-limits it). Game over is a modal with confetti (`canvas-confetti`), a podium, the card of the game and up to four awards, computed by `awardsFor(log)` in `viewFor`. Rooms play in judge mode or "everyone votes" mode (`Settings.mode`): in vote mode there is no judge, the `voting` phase shows every card face up, each player votes for someone else's card (`vote`; secret until the result, then counts and voters are shown), ties share the win, and history records `rounds.mode` and `plays.votes` (a round's winners are its plays with `won`). `/KQZP/tv` is the TV view: a watcher connects with `/ws?room=KQZP&watch=1` (no token, at most 10, not in the game or the snapshot) and gets `publicView`, which `viewFor` is built on; the TV lays out a 1280×720 stage scaled to the screen and reuses the players' components through `watcherView`. Players can throw quick phrases (`{ t: 'phrase', phraseId }`, ids in `QUICK_PHRASES`, text in the client): the Room rate-limits them (one per 3 s) and sends a `phrase` event to everyone, outside `game-core`; they show as speech bubbles at the sender's avatar. Next: the remaining features in [docs/roadmap.md](docs/roadmap.md), one at a time, and play-test fixes.

## Commands

```
pnpm install
cp apps/server/.env.example apps/server/.env   # DATABASE_URL points at the compose Postgres; set ADMIN_COOKIE_SECRET for /admin, CARD_RELOAD_TOKEN for /api/cards/reload
docker compose up -d   # Postgres 18 on :5432 (user/password/db: balgarshtina), data in a named volume
pnpm dev          # server (tsx watch, :3000) and web (Vite, :5173, proxies /api and /ws to :3000); open :5173
pnpm share        # while pnpm dev runs: Cloudflare quick tunnel to :5173, prints a public trycloudflare.com URL (needs cloudflared)
docker build -t balgarshtina .   # production image: server + web build, runs migrations at startup (see docs/deployment.md)
pnpm build        # Vite builds apps/web/dist, tsdown bundles apps/server into dist/index.js (it serves the web build), then the admin's components into dist/.adminjs
pnpm typecheck    # tsc --noEmit in every package
pnpm test         # vitest, all projects (server tests need the compose Postgres)
pnpm lint         # biome check; pnpm format to fix
pnpm --filter @balgarshtina/server db:generate   # after editing src/db/schema.ts: writes a SQL migration
pnpm --filter @balgarshtina/server db:migrate    # applies pending migrations to DATABASE_URL
pnpm --filter @balgarshtina/server db:seed       # creates every missing pack in src/db/seed/packs and the first admin user (each skipped if present)
pnpm --filter @balgarshtina/server cards:import <file> [--update] [--dry-run]   # imports a .pack.json into DATABASE_URL
pnpm --filter @balgarshtina/server cards:export <slug> [--out <file>]           # exports a pack as .pack.json (saves the ids it fills in)
```

TypeScript uses `moduleResolution: "Bundler"`: relative imports have no file extension, and `tsc` only type-checks.
Workspace packages have no build step: they export `src/index.ts`, and the server bundle (and later Vite) compiles them.
tsdown bundles workspace packages and keeps npm dependencies external, so any npm dependency of a workspace package must also be listed in `apps/server`'s dependencies.

## Read these before working on a topic

| Topic                                                                               | Doc                                          |
| ----------------------------------------------------------------------------------- | -------------------------------------------- |
| System design: one process, layers, rooms, scaling path                             | [docs/architecture.md](docs/architecture.md) |
| Game rules and how `game-core` implements them (phases, actions, decks, randomness) | [docs/game-rules.md](docs/game-rules.md)     |
| Database schema (Drizzle, Postgres on Neon), pack import and export, AdminJS        | [docs/data-model.md](docs/data-model.md)     |
| HTTP routes, the WebSocket message protocol and the pack file format                | [docs/protocol.md](docs/protocol.md)         |
| UI mockups (artifact link and sources), visual style, animations                    | [docs/ui.md](docs/ui.md)                     |
| Docker, VPS deploy, Neon                                                            | [docs/deployment.md](docs/deployment.md)     |
| Why things are the way they are, and what was rejected                              | [docs/decisions.md](docs/decisions.md)       |
| Agreed features not built yet, with their specs and build order                     | [docs/roadmap.md](docs/roadmap.md)           |

## Stack

TypeScript everywhere, Node 24 LTS, pnpm workspaces.

- **Server:** Fastify, `@fastify/websocket` (ws), zod + `fastify-type-provider-zod`, pino (Fastify's built-in logger), `@fastify/rate-limit`, `@fastify/static` (serves the web build)
- **Data:** Postgres on Neon (free tier, pooled connection string), Drizzle ORM + drizzle-kit migrations
- **Admin:** AdminJS + `@adminjs/fastify` + **`@adminjs/sql`**. This is not a Drizzle adapter: AdminJS inspects the tables Drizzle creates. Admin passwords use `@node-rs/argon2`.
- **Client:** React 19, Vite, Tailwind v4, shadcn-style components on `radix-ui` (lobby and forms), zustand, Motion (`motion/react`) for card animations
- **Tooling:** Vitest, Biome (lint + format; keep `noFloatingPromises` on)
- **Deploy:** a single Docker image from GHCR, run with Docker Compose behind nginx on a VPS (`deploy/`); GitHub Actions deploys over SSH. One container; the database is external.

## Repo layout

```
apps/server/          Fastify: http/, ws/, rooms/, admin/ (AdminJS; components/ are its React 18 components), db/ (Drizzle schema + migrations, seed/packs), cards/ (catalog, pack import and export), cli/ (cards:import, cards:export)
apps/web/             React client (Vite): lib/ (pure helpers), game/ (socket + store), components/, screens/
packages/game-core/   pure rules: apply(state, action), viewFor(state, playerId), rng, deck logic + tests
packages/protocol/    zod schemas shared by server and client: messages, actions, player views
docs/                 project docs; docs/design/mockups holds the UI mockup sources
```

## Rules that must not be broken

1. **The server is the authority.** Clients send intentions; `game-core` validates every action (phase, player, ownership).
2. **`game-core` is pure.** No I/O, no `Math.random()`, no `Date.now()`. Randomness comes from a seed stored in the game state; time comes in through actions.
3. **One writer per room.** A `Room` applies actions one at a time through its queue.
4. **Per-player views.** `viewFor` hides other players' hands, the draw piles, the RNG seed, the text of face-down submissions, and who played which submission (until the winner is picked).
5. **Send full snapshots, not diffs.** After every change, each player gets their full view plus a `version` number. Reconnecting just means sending a new snapshot.
6. **A player is not a socket.** A player token identifies the player; sockets come and go.
7. **No turn timers in the MVP.** The host can skip a player, skip a round or kick someone, and these are ordinary reducer actions, so timers can send the same actions later.

## Conventions

- UI copy is Bulgarian. Code, comments and docs are English.
- **No code comments**, unless a comment records a decision that must stay visible in the code so the code doesn't get rewritten over and over (for example: why something non-obvious is done this way). Explain everything else in clear names, types and tests, and put design reasoning in `docs/`.
- The game name "Българщина" is a working title.
- Card text marks blanks with `___` (three or more underscores). The number of blanks must equal `pick`.
