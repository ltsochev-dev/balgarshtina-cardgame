import type { Transition } from 'motion/react';

export const CARD_SPRING: Transition = { type: 'spring', stiffness: 380, damping: 30, mass: 0.8 };
export const THROW_SPRING: Transition = { type: 'spring', stiffness: 260, damping: 26 };
export const FLIP_SPRING: Transition = { type: 'spring', stiffness: 200, damping: 22 };

/** A card on the table tilts by at most this much either way. */
export const MAX_TABLE_TILT = 7;

/** In a revealed pick-2 (or more) stack, each card after the first slides down by this share of a card's height. */
export const STACK_SHIFT = 0.48;

/**
 * A rotation in [-max, max] degrees that is the same for the same id on every render and every client,
 * so a card does not twitch on re-renders and everyone sees the same messy pile.
 */
export function tableTilt(id: string, max = MAX_TABLE_TILT): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  const unit = (hash >>> 0) / 0xffffffff;
  return Math.round((unit * 2 - 1) * max * 10) / 10;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/** The first box that has a size and is at least partly on screen: the avatar the player can actually see. */
export function firstVisibleBox(boxes: readonly Box[], viewport: Viewport): Box | null {
  return (
    boxes.find(
      (box) =>
        box.width > 0 &&
        box.height > 0 &&
        box.left + box.width > 0 &&
        box.top + box.height > 0 &&
        box.left < viewport.width &&
        box.top < viewport.height,
    ) ?? null
  );
}

export interface FlyOffset {
  x: number;
  y: number;
  scale: number;
}

/** Where a card that lands on `target` starts, as a transform relative to its place: centred on `source`, shrunk to its size. */
export function flyOffset(source: Box, target: Box): FlyOffset {
  const x = source.left + source.width / 2 - (target.left + target.width / 2);
  const y = source.top + source.height / 2 - (target.top + target.height / 2);
  const scale = target.width > 0 ? Math.min(1, Math.max(0.2, source.width / target.width)) : 1;
  return { x: Math.round(x), y: Math.round(y), scale: Math.round(scale * 100) / 100 };
}

/** Keeps the order ids first appeared in, so a new card lands on top of the pile instead of somewhere in the middle. */
export function arrivalOrder(previous: readonly string[], current: readonly string[]): string[] {
  const present = new Set(current);
  const kept = previous.filter((id) => present.has(id));
  const seen = new Set(kept);
  return [...kept, ...current.filter((id) => !seen.has(id))];
}

export interface StackPose {
  x: number;
  y: string;
  rotate: number;
}

/** The pose of card `index` in a multi-card submission: squared up behind the first while face down, fanned down once revealed. */
export function stackPose(index: number, revealed: boolean): StackPose {
  if (index === 0) return { x: 0, y: '0%', rotate: 0 };
  if (!revealed) return { x: index * 4, y: `${index * 3}%`, rotate: index * 2.5 };
  return { x: index * 6, y: `${index * STACK_SHIFT * 100}%`, rotate: index * 3 };
}
