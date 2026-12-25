'use client';

import {
  CANVAS_RUN_CONFIRM_THRESHOLD_MINOR,
  type CanvasRunStartResponse,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { CircleAlert, ShieldCheck } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  type CanvasRunOptions,
  quoteCanvasRun,
  useCanvasRun,
  useCanvasRunStore,
} from '../hooks/useCanvasRun';
import { QuoteBreakdown, useBilledMoney } from './publish/QuoteBreakdown';
import { useGraphSettled } from './publish/useGraphSettled';

type Quoted = Extract<CanvasRunStartResponse, { status: 'quoted' }>;

/** How long the graph must sit still before the chip prices it again. */
export const RUN_QUOTE_SETTLE_MS = 1_200;

type QuoteState =
  | { kind: 'pricing'; last: Quoted | null }
  | { kind: 'priced'; quote: Quoted | null }
  | { kind: 'failed' };

/**
 * What `options` would run, priced by the server and kept current: re-priced once the graph has
 * settled, so a drag or an agent streaming nodes in never re-prices (or re-renders) per frame.
 */
function useRunQuote(options: CanvasRunOptions, enabled: boolean): QuoteState {
  const [state, setState] = useState<QuoteState>({ kind: 'pricing', last: null });
  const settled = useGraphSettled(RUN_QUOTE_SETTLE_MS);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `settled` is the re-price signal.
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState((current) => ({
      kind: 'pricing',
      last:
        current.kind === 'priced'
          ? current.quote
          : current.kind === 'pricing'
            ? current.last
            : null,
    }));
    quoteCanvasRun(optionsRef.current)
      .then((quote) => {
        if (!cancelled) setState({ kind: 'priced', quote });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: 'failed' });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, settled]);

  return state;
}

/**
 * The price of the next Run, beside the Run button: what it will charge, whether some cost
 * cannot be stated, and whether starting it asks for a confirm. Whatever starts a run (Run,
 * Enter, the composer), a run the server holds for a confirm opens here as the confirm card.
 */
export function RunPriceChip({ options }: { options: CanvasRunOptions }) {
  const translateUi = useUiTranslations('studio');
  const money = useBilledMoney();
  const roomId = useCanvasRunStore((state) => state.runtime?.roomId);
  const live = useCanvasRunStore((state) => state.run !== null);
  const confirmation = useCanvasRunStore((state) => state.confirmation);
  const { confirm, dismissConfirmation } = useCanvasRun();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const state = useRunQuote(options, Boolean(roomId) && !live);

  const quote =
    state.kind === 'priced' ? state.quote : state.kind === 'pricing' ? state.last : null;
  if (!confirmation && (live || (state.kind === 'priced' && !quote))) return null;

  const shown = confirmation?.response.quote ?? quote?.quote;
  const needsConfirm = Boolean(confirmation || quote?.confirm_token);

  const onOpenChange = (next: boolean) => {
    if (!next && confirmation) dismissConfirmation();
    setOpen(next);
  };
  const approve = async () => {
    setConfirming(true);
    try {
      await confirm();
    } finally {
      setConfirming(false);
    }
  };

  return (
    <Popover open={open || confirmation !== null} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            data-testid="run-price-chip"
            aria-label={translateUi('runPriceChipLabel')}
            className={cn(
              'h-8 gap-1.5 px-2 font-mono tabular-nums',
              state.kind === 'pricing' && 'text-muted-foreground',
            )}
          >
            {state.kind === 'failed' && !confirmation ? (
              <>
                <CircleAlert className="h-3.5 w-3.5" aria-hidden />
                <span className="font-sans text-xs">{translateUi('runPriceUnavailable')}</span>
              </>
            ) : shown ? (
              <>
                {needsConfirm ? <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> : null}
                <span>
                  {money(shown.expected_minor)}
                  {shown.unknown.length > 0 ? ' + ?' : ''}
                </span>
              </>
            ) : (
              <span className="font-sans text-xs">{translateUi('runPricePricing')}</span>
            )}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-80 p-3">
        {confirmation ? (
          <div className="grid gap-3">
            <div className="grid gap-0.5">
              <p className="text-sm font-semibold text-foreground">
                {translateUi('runConfirmTitle')}
              </p>
              <p className="text-xs text-muted-foreground">
                {translateUi('runConfirmWhy', {
                  threshold: money(CANVAS_RUN_CONFIRM_THRESHOLD_MINOR),
                })}
              </p>
            </div>
            <QuoteBreakdown quote={confirmation.response.quote} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                {translateUi('runConfirmCancel')}
              </Button>
              <Button size="sm" disabled={confirming} onClick={() => void approve()}>
                {translateUi('runConfirmApprove', {
                  amount: money(confirmation.response.quote.worst_case_minor),
                })}
              </Button>
            </div>
          </div>
        ) : shown ? (
          <div className="grid gap-3">
            <p className="text-sm font-semibold text-foreground">{translateUi('runPriceTitle')}</p>
            <QuoteBreakdown quote={shown} />
            {needsConfirm ? (
              <p className="text-xs text-muted-foreground">
                {translateUi('runPriceAsksConfirm', {
                  threshold: money(CANVAS_RUN_CONFIRM_THRESHOLD_MINOR),
                })}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{translateUi('runPriceUnavailableHint')}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
