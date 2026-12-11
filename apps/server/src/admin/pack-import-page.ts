import { PACK_FILE_MAX_BYTES, type PackFile, parsePackFileText } from '@balgarshtina/protocol';
import type { PackImportOptions, PackImportResult } from '../cards/pack-import';
import { hasChanges, type PackPlan, type PlanSummary, summarizePlan } from '../cards/pack-plan';
import type { PageRequest } from './live-rooms';

/** JSON escapes and two-byte Cyrillic can double a file's size on the way in. */
export const PACK_IMPORT_BODY_LIMIT_BYTES = PACK_FILE_MAX_BYTES * 2 + 64 * 1024;

export interface PackImportDeps {
  importPack: (file: PackFile, options: PackImportOptions) => Promise<PackImportResult>;
  reloadCatalog: () => Promise<void>;
}

export interface PackImportPageLogger {
  error(details: object, message: string): void;
}

export interface PlanView {
  slug: string;
  mode: PackPlan['mode'];
  packChanges: string[];
  summary: PlanSummary;
  added: { source: string; importId: string | null; type: string; text: string }[];
  changed: { source: string; cardId: number; fields: string[]; text: string }[];
  retired: { importId: string; cardId: number; text: string }[];
  warnings: string[];
  errors: string[];
}

export type PackImportResponse =
  | { status: 'empty' }
  | { status: 'invalid'; errors: string[] }
  | { status: 'exists'; slug: string }
  | { status: 'refused' | 'planned' | 'imported'; plan: PlanView };

function isTrue(value: unknown): boolean {
  return value === true || value === 'true';
}

function viewOf(plan: PackPlan): PlanView {
  return {
    slug: plan.pack.slug,
    mode: plan.mode,
    packChanges: plan.packChanges,
    summary: summarizePlan(plan),
    added: plan.added.map(({ source, importId, type, text }) => ({ source, importId, type, text })),
    changed: plan.changed.map(({ card, cardId, fields }) => ({
      source: card.source,
      cardId,
      fields,
      text: card.text,
    })),
    retired: plan.retired.map(({ importId, cardId, text }) => ({ importId, cardId, text })),
    warnings: plan.warnings,
    errors: plan.errors,
  };
}

/**
 * The handler of the "Импорт на тесте" page. The client posts the file's text with `confirm` false
 * to see the dry run, then the same text with `confirm` true to import it; the import plans again
 * inside its own transaction, so it never writes a stale diff.
 */
export function packImportHandler(deps: PackImportDeps, log: PackImportPageLogger) {
  return async (request: PageRequest): Promise<PackImportResponse> => {
    if (request.method !== 'post') return { status: 'empty' };
    const payload = (request.payload ?? {}) as Record<string, unknown>;
    const text = typeof payload.text === 'string' ? payload.text : '';
    if (text.trim() === '') return { status: 'empty' };

    const parsed = parsePackFileText(text);
    if (!parsed.ok) return { status: 'invalid', errors: parsed.errors };

    const confirm = isTrue(payload.confirm);
    const result = await deps.importPack(parsed.file, {
      update: isTrue(payload.update),
      dryRun: !confirm,
    });
    if (result.status === 'exists') return result;
    if (result.status === 'imported' && hasChanges(result.plan)) {
      try {
        await deps.reloadCatalog();
      } catch (err) {
        log.error({ err }, 'reloading the card catalog after a pack import failed');
      }
    }
    return { status: result.status, plan: viewOf(result.plan) };
  };
}
