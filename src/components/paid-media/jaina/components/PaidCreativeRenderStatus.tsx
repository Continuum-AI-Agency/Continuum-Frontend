'use client';

import type { ClientRenderJob, JainaPaidCreativeRenderPayload } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ChatMediaCarousel } from '@/components/chat/media/ChatMedia';
import type { ChatMedia } from '@/components/chat/media/media';
import { Button } from '@/components/ui/button';
import { LocalizedUiError, useUiErrorMessage } from '@/i18n/errors';
import { getClientRenderJob } from '@/lib/api/clientRenderJobs.client';
import { ApiError } from '@/lib/api/errors';
import { useClientRenderQueueIfMounted } from '@/lib/client-render/ClientRenderProvider';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import type { CreativeArtifact } from '@/lib/jaina/schemas';
import { fetchPaidScaffoldTreeRows } from '@/lib/paid-media/scaffold-tree-client';
import { coalesceRefresh } from '@/lib/supabase/coalesceRefresh';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';

const TERMINAL_STATES = new Set(['completed', 'failed', 'cancelled', 'superseded']);
const REFRESH_MS = 3_000;

type Props = {
  render: JainaPaidCreativeRenderPayload;
  onCreativeReady?: (creative: CreativeArtifact) => void;
};

export function PaidCreativeRenderStatus(props: Props) {
  const queue = useClientRenderQueueIfMounted();
  if (queue && !queue.viewerId) return null;
  const { brand_id, render_job_id } = props.render;
  return (
    <RenderStatus
      key={`${queue?.viewerId}:${brand_id}:${render_job_id}`}
      {...props}
      viewerId={queue?.viewerId}
    />
  );
}

function RenderStatus({ render, onCreativeReady, viewerId }: Props & { viewerId?: string }) {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const formatUiError = useUiErrorMessage();
  const [job, setJob] = useState<ClientRenderJob | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<{ cause: unknown } | null>(null);
  const [signError, setSignError] = useState<
    { cause: unknown } | { code: 'attachment_review' } | null
  >(null);
  const [media, setMedia] = useState<ChatMedia[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscribed = false;
    let lastState: ClientRenderJob['state'] | undefined;
    let failures = 0;
    let unsubscribe: (() => void) | undefined;
    const stop = () => {
      controller.abort();
      clearTimeout(timer);
      unsubscribe?.();
    };
    const schedule = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => void read(), delay);
    };
    const read = coalesceRefresh(async () => {
      if (controller.signal.aborted) return;
      clearTimeout(timer);
      try {
        const result = await getClientRenderJob(
          render.render_job_id,
          render.brand_id,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setJob(result.job);
        setError(null);
        failures = 0;
        lastState = result.job.state;
        if (TERMINAL_STATES.has(lastState)) return stop();
        schedule(subscribed ? 30_000 : REFRESH_MS);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError({ cause });
        if (cause instanceof ApiError && (cause.status === 403 || cause.status === 404)) {
          setJob(null);
          return stop();
        }
        schedule(Math.min(60_000, REFRESH_MS * 2 ** failures++));
      }
    });
    if (viewerId) {
      unsubscribe = subscribeToRowBroadcasts({
        topic: `client_render_jobs:${viewerId}`,
        bindings: [
          {
            event: 'UPDATE',
            onRow: (row) => {
              if (row.id === render.render_job_id && row.state !== lastState) void read();
            },
          },
        ],
        onStatus: (status) => {
          const wasSubscribed = subscribed;
          subscribed = status === 'SUBSCRIBED';
          if (wasSubscribed && !subscribed) schedule(REFRESH_MS);
        },
        onSubscribed: read,
      });
    }
    // A shared channel already online invokes onSubscribed synchronously.
    if (!subscribed) void read();
    return stop;
  }, [render.brand_id, render.render_job_id, viewerId, attempt]);

  useEffect(() => {
    if (job?.state !== 'completed' || job.resultAssetRefs.length === 0) return;
    let cancelled = false;
    setSignError(null);
    void Promise.all(
      job.resultAssetRefs.map(async (ref): Promise<ChatMedia | null> => {
        const response = await fetch('/api/library/sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            brandId: render.brand_id,
            assetId: ref.asset_id,
            versionId: ref.version_id,
          }),
        });
        const unavailable = () =>
          new LocalizedUiError(uiText('rendered_media_is_temporarily_unavailable_0d651e2'));
        if (!response.ok) throw unavailable();
        const body = (await response.json()) as { signedUrl?: string };
        if (!body.signedUrl) throw unavailable();
        return { id: ref.asset_id, url: body.signedUrl, kind: 'video', name: 'Rendered reel' };
      }),
    )
      .then((items) => {
        if (cancelled) return;
        const visible = items.filter((item): item is ChatMedia => item !== null);
        setMedia(visible);
        const first = visible[0];
        if (!first || !onCreativeReady || (!render.canvas_target && !render.scaffold_target))
          return;
        void (async () => {
          if (render.scaffold_target) {
            // Completion reconciliation may still be committing when the render job first reads completed.
            let attached = false;
            for (let attempt = 0; attempt < 5 && !cancelled; attempt++) {
              const read = await fetchPaidScaffoldTreeRows({
                scaffoldVersionId: render.scaffold_target.scaffold_version_id,
              });
              if (
                read.rows.some(
                  (row) =>
                    row.pathKey === render.scaffold_target!.path_key &&
                    row.creativeAssetId === first.id,
                )
              ) {
                attached = true;
                break;
              }
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
            if (!attached) {
              if (!cancelled) setSignError({ code: 'attachment_review' });
              return;
            }
          }
          if (!cancelled)
            onCreativeReady({
              id: first.id,
              asset_id: first.id,
              type: 'creative',
              url: first.url,
              format: 'video',
              scaffold_target: render.scaffold_target,
              canvas_target: render.canvas_target,
              ...(render.scaffold_target ? { attachment_status: 'attached' as const } : {}),
            });
        })().catch((cause: unknown) => {
          if (!cancelled) setSignError({ cause });
        });
      })
      .catch((cause) => {
        if (!cancelled) {
          setSignError({ cause });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [job, render.brand_id, render.canvas_target, render.scaffold_target, onCreativeReady, uiText]);

  const state = job?.state;
  const active = state === 'claimed' || state === 'rendering' || state === 'saving';
  const progress = Math.round(Math.max(0, Math.min(1, job?.progress ?? 0)) * 100);
  const phase = active ? job?.phase?.trim().slice(0, 120) : null;
  const endedError =
    state === 'failed' || state === 'cancelled' || state === 'superseded'
      ? // The Backend's own sentence, shown whole (bounded).
        job?.errorMessage?.trim().slice(0, 240)
      : null;

  return (
    <section
      aria-label={uiText('paid_creative_render_status_7f6dcb4')}
      className="space-y-2 rounded-lg border p-3"
    >
      <div role="status" aria-live="polite" aria-busy={active} className="text-sm">
        <span className="font-medium">
          {uiText('jainaRenderState', { state: state ?? 'queued' })}
        </span>
        {phase ? <span className="text-muted-foreground"> · {phase}</span> : null}
        {active ? (
          <span className="text-muted-foreground">
            {' '}
            ·{' '}
            {new Intl.NumberFormat(intlNumberLocale(uiLocale), {
              style: 'percent',
              maximumFractionDigits: 0,
            }).format(progress / 100)}
          </span>
        ) : null}
      </div>
      {active ? (
        <div
          role="progressbar"
          aria-label={uiText('render_progress_7d1d013')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
        </div>
      ) : null}
      {endedError || error || signError ? (
        <p role="alert" className="text-xs text-destructive">
          {endedError ||
            (error ? formatUiError(error.cause) : null) ||
            (signError
              ? 'code' in signError
                ? uiText('creativeScaffoldAttachmentReview')
                : formatUiError(signError.cause)
              : null)}
        </p>
      ) : null}
      {error ? (
        <Button
          type="button"
          size="xs"
          variant="secondary"
          onClick={() => {
            setError(null);
            setAttempt((value) => value + 1);
          }}
        >
          {uiText('retry_942087c')}
        </Button>
      ) : null}
      {media.length > 0 ? (
        <ChatMediaCarousel items={media} className="aspect-video max-w-sm" fallbackSeed="Reel" />
      ) : null}
    </section>
  );
}
