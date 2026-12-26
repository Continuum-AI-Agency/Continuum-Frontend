'use client';

// One post's history: what its media was made from, what changed, who approved it, what was sent
// to the platform and what came back. Read from GET /drafts/:id/trace, the same answer MCP gives.

import {
  type ContentTraceAsset,
  type ContentTraceResponse,
  type ContentTraceStep,
  contentTraceResponseSchema,
  PUBLISH_PLATFORM_LABELS,
  type SentRequest,
  toPublishPlatform,
} from '@continuum/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { http } from '@/lib/api/http';

const MAX_ASSETS = 12;

type Translator = ReturnType<typeof useTranslations<'organic'>>;

const platformLabel = (platform: string): string => {
  const known = toPublishPlatform(platform);
  return known ? PUBLISH_PLATFORM_LABELS[known] : platform;
};

function stepText(step: ContentTraceStep, uiText: Translator): string {
  switch (step.kind) {
    case 'draft_created':
      return uiText('traceDraftCreated');
    case 'draft_changed':
      return uiText('traceDraftChanged', {
        fields: step.fields.map((field) => uiText('traceField', { field })).join(', '),
      });
    case 'status_changed':
      return uiText('traceStatusChanged', { status: step.to });
    case 'person_acted':
      return uiText('tracePersonActed', {
        action: step.action,
        name: step.actorName ?? uiText('traceSomeone'),
      });
    case 'ai_judged':
      return uiText('traceAiJudged', {
        outcome: step.label
          ? step.generative
            ? 'labelled'
            : 'declared'
          : step.generative
            ? 'unavailable'
            : 'none',
        platform: platformLabel(step.platform),
      });
    case 'sent':
      return uiText('traceSent', {
        platform: platformLabel(step.platform),
        count: step.requests.reduce((total, request) => total + request.times, 0),
      });
    case 'published':
      return uiText('tracePublished', { platform: platformLabel(step.platform) });
    case 'ai_label':
      return uiText('traceAiLabel', {
        status: step.outcome.status,
        platform: platformLabel(step.platform),
      });
    case 'failed':
      return uiText('traceFailed', { platform: platformLabel(step.platform) });
  }
}

/** The platform's own words, shown as given. */
function stepError(step: ContentTraceStep): string | null {
  if (step.kind === 'failed') return step.message ?? step.code;
  return step.kind === 'ai_label' && step.outcome.status === 'failed' ? step.outcome.error : null;
}

function SentRequests({ requests }: { requests: SentRequest[] }) {
  const uiText = useTranslations('organic');
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-2xs text-muted-foreground hover:text-foreground">
        {uiText('traceShowRequests')}
      </summary>
      <ol className="mt-1.5 flex flex-col gap-2">
        {requests.map((request, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a finished record, never reordered
          <li key={index} className="rounded-md border border-border/60 p-2 font-mono text-2xs">
            <p className="break-all">
              {request.method} {request.endpoint}
              {request.times > 1 ? ` ×${request.times}` : ''}
            </p>
            <p className="text-muted-foreground">
              {request.httpStatus === null
                ? uiText('traceNoAnswer')
                : uiText('traceAnswered', { status: String(request.httpStatus) })}
            </p>
            {request.fields || request.answer ? (
              <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all text-muted-foreground">
                {JSON.stringify(
                  {
                    ...(request.fields ? { sent: request.fields } : {}),
                    ...(request.answer ? { answer: request.answer } : {}),
                  },
                  null,
                  2,
                )}
              </pre>
            ) : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

function MediaOrigins({ assets }: { assets: ContentTraceAsset[] }) {
  const uiText = useTranslations('organic');
  const titles = new Map(assets.map((asset) => [asset.assetId, asset.title]));
  const nameOf = (id: string) => titles.get(id) ?? uiText('traceUntitled');
  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="text-xs font-medium">{uiText('traceMedia')}</h4>
      <ul className="flex flex-col gap-1.5">
        {assets.slice(0, MAX_ASSETS).map((asset) => (
          <li key={asset.assetId} className="text-xs">
            <p className="truncate" title={asset.title ?? undefined}>
              {nameOf(asset.assetId)}
            </p>
            <p className="text-2xs text-muted-foreground">
              {[
                uiText('traceAssetReason', { reason: asset.reason }),
                asset.model,
                asset.madeFrom.length > 0
                  ? uiText('traceMadeFrom', { names: asset.madeFrom.map(nameOf).join(', ') })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </li>
        ))}
      </ul>
      {assets.length > MAX_ASSETS ? (
        <p className="text-2xs text-muted-foreground">
          {uiText('traceMoreMedia', { count: assets.length - MAX_ASSETS })}
        </p>
      ) : null}
    </section>
  );
}

export function ContentTracePanel({ draftId }: { draftId: string }) {
  const uiText = useTranslations('organic');
  const format = useFormatter();
  const [trace, setTrace] = React.useState<ContentTraceResponse | null>(null);
  const [failed, setFailed] = React.useState(false);

  const load = React.useCallback(
    async (signal?: AbortSignal) => {
      setFailed(false);
      try {
        const next = await http.request<ContentTraceResponse>({
          path: `/api/organic/calendar/drafts/${encodeURIComponent(draftId)}/trace`,
          schema: contentTraceResponseSchema,
          signal,
        });
        if (!signal?.aborted) setTrace(next);
      } catch {
        if (!signal?.aborted) setFailed(true);
      }
    },
    [draftId],
  );
  React.useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (failed) {
    return (
      <div className="flex items-center justify-between gap-3 text-xs" role="alert">
        <p>{uiText('traceLoadFailed')}</p>
        <Button type="button" size="xs" variant="outline" onClick={() => void load()}>
          {uiText('traceRetry')}
        </Button>
      </div>
    );
  }
  if (!trace) {
    return (
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {uiText('traceLoading')}
      </p>
    );
  }

  const when = (at: string) =>
    format.dateTime(new Date(at), { dateStyle: 'medium', timeStyle: 'short' });
  const [first] = trace.steps;
  const older =
    trace.recordedSince === null ||
    (first !== undefined && Date.parse(first.at) < Date.parse(trace.recordedSince));

  return (
    <div className="flex flex-col gap-4">
      {trace.assets.length > 0 ? <MediaOrigins assets={trace.assets} /> : null}
      <section className="flex flex-col gap-1.5">
        <h4 className="text-xs font-medium">{uiText('traceSteps')}</h4>
        {trace.steps.length === 0 ? (
          <p className="text-xs text-muted-foreground">{uiText('traceEmpty')}</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {trace.steps.map((step, index) => {
              const error = stepError(step);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: two steps can share a kind and a time
                <li key={index} data-trace-step={step.kind} className="text-xs">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0">{stepText(step, uiText)}</p>
                    <time
                      dateTime={step.at}
                      className="shrink-0 text-2xs tabular-nums text-muted-foreground"
                    >
                      {when(step.at)}
                    </time>
                  </div>
                  {error ? <p className="break-words text-2xs text-destructive">{error}</p> : null}
                  {step.kind === 'sent' ? <SentRequests requests={step.requests} /> : null}
                </li>
              );
            })}
          </ol>
        )}
        {older && trace.steps.length > 0 ? (
          <p className="text-2xs text-muted-foreground">
            {trace.recordedSince
              ? uiText('traceRecordedSince', { date: when(trace.recordedSince) })
              : uiText('traceNotRecorded')}
          </p>
        ) : null}
      </section>
    </div>
  );
}
