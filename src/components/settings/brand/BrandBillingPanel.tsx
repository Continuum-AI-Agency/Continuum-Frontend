'use client';

import { productCodeSchema } from '@continuum/contracts';
import { useMutation } from '@tanstack/react-query';
import { CreditCard, TriangleAlert } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState, useTransition } from 'react';
import { switchActiveBrandAction } from '@/app/[locale]/(post-auth)/settings/actions';
import { CheckoutReceiptDialog } from '@/components/billing/CheckoutReceiptDialog';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { AutoBillingControl } from '@/components/settings/billing/AutoBillingControl';
import { BillingInvoices } from '@/components/settings/billing/BillingInvoices';
import { BillingPlans } from '@/components/settings/billing/BillingPlans';
import {
  BillingContractState,
  BillingErrorState,
  BillingLockedState,
  BillingNotLiveState,
  BillingSkeleton,
} from '@/components/settings/billing/BillingStates';
import {
  BuyCreditsControl,
  CanvasCreditsMeter,
  XCreditsMeter,
} from '@/components/settings/billing/CanvasCreditsMeter';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { isBillingManagerRequired, openBillingPortal } from '@/lib/billing/billingApi';
import {
  formatCredits,
  formatUsd,
  getBillingNeedLabel,
  isBrandOwner,
  type PendingBillingChange,
  type SelfServeBillingView,
  toBillingView,
} from '@/lib/billing/billingViewModel';
import { CREDITS_ANCHOR, X_CREDITS_ANCHOR } from '@/lib/billing/productAccess';
import { trackBillingEvent } from '@/lib/billing/telemetry';
import { billingReturnUrl, useBillingOverviewWithPendingChange } from '@/lib/billing/useBilling';
import { cn } from '@/lib/utils';

// Settings → Billing for the active brand. Only its owner sees plans, the card and invoices;
// everyone else gets the locked state without a request (billing-api 403s them anyway).
//
// A gated page sends the user here as `?section=billing&need=<product>`; the plan that grants
// that product is highlighted. The sidebar's credits widget links to `#credits`, which scrolls
// the credit-pack section into view and briefly highlights it.
//
// Credit packs are the base way to top up; auto-billing overage to the card is the owner's
// opt-in alternative.

type BrandBillingPanelProps = {
  /** False while PostgREST does not expose `billing` — the settings page reads it server-side. */
  billingLive: boolean;
};

export function BrandBillingPanel({ billingLive }: BrandBillingPanelProps) {
  const tUi = useTranslations('settings');

  const { activeBrandId, brandSummaries, permissions } = useActiveBrandContext();
  const brandName =
    brandSummaries.find((brand) => brand.id === activeBrandId)?.name ?? tUi('m_0380f51a7b');
  usePaywallViewed(billingLive, isBrandOwner(permissions, activeBrandId));
  // A credit-alert email names its brand (`?brand=`); the app opens the ACTIVE one.
  const linkedBrand = brandToOffer(useSearchParams().get('brand'), activeBrandId, brandSummaries);

  // billing-cutover: before go-live there is no billing-api to ask.
  if (!billingLive) return <BillingNotLiveState />;
  return (
    <>
      {linkedBrand ? (
        <SwitchBrandNotice
          brandId={linkedBrand.id}
          name={linkedBrand.name}
          activeName={brandName}
        />
      ) : null}
      {isBrandOwner(permissions, activeBrandId) ? (
        <OwnerBillingPanel key={activeBrandId} brandId={activeBrandId} brandName={brandName} />
      ) : (
        <BillingLockedState brandName={brandName} />
      )}
    </>
  );
}

/** The linked brand, when it is not the active one and the viewer can open it. */
export function brandToOffer<Brand extends { id: string }>(
  linkedBrandId: string | null,
  activeBrandId: string,
  brands: readonly Brand[],
): Brand | undefined {
  if (!linkedBrandId || linkedBrandId === activeBrandId) return undefined;
  return brands.find((brand) => brand.id === linkedBrandId);
}

/** Offered, never automatic: switching brand changes what every page shows. */
function SwitchBrandNotice({
  brandId,
  name,
  activeName,
}: {
  brandId: string;
  name: string;
  activeName: string;
}) {
  const tUi = useTranslations('settings');

  const router = useRouter();
  const [switching, startSwitch] = useTransition();
  return (
    <div
      role="status"
      data-testid="billing-switch-brand"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/40 px-3 py-2.5 text-sm text-foreground"
    >
      <p>
        {tUi('m_cc1a2c6073')}
        <span className="font-medium">{name}</span>
        {tUi('m_bae13a78d1')}
        {activeName}.
      </p>
      <Button
        variant="outline"
        disabled={switching}
        aria-busy={switching}
        onClick={() =>
          startSwitch(async () => {
            await switchActiveBrandAction(brandId);
            router.refresh();
          })
        }
      >
        {switching ? tUi('m_ca40b0ec34') : tUi('m_96e02e721b', { v0: String(name) })}
      </Button>
    </div>
  );
}

/** A gate sent someone here (`?need=`): the top of the billing funnel. Once per page view. */
function usePaywallViewed(billingLive: boolean, owner: boolean) {
  const need = useSearchParams().get('need');
  const trackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!billingLive || !need || trackedRef.current === need) return;
    trackedRef.current = need;
    trackBillingEvent('paywall_viewed', { product: need, owner });
  }, [billingLive, need, owner]);
}

function OwnerBillingPanel({ brandId, brandName }: { brandId: string; brandName: string }) {
  const tUi = useTranslations('settings');
  const uiLocale = useLocale();
  const uiErrorMessage = useUiErrorMessage();
  const { overview, pending, track, receipt, closeReceipt } =
    useBillingOverviewWithPendingChange(brandId);
  const need = productCodeSchema.safeParse(useSearchParams().get('need'));
  // The receipt prints over whatever the panel shows while the purchase lands.
  const withReceipt = (panel: ReactNode) => (
    <>
      {panel}
      {receipt ? (
        <CheckoutReceiptDialog brandId={brandId} receipt={receipt} onClose={closeReceipt} />
      ) : null}
    </>
  );

  if (overview.isPending) return withReceipt(<BillingSkeleton />);
  if (overview.isError) {
    if (isBillingManagerRequired(overview.error))
      return <BillingLockedState brandName={brandName} />;
    return withReceipt(
      <BillingErrorState
        message={uiErrorMessage(overview.error)}
        onRetry={() => void overview.refetch()}
      />,
    );
  }

  const view = toBillingView(overview.data, need.success ? need.data : null, {
    locale: uiLocale,
    t: tUi,
  });
  if (view.kind === 'contract') {
    return withReceipt(
      <div className="space-y-6">
        <BillingContractState features={view.features} />
        <AutoBillingControl brandId={brandId} autoBilling={view.autoBilling} onChanged={track} />
      </div>,
    );
  }

  return withReceipt(
    <SelfServeBilling
      brandId={brandId}
      view={view}
      needLabel={need.success ? getBillingNeedLabel(need.data, tUi) : null}
      waitingOnStripe={pending !== null}
      onPlanChanged={track}
    />,
  );
}

function PanelRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 py-4 first:pt-0 last:pb-0">
      <PanelRowTitle>{title}</PanelRowTitle>
      {children}
    </section>
  );
}

function PanelRowTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-xs font-semibold text-muted-foreground">{children}</h3>;
}

const HIGHLIGHT_MS = 2_400;

/** A credit-pack section: on its anchor it scrolls into view and highlights for a moment. */
function CreditsRow({
  children,
  anchor = CREDITS_ANCHOR,
  title: providedTitle,
}: {
  children: ReactNode;
  anchor?: string;
  title?: string;
}) {
  const tUi = useTranslations('settings');
  const title = providedTitle ?? tUi('m_1d63df100a');
  const ref = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const [highlighted, setHighlighted] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const focusIfTargeted = () => {
      if (window.location.hash !== `#${anchor}`) return;
      ref.current?.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
      setHighlighted(true);
      clearTimeout(timer);
      timer = setTimeout(() => setHighlighted(false), HIGHLIGHT_MS);
    };
    focusIfTargeted();
    window.addEventListener('hashchange', focusIfTargeted);
    return () => {
      window.removeEventListener('hashchange', focusIfTargeted);
      clearTimeout(timer);
    };
  }, [reduceMotion, anchor]);

  return (
    <section
      ref={ref}
      id={anchor}
      aria-label={title}
      data-highlighted={highlighted || undefined}
      className={cn(
        'scroll-mt-4 space-y-4 rounded-md py-4 outline-2 outline-offset-4 outline-transparent transition-[outline-color] duration-500 first:pt-0 last:pb-0',
        'data-[highlighted]:outline-ring/60',
      )}
    >
      <PanelRowTitle>{title}</PanelRowTitle>
      {children}
    </section>
  );
}

function SelfServeBilling({
  brandId,
  view,
  needLabel,
  waitingOnStripe,
  onPlanChanged,
}: {
  brandId: string;
  view: SelfServeBillingView;
  needLabel: string | null;
  waitingOnStripe: boolean;
  onPlanChanged: (change: PendingBillingChange) => void;
}) {
  const uiLocale = useLocale();

  const tUi = useTranslations('settings');
  // A subscriber comes back for credits and auto-refill, so those lead; a brand with no
  // plan yet, or one a gate sent here to upgrade, comes to pick a plan.
  const plansFirst = !view.hasLiveSubscription || needLabel !== null;
  const plansRow = (
    <PanelRow title={tUi('m_cf2e5f26fe')}>
      <BillingPlans
        brandId={brandId}
        plans={view.plans}
        onPlanChanged={onPlanChanged}
        needLabel={needLabel}
      />
    </PanelRow>
  );

  return (
    <div className="divide-y divide-border" aria-busy={waitingOnStripe}>
      {view.paymentFailed ? (
        <PaymentFailedNotice brandId={brandId} state={view.paymentFailed} />
      ) : null}
      {plansFirst ? plansRow : null}
      <CreditsRow>
        {view.canBuyCredits || view.credits.availableCredits > 0 ? (
          <CanvasCreditsMeter credits={view.credits} />
        ) : (
          <p className="text-sm text-muted-foreground">{tUi('m_fce4f51a5a')}</p>
        )}
        {view.outOfCredits ? <OutOfCreditsNotice canAutoBill={view.hasLiveSubscription} /> : null}
        {/* Auto-refill is the change subscribers come back for; a one-off pack follows it. */}
        <div className="border-t border-border pt-4">
          <AutoBillingControl
            brandId={brandId}
            autoBilling={view.autoBilling}
            onChanged={onPlanChanged}
          />
        </div>
        {view.canBuyCredits ? (
          <div className="space-y-2 border-t border-border pt-4">
            <div>
              <p className="text-sm font-medium text-foreground">{tUi('m_41bf14bea2')}</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatCredits(view.creditPack.credits, uiLocale)}
                {tUi('m_b3dc599bb9')} {formatUsd(view.creditPack.priceUsd, 'usd', uiLocale)}
                {tUi('m_a5a49a9db0')}
              </p>
            </div>
            <BuyCreditsControl
              brandId={brandId}
              offer={view.creditPack}
              purchasedCredits={view.credits.purchasedCredits}
            />
          </div>
        ) : null}
      </CreditsRow>
      {plansFirst ? null : plansRow}
      {view.x ? (
        <CreditsRow anchor={X_CREDITS_ANCHOR} title={tUi('m_cf13da279f')}>
          <XCreditsMeter x={view.x} />
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatCredits(view.x.creditPack.credits, uiLocale)}
              {tUi('m_7b7ba3ea08')} {formatUsd(view.x.creditPack.priceUsd, 'usd', uiLocale)}
              {tUi('m_a5a49a9db0')}
            </p>
            <BuyCreditsControl
              brandId={brandId}
              offer={view.x.creditPack}
              purchasedCredits={view.x.balanceCredits}
              wallet="x"
            />
          </div>
          <div className="border-t border-border pt-4">
            <AutoBillingControl
              brandId={brandId}
              autoBilling={view.x.autoBilling}
              onChanged={onPlanChanged}
              meter="x"
            />
          </div>
        </CreditsRow>
      ) : null}
      <PanelRow title={tUi('m_0e55fb3b04')}>
        <PaymentMethodRow brandId={brandId} view={view} />
      </PanelRow>
      <PanelRow title={tUi('m_35f8f37b92')}>
        <BillingInvoices invoices={view.invoices} />
      </PanelRow>
    </div>
  );
}

/** Auto-billing needs a subscription, so a brand on packs alone (grandfathered) is only told to buy. */
function OutOfCreditsNotice({ canAutoBill }: { canAutoBill: boolean }) {
  const tUi = useTranslations('settings');

  return (
    <div
      role="status"
      data-testid="billing-out-of-credits"
      className="flex gap-2.5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm text-foreground"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <p>
        <span className="font-medium">{tUi('m_8db4113242')}</span>
        {tUi('m_b50f533bf0')} {canAutoBill ? tUi('m_d479f037ba') : tUi('m_193494a6c1')}
      </p>
    </div>
  );
}

/** Stripe's portal, where the card is updated. Pending until the browser has left the page. */
function useBillingPortal(brandId: string) {
  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('settings');

  const { show } = useToast();
  const portal = useMutation({
    mutationFn: () =>
      openBillingPortal(brandId, { returnUrl: billingReturnUrl('section=billing') }),
    onSuccess: (session) => window.location.assign(session.url),
    onError: (error) =>
      show({
        title: tUi('m_13d745d533'),
        description: uiErrorMessage(error),
        variant: 'error',
      }),
  });
  return { open: () => portal.mutate(), redirecting: portal.isPending || portal.isSuccess };
}

/**
 * A declined renewal. Access holds while Stripe retries, so this informs rather than alarms: one
 * notice with the one action that fixes it. Stripe emails the owner as well.
 */
function PaymentFailedNotice({
  brandId,
  state,
}: {
  brandId: string;
  state: NonNullable<SelfServeBillingView['paymentFailed']>;
}) {
  const tUi = useTranslations('settings');

  const { open, redirecting } = useBillingPortal(brandId);
  return (
    <div
      role="status"
      data-testid="billing-payment-failed"
      className="flex flex-wrap items-center justify-between gap-3 py-4"
    >
      <p className="flex min-w-0 gap-2.5 text-sm text-foreground">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        {state === 'retrying' ? (
          <span>
            <span className="font-medium">{tUi('m_6cdf1da969')}</span>
            {tUi('m_22c6da9f9b')}
          </span>
        ) : (
          <span>
            <span className="font-medium">{tUi('m_9f4b776827')}</span>
            {tUi('m_42af7e900f')}
          </span>
        )}
      </p>
      <Button variant="outline" disabled={redirecting} aria-busy={redirecting} onClick={open}>
        {redirecting ? tUi('m_8ed3c2197f') : tUi('m_b1c7bbc2f2')}
      </Button>
    </div>
  );
}

function PaymentMethodRow({ brandId, view }: { brandId: string; view: SelfServeBillingView }) {
  const tUi = useTranslations('settings');
  const dateFormat = new Intl.DateTimeFormat(useLocale(), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const { open, redirecting } = useBillingPortal(brandId);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-2 text-sm text-foreground">
          <CreditCard className="size-4 text-muted-foreground" aria-hidden />
          <span data-testid="billing-card-status">
            {view.hasPaymentMethod ? tUi('m_5de09ce2f8') : tUi('m_4fd1ac2ecc')}
          </span>
        </span>
        {view.renewsAt ? (
          <Pill>
            <PillIndicator variant={view.cancelAtPeriodEnd ? 'warning' : 'success'} />
            {view.cancelAtPeriodEnd ? tUi('m_91856dcb7d') : tUi('m_78906379a6')}{' '}
            {dateFormat.format(new Date(view.renewsAt))}
          </Pill>
        ) : null}
      </div>
      {view.hasLiveSubscription || view.hasPaymentMethod ? (
        <Button variant="outline" disabled={redirecting} aria-busy={redirecting} onClick={open}>
          {redirecting ? tUi('m_8ed3c2197f') : tUi('m_32a48afeec')}
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">{tUi('m_8b7a2ffc26')}</p>
      )}
    </div>
  );
}
