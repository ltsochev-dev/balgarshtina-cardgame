import {
  type CardType,
  countBlanks,
  type Locale,
  normalizeCardText,
  normalizePackText,
  PACK_TEXT_LOCALE,
  type PackFile,
  type PackFilePrompt,
  type PackFileResponse,
} from '@balgarshtina/protocol';
import { cardMatchKey } from './match-key';

export type Translations = Partial<Record<Locale, string>>;

export interface PackTranslation {
  name: string | null;
  description: string | null;
}

export interface StoredCard {
  id: number;
  importId: string | null;
  type: CardType;
  text: string;
  translations: Translations;
  draw: number;
  nsfw: boolean;
  active: boolean;
}

export interface StoredPack {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  nsfw: boolean;
  sortOrder: number;
  translations: Partial<Record<Locale, PackTranslation>>;
  cards: StoredCard[];
}

/** An active card's text in one locale, from any pack: duplicates are warned about. */
export interface ActiveCardText {
  cardId: number;
  packSlug: string;
  locale: Locale;
  text: string;
}

export interface PlannedCard {
  /** Null only for an admin-made card that a plain-string card matched; it keeps having none. */
  importId: string | null;
  type: CardType;
  text: string;
  translations: Translations;
  pick: number | null;
  draw: number;
  nsfw: boolean;
  /** Where the card is in the file: `prompts[4] (p5)`. */
  source: string;
}

export interface PackValues {
  slug: string;
  name: string;
  description: string | null;
  nsfw: boolean;
  sortOrder: number;
  translations: Partial<Record<Locale, PackTranslation>>;
}

export type CardField = 'text' | 'translations' | 'draw' | 'nsfw' | 'active';
export type PackField = 'name' | 'description' | 'nsfw' | 'sortOrder' | 'translations';

export interface CardChange {
  cardId: number;
  card: PlannedCard;
  fields: CardField[];
}

export interface RetiredCard {
  cardId: number;
  importId: string;
  type: CardType;
  text: string;
}

export interface PackPlan {
  mode: 'create' | 'update';
  packId: number | null;
  pack: PackValues;
  packChanges: PackField[];
  added: PlannedCard[];
  changed: CardChange[];
  retired: RetiredCard[];
  unchanged: number;
  warnings: string[];
  errors: string[];
}

export interface PlanSummary {
  added: number;
  changed: number;
  retired: number;
  unchanged: number;
  warnings: number;
  errors: number;
}

const ID_PREFIX: Record<CardType, string> = { prompt: 'p', response: 'r' };

interface FileEntry {
  type: CardType;
  card: PackFilePrompt | PackFileResponse;
  source: string;
}

function entriesOf(file: PackFile): FileEntry[] {
  const label = (list: string, index: number, id: string | undefined) =>
    `${list}[${index}]${id === undefined ? '' : ` (${id})`}`;
  return [
    ...file.prompts.map((card, index) => ({
      type: 'prompt' as const,
      card,
      source: label('prompts', index, card.id),
    })),
    ...file.responses.map((card, index) => ({
      type: 'response' as const,
      card,
      source: label('responses', index, card.id),
    })),
  ];
}

function translationsOf(text: Record<string, string | undefined>): Translations {
  const translations: Translations = {};
  for (const [locale, value] of Object.entries(text)) {
    if (locale !== PACK_TEXT_LOCALE && value !== undefined) translations[locale as Locale] = value;
  }
  return translations;
}

function sameRecord<T>(
  left: Partial<Record<string, T>>,
  right: Partial<Record<string, T>>,
  same: (a: T, b: T) => boolean,
): boolean {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    const a = left[key];
    const b = right[key];
    if (a === undefined || b === undefined) {
      if (a !== b) return false;
    } else if (!same(a, b)) {
      return false;
    }
  }
  return true;
}

const normalizedTranslations = (translations: Translations): Translations =>
  Object.fromEntries(
    Object.entries(translations).map(([locale, text]) => [locale, normalizeCardText(text ?? '')]),
  );

function packValuesOf(file: PackFile): PackValues {
  const { pack } = file;
  const translations: Partial<Record<Locale, PackTranslation>> = {};
  for (const [locale, name] of Object.entries(pack.name)) {
    if (locale === PACK_TEXT_LOCALE) continue;
    translations[locale as Locale] = { name: name ?? null, description: null };
  }
  for (const [locale, description] of Object.entries(pack.description ?? {})) {
    if (locale === PACK_TEXT_LOCALE || description === undefined) continue;
    const existing = translations[locale as Locale];
    translations[locale as Locale] = { name: existing?.name ?? null, description };
  }
  return {
    slug: pack.slug,
    name: pack.name.bg,
    description: pack.description?.bg ?? null,
    nsfw: pack.nsfw,
    sortOrder: pack.sortOrder,
    translations,
  };
}

const orNull = (text: string | null) => (text === null ? null : normalizePackText(text));

function packChanges(stored: StoredPack, values: PackValues): PackField[] {
  const changes: PackField[] = [];
  if (normalizePackText(stored.name) !== values.name) changes.push('name');
  if (orNull(stored.description) !== values.description) changes.push('description');
  if (stored.nsfw !== values.nsfw) changes.push('nsfw');
  if (stored.sortOrder !== values.sortOrder) changes.push('sortOrder');
  const sameTranslation = (a: PackTranslation, b: PackTranslation) =>
    orNull(a.name) === b.name && orNull(a.description) === b.description;
  if (!sameRecord(stored.translations, values.translations, sameTranslation)) {
    changes.push('translations');
  }
  return changes;
}

function cardChanges(stored: StoredCard, card: PlannedCard): CardField[] {
  const fields: CardField[] = [];
  if (normalizeCardText(stored.text) !== card.text) fields.push('text');
  const same = (a: string, b: string) => a === b;
  if (!sameRecord(normalizedTranslations(stored.translations), card.translations, same)) {
    fields.push('translations');
  }
  if (stored.draw !== card.draw) fields.push('draw');
  if (stored.nsfw !== card.nsfw) fields.push('nsfw');
  if (!stored.active) fields.push('active');
  return fields;
}

function storedAsPlanned(stored: StoredCard, source: string): PlannedCard {
  return {
    importId: stored.importId,
    type: stored.type,
    text: stored.text,
    translations: stored.translations,
    pick: stored.type === 'prompt' ? countBlanks(stored.text) : null,
    draw: stored.draw,
    nsfw: stored.nsfw,
    source,
  };
}

/** The next unused `p<n>` / `r<n>`; `used` holds every id in the file and the pack, retired cards too. */
function idAssigner(used: Set<string>) {
  const next: Record<CardType, number> = { prompt: 1, response: 1 };
  return (type: CardType): string => {
    for (;;) {
      const id = `${ID_PREFIX[type]}${next[type]++}`;
      if (!used.has(id)) {
        used.add(id);
        return id;
      }
    }
  };
}

/** Candidates for a plain-string card: active cards first, then imported ones, then the oldest. */
function rankCandidates(cards: StoredCard[]): StoredCard[] {
  return [...cards].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      Number(b.importId !== null) - Number(a.importId !== null) ||
      a.id - b.id,
  );
}

function duplicateWarnings(
  cards: { card: PlannedCard; self: number | null }[],
  activeTexts: ActiveCardText[],
  ignored: Set<number>,
): string[] {
  const index = new Map<string, ActiveCardText[]>();
  for (const entry of activeTexts) {
    if (ignored.has(entry.cardId)) continue;
    const key = `${entry.locale}:${cardMatchKey(entry.text)}`;
    index.set(key, [...(index.get(key) ?? []), entry]);
  }
  const warnings: string[] = [];
  const inFile = new Map<string, string>();
  for (const { card, self } of cards) {
    const texts: [Locale, string][] = [
      [PACK_TEXT_LOCALE, card.text],
      ...(Object.entries(card.translations) as [Locale, string][]),
    ];
    for (const [locale, text] of texts) {
      const key = `${locale}:${cardMatchKey(text)}`;
      const earlier = inFile.get(key);
      if (earlier) warnings.push(`${card.source}: same text as ${earlier} (${locale})`);
      else inFile.set(key, card.source);
      for (const match of index.get(key) ?? []) {
        if (match.cardId === self) continue;
        warnings.push(
          `${card.source}: same text as card #${match.cardId} in pack "${match.packSlug}" (${locale})`,
        );
      }
    }
  }
  return warnings;
}

/**
 * Works out what importing `file` would do, without touching the database. `stored` is the pack
 * with the file's slug, or null to create it. The file wins on update: cards are matched by id,
 * changed ones are overwritten, every listed card ends up active, and imported cards missing from
 * the file are retired. Cards made in the admin are left alone, unless a plain-string card matches
 * one by text.
 */
export function planPackImport(
  file: PackFile,
  stored: StoredPack | null,
  activeTexts: ActiveCardText[],
): PackPlan {
  const pack = packValuesOf(file);
  const entries = entriesOf(file);
  const storedCards = stored?.cards ?? [];
  const errors: string[] = [];

  const used = new Set<string>();
  for (const { card } of entries) if (card.id !== undefined) used.add(card.id);
  for (const card of storedCards) if (card.importId !== null) used.add(card.importId);
  const assignId = idAssigner(used);

  const byImportId = new Map(
    storedCards.flatMap((card) => (card.importId === null ? [] : [[card.importId, card] as const])),
  );
  const claimed = new Set<number>();
  const matched = new Map<FileEntry, StoredCard>();
  const refused = new Set<FileEntry>();

  for (const entry of entries) {
    if (entry.card.id === undefined) continue;
    const existing = byImportId.get(entry.card.id);
    if (!existing) continue;
    if (existing.type !== entry.type) {
      errors.push(
        `${entry.source}: card "${entry.card.id}" is a ${existing.type} in the database (#${existing.id}); its type cannot change`,
      );
      refused.add(entry);
      continue;
    }
    claimed.add(existing.id);
    matched.set(entry, existing);
  }

  const byText = new Map<string, StoredCard[]>();
  for (const card of storedCards) {
    if (claimed.has(card.id)) continue;
    const key = `${card.type}:${cardMatchKey(card.text)}`;
    byText.set(key, [...(byText.get(key) ?? []), card]);
  }
  const plainMatched = new Set<FileEntry>();
  for (const entry of entries) {
    if (entry.card.id !== undefined) continue;
    const key = `${entry.type}:${cardMatchKey(entry.card.text.bg)}`;
    const candidate = rankCandidates(byText.get(key) ?? []).find((card) => !claimed.has(card.id));
    if (!candidate) continue;
    claimed.add(candidate.id);
    matched.set(entry, candidate);
    plainMatched.add(entry);
  }

  const added: PlannedCard[] = [];
  const changed: CardChange[] = [];
  const checkedForDuplicates: { card: PlannedCard; self: number | null }[] = [];
  let unchanged = 0;

  for (const entry of entries) {
    if (refused.has(entry)) continue;
    const existing = matched.get(entry);
    if (existing && plainMatched.has(entry)) {
      const card = storedAsPlanned(existing, entry.source);
      if (existing.active) unchanged++;
      else changed.push({ cardId: existing.id, card, fields: ['active'] });
      continue;
    }
    const { card } = entry;
    const isPrompt = entry.type === 'prompt';
    const planned: PlannedCard = {
      importId: card.id ?? (existing ? existing.importId : null) ?? assignId(entry.type),
      type: entry.type,
      text: card.text.bg,
      translations: translationsOf(card.text),
      pick: isPrompt ? countBlanks(card.text.bg) : null,
      draw: isPrompt && 'draw' in card ? card.draw : 0,
      nsfw: card.nsfw ?? pack.nsfw,
      source: entry.source,
    };
    if (!existing) {
      added.push(planned);
      checkedForDuplicates.push({ card: planned, self: null });
      continue;
    }
    const fields = cardChanges(existing, planned);
    if (fields.length === 0) {
      unchanged++;
      continue;
    }
    changed.push({ cardId: existing.id, card: planned, fields });
    if (fields.includes('text') || fields.includes('translations')) {
      checkedForDuplicates.push({ card: planned, self: existing.id });
    }
  }

  const retired: RetiredCard[] = storedCards.flatMap((card) =>
    card.importId !== null && card.active && !claimed.has(card.id)
      ? [{ cardId: card.id, importId: card.importId, type: card.type, text: card.text }]
      : [],
  );

  return {
    mode: stored ? 'update' : 'create',
    packId: stored?.id ?? null,
    pack,
    packChanges: stored ? packChanges(stored, pack) : [],
    added,
    changed,
    retired,
    unchanged,
    warnings: duplicateWarnings(
      checkedForDuplicates,
      activeTexts,
      new Set(retired.map((card) => card.cardId)),
    ),
    errors,
  };
}

export function summarizePlan(plan: PackPlan): PlanSummary {
  return {
    added: plan.added.length,
    changed: plan.changed.length,
    retired: plan.retired.length,
    unchanged: plan.unchanged,
    warnings: plan.warnings.length,
    errors: plan.errors.length,
  };
}

export function hasChanges(plan: PackPlan): boolean {
  return (
    plan.mode === 'create' ||
    plan.packChanges.length > 0 ||
    plan.added.length > 0 ||
    plan.changed.length > 0 ||
    plan.retired.length > 0
  );
}
