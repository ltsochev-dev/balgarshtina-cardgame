# Architecture

## Summary

**One Node process** (Fastify) serves everything: the React client, the admin, the HTTP API and WebSocket games.
The game is turn-based and event-driven: there's **no tick loop**. A server only reacts to player actions (and, later, timers).

```
┌──────────────── one Node process (Fastify) ─────────────────┐
│  /          → React game client (static Vite build)         │
│  /admin     → AdminJS (packs, cards, users, game history)   │
│  /api       → POST /rooms, /rooms/:code/join, GET /packs    │
│  /ws        → game rooms                                    │
│                                                             │
│  cards in memory · rooms in memory · Drizzle → Neon Postgres│
└─────────────────────────────────────────────────────────────┘
```

## Expected load

A Cards Against Humanity–style game sends roughly 5–20 messages per player per minute, and game state is a few KB.
One process can hold thousands of games at once. The memory each connection uses is the limit, not the CPU.
Don't add scaling machinery until real numbers call for it.

## Layers inside the process

```
┌──────────────────────────────────────────────────────┐
│  HTTP (Fastify routes)       WebSocket gateway       │  transport: parse, authenticate, route
├──────────────────────────────────────────────────────┤
│  RoomManager                                         │  Map<code, Room>; create, find, idle cleanup
├──────────────────────────────────────────────────────┤
│  Room  (one per game)                                │  actor: action queue, sockets, snapshots
├──────────────────────────────────────────────────────┤
│  game-core: apply(state, action) / viewFor(state, p) │  pure rules, no I/O
└──────────────────────────────────────────────────────┘
```

- **Transport** knows nothing about card games. `http/rooms.ts` maps the room routes onto `RoomManager`, `http/errors.ts` turns every error into `{ code, message? }`, and `ws/gateway.ts` hands `/ws` sockets to `room.connect`. `ws/heartbeat.ts` pings sockets. `buildApp` creates the `RoomManager`, calls `restore()` and `start()`, and calls `shutdown()` when the app closes.
- **RoomManager** creates rooms with short codes (e.g. `KQZP`) and cleans them up. A room with no connected players for about 30 minutes is ended and its memory freed. Finished games are saved to history when they end, not at cleanup.
- **Room** owns one game. It takes actions one at a time through a promise queue (one writer, so no race conditions), runs the reducer, saves a snapshot, sends each player their view, and sends one-off events.
- **game-core** holds the rules. See [game-rules.md](game-rules.md).

### Room and RoomManager (`apps/server/src/rooms`)

The transport only needs this surface:

```ts
manager.create({ nickname, locale }); // → { code, playerId, playerToken }   (POST /api/rooms)
manager.join(code, nickname); // → { ok, playerId, playerToken } | { ok: false, error }
manager.info(code); // → RoomInfoResponse                   (GET /api/rooms/:code)
manager.get(code)?.connect(token, socket); // → Connection | null                  (/ws)
manager.get(code)?.watch(socket); // → WatcherConnection | null             (/ws?watch=1, the TV view)
connection.receive(raw); // every socket message, unparsed
connection.disconnect(); // the socket's close event
manager.restore() / start() / shutdown(); // server start and SIGTERM
manager.closeRoom(code); // admin: close a room for everyone (sockets 4005)
manager.list(); // admin: RoomSummary per room (code, phase, players, connected sockets, idle time)
manager.kick(code, playerId); // admin: a `kick` with `by: byAdmin`, through the room's queue
```

- **Everything goes through the room's queue:** `join`, `connect`, `receive`, `disconnect` and `close` each run one at a time, so the room has one writer.
  A task that throws is logged and the queue carries on; a client action that throws gets `INTERNAL`.
- **The room owns a socket once it is handed over.** `connect` closes it itself with 4001 (bad token) or 4005 (room closed) and returns `null`.
  A second connection of the same player closes the older one with 4000; messages and the close event of a replaced socket are ignored.
  Kicked and departed players' sockets are closed with 4003 and 4004, and their tokens stop working.
- **After each change:** the sender gets `ack`, every connected player gets `state` (their own `viewFor` and the new `version`), every watcher gets `publicState` (`publicView`, built once), then everyone, watchers included, gets the `event`s.
- **Watchers** are a set of sockets beside the players' (at most 10); they are not in the game or the snapshot, don't count as connected for idle cleanup, and are closed with the room. Players get `{ t: 'watchers', count }` on connect and whenever it changes.
- **Quick phrases** are handled in the Room, not the reducer: a 3-second cooldown per player, then an `ack` and a `phrase` event to everyone. No version, no snapshot. Errors go only to the sender, and the version stays the same.
- **Outside inputs** come through `RoomContext` (`ports.ts`): the `CardSource` builds the pool for `startGame` from the room's settings, `newSeed` uses `crypto.randomInt`, and `now` drives idle cleanup and the game's start and end times. Tests pass fakes.
- **Snapshots** go to a `SnapshotStore` after every change and when a room is created. A `SnapshotWriter` per room writes one snapshot at a time and skips to the newest, so an older snapshot never overwrites a newer one and a slow database never holds up the game. A failed save is logged.
  `PostgresSnapshotStore` (`db/postgres-snapshot-store.ts`) upserts one `room_snapshots` row per room; tests use `MemorySnapshotStore`.
- **Game history:** when a change moves the game to `gameOver`, the Room builds a `FinishedGame` from `GameState.log` and hands it to a `GameHistoryWriter`, which saves it through the `GameHistoryStore` port without holding up the queue; a failed save is logged.
  `PostgresGameHistory` writes it in one transaction; tests use `MemoryGameHistoryStore`. Games closed before `gameOver` are not saved. See [data-model.md](data-model.md#game-history).
- **Restore** (server start) loads every snapshot and marks all players offline, bumping `version`, so reconnecting clients get a newer snapshot.
- **Idle cleanup:** every minute, rooms with nobody connected for 30 minutes, or with no players left at all, are closed (sockets 4005, snapshot deleted).
- **Shutdown** stops the sweep and waits for every room's last snapshot and any finished game still being saved. It does not close the rooms: the next pod restores them, and the clients' sockets close with a normal code, so they reconnect.
- **Player tokens** are 24 random bytes (base64url). Rooms keep only their SHA-256 hashes, so a leaked snapshot can't be used to take over a player.

## Cards in memory

`cards/catalog.ts` loads all active cards from Postgres when the server starts. Dealing a card never touches the database.
When an admin creates, edits or deletes a card, pack or translation, approves a suggestion or imports a pack file, the admin reloads the catalog directly (same process). `POST /api/cards/reload` does the same for changes made outside AdminJS (the `cards:import` CLI calls it when `CARD_RELOAD_URL` is set).
Each reload is followed by `RoomManager.refreshCards()`: every room with a running game takes a fresh pool for its settings through its queue and applies `refreshCards` (see game-rules.md), and players get a new snapshot. Lobbies need nothing; they take the pool at `startGame`.

`CardCatalog` implements the rooms' `CardSource` port. For each locale it keeps the cards that have text in that locale (Bulgarian is `cards.text`, others come from `card_locales`, with no fallback).
Each card is checked with the protocol's `promptCardSchema` / `responseCardSchema`; a card that fails (for example, blanks ≠ `pick`) is left out and logged as a warning, so one bad row can't stop the server.
`poolFor` filters by `packIds` (empty means every pack) and `nsfw` (when off, NSFW cards and every card of an NSFW pack are left out). Card and pack ids are the database ids as strings.

## Sessions and reconnecting

- `POST /rooms` and `POST /rooms/:code/join` return a **player token**. The client keeps it in `localStorage`.
- The WebSocket connects to `/ws?room=CODE&token=…`. The server checks the token, attaches the socket to that player, and sends a full snapshot.
- If the socket drops, the player stays in the game and is shown as **offline**. Offline is just information: phones drop connections whenever the screen locks. The host decides whether to skip or kick.
- The server sends a WebSocket ping every ~25 seconds. This keeps proxies (Traefik) from closing idle connections and detects phones that went away silently.
- The client reconnects with backoff (about 30 lines of code; no Socket.IO).

## Persistence

| What                                        | Where                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Packs, cards, admin users                   | Postgres (Drizzle), edited through AdminJS                                                                   |
| Live game state                             | Memory. A snapshot is saved to the Postgres `room_snapshots` table after each action, written asynchronously |
| Finished games (`games`, `rounds`, `plays`) | Postgres, written in one transaction when a game reaches `gameOver`; drives card statistics                  |

On deploy, the server saves all rooms on `SIGTERM`, the new pod loads them, and clients reconnect automatically.

## How this scales later

1. **Now:** one pod, `replicas: 1`, `strategy: Recreate`.
2. **Several nodes:** keep "each room lives on one node". Record `room:CODE → node` in a shared store, and route `/ws?room=CODE` to the owning node (a small router, or something like Fly's `fly-replay`). If a node dies, another loads the room's snapshot.
3. **Avoid** "any node handles any message, with state in Redis and pub/sub between nodes". It means distributed locking for no benefit.
4. **Alternative hosting:** Cloudflare Durable Objects (one object per game, WebSocket hibernation, alarms for timers) is the best fit if self-hosting ever becomes a burden. Keeping `game-core` pure makes that move easy.

## Rejected options (details in [decisions.md](decisions.md))

Lambda per game, ECS task per game, a separate game-server service, Payload CMS, Socket.IO, Redis (for now).
