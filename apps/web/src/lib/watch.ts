import type { PlayerView, PublicView } from '@balgarshtina/protocol';

/**
 * The TV draws with the same helpers and components as the players' screens. It gives them the
 * public view as a player view in which nobody is "me": an empty id matches no player (ids are
 * never empty), the hand is empty, and there is no own submission or vote.
 */
export const WATCHER_ID = '';

export function watcherView(view: PublicView): PlayerView {
  return {
    ...view,
    playerId: WATCHER_ID,
    hand: [],
    round: view.round ? { ...view.round, mySubmission: null, myVote: null } : null,
  };
}
