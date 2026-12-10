import { describe, expect, it } from 'vitest';
import { fanLayout } from './hand-layout';

const base = { containerWidth: 1000, cardWidth: 180, pivotDepth: 288, maxStep: 140 };

describe('fanLayout', () => {
  it('centres an odd hand with the middle card upright', () => {
    const slots = fanLayout({ ...base, count: 5, selected: [] });
    expect(slots[2]).toMatchObject({ left: 500 - 90, rotate: 0, y: 0 });
    expect(slots[0]?.rotate).toBeLessThan(0);
    expect(slots[4]?.rotate).toBeGreaterThan(0);
  });

  it.each([6, 12])(
    'keeps a hand of %i inside a phone screen, rotated corners included',
    (count) => {
      const card = { width: 128, pivotDepth: 234 };
      const slots = fanLayout({
        count,
        containerWidth: 390,
        cardWidth: card.width,
        pivotDepth: card.pivotDepth,
        maxStep: 70,
        selected: [],
      });
      for (const slot of slots) {
        const angle = (slot.rotate * Math.PI) / 180;
        const pivotX = slot.left + card.width / 2;
        const corners = [-card.width / 2, card.width / 2].map(
          (dx) => pivotX + dx * Math.cos(angle) + card.pivotDepth * Math.sin(angle),
        );
        expect(Math.min(...corners)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...corners)).toBeLessThanOrEqual(390);
      }
    },
  );

  it('lifts selected cards and brings them to the front', () => {
    const slots = fanLayout({ ...base, count: 3, selected: [false, true, false] });
    expect(slots[1]?.y).toBeLessThan(0);
    expect(slots[1]?.z).toBeGreaterThan(slots[2]?.z ?? 0);
  });

  it('returns nothing for an empty hand', () => {
    expect(fanLayout({ ...base, count: 0, selected: [] })).toEqual([]);
  });
});
