'use client';

// Family "core", L09 (tag and release): the template's releases at each render target, a release of
// a version to a target, and a rollback to an earlier release. Releases go through the Backend's own
// release routes, which hold the plan check.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  fetchTemplateReleases,
  moveTemplateRelease,
  type TemplateReleaseRequest,
  type TemplateReleaseRow,
  type TemplateReleaseTarget,
  type TemplateRollbackRequest,
} from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { Refusal, type RefusalMeaning } from './refusals';
import {
  type ForgeGraphVersion,
  type HistoryScope,
  short,
  useHistoryAccess,
  useHistoryKeys,
} from './shared';

const PUBLISHED = 'published';
// The release routes' plan check answers FORBIDDEN: on a release it is the plan that refuses, not a
// role. Every other refusal means what refusals.tsx says.
const plan: RefusalMeaning = {
  key: 'your_brand_s_plan_doesn_t_include_r_f8ac89f4',
  way: 'refresh',
};
const RELEASE_MEANINGS: Record<string, RefusalMeaning> = { FORBIDDEN: plan };

/** A target's identity: its binding and template key. */
const targetKey = (t: Pick<TemplateReleaseTarget, 'bindingId' | 'templateKey'>) =>
  `${t.bindingId}|${t.templateKey}`;
/** The id the release registry knows a version by: a migrated version keeps its old revision id. */
const revisionOf = (v: ForgeGraphVersion & { legacy?: { revisionId?: string } | null }) =>
  v.legacy?.revisionId ?? v.id;

export function ReleaseList({
  brandId,
  assetId,
  ready,
  versions,
}: HistoryScope & { ready: boolean; versions: ForgeGraphVersion[] }) {
  const { canRelease } = useHistoryAccess();
  const translateUi = useUiTranslations('forge');
  const { key, refresh } = useHistoryKeys({ brandId, assetId });
  const releases = useQuery({
    queryKey: key('releases'),
    queryFn: () => fetchTemplateReleases(brandId, assetId),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
  const heads = releases.data?.heads ?? [];
  // Every place a release can land: the targets the Backend offers, and any that already holds one.
  // A target the Backend offers wins over a bare head, since it names its workspace and family.
  const targets: TemplateReleaseTarget[] = [
    ...new Map<string, TemplateReleaseTarget>(
      [
        ...heads.map(({ bindingId, templateKey }) => ({ bindingId, templateKey })),
        ...(releases.data?.targets ?? []),
      ].map((t) => [targetKey(t), t]),
    ).values(),
  ];
  const [pickedTarget, setPickedTarget] = useState<string | null>(null);
  const where = targets.find((t) => targetKey(t) === pickedTarget) ?? targets[0] ?? null;
  const headOf = (t: TemplateReleaseTarget | null) =>
    (t && heads.find((h) => targetKey(h) === targetKey(t))?.releaseId) ?? null;
  const [to, setTo] = useState(PUBLISHED);
  const versionPick = useRef<HTMLSelectElement>(null);
  const publishedHead = versions.find((v) => v.refs.includes(PUBLISHED)) ?? null;
  const version = to === PUBLISHED ? publishedHead : (versions.find((v) => v.id === to) ?? null);
  // The request is built once, when the person submits it: Retry sends that same request (its key,
  // version and expected head), never one rebuilt from what the selects or the reads show by then.
  const requestFor = (
    rollback: TemplateReleaseRow | null,
  ): TemplateReleaseRequest | TemplateRollbackRequest | null => {
    const at = rollback ?? where;
    if (!at) return null;
    const common = {
      brandId,
      // A target known only by its key goes by the key alone.
      ...(at.bindingId ? { bindingId: at.bindingId } : {}),
      templateKey: at.templateKey,
      expectedReleaseId: headOf(at),
      idempotencyKey: crypto.randomUUID(),
    };
    return rollback
      ? { ...common, releaseId: rollback.id }
      : { ...common, revisionId: revisionOf(version as ForgeGraphVersion) };
  };
  const move = useMutation({
    mutationFn: (request: TemplateReleaseRequest | TemplateRollbackRequest) =>
      moveTemplateRelease(assetId, request),
    onSettled: refresh,
  });
  const submit = (rollback: TemplateReleaseRow | null) => {
    const request = requestFor(rollback);
    if (request) move.mutate(request);
  };
  const refused = move.error ?? releases.error;
  const items = releases.data?.items ?? [];

  return (
    <div className="flex flex-col gap-1">
      {items.length ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <code className="text-xs">{short(r.revisionId)}</code>
              <span className="flex-1 text-muted-foreground text-xs">
                {r.createdAt
                  ? `${r.templateKey} · ${new Date(r.createdAt).toLocaleString()}`
                  : r.templateKey}
              </span>
              {headOf(r) === r.id ? (
                <Badge variant="outline">{translateUi('current_e0d1b682')}</Badge>
              ) : canRelease ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={move.isPending}
                  onClick={() => submit(r)}
                >
                  {translateUi('roll_back_to_this_4070b3ee')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : releases.isSuccess ? (
        <p className="text-muted-foreground text-xs">
          {translateUi('no_releases_yet_a_release_names_a_v_525ae950')}
        </p>
      ) : null}
      {releases.isSuccess && !targets.length ? (
        <p className="text-muted-foreground text-xs">
          {translateUi('there_is_nowhere_to_release_this_te_4f4ac614')}
        </p>
      ) : null}
      {canRelease && targets.length ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit(null);
          }}
        >
          <label className="flex items-center gap-1 text-xs">
            {translateUi('version_dd167905')}
            <select
              ref={versionPick}
              className="rounded-md border bg-background px-2 py-1 text-xs"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            >
              <option value={PUBLISHED}>{translateUi('published_2ef42ec2')}</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {short(v.id)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 text-xs">
            {translateUi('release_to_f289b493')}
            <select
              className="rounded-md border bg-background px-2 py-1 text-xs"
              value={where ? targetKey(where) : ''}
              onChange={(event) => setPickedTarget(event.target.value)}
            >
              {targets.map((t) => (
                <option key={targetKey(t)} value={targetKey(t)}>
                  {[t.workspace, t.family].filter(Boolean).join(' · ') || t.templateKey}
                </option>
              ))}
            </select>
          </label>
          <Button size="sm" type="submit" disabled={!version || move.isPending}>
            {translateUi('release_this_version_858e06dd')}
          </Button>
        </form>
      ) : null}
      {refused ? (
        <Refusal
          error={refused}
          request={move.error ? undefined : null}
          meanings={RELEASE_MEANINGS}
          busy={move.isPending}
          retypeLabel="pick_another_version_bae66b9c"
          onRefresh={() => {
            move.reset();
            refresh();
          }}
          onRetry={() =>
            move.error && move.variables ? move.mutate(move.variables) : releases.refetch()
          }
          onRetype={() => {
            move.reset();
            versionPick.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}
