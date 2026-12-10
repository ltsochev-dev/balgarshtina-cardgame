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

- **Transport** knows nothing about card games.
- **RoomManager** creates rooms with short codes (e.g. `KQZP`) and cleans them up. A room with no connected players for about 30 minutes is ended, its results saved, and its memory freed.
- **Room** owns one game. It takes actions one at a time through a promise queue (one writer, so no race conditions), runs the reducer, saves a snapshot, sends each player their view, and sends one-off events.
- **game-core** holds the rules. See [game-rules.md](game-rules.md).

### Room, roughly

```ts
class Room {
  private state: GameState;
  private sockets = new Map<PlayerId, WebSocket>();
  private queue = Promise.resolve();

  dispatch(playerId: PlayerId, action: Action, reqId?: string) {
    this.queue = this.queue.then(async () => {
      const result = apply(this.state, { ...action, by: byPlayer(playerId) });
      if (!result.ok) return this.send(playerId, { t: 'error', id: reqId, code: result.error });
      this.state = result.state;
      void this.store.saveSnapshot(this.code, this.state); // async; must never hold up the game
      if (reqId) this.send(playerId, { t: 'ack', id: reqId });
      this.broadcastState(); // viewFor(state, pid) for each player
      for (const e of result.events) this.broadcast({ t: 'event', event: e });
    });
  }

  attach(playerId: PlayerId, ws: WebSocket) {
    this.sockets.get(playerId)?.close(4000, 'replaced'); // the same player opened a second tab
    this.sockets.set(playerId, ws);
    this.dispatch(playerId, { type: 'playerConnected' });
  }
}
```

The Room is also where things from outside the rules come in: the **card pool** (from the card catalog) and the **random seed** (`crypto.randomInt`) are passed into `startGame`.

## Cards in memory

`cards/catalog.ts` loads all active cards from Postgres when the server starts. Dealing a card never touches the database.
When an admin creates, edits or deletes a card, AdminJS's `after` hooks call `cardCatalog.reload()` directly (same process).
A running game keeps its own shuffled copy of the card IDs, so admin edits don't affect it.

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
| Finished games (`games`, `rounds`, `plays`) | Postgres; drives card statistics                                                                             |

On deploy, the server saves all rooms on `SIGTERM`, the new pod loads them, and clients reconnect automatically.

## How this scales later

1. **Now:** one pod, `replicas: 1`, `strategy: Recreate`.
2. **Several nodes:** keep "each room lives on one node". Record `room:CODE → node` in a shared store, and route `/ws?room=CODE` to the owning node (a small router, or something like Fly's `fly-replay`). If a node dies, another loads the room's snapshot.
3. **Avoid** "any node handles any message, with state in Redis and pub/sub between nodes". It means distributed locking for no benefit.
4. **Alternative hosting:** Cloudflare Durable Objects (one object per game, WebSocket hibernation, alarms for timers) is the best fit if self-hosting ever becomes a burden. Keeping `game-core` pure makes that move easy.

## Rejected options (details in [decisions.md](decisions.md))

Lambda per game, ECS task per game, a separate game-server service, Payload CMS, Socket.IO, Redis (for now).
