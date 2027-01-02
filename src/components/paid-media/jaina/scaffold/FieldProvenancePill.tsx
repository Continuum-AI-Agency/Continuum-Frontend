'use client';

import type { FieldProvenance } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';

/**
 * Who supplied ONE field's value: the person, Jaina, or nobody yet (Jaina asks for it).
 *
 * Not the canvas's `NodeProvenance`, which is the approval state of a whole node (which
 * record it is, which gate stands in front of it). This is a per-field label, presentation
 * only — it never enters the content hash, so relabelling a field never moves an approval.
 * The caller passes the label `effectiveFieldProvenance` resolved, so a stored 'jaina_asks'
 * that has since been answered is never shown as an open question.
 */
const TONE: Record<FieldProvenance, 'success' | 'info' | 'warning'> = {
  user_gave: 'success',
  jaina_filled: 'info',
  jaina_asks: 'warning',
};

export function FieldProvenancePill({ provenance }: { provenance: FieldProvenance }) {
  const uiText = useTranslations('scale');
  const tone = TONE[provenance];
  const label = uiText('fieldProvenanceLabel', { provenance });
  const hint = uiText('fieldProvenanceHint', { provenance });
  return (
    <Pill
      className="shrink-0 whitespace-nowrap"
      title={hint}
      data-testid="field-provenance-pill"
      data-provenance={provenance}
    >
      <PillIndicator variant={tone} />
      {label}
    </Pill>
  );
}
