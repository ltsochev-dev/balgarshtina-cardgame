import { z } from 'zod';

export const ID_MAX_LENGTH = 64;

export const playerIdSchema = z.string().min(1).max(ID_MAX_LENGTH);
export type PlayerId = z.infer<typeof playerIdSchema>;

export const cardIdSchema = z.string().min(1).max(ID_MAX_LENGTH);
export type CardId = z.infer<typeof cardIdSchema>;

export const submissionIdSchema = z.string().min(1).max(ID_MAX_LENGTH);
export type SubmissionId = z.infer<typeof submissionIdSchema>;

export const localeSchema = z.enum(['bg', 'en']);
export type Locale = z.infer<typeof localeSchema>;

function isUnique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

export const BLANK_PATTERN = /_{3,}/g;

export const promptCardSchema = z
  .object({
    id: cardIdSchema,
    text: z.string().min(1),
    pick: z.number().int().min(1).max(3),
    draw: z.number().int().min(0).max(3),
  })
  .refine((card) => (card.text.match(BLANK_PATTERN) ?? []).length === card.pick, {
    message: 'The number of ___ blanks must equal pick',
    path: ['text'],
  });
export type PromptCard = z.infer<typeof promptCardSchema>;

export const responseCardSchema = z.object({
  id: cardIdSchema,
  text: z.string().min(1),
});
export type ResponseCard = z.infer<typeof responseCardSchema>;

export const cardPoolSchema = z.object({
  prompts: z.array(promptCardSchema),
  responses: z.array(responseCardSchema),
});
export type CardPool = z.infer<typeof cardPoolSchema>;

export const firstJudgeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('host') }),
  z.strictObject({ kind: z.literal('random') }),
  z.strictObject({ kind: z.literal('player'), playerId: playerIdSchema }),
]);
export type FirstJudge = z.infer<typeof firstJudgeSchema>;

export const gameModeSchema = z.enum(['judge', 'vote']);
export type GameMode = z.infer<typeof gameModeSchema>;

export const settingsSchema = z.object({
  locale: localeSchema,
  packIds: z
    .array(z.string().min(1).max(ID_MAX_LENGTH))
    .max(50)
    .refine(isUnique, { message: 'Pack ids must be unique' }),
  nsfw: z.boolean(),
  handSize: z.number().int().min(3).max(12),
  scoreLimit: z.number().int().min(1).max(50),
  maxPlayers: z.number().int().min(3).max(20),
  pickTwoDrawsOne: z.boolean(),
  firstJudge: firstJudgeSchema,
  mode: gameModeSchema,
});
export type Settings = z.infer<typeof settingsSchema>;

export const reactionKindSchema = z.enum(['laugh', 'fire', 'skull', 'down']);
export type ReactionKind = z.infer<typeof reactionKindSchema>;
export const REACTION_KINDS = reactionKindSchema.options;

export const phaseSchema = z.enum([
  'lobby',
  'submitting',
  'judging',
  'voting',
  'roundResult',
  'gameOver',
]);
export type Phase = z.infer<typeof phaseSchema>;

export const clientActionSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('updateSettings'),
    settings: settingsSchema
      .partial()
      .strict()
      .refine((patch) => Object.keys(patch).length > 0, {
        message: 'At least one setting must be given',
      }),
  }),
  z.strictObject({ type: z.literal('startGame') }),
  z.strictObject({ type: z.literal('kick'), playerId: playerIdSchema }),
  z.strictObject({
    type: z.literal('submit'),
    cardIds: z
      .array(cardIdSchema)
      .min(1)
      .max(3)
      .refine(isUnique, { message: 'Card ids must be unique' }),
  }),
  z.strictObject({ type: z.literal('reveal'), submissionId: submissionIdSchema }),
  z.strictObject({ type: z.literal('pick'), submissionId: submissionIdSchema }),
  z.strictObject({ type: z.literal('vote'), submissionId: submissionIdSchema }),
  z.strictObject({ type: z.literal('swapHand') }),
  z.strictObject({
    type: z.literal('react'),
    submissionId: submissionIdSchema,
    reaction: reactionKindSchema,
  }),
  z.strictObject({ type: z.literal('nextRound') }),
  z.strictObject({ type: z.literal('skipPlayer'), playerId: playerIdSchema }),
  z.strictObject({ type: z.literal('skipRound') }),
  z.strictObject({ type: z.literal('playAgain') }),
  z.strictObject({ type: z.literal('leave') }),
]);
export type ClientAction = z.infer<typeof clientActionSchema>;

export const playerSummarySchema = z.object({
  id: playerIdSchema,
  nickname: z.string(),
  score: z.number().int().min(0),
  online: z.boolean(),
  isHost: z.boolean(),
  isJudge: z.boolean(),
  inRound: z.boolean(),
  hasSubmitted: z.boolean(),
  hasVoted: z.boolean(),
  swappedThisRound: z.boolean(),
  handCount: z.number().int().min(0),
});
export type PlayerSummary = z.infer<typeof playerSummarySchema>;

export const reactionCountsSchema = z.record(reactionKindSchema, z.number().int().min(0));
export type ReactionCounts = z.infer<typeof reactionCountsSchema>;

export const submissionReactionsSchema = z.object({
  counts: reactionCountsSchema,
  mine: z.array(reactionKindSchema),
});
export type SubmissionReactions = z.infer<typeof submissionReactionsSchema>;

export const submissionViewSchema = z.object({
  id: submissionIdSchema,
  revealed: z.boolean(),
  cards: z.array(responseCardSchema).optional(),
  playerId: playerIdSchema.optional(),
  reactions: submissionReactionsSchema,
  votes: z.number().int().min(0).optional(),
  voterIds: z.array(playerIdSchema).optional(),
});
export type SubmissionView = z.infer<typeof submissionViewSchema>;

export const roundWinnerSchema = z.object({
  playerId: playerIdSchema,
  submissionId: submissionIdSchema,
});
export type RoundWinner = z.infer<typeof roundWinnerSchema>;

/** What everyone at the table sees of a round, watchers included. */
export const publicRoundViewSchema = z.object({
  number: z.number().int().min(1),
  judgeId: playerIdSchema.nullable(),
  prompt: promptCardSchema,
  submittedCount: z.number().int().min(0),
  submissions: z.array(submissionViewSchema),
  winners: z.array(roundWinnerSchema),
  voterIds: z.array(playerIdSchema),
});
export type PublicRoundView = z.infer<typeof publicRoundViewSchema>;

export const roundViewSchema = publicRoundViewSchema.extend({
  mySubmission: z.array(responseCardSchema).nullable(),
  myVote: submissionIdSchema.nullable(),
});
export type RoundView = z.infer<typeof roundViewSchema>;

export const gameOverReasonSchema = z.enum(['scoreLimit', 'promptsExhausted', 'notEnoughPlayers']);
export type GameOverReason = z.infer<typeof gameOverReasonSchema>;

export const awardKindSchema = z.enum(['streak', 'laughs', 'fire', 'boos', 'swaps', 'strictJudge']);
export type AwardKind = z.infer<typeof awardKindSchema>;
export const AWARD_KINDS = awardKindSchema.options;

export const awardedPlayerSchema = z.object({ id: playerIdSchema, nickname: z.string() });
export type AwardedPlayer = z.infer<typeof awardedPlayerSchema>;

/** Ties share an award, so `players` can hold several; players who left keep their nickname. */
export const awardSchema = z.object({
  kind: awardKindSchema,
  players: z.array(awardedPlayerSchema).min(1),
  count: z.number().int().min(1),
});
export type Award = z.infer<typeof awardSchema>;

export const cardOfTheGameSchema = z.object({
  roundNumber: z.number().int().min(1),
  prompt: promptCardSchema,
  cards: z.array(responseCardSchema).min(1),
  player: awardedPlayerSchema,
  reactions: reactionCountsSchema,
});
export type CardOfTheGame = z.infer<typeof cardOfTheGameSchema>;

export const gameOverViewSchema = z.object({
  reason: gameOverReasonSchema,
  winnerIds: z.array(playerIdSchema),
  awards: z.array(awardSchema).max(4),
  cardOfTheGame: cardOfTheGameSchema.nullable(),
});
export type GameOverView = z.infer<typeof gameOverViewSchema>;

/** What a watcher (the TV view) sees: everything every player can see, and nothing of anyone's own. */
export const publicViewSchema = z.object({
  phase: phaseSchema,
  settings: settingsSchema,
  players: z.array(playerSummarySchema),
  round: publicRoundViewSchema.nullable(),
  gameOver: gameOverViewSchema.nullable(),
});
export type PublicView = z.infer<typeof publicViewSchema>;

export const playerViewSchema = publicViewSchema.extend({
  playerId: playerIdSchema,
  hand: z.array(responseCardSchema),
  round: roundViewSchema.nullable(),
});
export type PlayerView = z.infer<typeof playerViewSchema>;

export const gameEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('gameStarted') }),
  z.object({ type: z.literal('playerJoined'), playerId: playerIdSchema }),
  z.object({ type: z.literal('playerLeft'), playerId: playerIdSchema }),
  z.object({ type: z.literal('playerKicked'), playerId: playerIdSchema }),
  z.object({ type: z.literal('hostChanged'), playerId: playerIdSchema }),
  z.object({
    type: z.literal('roundWon'),
    playerId: playerIdSchema,
    submissionId: submissionIdSchema,
    cards: z.array(responseCardSchema),
  }),
  z.object({ type: z.literal('roundSkipped') }),
  z.object({ type: z.literal('handSwapped'), playerId: playerIdSchema }),
  z.object({
    type: z.literal('gameOver'),
    reason: gameOverReasonSchema,
    winnerIds: z.array(playerIdSchema),
  }),
]);
export type GameEvent = z.infer<typeof gameEventSchema>;

export const gameErrorCodeSchema = z.enum([
  'WRONG_PHASE',
  'NOT_HOST',
  'NOT_JUDGE',
  'IS_JUDGE',
  'PLAYER_NOT_FOUND',
  'NOT_ALLOWED',
  'ALREADY_JOINED',
  'NOT_IN_ROUND',
  'NOT_ENOUGH_PLAYERS',
  'ROOM_FULL',
  'NICKNAME_TAKEN',
  'INVALID_SETTINGS',
  'NOT_ENOUGH_CARDS',
  'CARD_NOT_IN_HAND',
  'WRONG_CARD_COUNT',
  'ALREADY_SUBMITTED',
  'SUBMISSION_NOT_FOUND',
  'ALREADY_REVEALED',
  'NOT_ALL_REVEALED',
  'CANNOT_TARGET_SELF',
  'NOT_ENOUGH_POINTS',
  'ALREADY_SWAPPED',
  'ALREADY_VOTED',
  'NOT_A_VOTER',
]);
export type GameErrorCode = z.infer<typeof gameErrorCodeSchema>;
