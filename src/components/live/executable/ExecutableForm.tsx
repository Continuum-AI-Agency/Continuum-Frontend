'use client';

// Executable module — a real write prepared from real reads, every variable editable.
//
//   edit     every field the write takes, typed by kind (segmented choices, selects, switches,
//            numbers with their limits and unit, dates, text); what changed against what is there
//            now; what a change trips (a budget raise by its real %, an activation) before any call —
//            the brand's own raise limit is applied by the preview, never guessed here.
//   preview  the Backend runs the write's own preview (or Live's, for writes that have none) and
//            the module comes back with the exact diff and a single-use token.
//   review   a write the audience sees or that spends (campaigns, ad sets, ads, budgets, posts) runs
//            the pre-launch review (F16) first: a red blocks sending until it is fixed or a person
//            leaves an exception note.
//   inbox    the preview goes to the inbox of pending changes (F14) instead of straight to the
//            platform: whoever may decide it approves there, which redeems the same token, and the
//            module comes back with its receipt, and Undo when the platform (or the previous value)
//            allows it — Undo is itself previewed, then sent to the inbox.
//
// The preview and the receipt are the one action flow's (contracts actionFlow.ts, inbox
// ActionPreview.tsx): this form reads its stored preview through liveActionPreviewOfExecutable and
// draws the same changes, spend effect and revert line the inbox card draws.
//
// Used by the executable_form archetype renderer and by Sessions. The module may arrive from a
// canvas query or stand alone, so the newest copy (the route's answer) is the one drawn.

import {
  type ExecutableFormData,
  LIVE_EXECUTE_UNDO_KEY,
  type LiveExecFieldValue,
  type LiveInboxAction,
  type LiveModule,
  liveActionPreviewOfExecutable,
  liveActionReceiptOfExecutable,
} from '@continuum/contracts';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CirclePause,
  Inbox,
  RotateCcw,
  ShieldAlert,
  TriangleAlert,
} from '@/components/icons';
import {
  type ProposalReview,
  prelaunchOfAction,
  useProposeFromExecute,
} from '@/components/live/inbox';
import {
  ActionApprovalNote,
  ActionAudit,
  ActionChanges,
  ActionRevert,
  ActionSpend,
} from '@/components/live/inbox/ActionPreview';
import {
  PrelaunchChecklist,
  type PrelaunchChecklistState,
  prelaunchTargetFromForm,
} from '@/components/live/prelaunch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { useLiveErrorText } from '../errorCopy';
import { useExecutePreview } from './api';
import { type ExecutableCopy, useExecutableCopy, useExecutableLocale } from './copy';
import {
  bornPaused,
  displayValue,
  editedSincePreview,
  type FormValues,
  fieldProblem,
  formDataOf,
  guardrailWarnings,
  hasBlockingProblems,
  initialValues,
  isTargetField,
  localChanges,
  minutesLeft,
} from './model';

const newest = (...modules: (LiveModule | undefined)[]): LiveModule =>
  modules
    .filter((m): m is LiveModule => m !== undefined)
    .reduce((a, b) => (b.seq > a.seq || (b.seq === a.seq && b.updatedAt > a.updatedAt) ? b : a));

export function ExecutableForm({ module }: { module: LiveModule }) {
  const copy = useExecutableCopy();
  const preview = useExecutePreview(module);
  // No account write without the inbox: the preview becomes a proposal a person approves there.
  const propose = useProposeFromExecute(module.brandId);
  const latest = newest(module, preview.data?.module);
  const data = formDataOf(latest);
  if (!data) return null;
  return (
    <ExecutableFormBody
      key={latest.id}
      module={latest}
      data={data}
      copy={copy}
      onPreview={(values) => {
        propose.reset();
        preview.mutate(values);
      }}
      onConfirm={(review) => propose.mutate({ moduleId: latest.id, ...(review ? { review } : {}) })}
      previewing={preview.isPending}
      confirming={propose.isPending}
      proposed={propose.data?.action ?? null}
      error={preview.error ?? propose.error}
      clearError={() => {
        preview.reset();
        propose.reset();
      }}
    />
  );
}

type BodyProps = {
  module: LiveModule;
  data: ExecutableFormData;
  copy: ExecutableCopy;
  onPreview: (values: FormValues) => void;
  /**
   * Sends the previewed write on: to the inbox, in the product. A write that ran the pre-launch
   * review sends it along (what was reviewed and the exception note left for its reds), so the
   * inbox shows the note and keeps Approve off without it.
   */
  onConfirm: (review: ProposalReview | null) => void;
  previewing: boolean;
  confirming: boolean;
  /** The inbox proposal the preview became, once sent. */
  proposed?: LiveInboxAction | null;
  error: unknown;
  clearError: () => void;
};

/** The form proper; pure over its props so render tests drive it without a network. */
export function ExecutableFormBody(props: BodyProps) {
  const {
    module,
    data,
    copy,
    onPreview,
    onConfirm,
    previewing,
    confirming,
    proposed = null,
    error,
    clearError,
  } = props;
  const errorText = useLiveErrorText();
  const [values, setValues] = useState<FormValues>(() => initialValues(data));
  // Blocked from first paint until the pre-launch review answers (when the write has one).
  const [review, setReview] = useState<Pick<PrelaunchChecklistState, 'blocked' | 'exceptionNote'>>({
    blocked: true,
    exceptionNote: null,
  });
  const [editing, setEditing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // The module's fields carry the values a preview was made with: adopt them when it answers.
  const fieldsSignature = JSON.stringify(data.fields.map((f) => [f.key, f.value]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-sync only when the server's values change.
  useEffect(() => {
    setValues(initialValues(data));
    setEditing(false);
  }, [fieldsSignature, data.preview?.token, data.receipt?.at]);

  useEffect(() => {
    if (!data.preview?.expiresAt) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [data.preview?.expiresAt]);

  const changes = useMemo(() => localChanges(data, values, copy), [data, values, copy]);
  const guardrails = useMemo(() => guardrailWarnings(data, values, copy), [data, values, copy]);
  const blocked = hasBlockingProblems(data, values, copy);
  const stale = data.preview ? editedSincePreview(data, values) : false;
  const left = minutesLeft(data.preview?.expiresAt, now);
  const showPreview = Boolean(data.preview) && !editing && !stale;
  const busy = previewing || confirming;
  const reviewTarget = useMemo(
    () => (showPreview ? prelaunchTargetFromForm(module.type, data, values) : null),
    [showPreview, module.type, data, values],
  );
  const sent = proposed !== null && proposed.status === 'proposed';
  // The note the inbox now shows on the proposal: what the Backend kept, not what the form typed.
  const sentNote = proposed ? (prelaunchOfAction(proposed)?.exception?.note ?? null) : null;

  const setValue = (key: string, value: string | null) => {
    clearError();
    setValues((held) => ({ ...held, [key]: value }));
  };

  return (
    <div
      className="flex min-w-0 flex-col gap-3 text-sm"
      data-testid="executable-form"
      data-module-id={module.id}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-foreground leading-snug">{data.summary}</p>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {bornPaused(data) ? (
            <Badge variant="warning" data-testid="executable-paused-badge">
              <CirclePause className="size-3" aria-hidden />
              {copy.pausedBadge}
            </Badge>
          ) : data.writesPlatform ? (
            <Badge variant="warning">{copy.platformBadge}</Badge>
          ) : (
            <Badge variant="muted">{copy.internalBadge}</Badge>
          )}
          {data.preview?.requiresAdmin && showPreview ? (
            <Badge variant="destructive" data-testid="executable-admin-badge">
              <ShieldAlert className="size-3" aria-hidden />
              {copy.adminBadge}
            </Badge>
          ) : null}
        </div>
      </header>

      {data.receipt ? (
        <Receipt
          data={data}
          copy={copy}
          busy={busy}
          onUndo={() => onPreview({ [LIVE_EXECUTE_UNDO_KEY]: 'true' })}
        />
      ) : null}

      <Warnings items={[...(data.warnings ?? []), ...guardrails]} />

      {showPreview && data.preview ? (
        <>
          <PreviewPanel data={data} copy={copy} minutes={left} />
          {reviewTarget ? (
            <PrelaunchChecklist
              brandId={module.brandId}
              target={reviewTarget}
              onStateChange={({ blocked, exceptionNote }) => setReview({ blocked, exceptionNote })}
            />
          ) : null}
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 @md:grid-cols-2">
            {data.fields.map((field) => (
              <FieldControl
                key={field.key}
                field={field}
                value={values[field.key] ?? null}
                copy={copy}
                onChange={(value) => setValue(field.key, value)}
                disabled={busy}
              />
            ))}
          </div>
          <LocalChanges
            changes={changes.filter((c) => !isTargetField(fieldOf(data, c.key)))}
            copy={copy}
          />
          {stale ? (
            <p className="text-muted-foreground text-xs">{copy.editedSincePreview}</p>
          ) : null}
        </>
      )}

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 px-2.5 py-1.5 text-destructive-ink text-xs"
        >
          {errorText(error, copy.failed)}
        </p>
      ) : null}

      <footer className="flex flex-wrap items-center gap-2">
        {showPreview && data.preview && sent && proposed ? (
          <div className="flex flex-col gap-1" role="status" data-testid="executable-sent">
            <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <Inbox className="size-3.5 text-primary" aria-hidden />
              <span>
                <span className="font-medium text-foreground">{copy.sentTitle}</span> ·{' '}
                {copy.sentBody}
              </span>
            </p>
            {sentNote ? (
              <p className="text-muted-foreground text-xs" data-testid="executable-sent-note">
                {copy.sentWithNote} <span className="text-foreground">{sentNote}</span>
              </p>
            ) : null}
            <ActionAudit entries={proposed.audit} />
          </div>
        ) : showPreview && data.preview ? (
          <>
            <Button
              size="sm"
              variant="cta"
              disabled={busy || left === 0 || (reviewTarget !== null && review.blocked)}
              onClick={() =>
                onConfirm(
                  reviewTarget
                    ? { target: reviewTarget, exceptionNote: review.exceptionNote }
                    : null,
                )
              }
              data-testid="executable-confirm"
            >
              {confirming ? (
                <Spinner className="size-3.5" />
              ) : (
                <Inbox className="size-3.5" aria-hidden />
              )}
              {confirming ? copy.confirming : copy.confirm}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(true)}>
              {copy.edit}
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="default"
            disabled={busy || blocked}
            onClick={() => onPreview(values)}
            data-testid="executable-preview"
          >
            {previewing ? (
              <Spinner className="size-3.5" />
            ) : (
              <ArrowRight className="size-3.5" aria-hidden />
            )}
            {previewing ? copy.previewing : data.preview ? copy.previewAgain : copy.preview}
          </Button>
        )}
      </footer>
    </div>
  );
}

const fieldOf = (data: ExecutableFormData, key: string) =>
  data.fields.find((f) => f.key === key) as LiveExecFieldValue;

function Warnings({ items }: { items: string[] }) {
  const unique = [...new Set(items)];
  if (unique.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1" data-testid="executable-warnings">
      {unique.map((warning) => (
        <li key={warning} className="flex items-start gap-1.5 text-warning text-xs">
          <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
          <span>{warning}</span>
        </li>
      ))}
    </ul>
  );
}

function LocalChanges({
  changes,
  copy,
}: {
  changes: { key: string; label: string; from: string; to: string }[];
  copy: ExecutableCopy;
}) {
  if (changes.length === 0) return null;
  return (
    <div
      className="rounded-md border border-border/60 px-2.5 py-2"
      data-testid="executable-local-changes"
    >
      <p className="mb-1 text-muted-foreground text-xs">{copy.yourChanges}</p>
      <ul className="flex flex-col gap-0.5">
        {changes.map((change) => (
          <li key={change.key} className="flex flex-wrap items-baseline gap-1.5 text-xs">
            <span className="text-muted-foreground">{change.label}</span>
            <span className="tabular-nums line-through decoration-muted-foreground/60">
              {change.from}
            </span>
            <ArrowRight className="size-3 self-center text-muted-foreground" aria-hidden />
            <span className="font-medium tabular-nums">{change.to}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PreviewPanel({
  data,
  copy,
  minutes,
}: {
  data: ExecutableFormData;
  copy: ExecutableCopy;
  minutes: number | null;
}) {
  const preview = liveActionPreviewOfExecutable(data);
  if (!preview) return null;
  return (
    <section
      className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 px-3 py-2.5"
      data-testid="executable-preview-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-medium text-xs uppercase tracking-wide text-muted-foreground">
          {copy.previewTitle}
        </h4>
        {minutes !== null ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {minutes === 0 ? copy.expired : copy.expiresIn(minutes)}
          </span>
        ) : null}
      </div>
      <ActionChanges changes={preview.changes} rowTestId="executable-diff-row" />
      <ActionSpend spend={preview.spend} />
      <ActionRevert revert={preview.revert} />
      {preview.requiresAdmin ? (
        <p className="flex items-start gap-1.5 text-destructive-ink text-xs">
          <ShieldAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
          {copy.adminNeeded}
        </p>
      ) : null}
      {preview.writesPlatform ? <ActionApprovalNote /> : null}
    </section>
  );
}

function Receipt({
  data,
  copy,
  busy,
  onUndo,
}: {
  data: ExecutableFormData;
  copy: ExecutableCopy;
  busy: boolean;
  onUndo: () => void;
}) {
  const locale = useExecutableLocale();
  const receipt = liveActionReceiptOfExecutable(data);
  if (!receipt) return null;
  const at = new Date(receipt.at);
  const time = Number.isNaN(at.getTime())
    ? receipt.at
    : at.toLocaleString(locale === 'es' ? 'es-MX' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
  // «Aplicado» only after a confirming re-read (QE-03): a platform write the Backend could not read
  // back says it was sent. A change inside Continuum has no platform to read.
  const confirmed = receipt.verified || !data.writesPlatform;
  return (
    <section
      className={cn(
        'flex flex-col gap-1.5 rounded-md border px-3 py-2.5',
        confirmed ? 'border-success/30' : 'border-warning/40',
      )}
      data-state={confirmed ? 'applied' : 'sent_unconfirmed'}
      data-testid="executable-receipt"
    >
      <div className="flex items-center justify-between gap-2">
        {confirmed ? (
          <h4 className="flex items-center gap-1.5 font-medium text-success-ink text-xs">
            <Check className="size-3.5" aria-hidden />
            {copy.receiptTitle}
          </h4>
        ) : (
          <h4 className="font-medium text-warning text-xs">{copy.unconfirmedTitle}</h4>
        )}
        <span className="text-muted-foreground text-xs">
          {confirmed ? copy.doneAt(time) : copy.sentAt(time)}
        </span>
      </div>
      <p className="text-xs leading-snug">{receipt.summary}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {receipt.platformRef ? (
          <span className="font-mono text-[11px] text-muted-foreground">
            {copy.operation(receipt.platformRef)}
          </span>
        ) : (
          <span />
        )}
        {receipt.revert.status === 'available' ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={onUndo}
            data-testid="executable-undo"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {copy.undo}
          </Button>
        ) : (
          <ActionRevert revert={receipt.revert} />
        )}
      </div>
    </section>
  );
}

const SEGMENTED_MAX = 4;

function FieldControl({
  field,
  value,
  copy,
  onChange,
  disabled,
}: {
  field: LiveExecFieldValue;
  value: string | null;
  copy: ExecutableCopy;
  onChange: (value: string | null) => void;
  disabled: boolean;
}) {
  const id = `exec-${field.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  const problem = fieldProblem(field, value, copy);
  const before = field.current !== undefined ? field.current : null;
  const changed = before !== null && (value ?? '') !== before;
  const wide = field.kind === 'textarea';
  return (
    <div
      className={cn('flex min-w-0 flex-col gap-1', wide && '@md:col-span-2')}
      data-testid="executable-field"
      data-field-key={field.key}
    >
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="truncate text-muted-foreground text-xs">
          {field.label}
          {field.required ? <span className="sr-only"> ({copy.required})</span> : null}
        </label>
        {changed ? (
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {copy.was(displayValue(field, before, copy))}
          </span>
        ) : null}
      </div>
      <Control
        id={id}
        field={field}
        value={value}
        copy={copy}
        onChange={onChange}
        disabled={disabled}
        invalid={problem !== null}
      />
      {problem && !(problem === copy.required && value === null) ? (
        <span className="text-[11px] text-destructive-ink">{problem}</span>
      ) : field.help ? (
        <span className="text-[11px] text-muted-foreground leading-snug">{field.help}</span>
      ) : null}
    </div>
  );
}

function Control({
  id,
  field,
  value,
  copy,
  onChange,
  disabled,
  invalid,
}: {
  id: string;
  field: LiveExecFieldValue;
  value: string | null;
  copy: ExecutableCopy;
  onChange: (value: string | null) => void;
  disabled: boolean;
  invalid: boolean;
}) {
  const options = field.options ?? [];
  if (field.kind === 'toggle') {
    return (
      <div className="flex h-8 items-center gap-2">
        <Switch
          id={id}
          checked={value === 'true'}
          disabled={disabled}
          onCheckedChange={(checked: boolean) => onChange(checked ? 'true' : 'false')}
        />
        <span className="text-xs">{value === 'true' ? copy.on : copy.off}</span>
      </div>
    );
  }
  if (
    options.length > 0 &&
    options.length <= SEGMENTED_MAX &&
    field.kind === 'select' &&
    !isTargetField(field)
  ) {
    return (
      <ToggleGroup
        id={id}
        size="sm"
        variant="outline"
        value={value ?? ''}
        disabled={disabled}
        onValueChange={(next: string) => {
          if (next) onChange(next);
        }}
        className="flex-wrap justify-start"
      >
        {options.map((option) => (
          <ToggleGroupItem key={option.value} value={option.value} className="text-xs">
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );
  }
  if (options.length > 0) {
    return (
      <Select
        value={value ?? ''}
        disabled={disabled}
        onValueChange={(next: string) => onChange(next)}
      >
        <SelectTrigger id={id} size="sm" className="w-full min-w-0" aria-invalid={invalid}>
          <SelectValue placeholder={copy.choose}>
            {value ? (options.find((o) => o.value === value)?.label ?? value) : undefined}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (field.kind === 'textarea') {
    return (
      <Textarea
        id={id}
        rows={3}
        value={value ?? ''}
        disabled={disabled}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value === '' ? null : event.target.value)}
        className="min-h-16 text-sm"
      />
    );
  }
  const numeric = field.kind === 'number' || field.kind === 'currency' || field.kind === 'percent';
  const unit =
    field.kind === 'percent' ? '%' : field.kind === 'currency' ? (field.currency ?? null) : null;
  return (
    <div className="relative">
      <Input
        id={id}
        type={field.kind === 'date' ? 'date' : 'text'}
        inputMode={numeric ? 'decimal' : undefined}
        value={field.kind === 'date' ? (value ?? '').slice(0, 10) : (value ?? '')}
        min={field.kind === 'date' ? undefined : field.min}
        max={field.kind === 'date' ? undefined : field.max}
        disabled={disabled}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value === '' ? null : event.target.value)}
        className={cn('h-8 text-sm', numeric && 'tabular-nums', unit && 'pr-12')}
      />
      {unit ? (
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-muted-foreground text-xs">
          {unit}
        </span>
      ) : null}
    </div>
  );
}
