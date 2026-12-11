import type {
  CardId,
  CardPool,
  ClientAction,
  GameErrorCode,
  GameEvent,
  GameOverReason,
  Phase,
  PlayerId,
  PromptCard,
  ReactionCounts,
  ReactionKind,
  ResponseCard,
  Settings,
  SubmissionId,
} from '@balgarshtina/protocol';

export interface PlayerState {
  id: PlayerId;
  nickname: string;
  seat: number;
  score: number;
  online: boolean;
  hand: CardId[];
}

export interface Submission {
  id: SubmissionId | null;
  playerId: PlayerId;
  cardIds: CardId[];
  revealed: boolean;
}

export interface RoundState {
  number: number;
  judgeId: PlayerId;
  promptId: CardId;
  expectedPlayerIds: PlayerId[];
  submissions: Submission[];
  winner: { playerId: PlayerId; submissionId: SubmissionId } | null;
  swappedPlayerIds: PlayerId[];
  reactions: RoundReactions;
}

/** Who placed which reaction on which submission; the view shows only counts and the viewer's own. */
export type RoundReactions = Record<SubmissionId, Partial<Record<ReactionKind, PlayerId[]>>>;

export interface CardLookup {
  prompts: Record<CardId, PromptCard>;
  responses: Record<CardId, ResponseCard>;
}

export interface GameOver {
  reason: GameOverReason;
  winnerIds: PlayerId[];
}

export interface PlayRecord {
  playerId: PlayerId;
  cardIds: CardId[];
  reactions: ReactionCounts;
}

/** A round as it ended: `winnerId` is null when it was skipped or the game ended before a pick. */
export interface RoundRecord {
  number: number;
  judgeId: PlayerId;
  promptId: CardId;
  plays: PlayRecord[];
  winnerId: PlayerId | null;
  swaps: PlayerId[];
}

export interface DepartedPlayer {
  id: PlayerId;
  nickname: string;
  score: number;
}

/** What game history needs from the current game; the Room saves it when the game is over. */
export interface GameLog {
  startedAt: number | null;
  rounds: RoundRecord[];
  departed: DepartedPlayer[];
}

export interface GameState {
  phase: Phase;
  settings: Settings;
  players: PlayerState[];
  hostId: PlayerId | null;
  cards: CardLookup;
  promptDeck: CardId[];
  promptDiscard: CardId[];
  responseDeck: CardId[];
  responseDiscard: CardId[];
  /** Response cards removed from the catalog while in a hand or on the table: they are played out, then never dealt again. */
  retiredResponseIds: CardId[];
  round: RoundState | null;
  roundsPlayed: number;
  lastJudgeSeat: number | null;
  seenPromptIds: CardId[];
  rng: number;
  nextSeat: number;
  nextSubmissionSeq: number;
  gameOver: GameOver | null;
  log: GameLog;
}

export type Actor = { kind: 'player'; playerId: PlayerId } | { kind: 'timer' } | { kind: 'admin' };

export type ServerAction =
  | { type: 'playerJoined'; nickname: string }
  | { type: 'playerConnected' }
  | { type: 'playerDisconnected' }
  | { type: 'startGame'; pool: CardPool; seed: number; startedAt: number }
  | { type: 'refreshCards'; pool: CardPool };

export type GameAction = Exclude<ClientAction, { type: 'startGame' }> | ServerAction;

export type AppliedAction = GameAction & { by: Actor };

export type ApplyResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: GameErrorCode };
