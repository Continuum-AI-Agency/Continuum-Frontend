'use client';

// F29 — "Cuando el usuario pide algo que su plan no incluye, Live muestra el resultado bloqueado con
// el botón para activar el plan (billing_status, billing_manage subscribe/top_up). Nunca inventar el
// resultado bloqueado: lo borroso es una vista previa genérica."
//
// The Backend reads the brand's real plan and the plan that sells what the module needs, with its
// real price. The blurred area is GenericPreview: a drawing of the archetype's shape with no
// figure, no name and no data in it — never the module's real output hidden behind a blur. The
// button opens the same Stripe checkout the billing settings open (billing-api, as the person):
// a plan (subscribe) or a credit pack (top-up). Only the brand owner can pay; anyone else is told so.

import {
  type CreativeUpsellResponse,
  type LiveArchetype,
  type LiveModule,
  planCodeSchema,
} from '@continuum/contracts';
import { useState } from 'react';
import { Lock, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import {
  isBillingManagerRequired,
  startCreditCheckout,
  startPlanCheckout,
} from '@/lib/billing/billingApi';
import { cn } from '@/lib/utils';
import { useCreativeUpsell } from './api';
import { useCreativesCopy, useCreativesLocale } from './copy';

const SETTINGS_HREF = '/settings';

/** A generic drawing of the module's shape: bars, rows or tiles, no figure, no label, no data. */
export function GenericPreview({ archetype }: { archetype: LiveArchetype }) {
  const bars = [40, 65, 30, 80, 55, 70, 45];
  const tiles = archetype === 'media_grid' || archetype === 'board' || archetype === 'calendar';
  const rows =
    archetype === 'table' ||
    archetype === 'ranked_list' ||
    archetype === 'feed' ||
    archetype === 'alert' ||
    archetype === 'narrative';
  return (
    <div
      aria-hidden
      className="pointer-events-none select-none p-3 blur-[3px]"
      data-testid="upsell-generic-preview"
      data-shape={tiles ? 'tiles' : rows ? 'rows' : 'bars'}
    >
      {tiles ? (
        <div className="grid grid-cols-4 gap-1.5">
          {Array.from({ length: 8 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: shapes have no identity
            <div key={i} className="aspect-square rounded bg-muted-foreground/20" />
          ))}
        </div>
      ) : rows ? (
        <div className="flex flex-col gap-2">
          {[90, 75, 82, 60, 70].map((w, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: shapes have no identity
            <div
              key={i}
              className="h-3 rounded bg-muted-foreground/20"
              style={{ width: `${w}%` }}
            />
          ))}
        </div>
      ) : (
        <div className="flex h-24 items-end gap-2">
          {bars.map((h, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: shapes have no identity
            <div
              key={i}
              className="flex-1 rounded-t bg-muted-foreground/20"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const usd = (value: number, locale: 'es' | 'en') =>
  new Intl.NumberFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);

/** The locked card for a read the brand's plan does not include. */
export function UpsellCard({ card, brandId }: { card: CreativeUpsellResponse; brandId: string }) {
  const copy = useCreativesCopy();
  const locale = useCreativesLocale();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const here = () => (typeof window === 'undefined' ? '' : window.location.href);

  const plan = planCodeSchema.safeParse(card.planCode);
  const checkout = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const answer =
        card.kind === 'buy_credits'
          ? await startCreditCheckout(brandId, { packs: 1, successUrl: here(), cancelUrl: here() })
          : plan.success
            ? await startPlanCheckout(brandId, {
                plans: [plan.data],
                successUrl: here(),
                cancelUrl: here(),
              })
            : null;
      if (answer?.url) window.location.assign(answer.url);
    } catch (error) {
      setProblem(isBillingManagerRequired(error) ? copy.ownerOnly : copy.checkoutFailed);
    } finally {
      setBusy(false);
    }
  };

  // A locked card with nothing to buy is the client's (the Backend never names a plan, price or
  // credits to the client role): it says the module is not on yet, and offers nothing.
  const forClient = card.locked && card.kind === null;

  return (
    <div
      className="relative overflow-hidden rounded-lg border border-border/70"
      data-testid="upsell-card"
      data-kind={card.kind ?? 'none'}
    >
      <GenericPreview archetype={card.archetype} />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/70 p-4 text-center backdrop-blur-[1px]">
        <Lock className="size-4 text-muted-foreground" aria-hidden />
        <p className="text-sm font-medium">
          {forClient ? copy.lockedForClientTitle : copy.lockedTitle}
        </p>
        <p className="max-w-sm text-xs text-muted-foreground">{card.message}</p>
        {forClient ? null : card.kind === 'upgrade_plan' && card.planName ? (
          <Button
            size="sm"
            onClick={() => void checkout()}
            disabled={busy}
            data-testid="upsell-activate"
          >
            {busy ? <Spinner className="size-3.5 animate-spin" aria-hidden /> : null}
            {copy.activatePlan(card.planName)}
            {card.monthlyPriceUsd !== null
              ? ` · ${copy.perMonth(usd(card.monthlyPriceUsd, locale))}`
              : ''}
          </Button>
        ) : card.kind === 'buy_credits' ? (
          <Button
            size="sm"
            onClick={() => void checkout()}
            disabled={busy}
            data-testid="upsell-credits"
          >
            {busy ? <Spinner className="size-3.5 animate-spin" aria-hidden /> : null}
            {copy.buyCredits} · {card.creditPack.credits} = {usd(card.creditPack.priceUsd, locale)}{' '}
            USD
          </Button>
        ) : (
          <Button size="sm" variant="outline" render={<Link href={SETTINGS_HREF} />}>
            {copy.contactUs}
          </Button>
        )}
        {problem ? (
          <p className={cn('text-xs text-destructive')} role="alert">
            {problem}
          </p>
        ) : null}
        <p className="text-[10px] text-muted-foreground">{copy.lockedPreview}</p>
      </div>
    </div>
  );
}

/** A module whose read refused for want of a plan: the real card, or nothing until it answers. */
export function ModuleUpsell({ module, brandId }: { module: LiveModule; brandId: string }) {
  const locale = useCreativesLocale();
  const upsell = useCreativeUpsell(brandId, module.type, locale);
  if (!upsell.data?.locked) return null;
  return <UpsellCard card={upsell.data} brandId={brandId} />;
}
