import { readFileSync } from 'node:fs';
import { promptCardSchema } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { convertLegacyCards, type LegacyCards } from './legacy-cards';

function legacy(questions: LegacyCards['questionCards'], players: LegacyCards['playerCards'] = []) {
  return { questionCards: questions, playerCards: players };
}

describe('convertLegacyCards', () => {
  it('puts a blank after a question that has none', () => {
    const [card] = convertLegacyCards(
      legacy([{ id: '1', value: 'Какво ме поддържа във форма?', words: 1 }]),
    );
    expect(card).toEqual({
      type: 'prompt',
      text: 'Какво ме поддържа във форма? ___',
      pick: 1,
      draw: 0,
      nsfw: false,
    });
  });

  it('shortens long blanks to three underscores and keeps the rest of the text', () => {
    const [card] = convertLegacyCards(
      legacy([{ id: '1', value: 'Всяка добра приказка започва с ________.', words: 1 }]),
    );
    expect(card).toMatchObject({ text: 'Всяка добра приказка започва с ___.', pick: 1 });
  });

  it('rejects a question whose blanks do not match words', () => {
    expect(() =>
      convertLegacyCards(legacy([{ id: '7', value: 'Само ___ и нищо друго?', words: 2 }])),
    ).toThrow('Question 7');
  });

  it('keeps response text as written and carries the nsfw flag', () => {
    const cards = convertLegacyCards(
      legacy([], [{ id: '2', value: 'Секси пилот в Кокпит.', nsfw: true }]),
    );
    expect(cards).toEqual([{ type: 'response', text: 'Секси пилот в Кокпит.', nsfw: true }]);
  });

  it('converts the committed card list into valid cards', () => {
    const file = JSON.parse(readFileSync(new URL('./legacy-cards.json', import.meta.url), 'utf8'));
    const cards = convertLegacyCards(file);
    const prompts = cards.filter((card) => card.type === 'prompt');

    expect(prompts).toHaveLength(30);
    expect(cards.filter((card) => card.type === 'response')).toHaveLength(106);
    expect(cards.filter((card) => card.nsfw)).toHaveLength(4);
    for (const [n, prompt] of prompts.entries()) {
      expect(promptCardSchema.safeParse({ ...prompt, id: `p${n}` }).success).toBe(true);
    }
  });
});
