import type { PackPlan } from './pack-plan';
import { summarizePlan } from './pack-plan';

export function planSummaryLine(plan: PackPlan): string {
  const s = summarizePlan(plan);
  const pack =
    plan.mode === 'create'
      ? 'new pack'
      : `pack updated: ${plan.packChanges.join(', ') || 'no changes'}`;
  return `${plan.pack.slug} (${pack}): ${s.added} new, ${s.changed} changed, ${s.retired} retired, ${s.unchanged} unchanged, ${s.warnings} warnings, ${s.errors} errors`;
}

/** The plan as plain text lines, for the CLI. */
export function planReport(plan: PackPlan): string[] {
  const card = (source: string, text: string) => `  ${source}: ${text}`;
  return [
    planSummaryLine(plan),
    ...plan.errors.map((error) => `error: ${error}`),
    ...plan.warnings.map((warning) => `warning: ${warning}`),
    ...(plan.added.length > 0 ? ['new:'] : []),
    ...plan.added.map((added) => card(`${added.source} → ${added.importId}`, added.text)),
    ...(plan.changed.length > 0 ? ['changed:'] : []),
    ...plan.changed.map((change) =>
      card(
        `${change.card.source} #${change.cardId} [${change.fields.join(', ')}]`,
        change.card.text,
      ),
    ),
    ...(plan.retired.length > 0 ? ['retired:'] : []),
    ...plan.retired.map((retired) => card(`${retired.importId} #${retired.cardId}`, retired.text)),
  ];
}
