import { z } from 'zod';

/** Ids only: the text lives in the client with the rest of the UI copy, so a locale only translates it. */
export const quickPhraseSchema = z.enum([
  'comeOn',
  'boughtJudge',
  'giveCards',
  'wow',
  'hurry',
  'notFunny',
  'genius',
  'again',
]);
export type QuickPhrase = z.infer<typeof quickPhraseSchema>;
export const QUICK_PHRASES = quickPhraseSchema.options;
