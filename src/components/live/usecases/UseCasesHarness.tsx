'use client';

// Dev harness (/live-usecases) for the use-case panels' screenshots: the real panel tabs, the real
// bar 2 (with "Nuevo creativo" on Fatiga creativa) and the real canvas, over a React Query cache
// seeded with invented panels (__fixtures__/panels.ts). Queries never fetch; nothing is written.
//
//   ?panel=picker|promo|weekly|fatigue|cost|paid|creative|organic   ?lang=es|en
//   ?side=chat (the chat's first-question guide) | question (one context question) beside the canvas   ?theme=dark   ?menu=1 (fatigue's menu)

import type { ContextQuestion, LiveUseCaseKey } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { ActiveBrandProvider } from '@/components/providers/ActiveBrandProvider';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { liveQueryKeys } from '@/lib/live/cache';
import { SaveCanvasDialog } from '../canvases/CanvasNameDialog';
import { ChatGuide } from '../composer/ChatGuide';
import { chatCopy } from '../composer/copy';
import { QuestionCard } from '../context/QuestionCard';
import { LiveHeader } from '../header/LiveHeader';
import { LiveTabsInHeader } from '../header/LiveTabs';
import { NowPanel } from '../now/NowPanel';
import { LiveContextProvider } from '../shell/LiveContext';
import '../tokens.generated.css';
import {
  STARTER_PANEL_KEYS,
  type StarterPanelKey,
  starterPanel,
  starterPanelId,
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
function seeded(locale: 'es' | 'en') {
  const client = new QueryClient({
    defaultOptions: {
      queries: { enabled: false, retry: false, staleTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
  const panels = KEYS.map((key) => usecasePanel(key, locale));
  const starters = STARTER_PANEL_KEYS.map((key) => starterPanel(key, locale));
  client.setQueryData(liveQueryKeys.canvases(BRAND), {
    canvases: [...starters, ...panels].map((panel) => panel.canvas),
  });
  for (const panel of [...starters, ...panels])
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

/** An invented context question, as the Backend asks it (App/live/context/probes.ts). */
function harnessQuestion(locale: 'es' | 'en'): ContextQuestion {
  const es = locale === 'es';
  return {
    key: 'margin',
    question: {
      es: '¿Cuánto ganas por cada venta, después de costos?',
      en: 'How much do you make on each sale, after costs?',
    },
    options: [
      { es: 'Menos de $500', en: 'Under $500' },
      { es: '$500 a $1.500', en: '$500 to $1,500' },
      { es: 'Más de $1.500', en: 'Over $1,500' },
    ],
    why: es
      ? 'Sin el margen no se puede saber cuánto conviene pagar por un cliente.'
      : 'Without the margin there is no telling how much a customer is worth paying for.',
    foundWhileReading: es
      ? 'Tus anuncios optimizan a formularios; no encontré precios ni margen.'
      : 'Your ads optimize for forms; I found no prices or margin.',
    factTemplate: es ? 'El margen por venta es {answer}.' : 'The margin per sale is {answer}.',
  };
}

function Harness({ locale }: { locale: 'es' | 'en' }) {
  const params = useSearchParams();
  const panel = params.get('panel') ?? 'picker';
  const key = KEYS.find((k) => k === panel) ?? null;
  const side =
    params.get('side') === 'chat' ? 'chat' : params.get('side') === 'question' ? 'question' : null;
  const starter = STARTER_PANEL_KEYS.find((k): k is StarterPanelKey => k === panel) ?? null;
  const [client] = useState(() => seeded(locale));
  const [canvasId, setCanvasId] = useState<string | null>(
    starter ? starterPanelId(starter) : key ? usecasePanelId(key) : null,
  );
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
              <div className="flex min-h-0 flex-1">
                <div className="min-h-0 min-w-0 flex-1">
                  <NowPanel />
                </div>
                {side ? (
                  <aside
                    className="w-[360px] shrink-0 overflow-y-auto border-l border-[var(--live-chrome-line)] bg-[var(--live-surface)] p-3.5"
                    data-testid="usecases-harness-side"
                  >
                    {side === 'chat' ? (
                      <ChatGuide copy={chatCopy(locale).guide} onAsk={() => undefined} />
                    ) : (
                      <QuestionCard brandId={BRAND} question={harnessQuestion(locale)} />
                    )}
                  </aside>
                ) : null}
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
