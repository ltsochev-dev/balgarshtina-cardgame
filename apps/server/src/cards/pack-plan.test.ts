import {
  PACK_FORMAT,
  type PackFile,
  type PackFileInput,
  parsePackFile,
} from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import {
  type ActiveCardText,
  hasChanges,
  planPackImport,
  type StoredCard,
  type StoredPack,
  summarizePlan,
} from './pack-plan';

function packFile(overrides: Partial<PackFileInput> = {}): PackFile {
  const result = parsePackFile({
    format: PACK_FORMAT,
    version: 1,
    pack: { slug: 'office', name: { bg: 'Офисът', en: 'The Office' } },
    prompts: [],
    responses: [],
    ...overrides,
  });
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.file;
}

let nextId = 100;
function storedCard(values: Partial<StoredCard> & Pick<StoredCard, 'type' | 'text'>): StoredCard {
  return {
    id: nextId++,
    importId: null,
    translations: {},
    draw: 0,
    nsfw: false,
    active: true,
    ...values,
  };
}

function storedPack(cards: StoredCard[], values: Partial<StoredPack> = {}): StoredPack {
  return {
    id: 7,
    slug: 'office',
    name: 'Офисът',
    description: null,
    nsfw: false,
    sortOrder: 0,
    translations: { en: { name: 'The Office', description: null } },
    cards,
    ...values,
  };
}

describe('planPackImport: a new pack', () => {
  it('adds every card, resolving pick, draw and nsfw', () => {
    const plan = planPackImport(
      packFile({
        pack: { slug: 'office', name: { bg: 'Офисът' }, nsfw: true, sortOrder: 4 },
        prompts: [
          { id: 'p1', text: { bg: '___ и ___.', en: '___ and ___.' }, draw: 1, nsfw: false },
        ],
        responses: [{ id: 'r1', text: { bg: 'Кафемашината' } }],
      }),
      null,
      [],
    );
    expect(plan.mode).toBe('create');
    expect(plan.pack).toEqual({
      slug: 'office',
      name: 'Офисът',
      description: null,
      nsfw: true,
      sortOrder: 4,
      translations: {},
    });
    expect(plan.added).toEqual([
      {
        importId: 'p1',
        type: 'prompt',
        text: '___ и ___.',
        translations: { en: '___ and ___.' },
        pick: 2,
        draw: 1,
        nsfw: false,
        source: 'prompts[0] (p1)',
      },
      {
        importId: 'r1',
        type: 'response',
        text: 'Кафемашината',
        translations: {},
        pick: null,
        draw: 0,
        nsfw: true,
        source: 'responses[0] (r1)',
      },
    ]);
    expect(summarizePlan(plan)).toEqual({
      added: 2,
      changed: 0,
      retired: 0,
      unchanged: 0,
      warnings: 0,
      errors: 0,
    });
  });

  it('assigns the next free p<n> / r<n> to cards without an id', () => {
    const plan = planPackImport(
      packFile({
        prompts: ['Едно ___.', { id: 'p1', text: { bg: 'Две ___.' } }, 'Три ___.'],
        responses: ['Кафе', { id: 'r2', text: { bg: 'Чай' } }, 'Вода'],
      }),
      null,
      [],
    );
    expect(plan.added.map((card) => card.importId)).toEqual(['p2', 'p1', 'p3', 'r1', 'r2', 'r3']);
  });

  it('keeps pack translations of name and description', () => {
    const plan = planPackImport(
      packFile({
        pack: {
          slug: 'office',
          name: { bg: 'Офисът', en: 'The Office' },
          description: { en: 'Meetings.' },
        },
      }),
      null,
      [],
    );
    expect(plan.pack.description).toBeNull();
    expect(plan.pack.translations).toEqual({
      en: { name: 'The Office', description: 'Meetings.' },
    });
  });

  it('warns about text that matches an active card or another card in the file', () => {
    const active: ActiveCardText[] = [
      { cardId: 3, packSlug: 'base', locale: 'bg', text: 'Баба ми на дискотека.' },
      { cardId: 4, packSlug: 'base', locale: 'en', text: 'Coffee' },
    ];
    const plan = planPackImport(
      packFile({
        responses: [
          'баба ми на дискотека',
          { id: 'r9', text: { bg: 'Кафе', en: 'coffee!' } },
          'Кафе.',
        ],
      }),
      null,
      active,
    );
    expect(plan.errors).toEqual([]);
    expect(plan.warnings).toEqual([
      'responses[0]: same text as card #3 in pack "base" (bg)',
      'responses[1] (r9): same text as card #4 in pack "base" (en)',
      'responses[2]: same text as responses[1] (r9) (bg)',
    ]);
  });
});

describe('planPackImport: updating a pack', () => {
  it('reports nothing to do when the file matches the database', () => {
    const cards = [
      storedCard({ type: 'prompt', importId: 'p1', text: 'Едно ___.', draw: 1 }),
      storedCard({
        type: 'response',
        importId: 'r1',
        text: 'Кафе',
        translations: { en: 'Coffee' },
      }),
    ];
    const plan = planPackImport(
      packFile({
        prompts: [{ id: 'p1', text: { bg: 'Едно ___.' }, draw: 1 }],
        responses: [{ id: 'r1', text: { bg: 'Кафе', en: 'Coffee' } }],
      }),
      storedPack(cards),
      cards.map((card) => ({ cardId: card.id, packSlug: 'office', locale: 'bg', text: card.text })),
    );
    expect(summarizePlan(plan)).toEqual({
      added: 0,
      changed: 0,
      retired: 0,
      unchanged: 2,
      warnings: 0,
      errors: 0,
    });
    expect(plan.packChanges).toEqual([]);
    expect(hasChanges(plan)).toBe(false);
  });

  it('compares text after normalizing what is stored', () => {
    const cards = [storedCard({ type: 'prompt', importId: 'p1', text: '  Едно   _____.' })];
    const plan = planPackImport(
      packFile({ prompts: [{ id: 'p1', text: { bg: 'Едно ___.' } }] }),
      storedPack(cards),
      [],
    );
    expect(plan.unchanged).toBe(1);
  });

  it('updates changed text, translations, draw and nsfw, and reactivates retired cards', () => {
    const prompt = storedCard({
      type: 'prompt',
      importId: 'p1',
      text: 'Старо ___.',
      translations: { en: 'Old ___.' },
    });
    const retired = storedCard({ type: 'response', importId: 'r1', text: 'Кафе', active: false });
    const plan = planPackImport(
      packFile({
        prompts: [{ id: 'p1', text: { bg: 'Ново ___.' }, draw: 2, nsfw: true }],
        responses: [{ id: 'r1', text: { bg: 'Кафе' } }],
      }),
      storedPack([prompt, retired]),
      [],
    );
    expect(plan.changed.map(({ cardId, fields }) => ({ cardId, fields }))).toEqual([
      { cardId: prompt.id, fields: ['text', 'translations', 'draw', 'nsfw'] },
      { cardId: retired.id, fields: ['active'] },
    ]);
    expect(plan.changed[0]?.card).toMatchObject({ text: 'Ново ___.', translations: {}, pick: 1 });
  });

  it('adds new ids, retires imported cards missing from the file, and leaves admin cards alone', () => {
    const kept = storedCard({ type: 'response', importId: 'r1', text: 'Кафе' });
    const dropped = storedCard({ type: 'response', importId: 'r2', text: 'Чай' });
    const alreadyRetired = storedCard({
      type: 'response',
      importId: 'r3',
      text: 'Вода',
      active: false,
    });
    const adminMade = storedCard({ type: 'response', text: 'Сок' });
    const plan = planPackImport(
      packFile({
        responses: [
          { id: 'r1', text: { bg: 'Кафе' } },
          { id: 'r4', text: { bg: 'Боза' } },
        ],
      }),
      storedPack([kept, dropped, alreadyRetired, adminMade]),
      [],
    );
    expect(plan.added.map((card) => card.importId)).toEqual(['r4']);
    expect(plan.retired).toEqual([
      { cardId: dropped.id, importId: 'r2', type: 'response', text: 'Чай' },
    ]);
    expect(plan.unchanged).toBe(1);
  });

  it('counts a plain-string card that matches a card in the pack as unchanged', () => {
    const imported = storedCard({ type: 'response', importId: 'r1', text: 'Кафе.' });
    const adminMade = storedCard({ type: 'response', text: 'Чай' });
    const plan = planPackImport(
      packFile({ responses: ['кафе', 'Чай!', 'Боза'] }),
      storedPack([imported, adminMade]),
      [],
    );
    expect(plan.unchanged).toBe(2);
    expect(plan.retired).toEqual([]);
    expect(plan.added.map((card) => [card.importId, card.text])).toEqual([['r2', 'Боза']]);
  });

  it('reactivates a retired card a plain-string card matches, without touching its text', () => {
    const retired = storedCard({
      type: 'response',
      importId: 'r1',
      text: 'Кафе.',
      translations: { en: 'Coffee' },
      active: false,
    });
    const plan = planPackImport(packFile({ responses: ['кафе'] }), storedPack([retired]), []);
    expect(plan.changed).toEqual([
      {
        cardId: retired.id,
        fields: ['active'],
        card: expect.objectContaining({
          importId: 'r1',
          text: 'Кафе.',
          translations: { en: 'Coffee' },
        }),
      },
    ]);
  });

  it('matches a plain-string card only to a card of the same type, once', () => {
    const prompt = storedCard({ type: 'prompt', importId: 'p1', text: 'Кафе ___' });
    const plan = planPackImport(
      packFile({ prompts: ['Кафе ___', 'Кафе ___'] }),
      storedPack([prompt]),
      [],
    );
    expect(plan.unchanged).toBe(1);
    expect(plan.added.map((card) => card.importId)).toEqual(['p2']);
  });

  it('does not reuse the id of a retired card for a new one', () => {
    const retired = storedCard({ type: 'response', importId: 'r1', text: 'Стар', active: false });
    const plan = planPackImport(packFile({ responses: ['Нов'] }), storedPack([retired]), []);
    expect(plan.added.map((card) => card.importId)).toEqual(['r2']);
  });

  it('refuses to change a card from prompt to response', () => {
    const prompt = storedCard({ type: 'prompt', importId: 'x1', text: 'Едно ___.' });
    const plan = planPackImport(
      packFile({ responses: [{ id: 'x1', text: { bg: 'Кафе' } }] }),
      storedPack([prompt]),
      [],
    );
    expect(plan.errors).toEqual([
      `responses[0] (x1): card "x1" is a prompt in the database (#${prompt.id}); its type cannot change`,
    ]);
    expect(plan.added).toEqual([]);
  });

  it("lists the pack's changed fields", () => {
    const plan = planPackImport(
      packFile({
        pack: {
          slug: 'office',
          name: { bg: 'Офис' },
          description: { bg: 'Срещи.' },
          nsfw: true,
          sortOrder: 3,
        },
      }),
      storedPack([]),
      [],
    );
    expect(plan.packChanges).toEqual(['name', 'description', 'nsfw', 'sortOrder', 'translations']);
    expect(hasChanges(plan)).toBe(true);
  });

  it('warns only about duplicates the import brings in, never a card against itself', () => {
    const card = storedCard({ type: 'response', importId: 'r1', text: 'Кафе' });
    const active: ActiveCardText[] = [
      { cardId: card.id, packSlug: 'office', locale: 'bg', text: 'Кафе' },
      { cardId: 1, packSlug: 'base', locale: 'bg', text: 'Чай' },
    ];
    const plan = planPackImport(
      packFile({ responses: [{ id: 'r1', text: { bg: 'Чай' } }] }),
      storedPack([card]),
      active,
    );
    expect(plan.warnings).toEqual(['responses[0] (r1): same text as card #1 in pack "base" (bg)']);
  });
});
