// What removing a login does to the brand's unpublished drafts, condensed for the confirm dialog.
// The Backend lists every draft bound to the login's accounts; `relinksTo` is set when another live
// login on the same brand reaches the same account, so the draft moves onto it right after removal.
// Drafts that will be left without an account come first: those are the ones that need a person.

import type { AffectedDraft } from '@/lib/api/integrations';

export const AFFECTED_DRAFTS_SHOWN = 10;

export type AffectedDraftsSummary = {
  shown: AffectedDraft[];
  hiddenCount: number;
  total: number;
  relinkCount: number;
  unlinkedCount: number;
};

const optionalString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null;

/** Keeps only well-formed drafts: the field is optional and comes from another deploy. */
export function normalizeAffectedDrafts(value: unknown): AffectedDraft[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): AffectedDraft[] => {
    if (!entry || typeof entry !== 'object') return [];
    const record = entry as Record<string, unknown>;
    const id = optionalString(record.id);
    if (!id) return [];
    return [
      {
        id,
        brandId: optionalString(record.brandId),
        platform: optionalString(record.platform),
        status: optionalString(record.status) ?? 'draft',
        scheduledDate: optionalString(record.scheduledDate),
        title: optionalString(record.title),
        relinksTo: optionalString(record.relinksTo),
      },
    ];
  });
}

const scheduledMs = (draft: AffectedDraft): number => {
  const ms = draft.scheduledDate ? Date.parse(draft.scheduledDate) : Number.NaN;
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
};

export function summarizeAffectedDrafts(
  value: unknown,
  limit: number = AFFECTED_DRAFTS_SHOWN,
): AffectedDraftsSummary {
  const drafts = normalizeAffectedDrafts(value);
  const ordered = [...drafts].sort((a, b) => {
    const relinkOrder = Number(a.relinksTo !== null) - Number(b.relinksTo !== null);
    return relinkOrder !== 0 ? relinkOrder : scheduledMs(a) - scheduledMs(b);
  });
  const relinkCount = drafts.filter((draft) => draft.relinksTo !== null).length;
  const shown = ordered.slice(0, Math.max(0, limit));
  return {
    shown,
    hiddenCount: drafts.length - shown.length,
    total: drafts.length,
    relinkCount,
    unlinkedCount: drafts.length - relinkCount,
  };
}
