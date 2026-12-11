import { Adapter, Database as SqlDatabase, Resource as SqlResource } from '@adminjs/sql';
import AdminJS, { Filter, populator } from 'adminjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client';
import {
  insertTestDeck,
  removeTestDeck,
  savedGameIds,
  type TestDeck,
  testGame,
} from '../db/history-test-support';
import { runMigrations } from '../db/migrate';
import { PostgresGameHistory } from '../db/postgres-game-history';
import { adminResources } from './resources';

AdminJS.registerAdapter({ Database: SqlDatabase, Resource: SqlResource });

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
let tables: Awaited<ReturnType<Adapter['init']>>;
let admin: AdminJS;
let deck: TestDeck;
const gameIds: number[] = [];

beforeAll(async () => {
  await runMigrations(database.db);
  tables = await new Adapter('postgresql', {
    connectionString: databaseUrl,
    database: new URL(databaseUrl).pathname.slice(1),
  }).init();
  admin = new AdminJS({
    resources: adminResources({
      tables,
      db: database.db,
      reloadCatalog: async () => {},
      log: { error: () => {} },
    }),
  });
  deck = await insertTestDeck(database.db);
  const game = testGame([
    {
      number: 1,
      judgeId: 'a',
      promptId: deck.prompts[1] as string,
      mode: 'judge',
      winnerIds: ['b'],
      plays: [
        {
          playerId: 'b',
          cardIds: [deck.responses[0], deck.responses[1]] as string[],
          won: true,
          votes: null,
        },
      ],
    },
  ]);
  await new PostgresGameHistory(database.db).saveGame(game);
  gameIds.push(...(await savedGameIds(database.db, game.roomCode)));
});

afterAll(async () => {
  await removeTestDeck(database.db, deck, gameIds);
  await tables.table('packs').knex.destroy();
  await database.close();
});

const HISTORY = ['games', 'game_players', 'rounds', 'plays'];

async function newest(resourceId: string) {
  const resource = admin.findResource(resourceId);
  const records = await resource.find(new Filter({}, resource), {
    limit: 1,
    sort: { sortBy: 'id', direction: 'desc' },
  });
  await populator(records);
  const [record] = records;
  if (!record) throw new Error(`No ${resourceId} record`);
  return record;
}

describe('history in the admin', () => {
  it('lists the history tables read-only, under История', () => {
    const currentAdmin = { email: 'admin@test.local' };
    for (const id of HISTORY) {
      const decorated = admin.findResource(id).decorate();
      expect(decorated.getNavigation()?.name).toBe('История');
      const accessible = Object.entries(decorated.actions)
        .filter(([, action]) => action.isAccessible(currentAdmin))
        .map(([name]) => name)
        .sort();
      expect(accessible).toEqual(['list', 'search', 'show']);
    }
  });

  it('links a round to its prompt card and a play to each of its cards', async () => {
    const play = await newest('plays');
    expect(play.params['card_ids.0']).toBe(Number(deck.responses[0]));
    expect(play.params['card_ids.1']).toBe(Number(deck.responses[1]));
    expect(play.populated['card_ids.1']?.params.text).toBe('Отговор 1');

    const round = await newest('rounds');
    expect(round.populated.prompt_card_id?.params.text).toBe('Въпрос 1: ___ и ___.');
    expect(round.populated.winner_id?.params.nickname).toBe('Мария');
  });
});
