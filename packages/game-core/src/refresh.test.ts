import type { CardPool } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { byAdmin, byTimer } from './actor';
import {
  allPromptIds,
  allResponseIds,
  currentRound,
  expectCardsConserved,
  expectViewIsSafe,
  handOf,
  lobby,
  makePool,
  ok,
  prompt,
  rejects,
  response,
  started,
  submitAll,
  submitFor,
  winRound,
} from './test-support';
import type { GameState } from './types';

const pool = makePool();

function refresh(state: GameState, next: CardPool): GameState {
  return ok(state, { type: 'refreshCards', pool: next }, byAdmin).state;
}

function without(base: CardPool, ids: string[]): CardPool {
  return {
    prompts: base.prompts.filter((card) => !ids.includes(card.id)),
    responses: base.responses.filter((card) => !ids.includes(card.id)),
  };
}

describe('refreshCards', () => {
  it('is sent by the server on an admin action only', () => {
    const state = started(3);
    expect(rejects(state, { type: 'refreshCards', pool }, 'p0')).toBe('NOT_ALLOWED');
    expect(rejects(state, { type: 'refreshCards', pool }, byTimer)).toBe('NOT_ALLOWED');
  });

  it('changes nothing in the lobby', () => {
    const state = lobby(3);
    expect(refresh(state, pool)).toEqual(state);
  });

  it('keeps an unchanged game unchanged', () => {
    const state = started(3);
    expect(refresh(state, pool)).toEqual(state);
  });

  it('shows edited text at once', () => {
    const state = started(3);
    const handCard = handOf(state, 'p1')[0] as string;
    const edited: CardPool = {
      prompts: pool.prompts,
      responses: pool.responses.map((card) =>
        card.id === handCard ? { ...card, text: 'Нов текст' } : card,
      ),
    };
    const next = refresh(state, edited);
    expect(next.cards.responses[handCard]?.text).toBe('Нов текст');
    expect(handOf(next, 'p1')).toEqual(handOf(state, 'p1'));
  });

  it('shuffles new cards into the draw piles', () => {
    const state = started(3);
    const added: CardPool = {
      prompts: [...pool.prompts, prompt(900)],
      responses: [...pool.responses, response(900), response(901)],
    };
    const next = refresh(state, added);
    expect(next.promptDeck).toContain('p900');
    expect(next.responseDeck).toEqual(expect.arrayContaining(['r900', 'r901']));
    expect(next.cards.responses.r900).toEqual(response(900));
    expectCardsConserved(next, added);
  });

  it('takes removed cards out of the draw piles', () => {
    const state = started(3);
    const gone = [state.promptDeck[0] as string, state.responseDeck[0] as string];
    const next = refresh(state, without(pool, gone));
    expect(allPromptIds(next)).not.toContain(gone[0]);
    expect(allResponseIds(next)).not.toContain(gone[1]);
    expect(next.cards.prompts[gone[0] as string]).toBeUndefined();
    expectCardsConserved(next, without(pool, gone));
  });

  it('lets a removed card in a hand be played out, then never deals it again', () => {
    let state = started(3);
    const round = currentRound(state);
    const player = round.judgeId === 'p1' ? 'p2' : 'p1';
    const removed = handOf(state, player)[0] as string;
    state = refresh(state, without(pool, [removed]));
    expect(handOf(state, player)).toContain(removed);
    expect(state.cards.responses[removed]).toEqual(response(Number(removed.slice(1))));
    expectViewIsSafe(state, player);

    state = submitFor(state, player);
    state = winRound(state);
    state = ok(state, { type: 'nextRound' }, currentRound(state).judgeId).state;
    expect(allResponseIds(state)).not.toContain(removed);
    expect(state.retiredResponseIds).toEqual([]);
  });

  it('brings back a removed card that is added again', () => {
    let state = started(3);
    const removed = state.responseDeck[0] as string;
    state = refresh(state, without(pool, [removed]));
    state = refresh(state, pool);
    expect(state.responseDeck).toContain(removed);
    expectCardsConserved(state, pool);
  });

  it("keeps the round's prompt when its number of blanks changes", () => {
    const state = started(3);
    const promptId = currentRound(state).promptId;
    const repicked: CardPool = {
      prompts: pool.prompts.map((card) =>
        card.id === promptId ? { ...card, text: '___ и ___', pick: 2 } : card,
      ),
      responses: pool.responses,
    };
    const next = refresh(state, repicked);
    expect(next.cards.prompts[promptId]?.pick).toBe(1);
    expect(submitAll(next).phase).toBe('judging');
  });

  it("keeps the round's prompt when it is removed", () => {
    const state = started(3);
    const promptId = currentRound(state).promptId;
    const next = refresh(state, without(pool, [promptId]));
    expect(next.cards.prompts[promptId]).toBeDefined();
    expect(submitAll(next).phase).toBe('judging');
  });
});
