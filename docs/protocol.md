# Protocol

All schemas are written with **zod** in `packages/protocol`, and shared by the server and the client.
WebSocket messages are JSON. Raw `ws` through `@fastify/websocket`; no Socket.IO.

| File                     | Contents                                                                                                                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `game.ts`                | Cards, `Settings`, `ClientAction`, `PublicView`, `PlayerView`, `GameEvent`, game error codes                                                                                                                           |
| `phrases.ts`             | Quick phrase ids (`QUICK_PHRASES`, `quickPhraseSchema`); the text lives in the client                                                                                                                                  |
| `constants.ts`           | `MIN_PLAYERS`, `DEFAULT_SETTINGS`, `MAX_WATCHERS`, `PHRASE_COOLDOWN_MS`. Also exported as `@balgarshtina/protocol/constants`, which has no zod import, so `game-core` can use it and stay free of runtime dependencies |
| `ws.ts`                  | WebSocket path, query, close codes, client and server messages, parsers                                                                                                                                                |
| `http.ts`                | HTTP request and response bodies                                                                                                                                                                                       |
| `card-request.ts`        | Suggested-card body, `normalizeCardText`, `countBlanks`                                                                                                                                                                |
| `pack-file.ts`           | The pack file format (`packFileSchema`), its version upgrades, `parsePackFile` / `parsePackFileText` and the JSON Schema (`packFileJsonSchema`)                                                                        |
| `errors.ts`              | Transport error codes and the combined `ErrorCode`                                                                                                                                                                     |
| `room.ts`, `nickname.ts` | Room code, player token and nickname rules                                                                                                                                                                             |

## HTTP: things outside a room

Plain request and response, easy errors, safe to retry. An invite link can check the room before opening a socket.

```
POST /api/rooms              { nickname, locale } → { code, playerId, playerToken }   // creator becomes host
POST /api/rooms/:code/join   { nickname }         → { playerId, playerToken }         // errors: ROOM_NOT_FOUND, ROOM_FULL, NICKNAME_TAKEN
GET  /api/rooms/:code        → { exists: false } | { exists: true, phase, playerCount, maxPlayers, locale }
GET  /api/packs?locale=bg    → { packs: [{ id, slug, name, description, nsfw, promptCount, responseCount }] }
POST /api/card-requests      { type, text, nsfw?, authorName?, website? } → 201 { ok: true }   // errors: CARD_EXISTS
POST /api/cards/reload       Authorization: Bearer <CARD_RELOAD_TOKEN> → { ok: true, rooms }   // errors: UNAUTHORIZED
GET  /pack.schema.json       → the pack file's JSON Schema (application/schema+json)
error body                   { code: ErrorCode, message? }
```

- `POST /api/rooms` answers 201, `/join` 200. Errors use the error body with these statuses: `BAD_REQUEST` 400 (invalid body, path or JSON), `ROOM_NOT_FOUND` 404, every game code (`ROOM_FULL`, `NICKNAME_TAKEN`, …) 409, `CARD_EXISTS` 409, `RATE_LIMITED` 429, `INTERNAL` 500. `httpStatusFor` in `apps/server/src/http/errors.ts` holds the mapping.
- `GET /api/rooms/:code` always answers 200 for a well-formed code; a malformed one (`AB1`) is a 400. `maxPlayers` lets the invite page say the room is full; `locale` shows the room's language. Joining mid-game is allowed, so `phase` is only information.
- `GET /api/packs`: `locale` defaults to `bg`. The counts are the cards that can be dealt in that locale: active, with text in that locale, and valid (a prompt whose blanks don't match `pick` is not counted). NSFW cards are counted too.
  A pack with no such cards is left out, so the English list is empty until cards are translated. `name` and `description` come from `pack_locales` and fall back to Bulgarian when missing there (unlike card text, which never does).
  Packs are ordered by `sort_order`, then `id`. Pack `id` is a string because `Settings.packIds` is `string[]`.
  The list is built in memory by `CardCatalog` along with the card pools, so it changes only when the catalog reloads.
- `POST /api/card-requests`: a player suggests a card from the "Предложи карта" modal (header on home/create, the menu in a room). It is saved to `card_requests` as `pending` and reaches a game only after an admin approves it.
  Bulgarian only for now. `text` is normalized (`normalizeCardText`: NFC, whitespace collapsed, every blank written as `___`), at most 150 characters. A prompt needs 1–3 blanks and the server sets `pick` from them; a response has none. `authorName` follows the nickname rules.
  `CARD_EXISTS` when an active card or an earlier suggestion has the same text, ignoring case, punctuation and spacing (`cardMatchKey`). `website` is a honeypot: when filled, the answer is the same 201 but nothing is saved. The body is capped at 4 KiB (413).
- `POST /api/cards/reload`: for the operator, not the client. Reloads the card catalog from the database and sends `refreshCards` to every running game; `rooms` is how many got it. Use it after changing cards outside AdminJS (SQL, `db:seed`); AdminJS edits already do the same. Served only when `CARD_RELOAD_TOKEN` is set; a missing or wrong bearer token is a 401 `UNAUTHORIZED`.
  `curl -X POST -H "Authorization: Bearer $CARD_RELOAD_TOKEN" https://<host>/api/cards/reload`
- `GET /pack.schema.json`: generated from `packFileSchema` with `z.toJSONSchema` (draft 2020-12, the input form: defaults may be left out, a card may be a plain string). Not under `/api`, because it belongs to the file format rather than the game; an editor checks and completes a file whose `$schema` points here. Cached for an hour. See [Pack files](#pack-files).
- `@fastify/rate-limit` applies to `POST /rooms` (10 a minute per IP), `/join` (30 a minute per IP), `POST /cards/reload` (10 a minute per IP) and `POST /card-requests` (10 per 10 minutes per IP). Behind Traefik, `TRUST_PROXY=true` makes the limit see the client's IP instead of the proxy's.

## WebSocket: everything inside a room

Connect to `wss://<host>/ws?room=KQZP&token=<playerToken>` as a player, or `wss://<host>/ws?room=KQZP&watch=1` as a watcher (the TV view, no token).

```ts
// client → server
{ t: 'action', id: 'a17', action: { type: 'submit', cardIds: ['c12'] } }
{ t: 'phrase', id: 'a18', phraseId: 'boughtJudge' }                  // a quick phrase; one of QUICK_PHRASES, never free text

// server → client
{ t: 'state', version: 42, view: PlayerView }                       // players, after every change: the full view for this player
{ t: 'publicState', version: 42, view: PublicView }                 // watchers, after every change: what every player can see
{ t: 'watchers', count: 2 }                                         // how many watch; on connect and whenever it changes
{ t: 'ack',   id: 'a17' }
{ t: 'error', id: 'a17', code: 'WRONG_PHASE', message?: '…' }
{ t: 'event', event: { type: 'roundWon', playerId, submissionId, cards } } // one-off: animations and toasts only; one per winner on a tied vote
{ t: 'event', event: { type: 'phrase', playerId, phraseId } }      // a quick phrase, to every player and watcher
```

- **Watchers** need no token: they see only what every player sees, and the room code already lets anyone in. At most `MAX_WATCHERS` (10) per room; the next one is closed with 4006. Every message from a watcher gets `{ t: 'error', id?, code: 'NOT_ALLOWED' }` and changes nothing. Watchers live only in the Room's socket list, not in the game or the snapshot: after a restart the TV reconnects like a player. They don't keep a room from going idle.
- **Quick phrases** don't go through `game-core`, so they bump no `version` and send no `state`. The Room checks that the sender is a seated player (watchers get `NOT_ALLOWED`) and the schema that `phraseId` is on the list (`BAD_REQUEST` otherwise); then the sender gets `ack` and everyone, watchers included, gets the `phrase` event. One phrase every 3 seconds per player (`PHRASE_COOLDOWN_MS`), in any phase; more gets `RATE_LIMITED`. Someone who reconnects simply missed it.

- The UI **only draws from `state`**. `event` messages are optional extras.
- Every action goes through the `game-core` reducer, including lobby actions like start, settings and kick. The action list is in [game-rules.md](game-rules.md).
- There is no hello, auth, app-level ping or resync message: the token is in the query, the server sends WebSocket ping frames every ~25 seconds, and every connect gets a full snapshot.
- `id` is a client request id of 1–64 characters. A client message longer than 4096 characters is rejected before `JSON.parse` with `BAD_REQUEST`. The ws `maxPayload` is 16 KiB (4096 characters × 4 UTF-8 bytes); a larger frame closes the socket with 1009.
- The gateway checks the query before handing the socket to the room: a malformed or unknown room closes with 4002, a missing or malformed token (or a `watch` other than `1`) with 4001. Messages that arrive while the room is still accepting the socket are held and passed on in order.
- A socket that doesn't answer a ping by the next one (~25 seconds later) is terminated, and the player shows as offline.
- On shutdown the server closes every socket with 1001, so clients reconnect to the next pod.
- Request logs replace the `token` query value with `[redacted]`.
- `parseClientMessage` / `parseServerMessage` never throw. When a message fails the schema but has a usable `id`, the result carries it, so the server can answer `{ t: 'error', id, code: 'BAD_REQUEST' }`.

### Close codes

| Code                                | Meaning                                             | Client reconnects?                              |
| ----------------------------------- | --------------------------------------------------- | ----------------------------------------------- |
| 4000                                | Replaced: the same player opened another connection | No (two tabs would keep kicking each other off) |
| 4001                                | Unauthorized: bad or missing token                  | No                                              |
| 4002                                | Room not found                                      | No                                              |
| 4003                                | Kicked                                              | No                                              |
| 4004                                | Left (after the `leave` action)                     | No                                              |
| 4005                                | Room closed (admin or expiry)                       | No                                              |
| 4006                                | Too many watchers (more than 10)                    | No                                              |
| anything else (1001, 1006, 1011, …) | Network or server trouble                           | Yes, with backoff (`shouldReconnect`)           |

## Error codes

- **Game codes** (from `game-core`): `WRONG_PHASE`, `NOT_HOST`, `NOT_JUDGE`, `IS_JUDGE`, `PLAYER_NOT_FOUND`, `NOT_ALLOWED`, `ALREADY_JOINED`, `NOT_IN_ROUND`, `NOT_ENOUGH_PLAYERS`, `ROOM_FULL`, `NICKNAME_TAKEN`, `INVALID_SETTINGS`, `NOT_ENOUGH_CARDS`, `CARD_NOT_IN_HAND`, `WRONG_CARD_COUNT`, `ALREADY_SUBMITTED`, `SUBMISSION_NOT_FOUND`, `ALREADY_REVEALED`, `NOT_ALL_REVEALED`, `CANNOT_TARGET_SELF`, `NOT_ENOUGH_POINTS`, `ALREADY_SWAPPED`, `ALREADY_VOTED`, `NOT_A_VOTER`.
- **Transport codes**: `BAD_REQUEST` (malformed WebSocket message or invalid HTTP body), `UNAUTHORIZED`, `ROOM_NOT_FOUND`, `RATE_LIMITED` (HTTP rate limits, more than 10 `react` actions a second from one player, and a quick phrase within 3 seconds of the last), `CARD_EXISTS`, `INTERNAL`.
- `ErrorCode` is both sets together; they don't overlap.

## Input rules

- **Strictness:** client input objects reject unknown keys (the `action` envelope, every action, the settings patch, create and join bodies). Query and path schemas strip unknown keys, so cache-busting parameters don't break requests. Server messages and responses strip unknown keys, so an older client still works with a newer server.
- **Actions:** `submit` rejects repeated card ids; `updateSettings` needs at least one setting. Ids are 1–64 characters. `packIds` are unique, at most 50.
- **Nicknames:** normalized to NFC, whitespace runs collapsed to one space, trimmed. 1–20 characters: letters (Cyrillic included), combining marks, digits, space and `. _ ' ! ? -`, with at least one letter or digit. Emoji, control and zero-width characters and `<>` are rejected. Uniqueness in a room ignores case.
- **Room codes:** 4 uppercase Latin letters. Input from the path, the `/ws` query and invite links is trimmed and uppercased first, so `kqzp` works.

## What `PlayerView` contains

- Your own hand (card IDs and text); for everyone else, only `handCount`
- Players: id, nickname, score, online, isHost, isJudge, inRound (answering this round: not the judge, not skipped, not joined mid-round), hasSubmitted, hasVoted, swappedThisRound, handCount
- Phase (`lobby`, `submitting`, `judging`, `voting`, `roundResult`, `gameOver`) and settings (including `mode: 'judge' | 'vote'`)
- `round`: number, `judgeId` (null in vote mode), prompt (text, pick, draw), `submittedCount`, `submissions`, `mySubmission`, `winners`, `voterIds`, `myVote`
  - `submissions` is empty during `submitting`. From `judging` or `voting` on, each is `{ id, revealed, cards?, reactions }`, with `cards` only once revealed (in `voting` all are). Once the round is decided every submission has `cards` and its owner's `playerId`; in vote mode also `votes` (the count) and `voterIds`
  - `winners`: `[{ playerId, submissionId }]`, empty until the round is decided; one entry in judge mode, several on a tied vote
  - `voterIds`: who votes this round (vote mode; empty otherwise). `myVote`: the submission you voted for, or `null`. Nobody else's vote is in the view before the result
  - `reactions`: `{ counts: { laugh, fire, skull, down }, mine: ReactionKind[] }`: anonymous counts, and which reactions you placed
  - `mySubmission`: the cards you played this round, or `null`, so you can still see them after they leave your hand
- `gameOver`: `null`, or `{ reason: 'scoreLimit' | 'promptsExhausted' | 'notEnoughPlayers', winnerIds, awards, cardOfTheGame }`
  - `awards`: at most four `{ kind, players: [{ id, nickname }], count }`, with `kind` one of `streak`, `laughs`, `fire`, `boos`, `swaps`, `strictJudge` (rules in [game-rules.md](game-rules.md#awards-and-the-card-of-the-game)). `players` has several entries on a tie, and carries nicknames because a player who left can still hold an award
  - `cardOfTheGame`: `{ roundNumber, prompt, cards, player: { id, nickname }, reactions }` or `null`
- **Never:** other players' hands, the draw piles, the RNG state, the text of unrevealed submissions, who played a submission before the pick, who placed a reaction, who voted for what before the result
- **`PublicView`** (watchers): the same without `playerId`, `hand`, `round.mySubmission` and `round.myVote`; every reaction's `mine` is empty. `playerViewSchema` extends `publicViewSchema`, and `viewFor` is built on the same code as `publicView`, so the two can't drift apart.

## Pack files

Packs travel as one versioned JSON format (`*.pack.json`), read by the seeder, the `cards:import` CLI and the admin's "Импорт на тесте" page, and written by the admin's "Експорт" action and `cards:export`. How an import changes the database is in [data-model.md](data-model.md#pack-files).

```json
{
  "$schema": "https://<host>/pack.schema.json",
  "format": "balgarshtina.pack",
  "version": 1,
  "pack": {
    "slug": "office",
    "name": { "bg": "Офисът", "en": "The Office" },
    "description": { "bg": "Колеги, срещи и кафемашината." },
    "nsfw": false,
    "sortOrder": 10
  },
  "prompts": [
    { "id": "p1", "text": { "bg": "Шефът ми каза, че повишението зависи от ___." } },
    { "id": "p2", "text": { "bg": "___ + ___ = годишна оценка." }, "draw": 1, "nsfw": true }
  ],
  "responses": [
    { "id": "r1", "text": { "bg": "Кафемашината на третия етаж" } },
    "Колега, който отговаря на всички"
  ]
}
```

- **`format` and `version`** say what the file is and which version of the format it uses. `version` is a whole number that goes up only when the format changes in a way an old importer can't read. The format version is separate from the database schema.
- **`pack`:** `slug` is lower-case Latin letters and digits, words joined by `-` (at most 64). `name` needs `bg`; `description` is optional, per locale. `nsfw` defaults to false, `sortOrder` to 0.
- **Texts are per locale** (`{ "bg": "…", "en": "…" }`): `bg` goes into `cards.text`, the rest into `card_locales`. `bg` is required; a missing locale means the card isn't in that language (never a fallback). Unknown locales and unknown keys anywhere are errors, so a typo isn't silently dropped.
- Card text is normalized like the admin's (`normalizeCardText`: NFC, whitespace collapsed, every blank written as `___`), 1–300 characters. Pack names and descriptions are trimmed and collapsed, at most 500.
- **No `pick`:** it comes from the blanks (`countBlanks`). Every locale of a prompt must have the same number of blanks, 1–3; a response has none.
- **`draw`** (prompts only, 0–3, default 0) and **`nsfw`** (default: the pack's `nsfw`) are optional.
- **`id`** is the card's stable id inside this pack: any string of 1–64 characters, unique across the pack's prompts and responses together. A card can also be a plain string (Bulgarian text only), or an object without `id`; the importer assigns such a card the next free `p<n>` / `r<n>`.
- **`prompts` and `responses`** default to empty. At most 5000 cards and 2 MB (UTF-8 bytes, checked before parsing) per file.

**Reading a file** (`parsePackFileText`, then `parsePackFile`): size, JSON, `format`, then `version`. A version newer than `PACK_FORMAT_VERSION` is refused with "this file needs a newer server" before anything else is checked. An older one is upgraded one step at a time through `PACK_FILE_UPGRADES[n]` (a pure function from version n to n + 1, each tested) and then checked against `packFileSchema`, which only describes the latest version. Writers always write the latest version.
The result is `{ ok: true, file }` or `{ ok: false, failure, errors }`, where each error is one line naming the card and the problem: `prompts[4] (p5): 2 blanks in bg, 1 in en`, `responses[0] (p1): id "p1" is already used by prompts[0]`, `pack.slug: …`. Problem messages are English, the same in the CLI and the admin.
