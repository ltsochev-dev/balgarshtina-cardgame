import type { CardPool, GameEvent, GameMode } from '@balgarshtina/protocol';
import { MIN_PLAYERS } from '@balgarshtina/protocol/constants';
import { describe, expect, it } from 'vitest';
import { byPlayer, byTimer } from './actor';
import { leaderIds } from './players';
import { createRng, type Rng } from './rng';
import {
  currentRound,
  expectCardsConserved,
  expectViewIsSafe,
  lobby,
  makePool,
  ok,
  pickOf,
  waitingFor,
} from './test-support';
import type { Actor, GameAction, GameState } from './types';

interface Move {
  action: GameAction;
  by: Actor;
}

const pool: CardPool = makePool({
  prompts: 25,
  responses: 70,
  pickOf: (n) => (n % 5 === 0 ? 2 : n % 11 === 0 ? 3 : 1),
  drawOf: (n) => (n % 7 === 0 ? 1 : 0),
});

const choose = <T>(rng: Rng, items: readonly T[]): T => {
  const item = items[rng.int(items.length)];
  if (item === undefined) throw new Error('Nothing to choose from');
  return item;
};

function hostActor(state: GameState): Actor {
  return state.hostId === null ? byTimer : byPlayer(state.hostId);
}

function membershipMove(state: GameState, rng: Rng, joins: number): Move | null {
  const roll = rng.next();
  const others = state.players.filter((p) => p.id !== state.hostId);
  if (roll < 0.02 && state.players.length < 7) {
    return {
      action: { type: 'playerJoined', nickname: `Нов ${joins}` },
      by: byPlayer(`n${joins}`),
    };
  }
  if (roll < 0.04) {
    const player = choose(rng, state.players);
    const type = player.online ? 'playerDisconnected' : 'playerConnected';
    return { action: { type }, by: byPlayer(player.id) };
  }
  const canShrink = state.players.length > MIN_PLAYERS || rng.next() < 0.1;
  if (roll < 0.05 && canShrink)
    return { action: { type: 'leave' }, by: byPlayer(choose(rng, state.players).id) };
  if (roll < 0.06 && canShrink && others.length > 0) {
    return { action: { type: 'kick', playerId: choose(rng, others).id }, by: hostActor(state) };
  }
  return null;
}

function roundMove(state: GameState, rng: Rng): Move {
  const round = currentRound(state);
  if (state.phase === 'submitting') {
    const waiting = waitingFor(state);
    const roll = rng.next();
    if (roll < 0.03)
      return { action: { type: 'skipRound' }, by: rng.next() < 0.5 ? byTimer : hostActor(state) };
    if (roll < 0.08)
      return {
        action: { type: 'skipPlayer', playerId: choose(rng, waiting) },
        by: hostActor(state),
      };
    const playerId = choose(rng, waiting);
    const hand = state.players.find((p) => p.id === playerId)?.hand ?? [];
    const cardIds: string[] = [];
    const available = [...hand];
    for (let i = 0; i < pickOf(state); i++)
      cardIds.push(...available.splice(rng.int(available.length), 1));
    return { action: { type: 'submit', cardIds }, by: byPlayer(playerId) };
  }
  if (state.phase === 'voting') {
    const roll = rng.next();
    if (roll < 0.02) return { action: { type: 'skipRound' }, by: hostActor(state) };
    const waiting = round.voterIds.filter((id) => !Object.hasOwn(round.votes, id));
    if (roll < 0.06) {
      return {
        action: { type: 'skipPlayer', playerId: choose(rng, waiting) },
        by: hostActor(state),
      };
    }
    const voterId = choose(rng, waiting);
    const target = choose(
      rng,
      round.submissions.filter((s) => s.playerId !== voterId),
    );
    return { action: { type: 'vote', submissionId: target.id ?? '' }, by: byPlayer(voterId) };
  }
  if (state.phase === 'judging' && round.judgeId !== null) {
    if (rng.next() < 0.02) return { action: { type: 'skipRound' }, by: hostActor(state) };
    const judge = byPlayer(round.judgeId);
    const hidden = round.submissions.filter((s) => !s.revealed);
    const target = hidden.length > 0 ? choose(rng, hidden) : choose(rng, round.submissions);
    const submissionId = target.id ?? '';
    return { action: { type: hidden.length > 0 ? 'reveal' : 'pick', submissionId }, by: judge };
  }
  const judge = state.players.find((p) => p.id === round.judgeId);
  const by = choose(rng, [byTimer, hostActor(state), ...(judge ? [byPlayer(judge.id)] : [])]);
  return { action: { type: 'nextRound' }, by };
}

function expectInvariants(
  before: GameState,
  state: GameState,
  events: readonly GameEvent[],
  step: number,
) {
  expectCardsConserved(state, pool);
  const ids = state.players.map((p) => p.id);
  expect(new Set(ids).size).toBe(ids.length);
  if (state.players.length > 0) expect(ids).toContain(state.hostId);
  for (const player of state.players)
    expect(player.hand.length).toBeLessThanOrEqual(state.settings.handSize + 2);
  if (state.phase !== 'gameOver') {
    const round = currentRound(state);
    if (state.settings.mode === 'vote') {
      expect(round.judgeId).toBeNull();
      if (state.phase === 'voting') for (const id of round.voterIds) expect(ids).toContain(id);
    } else {
      if (state.phase !== 'roundResult') expect(ids).toContain(round.judgeId);
      expect(round.expectedPlayerIds).not.toContain(round.judgeId);
    }
    for (const id of round.expectedPlayerIds) expect(ids).toContain(id);
  }
  for (const event of events) {
    if (event.type !== 'roundWon') continue;
    const winnerId = event.playerId;
    const scoreOf = (game: GameState) => game.players.find((p) => p.id === winnerId)?.score ?? 0;
    expect(scoreOf(state)).toBe(scoreOf(before) + 1);
  }
  if (state.phase === 'gameOver' && state.gameOver) {
    if (state.gameOver.reason === 'scoreLimit') {
      const winners = state.players.filter((p) => state.gameOver?.winnerIds.includes(p.id));
      expect(winners.length).toBeGreaterThan(0);
      for (const winner of winners) expect(winner.score).toBe(state.settings.scoreLimit);
    } else {
      expect(state.gameOver.winnerIds).toEqual(leaderIds(state));
    }
    if (state.gameOver.reason === 'promptsExhausted') expect(state.promptDeck).toEqual([]);
    if (state.gameOver.reason === 'notEnoughPlayers')
      expect(state.players.length).toBeLessThan(MIN_PLAYERS);
  }
  const viewer = ids[step % Math.max(ids.length, 1)];
  if (viewer) expectViewIsSafe(state, viewer);
  expectViewIsSafe(state, 'outsider');
}

function playOut(seed: number, mode: GameMode = 'judge'): { final: GameState; steps: number } {
  const rng = createRng(seed * 7919 + 13);
  const count = 3 + rng.int(4);
  let state = lobby(count, { scoreLimit: 3 + rng.int(5), handSize: 5 + rng.int(3), mode });
  state = ok(state, { type: 'startGame', pool, seed, startedAt: 1_000 }, 'p0').state;
  let joins = 0;
  let steps = 0;
  while (state.phase !== 'gameOver') {
    steps++;
    if (steps > 2000) throw new Error(`Seed ${seed} did not finish`);
    const move = membershipMove(state, rng, joins) ?? roundMove(state, rng);
    if (move.action.type === 'playerJoined') joins++;
    const next = ok(state, move.action, move.by);
    expectInvariants(state, next.state, next.events, steps);
    state = next.state;
  }
  return { final: state, steps };
}

describe('full-game simulation', () => {
  it('plays random legal games to gameOver while keeping every invariant', () => {
    const reasons = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) {
      const { final } = playOut(seed);
      reasons.add(final.gameOver?.reason ?? '');
    }
    expect([...reasons].sort()).toEqual(['notEnoughPlayers', 'promptsExhausted', 'scoreLimit']);
  }, 60_000);

  it('plays random vote-mode games to gameOver while keeping every invariant', () => {
    const reasons = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) {
      const { final } = playOut(seed, 'vote');
      reasons.add(final.gameOver?.reason ?? '');
    }
    expect([...reasons].sort()).toEqual(['notEnoughPlayers', 'promptsExhausted', 'scoreLimit']);
  }, 60_000);

  it('is fully deterministic for a seed', () => {
    expect(playOut(42)).toEqual(playOut(42));
  });

  it('can play again with unseen prompts first', () => {
    const { final } = playOut(7);
    if (!final.hostId || final.players.length < MIN_PLAYERS) return;
    let state = ok(final, { type: 'playAgain' }, final.hostId).state;
    const seen = new Set(state.seenPromptIds);
    state = ok(state, { type: 'startGame', pool, seed: 8, startedAt: 1_000 }, final.hostId).state;
    const order = [currentRound(state).promptId, ...state.promptDeck];
    const firstSeen = order.findIndex((id) => seen.has(id));
    expect(firstSeen).toBe(pool.prompts.length - seen.size);
    expectCardsConserved(state, pool);
  });
});
