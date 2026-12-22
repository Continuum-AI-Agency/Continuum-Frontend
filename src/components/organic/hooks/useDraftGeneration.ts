import { useTranslations } from 'next-intl';
import * as React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useCalendarStore } from '@/lib/organic/store';
import type { OrganicCalendarDraft } from '../primitives/types';
import { useLadderStepRequest } from './useDraftEnrichmentLadder';

/**
 * Per-draft generation actions for the calendar card.
 *
 * The whole-week batch run this hook used to own is gone: generation is now something
 * you do to ONE draft, through the enrichment ladder (see useDraftEnrichmentLadder).
 * What remains are the two card-level actions — retry a draft's copy, and clear a
 * failed draft back to a placeholder.
 */
export function useDraftGeneration({
  brandProfileId,
  drafts,
}: {
  brandProfileId?: string;
  drafts: OrganicCalendarDraft[];
}) {
  const { requestStep } = useLadderStepRequest(brandProfileId);
  const uiText = useTranslations('organic');
  const {
    gridStatus,
    setGridError,
    updateDraft: updateDraftById,
  } = useCalendarStore(
    useShallow((state) => ({
      gridStatus: state.gridStatus,
      setGridError: state.setGridError,
      updateDraft: state.updateDraft,
    })),
  );

  // Read when the action fires: the handler reaches every memoised cell and chip, and
  // closing over `drafts` handed all of them a new one on each caption keystroke.
  const draftsRef = React.useRef(drafts);
  draftsRef.current = drafts;

  const handleRegenerate = React.useCallback(
    async (draftId: string) => {
      const draft = draftsRef.current.find((item) => item.id === draftId);
      if (!draft) return;

      if (!brandProfileId) {
        setGridError(uiText('missing_brand_context_please_reconnect_your_b_e9ed2a1'));
        return;
      }
      // The autosave assigns backendDraftId within ~500ms of creation.
      if (!draft.backendDraftId) {
        setGridError(uiText('this_draft_is_still_saving_try_again_in_a_mom_61103a7'));
        return;
      }

      requestStep(draft, 'copy', true);
    },
    [brandProfileId, setGridError, uiText, requestStep],
  );

  const handleClearFailure = React.useCallback(
    (draftId: string) => {
      updateDraftById(draftId, (draft) => ({
        ...draft,
        status: 'placeholder',
        generationError: undefined,
      }));
    },
    [updateDraftById],
  );

  return {
    gridStatus,
    handleRegenerate,
    handleClearFailure,
  };
}
