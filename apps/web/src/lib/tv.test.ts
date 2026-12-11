import { DEFAULT_SETTINGS, type PlayerSummary, type PlayerView } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { stageScale, tvCardTier, tvHeading } from './tv';
import { watcherView } from './watch';

function player(id: string, nickname: string, extra: Partial<PlayerSummary> = {}): PlayerSummary {
  return {
    id,
    nickname,
    score: 0,
    online: true,
    isHost: false,
    isJudge: false,
    inRound: true,
    hasSubmitted: false,
    hasVoted: false,
    swappedThisRound: false,
    handCount: 6,
    ...extra,
  };
}

const prompt = { id: 'q1', text: 'Най-хубавото на лятото: ___.', pick: 1, draw: 0 };
const noReactions = { counts: { laugh: 0, fire: 0, skull: 0, down: 0 }, mine: [] };

function table(overrides: Partial<PlayerView> & Pick<PlayerView, 'phase'>): PlayerView {
  return watcherView({
    settings: DEFAULT_SETTINGS,
    players: [
      player('p1', 'Иван', { isJudge: true, inRound: false }),
      player('p2', 'Мария', { hasSubmitted: true }),
      player('p3', 'Петър'),
    ],
    round: {
      number: 2,
      judgeId: 'p1',
      prompt,
      submittedCount: 1,
      submissions: [],
      winners: [],
      voterIds: [],
    },
    gameOver: null,
    ...overrides,
  });
}

describe('stageScale', () => {
  it('fits the 1280×720 stage inside the screen', () => {
    expect(stageScale({ width: 1920, height: 1080 })).toBe(1.5);
    expect(stageScale({ width: 1440, height: 900 })).toBe(1.125);
    expect(stageScale({ width: 1280, height: 1024 })).toBe(1);
    expect(stageScale({ width: 0, height: 0 })).toBe(1);
  });
});

describe('tvCardTier', () => {
  it('shrinks the cards as the table grows', () => {
    expect([1, 5, 6, 8, 9, 19].map(tvCardTier)).toEqual([
      'large',
      'large',
      'medium',
      'medium',
      'small',
      'small',
    ]);
  });
});

describe('tvHeading', () => {
  it('counts the cards played and names who we wait for', () => {
    expect(tvHeading(table({ phase: 'submitting' }))).toEqual({
      title: 'Изиграха 1 от 2',
      subtitle: 'Чакаме: Петър',
    });
  });

  it('follows the judge flipping and then picking', () => {
    const submissions = [
      { id: 's1', revealed: true, cards: [{ id: 'r1', text: 'Ракия' }], reactions: noReactions },
      { id: 's2', revealed: false, reactions: noReactions },
    ];
    const flipping = table({ phase: 'judging' });
    if (flipping.round) flipping.round.submissions = submissions;
    expect(tvHeading(flipping)).toEqual({
      title: 'Иван обръща картите',
      subtitle: 'Обърнати 1 от 2',
    });
    const picking = table({ phase: 'judging' });
    if (picking.round)
      picking.round.submissions = submissions.map((s) => ({ ...s, revealed: true }));
    expect(tvHeading(picking).title).toBe('Иван избира победител');
  });

  it('shows the vote progress without naming anyone as "you"', () => {
    const view = table({
      phase: 'voting',
      players: [
        player('p1', 'Иван', { hasSubmitted: true, hasVoted: true }),
        player('p2', 'Мария', { hasSubmitted: true }),
      ],
    });
    if (view.round) view.round.voterIds = ['p1', 'p2'];
    expect(tvHeading(view)).toEqual({
      title: 'Всички гласуват за най-смешната',
      subtitle: 'Гласуваха 1 от 2 · Чакаме: Мария',
    });
  });

  it('names the round winners, a tie included', () => {
    const won = table({ phase: 'roundResult' });
    if (won.round) won.round.winners = [{ playerId: 'p2', submissionId: 's1' }];
    expect(tvHeading(won).title).toBe('Мария печели рунда!');
    const tie = table({ phase: 'roundResult' });
    if (tie.round) {
      tie.round.winners = [
        { playerId: 'p2', submissionId: 's1' },
        { playerId: 'p3', submissionId: 's2' },
      ];
    }
    expect(tvHeading(tie).title).toBe('Равенство! Мария и Петър печелят по точка');
  });
});
