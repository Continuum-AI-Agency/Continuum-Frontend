import type { CanvasLibraryAssetContext, CanvasLibraryVersionContext } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { CommentComposer } from '@/components/library/detail/CommentComposer';
import { CommentThreads } from '@/components/library/detail/CommentThreads';
import { partitionThreadsByVersion } from '@/components/library/detail/commentVersions';
import { ImageAnnotationLayer } from '@/components/library/detail/ImageAnnotationLayer';
import { RequestReviewButton } from '@/components/library/detail/RequestReviewButton';
import { ReviewStatusControl } from '@/components/library/detail/ReviewStatusControl';
import { buildStageAnnotations } from '@/components/library/detail/stageAnnotations';
import {
  type PostCommentInput,
  useAssetComments,
} from '@/components/library/detail/useAssetComments';
import { VideoAnnotationPlayer } from '@/components/library/detail/VideoAnnotationPlayer';
import { buildCommentThreads } from '@/lib/library/comments';

export function ReviewFeedback({
  brandId,
  asset,
  version,
  url,
}: {
  brandId: string;
  asset: CanvasLibraryAssetContext;
  version: CanvasLibraryVersionContext;
  url: string;
}) {
  const t = useTranslations('library');
  const studio = useTranslations('studio');
  const {
    comments,
    loading,
    error,
    postComment,
    currentUserId,
    pendingIds,
    setResolved,
    removeComment,
  } = useAssetComments(brandId, asset.id);
  const [selected, setSelected] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const seek = useRef<((ms: number) => void) | null>(null);
  const threads = useMemo(
    () =>
      partitionThreadsByVersion({
        threads: buildCommentThreads(comments),
        viewedVersionId: version.id,
        headVersionId: asset.headVersionId,
      }).current,
    [comments, version.id, asset.headVersionId],
  );
  const { imagePins, videoMarkers, pinLabels } = useMemo(
    () => buildStageAnnotations({ openThreads: threads.open, selectedCommentId: selected }),
    [threads, selected],
  );
  async function post(input: PostCommentInput) {
    setPosting(true);
    try {
      const saved = await postComment({ ...input, versionId: version.id });
      if (saved) setSelected(saved.parentCommentId ?? saved.id);
    } finally {
      setPosting(false);
    }
  }
  const head = asset.headVersionId === version.id;
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 overflow-auto md:grid-cols-[1fr_320px]">
      <div className="min-h-72 min-w-0 bg-muted/40">
        {asset.kind === 'video' ? (
          <VideoAnnotationPlayer
            src={url}
            brandId={brandId}
            assetId={asset.id}
            assetVersionId={version.id}
            durationMsHint={version.durationMs ?? null}
            markers={videoMarkers}
            posting={posting}
            onSelectMarker={setSelected}
            registerSeek={(fn) => {
              seek.current = fn;
            }}
            onPostAtTime={({ body, annotation, extras }) =>
              void post({ body, annotation, ...extras })
            }
          />
        ) : (
          <ImageAnnotationLayer
            src={url}
            alt={version.fileName}
            pins={imagePins}
            posting={posting}
            brandId={brandId}
            onSelectPin={setSelected}
            onPostAnnotated={(body, annotation, extras) =>
              void post({ body, annotation, ...extras })
            }
          />
        )}
      </div>
      <aside className="flex min-h-0 flex-col gap-3 border-l p-3">
        <div className="truncate font-medium">{version.fileName}</div>
        <ReviewStatusControl asset={asset} brandId={brandId} version={version} />
        {head ? (
          <RequestReviewButton brandId={brandId} asset={asset} expectedVersionId={version.id} />
        ) : (
          <p className="text-xs text-muted-foreground">{studio('reviewOldVersion')}</p>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          <CommentThreads
            brandId={brandId}
            threads={threads}
            pinLabels={pinLabels}
            otherVersionThreads={[]}
            otherVersionCommentCount={0}
            versionLabels={new Map()}
            viewingHead={head}
            onViewVersion={() => {}}
            selectedId={selected}
            onSelectThread={(root) => {
              setSelected(root.id);
              if (root.annotation?.kind === 'time') seek.current?.(root.annotation.timeMs);
            }}
            currentUserId={currentUserId}
            pendingIds={pendingIds}
            posting={posting}
            loading={loading}
            onReply={(parentCommentId, body, extras) =>
              void post({ parentCommentId, body, ...extras })
            }
            onResolve={(id, resolved) => void setResolved(id, resolved)}
            onDelete={(id) => void removeComment(id)}
          />
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <CommentComposer
          placeholder={t('add_a_comment_on_v_value0_4e85f544', {
            value0: String(version.versionNumber),
          })}
          busy={posting}
          brandId={brandId}
          reviewOptions
          onSubmit={(body, extras) => void post({ body, ...extras })}
        />
      </aside>
    </div>
  );
}
