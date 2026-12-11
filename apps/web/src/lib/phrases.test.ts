import { QUICK_PHRASES } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import {
  bubblePosition,
  PHRASE_TEXT,
  type PhraseBubble,
  phraseCooldownLeft,
  visibleBubbles,
} from './phrases';

describe('PHRASE_TEXT', () => {
  it('has distinct Bulgarian text for every phrase id', () => {
    const texts = QUICK_PHRASES.map((id) => PHRASE_TEXT[id]);
    expect(texts.every((text) => text.length > 0)).toBe(true);
    expect(new Set(texts).size).toBe(QUICK_PHRASES.length);
  });
});

describe('visibleBubbles', () => {
  const bubbles: PhraseBubble[] = [
    { playerId: 'p1', phraseId: 'wow', key: 1 },
    { playerId: 'p2', phraseId: 'again', key: 2 },
  ];

  it('shows every bubble when not muted', () => {
    expect(visibleBubbles(bubbles, { muted: false, myId: 'p1' })).toEqual(bubbles);
  });

  it('keeps only your own bubble when muted', () => {
    expect(visibleBubbles(bubbles, { muted: true, myId: 'p1' })).toEqual([bubbles[0]]);
    expect(visibleBubbles(bubbles, { muted: true, myId: null })).toEqual([]);
  });
});

describe('phraseCooldownLeft', () => {
  it('counts down from the last phrase sent', () => {
    expect(phraseCooldownLeft(null, 5000, 3000)).toBe(0);
    expect(phraseCooldownLeft(5000, 6000, 3000)).toBe(2000);
    expect(phraseCooldownLeft(5000, 9000, 3000)).toBe(0);
  });
});

describe('bubblePosition', () => {
  const avatar = (left: number, top: number) => ({ left, top, width: 40, height: 40 });

  it('puts the bubble below the avatar on narrow screens, kept off the edges', () => {
    const phone = { width: 390, height: 800 };
    expect(bubblePosition(avatar(100, 10), phone)).toEqual({ side: 'below', x: 120, y: 58 });
    expect(bubblePosition(avatar(0, 10), phone).x).toBe(88);
    expect(bubblePosition(avatar(360, 10), phone).x).toBe(302);
  });

  it('puts the bubble beside the avatar, facing the middle, on wide screens', () => {
    const wide = { width: 1440, height: 900 };
    expect(bubblePosition(avatar(20, 100), wide)).toEqual({ side: 'right', x: 68, y: 120 });
    expect(bubblePosition(avatar(1300, 100), wide)).toEqual({ side: 'left', x: 1292, y: 120 });
  });
});
