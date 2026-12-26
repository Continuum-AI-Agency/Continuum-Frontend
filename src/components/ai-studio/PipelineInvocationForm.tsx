'use client';

import {
  type MediaAsset,
  type PipelineCapabilityV2,
  type PipelineInvocationInput,
  type PipelineInvocationRequest,
  type PipelineRunArtifact,
  type PipelineRunReceipt,
  pipelineInvocationRequestSchema,
} from '@continuum/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocale as useUiLocale, useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { elementCategoryLabel } from '@/components/ai-studio/elements/elementPresentation';
import { Box, FileImage, Play, Spinner } from '@/components/icons';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useValidationErrorMap } from '@/i18n/validation';
import { useElements } from '@/lib/ai-studio/elements';
import { startPipelineRun, waitForPipelineRun } from '@/lib/ai-studio/pipelines';
import { useStudioLibraryBrowser } from '@/lib/creative-assets/useStudioLibraryBrowser';
import { formatDecimal } from '@/lib/format/decimal';
import { cn } from '@/lib/utils';

type PinnedAsset = { asset_id: string; version_id: string };
type FormValues = {
  inputs: Record<string, string | PinnedAsset[]>;
};
type PipelineRunExecutor = (
  invocation: PipelineInvocationRequest,
  signal: AbortSignal,
) => Promise<PipelineRunReceipt>;

const pinnedAssetSchema = z.object({ asset_id: z.string().uuid(), version_id: z.string().uuid() });

function inputValueSchema(
  input: PipelineCapabilityV2['inputs'][number],
  t: ReturnType<typeof useUiTranslations<'studio'>>,
) {
  if (input.kind === 'asset') {
    return z.array(pinnedAssetSchema).min(input.min_items).max(input.max_items);
  }
  if (input.kind === 'element') {
    const selected = z.string().uuid(t('choose_an_element_a5f12fb6'));
    return input.required ? selected : z.union([selected, z.literal('')]);
  }
  // The sequence JSON; empty runs the published cut. The server refuses a bad one by shot.
  if (input.kind === 'direction') return z.string();
  let text = z.string();
  const minimum = input.required ? Math.max(1, input.min_length ?? 0) : (input.min_length ?? 0);
  if (minimum > 0) text = text.min(minimum, t('validationInputTooShort', { label: input.label }));
  if (input.max_length)
    text = text.max(input.max_length, t('validationInputTooLong', { label: input.label }));
  return input.required ? text : z.union([z.literal(''), text]);
}

function buildFormSchema(
  capability: PipelineCapabilityV2,
  t: ReturnType<typeof useUiTranslations<'studio'>>,
) {
  const inputs = Object.fromEntries(
    capability.inputs.map((input) => [input.input_id, inputValueSchema(input, t)]),
  );
  return z.object({ inputs: z.object(inputs) });
}

function defaultValues(capability: PipelineCapabilityV2): FormValues {
  return {
    inputs: Object.fromEntries(
      capability.inputs.map((input) => [input.input_id, input.kind === 'asset' ? [] : '']),
    ),
  };
}

function mediaMatches(asset: MediaAsset, media: string): boolean {
  if (media === 'other') return true;
  if (media === 'audio') return asset.mimeType.toLowerCase().startsWith('audio/');
  return asset.kind === media;
}

function AssetInput({
  brandId,
  input,
  selected,
  onChange,
}: {
  brandId: string;
  input: Extract<PipelineCapabilityV2['inputs'][number], { kind: 'asset' }>;
  selected: PinnedAsset[];
  onChange: (value: PinnedAsset[]) => void;
}) {
  const translateUi = useUiTranslations('studio');

  const initialKind = input.media === 'image' || input.media === 'video' ? input.media : 'all';
  const { assets, loading, query, setQuery, error } = useStudioLibraryBrowser(brandId, {
    initialFilters: { kind: initialKind },
  });
  const choices = assets.filter(
    (asset) => mediaMatches(asset, input.media) && Boolean(asset.headVersionId),
  );

  const toggle = (asset: MediaAsset) => {
    if (!asset.headVersionId) return;
    const exists = selected.some((item) => item.asset_id === asset.id);
    if (exists) {
      onChange(selected.filter((item) => item.asset_id !== asset.id));
      return;
    }
    const next = [...selected, { asset_id: asset.id, version_id: asset.headVersionId }];
    onChange(input.max_items === 1 ? next.slice(-1) : next.slice(0, input.max_items));
  };

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={translateUi('search_value0_f834f781', { value0: String(input.label) })}
        placeholder={translateUi('search_value0_assets_94bba2bd', { value0: String(input.media) })}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {loading ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Spinner className="size-3 animate-spin" aria-hidden />{' '}
          {translateUi('reading_the_library_c11aab21')}
        </p>
      ) : (
        <div className="grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto">
          {choices.map((asset) => {
            const active = selected.some((item) => item.asset_id === asset.id);
            return (
              <button
                key={asset.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggle(asset)}
                className={cn(
                  'flex min-w-0 items-center gap-2 rounded-md border px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50',
                )}
              >
                {asset.kind === 'video' ? (
                  <Play className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                ) : (
                  <FileImage className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-xs">{asset.title ?? asset.fileName}</span>
                  <span className="block font-mono text-3xs text-muted-foreground">
                    {translateUi('exact_version_68ab8187')} {asset.headVersionId?.slice(0, 8)}
                  </span>
                </span>
              </button>
            );
          })}
          {choices.length === 0 ? (
            <p className="col-span-2 text-xs text-muted-foreground">
              {translateUi('no_versioned_2bcee361')} {input.media}{' '}
              {translateUi('assets_found_365e775e')}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ElementInput({
  brandId,
  input,
  selectedId,
  onChange,
}: {
  brandId: string;
  input: Extract<PipelineCapabilityV2['inputs'][number], { kind: 'element' }>;
  selectedId: string;
  onChange: (value: string) => void;
}) {
  const translateUi = useUiTranslations('studio');

  const { elements, isLoading, isError } = useElements(brandId);
  const choices = elements.filter((element) => input.allowed_categories.includes(element.category));

  if (isLoading)
    return (
      <p className="text-xs text-muted-foreground">{translateUi('reading_elements_fbcafd3b')}</p>
    );
  if (isError)
    return (
      <p className="text-xs text-destructive">{translateUi('could_not_read_elements_37b80391')}</p>
    );
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {choices.map((element) => (
        <button
          key={element.id}
          type="button"
          aria-pressed={selectedId === element.id}
          onClick={() => onChange(element.id)}
          className={cn(
            'flex min-w-0 items-center gap-2 rounded-md border px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            selectedId === element.id
              ? 'border-primary bg-primary/5'
              : 'border-border hover:bg-muted/50',
          )}
        >
          <Box className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0">
            <span className="block truncate text-xs">{element.name}</span>
            <span className="block text-3xs text-muted-foreground">
              {elementCategoryLabel(element.category, translateUi)}{' '}
              {translateUi('element_4e5b548d')}
            </span>
          </span>
        </button>
      ))}
      {choices.length === 0 ? (
        <p className="col-span-2 text-xs text-muted-foreground">
          {translateUi('no_matching_elements_create_one_in__840857f0')}
        </p>
      ) : null}
    </div>
  );
}

function artifactIdentity(artifact: PipelineRunArtifact): string {
  if (artifact.kind === 'asset') {
    return `asset ${artifact.asset.asset_id.slice(0, 8)} · version ${artifact.asset.version_id.slice(0, 8)}`;
  }
  if (artifact.kind === 'planner_draft') {
    const count = artifact.draft.assets.length;
    return `planner draft ${artifact.draft.draftId.slice(0, 8)} · ${count} asset${count === 1 ? '' : 's'}`;
  }
  return `Candidate Element · ${artifact.candidate.category} · ${artifact.candidate.member_assets.length} member${artifact.candidate.member_assets.length === 1 ? '' : 's'}`;
}

function PipelineReceipt({
  capability,
  receipt,
}: {
  capability: PipelineCapabilityV2;
  receipt: PipelineRunReceipt;
}) {
  const translateUi = useUiTranslations('studio');

  const decimalLocale = useUiLocale();

  if (receipt.error) {
    return (
      <div role="alert" className="border-t border-border pt-3 text-xs text-destructive">
        <p className="font-medium">{receipt.error.message}</p>
        <p className="font-mono text-3xs">{receipt.error.code}</p>
      </div>
    );
  }

  const cost = receipt.cost;
  return (
    <section
      className="flex flex-col gap-3 border-t border-border pt-3"
      aria-label={translateUi('pipeline_outputs_d221da2a')}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium">{translateUi('run_outputs_691b7e7e')}</p>
        <Pill variant={receipt.status === 'completed' ? 'success' : 'muted'}>
          <PillIndicator
            variant={receipt.status === 'completed' ? 'success' : 'info'}
            pulse={receipt.status === 'queued' || receipt.status === 'running'}
          />
          {receipt.status}
        </Pill>
      </div>
      {capability.outputs.map((output) => {
        const artifacts = receipt.artifacts.filter(
          (artifact) => artifact.output_id === output.output_id,
        );
        return (
          <section key={output.output_id} aria-labelledby={`pipeline-output-${output.output_id}`}>
            <p id={`pipeline-output-${output.output_id}`} className="text-xs font-medium">
              {output.label}
            </p>
            {artifacts.map((artifact) => (
              <div key={artifact.artifact_id} className="mt-1 border-l border-border pl-2 text-xs">
                {artifact.kind === 'element_candidate' ? (
                  <p className="font-medium">{artifact.candidate.name}</p>
                ) : null}
                <p className="font-mono text-3xs text-muted-foreground">
                  {artifactIdentity(artifact)}
                </p>
                {artifact.kind === 'element_candidate' ? (
                  <p className="font-mono text-3xs text-muted-foreground">
                    {translateUi('reference_52367a66')}{' '}
                    {artifact.candidate.reference_asset.asset_id.slice(0, 8)}{' '}
                    {translateUi('version_01ed56b7')}{' '}
                    {artifact.candidate.reference_asset.version_id.slice(0, 8)}
                  </p>
                ) : null}
              </div>
            ))}
          </section>
        );
      })}
      {cost ? (
        <p className="text-3xs text-muted-foreground">
          {cost.amount_minor === null
            ? translateUi('cost_not_recorded_5aa5a2ef')
            : `${formatDecimal(cost.amount_minor / 100, 2, decimalLocale)} ${cost.currency}`}{' '}
          · {cost.generation_count} {translateUi('generations_quality_0660e5b0')}{' '}
          {Math.round((receipt.quality?.score ?? 0) * 100)}%
        </p>
      ) : null}
    </section>
  );
}

/** Unparseable text goes as-is, so the server's refusal names what is wrong with it. */
function parsedJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function invocationInputs(
  capability: PipelineCapabilityV2,
  values: FormValues,
): Record<string, PipelineInvocationInput> {
  const resolved: Record<string, PipelineInvocationInput> = {};
  for (const input of capability.inputs) {
    const value = values.inputs[input.input_id];
    if (input.kind === 'asset' && Array.isArray(value) && value.length > 0) {
      resolved[input.input_id] = { kind: 'asset', assets: value };
    } else if (input.kind === 'element' && typeof value === 'string' && value) {
      resolved[input.input_id] = { kind: 'element', element_id: value };
    } else if (input.kind === 'text' && typeof value === 'string' && value.trim()) {
      resolved[input.input_id] = { kind: 'text', value: value.trim() };
    } else if (input.kind === 'direction' && typeof value === 'string' && value.trim()) {
      resolved[input.input_id] = { kind: 'direction', sequence: parsedJson(value) };
    }
  }
  return resolved;
}

async function executePipelineRun(
  invocation: PipelineInvocationRequest,
  signal: AbortSignal,
): Promise<PipelineRunReceipt> {
  const accepted = await startPipelineRun(invocation);
  return accepted.status === 'queued' || accepted.status === 'running'
    ? waitForPipelineRun(invocation.brand_profile_id, accepted.run_id, { signal })
    : accepted;
}

export function PipelineInvocationForm({
  brandId,
  capability,
  executePipeline = executePipelineRun,
  preview = false,
}: {
  brandId: string;
  capability: PipelineCapabilityV2;
  executePipeline?: PipelineRunExecutor;
  /** The form as publishing would ship it: fillable, never submitted (nothing is published yet). */
  preview?: boolean;
}) {
  const validationErrorMap = useValidationErrorMap();

  const translateUi = useUiTranslations('studio');

  const schema = useMemo(() => buildFormSchema(capability, translateUi), [capability, translateUi]);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema, { error: validationErrorMap }),
    defaultValues: defaultValues(capability),
  });
  const [receipt, setReceipt] = useState<PipelineRunReceipt | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const runAbort = useRef<AbortController | null>(null);

  useEffect(() => () => runAbort.current?.abort(), []);

  const submit = form.handleSubmit(async (values) => {
    if (preview) return;
    setRunning(true);
    setRunError(null);
    runAbort.current?.abort();
    const controller = new AbortController();
    runAbort.current = controller;
    try {
      const invocation = pipelineInvocationRequestSchema.parse({
        brand_profile_id: brandId,
        pipeline_id: capability.pipeline_id,
        identity: capability.identity,
        idempotency_key: crypto.randomUUID(),
        origin: 'client',
        inputs: invocationInputs(capability, values),
      }) as PipelineInvocationRequest;
      const settled = await executePipeline(invocation, controller.signal);
      setReceipt(settled);
    } catch (error) {
      if (!controller.signal.aborted) {
        setRunError(error instanceof Error ? error.message : 'The pipeline could not be started.');
      }
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" data-testid="pipeline-invocation-form">
      <div className="flex flex-col gap-3">
        {capability.inputs.map((input) => (
          <Controller
            key={input.input_id}
            control={form.control}
            name={`inputs.${input.input_id}`}
            render={({ field, fieldState }) => (
              <div className="flex flex-col gap-1.5">
                <Label
                  {...(input.kind === 'text'
                    ? { htmlFor: `pipeline-input-${input.input_id}` }
                    : { id: `pipeline-input-${input.input_id}-label` })}
                >
                  {input.label}
                  <span aria-hidden>
                    {input.required ? ' *' : translateUi('optional_edbfc3dc')}
                  </span>
                </Label>
                {input.description ? (
                  <p className="text-xs text-muted-foreground">{input.description}</p>
                ) : null}
                {input.kind === 'text' || input.kind === 'direction' ? (
                  <Textarea
                    id={`pipeline-input-${input.input_id}`}
                    rows={input.kind === 'direction' ? 8 : 3}
                    className={input.kind === 'direction' ? 'font-mono text-xs' : undefined}
                    value={String(field.value)}
                    onChange={field.onChange}
                  />
                ) : input.kind === 'asset' ? (
                  <fieldset aria-labelledby={`pipeline-input-${input.input_id}-label`}>
                    <AssetInput
                      brandId={brandId}
                      input={input}
                      selected={(field.value as PinnedAsset[]) ?? []}
                      onChange={field.onChange}
                    />
                  </fieldset>
                ) : (
                  <fieldset aria-labelledby={`pipeline-input-${input.input_id}-label`}>
                    <ElementInput
                      brandId={brandId}
                      input={input}
                      selectedId={String(field.value)}
                      onChange={field.onChange}
                    />
                  </fieldset>
                )}
                {fieldState.error ? (
                  <p className="text-xs text-destructive">{fieldState.error.message}</p>
                ) : null}
              </div>
            )}
          />
        ))}
      </div>

      {runError ? (
        <p role="alert" className="text-xs text-destructive">
          {runError}
        </p>
      ) : null}
      {preview ? null : (
        <Button type="submit" size="sm" disabled={running}>
          {running ? <Spinner className="size-3.5 animate-spin" aria-hidden /> : null}
          {running ? translateUi('running_46c54136') : translateUi('run_pipeline_c415e404')}
        </Button>
      )}
      {receipt ? <PipelineReceipt capability={capability} receipt={receipt} /> : null}
    </form>
  );
}
