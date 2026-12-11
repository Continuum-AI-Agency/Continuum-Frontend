'use client';

// Family "fork-pull" (L14, L16, L17, L19): fork a template; on a fork, see what its parent's newest
// version changes, check for updates (fetch), take one in a chosen mode (pull), and set what happens
// when the parent publishes (upstream policy). Every write goes through the Backend's /vcs/* to
// forge-store; a refusal says what it means and offers the way past it.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { ChangeList, changesOf } from './changes';
import { ConflictPicker } from './merge-revert';
import {
  type ForgeChange,
  type ForgeConflict,
  type ForgeResolution,
  type HistoryScope,
  refusalCode,
  short,
  useHistoryKeys,
} from './shared';

/** A fork's standing against its parent (`GET …/upstream`); a template that is no fork is NOT_A_FORK. */
export type ForgeUpstream = {
  parent: string;
  latest: string | null;
  tracked: string | null;
  published: string | null;
  policy: UpstreamPolicy;
  declined: string | null;
  state: 'current' | 'available' | 'declined' | 'pinned';
};
type UpstreamPolicy = 'notify' | 'auto' | 'pinned';
export type PullMode = 'ff-only' | 'merge' | 'rebase';

const PUBLISHED = 'published';
const UPSTREAM = 'upstream.published';
// Tables `as const`, so each key stays a literal the typed messages check.
const MODES = [
  { mode: 'ff-only', key: 'only_if_this_template_has_no_change_b131d417' },
  { mode: 'merge', key: 'merged_with_this_template_s_changes_de36f3e0' },
  { mode: 'rebase', key: 'with_this_template_s_changes_put_on_7a5cc211' },
] as const satisfies ReadonlyArray<{ mode: PullMode; key: string }>;
const POLICIES = [
  { policy: 'notify', key: 'ask_me_c69dfdc6' },
  { policy: 'auto', key: 'take_it_automatically_0ec0f1e1' },
  { policy: 'pinned', key: 'don_t_ask_pin_c54205ed' },
] as const satisfies ReadonlyArray<{ policy: UpstreamPolicy; key: string }>;
const STATES = {
  current: 'up_to_date_with_the_template_it_was_51c2af7a',
  available: 'the_template_you_forked_from_has_a_4aea593f',
  declined: 'you_said_not_now_to_its_newest_vers_43e6433b',
  pinned: 'pinned_its_new_versions_are_not_off_d6f774d7',
} as const satisfies Record<ForgeUpstream['state'], string>;

/** The way past a refused fork, fetch, pull or policy write. */
type Way = 'merge-or-rebase' | 'propose' | 'fetch' | 'refresh';
const MEANINGS = {
  NOT_FAST_FORWARD: { key: 'this_template_has_changes_of_its_ow_f64b4fe1', way: 'merge-or-rebase' },
  MERGE_PREVIEW_STALE: { key: 'this_template_changed_while_you_wer_75be46fa', way: 'refresh' },
  REF_CONFLICT: { key: 'this_template_changed_while_you_wer_75be46fa', way: 'refresh' },
  REF_MOVED: { key: 'this_template_changed_while_you_wer_75be46fa', way: 'refresh' },
  template_revision_head_conflict: {
    key: 'this_template_changed_while_you_wer_75be46fa',
    way: 'refresh',
  },
  PROTECTED_REF: { key: 'published_is_protected_only_the_bra_44570762', way: 'propose' },
  template_protected_ref: { key: 'published_is_protected_only_the_bra_44570762', way: 'propose' },
  TRACKING_REF: { key: 'the_copy_of_the_original_template_m_c00aca51', way: 'fetch' },
  FORBIDDEN: { key: 'you_can_t_do_this_here_it_needs_edi_a583f417', way: 'refresh' },
  template_forbidden: { key: 'you_can_t_do_this_here_it_needs_edi_a583f417', way: 'refresh' },
  NOT_A_FORK: { key: 'this_template_was_not_forked_from_a_11c2bf23', way: 'refresh' },
  REF_NOT_FOUND: { key: 'that_version_or_branch_is_gone_refr_5f275a01', way: 'refresh' },
  VERSION_NOT_FOUND: { key: 'that_version_or_branch_is_gone_refr_5f275a01', way: 'refresh' },
  TEMPLATE_NOT_FOUND: { key: 'that_version_or_branch_is_gone_refr_5f275a01', way: 'refresh' },
} as const satisfies Record<string, { key: string; way: Way }>;
const meaningOf = (code: string | null) =>
  code && code in MEANINGS ? MEANINGS[code as keyof typeof MEANINGS] : undefined;
const UNRESOLVED = new Set(['MERGE_UNRESOLVED', 'MERGE_CONFLICTS']);

/** The template's upstream, shared by the inbox banner and the fork panel (one query, one key). */
export function useUpstream({ brandId, assetId }: HistoryScope, ready: boolean) {
  const { key } = useHistoryKeys({ brandId, assetId });
  return useQuery({
    queryKey: key('upstream'),
    queryFn: () => readForgeHistory<ForgeUpstream>(brandId, assetId, 'upstream'),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
    retry: false,
  });
}

type PendingPull = { previewToken: string; conflicts: ForgeConflict[]; code: string };

/**
 * Taking the parent's published into this one's (`POST …/pull`) in a mode. A merge whose parts
 * conflict waits on a side for each: the preview names them, and the pull goes again with its token.
 * A refusal a person can get past (a protected published) is proposed to the owner instead.
 */
export function usePull(scope: HistoryScope) {
  const { brandId, assetId } = scope;
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys(scope);
  const [pending, setPending] = useState<PendingPull | null>(null);
  const write = <T,>(method: 'POST' | 'PUT', action: string, body: Record<string, unknown>) =>
    writeForgeHistory<T>(brandId, assetId, method, action, body);
  const pull = useMutation({
    mutationFn: async ({
      mode,
      resolutions,
    }: {
      mode: PullMode;
      resolutions?: ForgeResolution[];
    }) => {
      if (resolutions && pending)
        return write('POST', 'pull', { mode, previewToken: pending.previewToken, resolutions });
      try {
        return await write('POST', 'pull', { mode });
      } catch (error) {
        const code = refusalCode(error as Error);
        if (!code || !UNRESOLVED.has(code)) throw error;
        const preview = await write<{ previewToken: string; conflicts: ForgeConflict[] }>(
          'POST',
          'merges/preview',
          { into: PUBLISHED, from: UPSTREAM },
        );
        setPending({ previewToken: preview.previewToken, conflicts: preview.conflicts, code });
        return null;
      }
    },
    onMutate: ({ resolutions }) => {
      if (!resolutions) setPending(null);
    },
    onSuccess: (pulled) => {
      if (pulled) setPending(null);
    },
    onSettled: refresh,
  });
  const propose = useMutation({
    mutationFn: () =>
      write('POST', 'proposals', {
        title: translateUi('take_the_update_from_the_template_t_6f0b48fd'),
        from: UPSTREAM,
        into: PUBLISHED,
      }),
    onSettled: refresh,
  });
  const fetchUpdates = useMutation({
    mutationFn: () => write('POST', 'fetch', {}),
    onSettled: refresh,
  });
  return { pull, propose, fetchUpdates, pending, cancel: () => setPending(null) };
}

/** A write beside the pull (fork, policy) whose refusal shows with the pull's. */
export type OtherWrite = { error: Error | null; reset: () => void };

/** What a pull, fetch, fork or policy write came to: its refusal with a way past it, or the picker. */
export function PullOutcome({
  scope,
  puller,
  others = [],
}: {
  scope: HistoryScope;
  puller: ReturnType<typeof usePull>;
  others?: OtherWrite[];
}) {
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys(scope);
  const { pull, propose, fetchUpdates, pending, cancel } = puller;
  if (pending)
    return (
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {' '}
          <code className="text-xs">{pending.code}</code>{' '}
          {translateUi('the_update_and_this_template_change_e26927fb')}
        </p>
        <ConflictPicker
          conflicts={pending.conflicts}
          busy={pull.isPending}
          onMerge={(resolutions) => pull.mutate({ mode: 'merge', resolutions })}
          onCancel={cancel}
        />
      </div>
    );
  const writes: OtherWrite[] = [
    ...others,
    { error: pull.error, reset: pull.reset },
    { error: propose.error, reset: propose.reset },
    { error: fetchUpdates.error, reset: fetchUpdates.reset },
  ];
  const startOver = () => {
    for (const w of writes) w.reset();
    void refresh();
  };
  return (
    <>
      {writes.map(({ error }) =>
        error ? (
          <Refusal
            key={`${refusalCode(error)}-${error.message}`}
            error={error}
            busy={pull.isPending || propose.isPending || fetchUpdates.isPending}
            onMode={(mode) => pull.mutate({ mode })}
            onPropose={() => propose.mutate()}
            onFetch={() => fetchUpdates.mutate()}
            onRefresh={startOver}
          />
        ) : null,
      )}
      {propose.isSuccess ? (
        <p className="text-sm">{translateUi('proposed_the_brand_s_owner_can_appr_597998da')}</p>
      ) : null}
    </>
  );
}

function Refusal({
  error,
  busy,
  onMode,
  onPropose,
  onFetch,
  onRefresh,
}: {
  error: Error;
  busy: boolean;
  onMode: (mode: PullMode) => void;
  onPropose: () => void;
  onFetch: () => void;
  onRefresh: () => void;
}) {
  const translateUi = useUiTranslations('forge');
  const code = refusalCode(error);
  const known = meaningOf(code);
  const action = (label: string, onClick: () => void) => (
    <Button size="sm" variant="outline" disabled={busy} onClick={onClick}>
      {label}
    </Button>
  );
  const way = known?.way ?? 'refresh';
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-destructive text-sm">
      {/* Spaced so the code reads as its own word in the region's text, not run into its neighbours. */}
      {code ? (
        <>
          {' '}
          <code className="text-xs">{code}</code>{' '}
        </>
      ) : null}
      <span className="flex-1">{known ? translateUi(known.key) : error.message}</span>
      {way === 'merge-or-rebase' ? (
        <>
          {action(translateUi('merge_the_update_in_d5596fd4'), () => onMode('merge'))}
          {action(translateUi('rebase_my_changes_onto_it_9062d81b'), () => onMode('rebase'))}
        </>
      ) : way === 'propose' ? (
        action(translateUi('propose_it_9cf95b48'), onPropose)
      ) : way === 'fetch' ? (
        action(translateUi('check_for_updates_f26f3275'), onFetch)
      ) : (
        action(translateUi('refresh_0e916101'), onRefresh)
      )}
    </div>
  );
}

/** What the parent's newest version changes against where this fork and it last agreed. */
function UpstreamChanges({
  brandId,
  assetId,
  upstream,
}: HistoryScope & { upstream: ForgeUpstream }) {
  const translateUi = useUiTranslations('forge');
  const { key } = useHistoryKeys({ brandId, assetId });
  const to = upstream.tracked;
  const base = useQuery({
    queryKey: key('merge-base', PUBLISHED, UPSTREAM),
    queryFn: () =>
      readForgeHistory<{ base: string | null }>(brandId, assetId, 'merge-base', {
        a: PUBLISHED,
        b: UPSTREAM,
      }),
    enabled: Boolean(to) && upstream.state !== 'current',
    staleTime: FORGE_STALE_MS.active,
  });
  const from = base.data?.base ?? null;
  const diff = useQuery({
    queryKey: key('diff', from ?? '', to ?? ''),
    queryFn: () =>
      readForgeHistory<{ changes?: ForgeChange[] }>(brandId, assetId, 'diff', {
        from: from ?? '',
        to: to ?? '',
      }),
    enabled: Boolean(from && to && from !== to),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const changes = changesOf(diff.data);
  if (!changes.length) return null;
  return (
    <div className="flex flex-col gap-1">
      <h4 className="font-medium text-xs">{translateUi('what_the_update_changes_65eb2f56')}</h4>
      <ChangeList changes={changes} />
    </div>
  );
}

/** Fork any template; on a fork, its standing against the parent and the controls that move it. */
export function ForkPanel({ brandId, assetId, ready }: HistoryScope & { ready: boolean }) {
  const translateUi = useUiTranslations('forge');
  const scope = { brandId, assetId };
  const { refresh } = useHistoryKeys(scope);
  const upstream = useUpstream(scope, ready);
  const puller = usePull(scope);
  const [mode, setMode] = useState<PullMode>('ff-only');
  const [policy, setPolicy] = useState<UpstreamPolicy | null>(null);
  const [title, setTitle] = useState('');
  const setUpstreamPolicy = useMutation({
    mutationFn: (next: UpstreamPolicy) =>
      writeForgeHistory(brandId, assetId, 'PUT', 'upstream', { policy: next }),
    onSuccess: () => setPolicy(null),
    onSettled: refresh,
  });
  const fork = useMutation({
    mutationFn: () =>
      writeForgeHistory<{ id: string; title?: string }>(brandId, assetId, 'POST', 'forks', {
        ...(title.trim() ? { title: title.trim() } : {}),
      }),
    onSuccess: () => setTitle(''),
  });
  const u = upstream.data;
  const chosenPolicy = policy ?? u?.policy ?? 'notify';
  const select = 'rounded-md border bg-background px-2 py-1 text-xs';

  return (
    <section aria-label={translateUi('fork_and_upstream_dc4d856a')} className="flex flex-col gap-2">
      <h3 className="font-medium text-sm">{translateUi('fork_and_upstream_dc4d856a')}</h3>
      {u ? (
        <div className="flex flex-col gap-2 rounded-md border p-3 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs">
              {translateUi('forked_from_7ff4e6c3')}
            </span>
            {u.parent ? <code className="text-xs">{short(u.parent)}</code> : null}
            {/* forge-store answers four states; an older or unknown one says nothing rather than guess. */}
            <span className="flex-1">{STATES[u.state] ? translateUi(STATES[u.state]) : null}</span>
          </p>
          <UpstreamChanges brandId={brandId} assetId={assetId} upstream={u} />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => puller.fetchUpdates.mutate()}
              disabled={puller.fetchUpdates.isPending}
            >
              {translateUi('check_for_updates_f26f3275')}
            </Button>
            <label className="flex items-center gap-1 text-xs">
              {translateUi('take_updates_b9985973')}
              <select
                className={select}
                value={mode}
                onChange={(event) => setMode(event.target.value as PullMode)}
              >
                {MODES.map((m) => (
                  <option key={m.mode} value={m.mode}>
                    {translateUi(m.key)}
                  </option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              onClick={() => puller.pull.mutate({ mode })}
              disabled={puller.pull.isPending || u.state === 'current'}
            >
              {translateUi('take_the_update_now_56de87fa')}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-xs">
              {translateUi('when_it_has_a_new_version_a58bc9e8')}
              <select
                className={select}
                value={chosenPolicy}
                onChange={(event) => setPolicy(event.target.value as UpstreamPolicy)}
              >
                {POLICIES.map((p) => (
                  <option key={p.policy} value={p.policy}>
                    {translateUi(p.key)}
                  </option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setUpstreamPolicy.mutate(chosenPolicy)}
              disabled={setUpstreamPolicy.isPending || chosenPolicy === u.policy}
            >
              {translateUi('save_1509f561')}
            </Button>
          </div>
        </div>
      ) : null}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          fork.mutate();
        }}
      >
        <Input
          inputSize="sm"
          className="w-56"
          aria-label={translateUi('title_for_the_fork_3de8276d')}
          placeholder={translateUi('title_for_the_fork_3de8276d')}
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Button size="sm" type="submit" disabled={fork.isPending}>
          {translateUi('fork_this_template_e81d1875')}
        </Button>
      </form>
      {fork.data ? (
        <p className="text-sm">
          {translateUi('forked_as_value0_4f380efb', {
            value0: fork.data.title ?? short(fork.data.id),
          })}
        </p>
      ) : null}
      <PullOutcome
        scope={scope}
        puller={puller}
        others={[
          { error: setUpstreamPolicy.error, reset: setUpstreamPolicy.reset },
          { error: fork.error, reset: fork.reset },
        ]}
      />
    </section>
  );
}
