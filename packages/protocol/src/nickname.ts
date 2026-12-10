import { z } from 'zod';

export const NICKNAME_MAX_LENGTH = 20;

const NICKNAME_ALLOWED_CHARACTERS = /^[\p{L}\p{M}\p{N} ._'!?-]+$/u;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

export function normalizeNickname(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/gu, ' ').trim();
}

export const nicknameSchema = z
  .string()
  .transform(normalizeNickname)
  .pipe(
    z
      .string()
      .min(1)
      .max(NICKNAME_MAX_LENGTH)
      .regex(NICKNAME_ALLOWED_CHARACTERS)
      .regex(HAS_LETTER_OR_DIGIT),
  );
export type Nickname = z.output<typeof nicknameSchema>;
