'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS, forgeQueryKeys } from './queryKeys';

/** One version in forge-store's graph (`GET …/graph`), newest first. */
export type ForgeGraphVersion = {
  id: string;
  parent: string | null;
  merge: string | null;
  by: unknown;
  at: string;
  refs: string[];
};
export type ForgeProposal = {
  id: string;
  title: string;
  from: string | { templateId: string; ref: string };
  into: string;
  state: string;
  approved: boolean;
};
/** One part both sides changed, as `merges/preview` names it. */
export type ForgeConflict = { target: string; base?: unknown; ours?: unknown; theirs?: unknown };
export type ForgeResolution = { target: string; choice: 'ours' | 'theirs' };
type PendingMerge = { proposal: ForgeProposal; previewToken: string; conflicts: ForgeConflict[] };
type ForgeUpstream = {
  state: 'current' | 'available' | 'declined' | 'pinned';
  latest: string | null;
};
type ForgeDiff = {
  files: Array<{ path: string; change?: string }> | null;
  ops?: Array<{ op?: string; target?: string; before?: unknown; after?: unknown }>;
  semantic?: {
    ops?: Array<{ op?: string; target?: string; before?: unknown; after?: unknown }>;
  } | null;
};

// Version ids sort by time, so their heads repeat within a minute; the tail tells them apart.
const short = (id: string) => id.slice(-8);
const who = (by: unknown) =>
  typeof by === 'string'
    ? by
    : ((by as { user?: string; id?: string } | null)?.user ??
      (by as { id?: string } | null)?.id ??
      '');
const shown = (value: unknown) =>
  value === undefined || value === null
    ? '∅'
    : typeof value === 'string'
      ? value
      : JSON.stringify(value);

// The Backend's 404s for this API: the brand is not on forge-store, or the asset has no forge
// template. Asking again cannot change either answer.
const SETTLED_NO = new Set([
  'template_forge_versioning_off',
  'template_revision_source_missing',
  'template_forge_route_not_found',
]);

/**
 * The graph the panel opens with. Its answer is also the brand's switch: the tab shows only once it
 * succeeds (TemplateDetail), so a brand whose versioning is not on forge-store sees no change.
 */
export const forgeHistoryGraph = (brandId: string, assetId: string) => ({
  queryKey: forgeQueryKeys.forgeHistory(brandId, assetId, 'graph'),
  queryFn: () =>
    readForgeHistory<{ versions: ForgeGraphVersion[] }>(brandId, assetId, 'graph', {
      limit: '200',
    }),
  staleTime: FORGE_STALE_MS.active,
  retry: (failures: number, error: Error) => failures < 2 && !SETTLED_NO.has(error.message),
});

/** A template's history as forge-store keeps it: versions with their refs, compare, proposals, upstream. */
export function TemplateHistoryPanel({ brandId, assetId }: { brandId: string; assetId: string }) {
  const translateUi = useUiTranslations('forge');
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<string[]>([]);
  const key = (action: string, ...rest: string[]) =>
    forgeQueryKeys.forgeHistory(brandId, assetId, action, ...rest);
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: forgeQueryKeys.forgeHistory(brandId, assetId, '').slice(0, 4),
    });

  const graph = useQuery(forgeHistoryGraph(brandId, assetId));
  const proposals = useQuery({
    queryKey: key('proposals'),
    queryFn: () =>
      readForgeHistory<{ proposals: ForgeProposal[] }>(brandId, assetId, 'proposals', {
        state: 'open',
      }),
    staleTime: FORGE_STALE_MS.active,
    enabled: graph.isSuccess,
  });
  // Only a fork has an upstream; the forge answers NOT_A_FORK otherwise, which hides the banner.
  const upstream = useQuery({
    queryKey: key('upstream'),
    queryFn: () => readForgeHistory<ForgeUpstream>(brandId, assetId, 'upstream'),
    staleTime: FORGE_STALE_MS.active,
    enabled: graph.isSuccess,
    retry: false,
  });
  const [from, to] =
    picked.length === 2 ? [...picked].sort((a, b) => order(a) - order(b)) : [null, null];
  function order(id: string) {
    return -(graph.data?.versions.findIndex((v) => v.id === id) ?? 0);
  }
  const diff = useQuery({
    queryKey: key('diff', from ?? '', to ?? ''),
    queryFn: () =>
      readForgeHistory<ForgeDiff>(brandId, assetId, 'diff', { from: from ?? '', to: to ?? '' }),
    enabled: Boolean(from && to),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const take = useMutation({
    mutationFn: () => writeForgeHistory(brandId, assetId, 'POST', 'pull', {}),
    onSettled: refresh,
  });
  const decline = useMutation({
    mutationFn: () =>
      writeForgeHistory(brandId, assetId, 'PUT', 'upstream', {
        decline: upstream.data?.latest ?? null,
      }),
    onSettled: refresh,
  });
  // A conflicting proposal waits here, with its preview, until each part has a side.
  const [pending, setPending] = useState<PendingMerge | null>(null);
  const merge = useMutation({
    mutationFn: async ({
      p,
      resolutions,
    }: {
      p: ForgeProposal;
      resolutions?: ForgeResolution[];
    }) => {
      if (resolutions && pending)
        return writeForgeHistory(brandId, assetId, 'POST', `proposals/${p.id}/merge`, {
          previewToken: pending.previewToken,
          resolutions,
        });
      const from = typeof p.from === 'string' ? p.from : p.from.ref;
      const preview = await writeForgeHistory<{ previewToken: string; conflicts: ForgeConflict[] }>(
        brandId,
        assetId,
        'POST',
        'merges/preview',
        { into: p.into, from },
      );
      if (preview.conflicts.length) {
        setPending({
          proposal: p,
          previewToken: preview.previewToken,
          conflicts: preview.conflicts,
        });
        return null;
      }
      return writeForgeHistory(brandId, assetId, 'POST', `proposals/${p.id}/merge`, {
        previewToken: preview.previewToken,
      });
    },
    onSuccess: (merged) => {
      if (merged) setPending(null);
    },
    onSettled: refresh,
  });

  if (graph.error) {
    return (
      <p className="text-muted-foreground text-sm">
        {translateUi('version_history_for_this_template_i_36d456a3')}
      </p>
    );
  }
  const changes = diff.data?.semantic?.ops ?? diff.data?.ops ?? [];
  return (
    <div className="flex flex-col gap-4">
      {upstream.data?.state === 'available' ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm"
        >
          <span className="flex-1">
            {translateUi('the_template_you_forked_from_has_a_4aea593f')}
          </span>
          <Button size="sm" onClick={() => take.mutate()} disabled={take.isPending}>
            {translateUi('take_the_update_aeb54cb1')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => decline.mutate()}
            disabled={decline.isPending}
          >
            {translateUi('not_now_a0e63d7c')}
          </Button>
        </div>
      ) : null}

      <section aria-label={translateUi('versions_f89ea270')} className="flex flex-col gap-1">
        <h3 className="font-medium text-sm">{translateUi('versions_f89ea270')}</h3>
        <ul className="flex flex-col divide-y rounded-md border">
          {(graph.data?.versions ?? []).map((v) => (
            <li key={v.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <input
                type="checkbox"
                aria-label={v.id}
                checked={picked.includes(v.id)}
                onChange={(event) =>
                  setPicked((now) =>
                    event.target.checked
                      ? [...now, v.id].slice(-2)
                      : now.filter((id) => id !== v.id),
                  )
                }
              />
              <code className="text-xs">{short(v.id)}</code>
              {v.merge ? <Badge variant="outline">{translateUi('merge_283128ac')}</Badge> : null}
              {v.refs.map((ref) => (
                <Badge key={ref} variant="secondary">
                  {ref}
                </Badge>
              ))}
              <span className="ml-auto text-muted-foreground text-xs">
                {who(v.by)} · {new Date(v.at).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label={translateUi('compare_e888155d')} className="flex flex-col gap-1">
        <h3 className="font-medium text-sm">{translateUi('compare_e888155d')}</h3>
        {!from || !to ? (
          <p className="text-muted-foreground text-sm">
            {translateUi('pick_two_versions_to_compare_90351448')}
          </p>
        ) : diff.data && !changes.length && !diff.data.files?.length ? (
          <p className="text-muted-foreground text-sm">
            {translateUi('no_changes_between_these_versions_0238efad')}
          </p>
        ) : (
          <ul className="flex flex-col gap-1 text-xs">
            {changes.map((op, index) => (
              <li key={`${op.target}-${index}`}>
                <code>{op.target ?? op.op}</code>: {shown(op.before)} → {shown(op.after)}
              </li>
            ))}
            {diff.data?.files?.length ? (
              <li className="text-muted-foreground">
                {translateUi('files_changed_b42c8ffb')}:{' '}
                {diff.data.files.map((f) => f.path).join(', ')}
              </li>
            ) : null}
          </ul>
        )}
      </section>

      <section aria-label={translateUi('proposals_834cfc1e')} className="flex flex-col gap-1">
        <h3 className="font-medium text-sm">{translateUi('proposals_834cfc1e')}</h3>
        {proposals.data?.proposals.length ? (
          <ul className="flex flex-col divide-y rounded-md border">
            {proposals.data.proposals.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="flex-1">{p.title}</span>
                <code className="text-xs">
                  {typeof p.from === 'string' ? p.from : p.from.ref} → {p.into}
                </code>
                <Button size="sm" onClick={() => merge.mutate({ p })} disabled={merge.isPending}>
                  {translateUi('merge_8851aaa7')}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            {translateUi('no_open_proposals_539a08fd')}
          </p>
        )}
        {pending ? (
          <ConflictPicker
            conflicts={pending.conflicts}
            busy={merge.isPending}
            onMerge={(resolutions) => merge.mutate({ p: pending.proposal, resolutions })}
            onCancel={() => setPending(null)}
          />
        ) : null}
        {merge.error ? (
          <p role="alert" className="text-destructive text-sm">
            {merge.error.message}
          </p>
        ) : null}
      </section>
    </div>
  );
}

/** A side for each conflicting part: the target's current value, or the proposal's. */
export function ConflictPicker({
  conflicts,
  busy,
  onMerge,
  onCancel,
}: {
  conflicts: ForgeConflict[];
  busy: boolean;
  onMerge: (resolutions: ForgeResolution[]) => void;
  onCancel: () => void;
}) {
  const translateUi = useUiTranslations('forge');
  const [choices, setChoices] = useState<Record<string, ForgeResolution['choice']>>({});
  const resolutions = conflicts.flatMap((c) => {
    const choice = choices[c.target];
    return choice ? [{ target: c.target, choice }] : [];
  });
  const side = (c: ForgeConflict, choice: ForgeResolution['choice'], label: string) => (
    <label className="flex items-center gap-2">
      <input
        type="radio"
        name={c.target}
        checked={choices[c.target] === choice}
        onChange={() => setChoices((now) => ({ ...now, [c.target]: choice }))}
      />
      {label} <code className="text-xs">{shown(choice === 'ours' ? c.ours : c.theirs)}</code>
    </label>
  );
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3 text-sm">
      <p>{translateUi('this_proposal_conflicts_pick_a_side_830e825e')}</p>
      <ul className="flex flex-col gap-2">
        {conflicts.map((c) => (
          <li key={c.target} className="flex flex-col gap-1">
            <code className="text-xs">{c.target}</code>
            {side(c, 'ours', translateUi('keep_current_1c215e3e'))}
            {side(c, 'theirs', translateUi('use_the_proposal_s_d4ba14fc'))}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={busy || resolutions.length < conflicts.length}
          onClick={() => onMerge(resolutions)}
        >
          {translateUi('merge_with_these_choices_3db76e03')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {translateUi('cancel_19766ed6')}
        </Button>
      </div>
    </div>
  );
}
