'use client';

import {
  type TemplateOperation,
  type TemplateRevision,
  type TemplateRevisionVariant,
  type TemplateVersionDiffResponse,
  type TemplateVersionMergePreview,
  templateReleaseRequestSchema,
  templateReleaseRollbackRequestSchema,
  templateVersionBranchRequestSchema,
  templateVersionMergeCommitRequestSchema,
  templateVersionRevertRequestSchema,
} from '@continuum/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, GitMerge, History, RotateCcw } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Pill } from '@/components/kibo-ui/pill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSession } from '@/hooks/useSession';
import { LocalizedUiError, useUiErrorSentence } from '@/i18n/errors';
import { useValidationErrorMap } from '@/i18n/validation';
import {
  branchTemplateVersion,
  commitTemplateMerge,
  diffTemplateVersions,
  fetchTemplateAuthoringUserId,
  fetchTemplateReleases,
  fetchTemplateVersionCapabilities,
  fetchTemplateVersionCommits,
  fetchTemplateVersionHistory,
  previewTemplateMerge,
  promoteTemplateRelease,
  revertTemplateVersion,
  rollbackTemplateRelease,
} from '@/lib/library/templateSources';
import { invalidateForgeBrand } from './queryKeys';
import { revisionIsReadOnly, selectTemplateRevision } from './revisionSelection';
import { type VariantNode, variantTree } from './variantTree';
import {
  type VersioningIntent,
  VersioningIntentError,
  VersioningIntentJournal,
} from './versioningIntent';

type TranslateUi = ReturnType<typeof useUiTranslations<'forge'>>;
const nameSchema = (translateUi: TranslateUi) =>
  z.object({
    name: z.string().trim().min(1, translateUi('versionControlNameRequired')).max(120),
  });
const shownValue = (translateUi: TranslateUi, input: unknown) =>
  input === undefined ? translateUi('versionControlFromSource') : JSON.stringify(input);
const variantLabel = (translateUi: TranslateUi, variant: TemplateRevisionVariant) =>
  variant.original ? translateUi('original_88d759ea') : variant.name;
const INTENT_PROBLEM = {
  unsaved: 'versionControlIntentNotPreserved',
  pending: 'versionControlIntentPending',
  changed: 'versionControlIntentChanged',
} as const;
/** The reason to show for a failed versioning request, in the reader's language. */
function useVersioningProblem() {
  const translateUi = useUiTranslations('forge');
  const uiErrorText = useUiErrorSentence();
  return useCallback(
    (error: unknown) =>
      error instanceof VersioningIntentError
        ? translateUi(INTENT_PROBLEM[error.reason])
        : uiErrorText(error, translateUi('versionControlRequestFailed')),
    [translateUi, uiErrorText],
  );
}
const mono = (chunks: ReactNode) => <span className="font-mono">{chunks}</span>;
const short = (id: string) => id.slice(0, 8);
type Review =
  | { kind: 'restore'; revisionId: string; headId: string; diff: TemplateVersionDiffResponse }
  | {
      kind: 'release' | 'rollback';
      revisionId: string;
      bindingId: string;
      templateKey: string;
      expectedReleaseId: string | null;
      releaseId?: string;
    };

/** Selection is by revision UUID. Inspecting never silently chooses another revision of reused bytes. */
export function VersionControlPanel({
  brandId,
  assetId,
  versionId,
  variants,
  revisionId,
  onOpenRevision,
}: {
  brandId: string;
  assetId: string;
  versionId: string | null;
  variants: TemplateRevisionVariant[];
  revisionId?: string;
  onOpenRevision?: (revision: TemplateRevision) => void | Promise<void>;
}) {
  const translateUi = useUiTranslations('forge');
  const problem = useVersioningProblem();
  const validationErrorMap = useValidationErrorMap();
  const label = (variant: TemplateRevisionVariant) => variantLabel(translateUi, variant);
  const value = (input: unknown) => shownValue(translateUi, input);
  const initial = selectTemplateRevision(variants, assetId, versionId, revisionId);
  const [selectedId, setSelectedId] = useState(initial?.revision.id ?? '');
  const selected = selectTemplateRevision(variants, assetId, versionId, selectedId || undefined);
  const templateId = variants[0]?.templateId;
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'revisions' | 'compare' | 'merge' | 'history' | 'releases'>(
    'revisions',
  );
  const [otherId, setOtherId] = useState('');
  const [diff, setDiff] = useState<TemplateVersionDiffResponse | null>(null);
  const [preview, setPreview] = useState<TemplateVersionMergePreview | null>(null);
  const [choices, setChoices] = useState<Record<string, 'ours' | 'theirs'>>({});
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [journal, setJournal] = useState<VersioningIntentJournal | null>(null);
  const [pending, setPending] = useState<VersioningIntent | null>(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const form = useForm({
    resolver: zodResolver(nameSchema(translateUi), { error: validationErrorMap }),
    defaultValues: { name: '' },
  });
  const tree = useMemo(() => variantTree(variants), [variants]);
  const capability = useQuery({
    queryKey: ['forge', brandId, 'version-capabilities', assetId],
    queryFn: () => fetchTemplateVersionCapabilities(brandId, assetId),
    retry: false,
  });
  const commits = useQuery({
    queryKey: ['forge', brandId, 'version-commits', assetId],
    queryFn: () => fetchTemplateVersionCommits(brandId, assetId),
    retry: false,
  });
  const releases = useQuery({
    queryKey: ['forge', brandId, 'version-releases', assetId],
    queryFn: () => fetchTemplateReleases(brandId, assetId),
    enabled: mode === 'releases',
    retry: false,
  });
  useEffect(() => {
    let current = true;
    setRecoveryReady(false);
    if (!templateId) return;
    void (async () => {
      const userId = await fetchTemplateAuthoringUserId();
      const store = new VersioningIntentJournal(userId, brandId, templateId);
      const waiting = await store.pending();
      if (current) {
        setJournal(store);
        setPending(waiting);
        setRecoveryReady(true);
      }
    })().catch((cause) => {
      if (current) setError(problem(cause));
    });
    return () => {
      current = false;
    };
  }, [brandId, templateId, problem]);
  const revisions = variants.flatMap((variant) =>
    variant.revisions.map((revision) => ({ variant, revision })),
  );
  const other = revisions.find((item) => item.revision.id === otherId);
  const destinationHead = selected?.variant.draftHeadRevisionId;
  const otherHead = other?.variant.draftHeadRevisionId;
  const previewCurrent =
    preview?.headRevisionId === destinationHead && preview?.sourceHeadRevisionId === otherHead;
  const sourceConflict = preview?.conflicts.find(
    (conflict) => conflict.kind === 'source' && conflict.path === '/source',
  );
  const mergeConflicts = sourceConflict ? [sourceConflict] : (preview?.conflicts ?? []);
  const locked = busy || !recoveryReady || !!pending;
  const editableBranch = selected && !selected.variant.original && !selected.variant.archivedAt;
  const invalidateReview = () => {
    setDiff(null);
    setPreview(null);
    setChoices({});
    setReview(null);
  };
  const select = (id: string) => {
    setSelectedId(id);
    setOtherId('');
    invalidateReview();
    setError(null);
  };
  const run = async (work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (cause) {
      setError(problem(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const send = async (intent: VersioningIntent) => {
    if (
      !journal ||
      intent.userId !== journal.userId ||
      intent.brandId !== brandId ||
      (await fetchTemplateAuthoringUserId()) !== intent.userId
    )
      throw new LocalizedUiError(translateUi('versionControlRequestOtherAccount'));
    const body = { ...intent.body, brandId: intent.brandId, idempotencyKey: intent.id };
    let saved: TemplateRevision | undefined;
    switch (intent.action) {
      case 'branch':
        saved = (
          await branchTemplateVersion(
            intent.assetId,
            templateVersionBranchRequestSchema.parse(body),
            intent.userId,
          )
        ).revision;
        break;
      case 'merge':
        saved = (
          await commitTemplateMerge(
            intent.assetId,
            templateVersionMergeCommitRequestSchema.parse(body),
            intent.userId,
          )
        ).revision;
        break;
      case 'restore':
        saved = (
          await revertTemplateVersion(
            intent.assetId,
            templateVersionRevertRequestSchema.parse(body),
            intent.userId,
          )
        ).revision;
        break;
      case 'release':
        await promoteTemplateRelease(
          intent.assetId,
          templateReleaseRequestSchema.parse(body),
          intent.userId,
        );
        break;
      case 'rollback':
        await rollbackTemplateRelease(
          intent.assetId,
          templateReleaseRollbackRequestSchema.parse(body),
          intent.userId,
        );
        break;
    }
    await journal.finish(intent.id, 'acknowledged');
    setPending(null);
    invalidateReview();
    if (saved) setSelectedId(saved.id);
    setNotice(
      saved
        ? translateUi('versionControlSavedRevision', { number: saved.number })
        : translateUi('versionControlReleaseUpdated'),
    );
    await invalidateForgeBrand(queryClient, brandId);
  };
  const mutate = async (action: VersioningIntent['action'], body: Record<string, unknown>) => {
    if (!journal || locked) return;
    const intent = await journal.capture(assetId, action, body);
    setPending(intent);
    await send(intent);
  };
  const mergeInput =
    selected && other
      ? {
          brandId,
          variantId: selected.variant.variantId,
          sourceVariantId: other.variant.variantId,
          expectedHeadRevisionId: selected.variant.draftHeadRevisionId,
          expectedSourceHeadRevisionId: other.variant.draftHeadRevisionId,
        }
      : null;
  const sourceFamily = selected?.revision.source.family;
  const releaseTargets = [
    ...new Map(
      (sourceFamily === 'blender' || sourceFamily === 'hyperframes'
        ? (releases.data?.targets ?? []).filter((target) => target.family === sourceFamily)
        : revisions.flatMap(({ revision }) => revision.publications)
      ).map((target) => [`${target.bindingId}:${target.templateKey}`, target]),
    ).values(),
  ];
  const headFor = (bindingId: string, templateKey: string) =>
    releases.data?.heads.find(
      (head) => head.bindingId === bindingId && head.templateKey === templateKey,
    )?.releaseId ?? null;
  const branchNode = (node: VariantNode) => (
    <li key={node.variant.variantId}>
      <Button
        size="sm"
        variant={selected?.variant.variantId === node.variant.variantId ? 'secondary' : 'ghost'}
        className="h-auto w-full justify-between gap-2 py-2 text-left"
        aria-pressed={selected?.variant.variantId === node.variant.variantId}
        disabled={busy}
        onClick={() => select(node.variant.draftHeadRevisionId)}
      >
        <span className="min-w-0 truncate">{label(node.variant)}</span>
        <span className="shrink-0 text-2xs text-muted-foreground">
          {node.variant.archivedAt
            ? translateUi('archived_bdb86505')
            : node.variant.original
              ? translateUi('versionControlReadOnly')
              : translateUi('variant_3f19fe84')}
        </span>
      </Button>
      {node.children.length > 0 && (
        <ul className="ms-3 border-s border-border ps-2">{node.children.map(branchNode)}</ul>
      )}
    </li>
  );
  return (
    <section aria-label={translateUi('versionControlTitle')} className="space-y-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <GitBranch className="size-4" aria-hidden />
            {translateUi('versionControlTitle')}
          </h3>
          <p className="text-xs text-muted-foreground">{translateUi('versionControlIntro')}</p>
        </div>
        <Button
          size="xs"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await invalidateForgeBrand(queryClient, brandId);
            })
          }
        >
          {translateUi('versionControlRefreshHeads')}
        </Button>
      </div>
      {error && (
        <p role="alert" className="break-words text-xs text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-xs">
          {notice}
        </p>
      )}
      {pending && (
        <div role="status" className="space-y-2 border-y border-border py-2 text-xs">
          <p>
            {translateUi.rich('versionControlPendingRequest', {
              action: pending.action,
              id: short(pending.id),
              mono,
            })}
          </p>
          <Button size="xs" disabled={busy} onClick={() => void run(() => send(pending))}>
            {translateUi('versionControlRetryPending')}
          </Button>{' '}
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (!journal) return;
                await journal.finish(pending.id, 'dismissed');
                setPending(null);
                setNotice(translateUi('versionControlRetryStopped'));
                await invalidateForgeBrand(queryClient, brandId);
              })
            }
          >
            {translateUi('versionControlStopRetrying')}
          </Button>
        </div>
      )}
      <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(10rem,1fr)_minmax(0,3fr)]">
        <nav aria-label={translateUi('template_variants_402aa7c6')} className="min-w-0">
          <ul>{tree.map(branchNode)}</ul>
        </nav>
        <div className="min-w-0 space-y-3 md:border-s md:border-border md:ps-3">
          {!selected ? (
            <p role="status" className="text-xs text-muted-foreground">
              {translateUi('versionControlChooseVariant')}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <strong className="min-w-0 break-words">
                  {translateUi('variantRevision', {
                    variant: label(selected.variant),
                    revision: selected.revision.number,
                  })}
                </strong>
                <Pill>
                  {revisionIsReadOnly(selected)
                    ? translateUi('versionControlReadOnlyRevision')
                    : translateUi('versionControlBranchHead')}
                </Pill>
                <span
                  title={selected.revision.id}
                  className="font-mono text-xs text-muted-foreground"
                >
                  {short(selected.revision.id)}
                </span>
              </div>
              {selected.variant.parentRevisionId && (
                <p className="text-xs text-muted-foreground">
                  {translateUi.rich('versionControlBranchedFrom', {
                    parent: (() => {
                      const parent = revisions.find(
                        (item) => item.revision.id === selected.variant.parentRevisionId,
                      );
                      return parent
                        ? translateUi('variantRevision', {
                            variant: label(parent.variant),
                            revision: parent.revision.number,
                          })
                        : translateUi('versionControlUnavailableParent');
                    })(),
                    id: short(selected.variant.parentRevisionId),
                    mono: (chunks) => (
                      <span className="font-mono" title={selected.variant.parentRevisionId ?? ''}>
                        {chunks}
                      </span>
                    ),
                  })}
                </p>
              )}
              <fieldset
                className="flex flex-wrap gap-1"
                aria-label={translateUi('versionControlActions')}
              >
                {(['revisions', 'compare', 'merge', 'history', 'releases'] as const).map((item) => (
                  <Button
                    key={item}
                    size="xs"
                    variant={mode === item ? 'secondary' : 'ghost'}
                    aria-pressed={mode === item}
                    disabled={busy}
                    onClick={() => {
                      setMode(item);
                      invalidateReview();
                    }}
                  >
                    {
                      {
                        revisions: translateUi('versionControlModeRevisions'),
                        compare: translateUi('versionControlModeCompare'),
                        merge: translateUi('versionControlModeMerge'),
                        history: translateUi('versionControlModeOperations'),
                        releases: translateUi('versionControlModeReleases'),
                      }[item]
                    }
                  </Button>
                ))}
              </fieldset>
              {mode === 'revisions' && (
                <>
                  <ol
                    aria-label={translateUi('versionControlSavedRevisions')}
                    className="divide-y divide-border"
                  >
                    {[...selected.variant.revisions]
                      .sort((a, b) => b.number - a.number)
                      .map((revision) => {
                        const commit = commits.data?.items.find(
                          (item) => item.revisionId === revision.id,
                        );
                        return (
                          <li
                            key={revision.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                          >
                            <span className="min-w-0 break-words">
                              {translateUi('versionControlRevisionRow', {
                                number: revision.number,
                                head: revision.id === destinationHead ? 'yes' : 'no',
                                published:
                                  revision.id === selected.variant.publishedHeadRevisionId
                                    ? 'yes'
                                    : 'no',
                              })}
                              {commit?.message && (
                                <span className="block text-muted-foreground">
                                  {commit.message}
                                </span>
                              )}
                              {commit?.mergeParentRevisionId && (
                                <span className="block text-muted-foreground">
                                  {translateUi.rich('versionControlMergedFrom', {
                                    id: short(commit.mergeParentRevisionId),
                                    mono,
                                  })}
                                </span>
                              )}
                            </span>
                            <Button
                              size="xs"
                              variant="ghost"
                              aria-pressed={selectedId === revision.id}
                              onClick={() => select(revision.id)}
                            >
                              {translateUi('versionControlInspectRevision', {
                                number: revision.number,
                              })}
                            </Button>
                          </li>
                        );
                      })}
                  </ol>
                  {commits.isError && (
                    <p className="text-xs text-muted-foreground">
                      {translateUi('versionControlCommitsUnavailable')}
                    </p>
                  )}
                  {onOpenRevision && (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={locked}
                      onClick={() => void onOpenRevision(selected.revision)}
                    >
                      {translateUi('versionControlOpenExactRevision')}
                    </Button>
                  )}
                </>
              )}
              {(mode === 'compare' || mode === 'merge') && (
                <>
                  <RevisionPicker
                    title={
                      mode === 'merge'
                        ? translateUi('versionControlSourceVariantHead')
                        : translateUi('versionControlRevisionToCompare')
                    }
                    value={otherId}
                    disabled={busy}
                    items={revisions.filter(
                      (item) =>
                        mode !== 'merge' ||
                        (!item.variant.archivedAt &&
                          item.variant.variantId !== selected.variant.variantId &&
                          item.revision.id === item.variant.draftHeadRevisionId),
                    )}
                    onChange={(id) => {
                      setOtherId(id);
                      invalidateReview();
                    }}
                  />
                  {mode === 'compare' ? (
                    <>
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={locked || !other || !capability.data?.diff}
                        onClick={() =>
                          void run(async () => {
                            setDiff(
                              await diffTemplateVersions(assetId, {
                                brandId,
                                fromRevisionId: selected.revision.id,
                                toRevisionId: otherId,
                              }),
                            );
                          })
                        }
                      >
                        {translateUi('versionControlCompareRevisions')}
                      </Button>
                      {diff && <VersionDiff diff={diff} />}
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={
                          locked ||
                          !other ||
                          !editableBranch ||
                          otherId === destinationHead ||
                          !capability.data?.revert
                        }
                        onClick={() =>
                          void run(async () => {
                            const compared = await diffTemplateVersions(assetId, {
                              brandId,
                              fromRevisionId: destinationHead!,
                              toRevisionId: otherId,
                            });
                            setReview({
                              kind: 'restore',
                              revisionId: otherId,
                              headId: destinationHead!,
                              diff: compared,
                            });
                          })
                        }
                      >
                        <RotateCcw className="size-3" aria-hidden />
                        {translateUi('versionControlReviewRestoration', {
                          variant: label(selected.variant),
                        })}
                      </Button>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-muted-foreground">
                        {translateUi('versionControlMergeIntro', {
                          variant: label(selected.variant),
                        })}
                      </p>
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={
                          locked || !mergeInput || !editableBranch || !capability.data?.merge
                        }
                        onClick={() =>
                          void run(async () => {
                            setPreview(await previewTemplateMerge(assetId, mergeInput!));
                            setChoices({});
                          })
                        }
                      >
                        <GitMerge className="size-3" aria-hidden />
                        {translateUi('versionControlPreviewMerge')}
                      </Button>
                      {preview && (
                        <div className="space-y-2">
                          {!previewCurrent && (
                            <p role="alert" className="text-xs text-destructive">
                              {translateUi('versionControlHeadChanged')}
                            </p>
                          )}
                          <p className="text-xs">
                            {sourceConflict
                              ? translateUi('versionControlChooseSourceState')
                              : preview.conflicts.length
                                ? translateUi('versionControlChooseEveryConflict')
                                : translateUi('versionControlNoConflicts')}
                          </p>
                          {mergeConflicts.map((conflict) => (
                            <fieldset
                              key={conflict.path}
                              className="space-y-1 border-y border-border py-2 text-xs"
                            >
                              <legend className="break-all font-mono">
                                {sourceConflict
                                  ? translateUi('versionControlCompleteSavedState')
                                  : `${conflict.path} · ${conflict.kind}`}
                              </legend>
                              {sourceConflict ? (
                                <>
                                  <p>{translateUi('versionControlSourceStateExplainer')}</p>
                                  <p>{translateUi('versionControlSourceRebindHint')}</p>
                                  <MergeSourceState
                                    name={translateUi('versionControlBase')}
                                    snapshot={conflict.base}
                                  />
                                  <MergeSourceState
                                    name={label(selected.variant)}
                                    snapshot={conflict.ours}
                                  />
                                  <MergeSourceState
                                    name={
                                      other ? label(other.variant) : translateUi('source_0e570ca6')
                                    }
                                    snapshot={conflict.theirs}
                                  />
                                </>
                              ) : (
                                <>
                                  <p className="break-words">
                                    {translateUi('versionControlBaseValue', {
                                      value: value(conflict.base),
                                    })}
                                  </p>
                                  <p className="break-words">
                                    {label(selected.variant)}: {value(conflict.ours)}
                                  </p>
                                  <p className="break-words">
                                    {other ? label(other.variant) : translateUi('source_0e570ca6')}:{' '}
                                    {value(conflict.theirs)}
                                  </p>
                                </>
                              )}
                              {(['ours', 'theirs'] as const).map((choice) => (
                                <Button
                                  key={choice}
                                  size="xs"
                                  variant={
                                    choices[conflict.path] === choice ? 'secondary' : 'outline'
                                  }
                                  disabled={locked || !previewCurrent}
                                  aria-pressed={choices[conflict.path] === choice}
                                  onClick={() =>
                                    setChoices((current) => ({
                                      ...current,
                                      [conflict.path]: choice,
                                    }))
                                  }
                                >
                                  {sourceConflict
                                    ? translateUi('versionControlUseCompleteState', {
                                        variant:
                                          choice === 'ours'
                                            ? label(selected.variant)
                                            : other
                                              ? label(other.variant)
                                              : translateUi('source_0e570ca6'),
                                      })
                                    : choice === 'ours'
                                      ? translateUi('versionControlKeep', {
                                          variant: label(selected.variant),
                                        })
                                      : translateUi('versionControlTake', {
                                          variant: other
                                            ? label(other.variant)
                                            : translateUi('source_0e570ca6'),
                                        })}
                                </Button>
                              ))}
                            </fieldset>
                          ))}
                          <Button
                            size="xs"
                            disabled={
                              locked ||
                              !previewCurrent ||
                              mergeConflicts.some((conflict) => !choices[conflict.path])
                            }
                            onClick={() =>
                              void run(() =>
                                mutate('merge', {
                                  ...mergeInput!,
                                  origin: {
                                    tool: 'Forge versions',
                                    button: 'Commit reviewed merge',
                                  },
                                  previewToken: preview.previewToken,
                                  resolutions: mergeConflicts.map((conflict) => ({
                                    path: conflict.path,
                                    choice: choices[conflict.path],
                                  })),
                                }),
                              )
                            }
                          >
                            {translateUi('versionControlCommitMerge')}
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
              {mode === 'history' && (
                <OperationHistory brandId={brandId} assetId={assetId} templateId={templateId} />
              )}
              {mode === 'releases' && (
                <>
                  <p className="text-xs text-muted-foreground">
                    {translateUi('versionControlReleasesIntro')}
                  </p>
                  {releases.isError ? (
                    <Button size="xs" variant="outline" onClick={() => void releases.refetch()}>
                      {translateUi('versionControlRetryReleases')}
                    </Button>
                  ) : releases.isPending ? (
                    <p role="status">{translateUi('versionControlReadingReleases')}</p>
                  ) : (
                    <>
                      {releaseTargets.length === 0 && (
                        <p className="text-xs text-muted-foreground">
                          {sourceFamily === 'blender' || sourceFamily === 'hyperframes'
                            ? translateUi('versionControlNoNativeBinding')
                            : translateUi('versionControlPublishFirst')}
                        </p>
                      )}
                      <ul
                        aria-label={translateUi('versionControlProductionBindings')}
                        className="divide-y divide-border"
                      >
                        {releaseTargets.map((target) => {
                          const head = headFor(target.bindingId, target.templateKey);
                          const release = releases.data?.items.find((item) => item.id === head);
                          return (
                            <li
                              key={`${target.bindingId}:${target.templateKey}`}
                              className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                            >
                              <span className="break-all">
                                {translateUi('versionControlBindingRow', {
                                  templateKey: target.templateKey,
                                  binding: short(target.bindingId),
                                })}
                                <span className="block text-muted-foreground">
                                  {head
                                    ? translateUi('versionControlProductionRelease', {
                                        release: short(head),
                                        revision: release
                                          ? short(release.revisionId)
                                          : translateUi('versionControlOutsideHistory'),
                                      })
                                    : translateUi('versionControlNoProductionRelease')}
                                </span>
                              </span>
                              <Button
                                size="xs"
                                variant="outline"
                                disabled={
                                  locked ||
                                  !capability.data?.release ||
                                  !!selected.variant.archivedAt ||
                                  release?.revisionId === selected.revision.id
                                }
                                onClick={() =>
                                  setReview({
                                    kind: 'release',
                                    revisionId: selected.revision.id,
                                    bindingId: target.bindingId,
                                    templateKey: target.templateKey,
                                    expectedReleaseId: head,
                                  })
                                }
                              >
                                {translateUi('versionControlReviewRelease')}
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                      <ol
                        aria-label={translateUi('versionControlImmutableReleases')}
                        className="divide-y divide-border"
                      >
                        {releases.data?.items.map((release) => (
                          <li key={release.id} className="space-y-1 py-2 text-xs">
                            <span className="break-all">
                              {translateUi('versionControlReleaseRow', {
                                release: short(release.id),
                                revision: short(release.revisionId),
                                templateKey: release.templateKey,
                              })}
                            </span>
                            {release.id === headFor(release.bindingId, release.templateKey) ? (
                              <Pill>{translateUi('versionControlProduction')}</Pill>
                            ) : (
                              <Button
                                size="xs"
                                variant="outline"
                                disabled={locked || !capability.data?.release}
                                onClick={() =>
                                  setReview({
                                    kind: 'rollback',
                                    releaseId: release.id,
                                    revisionId: release.revisionId,
                                    bindingId: release.bindingId,
                                    templateKey: release.templateKey,
                                    expectedReleaseId: headFor(
                                      release.bindingId,
                                      release.templateKey,
                                    ),
                                  })
                                }
                              >
                                {translateUi('versionControlReviewRollback')}
                              </Button>
                            )}
                            <details>
                              <summary>{translateUi('versionControlVerifiedPins')}</summary>
                              <pre className="overflow-auto text-2xs">
                                {JSON.stringify(release.manifest, null, 2)}
                              </pre>
                            </details>
                          </li>
                        ))}
                      </ol>
                    </>
                  )}
                </>
              )}
              {review && (
                <section
                  aria-label={translateUi('versionControlReviewChange')}
                  className="space-y-2 border-y border-border py-3"
                >
                  <p className="text-xs">
                    {review.kind === 'restore'
                      ? translateUi('versionControlRestoreSummary', {
                          variant: label(selected.variant),
                        })
                      : translateUi('versionControlReleaseSummary', {
                          kind: review.kind,
                          revision: short(review.revisionId),
                          templateKey: review.templateKey,
                          binding: short(review.bindingId),
                        })}
                  </p>
                  {review.kind === 'restore' ? (
                    <VersionDiff diff={review.diff} />
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {translateUi('versionControlExpectedRelease', {
                        release: review.expectedReleaseId
                          ? short(review.expectedReleaseId)
                          : translateUi('versionControlNone'),
                      })}
                    </p>
                  )}
                  <Button
                    size="xs"
                    disabled={
                      locked ||
                      (review.kind === 'restore'
                        ? review.headId !== destinationHead
                        : review.expectedReleaseId !==
                          headFor(review.bindingId, review.templateKey))
                    }
                    onClick={() =>
                      void run(() =>
                        review.kind === 'restore'
                          ? mutate('restore', {
                              origin: {
                                tool: 'Forge versions',
                                button: 'Append restored revision',
                              },
                              variantId: selected.variant.variantId,
                              restoreRevisionId: review.revisionId,
                              expectedHeadRevisionId: review.headId,
                            })
                          : mutate(review.kind, {
                              origin: {
                                tool: 'Forge versions',
                                button:
                                  review.kind === 'release'
                                    ? 'Confirm production release'
                                    : 'Confirm release rollback',
                              },
                              bindingId: review.bindingId,
                              templateKey: review.templateKey,
                              expectedReleaseId: review.expectedReleaseId,
                              ...(review.kind === 'release'
                                ? { revisionId: review.revisionId }
                                : { releaseId: review.releaseId }),
                            }),
                      )
                    }
                  >
                    {review.kind === 'restore'
                      ? translateUi('versionControlAppendRestored')
                      : review.kind === 'rollback'
                        ? translateUi('versionControlConfirmRollback')
                        : translateUi('versionControlConfirmRelease')}
                  </Button>{' '}
                  <Button size="xs" variant="ghost" disabled={busy} onClick={() => setReview(null)}>
                    {translateUi('versionControlCancelReview')}
                  </Button>
                </section>
              )}
              <form
                className="flex flex-wrap items-start gap-2 border-t border-border pt-3"
                onSubmit={form.handleSubmit(
                  ({ name }) =>
                    void run(async () => {
                      await mutate('branch', {
                        parentRevisionId: selected.revision.id,
                        name,
                        origin: { tool: 'Forge versions', button: 'Branch from revision' },
                      });
                      form.reset();
                    }),
                )}
              >
                <div className="min-w-0 flex-1">
                  <Input
                    aria-label={translateUi('versionControlNewVariantName')}
                    placeholder={translateUi('versionControlNewVariantName')}
                    maxLength={120}
                    disabled={locked}
                    {...form.register('name')}
                  />
                  {form.formState.errors.name && (
                    <p role="alert" className="text-xs text-destructive">
                      {form.formState.errors.name.message}
                    </p>
                  )}
                </div>
                <Button size="sm" type="submit" disabled={locked || !capability.data?.branch}>
                  {translateUi('versionControlBranchFromRevision', {
                    number: selected.revision.number,
                  })}
                </Button>
              </form>
              {capability.isError && (
                <p className="text-xs text-muted-foreground">
                  {translateUi('versionControlCapabilitiesUnavailable')}{' '}
                  <Button size="xs" variant="ghost" onClick={() => void capability.refetch()}>
                    {translateUi('versionControlRetryCapabilities')}
                  </Button>
                </p>
              )}
              {capability.data &&
                Object.values(capability.data.reasons).map((reason) => (
                  <p key={reason} className="text-xs text-muted-foreground">
                    {reason}
                  </p>
                ))}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

type HistoryState = {
  scope: string;
  items: TemplateOperation[];
  nextCursor: string | null;
  requestedCursor?: string;
  loaded: boolean;
  loading: boolean;
  error: string | null;
};
const emptyHistory = (scope: string): HistoryState => ({
  scope,
  items: [],
  nextCursor: null,
  loaded: false,
  loading: false,
  error: null,
});

function MergeSourceState({ name, snapshot }: { name: string; snapshot: unknown }) {
  const translateUi = useUiTranslations('forge');
  const value = (input: unknown) => shownValue(translateUi, input);
  const labels: Record<string, string> = {
    revisionId: translateUi('revision_2e516d68'),
    sourceAssetId: translateUi('versionControlSourceAsset'),
    sourceVersionId: translateUi('versionControlSourceVersion'),
    checksum: translateUi('versionControlChecksum'),
    family: translateUi('format_2f343666'),
  };
  return (
    <div className="min-w-0 space-y-1 py-1">
      <p className="font-medium">{translateUi('versionControlSavedState', { name })}</p>
      {snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? (
        <dl>
          {Object.entries(snapshot).map(([key, entry]) => (
            <div key={key} className="grid min-w-0 gap-x-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
              <dt className="text-muted-foreground">{labels[key] ?? key}</dt>
              <dd className="min-w-0 break-all font-mono">
                {typeof entry === 'string' ? entry : value(entry)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="break-all font-mono">{value(snapshot)}</p>
      )}
    </div>
  );
}

function OperationHistory({
  brandId,
  assetId,
  templateId,
}: {
  brandId: string;
  assetId: string;
  templateId: string | undefined;
}) {
  const translateUi = useUiTranslations('forge');
  const problem = useVersioningProblem();
  const { user, isLoading } = useSession();
  const userId = user?.id;
  const scope = `${userId ?? 'signed-out'}:${brandId}:${templateId ?? ''}:${assetId}`;
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const active = useRef<{ scope: string; controller: AbortController } | null>(null);
  const [state, setState] = useState(() => emptyHistory(scope));
  const history = state.scope === scope ? state : emptyHistory(scope);
  const read = useCallback(
    async (cursor?: string) => {
      if (!userId || active.current?.scope === scope) return;
      const request = { scope, controller: new AbortController() };
      active.current = request;
      setState((previous) => ({
        ...(previous.scope === scope ? previous : emptyHistory(scope)),
        loading: true,
        error: null,
        requestedCursor: cursor,
      }));
      try {
        const page = await fetchTemplateVersionHistory(
          brandId,
          assetId,
          cursor ? { cursor } : {},
          userId,
          request.controller.signal,
        );
        if (currentScope.current !== scope || active.current !== request) return;
        setState((previous) => {
          const retained = previous.scope === scope ? previous.items : [];
          const items = [
            ...new Map([...retained, ...page.items].map((event) => [event.id, event])).values(),
          ];
          return {
            scope,
            items,
            nextCursor: page.nextCursor ?? null,
            loaded: true,
            loading: false,
            error: null,
          };
        });
      } catch (cause) {
        if (currentScope.current === scope && active.current === request)
          setState((previous) => ({
            ...(previous.scope === scope ? previous : emptyHistory(scope)),
            loading: false,
            error: problem(cause),
            requestedCursor: cursor,
          }));
      } finally {
        if (active.current === request) active.current = null;
      }
    },
    [scope, userId, brandId, assetId, problem],
  );
  useEffect(() => {
    active.current = null;
    setState(emptyHistory(scope));
    void read();
    return () => {
      active.current?.controller.abort();
      active.current = null;
    };
  }, [scope, read]);
  const streams = useMemo(() => {
    const grouped = new Map<string, TemplateOperation[]>();
    for (const event of history.items) {
      const events = grouped.get(event.workingCopyId) ?? [];
      events.push(event);
      grouped.set(event.workingCopyId, events);
    }
    return [...grouped]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(
        ([id, events]) =>
          [id, events.sort((left, right) => left.sequence - right.sequence)] as const,
      );
  }, [history.items]);
  return (
    <section aria-label={translateUi('versionControlOperationHistory')} className="space-y-2">
      <p className="text-xs text-muted-foreground">{translateUi('versionControlHistoryIntro')}</p>
      <Button
        size="xs"
        variant="outline"
        disabled={!userId || history.loading}
        onClick={() => void read()}
      >
        {translateUi('versionControlRefreshOperations')}
      </Button>
      {isLoading || history.loading ? (
        <p role="status">{translateUi('versionControlReadingOperations')}</p>
      ) : !userId ? (
        <p role="status">{translateUi('versionControlSignInForHistory')}</p>
      ) : null}
      {history.error && (
        <div role="alert" className="space-y-1 text-xs">
          <p>{history.error}</p>
          <Button size="xs" variant="outline" onClick={() => void read(history.requestedCursor)}>
            {translateUi('versionControlRetryHistory')}
          </Button>
        </div>
      )}
      <ol
        aria-label={translateUi('versionControlPermanentHistory')}
        className="max-h-80 overflow-auto divide-y divide-border"
      >
        {streams.map(([id, events]) => (
          <li key={id} className="py-2">
            <h4 className="text-xs">
              {translateUi.rich('versionControlWorkingCopyHeading', {
                id: short(id),
                mono: (chunks) => (
                  <span className="font-mono" title={id}>
                    {chunks}
                  </span>
                ),
              })}
            </h4>
            <ol aria-label={translateUi('versionControlOperationsForCopy', { id })}>
              {events.map((event) => (
                <li key={event.id} className="space-y-1 py-2 text-xs">
                  <p>
                    <History className="me-1 inline size-3" aria-hidden />
                    <span className="font-mono">
                      #{event.sequence} · {event.command}
                    </span>{' '}
                    · {event.outcome} · {event.evidence}
                  </p>
                  <p className="break-words text-muted-foreground">
                    {translateUi('versionControlPrincipal', {
                      principal: event.principalId,
                      channel: event.channel,
                    })}
                    {event.origin?.button ? ` · ${event.origin.button}` : ''}
                    {event.origin?.shortcut ? ` · ${event.origin.shortcut}` : ''}
                    {event.origin?.control
                      ? ` · ${translateUi('versionControlOriginControl', { control: event.origin.control })}`
                      : ''}
                    {event.origin?.gesture
                      ? ` · ${translateUi('versionControlOriginGesture', { gesture: event.origin.gesture })}`
                      : ''}
                  </p>
                  <details>
                    <summary>{translateUi('versionControlRecordedInput')}</summary>
                    <pre className="overflow-auto text-2xs">
                      {JSON.stringify(
                        {
                          changes: event.changes,
                          causedBy: event.causedBy,
                          origin: event.origin,
                          revisionIds: event.revisionIds,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
      {history.loaded && !history.items.length && (
        <p>{translateUi('versionControlNoOperations')}</p>
      )}
      {history.nextCursor && !history.error && (
        <Button
          size="xs"
          variant="outline"
          disabled={history.loading}
          onClick={() => void read(history.nextCursor ?? undefined)}
        >
          {translateUi('versionControlLoadMoreOperations')}
        </Button>
      )}
      {history.loaded && !history.nextCursor && !history.loading && !history.error && (
        <p className="text-xs text-muted-foreground">{translateUi('versionControlEndOfHistory')}</p>
      )}
    </section>
  );
}

function RevisionPicker({
  title,
  value,
  items,
  onChange,
  disabled,
}: {
  title: string;
  value: string;
  items: { variant: TemplateRevisionVariant; revision: TemplateRevision }[];
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const translateUi = useUiTranslations('forge');
  const label = (variant: TemplateRevisionVariant) => variantLabel(translateUi, variant);
  const selected = items.find((item) => item.revision.id === value);
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(id) => {
        if (id) onChange(id);
      }}
    >
      <SelectTrigger aria-label={title}>
        <SelectValue placeholder={title}>
          {selected
            ? translateUi('variantRevision', {
                variant: label(selected.variant),
                revision: selected.revision.number,
              })
            : title}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.revision.id} value={item.revision.id}>
            {translateUi('variantRevision', {
              variant: label(item.variant),
              revision: item.revision.number,
            })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
function VersionDiff({ diff }: { diff: TemplateVersionDiffResponse }) {
  const translateUi = useUiTranslations('forge');
  const value = (input: unknown) => shownValue(translateUi, input);
  return (
    <div className="space-y-2 text-xs">
      {(diff.sourceChanged || diff.nativeChanged) && (
        <p>{translateUi('versionControlPackageChanged')}</p>
      )}
      <ul
        aria-label={translateUi('versionControlSemanticDifferences')}
        className="divide-y divide-border"
      >
        {diff.changes.map((change) => (
          <li key={change.path} className="space-y-1 py-2">
            <p className="break-all font-mono">{change.path}</p>
            <p className="break-words">
              {translateUi('versionControlBefore', { value: value(change.from) })}
            </p>
            <p className="break-words">
              {translateUi('versionControlAfter', { value: value(change.to) })}
            </p>
          </li>
        ))}
      </ul>
      {!diff.changes.length && (
        <p>
          {translateUi('versionControlNoSemanticDifferences', {
            packageDiffers: diff.sourceChanged || diff.nativeChanged ? 'yes' : 'no',
          })}
        </p>
      )}
    </div>
  );
}
