import { CARD_TEXT_MAX_LENGTH } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { checkCardText, insertBlank } from './card-suggestion';

describe('checkCardText', () => {
  it('normalizes a valid prompt', () => {
    expect(checkCardText('prompt', '  Какво крие  _____? ')).toEqual({
      ok: true,
      text: 'Какво крие ___?',
    });
  });

  it.each([
    ['prompt', '   ', 'Напиши текста на картата.'],
    ['prompt', 'Без празно място', 'Черната карта има нужда от празно място: ___'],
    ['prompt', '___ ___ ___ ___', 'Най-много 3 празни места.'],
    ['response', 'Отговор с ___', 'Бялата карта е отговор и няма празни места.'],
    ['response', 'я'.repeat(CARD_TEXT_MAX_LENGTH + 1), `Най-много ${CARD_TEXT_MAX_LENGTH} знака.`],
  ] as const)('%s %j: %s', (type, text, error) => {
    expect(checkCardText(type, text)).toEqual({ ok: false, error });
  });
});

describe('insertBlank', () => {
  it('adds spaces between the blank and touching words', () => {
    expect(insertBlank('Бабадядо', 4, 4)).toEqual({ text: 'Баба ___ дядо', caret: 9 });
  });

  it('adds no extra spaces at the edges or before punctuation', () => {
    expect(insertBlank('', 0, 0)).toEqual({ text: '___', caret: 3 });
    expect(insertBlank('Какво крие ?', 11, 11)).toEqual({ text: 'Какво крие ___?', caret: 14 });
  });

  it('replaces the selected words', () => {
    expect(insertBlank('Обичам бира.', 7, 11)).toEqual({ text: 'Обичам ___.', caret: 10 });
  });
});
