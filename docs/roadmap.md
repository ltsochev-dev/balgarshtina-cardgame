# Roadmap

Features agreed on, in build order; shipped ones are marked ✅. Each section is the spec to build from.
The other docs describe only what exists: when a feature ships, move its rules into [game-rules.md](game-rules.md), [protocol.md](protocol.md), [data-model.md](data-model.md) and [ui.md](ui.md), record its decisions in [decisions.md](decisions.md), and shrink its section here to a ✅ pointer.

| #   | Feature                        | Touches                                                                                 | Depends on            | Status  |
| --- | ------------------------------ | --------------------------------------------------------------------------------------- | --------------------- | ------- |
| 1   | Swap your hand for a point     | game-core, protocol, web                                                                |                       | ✅ Done |
| 2   | Reactions (😂 🔥 💀 👎)        | game-core, protocol, web                                                                |                       | ✅ Done |
| 3   | Game over screen with confetti | game-core (awards), protocol, web                                                       | 1, 2                  | ✅ Done |
| 4   | "Everyone votes" mode          | game-core, protocol, web, history schema, admin card stats                              | 2                     |         |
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

## 6. Pack file format and importer ✅

Done. The file format and how it is read are in [protocol.md](protocol.md#pack-files), the importer, export, CLI, seeder and admin pages in [data-model.md](data-model.md#pack-files), the reasons in [decisions.md](decisions.md) (#102–#119).

## More packs

With feature 6 the question of where packs come from is mostly answered: packs are `.pack.json` files, written as drafts for review and imported through the admin or the CLI. The database stays the source of truth, and an export brings a pack back out for bulk edits.

Still open:

- Do new packs also go in `db/seed/packs/` so a fresh database gets them, or does the seeder keep only `base`? (If they do, the file in git is only the first version once the admin edits the pack; the export is the current one.)
- Which themes, how many cards per pack (about one prompt per three responses is a good ratio), and which packs are 18+.
- Cards are our own. Packs are not built from Cards Against Humanity's cards: copying them would make this a copy of their game, their licence (CC BY-NC-SA) forbids any commercial use and binds every derived pack, and their American references don't work in Bulgarian.
