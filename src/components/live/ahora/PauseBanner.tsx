'use client';

// The brand stopped paying (S5, approved 2026-12-29): one banner in the Live frame, on every tab.
// Since when, and what to do: the owner updates the card (the billing portal); an admin or operator
// is told the owner can and may let them know («Avisarle», one bell a day per brand); anyone else is
// only told who can. A client never sees it: the Backend serves a client no pause.

import type { LiveNowPause } from '@continuum/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { BellRing, Check, CirclePause, CreditCard, Pause, Receipt } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useToastContext } from '@/components/ui/ToastProvider';
import { openBillingPortal } from '@/lib/billing/billingApi';
import { billingReturnUrl } from '@/lib/billing/useBilling';
import { liveApi } from '@/lib/live/api';
import { liveQueryKeys } from '@/lib/live/cache';
import { cn } from '@/lib/utils';
import { LIVE_TYPE } from '../layout/typeScale';
import { useLiveContext } from '../shell/LiveContext';

/** The day the paid period ended, as the brand lives it: «26 dic», «Dec 26». */
export function pauseDayOf(pause: LiveNowPause, locale: string): string | null {
  const iso = pause.paidThrough ?? pause.since;
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale.startsWith('es') ? 'es-MX' : locale, {
      day: 'numeric',
      month: 'short',
      ...(pause.timeZone ? { timeZone: pause.timeZone } : {}),
    })
      .format(at)
      .replace('.', '');
  } catch {
    return null;
  }
}

/** The owner pays: the billing portal, back to where they were. */
function usePayNow(brandId: string) {
  const t = useTranslations('dashboard');
  const toast = useToastContext();
  return useMutation({
    mutationFn: () => openBillingPortal(brandId, { returnUrl: billingReturnUrl('') }),
    onSuccess: (session) => window.location.assign(session.url),
    onError: () => toast?.show({ title: t('live_ahora_pause_failed'), variant: 'error' }),
  });
}

/** «Actualizar tarjeta», for the owner: amber, the pause's own colour (approved S5). */
export function PausePayButton({ brandId, className }: { brandId: string; className?: string }) {
  const t = useTranslations('dashboard');
  const pay = usePayNow(brandId);
  return (
    <Button
      className={cn('shrink-0 bg-warning text-[white] hover:bg-warning/90', className)}
      data-testid="live-pause-pay"
      disabled={pay.isPending}
      onClick={() => pay.mutate()}
      size="sm"
    >
      <CreditCard />
      {t('live_ahora_pause_pay')}
    </Button>
  );
}

/** «Ver la factura», for the owner: the billing portal lists the unpaid invoice. */
function PauseInvoiceButton({ brandId }: { brandId: string }) {
  const t = useTranslations('dashboard');
  const open = usePayNow(brandId);
  return (
    <Button
      className="shrink-0 text-muted-foreground"
      data-testid="live-pause-invoice"
      disabled={open.isPending}
      onClick={() => open.mutate()}
      size="sm"
      variant="ghost"
    >
      <Receipt />
      {t('live_ahora_pause_invoice')}
    </Button>
  );
}

/** «Avisarle»: an admin or operator lets the owner know; once a day per brand. */
function PauseAskButton({ brandId, pause }: { brandId: string; pause: LiveNowPause }) {
  const t = useTranslations('dashboard');
  const client = useQueryClient();
  const toast = useToastContext();
  const ask = useMutation({
    mutationFn: () => liveApi.askOwnerToPay(brandId),
    onSuccess: () =>
      client.setQueryData(liveQueryKeys.pause(brandId), {
        pause: { ...pause, askedToday: true },
      }),
    onError: () => toast?.show({ title: t('live_pause_ask_failed'), variant: 'error' }),
  });
  if (pause.askedToday)
    return (
      <span
        className={cn(LIVE_TYPE.note, 'inline-flex shrink-0 items-center gap-1')}
        data-testid="live-pause-asked"
      >
        <Check className="size-3.5" />
        {t('live_pause_asked')}
      </span>
    );
  return (
    <Button
      className="shrink-0"
      data-testid="live-pause-ask-owner"
      disabled={ask.isPending}
      onClick={() => ask.mutate()}
      size="sm"
      variant="outline"
    >
      <BellRing />
      {t('live_pause_ask')}
    </Button>
  );
}

/** What the reader can do about the pause: pay, let the owner know, or only who can. */
export function PauseNextStep({ brandId, pause }: { brandId: string; pause: LiveNowPause }) {
  const t = useTranslations('dashboard');
  if (pause.payer === 'you') return <PausePayButton brandId={brandId} />;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <span className={cn(LIVE_TYPE.note, 'min-w-0')} data-testid="live-ahora-pause-ask">
        {t('live_ahora_pause_ask')}
      </span>
      {pause.canAsk ? <PauseAskButton brandId={brandId} pause={pause} /> : null}
    </span>
  );
}

export function LivePauseBanner({
  pause,
  locale,
  className,
}: {
  pause: LiveNowPause;
  locale: string;
  className?: string;
}) {
  const t = useTranslations('dashboard');
  const { brandId } = useLiveContext();
  const day = pauseDayOf(pause, locale);
  const title = day
    ? t('live_ahora_pause_title', { date: day })
    : t('live_ahora_pause_title_undated');
  return (
    <section
      aria-label={title}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-xl border border-warning/40 bg-warning/5 p-4 sm:flex-row sm:items-center',
        className,
      )}
      data-payer={pause.payer}
      data-testid="live-ahora-pause"
      role="status"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning text-[white]">
        <Pause className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn(LIVE_TYPE.module, 'font-semibold')}>{title}</p>
        <p className={cn(LIVE_TYPE.text, 'text-muted-foreground')}>
          {day ? t('live_ahora_pause_body', { date: day }) : t('live_ahora_pause_body_undated')}
        </p>
      </div>
      <span className="flex shrink-0 flex-wrap items-center gap-1">
        {pause.payer === 'you' ? <PauseInvoiceButton brandId={brandId} /> : null}
        <PauseNextStep brandId={brandId} pause={pause} />
      </span>
    </section>
  );
}

/**
 * Jaina's chat while the brand is paused: «Jaina está en pausa hasta que se pague», and what this
 * reader can do about it. The conversation stays readable; asking waits for the payment.
 */
export function ChatPausedNotice({ brandId, pause }: { brandId: string; pause: LiveNowPause }) {
  const t = useTranslations('dashboard');
  return (
    <div
      className="mx-3 mb-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning/5 px-3 py-2"
      data-payer={pause.payer}
      data-testid="live-chat-paused"
      role="status"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <CirclePause className="size-4 shrink-0 text-warning" />
        <span className={cn(LIVE_TYPE.text, 'min-w-0 font-medium')}>{t('live_chat_paused')}</span>
      </span>
      <PauseNextStep brandId={brandId} pause={pause} />
    </div>
  );
}
