'use client';
import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import { useLocale, useTranslations } from 'next-intl';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

// The button a platform card hands a person, and the approval it opens (frontend.html §7,
// feature 09). Opening it asks the platform first — a dry run through /apply/actions, Google's
// validate_only — so the person reads Google's verdict before anything is written; confirming
// sends the same action for real. A TikTok write shows the button disabled and says why: the
// service has no TikTok connection to write through. So does a Google write whose portfolio has
// writes to Google switched off: the service would refuse it (apply_disabled).
//
// A live write that lands can be undone the same way (optimizer-apply-action-revert): the dialog
// switches to the undo, asks Google to check it first, and writes the recorded before back only
// on confirm. The Undo stays on the card after the dialog closes.

import type { ActionRevertResponse } from '@continuum/contracts';
import { useEffect, useRef, useState } from 'react';
import { Spinner, TriangleAlert } from '@/components/icons';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  type ApplyActionsResponse,
  useApplyOptimizerActions,
  useRevertOptimizerAction,
} from '../../useOptimizerData';
import {
  type CardActionVerdict,
  type CardWrite,
  cardActionChange,
  cardActionLabel,
  cardActionTitle,
  cardActionUnavailableNote,
  previewVerdict,
  resultVerdict,
  undoAuditIdOf,
  undoPreviewVerdict,
  undoRestoresText,
  undoResultVerdict,
} from './platformCardActionModel';

type Phase = 'checking' | 'checked' | 'applying' | 'done';
type Mode = 'apply' | 'undo';

type UndoState = {
  phase: Phase;
  preview: CardActionVerdict | null;
  canConfirm: boolean;
  result: CardActionVerdict | null;
  restores: string | null;
};

const UNDO_START: UndoState = {
  phase: 'checking',
  preview: null,
  canConfirm: false,
  result: null,
  restores: null,
};

const TONE_CLASS: Record<CardActionVerdict['tone'], string> = {
  ok: 'border-success/40 bg-success/10 text-success',
  refused: 'border-warning/40 bg-warning/10 text-warning',
  failed: 'border-destructive/40 bg-destructive/10 text-destructive',
};

function unreachable(uiTranslate?: ScaleCopy): CardActionVerdict {
  return {
    tone: 'failed',
    text: uiTranslate
      ? uiTranslate('moveUnreachable')
      : 'We could not reach the optimizer. Nothing was written.',
  };
}

function Pending({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 text-muted-foreground text-sm" role="status">
      <Spinner className="size-4 animate-spin motion-reduce:animate-none" />
      {children}
    </p>
  );
}

function Verdict({ verdict, testId }: { verdict: CardActionVerdict; testId: string }) {
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-md border px-3 py-2 text-xs',
        TONE_CLASS[verdict.tone],
      )}
      data-testid={testId}
      data-tone={verdict.tone}
    >
      {verdict.tone === 'ok' ? null : <TriangleAlert className="mt-0.5 size-4 shrink-0" />}
      <span>{verdict.text}</span>
    </p>
  );
}

/** The control a card cannot run: its button, disabled, and the one line that says why. */
export function UnavailableAction({
  write,
  availability,
}: {
  write: CardWrite;
  availability: 'tiktok_not_connected' | 'apply_disabled';
}) {
  const uiText = useTranslations('scale');
  return (
    <div
      className="space-y-1"
      data-reason={availability}
      data-testid="platform-card-action-unavailable"
    >
      <Button disabled size="sm" type="button" variant="secondary">
        {cardActionLabel(write, uiText)}
      </Button>
      <p className="text-muted-foreground text-xs">
        {cardActionUnavailableNote(availability, write, uiText)}
      </p>
    </div>
  );
}

export type PlatformCardActionControlProps = {
  portfolioId: string;
  write: CardWrite;
  recommendationId?: string | null;
  /** The card's currency, for a target CPA (the action carries micros, not a currency). */
  currency: string | null;
  /** Open on mount, for a card that chooses what to apply before the approval (chosen
   *  negatives); the control then shows no button of its own. */
  startOpen?: boolean;
  /** Called when the dialog closes. */
  onClose?: () => void;
};

export function PlatformCardActionControl({
  portfolioId,
  write,
  recommendationId,
  currency,
  startOpen = false,
  onClose,
}: PlatformCardActionControlProps) {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  const apply = useApplyOptimizerActions();
  const revert = useRevertOptimizerAction();
  const [mode, setMode] = useState<Mode>('apply');
  const [undoAuditId, setUndoAuditId] = useState<string | null>(null);
  const [undo, setUndo] = useState<UndoState>(UNDO_START);
  const [open, setOpenState] = useState(startOpen);
  const [phase, setPhase] = useState<Phase>('checking');
  const [preview, setPreview] = useState<CardActionVerdict | null>(null);
  const [canConfirm, setCanConfirm] = useState(false);
  const [result, setResult] = useState<CardActionVerdict | null>(null);

  const send = (dryRun: boolean): Promise<ApplyActionsResponse | null> =>
    apply.mutateAsync({
      portfolio_id: portfolioId,
      actions: [write],
      dryRun,
      ...(recommendationId ? { recommendation_id: recommendationId } : {}),
    });

  const check = async () => {
    setMode('apply');
    setPhase('checking');
    setPreview(null);
    setResult(null);
    setCanConfirm(false);
    try {
      const response = await send(true);
      setPreview(previewVerdict(response, currency, uiText, uiLocale, write.ref.platform));
      setCanConfirm(response?.results[0]?.status === 'would_apply');
    } catch {
      setPreview(unreachable(uiText));
    }
    setPhase('checked');
  };

  const confirm = async () => {
    setPhase('applying');
    try {
      const response = await send(false);
      setResult(resultVerdict(response, currency, uiText, uiLocale));
      setUndoAuditId(undoAuditIdOf(response));
    } catch {
      setResult(unreachable(uiText));
    }
    setPhase('done');
  };

  const sendUndo = (auditId: string, dryRun: boolean): Promise<ActionRevertResponse | null> =>
    revert.mutateAsync({ portfolio_id: portfolioId, audit_id: auditId, dryRun });

  const checkUndo = async () => {
    if (undoAuditId == null) return;
    setMode('undo');
    setUndo(UNDO_START);
    try {
      const response = await sendUndo(undoAuditId, true);
      setUndo({
        ...UNDO_START,
        phase: 'checked',
        preview: undoPreviewVerdict(response, uiText),
        canConfirm: response?.result.status === 'would_revert',
        restores: response
          ? undoRestoresText(
              response.result.restores,
              response.result.kind,
              currency,
              uiText,
              uiLocale,
            )
          : null,
      });
    } catch {
      setUndo({ ...UNDO_START, phase: 'checked', preview: unreachable(uiText) });
    }
  };

  const confirmUndo = async () => {
    if (undoAuditId == null) return;
    setUndo((state) => ({ ...state, phase: 'applying' }));
    let verdict: CardActionVerdict;
    try {
      const response = await sendUndo(undoAuditId, false);
      verdict = undoResultVerdict(response, uiText);
      if (response?.result.status === 'reverted') setUndoAuditId(null);
    } catch {
      verdict = unreachable(uiText);
    }
    setUndo((state) => ({ ...state, phase: 'done', result: verdict }));
  };

  const openUndo = () => {
    setOpenState(true);
    void checkUndo();
  };

  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (next) void check();
    else onClose?.();
  };

  // A dialog that opens on mount never passes through setOpen, so it asks the platform here.
  const checkedOnMount = useRef(false);
  useEffect(() => {
    if (!startOpen || checkedOnMount.current) return;
    checkedOnMount.current = true;
    void check();
  });

  const change = cardActionChange(write, currency, uiText, uiLocale);
  const undoing = mode === 'undo';

  return (
    <>
      <AlertDialog onOpenChange={setOpen} open={open}>
        {startOpen ? null : (
          <AlertDialogTrigger
            render={
              <Button
                data-testid="platform-card-action"
                size="sm"
                type="button"
                variant="secondary"
              />
            }
          >
            {cardActionLabel(write, uiText)}
          </AlertDialogTrigger>
        )}
        <AlertDialogContent data-testid="platform-card-action-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {undoing
                ? uiText('template_6d01f81f67d5', { v0: cardActionTitle(write, uiText, uiLocale) })
                : cardActionTitle(write, uiText, uiLocale)}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {undoing
                ? uiText('we_ask_google_to_check_the_undo_first_nothing_7dcb49e')
                : uiText('we_ask_the_platform_to_check_it_first_nothing_c689754')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {undoing ? (
            <UndoBody state={undo} />
          ) : (
            <>
              {change ? (
                <p
                  className="text-foreground text-sm tabular-nums"
                  data-testid="platform-card-action-change"
                >
                  {change}
                </p>
              ) : null}
              {phase === 'checking' ? (
                <Pending>{uiText('asking_the_platform_to_check_it_909e9db')}</Pending>
              ) : null}
              {preview && phase !== 'done' ? (
                <Verdict testId="platform-card-action-preview" verdict={preview} />
              ) : null}
              {phase === 'applying' ? <Pending>{uiText('applying_3329a9b')}</Pending> : null}
              {result ? <Verdict testId="platform-card-action-result" verdict={result} /> : null}
            </>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>
              {(undoing ? undo.phase : phase) === 'done'
                ? uiText('close_7d9eb7a')
                : uiText('cancel_19766ed')}
            </AlertDialogCancel>
            {undoing ? (
              undo.phase === 'done' ? null : (
                <Button
                  data-testid="platform-card-undo-confirm"
                  disabled={!undo.canConfirm || undo.phase !== 'checked'}
                  onClick={() => void confirmUndo()}
                  size="sm"
                  type="button"
                >
                  {uiText('confirm_undo_46f3377')}
                </Button>
              )
            ) : phase === 'done' ? (
              undoAuditId ? (
                <Button
                  data-testid="platform-card-action-undo"
                  onClick={() => void checkUndo()}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  {uiText('undo_a8283ad')}
                </Button>
              ) : null
            ) : (
              <Button
                data-testid="platform-card-action-confirm"
                disabled={!canConfirm || phase !== 'checked'}
                onClick={() => void confirm()}
                size="sm"
                type="button"
              >
                {uiText('confirm_eebdd24')}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {undoAuditId && !open ? (
        <Button
          data-testid="platform-card-undo"
          onClick={openUndo}
          size="sm"
          type="button"
          variant="outline"
        >
          {uiText('undo_a8283ad')}
        </Button>
      ) : null}
    </>
  );
}

function UndoBody({ state }: { state: UndoState }) {
  const uiText = useTranslations('scale');
  return (
    <>
      {state.restores ? (
        <p
          className="text-foreground text-sm tabular-nums"
          data-testid="platform-card-undo-restores"
        >
          {state.restores}
        </p>
      ) : null}
      {state.phase === 'checking' ? (
        <Pending>{uiText('asking_google_to_check_the_undo_2ed0f82')}</Pending>
      ) : null}
      {state.preview && state.phase !== 'done' ? (
        <Verdict testId="platform-card-undo-preview" verdict={state.preview} />
      ) : null}
      {state.phase === 'applying' ? <Pending>{uiText('undoing_62daa93')}</Pending> : null}
      {state.result ? <Verdict testId="platform-card-undo-result" verdict={state.result} /> : null}
    </>
  );
}

/**
 * Undo for a platform write already in Activity (an apply_audits row, G4): the same check-first
 * flow as the card's own Undo — optimizer-apply-action-revert with dryRun, then the write on
 * confirm — for a row the person did not just make on this screen. Meta rows keep their own
 * revert dialog (RevertApplyDialog → optimizer-apply-revert); that edge answers 409 for others.
 */
export function PlatformUndoControl({
  portfolioId,
  auditId,
  title,
  currency,
  onOpenChange,
}: {
  portfolioId: string;
  auditId: string;
  /** What was written, for the dialog title: "Daily budget", "Negative keywords"… */
  title: string;
  currency: string | null;
  /** Told when the dialog opens and closes, so the row keeps it mounted while it is up. */
  onOpenChange?: (open: boolean) => void;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  const revert = useRevertOptimizerAction();
  const [open, setOpen] = useState(false);
  const [undo, setUndo] = useState<UndoState>(UNDO_START);

  const send = (dryRun: boolean): Promise<ActionRevertResponse | null> =>
    revert.mutateAsync({ portfolio_id: portfolioId, audit_id: auditId, dryRun });

  const check = async () => {
    setUndo(UNDO_START);
    try {
      const response = await send(true);
      setUndo({
        ...UNDO_START,
        phase: 'checked',
        preview: undoPreviewVerdict(response, uiText),
        canConfirm: response?.result.status === 'would_revert',
        restores: response
          ? undoRestoresText(
              response.result.restores,
              response.result.kind,
              currency,
              uiText,
              uiLocale,
            )
          : null,
      });
    } catch {
      setUndo({ ...UNDO_START, phase: 'checked', preview: unreachable(uiText) });
    }
  };

  const confirm = async () => {
    setUndo((state) => ({ ...state, phase: 'applying' }));
    let verdict: CardActionVerdict;
    try {
      verdict = undoResultVerdict(await send(false), uiText);
    } catch {
      verdict = unreachable(uiText);
    }
    setUndo((state) => ({ ...state, phase: 'done', result: verdict }));
  };

  return (
    <AlertDialog
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange?.(next);
        if (next) void check();
      }}
      open={open}
    >
      <AlertDialogTrigger
        render={
          <Button data-testid="activity-platform-undo" size="sm" type="button" variant="outline" />
        }
      >
        {uiText('undo_a8283ad')}
      </AlertDialogTrigger>
      <AlertDialogContent data-testid="activity-platform-undo-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{uiText.rich('sentence_6630bee3bebc', { v0: title })}</AlertDialogTitle>
          <AlertDialogDescription>
            {uiText('we_ask_the_platform_to_check_the_undo_first_n_d5eb878')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <UndoBody state={undo} />
        <AlertDialogFooter>
          <AlertDialogCancel>
            {undo.phase === 'done' ? uiText('close_7d9eb7a') : uiText('cancel_19766ed')}
          </AlertDialogCancel>
          {undo.phase === 'done' ? null : (
            <Button
              data-testid="activity-platform-undo-confirm"
              disabled={!undo.canConfirm || undo.phase !== 'checked'}
              onClick={() => void confirm()}
              size="sm"
              type="button"
            >
              {uiText('confirm_undo_46f3377')}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
