import { describe, expect, it } from 'vitest';
import {
  type CardStatsSource,
  cardStatsHandler,
  DEFAULT_CARD_STATS_QUERY,
  type PromptCardCounts,
  parseCardStatsQuery,
  promptCardStats,
  type ResponseCardCounts,
  rankBy,
  responseCardStats,
} from './card-stats';

const base = { packId: 1, packName: 'Основно', text: 'Карта', active: true };

function response(cardId: number, plays: number, wins: number): ResponseCardCounts {
  return { ...base, cardId, plays, wins };
}

function prompt(cardId: number, rounds: number, skipped: number, submissions: number) {
  return { ...base, cardId, pick: 1, rounds, skipped, submissions } satisfies PromptCardCounts;
}

class FakeStats implements CardStatsSource {
  readonly filters: unknown[] = [];
  constructor(
    private readonly responses: ResponseCardCounts[],
    private readonly prompts: PromptCardCounts[] = [],
  ) {}
  async packs() {
    return [{ value: 1, label: 'Основно (base)' }];
  }
  async responseCounts(filter: unknown) {
    this.filters.push(filter);
    return this.responses;
  }
  async promptCounts(filter: unknown) {
    this.filters.push(filter);
    return this.prompts;
  }
}

describe('card stats', () => {
  it('computes the win rate, with none for a card never played', () => {
    expect(responseCardStats(response(1, 4, 1)).winRate).toBe(0.25);
    expect(responseCardStats(response(2, 0, 0)).winRate).toBeNull();
  });

  it('computes the skip rate and average submissions of judged rounds', () => {
    expect(promptCardStats(prompt(1, 4, 1, 9))).toMatchObject({
      skipRate: 0.25,
      averageSubmissions: 3,
    });
    expect(promptCardStats(prompt(2, 2, 2, 0))).toMatchObject({
      skipRate: 1,
      averageSubmissions: null,
    });
    expect(promptCardStats(prompt(3, 0, 0, 0))).toMatchObject({
      skipRate: null,
      averageSubmissions: null,
    });
  });

  it('sorts either way with empty values last and ties by card id', () => {
    const rows = [
      responseCardStats(response(3, 0, 0)),
      responseCardStats(response(2, 2, 1)),
      responseCardStats(response(1, 4, 2)),
      responseCardStats(response(4, 1, 1)),
    ];
    expect(rankBy(rows, 'winRate', 'desc').map((r) => r.cardId)).toEqual([4, 1, 2, 3]);
    expect(rankBy(rows, 'winRate', 'asc').map((r) => r.cardId)).toEqual([1, 2, 4, 3]);
    expect(rankBy(rows, 'plays', 'asc').map((r) => r.cardId)).toEqual([3, 4, 2, 1]);
  });

  it('parses the page query, falling back field by field or to the defaults', () => {
    expect(parseCardStatsQuery(undefined)).toEqual(DEFAULT_CARD_STATS_QUERY);
    expect(parseCardStatsQuery({ type: 'response', minPlays: 0 })).toMatchObject({
      packId: null,
      locale: null,
    });
    expect(
      parseCardStatsQuery({
        type: 'prompt',
        packId: '3',
        locale: 'xx',
        minPlays: '2',
        sortBy: 'winRate',
        direction: 'asc',
      }),
    ).toEqual({
      type: 'prompt',
      packId: 3,
      locale: null,
      minPlays: 2,
      sortBy: 'rounds',
      direction: 'asc',
    });
  });

  it('answers the page with filtered, ranked rows of the asked type', async () => {
    const source = new FakeStats(
      [response(1, 10, 0), response(2, 1, 1), response(3, 5, 4)],
      [prompt(7, 3, 0, 6), prompt(8, 1, 1, 0)],
    );
    const handle = cardStatsHandler(source);

    const responses = await handle({
      method: 'post',
      payload: { type: 'response', packId: 1, minPlays: 2, sortBy: 'winRate', direction: 'desc' },
    });
    expect(responses.type).toBe('response');
    expect(responses.rows.map((row) => row.cardId)).toEqual([3, 1]);
    expect(responses.packs).toEqual([{ value: 1, label: 'Основно (base)' }]);
    expect(source.filters.at(-1)).toMatchObject({ packId: 1, locale: null });

    const prompts = await handle({
      method: 'post',
      payload: { type: 'prompt', sortBy: 'skipRate', direction: 'desc' },
    });
    expect(prompts.rows.map((row) => row.cardId)).toEqual([8, 7]);

    const initial = await handle({ method: 'get' });
    expect(initial.query).toEqual(DEFAULT_CARD_STATS_QUERY);
  });
});
