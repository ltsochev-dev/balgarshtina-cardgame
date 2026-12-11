import type { PlayerId, ReactionCounts } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { awardsFor } from './awards';
import { currentRound, expectViewIsSafe, ok, revealAll, started, submitAll } from './test-support';
import type { GameLog, PlayRecord, RoundRecord } from './types';
import { viewFor } from './view';

const reactions = (counts: Partial<ReactionCounts> = {}): ReactionCounts => ({
  laugh: 0,
  fire: 0,
  skull: 0,
  down: 0,
  ...counts,
});

const play = (playerId: PlayerId, counts: Partial<ReactionCounts> = {}): PlayRecord => ({
  playerId,
  cardIds: [`r-${playerId}`],
  reactions: reactions(counts),
  votes: null,
});

let roundNumber = 0;

function round(
  judgeId: PlayerId,
  winnerId: PlayerId | null,
  plays: PlayRecord[],
  swaps: PlayerId[] = [],
): RoundRecord {
  roundNumber += 1;
  return {
    number: roundNumber,
    mode: 'judge',
    judgeId,
    promptId: `p${roundNumber}`,
    plays,
    winnerIds: winnerId === null ? [] : [winnerId],
    swaps,
  };
}

const log = (...rounds: RoundRecord[]): GameLog => ({ startedAt: 0, rounds, departed: [] });

/** A round judged by `judge` among a, b and c, won by `winner`, without reactions. */
function won(judge: PlayerId, winner: PlayerId | null): RoundRecord {
  return round(
    judge,
    winner,
    ['a', 'b', 'c'].filter((id) => id !== judge).map((id) => play(id)),
  );
}

/** A voted round among a, b and c (no judge), won by every player in `winners`. */
function voted(winners: PlayerId[], plays: PlayRecord[] = ['a', 'b', 'c'].map((id) => play(id))) {
  roundNumber += 1;
  return {
    number: roundNumber,
    mode: 'vote',
    judgeId: null,
    promptId: `p${roundNumber}`,
    plays,
    winnerIds: winners,
    swaps: [],
  } satisfies RoundRecord;
}

const kinds = (gameLog: GameLog) => awardsFor(gameLog).awards.map((award) => award.kind);

describe('awardsFor', () => {
  it('gives nothing for a game without rounds', () => {
    expect(awardsFor(log())).toEqual({ awards: [], cardOfTheGame: null });
  });

  describe('Серия', () => {
    it('is the longest run of round wins', () => {
      const game = log(won('c', 'a'), won('c', 'a'), won('c', 'b'), won('c', 'a'));
      expect(awardsFor(game).awards).toEqual([{ kind: 'streak', playerIds: ['a'], count: 2 }]);
    });

    it('is not broken by rounds the player judged or rounds that were skipped', () => {
      const game = log(won('c', 'a'), won('a', 'b'), won('b', null), won('c', 'a'));
      expect(awardsFor(game).awards).toEqual([{ kind: 'streak', playerIds: ['a'], count: 2 }]);
    });

    it('needs at least two wins in a row', () => {
      expect(kinds(log(won('c', 'a'), won('c', 'b'), won('c', 'a')))).toEqual([]);
    });

    it('is shared by players with equally long runs', () => {
      const game = log(won('c', 'a'), won('c', 'a'), won('c', 'b'), won('c', 'b'));
      expect(awardsFor(game).awards).toEqual([{ kind: 'streak', playerIds: ['a', 'b'], count: 2 }]);
    });
  });

  it('counts reactions received across the game for Шегаджия, Огън and Най-освиркван', () => {
    const game = log(
      round('c', 'a', [play('a', { laugh: 2, fire: 1 }), play('b', { laugh: 1, down: 2 })]),
      round('a', 'b', [play('b', { laugh: 2 }), play('c', { fire: 1, down: 1 })]),
    );
    expect(awardsFor(game).awards).toEqual([
      { kind: 'laughs', playerIds: ['b'], count: 3 },
      { kind: 'fire', playerIds: ['a', 'c'], count: 1 },
      { kind: 'boos', playerIds: ['b'], count: 2 },
    ]);
  });

  it('counts hand swaps for Капризен', () => {
    const game = log(round('c', null, [], ['a', 'b']), round('a', null, [], ['b']));
    expect(awardsFor(game).awards).toEqual([{ kind: 'swaps', playerIds: ['b'], count: 2 }]);
  });

  describe('Строг съдия', () => {
    it('counts picks that got the least applause while another card got more', () => {
      const game = log(
        round('a', 'b', [play('b'), play('c', { laugh: 2 })]),
        round('a', 'c', [play('b', { skull: 1 }), play('c', { down: 3 })]),
        round('b', 'a', [play('a', { fire: 1 }), play('c', { fire: 1 })]),
      );
      expect(awardsFor(game).awards).toEqual([
        { kind: 'laughs', playerIds: ['c'], count: 2 },
        { kind: 'fire', playerIds: ['c', 'a'], count: 1 },
        { kind: 'boos', playerIds: ['c'], count: 3 },
        { kind: 'strictJudge', playerIds: ['a'], count: 2 },
      ]);
    });

    it('does not count a pick when every card got the same applause', () => {
      expect(kinds(log(won('a', 'b')))).toEqual([]);
    });
  });

  it('keeps at most four awards, in the order they are listed', () => {
    const game = log(
      round('c', 'a', [play('a', { laugh: 1 }), play('b', { fire: 1, down: 1 })], ['b']),
      round('c', 'a', [play('a'), play('b', { laugh: 2 })]),
    );
    expect(kinds(game)).toEqual(['streak', 'laughs', 'fire', 'boos']);
  });

  describe('in vote mode', () => {
    it('counts a voted round like a pick, a tie as a win for each winner', () => {
      const game = log(voted(['a', 'b']), voted(['a', 'b']), voted(['c']), voted(['b']));
      expect(awardsFor(game).awards).toEqual([{ kind: 'streak', playerIds: ['a', 'b'], count: 2 }]);
    });

    it('never gives Строг съдия', () => {
      const game = log(voted(['b'], [play('a', { laugh: 3 }), play('b'), play('c', { fire: 1 })]));
      expect(kinds(game)).not.toContain('strictJudge');
    });

    it('can pick the card of the game from any winner of a tie', () => {
      const game = log(voted(['a', 'b'], [play('a', { laugh: 1 }), play('b', { laugh: 2 })]));
      expect(awardsFor(game).cardOfTheGame?.playerId).toBe('b');
    });
  });

  describe('card of the game', () => {
    it('is the winning play with the most applause', () => {
      const game = log(
        round('c', 'a', [play('a', { laugh: 2 }), play('b', { laugh: 5 })]),
        round('a', 'b', [play('b', { laugh: 1, fire: 2, down: 4 }), play('c')]),
      );
      expect(awardsFor(game).cardOfTheGame).toEqual({
        roundNumber: game.rounds[1]?.number,
        promptId: game.rounds[1]?.promptId,
        playerId: 'b',
        cardIds: ['r-b'],
        reactions: reactions({ laugh: 1, fire: 2, down: 4 }),
      });
    });

    it('goes to the earlier round on a tie', () => {
      const game = log(
        round('c', 'a', [play('a', { fire: 1 })]),
        round('c', 'b', [play('b', { skull: 1 })]),
      );
      expect(awardsFor(game).cardOfTheGame?.playerId).toBe('a');
    });

    it('is missing when no winning card got applause', () => {
      const game = log(round('c', 'a', [play('a', { down: 3 }), play('b', { laugh: 3 })]));
      expect(awardsFor(game).cardOfTheGame).toBeNull();
    });
  });
});

describe('the game over view', () => {
  it('sends the awards and the card of the game, with nicknames', () => {
    const judging = revealAll(submitAll(started(4, { settings: { scoreLimit: 1 } })));
    const round = currentRound(judging);
    const winning = round.submissions.find((s) => s.playerId === 'p1');
    if (!winning?.id) throw new Error('No submission of p1');
    let state = ok(
      judging,
      { type: 'react', submissionId: winning.id, reaction: 'laugh' },
      'p2',
    ).state;
    state = ok(state, { type: 'pick', submissionId: winning.id }, 'p0').state;

    const view = viewFor(state, 'p3');
    expect(view.gameOver).toEqual({
      reason: 'scoreLimit',
      winnerIds: ['p1'],
      awards: [{ kind: 'laughs', players: [{ id: 'p1', nickname: 'Играч p1' }], count: 1 }],
      cardOfTheGame: {
        roundNumber: 1,
        prompt: state.cards.prompts[round.promptId],
        cards: winning.cardIds.map((id) => state.cards.responses[id]),
        player: { id: 'p1', nickname: 'Играч p1' },
        reactions: reactions({ laugh: 1 }),
      },
    });
    for (const viewer of ['p0', 'p1', 'p2', 'p3']) expectViewIsSafe(state, viewer);
  });

  it('names a player who left by the nickname they had', () => {
    const judging = revealAll(submitAll(started(4)));
    const winning = currentRound(judging).submissions.find((s) => s.playerId === 'p3');
    if (!winning?.id) throw new Error('No submission of p3');
    let state = ok(
      judging,
      { type: 'react', submissionId: winning.id, reaction: 'fire' },
      'p1',
    ).state;
    state = ok(state, { type: 'pick', submissionId: winning.id }, 'p0').state;
    state = ok(state, { type: 'leave' }, 'p3').state;
    state = ok(state, { type: 'leave' }, 'p2').state;

    const gameOver = viewFor(state, 'p0').gameOver;
    expect(gameOver?.reason).toBe('notEnoughPlayers');
    expect(gameOver?.awards).toEqual([
      { kind: 'fire', players: [{ id: 'p3', nickname: 'Играч p3' }], count: 1 },
    ]);
    expect(gameOver?.cardOfTheGame?.player).toEqual({ id: 'p3', nickname: 'Играч p3' });
  });
});
