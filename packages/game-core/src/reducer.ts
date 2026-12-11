import type { Outcome, Turn } from './actions';
import * as actions from './actions';
import type { AppliedAction, ApplyResult, GameState } from './types';

const TIMER_ACTIONS: ReadonlySet<AppliedAction['type']> = new Set([
  'skipPlayer',
  'skipRound',
  'nextRound',
]);

const ADMIN_ACTIONS: ReadonlySet<AppliedAction['type']> = new Set(['kick', 'refreshCards']);

function dispatch(turn: Turn, action: AppliedAction): Outcome {
  switch (action.type) {
    case 'playerJoined':
      return actions.playerJoined(turn, action.nickname);
    case 'playerConnected':
      return actions.setOnline(turn, true);
    case 'playerDisconnected':
      return actions.setOnline(turn, false);
    case 'updateSettings':
      return actions.updateSettings(turn, action.settings);
    case 'startGame':
      return actions.startGame(turn, action.pool, action.seed, action.startedAt);
    case 'kick':
      return actions.kick(turn, action.playerId);
    case 'leave':
      return actions.leave(turn);
    case 'submit':
      return actions.submit(turn, action.cardIds);
    case 'reveal':
      return actions.reveal(turn, action.submissionId);
    case 'pick':
      return actions.pick(turn, action.submissionId);
    case 'vote':
      return actions.vote(turn, action.submissionId);
    case 'swapHand':
      return actions.swapHand(turn);
    case 'react':
      return actions.react(turn, action.submissionId, action.reaction);
    case 'nextRound':
      return actions.nextRound(turn);
    case 'skipPlayer':
      return actions.skipPlayer(turn, action.playerId);
    case 'skipRound':
      return actions.skipCurrentRound(turn);
    case 'playAgain':
      return actions.playAgain(turn);
    case 'refreshCards':
      return actions.refreshCards(turn, action.pool);
  }
}

export function apply(state: GameState, action: AppliedAction): ApplyResult {
  const turn: Turn = { game: structuredClone(state), events: [], actor: action.by };
  if (action.by.kind === 'timer' && !TIMER_ACTIONS.has(action.type)) {
    return { ok: false, error: 'NOT_ALLOWED' };
  }
  if (action.by.kind === 'admin' && !ADMIN_ACTIONS.has(action.type)) {
    return { ok: false, error: 'NOT_ALLOWED' };
  }
  const error = dispatch(turn, action);
  if (error) return { ok: false, error };
  return { ok: true, state: turn.game, events: turn.events };
}
