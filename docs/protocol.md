# Protocol

All schemas are written with **zod** in `packages/protocol`, and shared by the server and the client.
WebSocket messages are JSON. Raw `ws` through `@fastify/websocket`; no Socket.IO.

## HTTP: things outside a room

Plain request and response, easy errors, safe to retry. An invite link can check the room before opening a socket.

```
POST /api/rooms                  { nickname, locale }  → { code: "KQZP", playerToken }   // creator becomes host
POST /api/rooms/:code/join       { nickname }          → { playerToken }                 // errors: ROOM_NOT_FOUND, ROOM_FULL
GET  /api/rooms/:code            → { exists, phase, playerCount }                         // for the invite page
GET  /api/packs?locale=bg        → available packs
```

`@fastify/rate-limit` applies to `POST /rooms` and `/join`.

## WebSocket: everything inside a room

Connect to `wss://<host>/ws?room=KQZP&token=<playerToken>`. A bad or missing token gets close code `4001`.
A second connection by the same player replaces the first, which gets close code `4000 'replaced'`.

```ts
// client → server
{ t: 'action', id: 'a17', action: { type: 'submit', cardIds: ['c12'] } }

// server → client
{ t: 'state', version: 42, view: PlayerView }                    // after every change: the full view for this player
{ t: 'ack',   id: 'a17' }
{ t: 'error', id: 'a17', code: 'NOT_YOUR_TURN' }
{ t: 'event', event: { type: 'roundWon', playerId, submission } } // one-off: animations and toasts only
```

- The UI **only draws from `state`**. `event` messages are optional extras.
- Every action goes through the `game-core` reducer, including lobby actions like start, settings and kick. The action list is in [game-rules.md](game-rules.md).
- The server sends a ping every ~25 seconds. The client reconnects with backoff and gets a fresh snapshot.

## What `PlayerView` contains

- Your own hand (card IDs and text); for everyone else, only the number of cards
- Players: id, nickname, score, online/offline, has played, host, judge
- Phase, round number, score limit, the prompt (text, pick)
- Submissions: during `submitting` only a count; during `judging` `{ id, revealed, text? }` (text only once revealed); owners only after the winner is picked
- **Never:** other players' hands, the draw piles, the RNG seed, who played an unrevealed submission
