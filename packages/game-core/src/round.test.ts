import { describe, expect, it } from 'vitest';
import { byTimer } from './actor';
import { extraDraw } from './decks';
import {
  currentRound,
  expectCardsConserved,
  handOf,
  judgeOf,
  makePool,
  ok,
  prompt,
  rejects,
  revealAll,
  started,
  submitAll,
  submitFor,
  winRound,
} from './test-support';
import type { GameState } from './types';

const judging = (state: GameState) => submitAll(state);
const firstSubmissionId = (state: GameState) => {
  const id = currentRound(state).submissions[0]?.id;
  if (!id) throw new Error('No submission id');
  return id;
};

describe('submit', () => {
  it('moves the cards from the hand into the round', () => {
    const state = started(4);
    const cards = handOf(state, 'p1').slice(0, 1);
    const next = ok(state, { type: 'submit', cardIds: cards }, 'p1').state;
    expect(handOf(next, 'p1')).not.toContain(cards[0]);
    expect(handOf(next, 'p1')).toHaveLength(5);
    expect(currentRound(next).submissions).toEqual([
      { id: null, playerId: 'p1', cardIds: cards, revealed: false },
    ]);
    expect(next.phase).toBe('submitting');
  });

  it('starts judging once every expected player has submitted', () => {
    const state = submitAll(started(4));
    expect(state.phase).toBe('judging');
    expect(
      currentRound(state)
        .submissions.map((s) => s.id)
        .sort(),
    ).toEqual(['s0', 's1', 's2']);
  });

  it('rejects the judge', () => {
    const state = started(3);
    expect(rejects(state, { type: 'submit', cardIds: handOf(state, 'p0').slice(0, 1) }, 'p0')).toBe(
      'IS_JUDGE',
    );
  });

  it('rejects a second submission', () => {
    const state = submitFor(started(4), 'p1');
    expect(rejects(state, { type: 'submit', cardIds: handOf(state, 'p1').slice(0, 1) }, 'p1')).toBe(
      'ALREADY_SUBMITTED',
    );
  });

  it('rejects the wrong number of cards', () => {
    const state = started(3);
    expect(rejects(state, { type: 'submit', cardIds: handOf(state, 'p1').slice(0, 2) }, 'p1')).toBe(
      'WRONG_CARD_COUNT',
    );
  });

  it('rejects cards not in hand and duplicated cards', () => {
    const pool = makePool({ pickOf: () => 2 });
    const state = started(3, { pool });
    const own = handOf(state, 'p1');
    const other = handOf(state, 'p2');
    expect(rejects(state, { type: 'submit', cardIds: [own[0] ?? '', other[0] ?? ''] }, 'p1')).toBe(
      'CARD_NOT_IN_HAND',
    );
    expect(rejects(state, { type: 'submit', cardIds: [own[0] ?? '', own[0] ?? ''] }, 'p1')).toBe(
      'CARD_NOT_IN_HAND',
    );
  });

  it('rejects outside the submitting phase and unknown players', () => {
    const state = judging(started(3));
    expect(rejects(state, { type: 'submit', cardIds: handOf(state, 'p1').slice(0, 1) }, 'p1')).toBe(
      'WRONG_PHASE',
    );
    expect(rejects(state, { type: 'submit', cardIds: ['r000'] }, 'ghost')).toBe('PLAYER_NOT_FOUND');
  });
});

describe('judging', () => {
  it('shuffles submissions so the order does not reveal who submitted first', () => {
    const firstSubmitterPositions = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const state = judging(started(5, { seed }));
      const position = currentRound(state).submissions.findIndex((s) => s.playerId === 'p1');
      firstSubmitterPositions.add(position);
    }
    expect(firstSubmitterPositions.size).toBeGreaterThan(1);
  });

  it('lets the judge reveal one submission at a time', () => {
    const state = judging(started(3));
    const id = firstSubmissionId(state);
    const next = ok(state, { type: 'reveal', submissionId: id }, 'p0').state;
    expect(currentRound(next).submissions.map((s) => s.revealed)).toEqual([true, false]);
  });

  it('rejects reveals from non-judges, unknown ids, repeats and wrong phase', () => {
    const state = judging(started(3));
    const id = firstSubmissionId(state);
    expect(rejects(state, { type: 'reveal', submissionId: id }, 'p1')).toBe('NOT_JUDGE');
    expect(rejects(state, { type: 'reveal', submissionId: 'nope' }, 'p0')).toBe(
      'SUBMISSION_NOT_FOUND',
    );
    const revealed = ok(state, { type: 'reveal', submissionId: id }, 'p0').state;
    expect(rejects(revealed, { type: 'reveal', submissionId: id }, 'p0')).toBe('ALREADY_REVEALED');
    expect(rejects(started(3), { type: 'reveal', submissionId: id }, 'p0')).toBe('WRONG_PHASE');
  });

  it('only allows a pick once everything is revealed', () => {
    const state = judging(started(3));
    const id = firstSubmissionId(state);
    expect(rejects(state, { type: 'pick', submissionId: id }, 'p0')).toBe('NOT_ALL_REVEALED');
    const revealed = revealAll(state);
    expect(rejects(revealed, { type: 'pick', submissionId: id }, 'p1')).toBe('NOT_JUDGE');
    expect(rejects(revealed, { type: 'pick', submissionId: 'nope' }, 'p0')).toBe(
      'SUBMISSION_NOT_FOUND',
    );
  });

  it('scores the winner and reveals the owner in roundWon', () => {
    const revealed = revealAll(judging(started(3)));
    const submission = currentRound(revealed).submissions.find((s) => s.playerId === 'p2');
    if (!submission?.id) throw new Error('missing');
    const { state, events } = ok(revealed, { type: 'pick', submissionId: submission.id }, 'p0');
    expect(state.phase).toBe('roundResult');
    expect(state.players.map((p) => p.score)).toEqual([0, 0, 1]);
    expect(currentRound(state).winners).toEqual([{ playerId: 'p2', submissionId: submission.id }]);
    expect(events).toEqual([
      {
        type: 'roundWon',
        playerId: 'p2',
        submissionId: submission.id,
        cards: submission.cardIds.map((id) => state.cards.responses[id]),
      },
    ]);
  });
});

describe('nextRound', () => {
  it('can be sent by the host, the judge of the round, or the timer', () => {
    const state = started(4, { settings: { scoreLimit: 10 } });
    const second = ok(winRound(state), { type: 'nextRound' }, 'p0').state;
    expect(currentRound(second).judgeId).toBe('p1');
    const third = ok(winRound(second), { type: 'nextRound' }, 'p1').state;
    expect(currentRound(third)).toMatchObject({ number: 3, judgeId: 'p2' });
    const fourth = ok(winRound(third), { type: 'nextRound' }, byTimer).state;
    expect(currentRound(fourth).judgeId).toBe('p3');
  });

  it('rejects other players and the wrong phase', () => {
    const result = winRound(started(4));
    expect(rejects(result, { type: 'nextRound' }, 'p2')).toBe('NOT_HOST');
    expect(rejects(started(4), { type: 'nextRound' }, 'p0')).toBe('WRONG_PHASE');
  });

  it('rotates the judge through every seat and wraps around', () => {
    let state = started(3, { settings: { scoreLimit: 50 } });
    const judges: string[] = [];
    for (let i = 0; i < 6; i++) {
      judges.push(judgeOf(state));
      state = ok(winRound(state), { type: 'nextRound' }, 'p0').state;
    }
    expect(judges).toEqual(['p0', 'p1', 'p2', 'p0', 'p1', 'p2']);
  });

  it('refills hands, discards played cards and the prompt', () => {
    const pool = makePool();
    const result = winRound(started(3, { pool }));
    const played = currentRound(result).submissions.flatMap((s) => s.cardIds);
    const oldPrompt = currentRound(result).promptId;
    const next = ok(result, { type: 'nextRound' }, 'p0').state;
    for (const player of next.players) expect(player.hand).toHaveLength(6);
    expect(next.responseDiscard).toEqual(expect.arrayContaining(played));
    expect(next.promptDiscard).toEqual([oldPrompt]);
    expectCardsConserved(next, pool);
  });
});

describe('extra draw for multi-pick prompts', () => {
  const settings = { pickTwoDrawsOne: true } as const;

  it('follows the documented formula', () => {
    expect(extraDraw(prompt(0, 1), { ...started(3).settings, ...settings })).toBe(0);
    expect(extraDraw(prompt(0, 2), { ...started(3).settings, ...settings })).toBe(1);
    expect(extraDraw(prompt(0, 3), { ...started(3).settings, ...settings })).toBe(2);
    expect(extraDraw(prompt(0, 2), { ...started(3).settings, pickTwoDrawsOne: false })).toBe(0);
    expect(extraDraw(prompt(0, 1, 2), { ...started(3).settings, pickTwoDrawsOne: false })).toBe(2);
  });

  it('gives non-judges the extra cards before they answer', () => {
    const state = started(3, { pool: makePool({ pickOf: () => 2 }) });
    expect(handOf(state, 'p0')).toHaveLength(6);
    expect(handOf(state, 'p1')).toHaveLength(7);
    const afterSubmit = submitFor(state, 'p1');
    expect(handOf(afterSubmit, 'p1')).toHaveLength(5);
  });

  it('uses the prompt draw value when set', () => {
    const state = started(3, { pool: makePool({ drawOf: () => 2 }) });
    expect(handOf(state, 'p1')).toHaveLength(8);
  });
});

describe('response deck', () => {
  it('reshuffles the discard pile into the deck when it runs out', () => {
    const pool = makePool({ responses: 20 });
    let state = started(3, { pool, settings: { scoreLimit: 50 } });
    for (let i = 0; i < 10; i++) {
      state = ok(winRound(state), { type: 'nextRound' }, 'p0').state;
      for (const player of state.players) expect(player.hand).toHaveLength(6);
      expectCardsConserved(state, pool);
    }
  });

  it('leaves out players who cannot hold enough cards to answer', () => {
    const pool = makePool({ responses: 18, pickOf: () => 3 });
    const state = started(3, { pool, settings: { pickTwoDrawsOne: false, scoreLimit: 10 } });
    const joined = ok(submitAll(state), { type: 'playerJoined', nickname: 'Нов' }, 'late').state;
    expect(handOf(joined, 'late')).toHaveLength(0);
    const next = ok(winRound(joined), { type: 'nextRound' }, 'p0').state;
    expect(handOf(next, 'late')).toHaveLength(0);
    expect(currentRound(next).expectedPlayerIds).toEqual(['p0', 'p2']);
    expectCardsConserved(next, pool);
  });
});

describe('game over', () => {
  it('ends when a player reaches the score limit', () => {
    const state = started(3, { settings: { scoreLimit: 1 } });
    const revealed = revealAll(submitAll(state));
    const submission = currentRound(revealed).submissions.find((s) => s.playerId === 'p1');
    if (!submission?.id) throw new Error('missing');
    const { state: over, events } = ok(
      revealed,
      { type: 'pick', submissionId: submission.id },
      'p0',
    );
    expect(over.phase).toBe('gameOver');
    expect(over.gameOver).toEqual({ reason: 'scoreLimit', winnerIds: ['p1'] });
    expect(events.at(-1)).toEqual({ type: 'gameOver', reason: 'scoreLimit', winnerIds: ['p1'] });
    expect(currentRound(over).winners.map((w) => w.playerId)).toEqual(['p1']);
  });

  it('ends when the prompt deck runs out, with ties allowed', () => {
    const pool = makePool({ prompts: 2 });
    let state = started(3, { pool });
    state = ok(winRound(state, 'p1'), { type: 'nextRound' }, 'p0').state;
    state = winRound(state, 'p2');
    const { state: over, events } = ok(state, { type: 'nextRound' }, 'p0');
    expect(over.phase).toBe('gameOver');
    expect(over.gameOver).toEqual({ reason: 'promptsExhausted', winnerIds: ['p1', 'p2'] });
    expect(events).toEqual([
      { type: 'gameOver', reason: 'promptsExhausted', winnerIds: ['p1', 'p2'] },
    ]);
    expectCardsConserved(over, pool);
  });

  it('rejects round actions after the game is over', () => {
    const over = winRound(started(3, { settings: { scoreLimit: 1 } }));
    expect(rejects(over, { type: 'nextRound' }, 'p0')).toBe('WRONG_PHASE');
    expect(rejects(over, { type: 'skipRound' }, 'p0')).toBe('WRONG_PHASE');
  });
});

describe('hand size bound', () => {
  it('tops answering players up to handSize + extra instead of drawing on top of skipped rounds', () => {
    let state = started(3, { pool: makePool({ pickOf: () => 2 }) });
    expect(handOf(state, 'p2')).toHaveLength(7);
    state = ok(state, { type: 'skipRound' }, 'p0').state;
    state = ok(state, { type: 'skipRound' }, 'p0').state;
    expect(currentRound(state).judgeId).toBe('p2');
    expect(handOf(state, 'p2')).toHaveLength(7);
    state = ok(state, { type: 'skipRound' }, 'p0').state;
    expect(handOf(state, 'p2')).toHaveLength(7);
  });
});
