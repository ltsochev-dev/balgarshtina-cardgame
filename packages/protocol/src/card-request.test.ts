import { describe, expect, it } from 'vitest';
import {
  CARD_TEXT_MAX_LENGTH,
  cardRequestBodySchema,
  countBlanks,
  normalizeCardText,
} from './card-request';

describe('normalizeCardText', () => {
  it('collapses whitespace, trims and writes every blank as three underscores', () => {
    expect(normalizeCardText('  Баба ми\n\tобича  _____ и __________. ')).toBe(
      'Баба ми обича ___ и ___.',
    );
  });

  it('leaves one or two underscores alone', () => {
    expect(normalizeCardText('a_b__c')).toBe('a_b__c');
  });
});

describe('countBlanks', () => {
  it('counts runs of three or more underscores', () => {
    expect(countBlanks('___ и ____ и _')).toBe(2);
  });
});

describe('cardRequestBodySchema', () => {
  it('normalizes a prompt and defaults nsfw to false', () => {
    expect(cardRequestBodySchema.parse({ type: 'prompt', text: ' Какво крие ______? ' })).toEqual({
      type: 'prompt',
      text: 'Какво крие ___?',
      nsfw: false,
    });
  });

  it('normalizes the author name like a nickname', () => {
    const body = cardRequestBodySchema.parse({
      type: 'response',
      text: 'Баба ми на дискотека',
      authorName: '  Мария ',
    });
    expect(body.authorName).toBe('Мария');
  });

  it.each([
    { type: 'prompt', text: 'Без празно място' },
    { type: 'prompt', text: '___ ___ ___ ___' },
    { type: 'response', text: 'Отговор с ___' },
    { type: 'response', text: '   ' },
    { type: 'response', text: 'я'.repeat(CARD_TEXT_MAX_LENGTH + 1) },
    { type: 'joke', text: 'Нещо' },
    { type: 'response', text: 'Нещо', pick: 1 },
    { type: 'response', text: 'Нещо', authorName: '<script>' },
  ])('rejects %j', (body) => {
    expect(cardRequestBodySchema.safeParse(body).success).toBe(false);
  });

  it('accepts a filled honeypot, so the server can drop it quietly', () => {
    const body = cardRequestBodySchema.parse({ type: 'response', text: 'Нещо', website: 'x' });
    expect(body.website).toBe('x');
  });
});
