'use client';

// The pieces Ahora draws around its modules (design ahora-adaptativo.md §3.3, §3.5):
//   AhoraPill      «N novedades arriba»: the order is held while the page is open; taking the pill
//                  adopts the new one and returns the canvas to its top.
//   AhoraSlotMenu  a slot's «…» beside its title: «Fijar arriba» (up to 3, per person), «Bajar al
//                  final» (7 days) and «Quitar de Ahora» (not for the summary nor «Lo que espera de
//                  ti»). Each is the reader's own arrangement, never the team's.
//   AhoraLines     «Sin novedades» (each slot with nothing to say, folded to one line with its
//                  reason), the slots the reader took off Ahora, each with «Volver a Ahora», and
//                  «En pausa hasta que se pague» (S5): each paid slot as one line, no figures.
//   AhoraPauseBanner  the brand stopped paying (S5): since when, and «Actualizar tarjeta» for the
//                  owner; anyone else on the team is told the owner can. A client never sees it.
// Every slot's line has an element id, so the tab's index can take the reader to it.

import { type LiveAhoraPrefsOp, type LiveNowPause, liveAhoraSlot } from '@continuum/contracts';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { createContext, useContext, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUp,
  Check,
  CirclePause,
  CreditCard,
  Ellipsis,
  EyeOff,
  Pin,
  PinOff,
  Undo2,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useToastContext } from '@/components/ui/ToastProvider';
import { openBillingPortal } from '@/lib/billing/billingApi';
import { billingReturnUrl } from '@/lib/billing/useBilling';
import { cn } from '@/lib/utils';
import { useLiveErrorText } from '../errorCopy';
import { LIVE_TYPE } from '../layout/typeScale';
import { useLiveContext } from '../shell/LiveContext';
import type { AhoraLine } from './layout';
import type { Ahora } from './useAhora';

/**
 * Inside Ahora: a module's own menu leaves pinning to Ahora's per-person pin, and a module whose
 * title only repeats its slot's (`echoes`) says it to screen readers alone.
 */
type InAhora = { on: boolean; echoes: ReadonlySet<string> };
const InAhoraContext = createContext<InAhora>({ on: false, echoes: new Set() });
export const InAhoraProvider = InAhoraContext.Provider;
export const useInAhora = () => useContext(InAhoraContext).on;
export const useEchoesSlotTitle = (moduleId: string) =>
  useContext(InAhoraContext).echoes.has(moduleId);

/** The element a slot's folded or taken-off line is drawn as (the tab index's target). */
export const ahoraLineId = (slot: string) => `live-ahora-line-${slot}`;

const MENU_ITEM =
  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground';

/** Runs an arrangement and says a refusal in the reader's words. */
function useArrange(ahora: Ahora) {
  const t = useTranslations('dashboard');
  const toast = useToastContext();
  const errorText = useLiveErrorText();
  return (change: LiveAhoraPrefsOp) =>
    ahora.arrange(change, (error) =>
      toast?.show({
        title: errorText(error, t('live_ahora_change_failed')),
        variant: 'error',
      }),
    );
}

export function AhoraPill({ ahora }: { ahora: Ahora }) {
  const t = useTranslations('dashboard');
  const count = ahora.risen.length;
  if (count === 0) return null;
  return (
    <Button
      className="pointer-events-auto mt-2 gap-1.5 rounded-full shadow-md"
      data-testid="live-ahora-pill"
      size="sm"
      onClick={(event) => {
        ahora.adopt();
        const scroller = event.currentTarget.closest<HTMLElement>('[data-testid="live-grid"]');
        if (scroller) scroller.scrollTop = 0;
      }}
    >
      <ArrowUp className="size-4" />
      {t('live_ahora_risen', { count })}
    </Button>
  );
}

export function AhoraSlotMenu({
  ahora,
  slot,
  title,
}: {
  ahora: Ahora;
  slot: string;
  title: string;
}) {
  const t = useTranslations('dashboard');
  const arrange = useArrange(ahora);
  const [open, setOpen] = useState(false);
  const prefs = ahora.live.prefs;
  const pinned = prefs.pins.includes(slot);
  const demoted = slot in prefs.demoted;
  const kept = Boolean(liveAhoraSlot(slot)?.kept);
  const run = (change: LiveAhoraPrefsOp) => {
    arrange(change);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            aria-label={t('live_ahora_menu', { title })}
            className="shrink-0 text-muted-foreground"
            data-slot-menu={slot}
            data-testid="live-ahora-menu"
            disabled={ahora.arranging}
            size="icon-xs"
            variant="ghost"
          />
        }
      >
        <Ellipsis className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1.5" data-testid="live-ahora-menu-content">
        <button
          className={MENU_ITEM}
          data-testid="live-ahora-pin"
          type="button"
          onClick={() => run({ op: pinned ? 'unpin' : 'pin', slot })}
        >
          {pinned ? <PinOff /> : <Pin />}
          {pinned ? t('live_ahora_unpin') : t('live_ahora_pin')}
        </button>
        <button
          className={MENU_ITEM}
          data-testid="live-ahora-demote"
          type="button"
          onClick={() => run({ op: demoted ? 'undemote' : 'demote', slot })}
        >
          {demoted ? <Undo2 /> : <ArrowDownToLine />}
          {demoted ? t('live_ahora_undemote') : t('live_ahora_demote')}
        </button>
        {kept ? null : (
          <button
            className={MENU_ITEM}
            data-testid="live-ahora-hide"
            type="button"
            onClick={() => run({ op: 'hide', slot })}
          >
            <EyeOff />
            {t('live_ahora_hide')}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** What a slot's title carries beside it on Ahora: its pin or its week at the end, and its menu. */
export function AhoraSlotTools({
  ahora,
  slot,
  title,
}: {
  ahora: Ahora;
  slot: string;
  title: string;
}) {
  const t = useTranslations('dashboard');
  const prefs = ahora.live.prefs;
  const pinned = prefs.pins.includes(slot);
  const demoted = slot in prefs.demoted;
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {pinned ? (
        <Pin
          aria-label={t('live_ahora_pinned')}
          className="size-3.5 text-muted-foreground"
          data-testid="live-ahora-pinned"
        />
      ) : null}
      {demoted ? <span className={LIVE_TYPE.note}>{t('live_ahora_demoted')}</span> : null}
      <AhoraSlotMenu ahora={ahora} slot={slot} title={title} />
    </span>
  );
}

/** A day as the banner says it, in the brand's timezone: «26 dic», «Dec 26». */
function dayOf(iso: string | null, locale: string, timeZone: string): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return new Intl.DateTimeFormat(locale.startsWith('es') ? 'es-MX' : locale, {
    day: 'numeric',
    month: 'short',
    timeZone,
  })
    .format(at)
    .replace('.', '');
}

export function AhoraPauseBanner({
  pause,
  locale,
  timeZone,
}: {
  pause: LiveNowPause;
  locale: string;
  timeZone: string;
}) {
  const t = useTranslations('dashboard');
  const { brandId } = useLiveContext();
  const toast = useToastContext();
  const portal = useMutation({
    mutationFn: () => openBillingPortal(brandId, { returnUrl: billingReturnUrl('') }),
    onSuccess: (session) => window.location.assign(session.url),
    onError: () => toast?.show({ title: t('live_ahora_pause_failed'), variant: 'error' }),
  });
  const day = dayOf(pause.paidThrough ?? pause.since, locale, timeZone);
  return (
    <section
      aria-label={
        day ? t('live_ahora_pause_title', { date: day }) : t('live_ahora_pause_title_undated')
      }
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-warning/40 bg-warning/5 p-4 sm:flex-row sm:items-center"
      data-payer={pause.payer}
      data-testid="live-ahora-pause"
      role="status"
    >
      <CirclePause className="size-6 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">
        <p className={cn(LIVE_TYPE.module, 'font-semibold')}>
          {day ? t('live_ahora_pause_title', { date: day }) : t('live_ahora_pause_title_undated')}
        </p>
        <p className={cn(LIVE_TYPE.text, 'text-muted-foreground')}>
          {day ? t('live_ahora_pause_body', { date: day }) : t('live_ahora_pause_body_undated')}
        </p>
      </div>
      {pause.payer === 'you' ? (
        <Button
          className="shrink-0"
          data-testid="live-ahora-pause-pay"
          disabled={portal.isPending || portal.isSuccess}
          onClick={() => portal.mutate()}
          size="sm"
        >
          <CreditCard />
          {t('live_ahora_pause_pay')}
        </Button>
      ) : (
        <p className={cn(LIVE_TYPE.note, 'shrink-0')} data-testid="live-ahora-pause-ask">
          {t('live_ahora_pause_ask')}
        </p>
      )}
    </section>
  );
}

export function AhoraLines({
  ahora,
  quiet,
  hidden,
  paused = [],
}: {
  ahora: Ahora;
  quiet: readonly AhoraLine[];
  hidden: readonly AhoraLine[];
  paused?: readonly AhoraLine[];
}) {
  const t = useTranslations('dashboard');
  const arrange = useArrange(ahora);
  if (quiet.length === 0 && hidden.length === 0 && paused.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-8" data-testid="live-ahora-lines">
      {paused.length > 0 ? (
        <section
          aria-label={t('live_ahora_paused_title')}
          className="flex min-w-0 flex-col gap-2"
          data-testid="live-ahora-paused"
        >
          <h2 className={cn(LIVE_TYPE.note, 'px-3.5 text-warning uppercase tracking-wide')}>
            {t('live_ahora_paused_title')}
          </h2>
          <ul className="flex min-w-0 flex-col gap-2">
            {paused.map((line) => (
              <li
                className="flex min-w-0 items-center gap-2.5 rounded-xl border border-warning/40 border-dashed px-3.5 py-2.5"
                data-ahora-paused={line.id}
                id={ahoraLineId(line.id)}
                key={line.id}
              >
                <CirclePause className="size-4 shrink-0 text-warning" />
                <p className={cn(LIVE_TYPE.text, 'min-w-0 flex-1 truncate')}>
                  <span className="font-medium">{line.title}</span>
                  <span className="text-muted-foreground"> · {t('live_ahora_paused_note')}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {quiet.length > 0 ? (
        <section
          aria-label={t('live_ahora_quiet_title')}
          className="flex min-w-0 flex-col gap-2"
          data-testid="live-ahora-quiet"
        >
          <h2 className={cn(LIVE_TYPE.note, 'px-3.5 uppercase tracking-wide')}>
            {t('live_ahora_quiet_title')}
          </h2>
          <ul className="flex min-w-0 flex-col divide-y divide-border rounded-xl border border-border border-dashed">
            {quiet.map((line) => (
              <li
                className="flex min-w-0 items-center gap-2.5 px-3.5 py-2.5"
                data-ahora-quiet={line.id}
                id={ahoraLineId(line.id)}
                key={line.id}
              >
                <Check className="size-4 shrink-0 text-success-ink" />
                <p className={cn(LIVE_TYPE.text, 'min-w-0 flex-1 truncate')}>
                  <span className="font-medium">{line.title}.</span>
                  {line.note ? <span className="text-muted-foreground"> {line.note}.</span> : null}
                </p>
                <AhoraSlotMenu ahora={ahora} slot={line.id} title={line.title} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {hidden.length > 0 ? (
        <section
          aria-label={t('live_ahora_hidden_title')}
          className="flex min-w-0 flex-col gap-2"
          data-testid="live-ahora-hidden"
        >
          <h2 className={cn(LIVE_TYPE.note, 'px-3.5 uppercase tracking-wide')}>
            {t('live_ahora_hidden_title')}
            <span className="normal-case tracking-normal"> · {t('live_ahora_hidden_note')}</span>
          </h2>
          <ul className="flex min-w-0 flex-col divide-y divide-border rounded-xl border border-border">
            {hidden.map((line) => (
              <li
                className="flex min-w-0 items-center gap-2.5 px-3.5 py-2"
                data-ahora-hidden={line.id}
                id={ahoraLineId(line.id)}
                key={line.id}
              >
                <EyeOff className="size-4 shrink-0 text-muted-foreground" />
                <p className={cn(LIVE_TYPE.text, 'min-w-0 flex-1 truncate text-muted-foreground')}>
                  {line.title}
                </p>
                <Button
                  data-testid="live-ahora-restore"
                  disabled={ahora.arranging}
                  size="sm"
                  variant="ghost"
                  onClick={() => arrange({ op: 'restore', slot: line.id })}
                >
                  {t('live_ahora_restore')}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
