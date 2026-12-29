'use client';

// The History operations that move work between refs or find it again (L12 cherry-pick, L25 stash,
// L26 reflog and undo, L27 search), one section each, all through the Backend's /vcs routes.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  dropForgeStash,
  type ForgeReflogEntry,
  type ForgeSearchHit,
  type ForgeStash,
  readForgeHistory,
  readForgeReflog,
  readForgeStashes,
  searchForgeHistory,
  writeForgeHistory,
} from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { type ForgeBranchRow, reachable, useForgeBranches } from './branches';
import { ChangeList, changesOf } from './changes';
import { CompareVersions } from './core';
import { HistoryFold } from './fold';
import { ConflictPicker } from './merge-revert';
import { Refusal } from './refusals';
import {
  ask,
  FOCUS_RING,
  type ForgeChange,
  type ForgeConflict,
  type ForgeGraphVersion,
  type ForgeResolution,
  type HistoryScope,
  short,
  shown,
  useFocusOn,
  useFocusRequest,
  useHistoryAccess,
  useHistoryKeys,
  who,
} from './shared';

const PUBLISHED = 'published';
const draftRef = (row: ForgeBranchRow) => `draft.${row.branch.id}`;
const when = (at: string) => new Date(at).toLocaleString();
const SELECT = 'rounded-md border bg-background px-2 py-1 text-sm';

/** What a pick or a stash would do to its ref (`…/preview`): the changes, and the parts both sides changed. */
type ReplayPreview = {
  ours: string | null;
  changes?: ForgeChange[] | null;
  conflicts?: ForgeConflict[] | null;
  upToDate?: boolean;
};
/** A pick or a stash applied: `current` when the ref already had it and nothing moved. */
type Replayed = { state: 'applied' | 'current'; versionId: string | null };

// Put aside needs the newest change's recorded edits; a version written without them has none.
const NO_RECORDED_EDITS = 'NO_RECORDED_EDITS';
const HISTORY_PAGE = '1000';
const MATCH_FIELDS = {
  message: 'message_2f77668a',
  author: 'author_d95082a2',
  comp: 'composition_47fca483',
  layer: 'layer_ac9ffcb2',
  property: 'property_40040cb1',
  target: 'part_8570a2e1',
  path: 'part_8570a2e1',
  part: 'part_8570a2e1',
  branch: 'branch_52656e81',
  tag: 'history_tag',
  ref: 'history_ref',
} as const;

/**
 * A change a protected ref refuses, taken the way it asks: a branch from the ref's head, the same
 * change written there, and a proposal of that branch back into the ref.
 */
async function proposeOnBranch(
  { brandId, assetId }: HistoryScope,
  change: {
    name: string;
    into: string;
    head: string;
    title: string;
    write: (ref: string) => Promise<unknown>;
  },
) {
  const made = await writeForgeHistory<{ branch: { id: string } }>(
    brandId,
    assetId,
    'POST',
    'branches',
    {
      name: change.name,
      from: change.head,
    },
  );
  const branch = `draft.${made.branch.id}`;
  await change.write(branch);
  return writeForgeHistory(brandId, assetId, 'POST', 'proposals', {
    from: branch,
    into: change.into,
    title: change.title,
  });
}

/**
 * The History panel's operation sections, each a fold that reads only once opened. The branch list
 * they name refs by is one read (the Branches query), sent when the first of them opens.
 */
export function HistoryOps({
  brandId,
  assetId,
  ready,
  versions,
}: HistoryScope & { ready: boolean; versions: ForgeGraphVersion[] }) {
  const { canEdit } = useHistoryAccess();
  const translateUi = useUiTranslations('forge');
  const scope = { brandId, assetId };
  const named = { scope, ready, versions };
  return (
    <>
      {canEdit && (
        <>
          <HistoryFold label={translateUi('copy_a_change_onto_a_branch_bee67d07')}>
            <WithRefNames {...named}>
              {(refs) => <CherryPick scope={scope} versions={versions} {...refs} />}
            </WithRefNames>
          </HistoryFold>
          <HistoryFold label={translateUi('work_put_aside_26b2fcf5')}>
            <WithRefNames {...named}>
              {(refs) => <Stashes scope={scope} ready={ready} versions={versions} {...refs} />}
            </WithRefNames>
          </HistoryFold>
        </>
      )}
      <HistoryFold label={translateUi('where_each_branch_moved_8a0b1d06')}>
        <WithRefNames {...named}>
          {({ nameOf }) => <RefLog scope={scope} ready={ready} nameOf={nameOf} />}
        </WithRefNames>
      </HistoryFold>
      <HistoryFold label={translateUi('search_history_df165949')}>
        <WithRefNames {...named}>
          {({ nameOf }) => <SearchHistory scope={scope} nameOf={nameOf} />}
        </WithRefNames>
      </HistoryFold>
    </>
  );
}

/** The live branches and how a ref is named and where it points, for the section it wraps. */
function WithRefNames({
  scope,
  ready,
  versions,
  children,
}: {
  scope: HistoryScope;
  ready: boolean;
  versions: ForgeGraphVersion[];
  children: (refs: RefNames & { active: ForgeBranchRow[] }) => ReactNode;
}) {
  const rows = useForgeBranches(scope, ready).data?.branches ?? [];
  const active = rows.filter((r) => !r.branch.archivedAt && r.draft);
  const nameOf = (ref: string) => rows.find((r) => draftRef(r) === ref)?.branch.name ?? ref;
  const headOf = (ref: string) =>
    rows.find((r) => draftRef(r) === ref)?.draft ??
    versions.find((v) => v.refs.includes(ref))?.id ??
    null;
  return <>{children({ active, nameOf, headOf })}</>;
}

/** A pick as the preview showed it: the change, the ref, the head it expects, the sides chosen. */
type PickTarget = {
  commit: string;
  onto: string;
  base: string | null;
  chosen: ForgeResolution[];
};

type RefNames = { nameOf: (ref: string) => string; headOf: (ref: string) => string | null };

/**
 * L12: one version's change copied onto a ref. Preview first: it names the parts the change touches,
 * and a part the ref changed too waits on a side in the same picker a merge uses.
 */
function CherryPick({
  scope,
  versions,
  active,
  nameOf,
  headOf,
}: RefNames & { scope: HistoryScope; versions: ForgeGraphVersion[]; active: ForgeBranchRow[] }) {
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys(scope);
  // A root has nothing to copy and a merge is two changes at once: forge-store refuses both.
  const pickable = versions.filter((v) => v.parent && !v.merge);
  const onPublished = reachable(versions, headOf(PUBLISHED));
  const [picked, setPicked] = useState<string | null>(null);
  const [onto, setOnto] = useState(PUBLISHED);
  // A change published lacks first: the one people copy to bring a branch's work across.
  const commit =
    picked ?? (pickable.find((v) => !onPublished.has(v.id)) ?? pickable[0])?.id ?? null;
  const head = headOf(onto);
  const write = (target: PickTarget, ref: string, expectedHead: string | null) =>
    writeForgeHistory<Replayed>(scope.brandId, scope.assetId, 'POST', 'cherry-picks', {
      commit: target.commit,
      onto: ref,
      ...(expectedHead ? { expectedHead } : {}),
      ...(target.chosen.length ? { resolutions: target.chosen } : {}),
    });
  const preview = useMutation({
    mutationFn: (target: Omit<PickTarget, 'chosen'>) =>
      writeForgeHistory<ReplayPreview>(
        scope.brandId,
        scope.assetId,
        'POST',
        'cherry-picks/preview',
        {
          commit: target.commit,
          onto: target.onto,
          ...(target.base ? { expectedHead: target.base } : {}),
        },
      ),
  });
  // A preview answers for the change and ref it was asked about. A graph refresh can move the
  // default change, so once either differs the preview is gone and the pick waits on a new one.
  const asked = preview.variables;
  const previewed =
    asked && asked.commit === commit && asked.onto === onto ? (preview.data ?? null) : null;
  // The pick and its proposal carry their own change, ref and head: what the preview showed.
  const pick = useMutation({
    mutationFn: (target: PickTarget) => write(target, target.onto, target.base),
    onSuccess: refresh,
  });
  const propose = useMutation({
    mutationFn: (target: PickTarget) =>
      proposeOnBranch(scope, {
        name: `pick-${short(target.commit)}`,
        into: target.onto,
        head: target.base ?? '',
        title: `${translateUi('copy_a_change_onto_a_branch_bee67d07')} (${short(target.commit)})`,
        write: (ref) => write(target, ref, target.base),
      }),
    onSuccess: refresh,
  });
  const pickPreviewed = (chosen: ForgeResolution[]) =>
    asked && previewed
      ? pick.mutate({
          commit: asked.commit,
          onto: asked.onto,
          base: previewed.ours ?? asked.base,
          chosen,
        })
      : undefined;
  const refused = pick.variables;
  const reset = () => {
    preview.reset();
    pick.reset();
    propose.reset();
  };
  const retry = () => {
    reset();
    refresh();
  };
  // A pick refused as moved or unresolved is previewed again against the ref as it is now.
  const previewAgain = () => {
    const target = pick.variables ?? asked;
    reset();
    if (target) preview.mutate({ commit: target.commit, onto: target.onto, base: head });
  };
  const conflicts = previewed?.conflicts ?? [];
  const done = pick.data ?? null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1">
          {translateUi('change_to_copy_7d28033c')}
          <select
            className={SELECT}
            value={commit ?? ''}
            onChange={(event) => {
              setPicked(event.target.value);
              reset();
            }}
          >
            {pickable.map((v) => (
              <option key={v.id} value={v.id}>
                {[short(v.id), who(v.by), ...v.refs.map(nameOf)].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {translateUi('onto_c46dc795')}
          <select
            className={SELECT}
            value={onto}
            onChange={(event) => {
              setOnto(event.target.value);
              reset();
            }}
          >
            {[PUBLISHED, ...active.map(draftRef)].map((ref) => (
              <option key={ref} value={ref}>
                {nameOf(ref)}
              </option>
            ))}
          </select>
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={!commit || preview.isPending}
          onClick={() => {
            reset();
            if (commit) preview.mutate({ commit, onto, base: head });
          }}
        >
          {translateUi('preview_324b134f')}
        </Button>
      </div>
      {preview.error ? (
        <Refusal
          error={preview.error}
          busy={preview.isPending}
          onRefresh={retry}
          onRetry={() => asked && preview.mutate(asked)}
        />
      ) : null}
      {propose.isSuccess ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('proposed_the_brand_s_owner_can_appr_597998da')}
        </p>
      ) : done ? (
        <p className="text-muted-foreground text-sm">
          {translateUi(
            done.state === 'current'
              ? 'that_branch_already_has_this_change_aa97150e'
              : 'copied_the_branch_has_a_new_version_c212f627',
          )}
        </p>
      ) : previewed?.upToDate ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('that_branch_already_has_this_change_aa97150e')}
        </p>
      ) : previewed ? (
        <>
          <ChangeList changes={changesOf(previewed)} />
          {conflicts.length ? (
            <ConflictPicker
              conflicts={conflicts}
              busy={pick.isPending}
              onMerge={pickPreviewed}
              onCancel={reset}
            />
          ) : (
            <Button
              size="sm"
              className="self-start"
              disabled={pick.isPending}
              onClick={() => pickPreviewed([])}
            >
              {translateUi('copy_it_fded3c90')}
            </Button>
          )}
        </>
      ) : null}
      {pick.error && !propose.isSuccess ? (
        <Refusal
          error={pick.error}
          busy={pick.isPending || propose.isPending}
          onRefresh={retry}
          onRetry={() => refused && pick.mutate(refused)}
          onPreview={previewAgain}
          onPropose={refused?.base ? () => propose.mutate(refused) : undefined}
        />
      ) : null}
      {propose.error ? (
        <Refusal
          error={propose.error}
          busy={propose.isPending}
          onRefresh={retry}
          onRetry={() => propose.variables && propose.mutate(propose.variables)}
          onPreview={previewAgain}
        />
      ) : null}
    </div>
  );
}

/** A stash just saved, and the undo on its branch that completes putting it aside. */
type SavedStash = { branch: string; parent: string; head: string; stash: string | null };

type HistoryItem = { kind: string; version?: string; parent?: string | null; ops?: string | null };

/**
 * L25: a branch's newest change put aside (its recorded edits kept as a stash, then undone on the
 * branch), listed, previewed against the branch as it is now, applied (a part both changed waits on
 * a side), and dropped.
 */
function Stashes({
  scope,
  ready,
  versions,
  active,
  nameOf,
  headOf,
}: RefNames & {
  scope: HistoryScope;
  ready: boolean;
  versions: ForgeGraphVersion[];
  active: ForgeBranchRow[];
}) {
  const translateUi = useUiTranslations('forge');
  const { key, refresh } = useHistoryKeys(scope);
  const stashes = useQuery({
    queryKey: key('stashes'),
    queryFn: () => readForgeStashes(scope.brandId, scope.assetId),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  // A branch with work published lacks first: that is the work worth putting aside.
  const ref =
    chosen ??
    (active.find((r) => r.draft !== headOf(PUBLISHED)) ?? active[0] ?? null)?.branch.id ??
    null;
  const row = active.find((r) => r.branch.id === ref) ?? null;
  // A stash saved whose undo on the branch failed: the work is put aside, the branch still has it.
  // The retry finishes that undo instead of stashing again, while the branch still sits where the
  // stash was taken and the stash is still there; once the branch moves or the stash is dropped,
  // the undo is moot (or would lose the work) and putting aside starts over.
  const [saved, setSaved] = useState<SavedStash | null>(null);
  const unfinished =
    saved &&
    active.some((r) => draftRef(r) === saved.branch && r.draft === saved.head) &&
    (saved.stash === null || (stashes.data?.stashes ?? []).some((s) => s.id === saved.stash))
      ? saved
      : null;
  const undoOnBranch = async (stash: SavedStash) => {
    await writeForgeHistory(scope.brandId, scope.assetId, 'POST', 'reverts', {
      ref: stash.branch,
      to: stash.parent,
      expected: stash.head,
    });
    setSaved(null);
  };
  const putAside = useMutation({
    // `retry`: finish the unfinished undo, on its own branch whichever branch is picked now.
    mutationFn: async (retry: boolean) => {
      if (retry) return unfinished ? undoOnBranch(unfinished) : undefined;
      if (unfinished || !row?.draft) return;
      // A new put aside: an earlier one's saved stash is moot by now, and must not hide this one's error.
      setSaved(null);
      const branch = draftRef(row);
      const head = row.draft;
      // The version's recorded edits are on its history item. The default page (100) misses a
      // branch head that later activity pushed back, so read forge-store's largest page.
      const { items } = await readForgeHistory<{ items: HistoryItem[] }>(
        scope.brandId,
        scope.assetId,
        'history',
        { limit: HISTORY_PAGE },
      );
      const made = items.find((item) => item.kind === 'version' && item.version === head);
      const parent = made?.parent ?? versions.find((v) => v.id === head)?.parent ?? null;
      if (!made?.ops || !parent)
        throw Object.assign(new Error(NO_RECORDED_EDITS), { code: NO_RECORDED_EDITS });
      const stashed = await writeForgeHistory<{ id?: string }>(
        scope.brandId,
        scope.assetId,
        'POST',
        'stashes',
        {
          ref: branch,
          ops: made.ops,
          ...(note.trim() ? { message: note.trim() } : {}),
        },
      );
      const taken = { branch, parent, head, stash: stashed?.id ?? null };
      setSaved(taken);
      setNote('');
      return undoOnBranch(taken);
    },
    onSettled: refresh,
  });
  const list = stashes.data?.stashes ?? [];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs">
        {translateUi('put_aside_keeps_the_branch_s_newest_e165b283')}
      </p>
      {active.length ? (
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col gap-1">
            {translateUi('branch_52656e81')}
            <select
              className={SELECT}
              value={ref ?? ''}
              onChange={(event) => setChosen(event.target.value)}
            >
              {active.map((r) => (
                <option key={r.branch.id} value={r.branch.id}>
                  {r.branch.name}
                </option>
              ))}
            </select>
          </label>
          <Input
            aria-label={translateUi('note_for_the_work_put_aside_b1242379')}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="h-8 max-w-64"
          />
          <Button
            size="sm"
            variant="outline"
            disabled={!row || putAside.isPending || Boolean(unfinished)}
            onClick={() => putAside.mutate(false)}
          >
            {translateUi('put_aside_40934b5f')}
          </Button>
        </div>
      ) : null}
      {unfinished ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="flex-1">
            {translateUi('put_aside_but_the_branch_still_has_875b23f3')}
          </span>
          {/* With the undo's refusal shown, its Retry is this one. */}
          {putAside.error ? null : (
            <Button
              size="sm"
              variant="outline"
              disabled={putAside.isPending}
              onClick={() => putAside.mutate(true)}
            >
              {translateUi('retry_942087cc')}
            </Button>
          )}
        </div>
      ) : null}
      {stashes.error ? (
        <Refusal error={stashes.error} request={null} onRefresh={() => stashes.refetch()} />
      ) : null}
      {/* A saved stash whose undo is moot (dropped, or the branch moved) leaves no refusal to retry. */}
      {putAside.error && (unfinished || !saved) ? (
        <Refusal
          error={putAside.error}
          busy={putAside.isPending}
          onRefresh={() => {
            putAside.reset();
            refresh();
          }}
          onRetry={() => putAside.mutate(Boolean(unfinished))}
        />
      ) : null}
      {list.length ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {list.map((stash) => (
            <StashRow key={stash.id} scope={scope} stash={stash} nameOf={nameOf} />
          ))}
        </ul>
      ) : stashes.isSuccess ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('nothing_is_put_aside_4579f3e1')}
        </p>
      ) : null}
    </div>
  );
}

function StashRow({
  scope,
  stash,
  nameOf,
}: {
  scope: HistoryScope;
  stash: ForgeStash;
  nameOf: (ref: string) => string;
}) {
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys(scope);
  const at = `stashes/${encodeURIComponent(stash.id)}`;
  const preview = useMutation({
    mutationFn: () =>
      writeForgeHistory<ReplayPreview>(scope.brandId, scope.assetId, 'POST', `${at}/preview`, {
        onto: stash.ref,
      }),
  });
  const apply = useMutation({
    mutationFn: (chosen: ForgeResolution[]) =>
      writeForgeHistory<Replayed>(scope.brandId, scope.assetId, 'POST', `${at}/apply`, {
        onto: stash.ref,
        ...(preview.data?.ours ? { expectedHead: preview.data.ours } : {}),
        ...(chosen.length ? { resolutions: chosen } : {}),
      }),
    onSuccess: refresh,
  });
  const drop = useMutation({
    mutationFn: () => dropForgeStash(scope.brandId, scope.assetId, stash.id),
    onSuccess: refresh,
  });
  const retry = () => {
    preview.reset();
    apply.reset();
    drop.reset();
    refresh();
  };
  const error = drop.error ?? apply.error ?? preview.error;
  const conflicts = preview.data?.conflicts ?? [];
  return (
    <li data-history-row="" className="flex flex-col gap-1 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{stash.message || short(stash.id)}</span>
        <Badge variant="secondary">{nameOf(stash.ref)}</Badge>
        <span className="ml-auto text-muted-foreground text-xs">
          {who(stash.by)} · {when(stash.at)}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={preview.isPending}
          onClick={() => {
            apply.reset();
            preview.mutate();
          }}
        >
          {translateUi('preview_324b134f')}
        </Button>
        <Button size="sm" variant="ghost" disabled={drop.isPending} onClick={() => drop.mutate()}>
          {translateUi('drop_c8af9ae3')}
        </Button>
      </div>
      {apply.data ? (
        <p className="text-muted-foreground text-xs">
          {translateUi(
            apply.data.state === 'current'
              ? 'the_branch_already_has_this_work_a5ea48d3'
              : 'applied_the_branch_has_a_new_versio_1d9c39dd',
          )}
        </p>
      ) : preview.data ? (
        <>
          <ChangeList changes={changesOf(preview.data)} />
          {conflicts.length ? (
            <ConflictPicker
              conflicts={conflicts}
              busy={apply.isPending}
              onMerge={(chosen) => apply.mutate(chosen)}
              onCancel={() => preview.reset()}
            />
          ) : (
            <Button
              size="sm"
              className="self-start"
              disabled={apply.isPending}
              onClick={() => apply.mutate([])}
            >
              {translateUi('apply_31e392d1')}
            </Button>
          )}
        </>
      ) : null}
      {error ? (
        <Refusal
          error={error}
          busy={preview.isPending || apply.isPending || drop.isPending}
          onRefresh={retry}
          onRetry={() =>
            drop.error
              ? drop.mutate()
              : apply.error
                ? apply.mutate(apply.variables ?? [])
                : preview.mutate()
          }
          onPreview={() => {
            apply.reset();
            preview.mutate();
          }}
        />
      ) : null}
    </li>
  );
}

/** A move's reason as forge-store records it (`{ pick: <id> }`, `{ undo: <id> }`): a word and an id. */
const reasonOf = (why: ForgeReflogEntry['why']) =>
  Object.entries(why ?? {})
    .map(
      ([word, value]) =>
        `${word} ${typeof value === 'string' && value.length > 30 ? short(value) : shown(value)}`,
    )
    .join(', ');

/** L26: who moved which ref, from where to where, when and why; any move undone from its row. */
function RefLog({
  scope,
  ready,
  nameOf,
}: {
  scope: HistoryScope;
  ready: boolean;
  nameOf: (ref: string) => string;
}) {
  const translateUi = useUiTranslations('forge');
  const { key } = useHistoryKeys(scope);
  const log = useQuery({
    queryKey: key('reflog'),
    queryFn: () => readForgeReflog(scope.brandId, scope.assetId),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
  const entries = log.data?.reflog ?? [];
  // Newest first: a ref's first entry is where it points now.
  const headOf = (ref: string) => entries.find((e) => e.ref === ref)?.to ?? null;
  return (
    <div className="flex flex-col gap-2">
      {entries.length ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {entries.map((entry) => (
            <ReflogRow
              key={entry.id}
              scope={scope}
              entry={entry}
              head={headOf(entry.ref)}
              nameOf={nameOf}
            />
          ))}
        </ul>
      ) : log.isSuccess ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('nothing_has_moved_yet_e2b30f94')}
        </p>
      ) : null}
      {log.error ? (
        <Refusal error={log.error} request={null} onRefresh={() => log.refetch()} />
      ) : null}
    </div>
  );
}

function ReflogRow({
  scope,
  entry,
  head,
  nameOf,
}: {
  scope: HistoryScope;
  entry: ForgeReflogEntry;
  head: string | null;
  nameOf: (ref: string) => string;
}) {
  const { canEdit } = useHistoryAccess();
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys(scope);
  const undo = useMutation({
    mutationFn: () =>
      writeForgeHistory(scope.brandId, scope.assetId, 'POST', 'undo', {
        ref: entry.ref,
        to: entry.id,
        expectedHead: head,
      }),
    onSuccess: refresh,
  });
  // A protected ref goes back through a proposal: a branch restored to where the ref was.
  const propose = useMutation({
    mutationFn: () =>
      proposeOnBranch(scope, {
        name: `undo-${short(entry.id)}`,
        into: entry.ref,
        head: head ?? '',
        title: `${translateUi('undo_this_move_be7a4d53')} (${short(entry.id)})`,
        write: (ref) =>
          writeForgeHistory(scope.brandId, scope.assetId, 'POST', 'reverts', {
            ref,
            to: entry.from,
            expected: head,
          }),
      }),
    onSuccess: () => {
      undo.reset();
      refresh();
    },
  });
  const retry = () => {
    undo.reset();
    propose.reset();
    refresh();
  };
  return (
    <li data-history-row="" className="flex flex-col gap-1 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{nameOf(entry.ref)}</Badge>
        <code className="text-xs">
          {entry.from ? short(entry.from) : '∅'} → {entry.to ? short(entry.to) : '∅'}
        </code>
        <span className="text-muted-foreground text-xs">{reasonOf(entry.why)}</span>
        <span className="ml-auto text-muted-foreground text-xs">
          {who(entry.by)} · {when(entry.at)}
        </span>
        {canEdit && entry.from ? (
          <Button
            size="sm"
            variant="outline"
            disabled={undo.isPending}
            onClick={() => undo.mutate()}
          >
            {translateUi('undo_this_move_be7a4d53')}
          </Button>
        ) : null}
      </div>
      {undo.isSuccess ? (
        <p className="text-muted-foreground text-xs">
          {translateUi('undone_the_branch_is_back_where_it_13ba5803')}
        </p>
      ) : null}
      {undo.error && !propose.isSuccess ? (
        <Refusal
          error={undo.error}
          busy={undo.isPending || propose.isPending}
          onRefresh={retry}
          onRetry={() => undo.mutate()}
          onPropose={head ? () => propose.mutate() : undefined}
        />
      ) : null}
      {propose.error ? (
        <Refusal
          error={propose.error}
          busy={propose.isPending}
          onRefresh={retry}
          onRetry={() => propose.mutate()}
        />
      ) : null}
      {propose.isSuccess ? (
        <p className="text-muted-foreground text-xs">
          {translateUi('proposed_the_brand_s_owner_can_appr_597998da')}
        </p>
      ) : null}
    </li>
  );
}

/** L27: versions by message, author, or the comps, layers and properties they changed; each opens its change. */
function SearchHistory({
  scope,
  nameOf,
}: {
  scope: HistoryScope;
  nameOf: (ref: string) => string;
}) {
  const translateUi = useUiTranslations('forge');
  const { key } = useHistoryKeys(scope);
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const hits = useQuery({
    queryKey: key('search', q),
    queryFn: () => searchForgeHistory(scope.brandId, scope.assetId, q),
    staleTime: FORGE_STALE_MS.active,
    enabled: q.length > 0,
  });
  const results = hits.data?.results ?? [];
  const request = useFocusRequest();
  const answer = useFocusOn<HTMLDivElement>(hits.isSuccess && hits.dataUpdatedAt, request);
  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          ask(request);
          if (q === typed.trim()) void hits.refetch();
          setQ(typed.trim());
        }}
      >
        <Input
          aria-label={translateUi('search_messages_authors_layers_and_d7d913a6')}
          placeholder={translateUi('search_messages_authors_layers_and_d7d913a6')}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className="h-8 max-w-80"
        />
        <Button type="submit" size="sm" variant="outline" disabled={!typed.trim()}>
          {translateUi('search_49c266ba')}
        </Button>
      </form>
      <p className="text-muted-foreground text-xs">{translateUi('history_search_hint')}</p>
      {hits.isFetching && <p role="status">{translateUi('loading_dc380888')}</p>}
      {hits.error ? (
        <Refusal error={hits.error} request={request} onRefresh={() => hits.refetch()} />
      ) : null}
      <div ref={answer} tabIndex={-1} className={FOCUS_RING} aria-live="polite">
        {hits.data?.pathsTruncated && <p role="status">{translateUi('history_partial')}</p>}
        {results.length ? (
          <ul className="flex flex-col divide-y rounded-md border">
            {results.map((hit) => (
              <SearchHitRow key={hit.versionId} scope={scope} hit={hit} nameOf={nameOf} />
            ))}
          </ul>
        ) : hits.isSuccess ? (
          <p className="text-muted-foreground text-sm">
            {translateUi('no_version_matches_e3896c8b')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function SearchHitRow({
  scope,
  hit,
  nameOf,
}: {
  scope: HistoryScope;
  hit: ForgeSearchHit;
  nameOf: (ref: string) => string;
}) {
  const translateUi = useUiTranslations('forge');
  const [open, setOpen] = useState(false);
  const request = useFocusRequest();
  const action = translateUi(open ? 'hide_ac20a57b' : 'open_ed077f3d');
  return (
    <li data-history-row="" className="flex flex-col gap-1 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <code className="text-xs">{short(hit.versionId)}</code>
        {hit.refs.map((ref) => (
          <Badge key={ref} variant="secondary">
            {nameOf(ref)}
          </Badge>
        ))}
        {hit.message ? <span>{hit.message}</span> : null}
        <span className="ml-auto text-muted-foreground text-xs">
          {who(hit.by)} · {when(hit.at)}
        </span>
        {hit.parent ? (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={open}
            aria-label={[action, hit.message, short(hit.versionId)].filter(Boolean).join(' ')}
            onClick={() => {
              if (!open) ask(request);
              setOpen(!open);
            }}
          >
            {action}
          </Button>
        ) : null}
      </div>
      <p className="text-muted-foreground text-xs">
        {hit.matches
          .map(
            (m) =>
              `${m.field in MATCH_FIELDS ? translateUi(MATCH_FIELDS[m.field as keyof typeof MATCH_FIELDS]) : m.field}: ${m.value}`,
          )
          .join(' · ')}
      </p>
      {open && hit.parent ? (
        <CompareVersions {...scope} from={hit.parent} to={hit.versionId} request={request} />
      ) : null}
    </li>
  );
}
