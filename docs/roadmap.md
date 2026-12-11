# Roadmap

Features agreed on, in build order; shipped ones are marked ✅. Each section is the spec to build from.
The other docs describe only what exists: when a feature ships, move its rules into [game-rules.md](game-rules.md), [protocol.md](protocol.md), [data-model.md](data-model.md) and [ui.md](ui.md), record its decisions in [decisions.md](decisions.md), and shrink its section here to a ✅ pointer.

| #   | Feature                        | Touches                                                                                 | Depends on            | Status  |
| --- | ------------------------------ | --------------------------------------------------------------------------------------- | --------------------- | ------- |
| 1   | Swap your hand for a point     | game-core, protocol, web                                                                |                       | ✅ Done |
| 2   | Reactions (😂 🔥 💀 👎)        | game-core, protocol, web                                                                |                       | ✅ Done |
| 3   | Game over screen with confetti | game-core (awards), protocol, web                                                       | 1, 2                  | ✅ Done |
| 4   | "Everyone votes" mode          | game-core, protocol, web, history schema, admin card stats                              | 2                     | ✅ Done |
| 5   | Spectator and TV view          | game-core (public view), server (Room, gateway), web                                    | 4                     |         |
| 6   | Pack file format and importer  | protocol (schema), server (importer, CLI, seeder), admin (import, export), cards schema | can be built any time | ✅ Done |
| —   | More packs                     | content: themes and drafts, see [More packs](#more-packs)                               | 6                     |         |

Each feature is one branch, with tests in `game-core` first (feature 6: in `protocol` and the importer).

## 1. Swap your hand for a point ✅

Done. The rules are in [game-rules.md](game-rules.md#swapping-your-hand), the view and errors in [protocol.md](protocol.md), the UI in [ui.md](ui.md#animations), the reasons in [decisions.md](decisions.md) (#91, #92, #96).

## 2. Reactions (😂 🔥 💀 👎) ✅

Done. The rules are in [game-rules.md](game-rules.md#reactions), the view in [protocol.md](protocol.md#what-playerview-contains), the UI in [ui.md](ui.md#animations), the reasons in [decisions.md](decisions.md) (#93–#95). Feature 3's awards read `RoundRecord.swaps` and `PlayRecord.reactions` from the log.

## 3. Game over screen with confetti ✅

Done. The awards and card of the game are in [game-rules.md](game-rules.md#awards-and-the-card-of-the-game), the view in [protocol.md](protocol.md#what-playerview-contains), the modal and confetti in [ui.md](ui.md#animations), the reasons in [decisions.md](decisions.md) (#97–#101). Vote mode (feature 4) should treat a voted round's winners like a judge's pick in `awardsFor`; "Строг съдия" stays judge mode only.

## 4. "Everyone votes" mode ✅

Done. The rules are in [game-rules.md](game-rules.md#vote-mode), the view and errors in [protocol.md](protocol.md#what-playerview-contains), the history columns and card stats rule in [data-model.md](data-model.md#game-history), the UI in [ui.md](ui.md#animations), the reasons in [decisions.md](decisions.md) (#102–#111). The TV view (feature 5) should show `voting` like `judging`: all cards face up, the vote progress, then the counts and voters at the result.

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

## 6. Pack file format and importer ✅

Done. The file format and how it is read are in [protocol.md](protocol.md#pack-files), the importer, export, CLI, seeder and admin pages in [data-model.md](data-model.md#pack-files), the reasons in [decisions.md](decisions.md) (#112–#129).

## More packs

With feature 6 the question of where packs come from is mostly answered: packs are `.pack.json` files, written as drafts for review and imported through the admin or the CLI. The database stays the source of truth, and an export brings a pack back out for bulk edits.

First drafts are in `apps/server/src/db/seed/packs/`, so a fresh database gets them too (the seeder only creates missing packs, so it never overwrites a pack the admin has edited; after that the export is the current version):

| Slug                  | Name              | 18+ | Prompts | Responses |
| --------------------- | ----------------- | --- | ------- | --------- |
| `nashensko`           | Нашенско          | no  | 30      | 84        |
| `politika`            | Политика и избори | no  | 30      | 80        |
| `mrasni-raboti`       | Мръсни работи     | yes | 29      | 80        |
| `rakia-i-kupon`       | Ракия и купон     | yes | 27      | 74        |
| `ofis-i-burokratsiya` | Офис и бюрокрация | no  | 20      | 64        |

Card ids are `<pack prefix>-p001` / `-r001`, so a re-import with `--update` updates cards in place. Still open: play-test them, then trim the weak cards and grow the packs to about 40 prompts and 120 responses each.

- Cards are our own. Packs are not built from Cards Against Humanity's cards: copying them would make this a copy of their game, their licence (CC BY-NC-SA) forbids any commercial use and binds every derived pack, and their American references don't work in Bulgarian.
