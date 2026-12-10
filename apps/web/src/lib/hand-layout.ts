export interface FanInput {
  count: number;
  containerWidth: number;
  cardWidth: number;
  /** Distance from the card's top edge to its rotation point (transform-origin y), in px. */
  pivotDepth: number;
  selected: readonly boolean[];
  maxStep: number;
}

export interface FanSlot {
  left: number;
  y: number;
  rotate: number;
  z: number;
}

const EDGE_PADDING = 8;
const LIFT = 40;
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
}: FanInput): FanSlot[] {
  if (count === 0) return [];
  const rotationStep = count > 1 ? Math.min(MAX_ROTATION_STEP, TOTAL_ROTATION / (count - 1)) : 0;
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
      y: offset * offset * ARC * (rotationStep / MAX_ROTATION_STEP) - (isSelected ? LIFT : 0),
      rotate: offset * rotationStep * (isSelected ? 0.4 : 1),
      z: isSelected ? 100 + index : index + 1,
    };
  });
}
