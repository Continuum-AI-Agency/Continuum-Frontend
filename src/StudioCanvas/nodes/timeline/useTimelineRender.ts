import { type useTranslations, useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/ui/ToastProvider';
import { LocalizedUiError, useUiErrorMessage } from '@/i18n/errors';
import {
  isTerminalStudioRenderStatus,
  studioRenderOriginKey,
  useStudioRenderStore,
} from '@/lib/studio-render/renderStore';
import {
  type StudioRenderTaskResult,
  useStudioRenderQueue,
} from '@/lib/studio-render/StudioRenderProvider';
import {
  resolveExportPreset,
  resolveExportQuality,
  videoBitrateFor,
} from '../../utils/render/exportPresets';
import { checkSpliceSupport, type WebCodecsSupport } from '../../utils/splice/webcodecsSupport';
import { runTimelineInWorker } from '../../workers/spliceWorkerClient';
import type {
  TimelineEditorAdapter,
  TimelineRenderCompletion,
  TimelineRenderSinkKind,
  TimelineRenderSnapshot,
} from './adapter';
import { resolveOverlayTracks } from './multiTrack';
import {
  type RenderStepAttempt,
  reportRenderStepFailure,
  runRenderStep,
  type TimelineRenderStep,
  TimelineRenderStepError,
} from './renderSteps';

// Every finished render lands in the media Library, whatever happened to the node
// afterwards. Saying so is the whole answer to "once it renders, where does it go?"
// (#253) — and the local (non-queued) path used to say nothing at all.
export function renderOutcomeMessage(
  outcome?: TimelineRenderCompletion['outcome'],
  translate?: ReturnType<typeof useTranslations<'studio'>>,
): StudioRenderTaskResult {
  if (outcome === 'stale') {
    return {
      status: 'stale',
      title: translate?.('renderOutcomeStaleTitle') ?? 'Video rendered, but the timeline changed',
      description:
        translate?.('renderOutcomeStaleDescription') ??
        'The clip was saved to your media Library. Render again to apply it here.',
      variant: 'warning',
    };
  }
  if (outcome === 'missing') {
    return {
      status: 'stale',
      title:
        translate?.('renderOutcomeMissingTitle') ?? 'Video rendered after the node was removed',
      description:
        translate?.('renderOutcomeMissingDescription') ??
        'The clip is safe in your media Library, but the deleted node was not recreated.',
      variant: 'warning',
    };
  }
  return {
    status: 'completed',
    title: translate?.('renderOutcomeCompletedTitle') ?? 'Video render finished',
    description:
      translate?.('renderOutcomeCompletedDescription') ??
      'The clip was saved to your media Library and is ready on the canvas.',
    variant: 'success',
  };
}

export interface UseTimelineRenderResult {
  render: (sink?: TimelineRenderSinkKind) => Promise<boolean>;
  isRendering: boolean;
  progress: number;
  support: WebCodecsSupport | null;
  status?: string;
}

export function useTimelineRender(adapter: TimelineEditorAdapter): UseTimelineRenderResult {
  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');

  const { show } = useToast();
  const queue = useStudioRenderQueue();
  const jobs = useStudioRenderStore((state) => state.jobs);
  const {
    getDocument,
    resolveSources,
    resolveOverlays,
    resolveAudioTracks,
    completeRender,
    reportRenderProgress,
    reportRenderState,
    renderSinks,
    renderOrigin,
    captureRenderSnapshot,
    flushRenderSnapshot,
  } = adapter;

  const [support, setSupport] = useState<WebCodecsSupport | null>(null);
  const [localIsRendering, setLocalIsRendering] = useState(false);
  const [localProgress, setLocalProgress] = useState(0);

  useEffect(() => {
    let mounted = true;
    checkSpliceSupport().then((result) => {
      if (mounted) setSupport(result);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const originKey = renderOrigin ? studioRenderOriginKey(renderOrigin) : null;
  const globalJob = useMemo(
    () =>
      originKey
        ? Object.values(jobs)
            .filter((job) => job.originKey === originKey)
            .sort((left, right) => right.createdAt - left.createdAt)[0]
        : undefined,
    [jobs, originKey],
  );
  const globalIsRendering = Boolean(globalJob && !isTerminalStudioRenderStatus(globalJob.status));

  const defaultSink = renderSinks[0]?.kind;

  // Every client step runs under a watchdog with one retry (renderSteps.ts); a step that still
  // fails surfaces as a sentence naming it, which the node, the toast and the queue all show.
  const runStep = useCallback(
    async <T>(step: TimelineRenderStep, attempt: RenderStepAttempt<T>, signal: AbortSignal) => {
      try {
        return await runRenderStep(step, attempt, {
          signal,
          onAttemptFailed: reportRenderStepFailure,
        });
      } catch (error) {
        if (!(error instanceof TimelineRenderStepError)) throw error;
        const reason = error.timedOut
          ? translateUi('renderStepTimedOut')
          : uiErrorText(error.cause);
        throw new LocalizedUiError(
          step === 'prepare'
            ? translateUi('renderStepPrepareFailed', { reason })
            : translateUi('renderStepRenderFailed', { reason }),
        );
      }
    },
    [translateUi, uiErrorText],
  );

  const validateTarget = useCallback(
    (sink?: TimelineRenderSinkKind) => {
      if (support && !support.ok) {
        show({
          title: translateUi('editor_unavailable_b62a24ad'),
          description: support.reason,
          variant: 'warning',
        });
        return null;
      }
      const document = getDocument();
      if (document.items.length === 0) {
        show({
          title: translateUi('nothing_to_render_2ffb8ad0'),
          description: translateUi('place_at_least_one_clip_or_image_on_2d560481'),
          variant: 'warning',
        });
        return null;
      }
      const target = sink ?? defaultSink;
      if (!target) {
        show({
          title: translateUi('nowhere_to_render_1f03de2f'),
          description: translateUi('this_editor_has_no_render_destinati_7292bd05'),
          variant: 'warning',
        });
        return null;
      }
      return { document, target };
    },
    [defaultSink, getDocument, show, support, translateUi],
  );

  const renderInBackground = useCallback(
    async (sink?: TimelineRenderSinkKind): Promise<boolean> => {
      const validated = validateTarget(sink);
      if (!validated || !renderOrigin || !captureRenderSnapshot) return false;

      let snapshot: TimelineRenderSnapshot;
      try {
        snapshot = captureRenderSnapshot();
      } catch (error) {
        const message = uiErrorText(error);
        show({
          title: translateUi('render_unavailable_09a10bf5'),
          description: message,
          variant: 'warning',
        });
        return false;
      }
      const exportPreset = resolveExportPreset(snapshot.document.exportPresetId);
      const exportQuality = resolveExportQuality(snapshot.document.exportPresetId);
      const captionsOn =
        Boolean(snapshot.document.captionsEnabled) &&
        ((snapshot.document.captionCues?.length ?? 0) > 0 ||
          (snapshot.document.captionWords?.length ?? 0) > 0);

      const enqueued = queue.enqueue({
        origin: renderOrigin,
        execute: async ({ jobId, signal, setPhase, setProgress }) => {
          setPhase('preparing');
          const [items, overlays, audioTracks] = await runStep(
            'prepare',
            async () => {
              await flushRenderSnapshot?.();
              return Promise.all([
                snapshot.resolveSources(),
                snapshot.resolveOverlays(),
                snapshot.resolveAudioTracks(),
              ]);
            },
            signal,
          );

          setPhase('rendering');
          const result = await runStep(
            'render',
            (stepSignal, alive) =>
              runTimelineInWorker({
                items,
                overlays,
                audioTracks,
                videoBitrate: videoBitrateFor(exportPreset, exportQuality),
                targetWidth: exportPreset.width ?? undefined,
                targetHeight: exportPreset.height ?? undefined,
                captionCues: captionsOn ? snapshot.document.captionCues : undefined,
                captionWords: captionsOn ? snapshot.document.captionWords : undefined,
                captionStyle: captionsOn ? snapshot.document.captionStyle : undefined,
                signal: stepSignal,
                onProgress: ({ progress }) => {
                  alive();
                  setProgress(progress);
                  reportRenderProgress(progress);
                },
              }),
            signal,
          );

          setPhase('saving');
          let completion: TimelineRenderCompletion | void;
          try {
            completion = await completeRender(result.blob, validated.target, {
              jobId,
              inputFingerprint: snapshot.inputFingerprint,
              signal,
              result: {
                durationSec: result.durationSec,
                width: result.width,
                height: result.height,
              },
            });
          } finally {
            URL.revokeObjectURL(result.objectUrl);
          }

          return renderOutcomeMessage(completion?.outcome, translateUi);
        },
        onFailure: (error) =>
          reportRenderState({ isExecuting: false, error: error.message || 'Render failed' }),
      });

      if (!enqueued.accepted) return false;
      reportRenderState({ isExecuting: true, error: undefined });
      reportRenderProgress(0);
      return true;
    },
    [
      captureRenderSnapshot,
      completeRender,
      flushRenderSnapshot,
      queue,
      runStep,
      renderOrigin,
      reportRenderProgress,
      reportRenderState,
      show,
      validateTarget,
      uiErrorText,
      translateUi,
    ],
  );

  const renderLocally = useCallback(
    async (sink?: TimelineRenderSinkKind): Promise<boolean> => {
      const validated = validateTarget(sink);
      if (!validated) return false;
      const { document, target } = validated;
      const overlayTracks = resolveOverlayTracks(document);
      const audioTracks = document.audioTracks ?? [];
      const exportPreset = resolveExportPreset(document.exportPresetId);
      const exportQuality = resolveExportQuality(document.exportPresetId);
      const controller = new AbortController();
      setLocalIsRendering(true);
      setLocalProgress(0);
      reportRenderState({ isExecuting: true, error: undefined });
      reportRenderProgress(0);

      try {
        const [items, overlays, resolvedAudioTracks] = await runStep(
          'prepare',
          () =>
            Promise.all([
              resolveSources(document.items),
              resolveOverlays(overlayTracks),
              resolveAudioTracks(audioTracks),
            ]),
          controller.signal,
        );
        const captionsOn =
          Boolean(document.captionsEnabled) &&
          ((document.captionCues?.length ?? 0) > 0 || (document.captionWords?.length ?? 0) > 0);
        const result = await runStep(
          'render',
          (stepSignal, alive) =>
            runTimelineInWorker({
              items,
              overlays,
              audioTracks: resolvedAudioTracks,
              videoBitrate: videoBitrateFor(exportPreset, exportQuality),
              targetWidth: exportPreset.width ?? undefined,
              targetHeight: exportPreset.height ?? undefined,
              captionCues: captionsOn ? document.captionCues : undefined,
              captionWords: captionsOn ? document.captionWords : undefined,
              captionStyle: captionsOn ? document.captionStyle : undefined,
              signal: stepSignal,
              onProgress: ({ progress }) => {
                alive();
                setLocalProgress(progress);
                reportRenderProgress(progress);
              },
            }),
          controller.signal,
        );
        let completion: TimelineRenderCompletion | void;
        try {
          completion = await completeRender(result.blob, target);
        } finally {
          URL.revokeObjectURL(result.objectUrl);
        }
        setLocalProgress(1);
        show(renderOutcomeMessage(completion?.outcome));
        return true;
      } catch (error) {
        const message = uiErrorText(error);
        reportRenderState({ isExecuting: false, error: message });
        show({
          title: translateUi('render_failed_b704deeb'),
          description: message,
          variant: 'warning',
        });
        return false;
      } finally {
        setLocalIsRendering(false);
      }
    },
    [
      completeRender,
      reportRenderProgress,
      reportRenderState,
      resolveOverlays,
      resolveAudioTracks,
      resolveSources,
      runStep,
      show,
      validateTarget,
      translateUi,
      uiErrorText,
    ],
  );

  const render = renderOrigin && captureRenderSnapshot ? renderInBackground : renderLocally;
  return {
    render,
    isRendering: globalIsRendering || localIsRendering,
    progress: globalJob?.progress ?? localProgress,
    support,
    status: globalJob?.status,
  };
}
