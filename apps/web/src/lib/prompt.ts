import { BLANK_PATTERN } from '@balgarshtina/protocol';

export type PromptPart =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'blank'; key: string; index: number };

export function promptParts(text: string): PromptPart[] {
  const parts: PromptPart[] = [];
  let index = 0;
  let last = 0;
  for (const match of text.matchAll(new RegExp(BLANK_PATTERN.source, 'g'))) {
    const start = match.index ?? 0;
    if (start > last) parts.push({ kind: 'text', key: `t${last}`, text: text.slice(last, start) });
    parts.push({ kind: 'blank', key: `b${index}`, index });
    index += 1;
    last = start + match[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', key: `t${last}`, text: text.slice(last) });
  return parts;
}

const SENTENCE_END = /[.!?:…]\s*$/u;

/**
 * How a response reads inside a prompt's blank. Mid-sentence it starts lowercase
 * ("заради баба ми на дискотека"), unless it starts with an acronym ("НАТО"); after a question
 * or at the start it keeps its capital. A final period is dropped when the prompt carries on.
 */
export function fillText(response: string, textBefore: string, textAfter: string): string {
  let text = response.trim();
  if (textAfter.trim() !== '') text = text.replace(/\.$/u, '');
  const startsSentence = textBefore.trim() === '' || SENTENCE_END.test(textBefore);
  const [first = '', second = ''] = Array.from(text);
  const isAcronym =
    second !== '' && second === second.toUpperCase() && second !== second.toLowerCase();
  if (startsSentence || isAcronym) return text;
  return first.toLowerCase() + text.slice(first.length);
}
