# Българщина

A multiplayer party card game for the browser, in the style of Cards Against Humanity, with our own cards (Bulgarian first, English later).
Friends play together in real time on PCs and phones: one player creates a room, shares the link or the four-letter code, and everyone joins from their own device.
Each round a judge reads a prompt card, the others play their funniest response cards face down, and the judge picks a winner.

"Българщина" is a working title.

## Features

- Rooms with a shareable link or code, a lobby, and the playing, judging and game-over screens
- Pack selection and an 18+ switch per room
- Reconnecting players get their seat and hand back; rooms survive a server restart
- The host can kick players, skip a player or skip a round, so a game never gets stuck
- Players can suggest new cards; admins approve or reject them
- An admin panel (AdminJS) for packs, cards, translations, suggestions and live rooms

## Stack

TypeScript everywhere, Node 24, pnpm workspaces.

- **Server:** Fastify, WebSockets (`@fastify/websocket`), zod, Drizzle ORM on Postgres, AdminJS
- **Client:** React 19, Vite, Tailwind v4, zustand
- **Tooling:** Vitest, Biome
- **Deploy:** one Docker image (server + client + admin) on k3s, with Postgres on Neon

The server is the authority: clients send intentions, and the rules in `packages/game-core` (pure, deterministic, seeded randomness) validate every action.
After each change, every player gets a full snapshot of their own view of the game.

## Repository layout

```
apps/server/          Fastify server: HTTP API, WebSocket gateway, rooms, admin, database
apps/web/             React client
packages/game-core/   pure game rules: apply(state, action), viewFor(state, player)
packages/protocol/    zod schemas shared by server and client
docs/                 design docs and decisions
```

## Getting started

You need Node 24, pnpm 10 (`corepack enable`) and Docker (for the local Postgres).

```sh
pnpm install
cp apps/server/.env.example apps/server/.env   # works as is with the compose Postgres
docker compose up -d                           # Postgres 18 on :5432
pnpm --filter @balgarshtina/server db:seed     # starter card pack and the first admin user
pnpm dev                                       # server on :3000, client on :5173
```

Open http://localhost:5173. The server applies database migrations itself at startup.

To enable the admin panel, set `ADMIN_COOKIE_SECRET` in `apps/server/.env` (32+ characters, for example `openssl rand -base64 48`), restart, and open http://localhost:5173/admin.
Log in with the admin user that `db:seed` created.

To play with friends from your machine, run `pnpm share` while `pnpm dev` is running. It opens a temporary Cloudflare tunnel and prints a public URL (needs `cloudflared`).

## Commands

| Command          | What it does                                                    |
| ---------------- | --------------------------------------------------------------- |
| `pnpm dev`       | Server and client in watch mode                                 |
| `pnpm build`     | Production build of the client, the server and the admin bundle |
| `pnpm test`      | All tests (server tests need the compose Postgres)              |
| `pnpm typecheck` | TypeScript in every package                                     |
| `pnpm lint`      | Biome lint and format check (`pnpm format` fixes)               |
| `pnpm share`     | Public tunnel to the dev client                                 |

Database commands (`db:generate`, `db:migrate`, `db:seed`, `db:studio`) run with `pnpm --filter @balgarshtina/server <command>`.

## Docker

```sh
docker build -t balgarshtina .
docker run --rm -p 3000:3000 -e DATABASE_URL=postgres://… -e ADMIN_COOKIE_SECRET=… balgarshtina
```

The image serves the client at `/`, the API at `/api`, WebSockets at `/ws` and the admin at `/admin`. See [docs/deployment.md](docs/deployment.md).

## Documentation

| Topic                                          | Doc                                          |
| ---------------------------------------------- | -------------------------------------------- |
| System design, layers, rooms, scaling path     | [docs/architecture.md](docs/architecture.md) |
| Game rules and how `game-core` implements them | [docs/game-rules.md](docs/game-rules.md)     |
| Database schema and the admin                  | [docs/data-model.md](docs/data-model.md)     |
| HTTP routes and the WebSocket protocol         | [docs/protocol.md](docs/protocol.md)         |
| UI mockups, visual style, animations           | [docs/ui.md](docs/ui.md)                     |
| Docker, k3s, Neon                              | [docs/deployment.md](docs/deployment.md)     |
| Why things are the way they are                | [docs/decisions.md](docs/decisions.md)       |

## Conventions

UI copy is Bulgarian; code, comments and docs are English. Card text marks blanks with `___`, and the number of blanks equals the number of cards to play.
