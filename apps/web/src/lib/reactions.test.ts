import type { SubmissionReactions } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { reactionsAddedByOthers } from './reactions';

const reactions = (
  counts: Partial<SubmissionReactions['counts']>,
  mine: SubmissionReactions['mine'] = [],
): SubmissionReactions => ({ counts: { laugh: 0, fire: 0, skull: 0, down: 0, ...counts }, mine });

describe('reactionsAddedByOthers', () => {
  it('finds counts that went up because of someone else', () => {
    expect(reactionsAddedByOthers(reactions({}), reactions({ laugh: 1, fire: 2 }))).toEqual([
      'laugh',
      'fire',
    ]);
  });

  it('ignores the viewer adding or removing their own', () => {
    expect(reactionsAddedByOthers(reactions({}), reactions({ fire: 1 }, ['fire']))).toEqual([]);
    expect(reactionsAddedByOthers(reactions({ fire: 1 }, ['fire']), reactions({}))).toEqual([]);
  });

  it('still sees someone else adding at the same time as the viewer', () => {
    expect(reactionsAddedByOthers(reactions({}), reactions({ skull: 2 }, ['skull']))).toEqual([
      'skull',
    ]);
  });

  it('ignores counts that went down', () => {
    expect(reactionsAddedByOthers(reactions({ down: 2 }), reactions({ down: 1 }))).toEqual([]);
  });
});
