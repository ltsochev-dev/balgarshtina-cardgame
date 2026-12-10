import { describe, expect, it } from 'vitest';
import {
  arrivalOrder,
  firstVisibleBox,
  flyOffset,
  MAX_TABLE_TILT,
  STACK_SHIFT,
  stackPose,
  tableTilt,
} from './card-motion';

describe('tableTilt', () => {
  it('gives the same card the same tilt every time', () => {
    expect(tableTilt('r42')).toBe(tableTilt('r42'));
  });

  it('stays within the limit and varies between cards', () => {
    const tilts = Array.from({ length: 50 }, (_, index) => tableTilt(`card-${index}`));
    for (const tilt of tilts) expect(Math.abs(tilt)).toBeLessThanOrEqual(MAX_TABLE_TILT);
    expect(new Set(tilts).size).toBeGreaterThan(20);
    expect(tilts.some((tilt) => tilt < 0)).toBe(true);
    expect(tilts.some((tilt) => tilt > 0)).toBe(true);
  });

  it('takes a custom limit', () => {
    expect(Math.abs(tableTilt('abc', 2))).toBeLessThanOrEqual(2);
  });
});

describe('firstVisibleBox', () => {
  const viewport = { width: 400, height: 800 };
  const hidden = { left: 0, top: 0, width: 0, height: 0 };
  const shown = { left: 20, top: 60, width: 36, height: 36 };

  it('skips boxes of hidden elements', () => {
    expect(firstVisibleBox([hidden, shown], viewport)).toBe(shown);
  });

  it('skips boxes scrolled off screen', () => {
    const offRight = { left: 420, top: 60, width: 36, height: 36 };
    expect(firstVisibleBox([offRight], viewport)).toBeNull();
    expect(firstVisibleBox([{ ...shown, top: -40 }], viewport)).toBeNull();
  });

  it('accepts a box partly on screen', () => {
    const partly = { left: 380, top: 60, width: 36, height: 36 };
    expect(firstVisibleBox([partly], viewport)).toBe(partly);
  });
});

describe('flyOffset', () => {
  it('moves the card centre onto the source centre and shrinks it to the source', () => {
    const avatar = { left: 10, top: 10, width: 40, height: 40 };
    const pile = { left: 200, top: 300, width: 80, height: 110 };
    expect(flyOffset(avatar, pile)).toEqual({ x: 30 - 240, y: 30 - 355, scale: 0.5 });
  });

  it('never grows the card and never shrinks it to nothing', () => {
    const pile = { left: 0, top: 0, width: 80, height: 110 };
    expect(flyOffset({ left: 0, top: 0, width: 200, height: 200 }, pile).scale).toBe(1);
    expect(flyOffset({ left: 0, top: 0, width: 2, height: 2 }, pile).scale).toBe(0.2);
  });
});

describe('arrivalOrder', () => {
  it('appends newcomers after the ones already there', () => {
    expect(arrivalOrder(['b', 'a'], ['a', 'b', 'c'])).toEqual(['b', 'a', 'c']);
  });

  it('drops ids that are gone', () => {
    expect(arrivalOrder(['a', 'b'], ['b'])).toEqual(['b']);
  });

  it('starts from the current order', () => {
    expect(arrivalOrder([], ['x', 'y'])).toEqual(['x', 'y']);
  });
});

describe('stackPose', () => {
  it('keeps the first card in place', () => {
    expect(stackPose(0, true)).toEqual({ x: 0, y: '0%', rotate: 0 });
  });

  it('fans later cards further down once revealed', () => {
    expect(stackPose(1, true).y).toBe(`${STACK_SHIFT * 100}%`);
    expect(Number.parseFloat(stackPose(1, false).y)).toBeLessThan(STACK_SHIFT * 100);
  });
});
