import { asc, type SQL, sql } from 'drizzle-orm';
import type { Database } from '../db/client';
import { packs } from '../db/schema';
import type {
  CardStatsFilter,
  CardStatsSource,
  PackOption,
  PromptCardCounts,
  ResponseCardCounts,
} from './card-stats';

function localeCondition(filter: CardStatsFilter): SQL {
  return filter.locale === null ? sql`true` : sql`g.locale = ${filter.locale}`;
}

function packCondition(filter: CardStatsFilter): SQL {
  return filter.packId === null ? sql`true` : sql`c.pack_id = ${filter.packId}`;
}

/** A round's winners are its plays with `won`: `rounds.winner_id` is set in judge mode only. */
function hasWinner(roundId: SQL): SQL {
  return sql`EXISTS (SELECT 1 FROM plays w WHERE w.round_id = ${roundId} AND w.won)`;
}

/** Card statistics straight from the history tables; every card of the type is listed, played or not. */
export class PostgresCardStats implements CardStatsSource {
  constructor(private readonly db: Database) {}

  async packs(): Promise<PackOption[]> {
    const rows = await this.db
      .select({ value: packs.id, name: packs.name, slug: packs.slug })
      .from(packs)
      .orderBy(asc(packs.sortOrder), asc(packs.id));
    return rows.map(({ value, name, slug }) => ({ value, label: `${name} (${slug})` }));
  }

  async responseCounts(filter: CardStatsFilter): Promise<ResponseCardCounts[]> {
    const result = await this.db.execute<ResponseCardCounts>(sql`
      WITH decided_plays AS (
        SELECT p.card_ids, p.won
        FROM plays p
        JOIN rounds r ON r.id = p.round_id
        JOIN games g ON g.id = r.game_id
        WHERE ${localeCondition(filter)} AND ${hasWinner(sql`r.id`)}
      ), card_plays AS (
        SELECT played.card_id, count(*)::int AS plays, count(*) FILTER (WHERE dp.won)::int AS wins
        FROM decided_plays dp, unnest(dp.card_ids) AS played(card_id)
        GROUP BY played.card_id
      )
      SELECT c.id AS "cardId", c.pack_id AS "packId", pk.name AS "packName", c.text, c.active,
        coalesce(cp.plays, 0) AS plays, coalesce(cp.wins, 0) AS wins
      FROM cards c
      JOIN packs pk ON pk.id = c.pack_id
      LEFT JOIN card_plays cp ON cp.card_id = c.id
      WHERE c.type = 'response' AND ${packCondition(filter)}
      ORDER BY c.id
    `);
    return result.rows;
  }

  async promptCounts(filter: CardStatsFilter): Promise<PromptCardCounts[]> {
    const result = await this.db.execute<PromptCardCounts>(sql`
      WITH dealt AS (
        SELECT r.prompt_card_id, ${hasWinner(sql`r.id`)} AS decided,
          (SELECT count(*) FROM plays p WHERE p.round_id = r.id)::int AS submissions
        FROM rounds r
        JOIN games g ON g.id = r.game_id
        WHERE ${localeCondition(filter)}
      ), per_prompt AS (
        SELECT prompt_card_id AS card_id, count(*)::int AS rounds,
          count(*) FILTER (WHERE NOT decided)::int AS skipped,
          coalesce(sum(submissions) FILTER (WHERE decided), 0)::int AS submissions
        FROM dealt
        GROUP BY prompt_card_id
      )
      SELECT c.id AS "cardId", c.pack_id AS "packId", pk.name AS "packName", c.text, c.active,
        c.pick, coalesce(pp.rounds, 0) AS rounds, coalesce(pp.skipped, 0) AS skipped,
        coalesce(pp.submissions, 0) AS submissions
      FROM cards c
      JOIN packs pk ON pk.id = c.pack_id
      LEFT JOIN per_prompt pp ON pp.card_id = c.id
      WHERE c.type = 'prompt' AND ${packCondition(filter)}
      ORDER BY c.id
    `);
    return result.rows;
  }
}
