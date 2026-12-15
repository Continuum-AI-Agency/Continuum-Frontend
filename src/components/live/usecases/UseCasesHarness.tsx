'use client';

// Dev harness (/live-usecases) for the use-case panels' screenshots: the real panel tabs, the real
// bar 2 (with "Nuevo creativo" on Fatiga creativa) and the real canvas, over a React Query cache
// seeded with invented panels (__fixtures__/panels.ts). Queries never fetch; nothing is written.
//
//   ?panel=picker|promo|weekly|fatigue|cost   ?lang=es|en   ?theme=dark   ?menu=1 (fatigue's menu)

import type { LiveCanvas, LiveUseCaseKey } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { ActiveBrandProvider } from '@/components/providers/ActiveBrandProvider';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { liveQueryKeys } from '@/lib/live/cache';
import { SaveCanvasDialog } from '../canvases/CanvasNameDialog';
import { LiveHeader } from '../header/LiveHeader';
import { LiveTabsInHeader } from '../header/LiveTabs';
import { NowPanel } from '../now/NowPanel';
import { LiveContextProvider } from '../shell/LiveContext';
import '../tokens.generated.css';
import {
  USECASE_HARNESS_BRAND_ID,
  usecasePanel,
  usecasePanelId,
  usecaseSignals,
  usecaseStatuses,
} from './__fixtures__/panels';
import { useCaseQueryKeys } from './api';

const BRAND = USECASE_HARNESS_BRAND_ID;
const USER = '00000000-0000-4000-8000-0000000000d1';
const KEYS: readonly LiveUseCaseKey[] = ['promo', 'weekly', 'fatigue', 'cost'];
/** The starters the tabs list first (the Backend's names, LIVE_STARTER_CANVASES). */
const STARTER_NAMES = {
  es: ['Pagos', 'Orgánico', 'Creativos'],
  en: ['Paid', 'Organic', 'Creatives'],
} as const;

function seeded(locale: 'es' | 'en') {
  const client = new QueryClient({
    defaultOptions: {
      queries: { enabled: false, retry: false, staleTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
  const panels = KEYS.map((key) => usecasePanel(key, locale));
  const starters: LiveCanvas[] = STARTER_NAMES[locale].map((name, index) => ({
    ...(panels[0]?.canvas as LiveCanvas),
    id: `00000000-0000-4000-8000-00000000b00${index + 1}`,
    name,
    moduleIds: [],
  }));
  client.setQueryData(liveQueryKeys.canvases(BRAND), {
    canvases: [...starters, ...panels.map((panel) => panel.canvas)],
  });
  for (const panel of panels)
    client.setQueryData(liveQueryKeys.canvas(BRAND, panel.canvas.id), panel);
  client.setQueryData(liveQueryKeys.now(BRAND), {
    ...usecasePanel('weekly', locale),
    canvas: { ...usecasePanel('weekly', locale).canvas, kind: 'now', name: 'Now', locked: false },
  });
  client.setQueryData(useCaseQueryKeys.list(BRAND), { usecases: usecaseStatuses() });
  client.setQueryData(useCaseQueryKeys.signals(BRAND, usecasePanelId('fatigue')), {
    signals: usecaseSignals(locale),
  });
  return client;
}

function Harness({ locale }: { locale: 'es' | 'en' }) {
  const params = useSearchParams();
  const panel = params.get('panel') ?? 'picker';
  const key = KEYS.find((k) => k === panel) ?? null;
  const [client] = useState(() => seeded(locale));
  const [canvasId, setCanvasId] = useState<string | null>(key ? usecasePanelId(key) : null);
  useEffect(() => {
    if (params.get('menu') !== '1') return;
    const timer = setTimeout(
      () => (document.querySelector('[data-testid="live-fatigue-action"]') as HTMLElement)?.click(),
      600,
    );
    return () => clearTimeout(timer);
  }, [params]);
  return (
    <QueryClientProvider client={client}>
      <ActiveBrandProvider
        activeBrandId={BRAND}
        brandSummaries={[]}
        user={null}
        permissions={[{ brand_profile_id: BRAND, role: 'owner' }]}
      >
        <SidebarProvider defaultOpen={false} className="min-h-0">
          <LiveContextProvider
            value={{ brandId: BRAND, canvasId, canvasLocked: true, offline: true }}
          >
            <div
              className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--live-chrome-app)] text-[var(--live-chrome-ink)]"
              data-testid="usecases-harness"
            >
              <div className="flex h-[43px] shrink-0 border-b border-[var(--live-chrome-line)] bg-[var(--live-surface)] px-[12px]">
                <LiveTabsInHeader onOpenCanvas={setCanvasId} />
              </div>
              <LiveHeader
                brandId={BRAND}
                userId={USER}
                initialNow={null}
                onOpenCanvas={setCanvasId}
                chatOpen={false}
                onChatOpenChange={() => undefined}
              />
              <div className="min-h-0 flex-1">
                <NowPanel />
              </div>
            </div>
            {panel === 'picker' ? (
              <SaveCanvasDialog
                brandId={BRAND}
                open
                onOpenChange={() => undefined}
                onSaved={setCanvasId}
              />
            ) : null}
          </LiveContextProvider>
        </SidebarProvider>
      </ActiveBrandProvider>
    </QueryClientProvider>
  );
}

export function UseCasesHarness({
  messages,
}: {
  messages: Record<'es' | 'en', AbstractIntlMessages>;
}) {
  const params = useSearchParams();
  const locale = params.get('lang') === 'en' ? 'en' : 'es';
  const dark = params.get('theme') === 'dark';
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.classList.toggle('light', !dark);
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    setMounted(true);
  }, [dark]);
  const now = useMemo(() => new Date('2026-12-01T12:00:00.000Z'), []);
  if (!mounted) return null;
  return (
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC" now={now}>
      <ToastProvider>
        <Harness locale={locale} />
      </ToastProvider>
    </NextIntlClientProvider>
  );
}
