export interface FanInput {
  count: number;
  containerWidth: number;
  cardWidth: number;
  /** Distance from the card's top edge to its rotation point (transform-origin y), in px. */
  pivotDepth: number;
  selected: readonly boolean[];
  maxStep: number;
  /** How far a selected card rises, in px. */
  lift: number;
}

export interface FanSlot {
  left: number;
  y: number;
  rotate: number;
  z: number;
}

const EDGE_PADDING = 8;
/** A selected card rises by this share of its height. */
export const LIFT_RATIO = 1 / 6;
const ARC = 5;
const TOTAL_ROTATION = 24;
const MAX_ROTATION_STEP = 4;

/**
 * Positions for a fanned hand, as in the mockups: each card sits `offset × step` from the
 * centre, rotates `offset × spread` around a point below it, and drops along a slight arc.
 * The step shrinks so any hand size fits the container, counting how far rotation swings the
 * outer cards' top corners sideways; selected cards lift and come forward.
 */
export function fanLayout({
  count,
  containerWidth,
  cardWidth,
  pivotDepth,
  selected,
  maxStep,
  lift,
}: FanInput): FanSlot[] {
  if (count === 0) return [];
  const rotationStep = rotationStepFor(count);
  const outerAngle = (((count - 1) / 2) * rotationStep * Math.PI) / 180;
  const swing = pivotDepth * Math.sin(outerAngle);
  const room = Math.max(0, containerWidth - cardWidth - (EDGE_PADDING + swing) * 2);
  const step = count > 1 ? Math.min(maxStep, room / (count - 1)) : 0;
  const centre = containerWidth / 2;
  return Array.from({ length: count }, (_, index) => {
    const offset = index - (count - 1) / 2;
    const isSelected = selected[index] ?? false;
    return {
      left: centre + offset * step - cardWidth / 2,
      y: offset * offset * ARC * (rotationStep / MAX_ROTATION_STEP) - (isSelected ? lift : 0),
      rotate: offset * rotationStep * (isSelected ? 0.4 : 1),
      z: isSelected ? 100 + index : index + 1,
    };
  });
}

function rotationStepFor(count: number): number {
  return count > 1 ? Math.min(MAX_ROTATION_STEP, TOTAL_ROTATION / (count - 1)) : 0;
}

const TOP_GAP = 6;
const BOTTOM_GAP = 6;

export interface HandSizeInput {
  count: number;
  containerHeight: number;
  maxCardHeight: number;
  minCardHeight: number;
  aspect: number;
  pivot: number;
}

export interface HandSize {
  cardWidth: number;
  cardHeight: number;
  lift: number;
  /** How far above the container's bottom edge the cards stand, so the arc's outer cards stay inside. */
  bottom: number;
}

/**
 * The biggest cards that fit the height left for the hand: a selected card lifts by LIFT_RATIO of its height,
 * and the outer cards drop along the arc and tilt their bottom corners down.
 */
export function handSize({
  count,
  containerHeight,
  maxCardHeight,
  minCardHeight,
  aspect,
  pivot,
}: HandSizeInput): HandSize {
  const rotationStep = rotationStepFor(count);
  const outerOffset = Math.max(0, (count - 1) / 2);
  const arcDrop = outerOffset * outerOffset * ARC * (rotationStep / MAX_ROTATION_STEP);
  const outerAngle = (outerOffset * rotationStep * Math.PI) / 180;
  const fits = (height: number) => {
    const width = height * aspect;
    const cornerDrop =
      (width / 2) * Math.sin(outerAngle) - (pivot - 1) * height * (1 - Math.cos(outerAngle));
    const bottom = BOTTOM_GAP + arcDrop + Math.max(0, cornerDrop);
    return { width, bottom, total: bottom + height * (1 + LIFT_RATIO) + TOP_GAP };
  };
  let cardHeight = maxCardHeight;
  while (cardHeight > minCardHeight && fits(cardHeight).total > containerHeight) cardHeight -= 2;
  cardHeight = Math.max(minCardHeight, cardHeight);
  const { width, bottom } = fits(cardHeight);
  return {
    cardWidth: Math.round(width),
    cardHeight,
    lift: Math.round(cardHeight * LIFT_RATIO),
    bottom: Math.round(bottom),
  };
}
