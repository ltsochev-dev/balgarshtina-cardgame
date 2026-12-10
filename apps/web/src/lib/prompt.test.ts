import { describe, expect, it } from 'vitest';
import { fillText, promptParts } from './prompt';

describe('promptParts', () => {
  it('splits a prompt around its blanks', () => {
    expect(promptParts('Баба ___ и ____.')).toEqual([
      { kind: 'text', key: 't0', text: 'Баба ' },
      { kind: 'blank', key: 'b0', index: 0 },
      { kind: 'text', key: 't8', text: ' и ' },
      { kind: 'blank', key: 'b1', index: 1 },
      { kind: 'text', key: 't15', text: '.' },
    ]);
  });

  it('handles a blank at the end', () => {
    expect(promptParts('Какво ме възбужда? ___').map((part) => part.kind)).toEqual([
      'text',
      'blank',
    ]);
  });
});

describe('fillText', () => {
  it('lowercases a response in the middle of a sentence and drops its period', () => {
    expect(fillText('Баба ми на дискотека.', 'Бави се заради ', '.')).toBe('баба ми на дискотека');
  });

  it('keeps the capital after a question or at the start', () => {
    expect(fillText('Палачинка с шоколад.', 'Какво ме възбужда? ', '')).toBe(
      'Палачинка с шоколад.',
    );
    expect(fillText('Ракия', '', ' за закуска.')).toBe('Ракия');
  });

  it('keeps acronyms as they are', () => {
    expect(fillText('НАТО на сватба', 'Виновен е ', '.')).toBe('НАТО на сватба');
  });
});
