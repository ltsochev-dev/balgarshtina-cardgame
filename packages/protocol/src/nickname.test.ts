import { describe, expect, it } from 'vitest';
import { NICKNAME_MAX_LENGTH, nicknameSchema } from './nickname';

describe('nicknameSchema', () => {
  it.each([
    ['Иван', 'Иван'],
    ['  Бай Ганьо  ', 'Бай Ганьо'],
    ['Жоро   88', 'Жоро 88'],
    ["O'Neil-Jr.", "O'Neil-Jr."],
    ['Ели?!', 'Ели?!'],
    ['Йордан', 'Йордан'],
    ['Zoë', 'Zoë'],
  ])('accepts %j as %j', (input, expected) => {
    expect(nicknameSchema.parse(input)).toBe(expected);
  });

  it('normalizes to NFC so decomposed Й equals composed Й', () => {
    expect(nicknameSchema.parse('Й'.normalize('NFD'))).toBe('Й');
  });

  it('accepts exactly the maximum length', () => {
    expect(nicknameSchema.safeParse('я'.repeat(NICKNAME_MAX_LENGTH)).success).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', '   \t '],
    ['too long', 'я'.repeat(NICKNAME_MAX_LENGTH + 1)],
    ['punctuation only', '...'],
    ['control character', 'Иван\u0000'],
    ['zero width space', 'Ива​н'],
    ['emoji', 'Иван 🍺'],
    ['html', '<b>Иван</b>'],
  ])('rejects %s', (_label, input) => {
    expect(nicknameSchema.safeParse(input).success).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(nicknameSchema.safeParse(42).success).toBe(false);
  });
});
