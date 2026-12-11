'use client';

// Family "core", L09 (tag and release): the template's releases at each render target, a release of
// a version to a target, and a rollback to an earlier release. Releases go through the Backend's own
// release routes, which hold the plan check. Also the refusal line release, comments and protection
// share.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  fetchTemplateReleases,
  moveTemplateRelease,
  type TemplateReleaseRow,
  type TemplateReleaseTarget,
} from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import {
  type ForgeGraphVersion,
  type HistoryScope,
  refusalCode,
  short,
  useHistoryKeys,
} from './shared';

/** A forge message key: what a refusal means, and the label of the control past it. */
type ForgeKey = Parameters<ReturnType<typeof useUiTranslations<'forge'>>>[0];
/** The way past a refusal: read the state again, change what was typed, or go through a proposal. */
export type RefusalWay = 'refresh' | 'retype' | 'propose';
export type RefusalMeaning = { key: ForgeKey; way: RefusalWay };

/**
 * A refused History write: its code as a word of its own, what it means, and the one control that
 * gets past it. `meanings` maps each code the write may meet; an unknown code still names itself,
 * says the server's message, and offers Refresh.
 */
export function HistoryRefusal({
  error,
  meanings,
  retypeLabel,
  onRefresh,
  onRetype,
  onPropose,
}: {
  error: Error;
  meanings: Record<string, RefusalMeaning>;
  /** The forge message key of the retype control's label (Pick another name, Edit the comment). */
  retypeLabel?: ForgeKey;
  onRefresh: () => void;
  onRetype?: () => void;
  onPropose?: () => void;
}) {
  const translateUi = useUiTranslations('forge');
  const code = refusalCode(error);
  const known = code ? meanings[code] : undefined;
  const way: { label: ForgeKey; act: () => void } =
    known?.way === 'retype' && onRetype && retypeLabel
      ? { label: retypeLabel, act: onRetype }
      : known?.way === 'propose' && onPropose
        ? { label: 'propose_instead_02384657', act: onPropose }
        : { label: 'refresh_0e916101', act: onRefresh };
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-destructive text-sm">
      {/* Spaces keep the code a word of its own in the region's text, as a reader or search sees it. */}
      {code ? (
        <>
          {' '}
          <code className="text-xs">{code}</code>{' '}
        </>
      ) : null}
      <span className="flex-1">{known ? translateUi(known.key) : error.message}</span>
      <Button size="sm" variant="outline" onClick={way.act}>
        {translateUi(way.label)}
      </Button>
    </div>
  );
}

const PUBLISHED = 'published';
const plan: RefusalMeaning = {
  key: 'your_brand_s_plan_doesn_t_include_r_f8ac89f4',
  way: 'refresh',
};
const moved: RefusalMeaning = {
  key: 'someone_released_to_this_target_mea_446deed9',
  way: 'refresh',
};
const gone: RefusalMeaning = {
  key: 'that_version_or_branch_is_gone_refr_5f275a01',
  way: 'refresh',
};
const unverified: RefusalMeaning = {
  key: 'this_version_s_files_aren_t_verifie_8bc1ad37',
  way: 'retype',
};
const target: RefusalMeaning = {
  key: 'that_target_can_t_take_this_release_8f95222a',
  way: 'refresh',
};
// The Backend's release routes: the plan check (assertTemplateForgeAccess) and the registry's refusals.
const RELEASE_REFUSALS: Record<string, RefusalMeaning> = {
  template_forge_tier_required: plan,
  FORBIDDEN: plan,
  template_release_head_conflict: moved,
  template_release_idempotency_conflict: moved,
  template_release_source_unverified: unverified,
  template_release_materialization_unverified: unverified,
  template_release_target_required: target,
  template_publication_target_invalid: target,
  template_release_missing: gone,
  template_revision_source_missing: gone,
  template_variant_missing: gone,
  template_variant_archived: gone,
};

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
  const move = useMutation({
    mutationFn: (rollback: TemplateReleaseRow | null) => {
      const at = rollback ?? where;
      if (!at) throw new Error('template_release_target_required');
      const common = {
        brandId,
        // A target known only by its key goes by the key alone.
        ...(at.bindingId ? { bindingId: at.bindingId } : {}),
        templateKey: at.templateKey,
        expectedReleaseId: headOf(at),
        idempotencyKey: crypto.randomUUID(),
      };
      return moveTemplateRelease(
        assetId,
        rollback
          ? { ...common, releaseId: rollback.id }
          : { ...common, revisionId: revisionOf(version as ForgeGraphVersion) },
      );
    },
    onSettled: refresh,
  });
  const refused = move.error ?? releases.error;
  const items = releases.data?.items ?? [];

  return (
    <section aria-label={translateUi('releases_1a6f7cae')} className="flex flex-col gap-1">
      <h3 className="font-medium text-sm">{translateUi('releases_1a6f7cae')}</h3>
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
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={move.isPending}
                  onClick={() => move.mutate(r)}
                >
                  {translateUi('roll_back_to_this_4070b3ee')}
                </Button>
              )}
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
      {targets.length ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            move.mutate(null);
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
        <HistoryRefusal
          error={refused}
          meanings={RELEASE_REFUSALS}
          retypeLabel="pick_another_version_bae66b9c"
          onRefresh={() => {
            move.reset();
            refresh();
          }}
          onRetype={() => {
            move.reset();
            versionPick.current?.focus();
          }}
        />
      ) : null}
    </section>
  );
}
