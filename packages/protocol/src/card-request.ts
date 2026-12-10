import { z } from 'zod';
import { BLANK_PATTERN } from './game';
import { nicknameSchema } from './nickname';

export const CARD_TEXT_MAX_LENGTH = 150;
export const CARD_BLANK = '___';
export const MAX_PROMPT_BLANKS = 3;
export const CARD_REQUEST_BODY_LIMIT_BYTES = 4096;

export const cardTypeSchema = z.enum(['prompt', 'response']);
export type CardType = z.infer<typeof cardTypeSchema>;

export function normalizeCardText(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/gu, ' ').trim().replace(BLANK_PATTERN, CARD_BLANK);
}

export function countBlanks(text: string): number {
  return (text.match(BLANK_PATTERN) ?? []).length;
}

const cardTextSchema = z
  .string()
  .transform(normalizeCardText)
  .pipe(z.string().min(1).max(CARD_TEXT_MAX_LENGTH));

/**
 * A card a player suggests. Only Bulgarian for now: `cards.text` is the Bulgarian text, so a card
 * submitted in another language would have nothing to put there. `pick` is not sent; the server
 * counts the blanks. `website` is a honeypot: people never see the field, so only bots fill it.
 */
export const cardRequestBodySchema = z
  .strictObject({
    type: cardTypeSchema,
    text: cardTextSchema,
    nsfw: z.boolean().default(false),
    authorName: nicknameSchema.optional(),
    website: z.string().max(200).optional(),
  })
  .superRefine((body, ctx) => {
    const blanks = countBlanks(body.text);
    if (body.type === 'prompt' && (blanks < 1 || blanks > MAX_PROMPT_BLANKS)) {
      ctx.addIssue({
        code: 'custom',
        path: ['text'],
        message: `A prompt needs 1 to ${MAX_PROMPT_BLANKS} ___ blanks`,
      });
    }
    if (body.type === 'response' && blanks > 0) {
      ctx.addIssue({ code: 'custom', path: ['text'], message: 'A response has no ___ blanks' });
    }
  });
export type CardRequestBody = z.input<typeof cardRequestBodySchema>;
export type ParsedCardRequestBody = z.output<typeof cardRequestBodySchema>;

export const cardRequestResponseSchema = z.object({ ok: z.literal(true) });
export type CardRequestResponse = z.infer<typeof cardRequestResponseSchema>;
