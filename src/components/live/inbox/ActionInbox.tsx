'use client';

// F14 Bandeja de cambios pendientes — every proposed change to the brand's accounts, wherever it
// came from (a chat, the Optimizer, a Watchman, an organic draft ready to publish, a Live form),
// grouped by origin. One by one or in bulk: approve, or reject with an optional note that goes back
// to the agent. Bulk approval runs each change on its own and says which ones failed. A role that
// cannot approve reads the same inbox with no controls. F15 Recibos — every decided change with its
// before and after, who decided it and when, the Session it came from, and Revert.
//
// Reading, a failed read and an empty tab are the shared Live states (states/): one look for the
// same situation everywhere in Live.

import type { LiveActionOutcome, LiveActionsView, LiveSessionRef } from '@continuum/contracts';
import { InboxIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api/errors';
import { useLiveErrorText } from '../errorCopy';
import { LiveEmpty, LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import { ActionCard, prelaunchTargetOfAction } from './ActionCard';
import {
  useApproveAction,
  useBulkDecide,
  useInboxList,
  useRejectAction,
  useRevertAction,
} from './api';
import { useInboxCopy } from './copy';
import { canDecide, groupByOrigin } from './format';
import { ReceiptCard } from './ReceiptCard';

export type ActionInboxProps = {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: LiveActionsView;
  /** The signed-in person, so a receipt says "you" for their own decisions. */
  currentUserId?: string;
  /** Opens the Session a receipt came from (Live's Sessions tab). */
  onOpenSession?: (sessionRef: LiveSessionRef) => void;
};

const isNotEnabled = (error: unknown) => error instanceof ApiError && error.status === 403;

/** Reading a tab: the shape of two cards, and the line that says what is being read. */
function InboxLoading({ label }: { label: string }) {
  return (
    <LiveLoading className="py-4" data-testid="inbox-loading" label={label} line={label}>
      <LiveShimmer className="h-20" />
      <LiveShimmer className="h-20" />
    </LiveLoading>
  );
}

/** A tab that could not be read: why, and a retry unless Live is not on for the brand. */
function InboxError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const copy = useInboxCopy();
  const off = isNotEnabled(error);
  return (
    <LiveError
      data-testid="inbox-error"
      reason={off ? copy.notEnabled : copy.failed}
      {...(off ? {} : { onRetry, retryLabel: copy.retry })}
    />
  );
}

type Busy = { id: string; kind: 'approve' | 'reject' } | null;

function PendingTab({ brandId, open }: { brandId: string; open: boolean }) {
  const copy = useInboxCopy();
  const errorText = useLiveErrorText();
  const list = useInboxList(brandId, 'pending', open);
  const approve = useApproveAction(brandId);
  const reject = useRejectAction(brandId);
  const bulk = useBulkDecide(brandId);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<Busy>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [bulkResults, setBulkResults] = useState<LiveActionOutcome[] | null>(null);
  // Rejecting in bulk asks for the same optional note a single rejection does.
  const [bulkRejecting, setBulkRejecting] = useState(false);
  const [bulkNote, setBulkNote] = useState('');

  const data = list.data;
  const groups = useMemo(() => groupByOrigin(data?.actions ?? []), [data]);
  // In bulk: only what needs no pre-launch review (a post about to publish is approved on its own).
  const decidable = useMemo(
    () =>
      data
        ? data.actions
            .filter((a) => canDecide(a, data.access) && prelaunchTargetOfAction(a) === null)
            .map((a) => a.id)
        : [],
    [data],
  );

  if (list.isLoading) return <InboxLoading label={copy.loading} />;
  if (list.error) return <InboxError error={list.error} onRetry={() => void list.refetch()} />;
  if (!data) return null;

  const record = (outcome: LiveActionOutcome) =>
    setProblems((held) => {
      const next = { ...held };
      if (outcome.ok) delete next[outcome.id];
      else next[outcome.id] = outcome.error ?? outcome.code ?? copy.failed;
      return next;
    });
  const decideOne = async (id: string, kind: 'approve' | 'reject', note?: string) => {
    setBusy({ id, kind });
    try {
      const result =
        kind === 'approve'
          ? await approve.mutateAsync({ id, ...(note ? { note } : {}) })
          : await reject.mutateAsync({ id, ...(note ? { note } : {}) });
      record(result.outcome);
    } catch (error) {
      setProblems((held) => ({
        ...held,
        [id]: errorText(error, copy.failed),
      }));
    } finally {
      setBusy(null);
    }
  };
  const decideSelected = async (decision: 'approve' | 'reject', note?: string) => {
    const ids = [...selected].filter((id) => decidable.includes(id));
    if (ids.length === 0) return;
    const result = await bulk.mutateAsync({ ids, decision, ...(note ? { note } : {}) });
    for (const outcome of result.results) record(outcome);
    setBulkResults(result.results);
    setSelected(new Set());
    setBulkRejecting(false);
    setBulkNote('');
  };
  const titleOf = (id: string) => data.actions.find((a) => a.id === id)?.title ?? id;
  const failures = bulkResults?.filter((r) => !r.ok) ?? [];

  return (
    <div className="space-y-4">
      {!data.access.canApprove ? (
        <p
          className="rounded-md border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
          data-testid="inbox-read-only"
        >
          {copy.readOnly}
        </p>
      ) : null}

      {decidable.length > 0 ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 px-2.5 py-1.5"
          data-testid="inbox-bulk-bar"
        >
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              setSelected(selected.size === decidable.length ? new Set() : new Set(decidable))
            }
            data-testid="inbox-select-all"
          >
            {selected.size === decidable.length ? copy.clearSelection : copy.selectAll}
          </Button>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={selected.size === 0 || bulk.isPending}
              onClick={() => setBulkRejecting(true)}
              data-testid="inbox-bulk-reject"
            >
              {copy.rejectSelected(selected.size)}
            </Button>
            <Button
              size="sm"
              disabled={selected.size === 0 || bulk.isPending}
              onClick={() => decideSelected('approve')}
              data-testid="inbox-bulk-approve"
            >
              {bulk.isPending ? copy.approving : copy.approveSelected(selected.size)}
            </Button>
          </div>
        </div>
      ) : null}

      {bulkRejecting && selected.size > 0 ? (
        <div className="space-y-2" data-testid="inbox-bulk-reject-form">
          <Textarea
            value={bulkNote}
            onChange={(event) => setBulkNote(event.target.value)}
            placeholder={copy.rejectNotePlaceholder}
            maxLength={1000}
            rows={2}
            data-testid="inbox-bulk-reject-note"
          />
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setBulkRejecting(false)}>
              {copy.cancel}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={bulk.isPending}
              onClick={() => void decideSelected('reject', bulkNote.trim() || undefined)}
              data-testid="inbox-bulk-reject-confirm"
            >
              {copy.rejectConfirm}
            </Button>
          </div>
        </div>
      ) : null}

      {bulkResults ? (
        <div className="space-y-1 text-xs" role="status" data-testid="inbox-bulk-results">
          <p className={failures.length > 0 ? 'text-destructive' : 'text-muted-foreground'}>
            {copy.bulkSummary(bulkResults.length - failures.length, failures.length)}
          </p>
          {failures.length > 0 ? (
            <ul className="list-disc space-y-0.5 pl-5 text-destructive">
              {failures.map((f) => (
                <li key={f.id} data-testid="inbox-bulk-failure">
                  {titleOf(f.id)}: {f.error ?? f.code}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {groups.length === 0 ? (
        <LiveEmpty data-testid="inbox-empty" icon={<InboxIcon />} message={copy.emptyPending} />
      ) : null}

      {groups.map((group) => (
        <section
          key={group.origin}
          className="space-y-2"
          data-testid="inbox-group"
          data-origin={group.origin}
        >
          <header className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.origin[group.origin]}{' '}
              <span className="tabular-nums text-foreground/70">{group.actions.length}</span>
            </h3>
            <span className="truncate text-xs text-muted-foreground">
              {copy.originHint[group.origin]}
            </span>
          </header>
          <ul className="space-y-2">
            {group.actions.map((action) => (
              <ActionCard
                key={action.id}
                action={action}
                access={data.access}
                selected={selected.has(action.id)}
                onSelect={(on) =>
                  setSelected((held) => {
                    const next = new Set(held);
                    if (on) next.add(action.id);
                    else next.delete(action.id);
                    return next;
                  })
                }
                onApprove={(note) => decideOne(action.id, 'approve', note)}
                onReject={(note) => decideOne(action.id, 'reject', note)}
                busy={busy?.id === action.id ? busy.kind : null}
                problem={problems[action.id] ?? null}
              />
            ))}
          </ul>
        </section>
      ))}

      {data.sources.some((s) => s.status !== 'ok') ? (
        <ul
          className="space-y-0.5 border-t border-border/60 pt-2 text-[11px] text-muted-foreground"
          data-testid="inbox-sources"
        >
          {data.sources
            .filter((s) => s.status !== 'ok')
            .map((s) => (
              <li key={s.origin} data-testid="inbox-source" data-status={s.status}>
                <span className="font-medium">{copy.origin[s.origin]}</span> ·{' '}
                {s.status === 'empty' ? copy.sourceEmpty : copy.sourceUnavailable}
                {s.reason ? ` — ${s.reason}` : ''}
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}

function ReceiptsTab({
  brandId,
  open,
  currentUserId,
  onOpenSession,
  onReverted,
}: {
  brandId: string;
  open: boolean;
  currentUserId?: string;
  onOpenSession?: (sessionRef: LiveSessionRef) => void;
  onReverted: () => void;
}) {
  const copy = useInboxCopy();
  const errorText = useLiveErrorText();
  const list = useInboxList(brandId, 'history', open);
  const revert = useRevertAction(brandId);
  const [reverting, setReverting] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (list.isLoading) return <InboxLoading label={copy.loading} />;
  if (list.error) return <InboxError error={list.error} onRetry={() => void list.refetch()} />;
  const data = list.data;
  if (!data || data.actions.length === 0)
    return (
      <LiveEmpty
        data-testid="inbox-receipts-empty"
        icon={<InboxIcon />}
        message={copy.emptyReceipts}
      />
    );

  return (
    <div className="space-y-2">
      {problem ? (
        <p className="text-xs text-destructive" role="alert">
          {problem}
        </p>
      ) : null}
      <ul className="space-y-2">
        {data.actions.map((action) => (
          <ReceiptCard
            key={action.id}
            action={action}
            access={data.access}
            {...(currentUserId ? { currentUserId } : {})}
            {...(onOpenSession ? { onOpenSession } : {})}
            reverting={reverting === action.id}
            onRevert={async () => {
              setReverting(action.id);
              setProblem(null);
              try {
                await revert.mutateAsync(action.id);
                onReverted();
              } catch (error) {
                setProblem(errorText(error, copy.failed));
              } finally {
                setReverting(null);
              }
            }}
          />
        ))}
      </ul>
    </div>
  );
}

export function ActionInbox({
  brandId,
  open,
  onOpenChange,
  initialTab = 'pending',
  currentUserId,
  onOpenSession,
}: ActionInboxProps) {
  const copy = useInboxCopy();
  const [tab, setTab] = useState<LiveActionsView>(initialTab);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 data-[side=right]:sm:max-w-xl"
        data-testid="inbox-sheet"
      >
        <SheetHeader className="border-b border-border/60">
          <SheetTitle className="flex items-center gap-2">
            <InboxIcon className="size-4" aria-hidden="true" />
            {copy.title}
          </SheetTitle>
          <SheetDescription>{copy.description}</SheetDescription>
        </SheetHeader>
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as LiveActionsView)}
          className="min-h-0 flex-1 gap-0"
        >
          <div className="px-4 pt-3">
            <TabsList variant="line">
              <TabsTrigger value="pending" data-testid="inbox-tab-pending">
                {copy.tabPending}
              </TabsTrigger>
              <TabsTrigger value="history" data-testid="inbox-tab-receipts">
                {copy.tabReceipts}
              </TabsTrigger>
            </TabsList>
          </div>
          {notice ? (
            <p
              className="mx-4 mt-3 text-xs text-muted-foreground"
              role="status"
              data-testid="inbox-notice"
            >
              <Badge variant="violet" className="mr-1.5">
                {copy.revert}
              </Badge>
              {notice}
            </p>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            <TabsContent value="pending">
              <PendingTab brandId={brandId} open={open && tab === 'pending'} />
            </TabsContent>
            <TabsContent value="history">
              <ReceiptsTab
                brandId={brandId}
                open={open && tab === 'history'}
                {...(currentUserId ? { currentUserId } : {})}
                {...(onOpenSession ? { onOpenSession } : {})}
                onReverted={() => {
                  setNotice(copy.revertFiled);
                  setTab('pending');
                }}
              />
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
