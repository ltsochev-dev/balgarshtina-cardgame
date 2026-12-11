import { z } from 'zod';
import { CARD_BLANK, countBlanks, MAX_PROMPT_BLANKS, normalizeCardText } from './card-request';
import { type Locale, localeSchema } from './game';

export const PACK_FORMAT = 'balgarshtina.pack';
export const PACK_FORMAT_VERSION = 1;
export const PACK_FILE_MAX_BYTES = 2 * 1024 * 1024;
export const PACK_FILE_MAX_CARDS = 5000;
export const PACK_CARD_ID_MAX_LENGTH = 64;
export const PACK_CARD_TEXT_MAX_LENGTH = 300;
export const PACK_MAX_DRAW = 3;
export const PACK_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const PACK_TEXT_LOCALE: Locale = 'bg';
export const PACK_SCHEMA_PATH = '/pack.schema.json';

const cardTextSchema = z
  .string()
  .transform(normalizeCardText)
  .pipe(z.string().min(1).max(PACK_CARD_TEXT_MAX_LENGTH));

export function normalizePackText(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/gu, ' ').trim();
}

const packTextSchema = z.string().transform(normalizePackText).pipe(z.string().min(1).max(500));

/** Text per locale. Bulgarian is required: it goes into `cards.text`. A missing locale means "not in that language". */
const cardTextsSchema = z.strictObject({ bg: cardTextSchema, en: cardTextSchema.optional() });
export type PackCardTexts = z.output<typeof cardTextsSchema>;

const cardIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(PACK_CARD_ID_MAX_LENGTH)
  .describe('Stable id of the card inside this pack, so a second import updates it');

const promptObjectSchema = z.strictObject({
  id: cardIdSchema.optional(),
  text: cardTextsSchema,
  draw: z
    .number()
    .int()
    .min(0)
    .max(PACK_MAX_DRAW)
    .default(0)
    .describe('Extra cards dealt to each player before they answer'),
  nsfw: z.boolean().optional().describe("18+; defaults to the pack's nsfw"),
});

const responseObjectSchema = z.strictObject({
  id: cardIdSchema.optional(),
  text: cardTextsSchema,
  nsfw: z.boolean().optional().describe("18+; defaults to the pack's nsfw"),
});

export type PackFilePrompt = z.output<typeof promptObjectSchema>;
export type PackFileResponse = z.output<typeof responseObjectSchema>;

function textsOf(card: { text: Record<string, string | undefined> }): [Locale, string][] {
  return localeSchema.options.flatMap((locale) => {
    const text = card.text[locale];
    return text === undefined ? [] : [[locale, text] as [Locale, string]];
  });
}

const plainPrompt = cardTextSchema.transform(
  (text): PackFilePrompt => ({ text: { bg: text }, draw: 0 }),
);
const plainResponse = cardTextSchema.transform(
  (text): PackFileResponse => ({ text: { bg: text } }),
);

const promptSchema = z.union([plainPrompt, promptObjectSchema]).superRefine((card, ctx) => {
  const blanks = textsOf(card).map(([locale, text]) => ({ locale, count: countBlanks(text) }));
  const counts = new Set(blanks.map((entry) => entry.count));
  if (counts.size > 1) {
    ctx.addIssue({
      code: 'custom',
      message: blanks
        .map((entry, index) => `${entry.count}${index === 0 ? ' blanks' : ''} in ${entry.locale}`)
        .join(', '),
    });
    return;
  }
  const [count = 0] = counts;
  if (count < 1 || count > MAX_PROMPT_BLANKS) {
    ctx.addIssue({
      code: 'custom',
      message: `a prompt needs 1 to ${MAX_PROMPT_BLANKS} ${CARD_BLANK} blanks, this one has ${count}`,
    });
  }
});

const responseSchema = z.union([plainResponse, responseObjectSchema]).superRefine((card, ctx) => {
  for (const [locale, text] of textsOf(card)) {
    if (countBlanks(text) > 0) {
      ctx.addIssue({
        code: 'custom',
        message: `a response has no ${CARD_BLANK} blanks (${locale})`,
      });
    }
  }
});

const packSchema = z.strictObject({
  slug: z.string().min(1).max(64).regex(PACK_SLUG_PATTERN, {
    message: 'lower-case Latin letters and digits, words joined by "-"',
  }),
  name: z.strictObject({ bg: packTextSchema, en: packTextSchema.optional() }),
  description: z
    .strictObject({ bg: packTextSchema.optional(), en: packTextSchema.optional() })
    .optional(),
  nsfw: z.boolean().default(false),
  sortOrder: z.number().int().min(-1_000_000).max(1_000_000).default(0),
});

/**
 * The latest version of the pack file format. Older versions are upgraded to it before this schema
 * runs (`parsePackFile`). Card ids share one namespace per pack, because `cards.import_id` is unique
 * per pack whatever the card's type.
 */
export const packFileSchema = z
  .strictObject({
    $schema: z.string().optional(),
    format: z.literal(PACK_FORMAT),
    version: z.literal(PACK_FORMAT_VERSION),
    pack: packSchema,
    prompts: z.array(promptSchema).default([]),
    responses: z.array(responseSchema).default([]),
  })
  .superRefine((file, ctx) => {
    const total = file.prompts.length + file.responses.length;
    if (total > PACK_FILE_MAX_CARDS) {
      ctx.addIssue({
        code: 'custom',
        message: `${total} cards; a file holds at most ${PACK_FILE_MAX_CARDS}`,
      });
    }
    const firstUse = new Map<string, string>();
    const check = (list: 'prompts' | 'responses', cards: { id?: string | undefined }[]) => {
      for (const [index, card] of cards.entries()) {
        if (card.id === undefined) continue;
        const earlier = firstUse.get(card.id);
        if (earlier) {
          ctx.addIssue({
            code: 'custom',
            path: [list, index],
            message: `id "${card.id}" is already used by ${earlier}`,
          });
        } else {
          firstUse.set(card.id, `${list}[${index}]`);
        }
      }
    };
    check('prompts', file.prompts);
    check('responses', file.responses);
  });

export type PackFile = z.output<typeof packFileSchema>;
/** What a writer (export, drafts) produces: the latest version, defaults may be left out. */
export type PackFileInput = z.input<typeof packFileSchema>;

type RawFile = Record<string, unknown>;
export type PackFileUpgrade = (file: RawFile) => RawFile;

/**
 * `PACK_FILE_UPGRADES[n]` turns a version n file into version n + 1. Each format change that an old
 * importer could not read bumps `PACK_FORMAT_VERSION` and adds one pure, tested step here.
 */
export const PACK_FILE_UPGRADES: Readonly<Record<number, PackFileUpgrade>> = {};

export type PackFileFailure =
  | 'tooLarge'
  | 'notJson'
  | 'notAPackFile'
  | 'unknownVersion'
  | 'needsNewerServer'
  | 'invalid';

export type PackFileResult =
  | { ok: true; file: PackFile }
  | { ok: false; failure: PackFileFailure; errors: string[] };

export interface PackFormatVersions {
  latest: number;
  upgrades: Readonly<Record<number, PackFileUpgrade>>;
}

const CURRENT_VERSIONS: PackFormatVersions = {
  latest: PACK_FORMAT_VERSION,
  upgrades: PACK_FILE_UPGRADES,
};

function isRecord(value: unknown): value is RawFile {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function failure(kind: PackFileFailure, message: string): PackFileResult {
  return { ok: false, failure: kind, errors: [message] };
}

export type UpgradeResult =
  | { ok: true; file: RawFile }
  | { ok: false; failure: PackFileFailure; errors: string[] };

/** Upgrades a file one version at a time to `versions.latest`; refuses versions it does not know. */
export function upgradePackFile(
  input: unknown,
  versions: PackFormatVersions = CURRENT_VERSIONS,
): UpgradeResult {
  if (!isRecord(input) || input.format !== PACK_FORMAT) {
    return {
      ok: false,
      failure: 'notAPackFile',
      errors: [`not a pack file: "format" must be "${PACK_FORMAT}"`],
    };
  }
  const version = input.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return {
      ok: false,
      failure: 'unknownVersion',
      errors: ['version: must be a whole number from 1'],
    };
  }
  if (version > versions.latest) {
    return {
      ok: false,
      failure: 'needsNewerServer',
      errors: [
        `this file needs a newer server: it uses format version ${version}, this server reads up to version ${versions.latest}`,
      ],
    };
  }
  let file = input;
  for (let from = version; from < versions.latest; from++) {
    const upgrade = versions.upgrades[from];
    if (!upgrade) {
      return {
        ok: false,
        failure: 'unknownVersion',
        errors: [`version ${from} cannot be upgraded: no step to version ${from + 1}`],
      };
    }
    file = { ...upgrade(file), version: from + 1 };
  }
  return { ok: true, file };
}

function labelOf(raw: unknown, path: readonly PropertyKey[]): { label: string; rest: string } {
  const [list, index, ...rest] = path;
  if ((list === 'prompts' || list === 'responses') && typeof index === 'number') {
    const card = isRecord(raw) && Array.isArray(raw[list]) ? raw[list][index] : undefined;
    const id = isRecord(card) && typeof card.id === 'string' ? ` (${card.id})` : '';
    return { label: `${list}[${index}]${id}`, rest: rest.map(String).join('.') };
  }
  return { label: path.map(String).join('.'), rest: '' };
}

/**
 * A card is a string or an object, so zod reports a bad card as a failed union. The branch to report
 * is the one whose problems are not "this is the wrong JSON type".
 */
function flattenUnions(issues: readonly z.core.$ZodIssue[]): z.core.$ZodIssue[] {
  return issues.flatMap((issue) => {
    if (issue.code !== 'invalid_union' || issue.errors.length === 0) return [issue];
    const branches = issue.errors.filter(
      (branch) => !branch.some((inner) => inner.code === 'invalid_type' && inner.path.length === 0),
    );
    const chosen = branches[0] ?? issue.errors[0] ?? [];
    return flattenUnions(
      chosen.map((inner) => ({ ...inner, path: [...issue.path, ...inner.path] })),
    );
  });
}

/** One line per problem, naming the card: `prompts[4] (p5): 2 blanks in bg, 1 in en`. */
export function describePackFileIssues(raw: unknown, error: z.ZodError): string[] {
  return flattenUnions(error.issues).map((issue) => {
    const { label, rest } = labelOf(raw, issue.path);
    const where = [label, rest].filter(Boolean).join(' ');
    return where ? `${where}: ${issue.message}` : issue.message;
  });
}

/** Checks a parsed JSON value: format, version (upgrading older ones), then the latest schema. */
export function parsePackFile(
  input: unknown,
  versions: PackFormatVersions = CURRENT_VERSIONS,
): PackFileResult {
  const upgraded = upgradePackFile(input, versions);
  if (!upgraded.ok) return upgraded;
  const parsed = packFileSchema.safeParse(upgraded.file);
  if (!parsed.success) {
    return {
      ok: false,
      failure: 'invalid',
      errors: describePackFileIssues(upgraded.file, parsed.error),
    };
  }
  return { ok: true, file: parsed.data };
}

/** Reads a pack file's text: the size limit is checked before parsing. */
export function parsePackFileText(text: string): PackFileResult {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > PACK_FILE_MAX_BYTES) {
    return failure(
      'tooLarge',
      `the file is ${bytes} bytes; a pack file is at most ${PACK_FILE_MAX_BYTES} bytes`,
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return failure(
      'notJson',
      `not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return parsePackFile(json);
}

/** The JSON Schema served at `/pack.schema.json`, so editors check and complete a file that sets `$schema`. */
export function packFileJsonSchema(): Record<string, unknown> {
  return {
    ...z.toJSONSchema(packFileSchema, { io: 'input', target: 'draft-2020-12' }),
    title: 'Българщина pack file',
  };
}
