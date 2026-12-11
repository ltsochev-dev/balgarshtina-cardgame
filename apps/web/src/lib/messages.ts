import type { ErrorCode, GameOverReason } from '@balgarshtina/protocol';

export type ClientErrorCode = ErrorCode | 'NETWORK';

const ERROR_MESSAGES: Record<ClientErrorCode, string> = {
  WRONG_PHASE: 'Това не може да се направи сега.',
  NOT_HOST: 'Само домакинът може да направи това.',
  NOT_JUDGE: 'Само съдията може да направи това.',
  IS_JUDGE: 'Съдията не играе карта този рунд.',
  PLAYER_NOT_FOUND: 'Този играч вече не е в стаята.',
  NOT_ALLOWED: 'Това не е позволено.',
  ALREADY_JOINED: 'Вече си в тази стая.',
  NOT_IN_ROUND: 'Включваш се от следващия рунд.',
  NOT_ENOUGH_PLAYERS: 'Нужни са поне 3 играчи.',
  ROOM_FULL: 'Стаята е пълна.',
  NICKNAME_TAKEN: 'Това име е заето в стаята. Избери друго.',
  INVALID_SETTINGS: 'Тези настройки не стават.',
  NOT_ENOUGH_CARDS: 'Няма достатъчно карти в избраните тестета. Добави още тестета.',
  CARD_NOT_IN_HAND: 'Тази карта не е в ръката ти.',
  WRONG_CARD_COUNT: 'Избери точния брой карти.',
  ALREADY_SUBMITTED: 'Вече изигра карта.',
  SUBMISSION_NOT_FOUND: 'Тази карта вече не е на масата.',
  ALREADY_REVEALED: 'Картата вече е обърната.',
  NOT_ALL_REVEALED: 'Първо обърни всички карти.',
  CANNOT_TARGET_SELF: 'Не можеш да направиш това на себе си.',
  NOT_ENOUGH_POINTS: 'Нямаш точки, с които да смениш картите.',
  ALREADY_SWAPPED: 'Вече смени картите си този рунд.',
  ALREADY_VOTED: 'Вече гласува.',
  NOT_A_VOTER: 'Не гласуваш в този рунд.',
  BAD_REQUEST: 'Нещо не е наред със заявката.',
  UNAUTHORIZED: 'Сесията ти е изтекла.',
  ROOM_NOT_FOUND: 'Няма стая с този код.',
  RATE_LIMITED: 'Твърде много опити. Изчакай минута.',
  CARD_EXISTS: 'Такава карта вече има или някой вече я предложи.',
  INTERNAL: 'Сървърът се препъна. Опитай пак.',
  NETWORK: 'Няма връзка със сървъра. Провери интернета.',
};

export function errorMessage(code: ClientErrorCode): string {
  return ERROR_MESSAGES[code];
}

export const GAME_OVER_REASONS: Record<GameOverReason, string> = {
  scoreLimit: 'Някой стигна точките за победа.',
  promptsExhausted: 'Свършиха черните карти.',
  notEnoughPlayers: 'Останаха твърде малко играчи.',
};

/** Bulgarian plural: 1 точка, 2 точки. */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
