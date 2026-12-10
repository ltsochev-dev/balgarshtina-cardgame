import type { CardPool } from '@balgarshtina/protocol';
import type { CardSource } from '../rooms';

const PROMPT_COUNT = 60;
const RESPONSE_COUNT = 400;

/** Stands in for the Postgres card catalog until the database is wired up; ignores the filter. */
export class PlaceholderCardSource implements CardSource {
  private readonly pool: CardPool = {
    prompts: Array.from({ length: PROMPT_COUNT }, (_, n) => ({
      id: `placeholder-p${n + 1}`,
      text: `Временен въпрос ${n + 1}: ___.`,
      pick: 1,
      draw: 0,
    })),
    responses: Array.from({ length: RESPONSE_COUNT }, (_, n) => ({
      id: `placeholder-r${n + 1}`,
      text: `Временен отговор ${n + 1}`,
    })),
  };

  poolFor(): CardPool {
    return this.pool;
  }
}
