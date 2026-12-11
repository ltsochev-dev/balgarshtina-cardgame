# Roadmap

Features agreed on, in build order; shipped ones are marked ✅. Each section is the spec to build from.
The other docs describe only what exists: when a feature ships, move its rules into [game-rules.md](game-rules.md), [protocol.md](protocol.md), [data-model.md](data-model.md) and [ui.md](ui.md), record its decisions in [decisions.md](decisions.md), and shrink its section here to a ✅ pointer.

| #   | Feature                        | Touches                                                                                 | Depends on            | Status  |
| --- | ------------------------------ | --------------------------------------------------------------------------------------- | --------------------- | ------- |
| 1   | Swap your hand for a point     | game-core, protocol, web                                                                |                       | ✅ Done |
| 2   | Reactions (😂 🔥 💀 👎)        | game-core, protocol, web                                                                |                       | ✅ Done |
| 3   | Game over screen with confetti | game-core (awards), protocol, web                                                       | 1, 2                  |         |
| 4   | "Everyone votes" mode          | game-core, protocol, web, history schema, admin card stats                              | 2                     |         |
| 5   | Spectator and TV view          | game-core (public view), server (Room, gateway), web                                    | 4                     |         |
| 6   | Pack file format and importer  | protocol (schema), server (importer, CLI, seeder), admin (import, export), cards schema | can be built any time |         |
| —   | More packs                     | content: themes and drafts, see [More packs](#more-packs)                               | 6                     |         |

Each feature is one branch, with tests in `game-core` first (feature 6: in `protocol` and the importer).

## 1. Swap your hand for a point ✅

Done. The rules are in [game-rules.md](game-rules.md#swapping-your-hand), the view and errors in [protocol.md](protocol.md), the UI in [ui.md](ui.md#animations), the reasons in [decisions.md](decisions.md) (#91, #92, #96).

## 2. Reactions (😂 🔥 💀 👎) ✅

Done. The rules are in [game-rules.md](game-rules.md#reactions), the view in [protocol.md](protocol.md#what-playerview-contains), the UI in [ui.md](ui.md#animations), the reasons in [decisions.md](decisions.md) (#93–#95). Feature 3's awards read `RoundRecord.swaps` and `PlayRecord.reactions` from the log.

## 3. Game over screen with confetti

Today game over is a trophy and a score list. Make it a moment: a full-screen modal with confetti, the winner up front, a podium, and a few awards so even the losers get a title.

- **Modal:** opens over the table when the phase becomes `gameOver`. The final round stays visible behind it; the modal can be closed to look at it and reopened with a "Резултати" button.
- **Winner:** big avatar with a crown and the score. Ties show every winner side by side. Your own screen says "Ти печелиш!" when you won.
- **Podium:** top three on steps (1st in the middle), the rest listed below, one row after another (the existing stagger).
- **Confetti:** `canvas-confetti` (a few kB, draws on its own canvas, so the DOM table is untouched). A big burst for everyone when the modal opens; winners get a second burst in the accent colours. Nothing with `prefers-reduced-motion`. Also a small burst on the round winner's own screen when they win a round.
- **Card of the game:** the winning submission (with its prompt) that got the most reactions, shown as a filled prompt card.
- **Awards** (shown only when someone earned them, at most four, each with the player and a number):
  - "Серия": longest run of round wins in a row
  - "Шегаджия": most 😂 received
  - "Огън": most 🔥 received
  - "Най-освиркван": most 👎 received
  - "Капризен": most hand swaps
  - "Строг съдия": as judge, picked the card with the fewest reactions (judge mode only)
- **Where they come from:** `awardsFor(log)` in `game-core`, pure and unit-tested, computed by `viewFor` when the phase is `gameOver` and sent as `gameOver.awards` and `gameOver.cardOfTheGame`. The log itself stays out of the view.
- **Buttons:** "Играй пак" (host), "Към началото"; non-hosts see "Чакаме домакина…".

## 4. "Everyone votes" mode

No judge: everyone plays a card each round, then everyone votes for the funniest. Chosen when the room is created; the host can still change it in the lobby.

- **Setting:** `Settings.mode: 'judge' | 'vote'`, default `'judge'`. On the create screen (next to 18+ and packs) and in the lobby settings. In vote mode the "first judge" setting is hidden and ignored.
- **Phases:** `lobby → submitting → voting → roundResult → … → gameOver`. `voting` is a new phase; `judging` is used only in judge mode.
- **Submitting:** everyone in the round plays, nobody is judge (`PlayerSummary.isJudge` is false for all; `round.judgeId` is `null`).
- **Voting:** when submissions are complete they are shuffled and **all shown face up at once** (each client flips them in a quick stagger, so it still feels like a reveal). Nobody has to flip them by hand.
- **Vote:** `{ type: 'vote', submissionId }`. Voters are the players with a submission this round. You can't vote for your own (`CANNOT_TARGET_SELF`). A vote is final (`ALREADY_VOTED`); the UI has a confirm button like the judge's.
- **Secret votes:** the view shows who has voted (a check mark, like "played") but not for what, until the result.
- **Stuck voters:** the host's `skipPlayer` also works in `voting` and drops that player's vote (their submission stays in). `skipRound` works as in judging.
- **Result:** when every voter has voted, the submission(s) with the most votes win and each owner gets +1. **Ties share the win** (each tied owner gets +1); with 3–4 players ties are common and a coin flip would feel unfair. The result shows the vote count on every card and, like judge mode, every owner.
- **Score limit:** if several players reach it in the same round, they all win (`gameOver.winnerIds` already allows several).
- **Next round:** the host's client runs the 10-second "Следващ рунд" countdown (the judge's client does in judge mode).
- **Minimum players:** still 3 (each player then votes between the two other cards).
- **Log and history:** `RoundRecord.winnerIds: PlayerId[]` replaces `winnerId` (judge mode has one entry) and each play gets `votes`. `rounds.mode`, and `plays.votes int null` (null in judge mode). `rounds.winner_id` stays for judge mode only; a round's winners are its plays with `won = true`, and a skipped round is one with no winning play. Card stats switch to that rule.
- **Errors added:** `ALREADY_VOTED`, `NOT_A_VOTER`.

## 5. Spectator and TV view

One screen for people who watch: put the game on a TV while everyone plays on their phones, or let someone follow along without a hand.

- **Route:** `/KQZP/tv`. No nickname, no seat: watchers are not players and don't count toward `maxPlayers` or `MIN_PLAYERS`.
- **Connection:** `/ws?room=KQZP&watch=1`, no token. A watcher only sees what every player can see anyway, and the room code is already what lets someone in, so a token would add nothing. Watchers send no actions (any message gets `NOT_ALLOWED`).
- **View:** `publicView(state)` in `game-core`: a `PlayerView` without `hand` and `mySubmission`. `viewFor` is rebuilt on top of it, so the two can't drift apart. Watchers get a new snapshot after every change, like players.
- **Room:** watchers live in the Room's socket list only, not in `GameState` or the snapshot; after a restart the TV simply reconnects. At most 10 watchers per room. Players see "📺 2 гледат" in the header.
- **TV layout** (landscape, readable from a sofa):
  - lobby: large room code, a QR code of the invite link (`uqr`, small and dependency-free), the players as they join
  - submitting: the big prompt, the pile filling up as cards land, who we're waiting for
  - judging/voting: the submissions in a row, flipping as the judge flips them on their phone; reactions pop up live
  - round result and game over: the winning card big, then the game over modal (feature 3) with confetti
  - a scoreboard down the side the whole time
- **Lobby:** the invite panel gets "Отвори на телевизор", which opens `/KQZP/tv`.
- **Wake lock:** the TV view asks for a screen wake lock (`navigator.wakeLock`) so the screen doesn't sleep.

## 6. Pack file format and importer

One versioned JSON format for packs, read by every way cards come in: the seeder, a CLI against any database, and an import page in the admin. The admin can also export a pack in the same format, so a file is never a dead end: export, edit, import again.

### The file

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

- **`format` and `version`** say what the file is and which version of the format it uses. `version` is a whole number that goes up only when the format changes in a way an old importer can't read.
- **Texts are per locale** (`{ "bg": "…", "en": "…" }`), matching `cards.text` (Bulgarian) and `card_locales` (the rest). `bg` is required, since `cards.text` is Bulgarian. A missing locale means the card isn't in that language (the translation rule: never fall back).
- **No `pick`:** it comes from the blanks (`countBlanks`), as in the admin (decision 70). Every locale of a prompt must have the same number of blanks, 1–3.
- **`draw`** (default 0) and **`nsfw`** (default: the pack's `nsfw`) are optional.
- **`id`** is the card's stable id inside this pack (any string, unique per pack, for example `p1`). It is what lets a second import update cards instead of duplicating them. A card can also be a plain string (Bulgarian text only, no id) for quick drafts; such cards are always added as new, and get an id assigned that an export then shows.
- **The schema** lives in `packages/protocol` (`pack-file.ts`, zod), so the server, the admin and tests share it. `z.toJSONSchema` writes `pack.schema.json`, served by the server, so editors autocomplete and check a file that sets `$schema`.

### Versions

- The importer reads every version it knows. Each format change adds a pure `upgrade` step from version N to N+1 (tested), and a file is upgraded step by step to the latest before it is checked. Writers (export, drafts) always write the latest version.
- A file with a newer `version` than the server knows is refused with a clear message ("this file needs a newer server") rather than half-imported.
- The format version is separate from the database schema: a migration doesn't change the format unless the file needs new fields.

### Importing

- **Cards remember where they came from:** a new column `cards.import_id` (text, null for cards made in the admin), unique per pack. Migration.
- **Create:** a slug the database doesn't have becomes a new pack with all its cards.
- **Update** (an existing slug, only when asked for): cards are matched by `id`. New ids are added; changed text, `draw` or `nsfw` are updated (translations too); ids missing from the file are **retired** (`active = false`), never deleted, because history refers to them. Cards made in the admin (no `import_id`) are left alone.
- **Dry run first:** every import is validated and diffed before anything is written: "12 new, 3 changed, 1 retired, 2 errors". Errors name the card and the problem (`prompts[4] (p5): 2 blanks in bg, 1 in en`). A file with any error imports nothing.
- **Duplicates:** a card whose text matches an active card in any pack (`cardMatchKey`, as for suggestions) is a warning in the dry run, not an error, since a pack may repeat a card on purpose.
- **One transaction** per import, then the catalog reloads and running games get `refreshCards` (as after an admin edit).
- **Limits:** 2 MB and 5000 cards per file.

### Where it is used

- **Admin:** an "Импорт на тесте" page (upload or paste a file, see the dry-run diff, confirm) and an "Експорт" action on every pack. Export writes the latest version with every card's `id`, filling in missing ones.
- **CLI:** `pnpm --filter @balgarshtina/server cards:import <file> [--update] [--dry-run]` against `DATABASE_URL`, for bulk work and for production from a shell. It prints a reminder to call `POST /api/cards/reload` (or calls it when `CARD_RELOAD_URL` and `CARD_RELOAD_TOKEN` are set).
- **Seeder:** `db:seed` imports every `db/seed/packs/*.pack.json` whose slug is missing (create only, never update). `base` is converted once from `legacy-cards.json` into `base.pack.json`, and the legacy converter is deleted.

## More packs

With feature 6 the question of where packs come from is mostly answered: packs are `.pack.json` files, written as drafts for review and imported through the admin or the CLI. The database stays the source of truth, and an export brings a pack back out for bulk edits.

Still open:

- Do new packs also go in `db/seed/packs/` so a fresh database gets them, or does the seeder keep only `base`? (If they do, the file in git is only the first version once the admin edits the pack; the export is the current one.)
- Which themes, how many cards per pack (about one prompt per three responses is a good ratio), and which packs are 18+.
- Cards are our own. Packs are not built from Cards Against Humanity's cards: copying them would make this a copy of their game, their licence (CC BY-NC-SA) forbids any commercial use and binds every derived pack, and their American references don't work in Bulgarian.
