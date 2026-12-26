'use client';

import type {
  EditorProjectV2,
  VideoEditorReview,
  VideoEditorReviewPreview,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { approveVideoEditorReview } from '@/lib/api/videoEditorAgent.client';
import { getVideoProject } from '@/lib/api/videoProjects.client';
import { useExactPreviewUrls } from '@/StudioCanvas/nodes/timeline/useClipPreviewUrls';
import { EditStage } from '@/StudioCanvas/nodes/timeline/workspace/EditStage';
import { createPlayheadStore } from '@/StudioCanvas/nodes/timeline/workspace/playheadStore';
import { previewReview } from './turnState';

const noPool: never[] = [];
function ReviewStage({ project, review }: { project: EditorProjectV2; review: VideoEditorReview }) {
  const [store] = useState(createPlayheadStore);
  const urls = useExactPreviewUrls(project, review.brandId, noPool);
  useEffect(() => {
    const first = review.preview.clips.reduce(
      (time, clip) =>
        Math.min(time, clip.before?.startSec ?? Infinity, clip.after?.startSec ?? Infinity),
      Infinity,
    );
    if (Number.isFinite(first)) store.seek(Math.min(first, Math.max(0, project.durationSec - 0.1)));
  }, [store, review, project]);
  return (
    <div className="h-64">
      <EditStage project={project} store={store} urls={urls} onEdit={() => {}} />
    </div>
  );
}

type Comparison = { before: EditorProjectV2; after: EditorProjectV2 };
type Status = 'pending' | 'loading' | 'saving' | 'failed' | 'saved' | 'refreshFailed' | 'dismissed';
const placement = (p: VideoEditorReviewPreview['clips'][number]['before']) =>
  p ? `${p.trackId} ${p.startSec.toFixed(2)} s (+${p.durationSec.toFixed(2)})` : '—';

export function EditorReviewCard({
  review,
  onApplied,
}: {
  review: VideoEditorReview;
  onApplied?: () => Promise<void>;
}) {
  const t = useTranslations('studio');
  const [status, setStatus] = useState<Status>('pending');
  const [comparison, setComparison] = useState<Comparison>();
  const [side, setSide] = useState<keyof Comparison>('after');
  const busy = useRef(false);
  const { preview } = review;

  async function compare() {
    if (busy.current) return;
    busy.current = true;
    setStatus('loading');
    try {
      const before = await getVideoProject(review.projectId);
      setComparison({ before, after: previewReview(before, review) });
      setStatus('pending');
    } catch {
      setStatus('failed');
    } finally {
      busy.current = false;
    }
  }

  async function approve() {
    if (busy.current || !comparison || side !== 'after') return;
    busy.current = true;
    setStatus('saving');
    try {
      await approveVideoEditorReview(review);
      setStatus('saved');
      try {
        await onApplied?.();
      } catch {
        setStatus('refreshFailed');
      }
    } catch {
      setStatus('failed');
    } finally {
      setComparison(undefined);
      busy.current = false;
    }
  }

  if (status === 'dismissed') return null;
  if (status === 'saved' || status === 'refreshFailed') {
    return <p role="status">{t(status === 'saved' ? 'editApproved' : 'editReload')}</p>;
  }
  const disabled = status === 'loading' || status === 'saving';
  return (
    <section className="space-y-2 rounded-md border p-3 text-sm" aria-busy={disabled}>
      <strong>{t('editReview', { revision: review.baseRevision })}</strong>
      <p>
        {preview.durationBeforeSec.toFixed(2)} s → {preview.durationAfterSec.toFixed(2)} s
      </p>
      <ol className="list-decimal pl-4">
        {preview.steps.map((step, i) => (
          <li key={`${i}-${step.op}`}>{step.summary}</li>
        ))}
      </ol>
      <ul className="max-h-40 overflow-auto text-xs">
        {preview.clips.map(({ clipId, label, before, after }) => (
          <li key={clipId}>
            {label ?? clipId} · {placement(before)} → {placement(after)}
          </li>
        ))}
      </ul>
      {preview.changedFields.length > 0 && <p>{preview.changedFields.join(', ')}</p>}
      {preview.blockers.map((reason) => (
        <p className="text-destructive" key={reason}>
          {reason}
        </p>
      ))}
      {status === 'failed' && <p role="alert">{t('editReviewFailed')}</p>}
      {comparison && (
        <>
          <p className="truncate font-medium">{comparison.before.title}</p>
          <div className="flex gap-1">
            {(['before', 'after'] as const).map((key) => (
              <Button
                key={key}
                size="sm"
                variant={side === key ? 'secondary' : 'ghost'}
                aria-pressed={side === key}
                disabled={disabled}
                onClick={() => setSide(key)}
              >
                {t(key === 'before' ? 'editBefore' : 'editAfter')}
              </Button>
            ))}
          </div>
          <ReviewStage key={side} review={review} project={comparison[side]} />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {comparison ? (
          <Button size="sm" disabled={disabled || side !== 'after'} onClick={approve}>
            {t('editApprove')}
          </Button>
        ) : (
          <Button size="sm" variant="default" disabled={disabled} onClick={compare}>
            {t('editCompare')}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => {
            setComparison(undefined);
            setStatus('dismissed');
          }}
        >
          {t('editDismiss')}
        </Button>
      </div>
    </section>
  );
}
