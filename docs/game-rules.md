# Game rules and `game-core`

All rules live in `packages/game-core` as a **pure reducer**:

```ts
apply(state: GameState, action: Action & { by: PlayerId }): Result<{ state: GameState; events: GameEvent[] }, GameError>
viewFor(state: GameState, playerId: PlayerId): PlayerView
```

No I/O, no `Math.random()`, no `Date.now()`. Every rule can be unit-tested with Vitest, with no server involved.

## Roles

- **Host:** created the room. Can change settings, start the game, kick players, skip a player, and skip a round. If the host leaves, the role passes to the next connected player.
- **Judge:** rotates every round. Doesn't play a card that round; reveals the submissions and picks the winner.
- **Players:** everyone else that round.

## Cards

- **Prompt cards** (black) contain blanks (`___`) and have `pick` (1–3) and `draw` (0+).
- **Response cards** (white) are short, standalone noun phrases.
- **Hand size:** 6 (a room setting).

## Phases

```
lobby → submitting → judging → roundResult → submitting → … → gameOver
```

| Phase         | What happens                                                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `lobby`       | Players join; the host picks packs and the score limit; the host sends `startGame` (needs ≥3 players)                                        |
| `submitting`  | Every non-judge plays `pick` cards. The UI shows "Waiting for: …" with online/offline status                                                 |
| `judging`     | Submissions are **shuffled** and shown face-down. The judge flips them one at a time (`reveal`), then `pick`s a winner once all are revealed |
| `roundResult` | The winner gets +1 point and owners are revealed (event `roundWon`). Hands are refilled, the judge rotates, the next prompt is turned over   |
| `gameOver`    | Someone reached the score limit, or the prompt deck ran out (see below)                                                                      |

## Actions

```ts
type Action =
  // lobby
  | { type: 'updateSettings'; settings: Partial<Settings> } // host only
  | { type: 'startGame'; pool: CardPool; seed: number } // host only; pool and seed are filled in by the Room
  | { type: 'kick'; playerId: PlayerId } // host only
  // round
  | { type: 'submit'; cardIds: CardId[] } // non-judges, submitting phase
  | { type: 'reveal'; submissionId: string } // judge only, judging phase
  | { type: 'pick'; submissionId: string } // judge only, once all are revealed
  | { type: 'nextRound' } // host, or automatic
  // control
  | { type: 'skipPlayer'; playerId: PlayerId; by: 'host' | 'timer' }
  | { type: 'skipRound'; by: 'host' | 'timer' }
  | { type: 'leave' }
  // sent by the server
  | { type: 'playerConnected' }
  | { type: 'playerDisconnected' };
```

Validation is always: right phase, right role, the player holds the cards, `cardIds.length === prompt.pick`.

## Timeouts (MVP: none)

There are no turn timers in the MVP; it's a game among friends. Games can't get stuck because of:

- a visible "Waiting for: Ivan, Maria (offline)" list
- the host's **skip player**, **skip round** (if the judge has gone) and **kick**
- the host role passing to someone else when the host leaves
- the server's idle-room cleanup (~30 minutes with nobody connected)

Later, optional per-room timers (off / 60s / 90s) send exactly the same `skipPlayer` / `skipRound` actions with `by: 'timer'`. The rules don't change.

## Randomness

A seeded random generator (mulberry32) whose state is stored in `GameState.rng`. Shuffling uses Fisher–Yates with that seed.
The Room creates the starting seed with `crypto.randomInt`. **The seed and the draw piles are never sent to clients.**
To replay a game exactly, save its starting seed and its list of actions.

## Decks

### Game start: build and shuffle

The Room asks the card catalog for the cards matching the room's settings (`locale`, `packIds`, `nsfw`) and sends
`startGame { pool, seed }`. The reducer shuffles **both** decks: prompts and responses. A new seed per game means a new order per game.

**Unseen prompts first:** the room remembers `seenPrompts` across "Play again". When a new game starts in the same room, unseen prompts are
shuffled onto the top of the deck and already-seen ones go below them, so repeats only start once the pack is used up.
(Later: keep this per player group in the database.)

### Dealing

Deal from the top of the shuffled deck. That's already random, so no second shuffle is needed. `dealHands` tops every active player up to `handSize`.
The same function refills hands after each round and deals to players who join mid-game.

### Drawing and the response discard pile

`drawCards(state, playerId, n)` takes from the top of `responseDeck`. When the deck is empty, it reshuffles `discard` (played cards) into a new deck.

### Prompt deck

The prompt deck is shuffled at the start. Played prompts go to `promptDiscard`. **When the prompt deck runs out, end the game** (the leader wins).
This is the preferred rule, because nobody enjoys a repeated joke. The alternative is to reshuffle `promptDiscard`.

## Pick-2 prompts: draw before answering

When a round starts with a prompt that needs extra cards, **every non-judge automatically draws** extra cards before answering:

```ts
const extraDraw = (prompt, settings) =>
  prompt.draw > 0
    ? prompt.draw
    : settings.pickTwoDrawsOne && prompt.pick >= 2
      ? prompt.pick - 1
      : 0;
```

Example: hand 6, draw 1, play 2, leaving 5; the end-of-round refill brings it back to 6.
(If this ever becomes optional, it would be a `drawExtra` action: once per round, non-judges only, submitting phase only.)

## Fair reveals

- In `judging`, face-down submissions are sent as `{ id, revealed: false }` **without their text**. Otherwise anyone could read them early with the browser's dev tools.
- Submissions are **shuffled** when judging starts, so the order players submitted in doesn't give away who played what.
- Submissions are anonymous (`submissionId`) until the winner is picked. The `roundWon` event then reveals who played what.
- The judge flips cards one at a time, and every screen flips them at the same moment because the flip comes from the server's state.

## Possible game mode later

A "voting" mode with no judge: everyone plays a card, everyone votes for a card that isn't theirs, and the most votes wins. Only the `judging` phase would differ.
Players who aren't the judge could also send emoji reactions while cards flip. These wouldn't affect scores.
