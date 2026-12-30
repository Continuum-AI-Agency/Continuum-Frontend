import { z } from 'zod';

export * from './modelId';
export * from './usage';

/**
 * Self-serve billing contracts — the one model: prod `billing.*` (USD ledger).
 *
 * `billing.brand_products` is the access grid; `billing.get_brand_entitlements` is the
 * single read. Stripe writes it only through `stripe-billing-webhook` →
 * `billing.apply_stripe_projection`; admins and Contract clients write it directly.
 */

/** `listening` = brand mention monitoring, sold only as part of Trends+. */
export const PRODUCT_CODES = [
  'studio',
  'organic_agent',
  'paid_media',
  'trends',
  'mcp',
  'listening',
] as const;
export const productCodeSchema = z.enum(PRODUCT_CODES);
export type ProductCode = z.infer<typeof productCodeSchema>;

export const ADDON_CODES = [
  'provider_exa',
  'provider_serpapi',
  'provider_apify',
  'provider_x',
  'provider_firecrawl',
] as const;
export const addonCodeSchema = z.enum(ADDON_CODES);
export type AddonCode = z.infer<typeof addonCodeSchema>;

/**
 * The plans sold self-serve. Codes are the `billing.plan_definitions` keys. `trends_plus`
 * ($9.99/brand/month) is an add-on: billing-api sells it only to a brand with Organic access.
 */
export const PLAN_CODES = ['organic_studio', 'paid_media', 'trends_plus'] as const;
export const planCodeSchema = z.enum(PLAN_CODES);
export type PlanCode = z.infer<typeof planCodeSchema>;

/** 1 credit = $0.01 of billed usage (provider cost × 1.15, rounded up per generation). */
export const USD_PER_CREDIT = 0.01;
export const CREDIT_PACK_CREDITS = 1_000;
export const CREDIT_PACK_PRICE_USD = 10;
export const MAX_CREDIT_PACKS = 50;

export function usdToCredits(usd: number): number {
  return Math.floor(usd / USD_PER_CREDIT + 1e-6);
}

export const planCatalogEntrySchema = z
  .object({
    planCode: planCodeSchema,
    displayName: z.string().min(1),
    monthlyPriceUsd: z.number().nonnegative(),
    products: z.array(productCodeSchema).min(1),
    includedCanvasCredits: z.number().int().nonnegative(),
  })
  .strict();
export type PlanCatalogEntry = z.infer<typeof planCatalogEntrySchema>;

export const creditPackOfferSchema = z
  .object({
    credits: z.number().int().positive(),
    priceUsd: z.number().positive(),
    maxPacks: z.number().int().positive(),
  })
  .strict();
export type CreditPackOffer = z.infer<typeof creditPackOfferSchema>;

export const CREDIT_PACK_OFFER: CreditPackOffer = {
  credits: CREDIT_PACK_CREDITS,
  priceUsd: CREDIT_PACK_PRICE_USD,
  maxPacks: MAX_CREDIT_PACKS,
};

/**
 * Prepaid wallets. `canvas` is the original credit balance (packs, preloads, promo codes); `x`
 * prepays X API calls only (`brand_credit_balance.x_balance_usd`). X packs reuse the Canvas
 * pack numbers (1,000 credits / $10), so the webhook's amount check is one rule for both.
 */
export const CREDIT_WALLETS = ['canvas', 'x'] as const;
export const creditWalletSchema = z.enum(CREDIT_WALLETS);
export type CreditWallet = z.infer<typeof creditWalletSchema>;

/** `none` = never bought, `stripe` = self-serve, `contract` = billed off-Stripe (never metered or blocked). */
export const BILLING_MODELS = ['none', 'stripe', 'contract'] as const;
export const billingModelSchema = z.enum(BILLING_MODELS);
export type BillingModel = z.infer<typeof billingModelSchema>;

export const usageBucketSchema = z
  .object({
    bucket: z.enum(['agent', 'studio']),
    periodStart: z.string().datetime({ offset: true }),
    periodEnd: z.string().datetime({ offset: true }),
    includedUsd: z.number().nonnegative(),
    capUsd: z.number().nonnegative().nullable(),
    consumedUsd: z.number().nonnegative(),
    overageAction: z.enum(['bill', 'block']),
  })
  .strict();
export type UsageBucket = z.infer<typeof usageBucketSchema>;

/** Purchased packs + last period's rollover, in whole credits. */
export const creditBalanceSchema = z
  .object({
    totalCredits: z.number().int().nonnegative(),
    purchasedCredits: z.number().int().nonnegative(),
    rolloverCredits: z.number().int().nonnegative(),
  })
  .strict();
export type CreditBalance = z.infer<typeof creditBalanceSchema>;

/** Exactly the output of `billing.get_brand_entitlements(p_brand_id)`. */
export const brandEntitlementsSchema = z
  .object({
    brandId: z.string().uuid(),
    /** `free` | `contract` | the plan that funds the studio bucket (`organic_studio` wins over `paid_media`). */
    planCode: z.string().min(1),
    status: z.enum(['inactive', 'trialing', 'active', 'past_due', 'canceled']),
    billingModel: billingModelSchema,
    /** Self-serve plans currently on the brand's Stripe subscription. Empty for Contract. */
    plans: z.array(planCodeSchema),
    products: z.array(productCodeSchema),
    addons: z.array(addonCodeSchema),
    trendsTier: z.enum(['base', 'pro']).nullable(),
    buckets: z.array(usageBucketSchema),
    creditBalance: creditBalanceSchema,
  })
  .strict();
export type BrandEntitlements = z.infer<typeof brandEntitlementsSchema>;

/**
 * Exactly the output of `billing.payment_lock(p_brand_id)` (migration
 * 20261229150000_billing_payment_lock.sql). `locked`: the brand's card failed and its paid period
 * is over (owner decision 2026-12-29), so paid features and credit spends refuse with
 * `payment_required` until it pays; the webhook's `invoice.paid` unlocks it. `paidThrough` is the
 * end of the latest paid (or granted) period; `paymentFailedAt` is set only while locked.
 */
export const paymentLockSchema = z
  .object({
    brandId: z.string().uuid(),
    locked: z.boolean(),
    status: z.enum(['inactive', 'trialing', 'active', 'past_due', 'canceled']),
    billingModel: billingModelSchema,
    paymentFailedAt: z.string().nullable(),
    paidThrough: z.string().nullable(),
  })
  .strict();
export type PaymentLock = z.infer<typeof paymentLockSchema>;

/** `plan_code` of the brands kept on their tier-era access at go-live (owner decision 2026-09-22). */
export const GRANDFATHERED_PLAN_CODE = 'grandfathered';

/**
 * A grandfathered brand keeps its tier-era gates (Forge needs tier 3) on top of its products.
 * Contract and internal brands (internal reads as Contract) do not.
 */
export function keepsTierGate(
  entitlements: Pick<BrandEntitlements, 'planCode' | 'billingModel'>,
): boolean {
  return (
    entitlements.planCode === GRANDFATHERED_PLAN_CODE && entitlements.billingModel !== 'contract'
  );
}

export const billingSubscriptionViewSchema = z
  .object({
    id: z.string().min(1),
    status: z.string().min(1),
    plans: z.array(planCodeSchema),
    cancelAtPeriodEnd: z.boolean(),
    currentPeriodStart: z.string().datetime({ offset: true }).nullable(),
    currentPeriodEnd: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export type BillingSubscriptionView = z.infer<typeof billingSubscriptionViewSchema>;

/** PCI: amounts and links only — never card brand, last4, expiry or PAN. */
export const billingInvoiceViewSchema = z
  .object({
    id: z.string().min(1),
    number: z.string().nullable(),
    status: z.string().nullable(),
    currency: z.string().min(1),
    amountDue: z.number().int(),
    amountPaid: z.number().int(),
    total: z.number().int(),
    createdAt: z.string().datetime({ offset: true }),
    hostedInvoiceUrl: z.string().nullable(),
    invoicePdf: z.string().nullable(),
  })
  .strict();
export type BillingInvoiceView = z.infer<typeof billingInvoiceViewSchema>;

/** The Canvas meter for the current period, in USD (1 credit = $0.01 → `usdToCredits`). */
export const billingCanvasUsageSchema = z
  .object({
    studioBucket: usageBucketSchema.nullable(),
    rolloverUsd: z.number().nonnegative(),
    purchasedBalanceUsd: z.number().nonnegative(),
    /** Accrued metered overage this period. 0 until wave 2 adds `usage_events.overage_usd`. */
    overageUsd: z.number().nonnegative(),
  })
  .strict();
export type BillingCanvasUsage = z.infer<typeof billingCanvasUsageSchema>;

/** The prepaid X API wallet and its opt-in auto-billing, in USD (1 credit = $0.01). */
export const billingXWalletSchema = z
  .object({
    balanceUsd: z.number().nonnegative(),
    /** The live subscription carries the metered `X API usage` price. */
    overageEnabled: z.boolean(),
    /** The monthly X auto-billing ceiling; null without a live subscription. */
    overageCapUsd: z.number().nonnegative().nullable(),
  })
  .strict();
export type BillingXWallet = z.infer<typeof billingXWalletSchema>;

/** `GET /billing-api/brands/:id/overview` (owner only). */
export const billingOverviewSchema = z
  .object({
    brandId: z.string().uuid(),
    entitlements: brandEntitlementsSchema,
    hasPaymentMethod: z.boolean(),
    /**
     * The owner opted in to auto-billing Canvas overage to the card: the brand's live Stripe
     * subscription carries the metered overage price. Off → exhausted credits are refused
     * (402 `credits_exhausted`) until a pack is bought.
     */
    overageEnabled: z.boolean(),
    /**
     * The monthly overage ceiling opting in applies — the studio plan's
     * `studio_overage_cap_usd` (organic_studio wins over paid_media), whether or not the owner
     * has opted in yet. Null when there is no live subscription.
     */
    overageCapUsd: z.number().nonnegative().nullable(),
    subscription: billingSubscriptionViewSchema.nullable(),
    invoices: z.array(billingInvoiceViewSchema),
    canvas: billingCanvasUsageSchema,
    /** Optional only so this Frontend reads a billing-api deployed before the X wallet. */
    x: billingXWalletSchema.optional(),
    /** Plan cards come from `billing.plan_definitions`, never hardcoded. */
    catalog: z
      .object({
        plans: z.array(planCatalogEntrySchema),
        creditPack: creditPackOfferSchema,
        xCreditPack: creditPackOfferSchema.optional(),
      })
      .strict(),
    /** The Stripe mode of the key billing-api runs with (sandbox locally, live in prod). */
    livemode: z.boolean(),
  })
  .strict();
export type BillingOverview = z.infer<typeof billingOverviewSchema>;

const returnUrlSchema = z.string().url();

/** `POST /billing-api/brands/:id/checkout` — first plan purchase (Stripe Checkout, subscription mode). */
export const billingCheckoutRequestSchema = z
  .object({
    plans: z
      .array(planCodeSchema)
      .min(1)
      .max(PLAN_CODES.length)
      .refine((plans) => new Set(plans).size === plans.length, 'plans must be unique'),
    successUrl: returnUrlSchema,
    cancelUrl: returnUrlSchema,
  })
  .strict();
export type BillingCheckoutRequest = z.infer<typeof billingCheckoutRequestSchema>;

export const billingCheckoutResponseSchema = z
  .object({
    brandId: z.string().uuid(),
    url: z.string().url(),
    sessionId: z.string().min(1),
    customerId: z.string().min(1),
    plans: z.array(planCodeSchema),
  })
  .strict();
export type BillingCheckoutResponse = z.infer<typeof billingCheckoutResponseSchema>;

/** `POST /billing-api/brands/:id/plans` — add/remove a plan on the existing subscription (card on file). */
export const billingPlanChangeRequestSchema = z
  .object({
    add: planCodeSchema.optional(),
    remove: planCodeSchema.optional(),
  })
  .strict()
  .refine((body) => Boolean(body.add) !== Boolean(body.remove), 'exactly one of add or remove');
export type BillingPlanChangeRequest = z.infer<typeof billingPlanChangeRequestSchema>;

export const billingPlanChangeResponseSchema = z
  .object({
    brandId: z.string().uuid(),
    subscriptionId: z.string().min(1),
    status: z.string().min(1),
    plans: z.array(planCodeSchema),
  })
  .strict();
export type BillingPlanChangeResponse = z.infer<typeof billingPlanChangeResponseSchema>;

/**
 * `POST /billing-api/brands/:id/overage` — opt in/out of metered overage (owner only).
 * Adds or removes the metered price on the brand's live subscription; the studio bucket
 * switches to `bill` (up to the plan's cap) / `block` once Stripe's webhook lands. `meter: 'x'`
 * toggles X API auto-billing instead (`brand_subscriptions.x_overage_enabled`).
 */
export const billingOverageRequestSchema = z
  .object({ enabled: z.boolean(), meter: creditWalletSchema.optional() })
  .strict();
export type BillingOverageRequest = z.infer<typeof billingOverageRequestSchema>;

export const billingOverageResponseSchema = z
  .object({
    brandId: z.string().uuid(),
    subscriptionId: z.string().min(1),
    status: z.string().min(1),
    overageEnabled: z.boolean(),
  })
  .strict();
export type BillingOverageResponse = z.infer<typeof billingOverageResponseSchema>;

/**
 * `POST /billing-api/brands/:id/credits/checkout` — one-time credit packs ($10 / 1,000) for
 * the Canvas wallet, or the X API wallet with `wallet: 'x'`.
 */
export const billingCreditCheckoutRequestSchema = z
  .object({
    packs: z.number().int().min(1).max(MAX_CREDIT_PACKS),
    wallet: creditWalletSchema.optional(),
    successUrl: returnUrlSchema,
    cancelUrl: returnUrlSchema,
  })
  .strict();
export type BillingCreditCheckoutRequest = z.infer<typeof billingCreditCheckoutRequestSchema>;

export const billingCreditCheckoutResponseSchema = z
  .object({
    brandId: z.string().uuid(),
    url: z.string().url(),
    sessionId: z.string().min(1),
    customerId: z.string().min(1),
    packs: z.number().int().positive(),
    credits: z.number().int().positive(),
  })
  .strict();
export type BillingCreditCheckoutResponse = z.infer<typeof billingCreditCheckoutResponseSchema>;

/**
 * `POST /billing-api/brands/:id/credits/redeem` — a promo code, applied up front: Checkout for
 * as many packs as the code needs (CONTINUUM200 → 20 packs, $0 due). Answers with
 * `billingCreditCheckoutResponseSchema`.
 */
export const billingCreditRedeemRequestSchema = z
  .object({
    code: z.string().trim().min(1).max(64),
    successUrl: returnUrlSchema,
    cancelUrl: returnUrlSchema,
  })
  .strict();
export type BillingCreditRedeemRequest = z.infer<typeof billingCreditRedeemRequestSchema>;

/**
 * `GET /billing-api/brands/:id/checkout-sessions/:sessionId` — the receipt for one Checkout
 * purchase, read from Stripe. Amounts are minor units like the invoice view; lines are
 * pre-discount. `invoicePdf` is Stripe's own invoice, and can trail `paid` by a moment.
 * PCI: amounts and links only.
 */
export const billingCheckoutReceiptSchema = z
  .object({
    brandId: z.string().uuid(),
    sessionId: z.string().min(1),
    /** Paid, or nothing to pay (a 100% promo). */
    paid: z.boolean(),
    createdAt: z.string().datetime({ offset: true }),
    currency: z.string().min(1),
    lines: z.array(
      z
        .object({
          description: z.string(),
          quantity: z.number().int().nonnegative(),
          amount: z.number().int(),
        })
        .strict(),
    ),
    discount: z.number().int().nonnegative(),
    tax: z.number().int().nonnegative(),
    total: z.number().int(),
    invoiceNumber: z.string().nullable(),
    invoicePdf: z.string().nullable(),
  })
  .strict();
export type BillingCheckoutReceipt = z.infer<typeof billingCheckoutReceiptSchema>;

/** `POST /billing-api/brands/:id/portal` — Stripe Customer Portal (payment-method update). */
export const billingPortalRequestSchema = z.object({ returnUrl: returnUrlSchema }).strict();
export type BillingPortalRequest = z.infer<typeof billingPortalRequestSchema>;

export const billingPortalResponseSchema = z
  .object({
    brandId: z.string().uuid(),
    url: z.string().url(),
    customerId: z.string().min(1),
    portalSessionId: z.string().min(1),
  })
  .strict();
export type BillingPortalResponse = z.infer<typeof billingPortalResponseSchema>;

export const BILLING_API_ERROR_CODES = [
  'unauthorized',
  'billing_manager_required',
  'invalid_request',
  'route_not_found',
  'method_not_allowed',
  'contract_managed',
  'use_plan_change',
  'no_subscription',
  'plan_already_active',
  'plan_not_active',
  /** Removing the only plan — cancel from the Customer Portal instead. */
  'last_plan',
  /** Trends+ needs Organic access (any source); Organic Plus can't be removed under Trends+. */
  'plan_required',
  /** The session does not exist, or belongs to another brand's customer. */
  'checkout_session_not_found',
  /** No such promo code for this brand, or it is not for Canvas credits. */
  'promo_code_not_found',
  /** The promo code was already redeemed, expired, or needs more packs than allowed. */
  'promo_code_used',
  'stripe_not_configured',
  'billing_api_failed',
] as const;
export const billingApiErrorSchema = z
  .object({
    error: z.enum(BILLING_API_ERROR_CODES),
    message: z.string().optional(),
  })
  .passthrough();
export type BillingApiError = z.infer<typeof billingApiErrorSchema>;

/** Each product as the UI names it — what a 402 calls the thing the brand lacks. */
export const PRODUCT_DISPLAY_NAMES: Record<ProductCode, string> = {
  studio: 'AI Canvas (Organic Plus)',
  organic_agent: 'Organic Agent (Organic Plus)',
  paid_media: 'Performance Plus',
  trends: 'Trends',
  mcp: 'MCP connector',
  listening: 'Brand listening (Trends+)',
};

/** What unblocks a 402: a plan to add, credits to buy, or someone to talk to. */
export const BILLING_PAYMENT_REQUIRED_ACTIONS = [
  'upgrade_plan',
  'buy_credits',
  'contact_us',
  /** The card failed: open the billing portal to pay the open invoice or change the card. */
  'update_payment',
] as const;
export const billingPaymentRequiredActionSchema = z.enum(BILLING_PAYMENT_REQUIRED_ACTIONS);
export type BillingPaymentRequiredAction = z.infer<typeof billingPaymentRequiredActionSchema>;

/**
 * HTTP 402 body for a server-gated product or an exhausted Canvas balance. Every field a client
 * needs to show the refusal is on it — the brand it is about, the product in the UI's words, a
 * sentence a person can read and the move that unblocks it — because a bare
 * `{ error, product, planCode }` reached two real customers as a silent empty chat
 * (PP-L4-jaina-402-for-two-customer-accounts). `billingPaymentRequiredOf` composes it, so the
 * Backend's gates and any client reading the body agree on the words.
 */
export const billingPaymentRequiredSchema = z
  .object({
    /**
     * `payment_required`: the brand is locked for non-payment (`billing.payment_lock`): its card
     * failed and its paid period is over, so every paid feature and every credit spend refuses
     * until it pays, whatever its plan or balance.
     */
    error: z.enum(['product_required', 'credits_exhausted', 'payment_required']),
    product: productCodeSchema,
    planCode: planCodeSchema.nullable(),
    /** The brand the gate refused; null when the refusal was not about one brand. */
    brandId: z.string().nullable(),
    /** The product as the UI names it (`PRODUCT_DISPLAY_NAMES`). */
    productName: z.string().min(1),
    /** What is missing and what unblocks it, as a person reads it. */
    message: z.string().min(1),
    /** The move that unblocks it; `planCode` is the plan to add when the kind is `upgrade_plan`. */
    action: z
      .object({
        kind: billingPaymentRequiredActionSchema,
        planCode: planCodeSchema.nullable(),
      })
      .strict(),
    /** `payment_required` only: the end of the last paid period (null when none was paid). */
    paidThrough: z.string().nullable().optional(),
    /** `payment_required` only: when the payment that has not been settled failed. */
    paymentFailedAt: z.string().nullable().optional(),
  })
  .strict();
export type BillingPaymentRequired = z.infer<typeof billingPaymentRequiredSchema>;

/** The facts a 402 is made from; `billingPaymentRequiredOf` fills the words and the action. */
export type BillingPaymentRequiredInput = Pick<
  BillingPaymentRequired,
  'error' | 'product' | 'planCode'
> & {
  brandId?: string | null;
  /** The language of the sentence: the brand's (`payment_required` is written in both). */
  locale?: 'es' | 'en';
  paidThrough?: string | null;
  paymentFailedAt?: string | null;
};

/** The payment_required sentence, in the brand's language (product UI Spanish uses «tú»). */
const PAYMENT_REQUIRED_MESSAGE = {
  es: 'El último pago de la suscripción de esta marca no se pudo cobrar y su periodo pagado terminó. Actualiza el método de pago para volver a usar las funciones pagas y los créditos.',
  en: "This brand's last subscription payment failed and its paid period has ended. Update the payment method to use paid features and credits again.",
} as const;

/** The self-serve plans as the UI names them. */
export const PLAN_DISPLAY_NAMES: Record<PlanCode, string> = {
  organic_studio: 'Organic Plus',
  paid_media: 'Performance Plus',
  trends_plus: 'Trends+',
};

/** The one composition of a 402 body: the same words on every gate. */
export const billingPaymentRequiredOf = (
  input: BillingPaymentRequiredInput,
): BillingPaymentRequired => {
  const productName = PRODUCT_DISPLAY_NAMES[input.product];
  const planName = input.planCode ? PLAN_DISPLAY_NAMES[input.planCode] : null;
  if (input.error === 'payment_required') {
    // No plan to add: the brand keeps its plan, it has to pay for it.
    return {
      error: 'payment_required',
      product: input.product,
      planCode: null,
      brandId: input.brandId ?? null,
      productName,
      message: PAYMENT_REQUIRED_MESSAGE[input.locale ?? 'en'],
      action: { kind: 'update_payment', planCode: null },
      paidThrough: input.paidThrough ?? null,
      paymentFailedAt: input.paymentFailedAt ?? null,
    };
  }
  if (input.error === 'credits_exhausted') {
    return {
      error: 'credits_exhausted',
      product: input.product,
      planCode: input.planCode,
      brandId: input.brandId ?? null,
      productName,
      message:
        'This brand is out of Canvas credits. Buy a credit pack or add a card to keep generating.',
      action: { kind: 'buy_credits', planCode: input.planCode },
    };
  }
  return {
    error: 'product_required',
    product: input.product,
    planCode: input.planCode,
    brandId: input.brandId ?? null,
    productName,
    message: planName
      ? `This brand's plan does not include ${productName}. Add the ${planName} plan to use it.`
      : `This brand's plan does not include ${productName}. Contact us to add it.`,
    action: planName
      ? { kind: 'upgrade_plan', planCode: input.planCode }
      : { kind: 'contact_us', planCode: null },
  };
};

/* -- Admin access grid: admin-list-users, admin-workflow-library, admin-update-access -- */

/** Mirrors the `billing.brand_products.source` check constraint. */
export const PRODUCT_SOURCES = [
  'stripe',
  'admin',
  'contract',
  'trial',
  'onboarding_pending',
] as const;
export const productSourceSchema = z.enum(PRODUCT_SOURCES);
export type ProductSource = z.infer<typeof productSourceSchema>;

export const adminProductGrantSchema = z
  .object({ product: productCodeSchema, source: productSourceSchema })
  .strict();
export type AdminProductGrant = z.infer<typeof adminProductGrantSchema>;

/** One brand's access as the admin panel shows it: active products and where each came from. */
export const adminBrandAccessSchema = z
  .object({
    billingModel: billingModelSchema,
    planCode: z.string().min(1),
    /** Plans on the brand's Stripe subscription (`plan_codes`), shown read-only. */
    plans: z.array(planCodeSchema),
    status: brandEntitlementsSchema.shape.status,
    products: z.array(adminProductGrantSchema),
    /** Created by a staff account (@continuumai.agency, @trycontinuum.ai). */
    internalAuthored: z.boolean().optional(),
    /** Staff-created and not marked a client brand: every product, never metered. */
    internal: z.boolean().optional(),
    /** Purchased + granted + rollover Canvas credits. */
    canvasCredits: z.number().int().nonnegative().optional(),
  })
  .strict();
export type AdminBrandAccess = z.infer<typeof adminBrandAccessSchema>;

/** The largest Canvas-credit grant one admin action may make. */
export const ADMIN_CREDIT_GRANT_MAX_USD = 1000;

/**
 * A grant at or above this many credits ($100) is called out as large before it is
 * confirmed, on the admin page and in the admin MCP, so an extra zero is caught.
 */
export const ADMIN_CREDIT_LARGE_GRANT_CREDITS = 10_000;

/** What "Full access" turns on: every product, Trends Pro, and the providers Trends Pro uses. */
export const FULL_ACCESS_ADDONS = ['provider_exa', 'provider_serpapi', 'provider_apify'] as const;

export const adminAccessUpdateRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    products: z.partialRecord(productCodeSchema, z.boolean()).optional(),
    contract: z.boolean().optional(),
    /** Every product (source admin), Trends Pro and FULL_ACCESS_ADDONS. Canvas stays metered. */
    fullAccess: z.literal(true).optional(),
    /** Canvas credits to add, in USD (1 credit = $0.01). They never expire. Needs a reason. */
    addCreditsUsd: z.number().positive().max(ADMIN_CREDIT_GRANT_MAX_USD).optional(),
    /** Staff-created brands only: true = a client brand (metered), false = internal again. */
    client: z.boolean().optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine(
    (body) =>
      body.contract !== undefined ||
      body.fullAccess !== undefined ||
      body.addCreditsUsd !== undefined ||
      body.client !== undefined ||
      Object.keys(body.products ?? {}).length > 0,
    'nothing to change: send products, contract, fullAccess, addCreditsUsd and/or client',
  )
  .refine(
    (body) => body.addCreditsUsd === undefined || (body.reason ?? '').length > 0,
    'a credit grant needs a reason',
  );
export type AdminAccessUpdateRequest = z.infer<typeof adminAccessUpdateRequestSchema>;

const productStateSchema = z
  .object({
    active: z.boolean(),
    source: productSourceSchema,
    tier: z.enum(['base', 'pro']).nullable().optional(),
  })
  .strict();
const addonStateSchema = z.object({ active: z.boolean(), source: productSourceSchema }).strict();
const contractStateSchema = z
  .object({ billingModel: z.string(), planCode: z.string(), status: z.string() })
  .strict();

/** One audited change; `before` is null when no row existed. */
export const adminAccessChangeSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('contract'),
      before: contractStateSchema.nullable(),
      after: contractStateSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('product'),
      product: productCodeSchema,
      before: productStateSchema.nullable(),
      after: productStateSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('addon'),
      addon: addonCodeSchema,
      before: addonStateSchema.nullable(),
      after: addonStateSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('credits'),
      deltaUsd: z.number().positive(),
      balanceUsd: z.number(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('client'),
      before: z.boolean(),
      after: z.boolean(),
    })
    .strict(),
]);
export type AdminAccessChange = z.infer<typeof adminAccessChangeSchema>;

export const adminAccessUpdateResponseSchema = z
  .object({
    ok: z.literal(true),
    brandId: z.string().uuid(),
    changes: z.array(adminAccessChangeSchema),
    access: adminBrandAccessSchema,
    entitlements: brandEntitlementsSchema,
    /**
     * Present when the request turned on studio / organic_agent (or full access): whether
     * `billing.ensure_admin_plan_period` opened the brand's Organic Plus period, and why not.
     */
    planPeriod: z
      .object({
        opened: z.boolean(),
        reason: z.string(),
        periodStart: z.string().optional(),
        periodEnd: z.string().optional(),
      })
      .strict()
      .optional(),
    note: z.string().optional(),
  })
  .strict();
export type AdminAccessUpdateResponse = z.infer<typeof adminAccessUpdateResponseSchema>;

/**
 * 409 refusals from admin-update-access. `stripe_managed`: the toggle would overwrite an
 * active Stripe-sourced product (allowed only on a Contract brand). `billing_not_live`:
 * PostgREST does not expose `billing` yet (PGRST106) — nothing was written. `not_staff_brand`:
 * `client` was sent for a brand no staff account created.
 */
export const ADMIN_ACCESS_REFUSALS = [
  'stripe_managed',
  'billing_not_live',
  'not_staff_brand',
] as const;
export const adminAccessRefusalSchema = z
  .object({
    error: z.enum(ADMIN_ACCESS_REFUSALS),
    product: productCodeSchema.optional(),
    message: z.string(),
  })
  .strict();
export type AdminAccessRefusal = z.infer<typeof adminAccessRefusalSchema>;
