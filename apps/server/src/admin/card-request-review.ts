import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client';
import { cardRequests, cards, packs } from '../db/schema';
import { type CardFieldErrors, prepareCardFields } from './card-fields';

export interface Approval {
  requestId: number;
  adminId: number;
  packId: number;
  text: string;
  draw: unknown;
  nsfw: boolean;
}

export interface Rejection {
  requestId: number;
  adminId: number;
  note: string | null;
}

export type ReviewError = 'NOT_PENDING' | 'PACK_NOT_FOUND';

export type ApprovalResult =
  | { ok: true; cardId: number }
  | { ok: false; error: ReviewError }
  | { ok: false; error: 'INVALID_CARD'; fields: CardFieldErrors };

export type RejectionResult = { ok: true } | { ok: false; error: 'NOT_PENDING' };

/**
 * Turns a pending suggestion into a card in one transaction. The suggestion keeps the text the
 * player wrote; the card gets the admin's edited text. The caller reloads the card catalog.
 */
export async function approveCardRequest(
  db: Pick<Database, 'transaction'>,
  approval: Approval,
): Promise<ApprovalResult> {
  return db.transaction(async (tx) => {
    const [request] = await tx
      .select({ type: cardRequests.type, status: cardRequests.status })
      .from(cardRequests)
      .where(eq(cardRequests.id, approval.requestId))
      .for('update');
    if (request?.status !== 'pending') return { ok: false, error: 'NOT_PENDING' };

    const prepared = prepareCardFields({
      type: request.type,
      text: approval.text,
      draw: approval.draw,
    });
    if (!prepared.ok) return { ok: false, error: 'INVALID_CARD', fields: prepared.errors };

    const [pack] = await tx
      .select({ id: packs.id })
      .from(packs)
      .where(eq(packs.id, approval.packId));
    if (!pack) return { ok: false, error: 'PACK_NOT_FOUND' };

    const [card] = await tx
      .insert(cards)
      .values({ ...prepared.fields, packId: pack.id, nsfw: approval.nsfw })
      .returning({ id: cards.id });
    if (!card) throw new Error('Inserting the approved card returned no row');

    await tx
      .update(cardRequests)
      .set({
        status: 'approved',
        nsfw: approval.nsfw,
        cardId: card.id,
        reviewedBy: approval.adminId,
        reviewedAt: new Date(),
      })
      .where(eq(cardRequests.id, approval.requestId));
    return { ok: true, cardId: card.id };
  });
}

export async function rejectCardRequest(
  db: Pick<Database, 'update'>,
  rejection: Rejection,
): Promise<RejectionResult> {
  const updated = await db
    .update(cardRequests)
    .set({
      status: 'rejected',
      reviewNote: rejection.note?.trim() || null,
      reviewedBy: rejection.adminId,
      reviewedAt: new Date(),
    })
    .where(and(eq(cardRequests.id, rejection.requestId), eq(cardRequests.status, 'pending')))
    .returning({ id: cardRequests.id });
  return updated.length > 0 ? { ok: true } : { ok: false, error: 'NOT_PENDING' };
}
