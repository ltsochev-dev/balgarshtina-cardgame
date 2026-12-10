import { countBlanks, type Locale, type ParsedCardRequestBody } from '@balgarshtina/protocol';
import type { Database } from '../db/client';
import { cardRequests } from '../db/schema';
import { cardMatchKey } from './match-key';

export type SuggestedCard = Omit<ParsedCardRequestBody, 'website'>;

export type CardRequestResult = { ok: true } | { ok: false; error: 'CARD_EXISTS' };

export interface CardRequestSink {
  submit(card: SuggestedCard): Promise<CardRequestResult>;
}

export interface ExistingCards {
  hasCard(locale: Locale, text: string): boolean;
}

const SUGGESTION_LOCALE: Locale = 'bg';

/**
 * Suggested cards wait in `card_requests` until an admin approves them; they never reach `cards`
 * (and so never a game) on their own. A card that already exists, or was already suggested, is
 * refused: the unique (locale, match_key) index catches suggestions, the catalog catches cards.
 */
export class PostgresCardRequests implements CardRequestSink {
  constructor(
    private readonly db: Database,
    private readonly existing: ExistingCards,
  ) {}

  async submit(card: SuggestedCard): Promise<CardRequestResult> {
    if (this.existing.hasCard(SUGGESTION_LOCALE, card.text)) {
      return { ok: false, error: 'CARD_EXISTS' };
    }
    const inserted = await this.db
      .insert(cardRequests)
      .values({
        type: card.type,
        pick: card.type === 'prompt' ? countBlanks(card.text) : null,
        text: card.text,
        locale: SUGGESTION_LOCALE,
        matchKey: cardMatchKey(card.text),
        nsfw: card.nsfw,
        authorName: card.authorName ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: cardRequests.id });
    return inserted.length > 0 ? { ok: true } : { ok: false, error: 'CARD_EXISTS' };
  }
}
