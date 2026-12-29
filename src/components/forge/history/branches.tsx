'use client';

// Family "branches" (L06-L08, and L10's merge of a branch): the template's branches with their heads
// and how far each is from published; make one from a version, switch the History view to one,
// archive one, bring published's changes into one, or merge one into published.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { ChangeList, useBranchChanges } from './changes';
import { RowDetails } from './fold';
import { ConflictPicker, type PickerWords } from './merge-revert';
import { Refusal, type RefusalMeaning } from './refusals';
import {
  type ForgeConflict,
  type ForgeGraphVersion,
  type ForgeResolution,
  type HistoryScope,
  rowControl,
  short,
  useHistoryAccess,
  useHistoryKeys,
} from './shared';

/** One branch as forge-store lists it (`GET …/branches`): its record and its two pointers. */
export type ForgeBranchRow = {
  branch: { id: string; name: string; archivedAt: string | null };
  draft: string | null;
  published: string | null;
};

/** What the History view follows: a ref and the version it points at. */
export type HistoryView = { ref: string; name: string; head: string };

const PUBLISHED = 'published';

/** Every version a head reaches through parents and merges: what `git log <ref>` walks. */
export function reachable(versions: ForgeGraphVersion[], head: string | null): Set<string> {
  const byId = new Map(versions.map((v) => [v.id, v]));
  const seen = new Set<string>();
  const queue = head ? [head] : [];
  while (queue.length) {
    const id = queue.pop() as string;
    const v = byId.get(id);
    if (seen.has(id) || !v) continue;
    seen.add(id);
    if (v.parent) queue.push(v.parent);
    if (v.merge) queue.push(v.merge);
  }
  return seen;
}

const count = (from: Set<string>, minus: Set<string>) =>
  [...from].filter((id) => !minus.has(id)).length;

// Who may change branches, said for branches; every other refusal means what refusals.tsx says.
const editorsChange: RefusalMeaning = {
  key: 'only_the_brand_s_editors_can_change_7b2944cf',
  way: 'refresh',
};
const BRANCH_MEANINGS: Record<string, RefusalMeaning> = {
  FORBIDDEN: editorsChange,
  template_forbidden: editorsChange,
};
const BRANCH_WORDS: PickerWords = {
  intro: 'this_branch_and_the_one_you_re_merg_2f11580f',
  ours: 'keep_this_branch_s_07b02f39',
  theirs: 'use_the_incoming_one_19da7a1c',
};

/** A merge of one ref into another, with the names a person knows them by. */
type BranchMerge = { into: string; from: string; fromName: string; intoName: string };
type PendingBranchMerge = { merge: BranchMerge; previewToken: string; conflicts: ForgeConflict[] };

/**
 * L10 on a branch: preview the merge, wait on a side for each part both changed, then merge with the
 * preview's token. A protected target refuses it, and the way past is a proposal of the same merge.
 */
function useBranchMerge(scope: HistoryScope) {
  const { brandId, assetId } = scope;
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys(scope);
  const [pending, setPending] = useState<PendingBranchMerge | null>(null);
  const merge = useMutation({
    mutationFn: async ({ m, resolutions }: { m: BranchMerge; resolutions?: ForgeResolution[] }) => {
      const { into, from } = m;
      if (resolutions && pending)
        return writeForgeHistory(brandId, assetId, 'POST', 'merges', {
          into,
          from,
          previewToken: pending.previewToken,
          resolutions,
        });
      const preview = await writeForgeHistory<{
        previewToken: string;
        conflicts: ForgeConflict[];
      }>(brandId, assetId, 'POST', 'merges/preview', { into, from });
      if (preview.conflicts.length) {
        setPending({ merge: m, previewToken: preview.previewToken, conflicts: preview.conflicts });
        return null;
      }
      return writeForgeHistory(brandId, assetId, 'POST', 'merges', {
        into,
        from,
        previewToken: preview.previewToken,
      });
    },
    // A new merge starts over: the picker and the previous proposal's outcome are the last one's.
    onMutate: ({ resolutions }) => {
      if (resolutions) return;
      setPending(null);
      propose.reset();
    },
    // A preview that stopped on conflicts moved nothing: the picker waits, and nothing is read again.
    onSuccess: (merged) => {
      if (!merged) return;
      setPending(null);
      refresh();
    },
  });
  const propose = useMutation({
    mutationFn: (m: BranchMerge) =>
      writeForgeHistory(brandId, assetId, 'POST', 'proposals', {
        from: m.from,
        into: m.into,
        title: translateUi('merge_value0_into_value1_4c19cf3e', {
          value0: m.fromName,
          value1: m.intoName,
        }),
      }),
    // The proposal takes the merge's place, the picker it waited on included.
    onSuccess: () => {
      setPending(null);
      merge.reset();
    },
    onSettled: refresh,
  });
  return { merge, propose, pending, cancel: () => setPending(null) };
}

/** What a branch merge came to: the picker it waits on, its refusal with the way past, or the result. */
function BranchMergeOutcome({
  scope,
  merger,
}: {
  scope: HistoryScope;
  merger: ReturnType<typeof useBranchMerge>;
}) {
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys(scope);
  const { merge, propose, pending, cancel } = merger;
  const asked = merge.variables?.m;
  const again = () => asked && merge.mutate({ m: asked });
  const startOver = () => {
    cancel();
    merge.reset();
    propose.reset();
    refresh();
  };
  // A merge with the picker's choices that is refused leaves the picker open, its choices kept, with
  // the refusal under it: Retry sends the same choices again.
  return (
    <>
      {pending ? (
        <ConflictPicker
          conflicts={pending.conflicts}
          busy={merge.isPending}
          words={BRANCH_WORDS}
          onMerge={(resolutions) => merge.mutate({ m: pending.merge, resolutions })}
          onCancel={cancel}
        />
      ) : null}
      {merge.error && asked ? (
        <Refusal
          error={merge.error}
          meanings={BRANCH_MEANINGS}
          busy={merge.isPending || propose.isPending}
          onRefresh={startOver}
          onRetry={() => merge.variables && merge.mutate(merge.variables)}
          onPreview={again}
          onPropose={() => propose.mutate(asked)}
        />
      ) : null}
      {propose.error ? (
        <Refusal
          error={propose.error}
          meanings={BRANCH_MEANINGS}
          busy={propose.isPending}
          onRefresh={startOver}
          onRetry={() => propose.variables && propose.mutate(propose.variables)}
        />
      ) : null}
      {propose.isSuccess ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('proposed_the_brand_s_owner_can_appr_597998da')}
        </p>
      ) : merge.data && asked ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('merged_value0_into_value1_a697c911', {
            value0: asked.fromName,
            value1: asked.intoName,
          })}
        </p>
      ) : null}
    </>
  );
}

/** The template's branches; Branches and Proposals share the one read. */
export function useForgeBranches(scope: HistoryScope, ready: boolean) {
  const { key } = useHistoryKeys(scope);
  return useQuery({
    queryKey: key('branches'),
    queryFn: () =>
      readForgeHistory<{ branches: ForgeBranchRow[] }>(scope.brandId, scope.assetId, 'branches'),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
}

/**
 * What a branch changed since it last met published: the change it would bring in, by layer. Read
 * when its row is opened (a merge base and a compare per branch is too much to send on open).
 */
export function BranchChanges({
  scope,
  versions,
  branchRef,
  head,
}: {
  scope: HistoryScope;
  versions: ForgeGraphVersion[];
  branchRef: string;
  head: string;
}) {
  const changes = useBranchChanges(scope, versions, branchRef, head);
  return changes.length ? (
    <div className="basis-full">
      <ChangeList changes={changes} />
    </div>
  ) : null;
}

/** The branches, the form that makes one, and the switch the version list follows. */
export function BranchList({
  brandId,
  assetId,
  ready,
  versions,
  view,
  onView,
}: HistoryScope & {
  ready: boolean;
  versions: ForgeGraphVersion[];
  view: HistoryView | null;
  onView: (view: HistoryView | null) => void;
}) {
  const { canEdit } = useHistoryAccess();
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys({ brandId, assetId });
  const branches = useForgeBranches({ brandId, assetId }, ready);
  const [name, setName] = useState('');
  const [from, setFrom] = useState(PUBLISHED);
  const nameInput = useRef<HTMLInputElement>(null);
  // Each row's controls are named after the row: its id here, its branch's id after.
  const rowId = useId();
  const control = (rowKey: string, what: string) =>
    rowControl(`${rowId}-${rowKey}-${what}`, `${rowId}-${rowKey}-name`);
  const create = useMutation({
    mutationFn: () =>
      writeForgeHistory(brandId, assetId, 'POST', 'branches', { name: name.trim(), from }),
    onSuccess: () => setName(''),
    onSettled: refresh,
  });
  const merger = useBranchMerge({ brandId, assetId });
  const archive = useMutation({
    mutationFn: (row: ForgeBranchRow) =>
      writeForgeHistory(brandId, assetId, 'PUT', 'branches', { id: row.branch.id, archived: true }),
    onSuccess: (_answer, row) => {
      if (view?.ref === `draft.${row.branch.id}`) onView(null);
    },
    onSettled: refresh,
  });

  const publishedName = translateUi('published_2ef42ec2');
  const publishedHead = versions.find((v) => v.refs.includes(PUBLISHED))?.id ?? null;
  const published = reachable(versions, publishedHead);
  const live = (branches.data?.branches ?? []).filter((row) => !row.branch.archivedAt && row.draft);
  // The view follows its ref, not the version it was opened on: a merge, an undo or anyone else's
  // write moves the ref, and the versions shown move with it once the graph holds the new head.
  const viewedHead =
    view?.ref === PUBLISHED
      ? publishedHead
      : (live.find((row) => `draft.${row.branch.id}` === view?.ref)?.draft ?? null);
  const headKnown = versions.some((v) => v.id === viewedHead);
  useEffect(() => {
    if (view && viewedHead && headKnown && viewedHead !== view.head)
      onView({ ...view, head: viewedHead });
  }, [view, viewedHead, headKnown, onView]);
  const rename = () => {
    create.reset();
    setName('');
    nameInput.current?.focus();
  };
  const viewButton = (next: HistoryView, rowKey: string) => (
    <Button
      {...control(rowKey, 'view')}
      size="sm"
      variant={view?.ref === next.ref ? 'secondary' : 'ghost'}
      aria-pressed={view?.ref === next.ref}
      onClick={() => onView(view?.ref === next.ref ? null : next)}
    >
      {translateUi('view_dcc839a4')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs">
        {view
          ? translateUi('showing_versions_on_value0_49b06201', { value0: view.name })
          : translateUi('showing_versions_on_every_branch_457ceb2e')}
      </p>
      <ul className="flex flex-col divide-y rounded-md border">
        {publishedHead ? (
          <li className="flex items-center gap-2 px-3 py-2 text-sm">
            <span id={`${rowId}-${PUBLISHED}-name`} className="flex-1">
              {publishedName}
            </span>
            <code className="text-xs">{short(publishedHead)}</code>
            {viewButton({ ref: PUBLISHED, name: publishedName, head: publishedHead }, PUBLISHED)}
          </li>
        ) : null}
        {live.map((row) => {
          const head = row.draft as string;
          const mine = reachable(versions, head);
          return (
            <li key={row.branch.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span id={`${rowId}-${row.branch.id}-name`} className="flex-1">
                {row.branch.name}
              </span>
              <code className="text-xs">{short(head)}</code>
              {publishedHead ? (
                <span className="text-muted-foreground text-xs">
                  {translateUi('value0_ahead_value1_behind_publishe_ad73a1bf', {
                    value0: count(mine, published),
                    value1: count(published, mine),
                  })}
                </span>
              ) : null}
              {viewButton(
                { ref: `draft.${row.branch.id}`, name: row.branch.name, head },
                row.branch.id,
              )}
              {canEdit && publishedHead ? (
                <>
                  <Button
                    {...control(row.branch.id, 'update')}
                    size="sm"
                    variant="ghost"
                    disabled={merger.merge.isPending}
                    onClick={() =>
                      merger.merge.mutate({
                        m: {
                          into: `draft.${row.branch.id}`,
                          from: PUBLISHED,
                          fromName: publishedName,
                          intoName: row.branch.name,
                        },
                      })
                    }
                  >
                    {translateUi('update_from_published_d3d9cdbb')}
                  </Button>
                  <Button
                    {...control(row.branch.id, 'merge')}
                    size="sm"
                    variant="ghost"
                    disabled={merger.merge.isPending}
                    onClick={() =>
                      merger.merge.mutate({
                        m: {
                          into: PUBLISHED,
                          from: `draft.${row.branch.id}`,
                          fromName: row.branch.name,
                          intoName: publishedName,
                        },
                      })
                    }
                  >
                    {translateUi('merge_into_published_eb595a46')}
                  </Button>
                </>
              ) : null}
              {canEdit && (
                <Button
                  {...control(row.branch.id, 'archive')}
                  size="sm"
                  variant="ghost"
                  onClick={() => archive.mutate(row)}
                  disabled={archive.isPending}
                >
                  {translateUi('archive_66f4804e')}
                </Button>
              )}
              <RowDetails
                label={translateUi('details_45989de4')}
                nameId={`${rowId}-${row.branch.id}-name`}
              >
                <BranchChanges
                  scope={{ brandId, assetId }}
                  versions={versions}
                  branchRef={`draft.${row.branch.id}`}
                  head={head}
                />
              </RowDetails>
            </li>
          );
        })}
      </ul>
      {branches.error ? (
        <Refusal error={branches.error} request={null} onRefresh={() => branches.refetch()} />
      ) : null}
      <BranchMergeOutcome scope={{ brandId, assetId }} merger={merger} />
      {archive.error ? (
        <Refusal
          error={archive.error}
          meanings={BRANCH_MEANINGS}
          busy={archive.isPending}
          onRefresh={() => {
            archive.reset();
            refresh();
          }}
          onRetry={() => archive.variables && archive.mutate(archive.variables)}
        />
      ) : null}
      {canEdit && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate();
          }}
        >
          <Input
            ref={nameInput}
            inputSize="sm"
            className="w-48"
            aria-label={translateUi('new_branch_name_514cee61')}
            placeholder={translateUi('new_branch_name_514cee61')}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <label className="flex items-center gap-1 text-xs">
            {translateUi('from_21819769')}
            <select
              className="rounded-md border bg-background px-2 py-1 text-xs"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            >
              <option value={PUBLISHED}>{publishedName}</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {short(v.id)}
                </option>
              ))}
            </select>
          </label>
          <Button size="sm" type="submit" disabled={!name.trim() || create.isPending}>
            {translateUi('create_branch_f102a103')}
          </Button>
        </form>
      )}
      {create.error ? (
        <Refusal
          error={create.error}
          meanings={BRANCH_MEANINGS}
          busy={create.isPending}
          retypeLabel="pick_another_name_708fafe1"
          onRetype={rename}
          onRefresh={() => {
            create.reset();
            refresh();
          }}
          onRetry={() => create.mutate()}
        />
      ) : null}
    </div>
  );
}
