import { BLANK_PATTERN } from '@balgarshtina/protocol';

/**
 * Two cards with the same key count as the same card: case, punctuation, spacing and blank
 * length are ignored, so "Баба ми на дискотека." and "баба ми на дискотека" are duplicates.
 */
export function cardMatchKey(text: string): string {
  return text
    .normalize('NFC')
    .toLocaleLowerCase('bg')
    .replace(BLANK_PATTERN, '_')
    .replace(/[^\p{L}\p{N}_]+/gu, '');
}
