import type { useTranslations } from 'next-intl';

type BillingTranslator = ReturnType<typeof useTranslations<'settings'>>;

import {
  type BillingOverview,
  type CreditPackOffer,
  PLAN_CODES,
  type PlanCatalogEntry,
  type PlanCode,
  PRODUCT_CODES,
  type ProductCode,
  planCodeSchema,
  usdToCredits,
} from '@continuum/contracts';
import { intlNumberLocale } from '@/lib/format/numberLocale';

// Pure mapping from the billing-api overview to what Settings → Billing renders. No React,
// no fetching — so every state the panel can be in is decided (and unit-tested) here.

const LIVE_SUBSCRIPTION_STATUSES = new Set(['active', 'trialing', 'past_due']);

const PRODUCT_FEATURES = {
  studio: 'billingStudio',
  organic_agent: 'billingOrganic',
  paid_media: 'billingPaidMedia',
  trends: 'billingTrends',
  mcp: 'billingMcp',
  listening: 'billingListening',
} as const satisfies Record<ProductCode, string>;

/** `payment_failed`: on the subscription, but Stripe is retrying a declined renewal. */
export type PlanStatus = 'active' | 'activating' | 'payment_failed' | 'available';
/**
 * `none` when the plan is the subscription's only one: cancelling lives in the Stripe portal.
 * `requires_organic`: Trends+ is an add-on to Organic and the brand has no Organic access.
 * `granted`: Continuum activated the plan's products off Stripe (admin or grandfathered grant).
 */
export type PlanAction = 'checkout' | 'add' | 'remove' | 'none' | 'requires_organic' | 'granted';

export type PlanCardView = {
  planCode: PlanCode;
  name: string;
  monthlyPriceUsd: number;
  priceLabel: string;
  features: string[];
  status: PlanStatus;
  action: PlanAction;
  /** The plan grants the product a gated page sent the user here for (`?need=`). */
  highlighted: boolean;
};

export type CanvasCreditsView = {
  availableCredits: number;
  includedCredits: number;
  includedUsedCredits: number;
  includedRemainingCredits: number;
  rolloverCredits: number;
  purchasedCredits: number;
  overageCredits: number;
  overageUsd: number;
  overageCapUsd: number | null;
  billsOverageToCard: boolean;
  periodEnd: string | null;
};

export type InvoiceRowView = {
  id: string;
  label: string;
  createdAt: string;
  amountLabel: string;
  status: string;
  href: string | null;
};

/** The owner's "Auto-bill overage to card" switch. */
export type AutoBillingView = {
  /** The live subscription carries the metered overage price (`overview.overageEnabled`). */
  enabled: boolean;
  /** The monthly ceiling auto-billing applies; null when there is no live subscription. */
  capUsd: number | null;
  /** Why the switch cannot be flipped, or null when the owner can flip it. */
  disabledReason: string | null;
};

export const AUTO_BILLING_NEEDS_PLAN =
  'Choose a plan first — auto-billing charges overage to the card on your subscription.';
export const AUTO_BILLING_PLAN_GRANTED =
  'Continuum activated your plan, so there is no card subscription to bill overage to. Buy credit packs to keep generating.';
export const AUTO_BILLING_CONTRACT =
  'Contract brands are billed through their agreement and never metered.';

/** The prepaid X API wallet: what X publishing and X analytics draw from. */
export type XWalletView = {
  balanceCredits: number;
  /** Plain posts left at 2 credits each (X's $0.015 × 1.15, rounded up). */
  postsLeft: number;
  autoBilling: AutoBillingView;
  creditPack: CreditPackOffer;
};

/** Credits a plain X post costs (X's $0.015 list price × 1.15, rounded up to whole credits). */
export const X_POST_CREDITS = 2;
/** Credits an X post carrying a link costs (X's $0.20 link rate × 1.15). */
export const X_LINK_POST_CREDITS = 23;

export type SelfServeBillingView = {
  kind: 'self_serve';
  hasLiveSubscription: boolean;
  /**
   * Credit packs are on sale: a live subscription, or Canvas held without one (grandfathered or
   * admin-granted brands, which are metered on packs alone).
   */
  canBuyCredits: boolean;
  cancelAtPeriodEnd: boolean;
  renewsAt: string | null;
  hasPaymentMethod: boolean;
  plans: PlanCardView[];
  credits: CanvasCreditsView;
  /** Nothing left and nothing billed to the card: generation is refused until the owner acts. */
  outOfCredits: boolean;
  /**
   * Stripe could not charge the renewal (`past_due`). `retrying`: access holds while Stripe
   * retries. `lapsed`: Stripe gave up (unpaid, stored as past_due) and the plan's products are off.
   */
  paymentFailed: 'retrying' | 'lapsed' | null;
  autoBilling: AutoBillingView;
  creditPack: CreditPackOffer;
  /** Null while billing-api predates the X wallet. */
  x: XWalletView | null;
  invoices: InvoiceRowView[];
};

export type ContractBillingView = {
  kind: 'contract';
  features: string[];
  autoBilling: AutoBillingView;
};

export type BillingView = SelfServeBillingView | ContractBillingView;

export function formatUsd(amount: number, currency = 'usd', locale = 'en-US'): string {
  return new Intl.NumberFormat(intlNumberLocale(locale), {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatCredits(credits: number, locale = 'en-US'): string {
  return credits.toLocaleString(intlNumberLocale(locale));
}

function featuresFor(
  products: readonly ProductCode[],
  includedCanvasCredits: number,
  t: BillingTranslator,
): string[] {
  const features = [...products]
    .sort((a, b) => PRODUCT_CODES.indexOf(a) - PRODUCT_CODES.indexOf(b))
    .map((product) => t(PRODUCT_FEATURES[product]));
  if (includedCanvasCredits > 0) {
    features.push(t('billingIncludedCredits', { count: includedCanvasCredits }));
  }
  return features;
}

function planAction(
  plan: PlanCode,
  livePlans: readonly PlanCode[] | null,
  hasOrganic: boolean,
): PlanAction {
  // billing-api answers 409 plan_required here; the card says so before the click.
  if (plan === 'trends_plus' && !hasOrganic && !livePlans?.includes(plan)) {
    return 'requires_organic';
  }
  if (!livePlans) return 'checkout';
  if (!livePlans.includes(plan)) return 'add';
  return livePlans.length > 1 ? 'remove' : 'none';
}

function toCreditsView(overview: BillingOverview): CanvasCreditsView {
  const { studioBucket, rolloverUsd, purchasedBalanceUsd, overageUsd } = overview.canvas;
  const includedCredits = studioBucket ? usdToCredits(studioBucket.includedUsd) : 0;
  const includedRemainingCredits = studioBucket
    ? usdToCredits(Math.max(studioBucket.includedUsd - studioBucket.consumedUsd, 0))
    : 0;
  const rolloverCredits = usdToCredits(rolloverUsd);
  const purchasedCredits = usdToCredits(purchasedBalanceUsd);
  return {
    availableCredits: includedRemainingCredits + rolloverCredits + purchasedCredits,
    includedCredits,
    includedUsedCredits: includedCredits - includedRemainingCredits,
    includedRemainingCredits,
    rolloverCredits,
    purchasedCredits,
    overageCredits: usdToCredits(overageUsd),
    overageUsd,
    overageCapUsd: studioBucket?.capUsd ?? null,
    billsOverageToCard: overview.hasPaymentMethod && studioBucket?.overageAction === 'bill',
    periodEnd: studioBucket?.periodEnd ?? null,
  };
}

/**
 * Past due, is the plan still on? Entitlements list no `plans` while past_due, but the grace
 * period keeps the plan's products active — gone once Stripe gives up (unpaid).
 */
function accessHeld(overview: BillingOverview, livePlans: readonly PlanCode[] | null): boolean {
  return (livePlans ?? []).some((planCode) => {
    const plan = overview.catalog.plans.find((candidate) => candidate.planCode === planCode);
    return plan?.products.every((product) => overview.entitlements.products.includes(product));
  });
}

/** Only the owner manages billing; billing-api enforces the same rule with a 403. */
export function isBrandOwner(
  permissions: readonly { brand_profile_id: string; role: string | null }[],
  brandId: string,
): boolean {
  return permissions.some(
    (permission) => permission.brand_profile_id === brandId && permission.role === 'owner',
  );
}

/** What a highlighted plan says it unlocks, per `?need=` product. */
const NEED_LABEL_KEYS = {
  studio: 'billingStudio',
  organic_agent: 'billingNeedOrganic',
  paid_media: 'billingNeedPaidMedia',
  trends: 'billingTrends',
  mcp: 'billingMcp',
  listening: 'billingNeedListening',
} as const;

export function getBillingNeedLabel(product: ProductCode, t: BillingTranslator): string {
  return t(NEED_LABEL_KEYS[product]);
}

export function toBillingView(
  overview: BillingOverview,
  need: ProductCode | null,
  { locale, t }: { locale: string; t: BillingTranslator },
): BillingView {
  const { entitlements, subscription } = overview;
  if (entitlements.billingModel === 'contract') {
    return {
      kind: 'contract',
      features: featuresFor(entitlements.products, 0, t),
      autoBilling: { enabled: false, capUsd: null, disabledReason: t('billingContractReason') },
    };
  }

  const liveSubscription =
    subscription && LIVE_SUBSCRIPTION_STATUSES.has(subscription.status) ? subscription : null;
  const livePlans = liveSubscription?.plans ?? null;
  const paymentFailed = liveSubscription?.status === 'past_due';
  const catalogOrder = (plan: PlanCode) => PLAN_CODES.indexOf(plan);
  // entitlements.plans lists only Stripe-billed plans; an admin grant shows up as products alone.
  const grantedOffStripe = (plan: PlanCatalogEntry) =>
    !livePlans?.includes(plan.planCode) &&
    plan.products.every((product) => entitlements.products.includes(product));
  const hasGrantedPlan = overview.catalog.plans.some(grantedOffStripe);
  const noSubscriptionReason = hasGrantedPlan
    ? t('billingPlanGrantedReason')
    : t('billingNeedsPlanReason');

  const plans = [...overview.catalog.plans]
    .sort((a, b) => catalogOrder(a.planCode) - catalogOrder(b.planCode))
    .map<PlanCardView>((plan) => ({
      planCode: plan.planCode,
      name: plan.displayName,
      monthlyPriceUsd: plan.monthlyPriceUsd,
      priceLabel: formatUsd(plan.monthlyPriceUsd, 'usd', locale),
      features: featuresFor(plan.products, plan.includedCanvasCredits, t),
      status: !livePlans?.includes(plan.planCode)
        ? entitlements.plans.includes(plan.planCode) || grantedOffStripe(plan)
          ? 'active'
          : 'available'
        : paymentFailed
          ? 'payment_failed'
          : entitlements.plans.includes(plan.planCode)
            ? 'active'
            : 'activating',
      action: grantedOffStripe(plan)
        ? 'granted'
        : planAction(
            plan.planCode,
            livePlans,
            entitlements.products.includes('organic_agent') ||
              Boolean(livePlans?.includes('organic_studio')),
          ),
      highlighted: need !== null && plan.products.includes(need),
    }));

  const credits = toCreditsView(overview);
  const canBuyCredits = liveSubscription !== null || entitlements.products.includes('studio');
  return {
    kind: 'self_serve',
    hasLiveSubscription: liveSubscription !== null,
    canBuyCredits,
    cancelAtPeriodEnd: liveSubscription?.cancelAtPeriodEnd ?? false,
    renewsAt: liveSubscription?.currentPeriodEnd ?? null,
    hasPaymentMethod: overview.hasPaymentMethod,
    plans,
    credits,
    outOfCredits: canBuyCredits && credits.availableCredits === 0 && !credits.billsOverageToCard,
    paymentFailed: !paymentFailed ? null : accessHeld(overview, livePlans) ? 'retrying' : 'lapsed',
    autoBilling: {
      enabled: overview.overageEnabled,
      capUsd: overview.overageCapUsd,
      disabledReason: liveSubscription ? null : noSubscriptionReason,
    },
    creditPack: overview.catalog.creditPack,
    // X credits pay for X publishing, so they are sold where the brand can publish organically
    // (a live plan, or an admin/grandfathered organic grant) — or already holds some.
    x:
      overview.x &&
      (liveSubscription !== null ||
        entitlements.products.includes('organic_agent') ||
        overview.x.balanceUsd > 0)
        ? {
            balanceCredits: usdToCredits(overview.x.balanceUsd),
            postsLeft: Math.floor(usdToCredits(overview.x.balanceUsd) / X_POST_CREDITS),
            autoBilling: {
              enabled: overview.x.overageEnabled,
              capUsd: overview.x.overageCapUsd,
              disabledReason: liveSubscription ? null : noSubscriptionReason,
            },
            creditPack: overview.catalog.xCreditPack ?? overview.catalog.creditPack,
          }
        : null,
    invoices: overview.invoices.map((invoice) => ({
      id: invoice.id,
      label: invoice.number ?? invoice.id,
      createdAt: invoice.createdAt,
      amountLabel: formatUsd(invoice.total / 100, invoice.currency, locale),
      status: invoice.status ?? 'unknown',
      href: invoice.hostedInvoiceUrl,
    })),
  };
}

// ── Waiting for the webhook ──────────────────────────────────────────────────────────────
// Stripe confirms a purchase before our webhook grants it: Checkout redirects back to
// /settings/billing?checkout=success|cancel, and a plan change returns as soon as
// the subscription is updated. Either way the panel polls the overview until the change is
// visible — bounded by CHANGE_POLL_WINDOW_MS, never forever.

export const CHANGE_POLL_INTERVAL_MS = 2_000;
export const CHANGE_POLL_WINDOW_MS = 60_000;

export type PendingBillingChange =
  | { kind: 'plan_added'; plan: PlanCode }
  | { kind: 'plan_removed'; plan: PlanCode }
  | { kind: 'credits_added'; purchasedCreditsBefore: number }
  | { kind: 'overage_changed'; enabled: boolean }
  | { kind: 'x_credits_added'; xCreditsBefore: number }
  | { kind: 'x_overage_changed'; enabled: boolean };

export type CheckoutReturn =
  | { outcome: 'cancel' }
  /** `sessionId` is Stripe's substituted `{CHECKOUT_SESSION_ID}`; null on an older return link. */
  | { outcome: 'success'; change: PendingBillingChange; sessionId: string | null };

const CHECKOUT_SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]+$/;

type SearchParamsLike = { get(name: string): string | null };

export function checkoutReturnParams(
  change: Extract<
    PendingBillingChange,
    { kind: 'plan_added' | 'credits_added' | 'x_credits_added' }
  >,
): { success: string; cancel: string } {
  const success = new URLSearchParams({ checkout: 'success' });
  if (change.kind === 'plan_added') success.set('plan', change.plan);
  else if (change.kind === 'x_credits_added')
    success.set('xbalance', String(change.xCreditsBefore));
  else success.set('balance', String(change.purchasedCreditsBefore));
  return {
    success: success.toString(),
    cancel: new URLSearchParams({ checkout: 'cancel' }).toString(),
  };
}

export function parseCheckoutReturn(params: SearchParamsLike): CheckoutReturn | null {
  const outcome = params.get('checkout');
  if (outcome === 'cancel') return { outcome: 'cancel' };
  if (outcome !== 'success') return null;

  const rawSessionId = params.get('session_id');
  const sessionId = rawSessionId && CHECKOUT_SESSION_ID.test(rawSessionId) ? rawSessionId : null;

  const plan = planCodeSchema.safeParse(params.get('plan'));
  if (plan.success) {
    return { outcome: 'success', change: { kind: 'plan_added', plan: plan.data }, sessionId };
  }

  const rawXBalance = params.get('xbalance');
  const xBalance = Number(rawXBalance);
  if (rawXBalance !== null && Number.isInteger(xBalance) && xBalance >= 0) {
    return {
      outcome: 'success',
      change: { kind: 'x_credits_added', xCreditsBefore: xBalance },
      sessionId,
    };
  }

  const rawBalance = params.get('balance');
  const balance = Number(rawBalance);
  if (rawBalance !== null && Number.isInteger(balance) && balance >= 0) {
    return {
      outcome: 'success',
      change: { kind: 'credits_added', purchasedCreditsBefore: balance },
      sessionId,
    };
  }
  return null;
}

// ── The printed receipt ──────────────────────────────────────────────────────────────────
// A Checkout return with a session id prints a receipt instead of toasting. It prints once
// Stripe says paid, our webhook has granted the purchase, and Stripe's invoice exists: the
// receipt then never promises something the panel does not show yet.

export type ReceiptPhase = 'processing' | 'printing' | 'complete' | 'delayed' | 'unavailable';

export function receiptPhase(input: {
  receipt: { paid: boolean; invoicePdf: string | null } | undefined;
  /** The receipt could not be read (billing-api refused or failed). */
  failed: boolean;
  /** Our webhook has granted the purchase. */
  settled: boolean;
  /** The CHANGE_POLL_WINDOW_MS wait ran out. */
  expired: boolean;
  /** The paper has finished feeding. */
  printed: boolean;
}): ReceiptPhase {
  const { receipt, failed, settled, expired, printed } = input;
  if (failed) return 'unavailable';
  const paid = receipt?.paid === true;
  if (paid && settled && (receipt.invoicePdf !== null || expired)) {
    return printed ? 'complete' : 'printing';
  }
  if (!expired) return 'processing';
  if (!paid) return 'unavailable';
  return printed ? 'delayed' : 'printing';
}

export function isChangeSettled(change: PendingBillingChange, overview: BillingOverview): boolean {
  switch (change.kind) {
    case 'plan_added':
      return overview.entitlements.plans.includes(change.plan);
    case 'plan_removed':
      return !overview.entitlements.plans.includes(change.plan);
    case 'credits_added':
      return usdToCredits(overview.canvas.purchasedBalanceUsd) > change.purchasedCreditsBefore;
    case 'overage_changed': {
      // The subscription flips at once; the studio bucket only once Stripe's webhook lands, and
      // that bucket is what the meter enforces and the sidebar widget reads.
      const studio = overview.entitlements.buckets.find((bucket) => bucket.bucket === 'studio');
      return (
        overview.overageEnabled === change.enabled &&
        (!studio || (studio.overageAction === 'bill') === change.enabled)
      );
    }
    case 'x_credits_added':
      return usdToCredits(overview.x?.balanceUsd ?? 0) > change.xCreditsBefore;
    case 'x_overage_changed':
      return overview.x?.overageEnabled === change.enabled;
  }
}
