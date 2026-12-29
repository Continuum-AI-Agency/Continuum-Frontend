'use client';

import type { MediaAsset, OrganicLibrarySuggestion } from '@continuum/contracts';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { useSignedAssetUrls } from '@/lib/ai-studio/elements';
import { lookupLibraryAsset } from '@/lib/library/lookupLibraryAsset';
import { canEditLibrary, useBrandRole } from '@/lib/library/useBrandRole';
import { dismissSuggestion, isSuggestionDismissed } from '@/lib/organic/dismissedSuggestions';
import type { OrganicCalendarDraft } from './types';

/**
 * A Library image that suits the post, offered before anything is generated. Mount it keyed by
 * draft and asset: a dismissal belongs to that pair.
 */
function SuggestedLibraryImage({
  draftId,
  brandId,
  suggestion,
  onUse,
}: {
  draftId: string;
  brandId: string;
  suggestion: OrganicLibrarySuggestion;
  onUse: (asset: MediaAsset) => void;
}) {
  const uiText = useTranslations('organic');
  const { show } = useToast();
  const { assetId } = suggestion;
  const [dismissed, setDismissed] = React.useState(() =>
    isSuggestionDismissed(brandId, draftId, assetId),
  );
  const [isAttaching, setIsAttaching] = React.useState(false);
  // Same rule as the Library's own edit controls: hidden for a viewer and while the role loads.
  const offered = canEditLibrary(useBrandRole(brandId)) && !dismissed;
  const thumbnail = useSignedAssetUrls(brandId, offered ? [assetId] : [])[assetId];
  // No URL means the image was deleted or cannot be read: there is nothing to offer.
  if (!offered || !thumbnail) return null;

  const title = suggestion.title?.trim() || uiText('weekFindings.untitledImage');

  const attach = async () => {
    setIsAttaching(true);
    try {
      const asset = await lookupLibraryAsset(brandId, assetId);
      if (asset) onUse(asset);
      else show({ title: uiText('weekFindings.imageGone'), variant: 'error' });
    } catch {
      show({ title: uiText('creative_not_attached_73d2246'), variant: 'error' });
    } finally {
      setIsAttaching(false);
    }
  };

  return (
    <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-background p-2">
      <Image
        src={thumbnail}
        alt={title}
        width={48}
        height={48}
        unoptimized
        className="size-12 shrink-0 rounded-md object-cover"
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{uiText('weekFindings.suggestion')}</p>
        <p className="truncate text-sm" title={title}>
          {title}
        </p>
      </div>
      <Button
        type="button"
        size="xs"
        variant="ghost"
        aria-label={uiText('weekFindings.dismissLabel')}
        onClick={() => {
          dismissSuggestion(brandId, draftId, assetId);
          setDismissed(true);
        }}
      >
        {uiText('weekFindings.dismiss')}
      </Button>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={isAttaching}
        onClick={() => void attach()}
      >
        {uiText('weekFindings.use')}
      </Button>
    </div>
  );
}

/**
 * What the week check found for a post that has no media yet: a Library image it could use, and
 * the post its planned picture resembles. Shows nothing for most posts.
 */
export function DraftWeekFindings({
  draft,
  brandId,
  takesOneImage,
  onUse,
}: {
  draft: OrganicCalendarDraft;
  brandId: string | undefined;
  /** A deck or a video cannot be replaced by one still. */
  takesOneImage: boolean;
  onUse: (asset: MediaAsset) => void;
}) {
  const uiText = useTranslations('organic');
  const { librarySuggestion: suggestion, repeatedScene } = draft.mediaSuggestion ?? {};
  const rowId = draft.backendDraftId ?? draft.id;
  const otherTitle = repeatedScene?.title?.trim();

  return (
    <>
      {repeatedScene && (
        <p className="px-1 text-xs text-muted-foreground">
          {otherTitle
            ? uiText('weekFindings.repeatsNamed', { title: otherTitle })
            : uiText('weekFindings.repeats')}
        </p>
      )}
      {suggestion && brandId && takesOneImage && draft.status === 'draft' && (
        <SuggestedLibraryImage
          key={`${rowId}/${suggestion.assetId}`}
          draftId={rowId}
          brandId={brandId}
          suggestion={suggestion}
          onUse={onUse}
        />
      )}
    </>
  );
}
