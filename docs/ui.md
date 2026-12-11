# UI

## Mockups (to reuse as the reference)

**Interactive design canvas:** https://claude.ai/artifact/T934ez6i9V8XTZmjWY35K9 (private to the owner)
**Sources (exact copies):** [docs/design/mockups/](design/mockups/). Each `*.dc.html` file is one screen; `canvas.json` lays them out.

| Screen            | File                     | Size             | What it shows                                                                                                                                              |
| ----------------- | ------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop · Playing | `Main.dc.html`           | 1440×900 (fluid) | Players sidebar, black prompt card, face-down pile, fanned hand of 6. Tap to lift a card (it previews in the black card's blank), play it, or change it    |
| Desktop · Judging | `DesktopJudging.dc.html` | 1440×900 (fluid) | You're the judge: 5 face-down submissions; tap to flip (3D), tap to choose, confirm once all are revealed; then owners are revealed and the winner gets +1 |
| Mobile · Playing  | `MobilePlaying.dc.html`  | 390×844          | Header, avatar strip (judge ring, score badge, played check, offline dimmed), prompt card + pile, fanned hand, full-width play button                      |
| Mobile · Judging  | `MobileJudging.dc.html`  | 390×844          | Compact prompt card, 2-column grid of cards that flip, a "your choice" badge, confirm button                                                               |

The mockups' logic (fan positions, flip, which button is enabled) shows how the real components should behave.

## Visual style: "card table at night"

| Token            | Value                                                          | Use                                                                                                                                       |
| ---------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| background       | `#17161B`                                                      | page                                                                                                                                      |
| surface          | `#211F26`                                                      | chips, disabled buttons                                                                                                                   |
| raised row       | `#24212B`                                                      | your row in the player list                                                                                                               |
| border           | `#2E2B35` / `#3A3742`                                          | dividers / card edges                                                                                                                     |
| text             | `#F4F2EE`                                                      | main text                                                                                                                                 |
| muted            | `#A7A3AE`                                                      | secondary text (passes 4.5:1 on the background)                                                                                           |
| **accent**       | `#FFD23F`                                                      | main buttons, judge badge, selected-card ring, filled blank. Text on it is `#17161B`. Alternatives tried: `#FF8A65`, `#C6F432`, `#FF8FC7` |
| played / success | `#5CD3C4`                                                      | "played" status and check marks                                                                                                           |
| prompt card      | `#050506` with a `#3A3742` border                              | black card                                                                                                                                |
| response card    | `#FBFAF7`, text `#17161B`, small brand text `#6B6872`          | white card                                                                                                                                |
| card back        | `#2A2731`, "Б" mark in `#45414F`                               | face-down card                                                                                                                            |
| avatar colours   | `#FF8A65 #7FB2FF #B892FF #5CD3C4 #F28BB4` (+ accent for "you") | dark initial on top                                                                                                                       |

**Fonts** (both support Cyrillic): **Unbounded** 600–800 for the logo, headings, scores and card backs; **Inter** 400–800 for everything else.
(Space Grotesk was not used because it has no Cyrillic.)

**Shapes:** card corners 16–18px desktop / 12–16px mobile; buttons 52px tall with 14px corners; controls at least 44px.

## Layout decisions

- **Phones: portrait.** Mobile web can't reliably force landscape: iOS Safari supports neither `screen.orientation.lock` nor fullscreen,
  and Android only allows it in fullscreen. No "please rotate" overlay, no CSS rotation tricks. Desktop and tablets get the wide layout.
  A native app later (Expo) can lock orientation if we ever want that.
- Playing: prompt at the top, hand at the bottom, status in between. Judging: prompt, then the submissions (a row on desktop, a 2-column grid on phones).
- On phones the fanned cards overlap, so the selected card's text is shown in the prompt's blank, which makes it readable.
- **Everything fits the viewport; the main button never scrolls away.** Each phase is a column: header, a body that scrolls only as a last resort (`PhaseBody`),
  and the `ActionBar` with the phase's button pinned to the bottom (hidden when it has nothing to show). The lobby pins its start bar the same way, and the create form's button is sticky.
  The hand takes the height that is left and sizes its cards to it (`handSize` in `lib/hand-layout.ts`: up to 240 px tall on desktop and 180 px on phones, down to 120 / 96 px);
  spacing and lift scale with the card. The prompt card, the pile and the judging cards scale with `dvh`. Checked at 360×600, 390×660, 1366×650 and 1440×900.

## Rendering: DOM, not canvas or WebGL

Text-heavy cards, few elements, responsive layout, forms and accessibility all favour the DOM. Effects are a separate canvas layer: confetti is `canvas-confetti` (`lib/confetti.ts`), which draws on its own full-screen canvas above everything.

## Animations

- **Motion** (formerly Framer Motion, imported from `motion/react`). Only `transform` and `opacity` are animated, so it stays smooth on cheap Android phones; shadows and the dimmed hand switch instantly.
  `App` wraps everything in `<MotionConfig reducedMotion="user">`: with `prefers-reduced-motion` every transform jumps to its end and only opacity fades. Springs and the pure pose math live in `lib/card-motion.ts` (tested).
- **Fanned hand** (`components/Hand.tsx`): `fanLayout` (`lib/hand-layout.ts`) gives each card `left`, `y`, `rotate` and `z`, and Motion springs to them (`left` as `x`). Each card rotates `offset × spread` around a point below it (`originY` 1.2 on desktop, 1.3 on phones), with a slight arc `y = offset² × k`. The selected card lifts and comes to the front.
  Cards sit at `left: 0` and move with `x`, so when cards leave the hand the rest slide together. A new hand is dealt in from below, one card after another.
- **Throwing a card:** the hand card and the player's own card on the pile share `layoutId={card.id}` inside a `<LayoutGroup>` (`SubmittingView`). When the snapshot moves the card from `hand` to `round.mySubmission`, Motion animates it across (FLIP) with a spring.
  On the pile it keeps a small tilt from `tableTilt(card.id)`, a hash of the id, so it is the same on every render and every client.
- **Other players' cards** (`components/CardPile.tsx`): when a player's `hasSubmitted` turns on, a card back flies to the pile from that player's avatar (`[data-avatar]`, the first one that is visible on screen, so the side list on desktop and the strip on phones both work).
  If the avatar is off screen it drops in from above instead. Backs that were already there when the screen opened don't move. The pile shows the last six backs in the order they arrived, each tilted by `tableTilt(playerId)`.
- **Flip** (`JudgingView`): a parent with `perspective`, an inner element whose `rotateY` Motion springs from 0 to 180deg (`transform-style: preserve-3d`), two faces with `backface-visibility: hidden`, the front face pre-rotated by 180deg. Cards already face up when the screen opens don't flip again.
- **Pick-2 submissions:** a stack, the second card peeking out from under the first. On reveal the stack flips, then the second card fans down by `STACK_SHIFT` (48%) of a card's height, so both texts can be read; the slot reserves that height from the start, so nothing jumps.
- **Hand swap:** "Смени картите (−1 т.)" sits above the hand in `submitting`, asks for confirmation, and is disabled with the reason ("нямаш точки", "вече смени") when it can't be used (`lib/hand-swap.ts`). When a snapshot brings a hand that shares no card with the last one, `Hand` keeps copies of the old cards (without `layoutId`, so the shared-element throw is untouched) and flies them off to the right, then the new hand is dealt in. Players who swapped get a small ↻ mark in the player list, and everyone gets a toast.
- **Reactions** (`components/ReactionBar.tsx`): a bar under every revealed card in judging and the round result. Your own reactions are highlighted; on your own card the counts show but can't be clicked. A count pops when it changes, and when someone else adds a reaction its emoji floats up from the card (`reactionsAddedByOthers` in `lib/reactions.ts`; nothing floats with reduced motion). On phones only the non-zero counts show, and a small "+" opens the full bar, to keep the two-column grid tidy.
- **Voting** (`screens/game/VotingView.tsx`, vote mode): the submissions arrive face up, so the view starts them face down for one frame and they flip in one after another (`voteFlipDelay` in `lib/voting.ts`, 0.14 s apart); a reload of a vote already decided shows them face up. A voter taps someone else's card ("Твоят избор", the text fills the prompt's blank) and confirms with "Гласувай за тази"; their own card can't be tapped. After voting the card is tagged "Твоят глас" and the bar shows "Гласуваха 2 от 4". Players who aren't voting see the same progress. Reactions work as in judging. The players list says "Гласува" / "Мисли…", the avatars get a check mark when someone has voted, and the host's menu can skip a voter who hasn't voted.
- **Round winner:** the winning submission lifts and grows a little, the others fade to 55%, and the tag under each card fades in. In vote mode every tied winner lifts, the title says "Равенство! Мария и Петър печелят по точка", and each card shows its vote count and who voted for it ("2 гласа · Ти и Мария") under its tag. The host's client counts "Следващ рунд (10)" down and sends `nextRound`; everyone else sees "Чакаме домакина да пусне следващия рунд." (in judge mode the judge's client counts down).
- **Mode:** the create screen and the lobby settings have "Режим" with two options, "Със съдия" and "Всички гласуват" (`components/ModePicker.tsx`); "Първи съдия" is hidden in vote mode. Non-hosts see the mode as text. The round heading says "БЕЗ СЪДИЯ · Всички гласуват за най-смешната карта".
- **Phase changes:** `GameScreen` cross-fades between submitting and judging or voting (with the round result) with `AnimatePresence mode="wait"`. When the game ends on a picked round, the table stays as it is (same scene key) and the game over modal opens over it.
- **Game over modal** (`screens/game/GameOverModal.tsx`, opened by `useResultsModal` in `GameOverView.tsx`): full screen on phones, a centred panel on desktop. It opens at once on a screen that loads a finished game, and 1.6 s after the final pick when the game ends live, so the last winner can be seen first. It holds the title ("Ти печелиш!", "Мария печели!", "Равенство!"), the winners' big avatars with a crown and their score, a podium (`podium` in `lib/game-over.ts`: 1st in the middle, steps rising one after another, tied scores share a place) with everyone else listed below, the card of the game as a filled prompt card with its reactions, and up to four award tiles. Buttons: "Играй пак" (host) or "Чакаме домакина…", and "Към началото". Closing it shows the final round's table (reactions can no longer be clicked) with a "Резултати" button that reopens it. If the game ended without a picked round, the table shows a trophy and the title instead.
- **Confetti:** a big burst for everyone the first time the modal opens in a game, and a second one from both sides in the accent colours on the winners' screens. A small burst on your own screen when you win a round. `disableForReducedMotion` turns all of it off with `prefers-reduced-motion`.
- **Quick phrases** (`components/PhraseSheet.tsx`, `components/PhraseBubbles.tsx`, `lib/phrases.ts`): a 💬 button in the room header (lobby and table) opens a sheet with the eight phrases and "Скрий репликите на другите". The buttons are disabled for the 3-second cooldown after sending, so the server's `RATE_LIMITED` is rarely seen. A phrase shows as a speech bubble next to the sender's avatar for 3 seconds (a new one from the same player replaces it), wherever that avatar is on screen: under it on narrow screens, beside it on wide ones, facing the middle (`bubblePosition`). Mute hides other players' bubbles on this device (`balgarshtina.phrasesMuted`), never your own.
- **Watchers:** players see "📺 2 гледат" in the room pill of the header (on phones only in the lobby, where there is room). During a game on phones "Покани" moves into the ☰ menu, so the 💬 button fits.
- **Tapping** to select and play is the main interaction on phones; dragging is optional and not built.
- **No sounds or vibration** for now.

## Client (`apps/web`)

React 19 + Vite, Tailwind v4, shadcn-style components on `radix-ui` for the lobby, dialogs and settings. The game table uses its own components, animated with Motion (see Animations).
The built client is served by Fastify through `@fastify/static` (`apps/server/src/http/web-client.ts`); `WEB_DIST_DIR` overrides where it looks (default `apps/web/dist`).

```
src/lib/        pure helpers with tests: router, storage, prompt filling, fan layout, card motion poses, hand selection, packs, player status, quick phrases, TV stage and headings, watcher view, API client
src/game/       connection.ts (socket, backoff, close codes) and store.ts (zustand: latest view, status, toasts from events)
src/components/ shared pieces: cards, hand, card pile, players list, pack picker, room header, ui/ (button, dialog, menu, switch, checkbox)
src/screens/    Home, Create, Room (join form + connection states), Lobby, Game (+ game/: submitting, judging, voting, game over; `SubmissionCard` and `RoundResult` are shared by judging and voting), Tv (+ tv/: lobby, round scenes, scoreboard)
```

**Screens:** `/` home (create, or join by code; offers to return to the last room) → `/new` create form (nickname, mode, first judge, 18+ toggle, packs) → `/KQZP` room. `/KQZP/tv` is the TV view (below).
A room link without a stored seat shows the join form (room info from `GET /api/rooms/:code`). With a seat it connects; the screen follows `view.phase`.

**Local storage:** `balgarshtina.sessions` maps a room code to `{ playerId, playerToken, savedAt, pendingSettings? }` (newest 20 kept);
`balgarshtina.nickname` pre-fills the name field; `balgarshtina.phrasesMuted` is `1` when other players' quick phrases are hidden. Close codes 4001–4005 forget the seat (4000 offers "Играй тук" instead); any other close reconnects with backoff (0.3 s → 8 s), and again at once when the tab becomes visible or the network returns.

**TV view** (`screens/TvScreen.tsx`, `screens/tv/`): `/KQZP/tv` connects as a watcher (`watchRoom` in `game/store.ts`) and stores the public view as a player view in which nobody is "me" (`watcherView` in `lib/watch.ts`), so it reuses the players' helpers and components (`SubmissionCard`, `CardPile`, `VoteTally`, `GameOverModal`). It is laid out once on a 1280×720 stage that is scaled to fit the screen (`stageScale` in `lib/tv.ts`), so it reads the same on any TV; `CardPile` divides its fly-in offsets by that scale. A header with the room code, the round and the address to join, a scoreboard down the right side, and the scene:

- lobby: the room code large, the address and a QR code of the invite link (`components/QrCode.tsx`, `uqr`, drawn as one SVG path), and what the room waits for
- submitting: the big prompt (`PromptCard tv`), the pile filling as cards fly in from the scoreboard's avatars, "Изиграха 1 от 3" and who we wait for
- judging, voting and the result: the submissions in a row (smaller for bigger tables, `tvCardTier`), flipping as the judge flips them, or flipping in at the vote; reactions float up live; the winner lifts, the vote counts and voters show, and a burst of confetti marks every round win
- game over: the game over modal without buttons, portalled onto the stage so it scales with it, with confetti
  Quick phrase bubbles are bigger on the TV, and it has no mute. The TV asks for a screen wake lock (`hooks/use-wake-lock.ts`) and asks again when the tab becomes visible. The lobby's invite panel has "Отвори на телевизор" (opens `/KQZP/tv`) and the address to type on a TV.

**Not done yet:** sounds and vibration, undoing a played card (the protocol has no action for it), English UI.
