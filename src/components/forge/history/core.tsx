'use client';

// Family "core" (L01-L04, L09): the version graph, what its newest and published versions changed,
// and the compare between two picked versions.
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ChangeList, diffChanges, filePaths, useForgeDiff } from './changes';
import { RevertVersion } from './merge-revert';
import { Refusal } from './refusals';
import {
  ask,
  FOCUS_RING,
  type FocusRequest,
  type ForgeGraphVersion,
  type HistoryScope,
  short,
  useFocusOn,
  useFocusRequest,
  useHistoryAccess,
  who,
} from './shared';
import { hasVisual, VisualCompare } from './visual';

const PUBLISHED = 'published';

/** The versions with their refs (branches and tags show as badges), and the compare of two. */
export function CoreHistory({
  brandId,
  assetId,
  versions,
}: HistoryScope & { versions: ForgeGraphVersion[] | undefined }) {
  const [picked, setPicked] = useState<string[]>([]);
  // A pick asks for the compare; the compare's answer (or refusal) answers it once.
  const request = useFocusRequest();
  const [from, to] =
    picked.length === 2 ? [...picked].sort((a, b) => order(a) - order(b)) : [null, null];
  function order(id: string) {
    return -(versions?.findIndex((v) => v.id === id) ?? 0);
  }
  return (
    <>
      <VersionList
        brandId={brandId}
        assetId={assetId}
        versions={versions ?? []}
        picked={picked}
        onPick={(update) => {
          ask(request);
          setPicked(update);
        }}
      />
      <CompareVersions brandId={brandId} assetId={assetId} from={from} to={to} request={request} />
    </>
  );
}

/**
 * What a version changed from its parent, read for the versions people look for first: the one
 * published points at, and the newest one shown when a branch or tag points at it. Reading it for
 * every row would be a compare per version.
 */
function VersionChanges({ scope, version }: { scope: HistoryScope; version: ForgeGraphVersion }) {
  const changes = diffChanges(useForgeDiff(scope, version.parent, version.id).data);
  return changes.length ? (
    <div className="basis-full pl-6">
      <ChangeList changes={changes} />
    </div>
  ) : null;
}

function VersionList({
  brandId,
  assetId,
  versions,
  picked,
  onPick,
}: HistoryScope & {
  versions: ForgeGraphVersion[];
  picked: string[];
  onPick: (update: (now: string[]) => string[]) => void;
}) {
  const { canEdit } = useHistoryAccess();
  const translateUi = useUiTranslations('forge');
  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col divide-y rounded-md border">
        {versions.map((v, index) => (
          <li key={v.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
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
            {v.parent && (v.refs.includes(PUBLISHED) || (index === 0 && v.refs.length > 0)) ? (
              <>
                <VersionChanges scope={{ brandId, assetId }} version={v} />
                {canEdit && (
                  <RevertVersion
                    brandId={brandId}
                    assetId={assetId}
                    branchRef={v.refs.includes(PUBLISHED) ? PUBLISHED : (v.refs[0] as string)}
                    head={v.id}
                    to={v.parent}
                  />
                )}
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CompareVersions({
  brandId,
  assetId,
  from,
  to,
  request,
}: HistoryScope & {
  from: string | null;
  to: string | null;
  request: FocusRequest;
}) {
  const translateUi = useUiTranslations('forge');
  const diff = useForgeDiff({ brandId, assetId }, from, to);
  const changes = diffChanges(diff.data);
  const files = filePaths(diff.data?.files);
  // Picking the second version asks for the compare: focus moves to it once it is read (a refused
  // read takes focus itself). With stills, the answer is the visual compare inside it; its still
  // reads answer nobody.
  const answer = useFocusOn<HTMLElement>(
    from && to && diff.data ? `${from}:${to}:${diff.dataUpdatedAt}` : null,
    request,
  );
  const visual = from && to && diff.data && hasVisual(diff.data) ? diff.data : null;
  return (
    <section
      ref={visual ? undefined : answer}
      tabIndex={-1}
      aria-label={translateUi('compare_e888155d')}
      className={`flex flex-col gap-1 ${FOCUS_RING}`}
    >
      <h3 className="font-medium text-sm">{translateUi('compare_e888155d')}</h3>
      {!from || !to ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('pick_two_versions_to_compare_90351448')}
        </p>
      ) : diff.error ? (
        <Refusal error={diff.error} request={request} onRefresh={() => diff.refetch()} />
      ) : diff.data && !visual && !changes.length && !files.length ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('no_changes_between_these_versions_0238efad')}
        </p>
      ) : (
        <>
          {visual ? (
            <VisualCompare
              ref={answer}
              key={`${from}:${to}`}
              refetch={diff.refetch}
              fetching={diff.isFetching}
              diff={visual}
              changes={changes}
            />
          ) : (
            <ChangeList changes={changes} />
          )}
          {files.length ? (
            <p className="text-muted-foreground text-xs">
              {translateUi('files_changed_b42c8ffb')}: {files.join(', ')}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
