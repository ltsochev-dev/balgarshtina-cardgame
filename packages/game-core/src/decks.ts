import type { CardId, CardPool, PromptCard, Settings } from '@balgarshtina/protocol';
import { createRng, shuffle } from './rng';
import type { GameState, PlayerState } from './types';

export function shuffleSeeded<T>(game: GameState, items: readonly T[]): T[] {
  const rng = createRng(game.rng);
  const shuffled = shuffle(items, rng);
  game.rng = rng.state;
  return shuffled;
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
  game.responseDiscard.push(...cardIds);
}
