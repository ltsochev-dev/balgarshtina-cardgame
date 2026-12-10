import { describe, expect, it } from 'vitest';
import { cardMatchKey } from './match-key';

describe('cardMatchKey', () => {
  it('ignores case, punctuation, spacing and blank length', () => {
    expect(cardMatchKey('Баба ми на  дискотека.')).toBe(cardMatchKey('баба ми на дискотека'));
    expect(cardMatchKey('Какво крие ___?')).toBe(cardMatchKey('какво крие ______'));
  });

  it('tells different words apart', () => {
    expect(cardMatchKey('Баба ми')).not.toBe(cardMatchKey('Дядо ми'));
  });

  it('keeps the blank, so a prompt differs from the same words without one', () => {
    expect(cardMatchKey('Какво крие ___')).not.toBe(cardMatchKey('Какво крие'));
  });
});
