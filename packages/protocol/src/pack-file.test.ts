import { describe, expect, it } from 'vitest';
import { localeSchema } from './game';
import {
  PACK_FILE_MAX_BYTES,
  PACK_FILE_MAX_CARDS,
  PACK_FILE_UPGRADES,
  PACK_FORMAT,
  PACK_FORMAT_VERSION,
  type PackFileUpgrade,
  packFileJsonSchema,
  packFileSchema,
  parsePackFile,
  parsePackFileText,
  upgradePackFile,
} from './pack-file';

function file(overrides: Record<string, unknown> = {}) {
  return {
    format: PACK_FORMAT,
    version: PACK_FORMAT_VERSION,
    pack: { slug: 'office', name: { bg: 'Офисът', en: 'The Office' } },
    prompts: [{ id: 'p1', text: { bg: 'Шефът ми каза, че повишението зависи от ___.' } }],
    responses: [{ id: 'r1', text: { bg: 'Кафемашината на третия етаж' } }],
    ...overrides,
  };
}

function errorsOf(input: unknown): string[] {
  const result = parsePackFile(input);
  if (result.ok) throw new Error('expected the file to be refused');
  return result.errors;
}

describe('parsePackFile', () => {
  it('reads the example from the spec, with defaults filled in', () => {
    const result = parsePackFile({
      $schema: 'https://example.com/pack.schema.json',
      ...file({
        prompts: [
          { id: 'p1', text: { bg: 'Шефът ми каза, че повишението зависи от ___.' } },
          { id: 'p2', text: { bg: '___ + ___ = годишна оценка.' }, draw: 1, nsfw: true },
        ],
        responses: [
          { id: 'r1', text: { bg: 'Кафемашината на третия етаж' } },
          'Колега, който отговаря на всички',
        ],
      }),
    });
    expect(result).toEqual({
      ok: true,
      file: {
        $schema: 'https://example.com/pack.schema.json',
        format: PACK_FORMAT,
        version: 1,
        pack: {
          slug: 'office',
          name: { bg: 'Офисът', en: 'The Office' },
          nsfw: false,
          sortOrder: 0,
        },
        prompts: [
          { id: 'p1', text: { bg: 'Шефът ми каза, че повишението зависи от ___.' }, draw: 0 },
          { id: 'p2', text: { bg: '___ + ___ = годишна оценка.' }, draw: 1, nsfw: true },
        ],
        responses: [
          { id: 'r1', text: { bg: 'Кафемашината на третия етаж' } },
          { text: { bg: 'Колега, който отговаря на всички' } },
        ],
      },
    });
  });

  it('normalizes card text like the admin does', () => {
    const result = parsePackFile(file({ prompts: ['  Баба   ми обича _____.  '], responses: [] }));
    expect(result.ok && result.file.prompts[0]?.text.bg).toBe('Баба ми обича ___.');
  });

  it('defaults missing card lists to empty', () => {
    const { prompts: _p, responses: _r, ...bare } = file();
    const result = parsePackFile(bare);
    expect(result.ok && [result.file.prompts, result.file.responses]).toEqual([[], []]);
  });

  it('names the card and the locales when blanks differ between locales', () => {
    expect(
      errorsOf(
        file({
          prompts: [
            { id: 'p1', text: { bg: 'Едно ___.' } },
            { id: 'p5', text: { bg: '___ и ___.', en: 'Only ___.' } },
          ],
        }),
      ),
    ).toEqual(['prompts[1] (p5): 2 blanks in bg, 1 blanks in en']);
  });

  it('needs 1 to 3 blanks in a prompt', () => {
    expect(errorsOf(file({ prompts: ['Без празно място.'] }))).toEqual([
      'prompts[0]: a prompt needs 1 to 3 ___ blanks, this one has 0',
    ]);
    expect(errorsOf(file({ prompts: ['___ ___ ___ ___'] }))[0]).toContain('this one has 4');
  });

  it('refuses blanks in a response', () => {
    expect(errorsOf(file({ responses: [{ id: 'r9', text: { bg: 'Нещо ___' } }] }))).toEqual([
      'responses[0] (r9): a response has no ___ blanks (bg)',
    ]);
  });

  it('requires Bulgarian text and rejects unknown locales and keys', () => {
    expect(errorsOf(file({ responses: [{ id: 'r1', text: { en: 'Only English' } }] }))[0]).toMatch(
      /^responses\[0\] \(r1\) text\.bg: /,
    );
    expect(errorsOf(file({ responses: [{ text: { bg: 'Да', de: 'Ja' } }] }))[0]).toMatch(
      /^responses\[0\] text: /,
    );
    expect(errorsOf(file({ responses: [{ text: { bg: 'Да' }, draw: 1 }] }))[0]).toMatch(
      /^responses\[0\]: /,
    );
    expect(errorsOf(file({ extra: true }))[0]).toMatch(/Unrecognized key/);
  });

  it('refuses an id used twice in the pack, across prompts and responses', () => {
    expect(errorsOf(file({ responses: [{ id: 'p1', text: { bg: 'Кафе' } }] }))).toEqual([
      'responses[0] (p1): id "p1" is already used by prompts[0]',
    ]);
  });

  it('checks the slug', () => {
    expect(errorsOf(file({ pack: { slug: 'Офис', name: { bg: 'Офис' } } }))[0]).toMatch(
      /^pack\.slug: /,
    );
  });

  it(`holds at most ${PACK_FILE_MAX_CARDS} cards`, () => {
    const responses = Array.from({ length: PACK_FILE_MAX_CARDS }, (_, n) => `Отговор ${n}`);
    expect(errorsOf(file({ responses }))).toEqual([
      `${PACK_FILE_MAX_CARDS + 1} cards; a file holds at most ${PACK_FILE_MAX_CARDS}`,
    ]);
  });

  it('refuses something that is not a pack file', () => {
    expect(parsePackFile({ questionCards: [] })).toMatchObject({
      ok: false,
      failure: 'notAPackFile',
    });
    expect(parsePackFile([])).toMatchObject({ ok: false, failure: 'notAPackFile' });
  });

  it('refuses a newer version with a clear message instead of reading part of it', () => {
    const result = parsePackFile(file({ version: PACK_FORMAT_VERSION + 1, cards: 'new shape' }));
    expect(result).toEqual({
      ok: false,
      failure: 'needsNewerServer',
      errors: [
        `this file needs a newer server: it uses format version ${PACK_FORMAT_VERSION + 1}, this server reads up to version ${PACK_FORMAT_VERSION}`,
      ],
    });
  });

  it('refuses a version that is not a whole number from 1', () => {
    for (const version of [0, 1.5, '1', undefined]) {
      expect(parsePackFile(file({ version }))).toMatchObject({ failure: 'unknownVersion' });
    }
  });
});

describe('upgradePackFile', () => {
  const v1ToV2: PackFileUpgrade = ({ cards, ...rest }) => ({ ...rest, responses: cards });
  const v2ToV3: PackFileUpgrade = (raw) => ({ ...raw, upgradedTo3: true });
  const versions = { latest: 3, upgrades: { 1: v1ToV2, 2: v2ToV3 } };

  it('has a step from every older version to the latest', () => {
    for (let version = 1; version < PACK_FORMAT_VERSION; version++) {
      expect(PACK_FILE_UPGRADES[version]).toBeTypeOf('function');
    }
  });

  it('leaves a file of the latest version as it is', () => {
    const input = file();
    expect(upgradePackFile(input)).toEqual({ ok: true, file: input });
  });

  it('upgrades step by step, setting the version after each step', () => {
    const result = upgradePackFile({ format: PACK_FORMAT, version: 1, cards: ['a'] }, versions);
    expect(result).toEqual({
      ok: true,
      file: { format: PACK_FORMAT, version: 3, responses: ['a'], upgradedTo3: true },
    });
    expect(upgradePackFile({ format: PACK_FORMAT, version: 2 }, versions)).toEqual({
      ok: true,
      file: { format: PACK_FORMAT, version: 3, upgradedTo3: true },
    });
  });

  it('refuses a version with a missing step and one newer than the latest', () => {
    expect(
      upgradePackFile({ format: PACK_FORMAT, version: 1 }, { latest: 3, upgrades: { 2: v2ToV3 } }),
    ).toMatchObject({ ok: false, failure: 'unknownVersion' });
    expect(upgradePackFile({ format: PACK_FORMAT, version: 4 }, versions)).toMatchObject({
      ok: false,
      failure: 'needsNewerServer',
    });
  });
});

describe('parsePackFileText', () => {
  it('parses JSON text', () => {
    expect(parsePackFileText(JSON.stringify(file())).ok).toBe(true);
  });

  it('refuses invalid JSON', () => {
    expect(parsePackFileText('{ "format": ')).toMatchObject({ ok: false, failure: 'notJson' });
  });

  it('refuses a file over the size limit before parsing it', () => {
    const text = `"${'я'.repeat(PACK_FILE_MAX_BYTES / 2)}"`;
    expect(parsePackFileText(text)).toMatchObject({ ok: false, failure: 'tooLarge' });
  });
});

describe('packFileJsonSchema', () => {
  const schema = packFileJsonSchema() as {
    $schema: string;
    properties: Record<string, { const?: unknown }>;
    required: string[];
  };

  it('describes the input form of the latest version', () => {
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.properties.format?.const).toBe(PACK_FORMAT);
    expect(schema.properties.version?.const).toBe(PACK_FORMAT_VERSION);
    expect(schema.required).toEqual(expect.arrayContaining(['format', 'version', 'pack']));
    expect(schema.required).not.toContain('prompts');
  });

  it('is plain JSON', () => {
    expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
  });

  it('knows every locale', () => {
    const json = JSON.stringify(schema);
    for (const locale of localeSchema.options) expect(json).toContain(`"${locale}"`);
  });

  it('parses its own writer type', () => {
    expect(packFileSchema.safeParse(file()).success).toBe(true);
  });
});
