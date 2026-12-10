import { describe, expect, it } from 'vitest';
import { toggleCard } from './selection';

describe('toggleCard', () => {
  it('selects and deselects', () => {
    expect(toggleCard([], 'a', 1)).toEqual(['a']);
    expect(toggleCard(['a'], 'a', 1)).toEqual([]);
  });

  it('replaces the only card when one is picked', () => {
    expect(toggleCard(['a'], 'b', 1)).toEqual(['b']);
  });

  it('keeps the order of a multi-card pick and drops the oldest when full', () => {
    expect(toggleCard(['a'], 'b', 2)).toEqual(['a', 'b']);
    expect(toggleCard(['a', 'b'], 'c', 2)).toEqual(['b', 'c']);
    expect(toggleCard(['a', 'b'], 'a', 2)).toEqual(['b']);
  });
});
