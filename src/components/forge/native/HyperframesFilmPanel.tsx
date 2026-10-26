'use client';

import {
  type HyperframesFilmJobRequest,
  hyperframesFilmJobRequestSchema,
} from '@continuum/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { forgeQueryKeys } from '@/components/forge/queryKeys';
import { PageHeader } from '@/components/shared/PageHeader';
import { Panel } from '@/components/shared/Panel';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useSession } from '@/hooks/useSession';
import {
  cancelHyperframesFilmJob,
  fetchHyperframesFilmCapabilities,
  fetchHyperframesFilmJobHistory,
  submitHyperframesFilmJob,
} from '@/lib/library/hyperframesFilm';

const problem = (error: unknown) =>
  error instanceof Error ? error.message : 'The film request failed.';
const active = (state: string) => ['ready', 'claimed', 'rendering', 'saving'].includes(state);
const stateLabel = (state: string) =>
  state === 'ready'
    ? 'Queued'
    : active(state)
      ? 'Rendering'
      : state === 'completed'
        ? 'Saved to the Library'
        : state === 'cancelled'
          ? 'Cancelled'
          : 'Failed';
type Capabilities = Awaited<ReturnType<typeof fetchHyperframesFilmCapabilities>>;

function FilmSubmission({
  brandId,
  assetId,
  actorId,
  capabilities,
  onAccepted,
}: {
  brandId: string;
  assetId: string;
  actorId: string;
  capabilities: Capabilities;
  onAccepted: () => void;
}) {
  const intent = useRef<{ fingerprint: string; request: HyperframesFilmJobRequest } | null>(null);
  const form = useForm<HyperframesFilmJobRequest>({
    resolver: zodResolver(hyperframesFilmJobRequestSchema),
    defaultValues: {
      submissionId: crypto.randomUUID(),
      source: capabilities.source,
      targets: capabilities.targets,
      edits: capabilities.textFields.map((field) => ({
        fieldId: field.fieldId,
        value: field.value,
      })),
    },
  });
  const film = useMutation({
    mutationFn: (body: HyperframesFilmJobRequest) =>
      submitHyperframesFilmJob(brandId, assetId, body),
    onSuccess: () => {
      intent.current = null;
      onAccepted();
    },
  });
  const submit = form.handleSubmit((body) => {
    const edits = body.edits.filter(
      (edit) =>
        capabilities.textFields.find((field) => field.fieldId === edit.fieldId)?.value !==
        edit.value,
    );
    const fingerprint = JSON.stringify({
      actorId,
      brandId,
      source: body.source,
      targets: body.targets,
      edits,
    });
    if (intent.current?.fingerprint !== fingerprint)
      intent.current = {
        fingerprint,
        request: { ...body, edits, submissionId: crypto.randomUUID() },
      };
    film.mutate(intent.current.request);
  });
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <FieldSet>
        <FieldLegend>Compositions</FieldLegend>
        <p className="text-sm text-muted-foreground">
          Each selected composition becomes its own film. Select all available compositions for the
          full project.
        </p>
        <Controller
          name="targets"
          control={form.control}
          render={({ field }) => (
            <FieldGroup>
              {capabilities.targets.map((target, index) => (
                <Field
                  key={target.nodeId}
                  orientation="horizontal"
                  data-invalid={!!form.formState.errors.targets}
                >
                  <Checkbox
                    id={`film-root-${index}`}
                    disabled={film.isPending}
                    checked={field.value.some((item) => item.nodeId === target.nodeId)}
                    onCheckedChange={(checked) =>
                      field.onChange(
                        checked
                          ? capabilities.targets.filter(
                              (item) =>
                                item.nodeId === target.nodeId ||
                                field.value.some((selected) => selected.nodeId === item.nodeId),
                            )
                          : field.value.filter((item) => item.nodeId !== target.nodeId),
                      )
                    }
                  />
                  <FieldLabel htmlFor={`film-root-${index}`}>
                    Composition {index + 1} · {target.width} × {target.height} ·{' '}
                    {target.durationSeconds}s · {target.fps} fps
                  </FieldLabel>
                </Field>
              ))}
              <FieldError>{form.formState.errors.targets?.message}</FieldError>
            </FieldGroup>
          )}
        />
      </FieldSet>
      {capabilities.refusals.map((refusal) => (
        <Alert key={refusal.nodeId}>
          <AlertTitle>Composition unavailable</AlertTitle>
          <AlertDescription>
            {refusal.message} A partial selection does not deliver the full project.
          </AlertDescription>
        </Alert>
      ))}
      <FieldGroup>
        {capabilities.textFields.map((field, index) => (
          <Field key={field.fieldId} data-invalid={!!form.formState.errors.edits?.[index]?.value}>
            <FieldLabel htmlFor={`hyperframes-copy-${index}`}>Copy {index + 1}</FieldLabel>
            <Textarea
              id={`hyperframes-copy-${index}`}
              rows={2}
              maxLength={10000}
              disabled={film.isPending}
              {...form.register(`edits.${index}.value`)}
              aria-invalid={!!form.formState.errors.edits?.[index]?.value}
            />
            <FieldError>{form.formState.errors.edits?.[index]?.value?.message}</FieldError>
          </Field>
        ))}
      </FieldGroup>
      <p className="text-sm text-muted-foreground">
        Text edits are tied to this upload. Layout and other layers render as authored.
      </p>
      {film.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Could not queue the film</AlertTitle>
          <AlertDescription>
            {problem(film.error)} Retry preserves the same request.
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={film.isPending || !capabilities.targets.length}>
        {film.isPending ? 'Queuing…' : 'Render selected compositions'}
      </Button>
    </form>
  );
}

/** Durable history is independent of today's source head and survives closing this panel. */
export function HyperframesFilmPanel({
  brandId,
  assetId,
  name,
  onBack,
}: {
  brandId: string;
  assetId: string;
  name: string;
  onBack?: () => void;
}) {
  const { user } = useSession();
  const actorId = user?.id ?? '';
  const client = useQueryClient();
  const refreshedPlayback = useRef(new Set<string>());
  const [pollUntil, setPollUntil] = useState(() => Date.now() + 15 * 60_000);
  const capabilities = useQuery({
    queryKey: forgeQueryKeys.hyperframesFilmCapabilities(brandId, actorId, assetId),
    queryFn: ({ signal }) => fetchHyperframesFilmCapabilities(brandId, assetId, signal),
    enabled: !!actorId,
    retry: false,
  });
  const historyKey = forgeQueryKeys.hyperframesFilmJobs(brandId, actorId, assetId);
  const history = useQuery({
    queryKey: historyKey,
    queryFn: ({ signal }) => fetchHyperframesFilmJobHistory(brandId, assetId, signal),
    enabled: !!actorId,
    retry: false,
    refetchInterval: (query) =>
      Date.now() < pollUntil && query.state.data?.jobs.some((job) => active(job.state))
        ? 2000
        : false,
  });
  const refresh = () => {
    setPollUntil(Date.now() + 15 * 60_000);
    void client.invalidateQueries({ queryKey: historyKey });
  };
  const cancel = useMutation({
    mutationFn: (jobId: string) => cancelHyperframesFilmJob(brandId, assetId, jobId),
    onSuccess: refresh,
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <PageHeader
        title={name}
        description="HyperFrames films"
        action={
          onBack ? (
            <Button variant="ghost" onClick={onBack}>
              Back to templates
            </Button>
          ) : undefined
        }
      />
      <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-2">
        <Panel title="Copy and compositions" bodyClassName="flex flex-col gap-3 overflow-y-auto">
          {capabilities.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Template fields are unavailable</AlertTitle>
              <AlertDescription>{problem(capabilities.error)}</AlertDescription>
            </Alert>
          ) : !capabilities.data ? (
            <Skeleton className="h-40" />
          ) : (
            <FilmSubmission
              key={`${actorId}:${brandId}:${assetId}:${JSON.stringify(capabilities.data.source)}`}
              brandId={brandId}
              assetId={assetId}
              actorId={actorId}
              capabilities={capabilities.data}
              onAccepted={refresh}
            />
          )}
        </Panel>
        <Panel title="Films" bodyClassName="flex flex-col gap-3 overflow-y-auto">
          <Button variant="outline" onClick={refresh} disabled={!actorId || history.isFetching}>
            Refresh films and playback
          </Button>
          {history.isError || cancel.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Could not update films</AlertTitle>
              <AlertDescription>{problem(history.error ?? cancel.error)}</AlertDescription>
            </Alert>
          ) : null}
          {!history.data ? (
            <Skeleton className="h-40" />
          ) : history.data.jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Films render in the background and are saved to the Library. You can close this panel
              and return later.
            </p>
          ) : (
            history.data.jobs.map((job) => (
              <div key={job.jobId} className="flex flex-col gap-2">
                <p role="status" className="text-sm">
                  {stateLabel(job.state)} · {job.targets.length} composition
                  {job.targets.length === 1 ? '' : 's'} ·{' '}
                  {job.wholeProject ? 'Full project' : 'Partial selection'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(job.createdAt).toLocaleString()}
                </p>
                {job.error ? (
                  <Alert variant="destructive">
                    <AlertTitle>Film interrupted</AlertTitle>
                    <AlertDescription>{job.error.message}</AlertDescription>
                  </Alert>
                ) : null}
                {active(job.state) ? (
                  <Button
                    variant="outline"
                    disabled={cancel.isPending}
                    onClick={() => cancel.mutate(job.jobId)}
                  >
                    Cancel film request
                  </Button>
                ) : null}
                {job.outputs.map((output, index) => (
                  <div key={output.versionId} className="flex flex-col gap-1">
                    <p className="text-sm">
                      Composition{' '}
                      {job.targets.findIndex((target) => target.nodeId === output.nodeId) + 1 ||
                        index + 1}
                    </p>
                    {/* biome-ignore lint/a11y/useMediaCaption: uploaded motion templates do not supply a caption track */}
                    <video
                      src={output.url}
                      controls
                      preload="metadata"
                      className="w-full rounded-md bg-black"
                      onError={() => {
                        if (!refreshedPlayback.current.has(output.versionId)) {
                          refreshedPlayback.current.add(output.versionId);
                          void client.invalidateQueries({ queryKey: historyKey });
                        }
                      }}
                    />
                  </div>
                ))}
              </div>
            ))
          )}
        </Panel>
      </div>
    </div>
  );
}
