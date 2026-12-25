// Invented, neutral data for the Live top-bar harness (page.dev.tsx): a demo brand, its starter
// panels and a few saved ones, sample counts and a sample credit balance. Nothing here is a real
// client, id or figure.

import type { LiveCanvas, LiveConnectionLight, LiveNowResponse } from '@continuum/contracts';
import type { BrandSummary } from '@/components/DashboardLayoutShell';
import type { SidebarBillingView } from '@/lib/billing/sidebarBilling';

export const TOPBAR_BRAND_ID = '00000000-0000-4000-8000-00000000b001';
export const TOPBAR_USER_ID = '00000000-0000-4000-8000-00000000c001';
/** The harness's clock: every relative time is read against it. */
export const TOPBAR_NOW = new Date('2026-12-01T13:00:00.000Z');

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const minutesAgo = (minutes: number) =>
  new Date(TOPBAR_NOW.getTime() - minutes * 60_000).toISOString();

export const TOPBAR_BRAND_NAME = 'Marca demo';
/** 60 characters, for the ellipsis check. */
export const TOPBAR_LONG_BRAND_NAME =
  'Marca de demostración con un nombre larguísimo para pruebas.';

export function brandSummaries(name: string): BrandSummary[] {
  return [
    { id: TOPBAR_BRAND_ID, name, completed: true, logoUrl: null },
    { id: id(9001), name: 'Otra marca', completed: true, logoUrl: null },
  ];
}

function canvas(n: number, name: string, extra: Partial<LiveCanvas> = {}): LiveCanvas {
  return {
    id: id(n),
    brandId: TOPBAR_BRAND_ID,
    name,
    kind: 'saved',
    locked: false,
    moduleIds: [],
    turn: 1,
    createdBy: TOPBAR_USER_ID,
    createdAt: minutesAgo(60 * 24 * 10),
    updatedAt: minutesAgo(12),
    boardVisibility: 'account',
    // The reader may switch who sees it (its maker, or the owner), so the chip opens a choice.
    mine: true,
    ...extra,
  };
}

/** The starter panels the Backend gives every brand (frozen, no maker). */
const starters = (locale: 'es' | 'en') => [
  canvas(101, locale === 'es' ? 'Canales pagos' : 'Paid channels', {
    createdBy: null,
    locked: true,
  }),
  canvas(102, locale === 'es' ? 'Orgánico' : 'Organic', { createdBy: null, locked: true }),
  canvas(103, locale === 'es' ? 'Creativos' : 'Creative', { createdBy: null, locked: true }),
];

export type TabsFixture = 'mockup' | 'starters' | 'one' | 'twelve';

/**
 * The panels for each state: `mockup` is the approved picture (starters, a frozen "Octubre" and
 * three more that do not fit at 1100px); `starters` is the "…" picture; `one` is Ahora alone;
 * `twelve` is Ahora and eleven more.
 */
export function tabsFixture(kind: TabsFixture, locale: 'es' | 'en'): LiveCanvas[] {
  // Starters are frozen, but the mockup draws no lock on them: they carry their own icons.
  const unlockedStarters = starters(locale).map((starter) => ({ ...starter, locked: false }));
  switch (kind) {
    case 'one':
      return [];
    case 'starters':
      return unlockedStarters;
    case 'mockup':
      return [
        ...unlockedStarters,
        canvas(201, locale === 'es' ? 'Octubre' : 'October', { locked: true }),
        canvas(
          202,
          locale === 'es' ? 'Lanzamiento de la temporada alta' : 'High season launch plan',
        ),
        canvas(203, locale === 'es' ? 'Revisión semanal' : 'Weekly review'),
        canvas(204, locale === 'es' ? 'Clientes nuevos' : 'New customers'),
      ];
    case 'twelve':
      return [
        ...unlockedStarters,
        ...Array.from({ length: 8 }, (_, index) =>
          canvas(301 + index, `${locale === 'es' ? 'Panel' : 'Board'} ${index + 1}`, {
            locked: index % 3 === 0,
          }),
        ),
      ];
  }
}

export function nowResponse(canvasId: string | null, list: LiveCanvas[]): LiveNowResponse {
  const open = canvasId ? list.find((entry) => entry.id === canvasId) : null;
  return {
    canvas: open ?? {
      id: id(1),
      brandId: TOPBAR_BRAND_ID,
      name: 'Now',
      kind: 'now',
      locked: false,
      moduleIds: [],
      turn: 3,
      createdBy: null,
      createdAt: minutesAgo(60 * 24 * 30),
      updatedAt: minutesAgo(4),
      boardVisibility: 'account',
    },
    modules: [],
  };
}

/** A sample balance: 12,500 credits left of 20,000. */
export const TOPBAR_BILLING: SidebarBillingView = {
  kind: 'metered',
  href: '/settings/billing',
  planLabel: 'Demo plan',
  remainingCredits: 12_500,
  includedRemainingCredits: 12_500,
  includedCredits: 20_000,
  rolloverCredits: 0,
  purchasedCredits: 0,
  periodEnd: null,
  autoBilling: { on: false },
  low: false,
  exhausted: false,
};

const light = (
  platform: string,
  es: string,
  en: string,
  color: LiveConnectionLight['color'],
): LiveConnectionLight => ({
  platform,
  label: { es, en },
  status: color === 'green' ? 'connected' : color === 'yellow' ? 'token_expired' : 'disconnected',
  color,
  reconnect: null,
});

/** Seven of nine connected, two needing a look. */
export const TOPBAR_LIGHTS: LiveConnectionLight[] = [
  light('meta_ads', 'Meta Ads', 'Meta Ads', 'green'),
  light('google_ads', 'Google Ads', 'Google Ads', 'green'),
  light('instagram', 'Instagram', 'Instagram', 'green'),
  light('facebook', 'Facebook', 'Facebook', 'green'),
  light('tiktok', 'TikTok', 'TikTok', 'green'),
  light('linkedin', 'LinkedIn', 'LinkedIn', 'green'),
  light('youtube', 'YouTube', 'YouTube', 'green'),
  light('tiktok_ads', 'TikTok Ads', 'TikTok Ads', 'yellow'),
  light('linkedin_ads', 'LinkedIn Ads', 'LinkedIn Ads', 'red'),
];
