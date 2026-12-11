import type {
  CardId,
  CardPool,
  ClientAction,
  GameErrorCode,
  GameEvent,
  PlayerId,
  ReactionKind,
  Settings,
  SubmissionId,
} from '@balgarshtina/protocol';
import { HAND_SWAP_COST, MIN_PLAYERS } from '@balgarshtina/protocol/constants';
import { discardResponses, drawCards, hasEnoughCards, loadDecks, refreshDecks } from './decks';
import { copySettings, emptyGameLog, resetToLobby } from './game';
import { isMidGame, removePlayer } from './membership';
import { findPlayer, firstJudge, normalizeNickname } from './players';
import { toggleReaction } from './reactions';
import {
  advanceIfAllSubmitted,
  advanceIfAllVoted,
  clearRound,
  currentPrompt,
  decideRound,
  isDecided,
  rerecordRound,
  skipRound,
  startRound,
} from './round';
import type { Actor, GameState, PlayerState, RoundState } from './types';

export type Outcome = GameErrorCode | undefined;

type SettingsPatch = Extract<ClientAction, { type: 'updateSettings' }>['settings'];

export interface Turn {
  game: GameState;
  events: GameEvent[];
  actor: Actor;
}

function actingPlayer({ game, actor }: Turn): PlayerState | undefined {
  return actor.kind === 'player' ? findPlayer(game, actor.playerId) : undefined;
}

function isHost({ game, actor }: Turn): boolean {
  return actor.kind === 'player' && actor.playerId === game.hostId;
}

function canControlRound(turn: Turn): boolean {
  return turn.actor.kind === 'timer' || isHost(turn);
}

export function playerJoined(turn: Turn, nickname: string): Outcome {
  const { game, actor, events } = turn;
  if (actor.kind !== 'player') return 'NOT_ALLOWED';
  const wanted = normalizeNickname(nickname);
  if (findPlayer(game, actor.playerId)) return 'ALREADY_JOINED';
  if (game.players.some((player) => normalizeNickname(player.nickname) === wanted)) {
    return 'NICKNAME_TAKEN';
  }
  if (game.players.length >= game.settings.maxPlayers) return 'ROOM_FULL';
  const player: PlayerState = {
    id: actor.playerId,
    nickname: nickname.trim(),
    seat: game.nextSeat++,
    score: 0,
    online: false,
    hand: [],
  };
  game.players.push(player);
  if (isMidGame(game)) drawCards(game, player, game.settings.handSize);
  events.push({ type: 'playerJoined', playerId: player.id });
  if (game.hostId === null) {
    game.hostId = player.id;
    events.push({ type: 'hostChanged', playerId: player.id });
  }
  return undefined;
}

export function setOnline(turn: Turn, online: boolean): Outcome {
  const player = actingPlayer(turn);
  if (!player) return 'PLAYER_NOT_FOUND';
  player.online = online;
  return undefined;
}

export function updateSettings(turn: Turn, patch: SettingsPatch): Outcome {
  const { game } = turn;
  if (!actingPlayer(turn)) return 'PLAYER_NOT_FOUND';
  if (game.phase !== 'lobby') return 'WRONG_PHASE';
  if (!isHost(turn)) return 'NOT_HOST';
  const defined = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as Partial<Settings>;
  const next: Settings = { ...game.settings, ...defined };
  if (next.maxPlayers < game.players.length) return 'INVALID_SETTINGS';
  if (next.firstJudge.kind === 'player' && !findPlayer(game, next.firstJudge.playerId)) {
    return 'INVALID_SETTINGS';
  }
  game.settings = copySettings(next);
  return undefined;
}

export function startGame(turn: Turn, pool: CardPool, seed: number, startedAt: number): Outcome {
  const { game, events } = turn;
  if (!actingPlayer(turn)) return 'PLAYER_NOT_FOUND';
  if (game.phase !== 'lobby') return 'WRONG_PHASE';
  if (!isHost(turn)) return 'NOT_HOST';
  if (game.players.length < MIN_PLAYERS) return 'NOT_ENOUGH_PLAYERS';
  if (!hasEnoughCards(pool, game.players.length, game.settings)) return 'NOT_ENOUGH_CARDS';
  game.rng = seed >>> 0;
  game.log = emptyGameLog(startedAt);
  loadDecks(game, pool);
  events.push({ type: 'gameStarted' });
  startRound(game, events, firstJudge);
  return undefined;
}

/** The admin may kick anyone, the host included; the host role then passes on as when the host leaves. */
export function kick(turn: Turn, targetId: PlayerId): Outcome {
  const { game, events, actor } = turn;
  if (actor.kind !== 'admin') {
    const host = actingPlayer(turn);
    if (!host) return 'PLAYER_NOT_FOUND';
    if (!isHost(turn)) return 'NOT_HOST';
    if (targetId === host.id) return 'CANNOT_TARGET_SELF';
  }
  if (!findPlayer(game, targetId)) return 'PLAYER_NOT_FOUND';
  removePlayer(game, events, targetId, 'playerKicked');
  return undefined;
}

export function leave(turn: Turn): Outcome {
  const player = actingPlayer(turn);
  if (!player) return 'PLAYER_NOT_FOUND';
  removePlayer(turn.game, turn.events, player.id, 'playerLeft');
  return undefined;
}

function hasSubmitted(round: RoundState, playerId: PlayerId): boolean {
  return round.submissions.some((submission) => submission.playerId === playerId);
}

function holdsAll(player: PlayerState, cardIds: readonly CardId[]): boolean {
  return (
    new Set(cardIds).size === cardIds.length && cardIds.every((id) => player.hand.includes(id))
  );
}

export function submit(turn: Turn, cardIds: CardId[]): Outcome {
  const { game, events } = turn;
  const player = actingPlayer(turn);
  if (!player) return 'PLAYER_NOT_FOUND';
  const round = game.round;
  if (game.phase !== 'submitting' || !round) return 'WRONG_PHASE';
  if (round.judgeId === player.id) return 'IS_JUDGE';
  if (hasSubmitted(round, player.id)) return 'ALREADY_SUBMITTED';
  if (!round.expectedPlayerIds.includes(player.id)) return 'NOT_IN_ROUND';
  if (cardIds.length !== currentPrompt(game, round).pick) return 'WRONG_CARD_COUNT';
  if (!holdsAll(player, cardIds)) return 'CARD_NOT_IN_HAND';
  player.hand = player.hand.filter((id) => !cardIds.includes(id));
  round.submissions.push({ id: null, playerId: player.id, cardIds: [...cardIds], revealed: false });
  advanceIfAllSubmitted(game, events);
  return undefined;
}

function responsesLeft(game: GameState): number {
  return game.responseDeck.length + game.responseDiscard.length;
}

/** The new hand is drawn before the old one is discarded, so a reshuffle cannot hand back the same cards. */
export function swapHand(turn: Turn): Outcome {
  const { game, events } = turn;
  const player = actingPlayer(turn);
  if (!player) return 'PLAYER_NOT_FOUND';
  const round = game.round;
  if (game.phase !== 'submitting' || !round) return 'WRONG_PHASE';
  if (hasSubmitted(round, player.id)) return 'ALREADY_SUBMITTED';
  if (round.swappedPlayerIds.includes(player.id)) return 'ALREADY_SWAPPED';
  if (player.score < HAND_SWAP_COST) return 'NOT_ENOUGH_POINTS';
  if (player.hand.length === 0 || responsesLeft(game) === 0) return 'NOT_ENOUGH_CARDS';
  const oldHand = player.hand;
  player.hand = [];
  drawCards(game, player, oldHand.length);
  discardResponses(game, oldHand);
  player.score = Math.max(0, player.score - HAND_SWAP_COST);
  round.swappedPlayerIds.push(player.id);
  events.push({ type: 'handSwapped', playerId: player.id });
  return undefined;
}

export function react(turn: Turn, submissionId: SubmissionId, reaction: ReactionKind): Outcome {
  const { game } = turn;
  const player = actingPlayer(turn);
  if (!player) return 'PLAYER_NOT_FOUND';
  const round = game.round;
  const open = game.phase === 'judging' || game.phase === 'voting' || game.phase === 'roundResult';
  if (!open || !round) return 'WRONG_PHASE';
  const submission = round.submissions.find((candidate) => candidate.id === submissionId);
  if (!submission || submission.id === null) return 'SUBMISSION_NOT_FOUND';
  if (!submission.revealed) return 'NOT_ALLOWED';
  if (submission.playerId === player.id) return 'CANNOT_TARGET_SELF';
  toggleReaction(round, submission.id, reaction, player.id);
  if (isDecided(round)) rerecordRound(game, round);
  return undefined;
}

function judgingRound(turn: Turn): RoundState | GameErrorCode {
  const player = actingPlayer(turn);
  if (!player) return 'PLAYER_NOT_FOUND';
  const round = turn.game.round;
  if (turn.game.phase !== 'judging' || !round) return 'WRONG_PHASE';
  if (round.judgeId !== player.id) return 'NOT_JUDGE';
  return round;
}

export function reveal(turn: Turn, submissionId: SubmissionId): Outcome {
  const round = judgingRound(turn);
  if (typeof round === 'string') return round;
  const submission = round.submissions.find((candidate) => candidate.id === submissionId);
  if (!submission) return 'SUBMISSION_NOT_FOUND';
  if (submission.revealed) return 'ALREADY_REVEALED';
  submission.revealed = true;
  return undefined;
}

export function pick(turn: Turn, submissionId: SubmissionId): Outcome {
  const { game, events } = turn;
  const round = judgingRound(turn);
  if (typeof round === 'string') return round;
  const submission = round.submissions.find((candidate) => candidate.id === submissionId);
  if (!submission || submission.id === null) return 'SUBMISSION_NOT_FOUND';
  if (!round.submissions.every((candidate) => candidate.revealed)) return 'NOT_ALL_REVEALED';
  if (!findPlayer(game, submission.playerId)) return 'SUBMISSION_NOT_FOUND';
  decideRound(game, events, round, [submission]);
  return undefined;
}

export function vote(turn: Turn, submissionId: SubmissionId): Outcome {
  const { game, events } = turn;
  const player = actingPlayer(turn);
  if (!player) return 'PLAYER_NOT_FOUND';
  const round = game.round;
  if (game.phase !== 'voting' || !round) return 'WRONG_PHASE';
  if (!round.voterIds.includes(player.id)) return 'NOT_A_VOTER';
  if (Object.hasOwn(round.votes, player.id)) return 'ALREADY_VOTED';
  const submission = round.submissions.find((candidate) => candidate.id === submissionId);
  if (!submission || submission.id === null) return 'SUBMISSION_NOT_FOUND';
  if (submission.playerId === player.id) return 'CANNOT_TARGET_SELF';
  round.votes[player.id] = submission.id;
  advanceIfAllVoted(game, events);
  return undefined;
}

export function nextRound(turn: Turn): Outcome {
  const { game, events, actor } = turn;
  if (actor.kind === 'player' && !actingPlayer(turn)) return 'PLAYER_NOT_FOUND';
  const round = game.round;
  if (game.phase !== 'roundResult' || !round) return 'WRONG_PHASE';
  const isJudge = actor.kind === 'player' && actor.playerId === round.judgeId;
  if (!canControlRound(turn) && !isJudge) return 'NOT_HOST';
  clearRound(game);
  startRound(game, events);
  return undefined;
}

export function skipPlayer(turn: Turn, targetId: PlayerId): Outcome {
  const { game, events, actor } = turn;
  if (actor.kind === 'player' && !actingPlayer(turn)) return 'PLAYER_NOT_FOUND';
  const round = game.round;
  if ((game.phase !== 'submitting' && game.phase !== 'voting') || !round) return 'WRONG_PHASE';
  if (!canControlRound(turn)) return 'NOT_HOST';
  if (!findPlayer(game, targetId)) return 'PLAYER_NOT_FOUND';
  if (game.phase === 'voting') return skipVoter(game, events, round, targetId);
  if (round.judgeId === targetId) return 'IS_JUDGE';
  if (hasSubmitted(round, targetId)) return 'ALREADY_SUBMITTED';
  if (!round.expectedPlayerIds.includes(targetId)) return 'NOT_IN_ROUND';
  round.expectedPlayerIds = round.expectedPlayerIds.filter((id) => id !== targetId);
  advanceIfAllSubmitted(game, events);
  return undefined;
}

/** A skipped voter's submission stays in; only their vote is dropped. */
function skipVoter(
  game: GameState,
  events: GameEvent[],
  round: RoundState,
  targetId: PlayerId,
): Outcome {
  if (!round.voterIds.includes(targetId)) return 'NOT_A_VOTER';
  if (Object.hasOwn(round.votes, targetId)) return 'ALREADY_VOTED';
  round.voterIds = round.voterIds.filter((id) => id !== targetId);
  advanceIfAllVoted(game, events);
  return undefined;
}

export function skipCurrentRound(turn: Turn): Outcome {
  const { game, events, actor } = turn;
  if (actor.kind === 'player' && !actingPlayer(turn)) return 'PLAYER_NOT_FOUND';
  if (game.phase !== 'submitting' && game.phase !== 'judging' && game.phase !== 'voting') {
    return 'WRONG_PHASE';
  }
  if (!canControlRound(turn)) return 'NOT_HOST';
  skipRound(game, events);
  return undefined;
}

export function playAgain(turn: Turn): Outcome {
  if (!actingPlayer(turn)) return 'PLAYER_NOT_FOUND';
  if (turn.game.phase !== 'gameOver') return 'WRONG_PHASE';
  if (!isHost(turn)) return 'NOT_HOST';
  resetToLobby(turn.game);
  return undefined;
}

export function refreshCards(turn: Turn, pool: CardPool): Outcome {
  if (turn.actor.kind !== 'admin') return 'NOT_ALLOWED';
  if (isMidGame(turn.game)) refreshDecks(turn.game, pool);
  return undefined;
}
