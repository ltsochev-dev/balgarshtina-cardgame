# Data model

Postgres on **Neon** (free tier), with **Drizzle ORM** for the schema, queries and migrations (`drizzle-kit`).
**AdminJS** reads the same tables through `@adminjs/sql`. There's no Drizzle adapter for AdminJS, and none is needed.

Neon notes: use the **pooled** connection string. The database suspends after inactivity, so the first query after a quiet period is slower.
Choose the Neon region closest to the VPS.

## Content tables

```
packs
  id            serial pk
  slug          text unique           -- 'base', 'party-1'
  name_bg       text
  name_en       text null
  description_bg text null
  description_en text null
  is_official   boolean default true
  owner_id      int null              -- later: packs made by players
  nsfw          boolean default false
  sort_order    int default 0
  created_at    timestamptz default now()

cards
  id            serial pk
  pack_id       int fk → packs
  type          text  ('prompt' | 'response')
  pick          smallint null         -- prompts only, 1–3
  draw          smallint default 0    -- prompts only: extra cards dealt first
  text_bg       text null             -- null = not available in Bulgarian
  text_en       text null             -- null = not available in English
  nsfw          boolean default false
  active        boolean default true  -- retire cards instead of deleting them (history refers to them)
  created_at    timestamptz default now()
  CHECK ((type='prompt' AND pick BETWEEN 1 AND 3) OR (type='response' AND pick IS NULL AND draw=0))
```

**Why there are text columns per language instead of a `card_locales` table:** AdminJS then shows one form per card with every language side by side,
and "has no English text yet" is a simple filter. Switch back to a separate translations table only if we support many languages.

### Translation rules

- **A missing translation means the card isn't available in that language.** Never fall back to another language, because jokes don't translate.
  This also gives us cards that exist only in Bulgarian.
- Blanks are marked with `___` inside the text, not stored as a position, because word order differs between languages.
  The number of blanks must equal `pick`; validate this in the admin.
- **Bulgarian grammar:** a response dropped into a blank won't always agree in gender, number or definite article. Write responses as standalone
  noun phrases ("Баба ми на дискотека"), and write prompts so the blank works with any phrase (for example ending with a colon: "…: ___.").

## Admin

```
admin_users   id, email unique, password_hash (argon2), created_at
```

## Live game state

```
room_snapshots  code text pk, state jsonb, version int, updated_at timestamptz
```

`state` holds `{ game: GameState, tokenHashes: { [sha256(token)]: playerId } }` (`RoomSnapshot` in `apps/server/src/rooms/ports.ts`, minus `code` and `version`).
Written asynchronously after each action, and all at once on `SIGTERM`. Loaded when the server starts. Deleted when a room is cleaned up.

## Game history (add once games are running)

```
games         id, locale, settings jsonb, created_at, ended_at
game_players  game_id, user_id null, nickname, final_score     -- user_id is null for guests
rounds        id, game_id, number, judge_player, prompt_card_id, winner_player
plays         round_id, player, card_ids int[], won boolean    -- an ordered array, because order matters when pick=2
```

`plays` drives card balancing: cards that never win get cut, cards that always win move to another pack, and "funniest card this week" becomes possible.

## Optional later

- `card_revisions`, if the history needs to show the exact wording a card had when it was played
- `author_id` + `status` (draft / review / live), if players can submit cards
- `tags text[]`, for themed decks as a lighter alternative to more packs

## AdminJS setup notes

- `@adminjs/fastify` `buildAuthenticatedRouter` checks logins against `admin_users`.
- Resources: Packs and Cards (under "Content"), Admin users, and Games / Rounds / Plays as read-only lists (under "History").
- The new, edit and delete actions on cards have an `after` hook that calls `cardCatalog.reload()`.
- A custom AdminJS page reads `RoomManager` directly (same process): it lists live rooms (code, players, phase, age) with close-room and kick buttons.
- **Bundle AdminJS's frontend during the Docker build**, not when the app starts: on a small VPS, startup bundling is slow and uses a lot of memory.
- AdminJS is ESM-only: the server package is `"type": "module"`. tsdown keeps AdminJS external (loaded from `node_modules`), so bundling the server does not touch it.
- **Bulk import:** a seed script reads a CSV and inserts cards with Drizzle. Use the admin for editing afterwards.
