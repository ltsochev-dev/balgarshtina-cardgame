import {
  type CardId,
  type CardPool,
  DEFAULT_SETTINGS,
  type GameEvent,
  type PlayerId,
  type PromptCard,
  type PublicView,
  playerViewSchema,
  publicViewSchema,
  type ResponseCard,
  type Settings,
} from '@balgarshtina/protocol';
import { expect } from 'vitest';
import { byPlayer } from './actor';
import { createGame } from './game';
import { apply } from './reducer';
import type { Actor, ApplyResult, GameAction, GameState, RoundState } from './types';
import { publicView, viewFor } from './view';

export const pad = (n: number) => String(n).padStart(3, '0');

export function prompt(n: number, pick = 1, draw = 0): PromptCard {
  const blanks = Array.from({ length: pick }, () => '___').join(' и ');
  return { id: `p${pad(n)}`, text: `Въпрос <${pad(n)}> ${blanks}`, pick, draw };
}

export function response(n: number): ResponseCard {
  return { id: `r${pad(n)}`, text: `Отговор <${pad(n)}>` };
}

export interface PoolOptions {
  prompts?: number;
  responses?: number;
  pickOf?: (n: number) => number;
  drawOf?: (n: number) => number;
}

export function makePool({
  prompts = 30,
  responses = 120,
  pickOf = () => 1,
  drawOf = () => 0,
}: PoolOptions = {}): CardPool {
  return {
    prompts: Array.from({ length: prompts }, (_, n) => prompt(n, pickOf(n), drawOf(n))),
    responses: Array.from({ length: responses }, (_, n) => response(n)),
  };
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export function isPlainJson(value: unknown): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isPlainJson);
  if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Object.values(value).every(isPlainJson);
}

const toActor = (by: Actor | PlayerId): Actor => (typeof by === 'string' ? byPlayer(by) : by);

export function act(state: GameState, action: GameAction, by: Actor | PlayerId): ApplyResult {
  const before = JSON.stringify(state);
  const result = apply(deepFreeze(structuredClone(state)), { ...action, by: toActor(by) });
  expect(JSON.stringify(state)).toBe(before);
  if (result.ok) expect(isPlainJson(result.state)).toBe(true);
  return result;
}

export function ok(
  state: GameState,
  action: GameAction,
  by: Actor | PlayerId,
): { state: GameState; events: GameEvent[] } {
  const result = act(state, action, by);
  if (!result.ok) throw new Error(`Expected ${action.type} to succeed, got ${result.error}`);
  return result;
}

export function rejects(state: GameState, action: GameAction, by: Actor | PlayerId) {
  const result = act(state, action, by);
  return result.ok ? 'OK' : result.error;
}

export const playerIds = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`);

export function lobby(count = 3, settings: Partial<Settings> = {}): GameState {
  let state = createGame({
    hostId: 'p0',
    nickname: 'Иван',
    settings: { ...DEFAULT_SETTINGS, ...settings },
  });
  for (const id of playerIds(count).slice(1)) {
    state = ok(state, { type: 'playerJoined', nickname: `Играч ${id}` }, id).state;
  }
  for (const id of playerIds(count)) state = ok(state, { type: 'playerConnected' }, id).state;
  return state;
}

export function started(
  count = 3,
  options: { settings?: Partial<Settings>; pool?: CardPool; seed?: number } = {},
): GameState {
  const pool = options.pool ?? makePool();
  return ok(
    lobby(count, options.settings),
    { type: 'startGame', pool, seed: options.seed ?? 1, startedAt: 1_000 },
    'p0',
  ).state;
}

export function currentRound(state: GameState): RoundState {
  if (!state.round) throw new Error('No round');
  return state.round;
}

export function judgeOf(state: GameState): PlayerId {
  const judgeId = currentRound(state).judgeId;
  if (judgeId === null) throw new Error('No judge in vote mode');
  return judgeId;
}

export function handOf(state: GameState, id: PlayerId): CardId[] {
  const player = state.players.find((p) => p.id === id);
  if (!player) throw new Error(`No player ${id}`);
  return player.hand;
}

export function pickOf(state: GameState): number {
  const round = currentRound(state);
  const card = state.cards.prompts[round.promptId];
  if (!card) throw new Error('No prompt');
  return card.pick;
}

export function waitingFor(state: GameState): PlayerId[] {
  const round = currentRound(state);
  return round.expectedPlayerIds.filter((id) => !round.submissions.some((s) => s.playerId === id));
}

export function submitFor(state: GameState, id: PlayerId): GameState {
  const cardIds = handOf(state, id).slice(0, pickOf(state));
  return ok(state, { type: 'submit', cardIds }, id).state;
}

export function submitAll(state: GameState): GameState {
  let next = state;
  for (const id of waitingFor(state)) next = submitFor(next, id);
  return next;
}

export function revealAll(state: GameState): GameState {
  let next = state;
  const round = currentRound(state);
  for (const submission of round.submissions) {
    if (submission.revealed || submission.id === null) continue;
    next = ok(next, { type: 'reveal', submissionId: submission.id }, judgeOf(state)).state;
  }
  return next;
}

export function winRound(state: GameState, winnerId?: PlayerId): GameState {
  const judging = revealAll(submitAll(state));
  const round = currentRound(judging);
  const submission = round.submissions.find((s) => s.playerId === winnerId) ?? round.submissions[0];
  if (!submission?.id) throw new Error('No submission to pick');
  return ok(judging, { type: 'pick', submissionId: submission.id }, judgeOf(judging)).state;
}

export function allResponseIds(state: GameState): CardId[] {
  return [
    ...state.responseDeck,
    ...state.responseDiscard,
    ...state.players.flatMap((p) => p.hand),
    ...(state.round?.submissions.flatMap((s) => s.cardIds) ?? []),
  ];
}

export function allPromptIds(state: GameState): CardId[] {
  return [
    ...state.promptDeck,
    ...state.promptDiscard,
    ...(state.round ? [state.round.promptId] : []),
  ];
}

export function expectCardsConserved(state: GameState, pool: CardPool): void {
  const responses = allResponseIds(state);
  expect(new Set(responses).size).toBe(responses.length);
  expect([...responses].sort()).toEqual(pool.responses.map((c) => c.id).sort());
  const prompts = allPromptIds(state);
  expect(new Set(prompts).size).toBe(prompts.length);
  expect([...prompts].sort()).toEqual(pool.prompts.map((c) => c.id).sort());
}

export function expectViewIsSafe(state: GameState, viewerId: PlayerId): void {
  const view = viewFor(state, viewerId);
  expect(playerViewSchema.parse(view)).toEqual(view);
  expectNothingLeaks(state, view, viewerId);
  const round = state.round;
  if (round && round.winners.length === 0) {
    expect(view.round?.myVote ?? null).toBe(round.votes[viewerId] ?? null);
  }
}

export function expectPublicViewIsSafe(state: GameState): void {
  const view = publicView(state);
  expect(publicViewSchema.strict().parse(view)).toEqual(view);
  expect(view.round ? Object.keys(view.round) : []).not.toContain('mySubmission');
  expect(view.round ? Object.keys(view.round) : []).not.toContain('myVote');
  const mine = (view.round?.submissions ?? []).flatMap((submission) => submission.reactions.mine);
  expect(mine).toEqual([]);
  expectNothingLeaks(state, view, null);
}

function expectNothingLeaks(state: GameState, view: PublicView, viewerId: PlayerId | null): void {
  const json = JSON.stringify(view);
  const responseText = (id: CardId) => state.cards.responses[id]?.text ?? id;
  const promptText = (id: CardId) => state.cards.prompts[id]?.text ?? id;
  const cardOfTheGame = view.gameOver?.cardOfTheGame;
  const shownAtGameOver = new Set([
    ...(cardOfTheGame?.cards.map((card) => card.id) ?? []),
    ...(cardOfTheGame ? [cardOfTheGame.prompt.id] : []),
  ]);
  const hidden: string[] = [
    ...state.players.filter((p) => p.id !== viewerId).flatMap((p) => p.hand),
    ...state.responseDeck,
    ...state.responseDiscard.filter((id) => !shownAtGameOver.has(id)),
  ];
  const round = state.round;
  if (round && round.winners.length === 0) {
    hidden.push(
      ...round.submissions
        .filter((s) => !s.revealed && s.playerId !== viewerId)
        .flatMap((s) => s.cardIds),
    );
  }
  const hiddenPrompts = [...state.promptDeck, ...state.promptDiscard].filter(
    (id) => !shownAtGameOver.has(id),
  );
  const leaked = [
    ...hidden.filter((id) => json.includes(responseText(id)) || json.includes(`"${id}"`)),
    ...hiddenPrompts.filter((id) => json.includes(promptText(id)) || json.includes(`"${id}"`)),
  ];
  expect(leaked).toEqual([]);
  expect(json).not.toMatch(
    /"(rng|seed|promptDeck|responseDeck|responseDiscard|promptDiscard|log|departed)"/,
  );
  if (round && round.winners.length === 0) {
    const submissions = view.round?.submissions ?? [];
    expect(submissions.filter((submission) => 'playerId' in submission)).toEqual([]);
    expect(submissions.filter((s) => 'votes' in s || 'voterIds' in s)).toEqual([]);
  }
}
