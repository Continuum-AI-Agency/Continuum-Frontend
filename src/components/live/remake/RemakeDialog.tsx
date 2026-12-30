'use client';

// The cost dialog of the remake gesture. Opening it reads the dropped reference on the Backend
// (polled while it runs), then shows what was read — the structure as the Live archetype renderers
// draw it — and, BEFORE anything runs, the cost in credits beside the balance billing_status holds.
// Confirming is the one press that spends; it sends the credits the person saw so the Backend can
// refuse when the figure moved. The piece arrives as a draft: publishing is the inbox's job.

import type { LiveModule, RemakeModule } from '@continuum/contracts';
import { useEffect, useRef, useState } from 'react';
import { FileClock, ShieldCheck, Spinner, TriangleAlert } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { ArchetypeBody } from '../archetypes/ArchetypeBody';
import { liveErrorText } from '../errorCopy';
import { type RemakeSource, useConfirmRemake, useInspection, useStartInspection } from './api';
import type { RemakeInspectionResponse } from './contract';
import { type RemakeLocale, useRemakeCopy, useRemakeLocale } from './copy';

type Ready = Extract<RemakeInspectionResponse, { status: 'ready' }>;

/** A display-only module: the archetype renderers draw it, nothing stores it on a canvas. */
export function displayModule(
  brandId: string,
  inspectionId: string,
  module: RemakeModule,
): LiveModule {
  const stamp = new Date(0).toISOString();
  return {
    id: `${inspectionId}:${module.type}`,
    brandId,
    canvasId: null,
    type: module.type,
    archetype: module.archetype,
    title: module.title,
    reason: '',
    origin: 'user',
    sessionRef: null,
    params: {},
    spec: { tool: 'content_reference', action: 'inspect', args: {} },
    envelope: module.envelope,
    zone: 'focus',
    size: 'L',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: stamp,
    updatedAt: stamp,
    seq: 0,
  };
}

function Notice({
  tone,
  title,
  children,
  testId,
}: {
  tone: 'info' | 'warning' | 'success';
  title?: string;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-lg border p-3 text-sm',
        tone === 'warning' && 'border-destructive/40 bg-destructive/5',
        tone === 'success' && 'border-success/40 bg-success/5',
        tone === 'info' && 'border-border bg-muted/40',
      )}
      data-testid={testId}
      role={tone === 'warning' ? 'alert' : 'status'}
    >
      {tone === 'warning' ? (
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      ) : null}
      <div className="min-w-0">
        {title ? <p className="font-medium">{title}</p> : null}
        <div className="text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

export function RemakeCost({ ready }: { ready: Ready }) {
  const copy = useRemakeCopy();
  const { cost } = ready;
  return (
    <section
      aria-label={copy.costTitle}
      className="grid gap-1 rounded-lg border bg-muted/30 p-3"
      data-credits={cost.credits ?? ''}
      data-testid="remake-cost"
    >
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {copy.costTitle}
      </h3>
      {cost.credits === null ? (
        <p className="text-sm">{copy.costUnread}</p>
      ) : (
        <p className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums" data-testid="remake-cost-credits">
            {copy.credits(cost.credits)}
          </span>
          {cost.usd !== null ? (
            <span className="text-sm text-muted-foreground tabular-nums">{copy.usd(cost.usd)}</span>
          ) : null}
        </p>
      )}
      <p className="text-sm text-muted-foreground" data-testid="remake-balance">
        {cost.unmetered || !cost.billingLive
          ? copy.balanceUnmetered
          : cost.balance === null
            ? copy.balanceUnknown
            : copy.balance(cost.balance)}
      </p>
      {cost.reason ? <p className="text-sm text-muted-foreground">{cost.reason}</p> : null}
    </section>
  );
}

export function RemakeReadyView({
  brandId,
  ready,
  confirming,
  error,
  onConfirm,
  onCancel,
  forClient = false,
}: {
  brandId: string;
  ready: Ready;
  /** The client's view (or an owner's preview of it): billing is the agency's, so no cost block. */
  forClient?: boolean;
  confirming: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const copy = useRemakeCopy();
  const { cost } = ready;
  return (
    <>
      <div className="grid gap-3" data-engine={ready.engine} data-testid="remake-ready">
        <p className="text-sm">
          <span className="font-medium">{copy.reference(ready.reference.account)}</span>
          <span className="text-muted-foreground"> · {copy.kind[ready.reference.kind]}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          {copy.engine[ready.engine]}. {ready.why}
        </p>
        <div className="grid gap-3">
          {ready.modules.map((module) => (
            <section
              className="rounded-lg border p-3"
              data-testid={`remake-module-${module.type}`}
              key={module.type}
            >
              <h3 className="mb-2 text-sm font-medium">{module.title}</h3>
              <ArchetypeBody module={displayModule(brandId, ready.inspectionId, module)} />
            </section>
          ))}
        </div>
        {forClient ? null : <RemakeCost ready={ready} />}
        {ready.blocked ? (
          <Notice testId="remake-blocked" tone="warning">
            {ready.blocked}
          </Notice>
        ) : null}
        <p
          className="flex items-center gap-2 text-sm text-muted-foreground"
          data-testid="remake-draft-note"
        >
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
          {copy.draftNote}
        </p>
        {error ? (
          <Notice testId="remake-error" tone="warning">
            {error}
          </Notice>
        ) : null}
      </div>
      <DialogFooter>
        <Button onClick={onCancel} type="button" variant="outline">
          {copy.cancel}
        </Button>
        <Button
          data-testid="remake-confirm"
          disabled={!ready.canConfirm || confirming}
          onClick={onConfirm}
          type="button"
        >
          {confirming
            ? copy.confirming
            : cost.credits && cost.spends
              ? copy.confirm(cost.credits)
              : copy.confirmFree}
        </Button>
      </DialogFooter>
    </>
  );
}

export function RemakeDialog({
  brandId,
  source,
  open,
  onOpenChange,
  forClient = false,
}: {
  brandId: string;
  /** The client's view (or an owner's preview of it): the read is drawn without its cost. */
  forClient?: boolean;
  /** What was dropped; changing it (while open) reads the new reference. */
  source: RemakeSource | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useRemakeCopy();
  const locale: RemakeLocale = useRemakeLocale();
  const start = useStartInspection(brandId, locale);
  const [inspectionId, setInspectionId] = useState<string | null>(null);
  const inspection = useInspection(brandId, inspectionId, locale);
  const confirm = useConfirmRemake(brandId, locale);
  const startedFor = useRef<string | null>(null);
  const { mutate: startReading } = start;

  const sourceKey = source ? JSON.stringify(source) : null;
  useEffect(() => {
    if (!open || !source || sourceKey === null) return;
    if (startedFor.current === sourceKey) return;
    startedFor.current = sourceKey;
    setInspectionId(null);
    confirm.reset();
    startReading(source, { onSuccess: (answer) => setInspectionId(answer.inspectionId) });
  }, [open, source, sourceKey, startReading, confirm.reset]);

  useEffect(() => {
    if (!open) startedFor.current = null;
  }, [open]);

  const answer = inspection.data;
  const started = confirm.data;
  const failure = start.error ?? inspection.error;

  let body: React.ReactNode;
  if (started?.status === 'started') {
    body = (
      <>
        <Notice testId="remake-started" title={copy.startedTitle} tone="success">
          {started.message}
        </Notice>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} type="button">
            {copy.close}
          </Button>
        </DialogFooter>
      </>
    );
  } else if (started?.status === 'refused') {
    body = (
      <>
        <Notice testId="remake-refused" title={copy.refusedTitle} tone="warning">
          {started.reason}
        </Notice>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} type="button" variant="outline">
            {copy.close}
          </Button>
        </DialogFooter>
      </>
    );
  } else if (failure || answer?.status === 'failed') {
    const reason =
      answer?.status === 'failed'
        ? answer.reason
        : failure instanceof ApiError && failure.status === 404
          ? copy.expired
          : liveErrorText(failure, locale, copy.requestFailed);
    body = (
      <>
        <Notice testId="remake-failed" title={copy.failedTitle} tone="warning">
          {reason}
        </Notice>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} type="button" variant="outline">
            {copy.tryAgain}
          </Button>
        </DialogFooter>
      </>
    );
  } else if (answer?.status === 'ready') {
    body = (
      <RemakeReadyView
        brandId={brandId}
        forClient={forClient}
        confirming={confirm.isPending}
        error={confirm.error ? liveErrorText(confirm.error, locale, copy.requestFailed) : null}
        onCancel={() => onOpenChange(false)}
        onConfirm={() => {
          const credits = answer.cost.credits ?? 0;
          confirm.mutate({ inspectionId: answer.inspectionId, acknowledgedCredits: credits });
        }}
        ready={answer}
      />
    );
  } else {
    body = (
      <div className="grid gap-2 py-4" data-testid="remake-reading" role="status">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Spinner aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
          {copy.reading}
        </p>
        <p className="text-sm text-muted-foreground">{copy.readingHint}</p>
      </div>
    );
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-2xl" data-testid="remake-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileClock aria-hidden="true" className="size-4" />
            {copy.dialogTitle}
          </DialogTitle>
          <DialogDescription>{copy.dialogDescription}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
