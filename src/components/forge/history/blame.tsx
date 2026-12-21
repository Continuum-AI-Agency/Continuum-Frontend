'use client';

// Family "blame-comments", L23 (blame and culprit): each part's last change by layer › property and
// who made it, and for a layer a failed check bisected to the change that broke it.
import { useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { readForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { ChangeList, diffChanges, type ForgeDiff, PartName } from './changes';
import { Refusal } from './refusals';
import {
  ask,
  FOCUS_RING,
  type FocusRequest,
  type ForgeChange,
  type ForgeGraphVersion,
  type ForgeOp,
  type HistoryScope,
  rowControl,
  short,
  useFocusOn,
  useFocusRequest,
  useHistoryKeys,
  who,
} from './shared';

/** The last change to one part (`GET …/blame`): its version, and the person or tool that made it. */
type BlameEntry = {
  version: string;
  actor?: { kind?: string; id?: string } | null;
  tool?: string;
  at?: string;
  derived?: boolean;
};
type ForgeBlame = {
  at: string;
  targets: Record<string, BlameEntry>;
  unrecorded?: string[];
};
/** A version a failed check was bisected over (`GET …/blame?target=`), with what it did to the part. */
type Suspect = { version: string; by: unknown; firstBad: boolean; ops: ForgeOp[] };
type ForgeCulprit = {
  state: string;
  lastGood?: string[];
  firstBad: string[];
  next: string | null;
  suspects?: Suspect[];
};

const PROP = '/prop:';
/** A property's layer: its address up to `/prop:`, the target a culprit is asked for. */
const layerOf = (target: string) => target.slice(0, target.indexOf(PROP));

/**
 * The changes a compare of `from` → `to` names, read to name parts, not to show a compare: its own
 * query key keeps the Visual compare (which follows the diff query last observed) on the compare
 * the person picked.
 */
export function useNamedChanges(scope: HistoryScope, from: string | null, to: string | null) {
  const { key } = useHistoryKeys(scope);
  const diff = useQuery({
    queryKey: key('part-names', from ?? '', to ?? ''),
    queryFn: () =>
      readForgeHistory<ForgeDiff>(scope.brandId, scope.assetId, 'diff', {
        from: from ?? '',
        to: to ?? '',
      }),
    enabled: Boolean(from && to),
    staleTime: Number.POSITIVE_INFINITY,
  });
  return diffChanges(diff.data);
}

/**
 * The names forge-store gives each part in a compare of the whole history: its comp, layer and
 * property. Blame names a part only by its address, so a part is named from here, and a part the
 * compare does not reach is named by its address.
 */
function usePartNames(scope: HistoryScope, versions: ForgeGraphVersion[], at: string | null) {
  const root = versions.at(-1)?.id ?? null;
  const changes = useNamedChanges(scope, root === at ? null : root, at);
  return (target: string): ForgeChange => {
    const exact = changes.find((c) => c.target === target);
    const layer = exact ?? changes.find((c) => c.target && layerOf(c.target) === layerOf(target));
    return {
      target,
      comp: layer?.comp,
      layer: layer?.layer,
      property: target.includes(PROP)
        ? target.slice(target.indexOf(PROP) + PROP.length)
        : undefined,
    };
  };
}

/** The person or tool behind a change: the actor's id, else the tool that wrote it. */
const madeBy = (entry: BlameEntry) => entry.actor?.id ?? entry.tool ?? '';

function Culprit({
  scope,
  layer,
  nameOf,
  request,
}: {
  scope: HistoryScope;
  layer: string;
  nameOf: (target: string) => ForgeChange;
  request: FocusRequest;
}) {
  const translateUi = useUiTranslations('forge');
  const { key } = useHistoryKeys(scope);
  const culprit = useQuery({
    queryKey: key('blame', layer),
    queryFn: () =>
      readForgeHistory<ForgeCulprit>(scope.brandId, scope.assetId, 'blame', { target: layer }),
    staleTime: FORGE_STALE_MS.active,
  });
  // The button that asked is gone once it is pressed: the answer takes its focus. Keyed by the read,
  // not the data, so an answer back after a refused Retry takes it even when it reads the same.
  const answer = useFocusOn<HTMLDivElement>(
    culprit.data && !culprit.error ? culprit.dataUpdatedAt : null,
    request,
  );
  if (culprit.error)
    return (
      <Refusal
        error={culprit.error}
        request={request}
        onRefresh={() => {
          ask(request);
          void culprit.refetch();
        }}
      />
    );
  if (!culprit.data) return null;
  const firstBad = (culprit.data.suspects ?? []).find((s) => s.firstBad);
  const changes = (firstBad?.ops ?? [])
    .filter((op) => typeof op.target === 'string')
    .map((op) => ({ ...nameOf(op.target as string), before: op.before, after: op.after }));
  return (
    <div ref={answer} tabIndex={-1} className={`flex flex-col gap-1 pl-3 text-xs ${FOCUS_RING}`}>
      {firstBad ? (
        <>
          <span>
            {translateUi('the_check_first_failed_at_value0_ch_d1e48456', {
              value0: short(firstBad.version),
              value1: who(firstBad.by),
            })}
          </span>
          <ChangeList changes={changes} />
          {culprit.data.lastGood?.length ? (
            <span className="text-muted-foreground">
              {translateUi('last_good_value0_95639a39', {
                value0: culprit.data.lastGood.map(short).join(', '),
              })}
            </span>
          ) : null}
        </>
      ) : culprit.data.state === 'fail' ? null : (
        <span className="text-muted-foreground">
          {translateUi('the_check_passes_on_this_part_nothi_9b1453b7')}
        </span>
      )}
      {culprit.data.next ? (
        <span className="text-muted-foreground">
          {translateUi('not_narrowed_down_yet_check_value0_b25d9d0f', {
            value0: short(culprit.data.next),
          })}
        </span>
      ) : null}
    </div>
  );
}

export function BlameView({
  brandId,
  assetId,
  ready,
  versions,
}: HistoryScope & { ready: boolean; versions: ForgeGraphVersion[] }) {
  const translateUi = useUiTranslations('forge');
  const scope = { brandId, assetId };
  const { key } = useHistoryKeys(scope);
  const blame = useQuery({
    queryKey: key('blame'),
    queryFn: () => readForgeHistory<ForgeBlame>(brandId, assetId, 'blame'),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
  const nameOf = usePartNames(scope, versions, blame.data?.at ?? null);
  const [asked, setAsked] = useState<string[]>([]);
  const request = useFocusRequest();
  // Each layer's Find what broke it is named after the layer's first part.
  const rowId = useId();
  // The properties people changed, by layer; forge's own derivations (fonts, slots) are left out.
  const byLayer = new Map<string, Array<[string, BlameEntry]>>();
  for (const [target, entry] of Object.entries(blame.data?.targets ?? {})) {
    if (entry.derived || !target.includes(PROP)) continue;
    byLayer.set(layerOf(target), [...(byLayer.get(layerOf(target)) ?? []), [target, entry]]);
  }

  return (
    <div className="flex flex-col gap-1">
      {blame.data?.unrecorded?.length ? (
        <p role="status" className="text-muted-foreground text-xs">
          {translateUi('history_incomplete')}
        </p>
      ) : null}
      {byLayer.size ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {[...byLayer].map(([layer, parts], index) => (
            <li key={layer} className="flex flex-col gap-1 px-3 py-2 text-sm">
              {parts.map(([target, entry], part) => (
                <span key={target} className="flex flex-wrap items-center gap-2">
                  <span id={part === 0 ? `${rowId}-${index}-name` : undefined}>
                    <PartName part={nameOf(target)} />
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {madeBy(entry)} · <code>{short(entry.version)}</code>
                  </span>
                </span>
              ))}
              {asked.includes(layer) ? (
                <Culprit scope={scope} layer={layer} nameOf={nameOf} request={request} />
              ) : (
                <Button
                  {...rowControl(`${rowId}-${index}-culprit`, `${rowId}-${index}-name`)}
                  size="sm"
                  variant="ghost"
                  className="self-start"
                  onClick={() => {
                    ask(request);
                    setAsked((now) => [...now, layer]);
                  }}
                >
                  {translateUi('find_what_broke_it_12b21306')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : blame.isSuccess && !blame.data?.unrecorded?.length ? (
        <p className="text-muted-foreground text-xs">
          {translateUi('nothing_has_been_changed_by_hand_ye_9688e5e7')}
        </p>
      ) : null}
    </div>
  );
}
