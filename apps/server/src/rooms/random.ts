import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { PlayerId, RoomCode } from '@balgarshtina/protocol';

const ROOM_CODE_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ROOM_CODE_LENGTH = 4;
const SEED_RANGE = 2 ** 32;

export function newRoomCode(): RoomCode {
  return Array.from(
    { length: ROOM_CODE_LENGTH },
    () => ROOM_CODE_LETTERS[randomInt(ROOM_CODE_LETTERS.length)],
  ).join('');
}

export function newPlayerId(): PlayerId {
  return randomBytes(9).toString('base64url');
}

export function newPlayerToken(): string {
  return randomBytes(24).toString('base64url');
}

export function hashPlayerToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

export function newSeed(): number {
  return randomInt(SEED_RANGE);
}
