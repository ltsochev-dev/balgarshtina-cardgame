# Roadmap

Features agreed on, in build order; shipped ones are marked ✅. Each section is the spec to build from.
The other docs describe only what exists: when a feature ships, move its rules into [game-rules.md](game-rules.md), [protocol.md](protocol.md), [data-model.md](data-model.md) and [ui.md](ui.md), record its decisions in [decisions.md](decisions.md), and shrink its section here to a ✅ pointer.

| #   | Feature                        | Touches                                                                                 | Depends on            | Status  |
| --- | ------------------------------ | --------------------------------------------------------------------------------------- | --------------------- | ------- |
| 1   | Swap your hand for a point     | game-core, protocol, web                                                                |                       | ✅ Done |
| 2   | Reactions (😂 🔥 💀 👎)        | game-core, protocol, web                                                                |                       | ✅ Done |
| 3   | Game over screen with confetti | game-core (awards), protocol, web                                                       | 1, 2                  | ✅ Done |
| 4   | "Everyone votes" mode          | game-core, protocol, web, history schema, admin card stats                              | 2                     | ✅ Done |
| 5   | Spectator and TV view          | game-core (public view), server (Room, gateway), web                                    | 4                     | ✅ Done |
| 6   | Pack file format and importer  | protocol (schema), server (importer, CLI, seeder), admin (import, export), cards schema | can be built any time | ✅ Done |
| 7   | Quick phrases                  | protocol, server (Room, gateway), web                                                   | 5                     | ✅ Done |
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

## 5. Spectator and TV view ✅

Done. The public view and watchers are in [game-rules.md](game-rules.md#watchers-and-quick-phrases-outside-game-core) and [protocol.md](protocol.md#websocket-everything-inside-a-room), the Room's side in [architecture.md](architecture.md#room-and-roommanager-appsserversrcrooms), the TV screen in [ui.md](ui.md#client-appsweb), the reasons in [decisions.md](decisions.md) (#130–#134).

## 6. Pack file format and importer ✅

Done. The file format and how it is read are in [protocol.md](protocol.md#pack-files), the importer, export, CLI, seeder and admin pages in [data-model.md](data-model.md#pack-files), the reasons in [decisions.md](decisions.md) (#112–#129).

## 7. Quick phrases ✅

Done. The message, cooldown and event are in [protocol.md](protocol.md#websocket-everything-inside-a-room), the sheet and bubbles in [ui.md](ui.md#animations), the reasons in [decisions.md](decisions.md) (#135–#137).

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
