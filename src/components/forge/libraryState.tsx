'use client';

import {
  type ForgeOutputLibraryState,
  libraryBrowseQuerySchema,
  type MediaReviewStatus,
} from '@continuum/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useTranslations as useUiTranslations } from 'next-intl';
import { type ReactNode, type SyntheticEvent, useEffect, useMemo, useState } from 'react';
import { lookupLibraryAsset } from '@/components/forge/RenderRowsImport';
import { MessageSquare, MessagesSquare, Spinner, SquareArrowOutUpRight } from '@/components/icons';
import { Pill } from '@/components/kibo-ui/pill';
import { buttonVariants } from '@/components/ui/button';
import { toast } from '@/components/ui/toast-imperative';
import { Link } from '@/i18n/navigation';
import { librarySearchPath } from '@/lib/library/libraryHref';
import { REVIEW_STATUS_META, REVIEW_STATUS_ORDER } from '@/lib/library/reviewStatus';
import { cn } from '@/lib/utils';
import { apiRendersApi } from '@/StudioCanvas/nodes/api-render/apiRendersApi';
import { FORGE_STALE_MS, forgeQueryKeys } from './queryKeys';

// Every Forge output is a Library asset — reviewed, versioned and discussed there. This reads that
// side back, so the ledger says where an output stands, and opens the Library's own review (thread,
// timecoded notes, versions, approval, share, download, fields) over the Forge without leaving it.

// The Library's asset detail, loaded only when someone opens a review.
const AssetDetail = dynamic(() => import('@/components/library/detail/AssetDetailMessages'), {
  ssr: false,
});

/** The route's ceiling on ids per read. */
const MAX_ASSETS = 200;

/** One read for every id given (the first 200, in the order given), keyed by asset id. */
export function useLibraryState(brandId: string, assetIds: ReadonlyArray<string | null>) {
  const ids = [...new Set(assetIds.filter((id): id is string => Boolean(id)))]
    .slice(0, MAX_ASSETS)
    .sort();
  const { data } = useQuery({
    queryKey: forgeQueryKeys.libraryState(brandId, ids),
    queryFn: () => apiRendersApi.libraryState(brandId, ids),
    enabled: ids.length > 0,
    staleTime: FORGE_STALE_MS.active,
    retry: false,
  });
  return useMemo(
    () =>
      new Map<string, ForgeOutputLibraryState>(
        data?.items.map((item) => [item.assetId, item] as const),
      ),
    [data],
  );
}

/** The asset's detail over the Library's default view. */
export const libraryAssetHref = (brandId: string, assetId: string) =>
  librarySearchPath(libraryBrowseQuerySchema.parse({ brandId, destination: 'home' }), { assetId });

/**
 * "3/4 approved", toned by the output that most needs someone: any "needs changes", else the one
 * least far along.
 */
export function reviewSummary(
  states: readonly ForgeOutputLibraryState[],
  translate: ReturnType<typeof useUiTranslations<'forge'>>,
): { label: string; status: MediaReviewStatus } | null {
  if (!states.length) return null;
  const has = (status: MediaReviewStatus) => states.some((state) => state.reviewStatus === status);
  const approved = states.filter((state) => state.reviewStatus === 'approved').length;
  return {
    label: translate('reviewApprovedFraction', { approved, total: states.length }),
    status: has('needs_changes') ? 'needs_changes' : (REVIEW_STATUS_ORDER.find(has) ?? 'none'),
  };
}

const REVIEW_STATUS_KEYS = {
  none: 'reviewStatusNone',
  draft: 'reviewStatusDraft',
  in_review: 'reviewStatusInReview',
  needs_changes: 'reviewStatusNeedsChanges',
  approved: 'reviewStatusApproved',
} as const satisfies Record<MediaReviewStatus, string>;

export function ReviewStatusPill({ status, label }: { status: MediaReviewStatus; label?: string }) {
  const translateUi = useUiTranslations('library');

  const meta = REVIEW_STATUS_META[status];
  const statusLabel = translateUi(REVIEW_STATUS_KEYS[status]);
  return (
    <Pill
      variant="outline"
      className="gap-1.5 text-2xs"
      title={translateUi('library_review_value0_33a19841', { value0: statusLabel })}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', meta.dotClass)} />
      {label ?? statusLabel}
    </Pill>
  );
}

export function CommentCount({ count }: { count: number }) {
  const translateUi = useUiTranslations('library');

  return (
    <span
      className="inline-flex items-center gap-1 tabular-nums text-muted-foreground"
      title={translateUi('comments_in_the_library_3650e1b1')}
    >
      <MessageSquare className="size-3" aria-hidden />
      {count}
      <span className="sr-only"> {translateUi('commentsWord', { count })}</span>
    </span>
  );
}

/**
 * Notes owed: unresolved threads, and how many of them a client wrote through a share link. The raw
 * count when the Backend predates the open counts.
 */
export function NotesOwed({
  state,
}: {
  state: Pick<ForgeOutputLibraryState, 'commentCount' | 'openCommentCount' | 'clientOpenCount'>;
}) {
  const translateUi = useUiTranslations('library');
  if (state.openCommentCount === undefined) return <CommentCount count={state.commentCount} />;
  const client = state.clientOpenCount ?? 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 tabular-nums',
        state.openCommentCount ? 'text-foreground' : 'text-muted-foreground',
      )}
      title={translateUi('notes_owed_hint_5a0e9c44', { value0: String(state.commentCount) })}
    >
      <MessageSquare className="size-3" aria-hidden />
      {translateUi('notes_owed_open_7c1e4a20', { count: state.openCommentCount })}
      {client ? (
        <span className="font-medium">
          ({translateUi('notes_owed_client_3b8d2f61', { count: client })})
        </span>
      ) : null}
    </span>
  );
}

export function OpenInLibrary({ brandId, assetId }: { brandId: string; assetId: string }) {
  const translateUi = useUiTranslations('library');

  return (
    <Link
      href={libraryAssetHref(brandId, assetId)}
      className="inline-flex items-center gap-1 text-primary hover:underline"
    >
      <SquareArrowOutUpRight className="size-3" aria-hidden />{' '}
      {translateUi('open_in_library_c0a66bb6')}
    </Link>
  );
}

/**
 * Review an output in place: the Library's asset detail as a dialog over the Forge. The asset is
 * read when the review opens (the Forge only holds its id); anything changed there — a decision,
 * a comment, a new version — refreshes the Forge's Library state on close. `prominent` draws it as
 * a button; `children` replaces its face (the ledger's review pill).
 */
export function ReviewInForge({
  brandId,
  assetId,
  prominent = false,
  children,
}: {
  brandId: string;
  assetId: string;
  prominent?: boolean;
  children?: ReactNode;
}) {
  const translateUi = useUiTranslations('library');
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const {
    data: asset,
    isFetching,
    isError,
  } = useQuery({
    queryKey: forgeQueryKeys.mediaAsset(brandId, assetId),
    queryFn: () => lookupLibraryAsset(brandId, assetId),
    enabled: open,
    staleTime: FORGE_STALE_MS.active,
    retry: false,
  });
  const missing = open && !isFetching && (isError || asset === null);
  useEffect(() => {
    if (!missing) return;
    toast.error(translateUi('review_unavailable_9c41e2a7'));
    setOpen(false);
  }, [missing, translateUi]);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['forge', brandId, 'library-state'] });
    void queryClient.invalidateQueries({ queryKey: forgeQueryKeys.mediaAsset(brandId, assetId) });
  };

  // React events bubble through portals, so the dialog's clicks would reach whatever holds the
  // trigger (a ledger row opens on click). They stop here.
  const stop = (event: SyntheticEvent) => event.stopPropagation();

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        aria-busy={open && isFetching}
        title={translateUi('review_here_hint_4b7d0f13')}
        className={
          prominent
            ? cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-7 gap-1.5 px-2.5 text-xs')
            : children
              ? 'inline-flex rounded-full hover:opacity-80'
              : 'inline-flex items-center gap-1 text-primary hover:underline'
        }
        data-testid="forge-review-in-place"
      >
        {children ?? (
          <>
            {open && isFetching ? (
              <Spinner className="size-3 animate-spin" aria-hidden />
            ) : (
              <MessagesSquare className="size-3" aria-hidden />
            )}{' '}
            {translateUi('review_here_5d2e9b71')}
          </>
        )}
      </button>
      {open && asset ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: not a control; it only stops the dialog's events bubbling to the trigger's row
        <div className="contents" onClick={stop} onKeyDown={stop}>
          <AssetDetail
            brandId={brandId}
            asset={asset}
            onAssetChanged={refresh}
            onClose={() => {
              setOpen(false);
              refresh();
            }}
          />
        </div>
      ) : null}
    </>
  );
}

/** One output's review status, comments and version, then review in place or in the Library. */
export function LibraryStateLine({
  brandId,
  assetId,
  state,
  prominent = false,
}: {
  brandId: string;
  assetId: string;
  state: ForgeOutputLibraryState | undefined;
  prominent?: boolean;
}) {
  const translateUi = useUiTranslations('library');

  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs">
      {state ? (
        <>
          <ReviewStatusPill status={state.reviewStatus} />
          <NotesOwed state={state} />
          {state.versionCount > 1 ? (
            <span
              className="font-mono tabular-nums text-muted-foreground"
              title={translateUi('version_value0_of_value1_90ea6df4', {
                value0: String(state.versionNumber),
                value1: String(state.versionCount),
              })}
            >
              v{state.versionNumber}
            </span>
          ) : null}
        </>
      ) : null}
      <ReviewInForge brandId={brandId} assetId={assetId} prominent={prominent} />
      <OpenInLibrary brandId={brandId} assetId={assetId} />
    </span>
  );
}
