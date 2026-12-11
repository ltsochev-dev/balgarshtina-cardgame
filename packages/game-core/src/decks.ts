import type { CardId, CardPool, PromptCard, ResponseCard, Settings } from '@balgarshtina/protocol';
import { createRng, shuffle } from './rng';
import type { GameState, PlayerState } from './types';

export function shuffleSeeded<T>(game: GameState, items: readonly T[]): T[] {
  const rng = createRng(game.rng);
  const shuffled = shuffle(items, rng);
  game.rng = rng.state;
  return shuffled;
}

export function pickSeeded<T>(game: GameState, items: readonly T[]): T | undefined {
  const rng = createRng(game.rng);
  const picked = items[rng.int(items.length)];
  game.rng = rng.state;
  return picked;
}

export function hasEnoughCards(pool: CardPool, playerCount: number, settings: Settings): boolean {
  return pool.prompts.length > 0 && pool.responses.length >= playerCount * settings.handSize;
}

export function loadDecks(game: GameState, pool: CardPool): void {
  game.cards = {
    prompts: Object.fromEntries(pool.prompts.map((card) => [card.id, card])),
    responses: Object.fromEntries(pool.responses.map((card) => [card.id, card])),
  };
  const seen = new Set(game.seenPromptIds);
  const promptIds = pool.prompts.map((card) => card.id);
  const unseen = promptIds.filter((id) => !seen.has(id));
  const alreadySeen = promptIds.filter((id) => seen.has(id));
  game.promptDeck = [...shuffleSeeded(game, unseen), ...shuffleSeeded(game, alreadySeen)];
  game.promptDiscard = [];
  game.responseDeck = shuffleSeeded(
    game,
    pool.responses.map((card) => card.id),
  );
  game.responseDiscard = [];
  game.retiredResponseIds = [];
}

function drawResponse(game: GameState): CardId | undefined {
  if (game.responseDeck.length === 0 && game.responseDiscard.length > 0) {
    game.responseDeck = shuffleSeeded(game, game.responseDiscard);
    game.responseDiscard = [];
  }
  return game.responseDeck.shift();
}

export function drawCards(game: GameState, player: PlayerState, count: number): void {
  for (let i = 0; i < count; i++) {
    const card = drawResponse(game);
    if (card === undefined) return;
    player.hand.push(card);
  }
}

export function dealHands(game: GameState): void {
  for (const player of game.players) {
    drawCards(game, player, game.settings.handSize - player.hand.length);
  }
}

export function extraDraw(prompt: PromptCard, settings: Settings): number {
  if (prompt.draw > 0) return prompt.draw;
  return settings.pickTwoDrawsOne && prompt.pick >= 2 ? prompt.pick - 1 : 0;
}

export function discardResponses(game: GameState, cardIds: readonly CardId[]): void {
  const retired = new Set(game.retiredResponseIds);
  game.responseDiscard.push(...cardIds.filter((id) => !retired.has(id)));
  game.retiredResponseIds = game.retiredResponseIds.filter((id) => !cardIds.includes(id));
}

function insertSeeded(game: GameState, deck: CardId[], cardIds: readonly CardId[]): CardId[] {
  const rng = createRng(game.rng);
  const result = [...deck];
  for (const id of cardIds) result.splice(rng.int(result.length + 1), 0, id);
  game.rng = rng.state;
  return result;
}

/**
 * Brings a running game in line with an updated pool. Edited text shows at once; new cards are
 * slipped into the draw piles at seeded positions; removed cards leave the piles. Cards in a hand
 * or on the table stay until they are played out, and the round's prompt keeps its old version
 * if its number of blanks changed, so the cards already played still fit.
 */
export function refreshDecks(game: GameState, pool: CardPool): void {
  const old = game.cards;
  const prompts: Record<CardId, PromptCard> = Object.fromEntries(
    pool.prompts.map((card) => [card.id, card]),
  );
  const responses: Record<CardId, ResponseCard> = Object.fromEntries(
    pool.responses.map((card) => [card.id, card]),
  );

  const poolPromptIds = new Set(pool.prompts.map((card) => card.id));
  const poolResponseIds = new Set(pool.responses.map((card) => card.id));
  const promptsInPool = (id: CardId) => poolPromptIds.has(id);
  const responsesInPool = (id: CardId) => poolResponseIds.has(id);

  const roundPromptId = game.round?.promptId;
  if (roundPromptId !== undefined) {
    const before = old.prompts[roundPromptId];
    const after = prompts[roundPromptId];
    if (before && after?.pick !== before.pick) prompts[roundPromptId] = before;
  }

  const responsesInPlay = [
    ...game.players.flatMap((player) => player.hand),
    ...(game.round?.submissions.flatMap((submission) => submission.cardIds) ?? []),
  ];
  const retired = responsesInPlay.filter((id) => !poolResponseIds.has(id));
  for (const id of retired) {
    const card = old.responses[id];
    if (card) responses[id] = card;
  }

  const promptsInGame = new Set([
    ...game.promptDeck,
    ...game.promptDiscard,
    ...(roundPromptId === undefined ? [] : [roundPromptId]),
  ]);
  const responsesInGame = new Set([
    ...game.responseDeck,
    ...game.responseDiscard,
    ...responsesInPlay,
  ]);
  const addedPrompts = [...poolPromptIds].filter((id) => !promptsInGame.has(id));
  const addedResponses = [...poolResponseIds].filter((id) => !responsesInGame.has(id));

  game.cards = { prompts, responses };
  game.retiredResponseIds = retired;
  game.promptDeck = insertSeeded(game, game.promptDeck.filter(promptsInPool), addedPrompts);
  game.promptDiscard = game.promptDiscard.filter(promptsInPool);
  game.responseDeck = insertSeeded(game, game.responseDeck.filter(responsesInPool), addedResponses);
  game.responseDiscard = game.responseDiscard.filter(responsesInPool);
}
