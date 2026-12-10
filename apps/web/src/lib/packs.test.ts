import type { PackSummary } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { defaultPackIds, effectivePackIds, usablePackIds } from './packs';

const pack = (id: string, nsfw: boolean): PackSummary => ({
  id,
  slug: id,
  name: id,
  description: null,
  nsfw,
  promptCount: 1,
  responseCount: 1,
});
const packs = [pack('1', false), pack('2', true), pack('3', false)];

describe('packs', () => {
  it('starts with every safe pack', () => {
    expect(defaultPackIds(packs)).toEqual(['1', '3']);
  });

  it('drops NSFW and unknown packs unless NSFW is on', () => {
    expect(usablePackIds(packs, ['2', '3', '9'], false)).toEqual(['3']);
    expect(usablePackIds(packs, ['2', '3', '9'], true)).toEqual(['2', '3']);
  });

  it('shows an empty pack list as every allowed pack', () => {
    expect(effectivePackIds(packs, [], false)).toEqual(['1', '3']);
    expect(effectivePackIds(packs, [], true)).toEqual(['1', '2', '3']);
    expect(effectivePackIds(packs, ['3'], false)).toEqual(['3']);
  });
});
