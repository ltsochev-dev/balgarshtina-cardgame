import {
  CARD_BLANK,
  CARD_TEXT_MAX_LENGTH,
  type CardType,
  countBlanks,
  MAX_PROMPT_BLANKS,
  normalizeCardText,
} from '@balgarshtina/protocol';
import { create } from 'zustand';

export const useSuggestCardDialog = create<{ open: boolean; setOpen(open: boolean): void }>(
  (set) => ({ open: false, setOpen: (open) => set({ open }) }),
);

export function openSuggestCard(): void {
  useSuggestCardDialog.getState().setOpen(true);
}

/** The normalized card text, or the reason it can't be sent. */
export function checkCardText(
  type: CardType,
  raw: string,
): { ok: true; text: string } | { ok: false; error: string } {
  const text = normalizeCardText(raw);
  if (text === '') return { ok: false, error: 'Напиши текста на картата.' };
  if (text.length > CARD_TEXT_MAX_LENGTH) {
    return { ok: false, error: `Най-много ${CARD_TEXT_MAX_LENGTH} знака.` };
  }
  const blanks = countBlanks(text);
  if (type === 'prompt' && blanks === 0) {
    return { ok: false, error: `Черната карта има нужда от празно място: ${CARD_BLANK}` };
  }
  if (type === 'prompt' && blanks > MAX_PROMPT_BLANKS) {
    return { ok: false, error: `Най-много ${MAX_PROMPT_BLANKS} празни места.` };
  }
  if (type === 'response' && blanks > 0) {
    return { ok: false, error: 'Бялата карта е отговор и няма празни места.' };
  }
  return { ok: true, text };
}

/** Puts a blank in place of the selection, with a space on each side where a word touches it. */
export function insertBlank(
  text: string,
  selectionStart: number,
  selectionEnd: number,
): { text: string; caret: number } {
  const before = text.slice(0, selectionStart);
  const after = text.slice(selectionEnd);
  const leading = before === '' || /\s$/u.test(before) ? '' : ' ';
  const trailing = after === '' || /^[\s.,!?:;]/u.test(after) ? '' : ' ';
  const inserted = `${leading}${CARD_BLANK}${trailing}`;
  return { text: before + inserted + after, caret: before.length + inserted.length };
}
