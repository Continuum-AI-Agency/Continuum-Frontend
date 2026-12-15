import { useTranslations } from 'next-intl';
import * as React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { enqueueCopyGeneration } from '@/lib/organic/draftEnrichment';
import { useCalendarStore } from '@/lib/organic/store';
import type { OrganicCalendarDraft } from '../primitives/types';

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
  const formatUiError = useUiErrorMessage();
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

  const { show: showToast } = useToast();
  // Read when the action fires: the handler reaches every memoised cell and chip, and
  // closing over `drafts` handed all of them a new one on each caption keystroke.
  const draftsRef = React.useRef(drafts);
  draftsRef.current = drafts;

  // Regenerate rewrites this draft's copy in place, through the ladder's Copy stage.
  // The Backend clears the text checkpoint first, so the worker genuinely regenerates
  // rather than resuming past text generation. Unlike the old batch path, this works
  // for ANY persisted draft, not only trend-seeded ones.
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

      updateDraftById(draftId, (current) => ({
        ...current,
        status: 'streaming',
        generationError: undefined,
        generationStage: 'Regenerating copy…',
        generationAttempts: (current.generationAttempts ?? 0) + 1,
      }));

      try {
        await enqueueCopyGeneration(draft.backendDraftId, {
          brandId: brandProfileId,
          regenerate: true,
        });
      } catch (error) {
        const message = formatUiError(error);
        updateDraftById(draftId, (current) => ({
          ...current,
          status: 'failed',
          generationError: message,
        }));
        showToast({
          title: uiText('could_not_regenerate_8cc285c'),
          description: message,
          variant: 'error',
        });
      }
    },
    [brandProfileId, setGridError, showToast, updateDraftById, uiText, formatUiError],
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
