import type { PackSummary } from '@balgarshtina/protocol';

/** The chosen packs that can actually be dealt: known, and not NSFW unless NSFW is on. */
export function usablePackIds(
  packs: readonly PackSummary[],
  chosenIds: readonly string[],
  nsfw: boolean,
): string[] {
  const chosen = new Set(chosenIds);
  return packs.filter((pack) => chosen.has(pack.id) && (nsfw || !pack.nsfw)).map((pack) => pack.id);
}

/** A new room starts with every pack that isn't NSFW. */
export function defaultPackIds(packs: readonly PackSummary[]): string[] {
  return packs.filter((pack) => !pack.nsfw).map((pack) => pack.id);
}

/**
 * The room's `packIds`, as the lobby shows them. An empty list means every pack to the server,
 * so it is shown as every pack the NSFW setting allows.
 */
export function effectivePackIds(
  packs: readonly PackSummary[],
  packIds: readonly string[],
  nsfw: boolean,
): string[] {
  if (packIds.length === 0)
    return packs.filter((pack) => nsfw || !pack.nsfw).map((pack) => pack.id);
  return usablePackIds(packs, packIds, nsfw);
}
