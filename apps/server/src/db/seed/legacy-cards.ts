import { BLANK_PATTERN } from '@balgarshtina/protocol';
import { z } from 'zod';
import type { SeedCard } from './seed-pack';

const legacyCardSchema = z.object({
  id: z.string().min(1),
  value: z.string().trim().min(1),
  nsfw: z.boolean().optional(),
});

const legacyCardsSchema = z.object({
  questionCards: z.array(legacyCardSchema.extend({ words: z.number().int().min(1).max(3) })),
  playerCards: z.array(legacyCardSchema),
});

export type LegacyCards = z.input<typeof legacyCardsSchema>;

const BLANK = '___';

function countBlanks(text: string): number {
  return (text.match(BLANK_PATTERN) ?? []).length;
}

/** Turns a question with no blank into a fill-in prompt by putting the blank after it. */
function promptText(value: string, pick: number): string {
  const text = value.replace(BLANK_PATTERN, BLANK);
  return countBlanks(text) === 0 && pick === 1 ? `${text} ${BLANK}` : text;
}

/** Converts the cards-server card list (`QuestionCards`/`PlayerCards`) into seed cards. */
export function convertLegacyCards(input: unknown): SeedCard[] {
  const legacy = legacyCardsSchema.parse(input);
  const prompts = legacy.questionCards.map((card): SeedCard => {
    const text = promptText(card.value, card.words);
    if (countBlanks(text) !== card.words) {
      throw new Error(
        `Question ${card.id} has ${countBlanks(text)} blanks but words=${card.words}`,
      );
    }
    return { type: 'prompt', text, pick: card.words, draw: 0, nsfw: card.nsfw ?? false };
  });
  const responses = legacy.playerCards.map(
    (card): SeedCard => ({ type: 'response', text: card.value, nsfw: card.nsfw ?? false }),
  );
  return [...prompts, ...responses];
}
