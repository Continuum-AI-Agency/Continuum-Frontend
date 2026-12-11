'use client';

// Family "core" (L01-L04, L09): the version graph and the compare between two picked versions.
import { useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { RefusalNotice } from './merge-revert';
import {
  changeLine,
  type ForgeGraphVersion,
  type ForgeOp,
  forgeHistory,
  type HistoryScope,
  short,
  useHistoryKeys,
  who,
} from './shared';

type FileChange = { path: string; change?: string };
type DiffOp = ForgeOp & { version?: string };
/**
 * forge-store's compare (`GET …/diff`). `ops` lists the opsets recorded between the two versions
 * (`{ version, ops: <hash> }`), or the edits themselves when the answer expands them; `files` is
 * `{ added, removed, changed, renamed, copied }` (a flat list from older answers).
 */
type ForgeDiff = {
  files?:
    | FileChange[]
    | Partial<Record<'added' | 'removed' | 'changed' | 'renamed' | 'copied', FileChange[]>>
    | null;
  ops?: DiffOp[];
  semantic?: { ops?: DiffOp[] } | null;
};

const changedFiles = (files: ForgeDiff['files']) =>
  !files
    ? []
    : Array.isArray(files)
      ? files
      : [files.added, files.removed, files.changed, files.renamed, files.copied].flatMap(
          (f) => f ?? [],
        );

/** The versions with their refs (branches and tags show as badges), and the compare of two. */
export function CoreHistory({
  brandId,
  assetId,
  versions,
}: HistoryScope & { versions: ForgeGraphVersion[] | undefined }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [from, to] =
    picked.length === 2 ? [...picked].sort((a, b) => order(a) - order(b)) : [null, null];
  function order(id: string) {
    return -(versions?.findIndex((v) => v.id === id) ?? 0);
  }
  return (
    <>
      <VersionList versions={versions ?? []} picked={picked} onPick={setPicked} />
      <CompareVersions brandId={brandId} assetId={assetId} from={from} to={to} />
    </>
  );
}

function VersionList({
  versions,
  picked,
  onPick,
}: {
  versions: ForgeGraphVersion[];
  picked: string[];
  onPick: (update: (now: string[]) => string[]) => void;
}) {
  const translateUi = useUiTranslations('forge');
  return (
    <section aria-label={translateUi('versions_f89ea270')} className="flex flex-col gap-1">
      <h3 className="font-medium text-sm">{translateUi('versions_f89ea270')}</h3>
      <ul className="flex flex-col divide-y rounded-md border">
        {versions.map((v) => (
          <li key={v.id} className="flex items-center gap-2 px-3 py-2 text-sm">
            <input
              type="checkbox"
              aria-label={v.id}
              checked={picked.includes(v.id)}
              onChange={(event) =>
                onPick((now) =>
                  event.target.checked ? [...now, v.id].slice(-2) : now.filter((id) => id !== v.id),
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
  );
}

function CompareVersions({
  brandId,
  assetId,
  from,
  to,
}: HistoryScope & { from: string | null; to: string | null }) {
  const translateUi = useUiTranslations('forge');
  const layerLabel = (index: string) => translateUi('layer_index_b4092444', { index });
  const scope = { brandId, assetId };
  const { key } = useHistoryKeys(scope);
  const diff = useQuery({
    queryKey: key('diff', from ?? '', to ?? ''),
    queryFn: () =>
      forgeHistory<ForgeDiff>(scope, 'GET', 'diff', { from: from ?? '', to: to ?? '' }),
    enabled: Boolean(from && to),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const ops = diff.data?.semantic?.ops ?? diff.data?.ops ?? [];
  // An expanded edit names its target; an opset reference only says which version recorded edits.
  const edits = ops.filter((op) => op.target);
  const recorded = ops.filter((op) => !op.target && op.version).length;
  const files = changedFiles(diff.data?.files);
  return (
    <section aria-label={translateUi('compare_e888155d')} className="flex flex-col gap-1">
      <h3 className="font-medium text-sm">{translateUi('compare_e888155d')}</h3>
      {!from || !to ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('pick_two_versions_to_compare_90351448')}
        </p>
      ) : diff.error ? (
        <RefusalNotice error={diff.error} onRefresh={() => diff.refetch()} />
      ) : diff.data && !ops.length && !files.length ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('no_changes_between_these_versions_0238efad')}
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-xs">
          {edits.map((op, index) => (
            <li key={`${op.target}-${index}`} className="flex flex-wrap items-baseline gap-x-2">
              <span>{changeLine(op, layerLabel)}</span>
              <code className="text-muted-foreground">{op.target}</code>
            </li>
          ))}
          {!edits.length && recorded ? (
            <li>
              {translateUi('edits_recorded_in_count_plural_one_5c51f638', { count: recorded })}
            </li>
          ) : null}
          {files.length ? (
            <li className="text-muted-foreground">
              {translateUi('files_changed_b42c8ffb')}: {files.map((f) => f.path).join(', ')}
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}
