'use client';

// Family "branches" (L06-L08): the template's branches with their heads and how far each is from
// published; make one from a version, switch the History view to one, archive one.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { ChangeList, useBranchChanges } from './changes';
import { RowDetails } from './fold';
import { type ForgeGraphVersion, type HistoryScope, short, useHistoryKeys } from './shared';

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

// What each refusal means and the way past it. The /vcs passthrough sends forge-store's code; the
// Backend's own routes spell some of them differently (template_*), so both name one meaning.
type Way = 'rename' | 'refresh' | null;
const MEANINGS = {
  exists: { key: 'a_branch_with_that_name_already_exi_e193a2a7', way: 'rename' },
  badName: { key: 'a_branch_name_is_1_to_120_character_594265e9', way: 'rename' },
  protectedRef: { key: 'this_branch_is_protected_so_it_can_363c4769', way: null },
  moved: { key: 'someone_changed_this_branch_meanwhi_a80ae4df', way: 'refresh' },
  gone: { key: 'that_version_or_branch_is_gone_refr_5f275a01', way: 'refresh' },
  forbidden: { key: 'only_the_brand_s_editors_can_change_7b2944cf', way: null },
} as const;
const REFUSALS: Record<string, keyof typeof MEANINGS> = {
  BRANCH_EXISTS: 'exists',
  template_variant_exists: 'exists',
  INVALID_BRANCH: 'badName',
  PROTECTED_REF: 'protectedRef',
  template_protected_ref: 'protectedRef',
  REF_CONFLICT: 'moved',
  REF_MOVED: 'moved',
  template_revision_head_conflict: 'moved',
  VERSION_NOT_FOUND: 'gone',
  REF_NOT_FOUND: 'gone',
  FORBIDDEN: 'forbidden',
};

/** The refusal's code: the error's `code` when the client kept it, else a message that is one. */
const codeOf = (error: Error) =>
  (error as Error & { code?: string | null }).code ??
  (/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/.test(error.message) ? error.message : null);

/** A refused write: its code, what it means, and the control that gets past it. */
function Refusal({
  error,
  onRename,
  onRefresh,
}: {
  error: Error;
  onRename: () => void;
  onRefresh: () => void;
}) {
  const translateUi = useUiTranslations('forge');
  const code = codeOf(error);
  const refusal = code ? REFUSALS[code] : undefined;
  const known = refusal ? MEANINGS[refusal] : undefined;
  const way: Way = known ? known.way : 'refresh';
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
      {way === 'rename' ? (
        <Button size="sm" variant="outline" onClick={onRename}>
          {translateUi('pick_another_name_708fafe1')}
        </Button>
      ) : way === 'refresh' ? (
        <Button size="sm" variant="outline" onClick={onRefresh}>
          {translateUi('refresh_0e916101')}
        </Button>
      ) : null}
    </div>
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
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys({ brandId, assetId });
  const branches = useForgeBranches({ brandId, assetId }, ready);
  const [name, setName] = useState('');
  const [from, setFrom] = useState(PUBLISHED);
  const nameInput = useRef<HTMLInputElement>(null);
  const create = useMutation({
    mutationFn: () =>
      writeForgeHistory(brandId, assetId, 'POST', 'branches', { name: name.trim(), from }),
    onSuccess: () => setName(''),
    onSettled: refresh,
  });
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
  const rename = () => {
    create.reset();
    setName('');
    nameInput.current?.focus();
  };
  const viewButton = (next: HistoryView) => (
    <Button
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
            <span className="flex-1">{publishedName}</span>
            <code className="text-xs">{short(publishedHead)}</code>
            {viewButton({ ref: PUBLISHED, name: publishedName, head: publishedHead })}
          </li>
        ) : null}
        {live.map((row) => {
          const head = row.draft as string;
          const mine = reachable(versions, head);
          return (
            <li key={row.branch.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span className="flex-1">{row.branch.name}</span>
              <code className="text-xs">{short(head)}</code>
              {publishedHead ? (
                <span className="text-muted-foreground text-xs">
                  {translateUi('value0_ahead_value1_behind_publishe_ad73a1bf', {
                    value0: count(mine, published),
                    value1: count(published, mine),
                  })}
                </span>
              ) : null}
              {viewButton({ ref: `draft.${row.branch.id}`, name: row.branch.name, head })}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => archive.mutate(row)}
                disabled={archive.isPending}
              >
                {translateUi('archive_66f4804e')}
              </Button>
              <RowDetails label={translateUi('details_45989de4')}>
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
      {archive.error ? (
        <Refusal error={archive.error} onRename={rename} onRefresh={refresh} />
      ) : null}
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
      {create.error ? <Refusal error={create.error} onRename={rename} onRefresh={refresh} /> : null}
    </div>
  );
}
