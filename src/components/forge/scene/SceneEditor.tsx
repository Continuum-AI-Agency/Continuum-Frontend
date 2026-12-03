'use client';

import {
  type BlendOutput,
  MAX_FRAMES,
  type SceneTemplateView,
  saveTemplateRevisionRequestSchema,
  type TemplateRevisionVariant,
  templateDisplayName,
} from '@continuum/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Clapperboard, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useMemo, useReducer, useState } from 'react';
import { forgeDeepLinkHref } from '@/components/forge/forgeDeepLink';
import { FORGE_STALE_MS, forgeQueryKeys } from '@/components/forge/queryKeys';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import { fetchSceneTemplate, sceneProblem } from '@/lib/library/sceneTemplates';
import {
  fetchTemplateRevisionVariants,
  fetchTemplateSources,
  savePinnedTemplateRevision,
} from '@/lib/library/templateSources';
import { useNativeWorkingCopy } from '../native/useNativeWorkingCopy';
import { VersionControlPanel } from '../VersionControlPanel';
import { SceneInspector } from './SceneInspector';
import { ScenePreviewStage } from './ScenePreviewStage';
import { SceneRenderPanel } from './SceneRenderPanel';
import {
  initialSceneEditor,
  type SceneChanges,
  type SceneEditorAction,
  sceneEditorReducer,
} from './sceneEditorReducer';
import { useScenePreview } from './useScenePreview';
import { useSceneRenderJob } from './useSceneRenderJob';

// The Blender scene editor: the file's fields on the left, a draft of the picked camera in the
// middle, final renders on the right. Saved native revisions use the shared coordinator.

type SceneMediaType = BlendOutput['mediaType'];

const sceneFrameCount = (output: BlendOutput) => output.frameEnd - output.frameStart + 1;

/**
 * What Render final makes until someone picks. The parse's type is a hint — a still often keeps
 * Blender's default frame range — so a range no render accepts defaults to a still.
 */
function defaultSceneMediaType(output: BlendOutput): SceneMediaType {
  const frames = sceneFrameCount(output);
  return frames <= 1 || frames > MAX_FRAMES ? 'image' : output.mediaType;
}

/** Still or animation for Render final. A one-frame output is a still and offers no choice. */
function SceneMediaTypePicker({
  output,
  value,
  onChange,
}: {
  output: BlendOutput;
  value: SceneMediaType;
  onChange: (next: SceneMediaType) => void;
}) {
  const translateUi = useUiTranslations('forge');

  const frames = sceneFrameCount(output);
  if (frames <= 1) return null;
  const tooLong = frames > MAX_FRAMES;
  return (
    <RadioGroup
      aria-label={translateUi('render_as_b696ffa7')}
      value={value}
      onValueChange={(next) => onChange(next as SceneMediaType)}
      className="flex w-auto flex-wrap items-center gap-x-3 gap-y-1"
    >
      <Label className="text-xs font-normal">
        <RadioGroupItem value="image" />
        {translateUi('still_frame_value0_abfe17ef', { value0: String(output.frameStart) })}
      </Label>
      <Label className="text-xs font-normal">
        <RadioGroupItem value="video" disabled={tooLong} />
        {translateUi('animation_value0_frames_391eaf1a', { value0: String(frames) })}
      </Label>
      {tooLong ? (
        <span className="text-2xs text-muted-foreground">
          {translateUi('blender_s_range_is_value0_frames_re_29367d15', {
            value0: String(frames),
            value1: String(MAX_FRAMES),
          })}
        </span>
      ) : null}
    </RadioGroup>
  );
}

export function SceneEditor({
  brandId,
  assetId,
  revisionId,
}: {
  brandId: string;
  assetId: string;
  revisionId?: string;
}) {
  const translateUi = useUiTranslations('forge');

  const queryClient = useQueryClient();
  const [openedRevision, setOpenedRevision] = useState(revisionId);
  const variants = useQuery({
    queryKey: forgeQueryKeys.revisionVariants(brandId, assetId),
    queryFn: () => fetchTemplateRevisionVariants(brandId, assetId, true),
    retry: false,
  });
  const exactRevisionId =
    openedRevision ??
    revisionId ??
    variants.data?.find((item) => item.original)?.draftHeadRevisionId;
  const view = useQuery({
    queryKey: [
      ...forgeQueryKeys.sceneTemplate(brandId, assetId),
      ...(exactRevisionId ? [exactRevisionId] : []),
    ],
    queryFn: ({ signal }) => fetchSceneTemplate(brandId, assetId, signal, exactRevisionId),
    staleTime: FORGE_STALE_MS.active,
    enabled: !!exactRevisionId || variants.isSuccess,
  });
  // The name lives on the template source row, which the Forge gallery has usually cached already.
  const sources = useQuery({
    queryKey: forgeQueryKeys.templateSources(brandId),
    queryFn: () => fetchTemplateSources(brandId),
    staleTime: FORGE_STALE_MS.lists,
  });
  const source = sources.data?.find((candidate) => candidate.assetId === assetId);
  const name = source
    ? (source.displayName ?? templateDisplayName(source.parse?.filename))
    : 'Blender template';

  if (variants.isError && !exactRevisionId)
    return (
      <p role="alert">
        {translateUi('sceneVersionHistoryUnreadable')}{' '}
        <Button onClick={() => void variants.refetch()}>
          {translateUi('retry_revisions_95e8bf97')}
        </Button>
      </p>
    );
  if (view.isPending) {
    return (
      <div
        role="status"
        aria-label={translateUi('reading_the_scene_708494d1')}
        className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[18rem_minmax(0,1fr)_20rem]"
      >
        <Skeleton className="h-96 bg-muted/70" />
        <Skeleton className="h-96 bg-muted/70" />
        <Skeleton className="h-96 bg-muted/70" />
      </div>
    );
  }
  if (view.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 p-3 text-sm text-destructive">
        {sceneProblem(view.error).message}
        <Button size="sm" variant="outline" onClick={() => void view.refetch()}>
          {' '}
          {translateUi('retry_942087cc')}
        </Button>
      </div>
    );
  }
  return (
    // A newer version is a different set of fields: its edits start from its own defaults.
    <SceneEditorBody
      key={`${view.data.versionId}:${view.data.revisionId ?? 'source'}`}
      brandId={brandId}
      assetId={assetId}
      name={name}
      view={view.data}
      variants={variants.data ?? []}
      onOpenRevision={setOpenedRevision}
      onSaved={async () => {
        await queryClient.invalidateQueries({
          queryKey: forgeQueryKeys.revisionVariants(brandId, assetId),
        });
      }}
      onReload={() =>
        void queryClient.invalidateQueries({
          queryKey: forgeQueryKeys.sceneTemplate(brandId, assetId),
        })
      }
    />
  );
}

function SceneEditorBody({
  brandId,
  assetId,
  name,
  view,
  variants,
  onOpenRevision,
  onSaved,
  onReload,
}: {
  brandId: string;
  assetId: string;
  name: string;
  view: SceneTemplateView;
  variants: TemplateRevisionVariant[];
  onOpenRevision: (id: string) => void;
  onSaved: () => Promise<void>;
  onReload: () => void;
}) {
  const translateUi = useUiTranslations('forge');

  const [state, localDispatch] = useReducer(sceneEditorReducer, view, initialSceneEditor);
  const variant = variants.find((item) =>
    item.revisions.some((revision) => revision.id === view.revisionId),
  );
  const revision = variant?.revisions.find((item) => item.id === view.revisionId);
  const sourceValues = useMemo(
    () =>
      ({
        ...Object.fromEntries(
          view.fields
            .filter((field) => field.default !== null)
            .map((field) => [field.key, field.default]),
        ),
        ...view.values,
      }) as SceneChanges,
    [view],
  );
  const copy = useNativeWorkingCopy<{ values: SceneChanges; outputId: string | null }>({
    brandId,
    family: 'blender',
    selection: variant && revision ? { variant, revision } : undefined,
    initial: { values: sourceValues, outputId: view.outputs[0]?.id ?? null },
    restore: (snapshot) =>
      localDispatch({
        type: 'restore',
        changes: Object.fromEntries(
          Object.entries(snapshot.values).filter(
            ([key, value]) => JSON.stringify(value) !== JSON.stringify(sourceValues[key]),
          ),
        ),
        outputId: snapshot.outputId,
      }),
  });
  const [saveTarget, setSaveTarget] = useState<'current' | 'new'>('current');
  const [variantName, setVariantName] = useState(() => translateUi('sceneDefaultVariantName'));
  const registry = !!view.revisionId;
  const dispatch = (action: SceneEditorAction) => {
    if (registry && (!copy.ready || copy.readOnly)) return;
    if (
      registry &&
      (action.type === 'undo' || action.type === 'redo' || action.type === 'resetAll')
    ) {
      void copy.history(action.type === 'resetAll' ? 'discard' : action.type, {
        tool: 'Forge scene editor',
        button: action.type === 'undo' ? 'Undo' : action.type === 'redo' ? 'Redo' : 'Reset',
      });
      return;
    }
    const next = sceneEditorReducer(state, action);
    if (registry && action.type !== 'select' && action.type !== 'restore')
      copy.change(
        { values: { ...sourceValues, ...next.changes }, outputId: next.outputId },
        {
          tool: 'Forge scene inspector',
          ...(action.type === 'set'
            ? { control: view.fields.find((field) => field.key === action.key)?.name ?? action.key }
            : action.type === 'resetField'
              ? { button: `Reset ${action.key}` }
              : { control: 'Output' }),
        },
        action.type === 'set' || action.type === 'resetField'
          ? [`blender:${action.key}`]
          : ['blender:output'],
        action.type === 'set' ? action.key : null,
      );
    localDispatch(action);
  };
  const save = async () => {
    const saved = await copy.save(
      (base, snapshot, id) => ({
        ...saveTemplateRevisionRequestSchema.parse({
          brandId,
          parentRevisionId: base.baseRevisionId,
          expectedHeadRevisionId: base.baseRevisionId,
          idempotencyKey: id,
          ...(saveTarget === 'new' ? { name: variantName } : { variantId: base.variantId }),
          edits: {
            blender: {
              values: snapshot.values,
              ...(snapshot.outputId ? { outputId: snapshot.outputId } : {}),
            },
          },
          origin: { tool: 'Forge scene editor', button: 'Save native revision' },
        }),
      }),
      (intent) => savePinnedTemplateRevision(intent.assetId, intent.body, intent.userId),
      { tool: 'Forge scene editor', button: 'Save native revision' },
    );
    if (saved) {
      await onSaved();
      onOpenRevision(saved.revision.id);
    }
  };
  const output = view.outputs.find((candidate) => candidate.id === state.outputId) ?? null;
  // Cleared whenever the output changes, so each output starts from its own default.
  const [pickedMediaType, setPickedMediaType] = useState<SceneMediaType | null>(null);
  const mediaType = output ? (pickedMediaType ?? defaultSceneMediaType(output)) : null;
  const cameras = useMemo(() => new Set(view.outputs.map((entry) => entry.camera)), [view.outputs]);
  const preview = useScenePreview({
    brandId,
    assetId,
    versionId: copy.state?.base.sourceVersionId ?? view.versionId,
    revisionId: copy.state?.base.baseRevisionId ?? view.revisionId,
    outputId: registry && !copy.ready ? null : (output?.id ?? null),
    values: state.changes,
  });
  const render = useSceneRenderJob(brandId, assetId);
  const changed = Object.keys(state.changes).length;
  const stale = [preview.error, render.error].some(
    (error) => error && sceneProblem(error).code === 'scene_version_stale',
  );

  if (registry && !copy.ready)
    return (
      <div role="status">
        {translateUi('nativeOpeningPrivateCopy')} {copy.error && <p role="alert">{copy.error}</p>}
      </div>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={forgeDeepLinkHref({ templateAssetId: assetId, renderSetId: null, rowId: null })}
            className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'gap-1' })}
          >
            <ArrowLeft className="size-3.5" aria-hidden /> {translateUi('template_0575f29d')}
          </Link>
          <h1 className="min-w-0 truncate text-base font-semibold">{name}</h1>
          <Badge variant={changed ? 'violet' : 'muted'} className="text-2xs">
            {changed
              ? translateUi('value0_changed_579d06b0', { value0: String(changed) })
              : view.revisionId
                ? translateUi('sceneAsSavedInRevision')
                : translateUi('as_in_the_file_d9d0a6c0')}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={translateUi('undo_a8283ade')}
            disabled={registry ? !copy.state?.history.past.length : !state.past.length}
            onClick={() => dispatch({ type: 'undo' })}
          >
            <Undo2 aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={translateUi('redo_74273989')}
            disabled={registry ? !copy.state?.history.future.length : !state.future.length}
            onClick={() => dispatch({ type: 'redo' })}
          >
            <Redo2 aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1"
            disabled={!changed}
            onClick={() => dispatch({ type: 'resetAll' })}
          >
            <RotateCcw className="size-3.5" aria-hidden /> {translateUi('reset_daee7606')}
          </Button>
          {output && mediaType ? (
            <SceneMediaTypePicker output={output} value={mediaType} onChange={setPickedMediaType} />
          ) : null}
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={!output || render.starting}
            onClick={() =>
              output &&
              mediaType &&
              render.start({
                versionId: copy.state?.base.sourceVersionId ?? view.versionId,
                ...(copy.state?.base.baseRevisionId || view.revisionId
                  ? { revisionId: copy.state?.base.baseRevisionId ?? view.revisionId }
                  : {}),
                outputId: output.id,
                values: state.changes,
                overrides: { mediaType },
              })
            }
          >
            <Clapperboard className="size-3.5" aria-hidden />
            {render.starting
              ? translateUi('starting_bbe5fc3b')
              : translateUi('render_final_fd62d41c')}
          </Button>
        </div>
      </header>
      {registry && (
        <section
          aria-label={translateUi('sceneNativeRevisionEditing')}
          className="space-y-2 border-b border-border p-3 text-xs"
          data-working-copy-id={copy.state?.workingCopyId}
          data-base-revision-id={copy.state?.base.baseRevisionId}
        >
          <p>
            {copy.readOnly
              ? translateUi('sceneRevisionReadOnly')
              : !copy.ready
                ? translateUi('nativeOpeningPrivateCopy')
                : translateUi('scenePrivateCopyBase', {
                    base: copy.state?.base.baseRevisionId.slice(0, 8) ?? '',
                  })}
          </p>
          {copy.state &&
            variant &&
            copy.state.base.baseRevisionId !== variant.draftHeadRevisionId && (
              <p role="alert">{translateUi('sceneBranchAdvanced')}</p>
            )}
          {copy.error && (
            <p role="alert">
              {copy.error}{' '}
              <Button size="xs" onClick={() => void copy.retry()}>
                {translateUi('nativeRetryHistory')}
              </Button>
            </p>
          )}
          {copy.state?.pending && (
            <p role="status">
              {translateUi('nativeSaveRetained')}{' '}
              <Button size="xs" disabled={copy.saving} onClick={() => void copy.dismissSave()}>
                {translateUi('nativeStopRetrying')}
              </Button>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <select
              aria-label={translateUi('sceneSaveNativeChangesTo')}
              value={saveTarget}
              onChange={(event) => setSaveTarget(event.target.value as 'current' | 'new')}
              disabled={copy.readOnly || !copy.ready}
            >
              <option value="current">{translateUi('current_variant_e3460250')}</option>
              <option value="new">{translateUi('new_variant_a5ad40f9')}</option>
            </select>
            {saveTarget === 'new' && (
              <Input
                aria-label={translateUi('nativeVariantName')}
                value={variantName}
                maxLength={120}
                onChange={(event) => setVariantName(event.target.value)}
              />
            )}
            <Button
              size="sm"
              disabled={
                copy.readOnly || !copy.ready || copy.saving || (!copy.dirty && !copy.state?.pending)
              }
              onClick={() => void save()}
            >
              {copy.saving
                ? translateUi('sceneSavingNativeRevision')
                : copy.state?.pending
                  ? translateUi('sceneRetrySavedIntent')
                  : translateUi('sceneSaveNativeRevision')}
            </Button>
          </div>
          <details>
            <summary>{translateUi('variantControlAndReleases')}</summary>
            <VersionControlPanel
              brandId={brandId}
              assetId={assetId}
              versionId={view.versionId}
              variants={variants}
              revisionId={view.revisionId}
              onOpenRevision={async (selected) => {
                await copy.park();
                onOpenRevision(selected.id);
              }}
            />
          </details>
        </section>
      )}
      {stale ? (
        <p
          role="alert"
          className="m-0 flex shrink-0 items-center gap-2 border-b border-border px-3 py-2 text-xs text-destructive"
        >
          {' '}
          {translateUi('someone_saved_a_newer_version_of_th_7ba54ccc')}{' '}
          <Button size="xs" variant="outline" onClick={onReload}>
            {translateUi('load_newest_4ee5e8bc')}
          </Button>
        </p>
      ) : null}
      {view.externals.length ? (
        <p className="m-0 shrink-0 border-b border-border px-3 py-2 text-xs text-muted-foreground">
          {translateUi('this_file_points_at_aa813de2')} {view.externals.length}{' '}
          {translateUi('file_s_it_does_not_carry_2c784b5d')}{' '}
          {view.externals.map((external) => external.path).join(', ')}
          {translateUi('they_render_missing_pack_them_in_bl_eeefa1d3')}
        </p>
      ) : null}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[18rem_minmax(0,1fr)_20rem] lg:overflow-hidden">
        <aside
          aria-label={translateUi('fields_616f48c1')}
          className="min-h-0 overflow-y-auto border-b border-border lg:border-r lg:border-b-0"
        >
          <fieldset disabled={registry && (copy.readOnly || !copy.ready)}>
            <SceneInspector
              brandId={brandId}
              fields={view.fields}
              camera={output?.camera ?? null}
              cameras={cameras}
              changes={state.changes}
              baseline={view.values}
              selectedKey={state.selectedKey}
              onSelect={(key) => dispatch({ type: 'select', key })}
              onChange={(key, value) => dispatch({ type: 'set', key, value })}
              onReset={(key) => dispatch({ type: 'resetField', key })}
            />
          </fieldset>
        </aside>
        <main className="min-h-0 min-w-0 overflow-y-auto p-3">
          <ScenePreviewStage
            outputs={view.outputs}
            outputId={output?.id ?? null}
            onOutputChange={(outputId) => {
              if (outputId !== state.outputId) setPickedMediaType(null);
              dispatch({ type: 'chooseOutput', outputId });
            }}
            preview={preview}
          />
        </main>
        <aside
          aria-label={translateUi('final_renders_6240966e')}
          className="min-h-0 overflow-y-auto border-t border-border lg:border-t-0 lg:border-l"
        >
          <SceneRenderPanel
            brandId={brandId}
            assetId={assetId}
            outputs={view.outputs}
            job={render.job}
            jobOutputId={render.jobOutputId}
            jobMediaType={render.jobMediaType}
            error={render.error}
          />
        </aside>
      </div>
    </div>
  );
}
