import {
  type CardType,
  countBlanks,
  MAX_PROMPT_BLANKS,
  normalizeCardText,
} from '@balgarshtina/protocol';
import { cardTypes } from '../db/schema';

export const MAX_DRAW = 3;

export interface CardFieldsInput {
  type: unknown;
  text: unknown;
  draw?: unknown;
}

export interface CardFields {
  type: CardType;
  text: string;
  pick: number | null;
  draw: number;
}

export type CardFieldErrors = Partial<Record<keyof CardFields, string>>;

export type CardFieldsResult =
  | { ok: true; fields: CardFields }
  | { ok: false; errors: CardFieldErrors };

function isCardType(value: unknown): value is CardType {
  return (cardTypes as readonly unknown[]).includes(value);
}

function parseDraw(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return 0;
  const draw = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(draw) && draw >= 0 && draw <= MAX_DRAW ? draw : undefined;
}

/**
 * Normalizes a card typed in the admin and derives `pick` from the blanks, so the two can never
 * disagree. A response has no blanks and no extra draw.
 */
export function prepareCardFields(input: CardFieldsInput): CardFieldsResult {
  const errors: CardFieldErrors = {};
  const type = isCardType(input.type) ? input.type : undefined;
  if (!type) errors.type = 'Изберете prompt или response';
  const text = typeof input.text === 'string' ? normalizeCardText(input.text) : '';
  if (text === '') errors.text = 'Текстът е празен';
  const blanks = countBlanks(text);
  const draw = parseDraw(input.draw);

  if (type === 'prompt') {
    if (text !== '' && (blanks < 1 || blanks > MAX_PROMPT_BLANKS)) {
      errors.text = `Въпросът трябва да има от 1 до ${MAX_PROMPT_BLANKS} празни места ___`;
    }
    if (draw === undefined) errors.draw = `draw е цяло число от 0 до ${MAX_DRAW}`;
  }
  if (type === 'response') {
    if (blanks > 0) errors.text = 'Отговорът няма празни места ___';
    if (draw !== 0) errors.draw = 'Отговорът няма draw';
  }

  if (!type || Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    fields: {
      type,
      text,
      pick: type === 'prompt' ? blanks : null,
      draw: type === 'prompt' ? (draw ?? 0) : 0,
    },
  };
}
