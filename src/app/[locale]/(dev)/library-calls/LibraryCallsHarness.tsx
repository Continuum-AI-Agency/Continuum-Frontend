'use client';

// «Llamadas» in the Library, screen by screen (the approved mockups L1 to L5), drawn by the real
// components on an invented brand: the list, the search, a call with its words, the retention
// setting mid-change, and a call whose words are gone. Stand-ins: the Backend (an in-page fake of
// the call library routes, ../../../../components/library/calls/__fixtures__/library.ts) and the
// app around the section (the nav column, the brand and tabs, the rail's other rows), which this
// change does not touch. Nothing leaves the browser; no real brand or figure.
//
//   ?s=l1|l2|l3|l4|l5   the screen
//   ?n=50               the list with that many calls (the speed check)
//   ?delay=ms           the fake Backend's answer time

import type { CallLibraryRow } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Calendar,
  ChevronDown,
  Film,
  Folder,
  FolderPlus,
  Hammer,
  HardDrive,
  Image,
  Images,
  Layers2,
  LayoutGrid,
  LayoutTemplate,
  PackageOpen,
  Radio,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  TrendingUp,
  Type,
  Workflow,
} from '@/components/icons';
import {
  FIX_CALL_KICKOFF,
  FIX_CALL_REVIEW,
  FIX_LIB_BRAND,
  FIX_LIB_BRAND_NAME,
  FIX_LIB_CALLS,
  FIX_LIB_NOW,
  fixCallLibraryApi,
} from '@/components/library/calls/__fixtures__/library';
import { CallLibraryApiProvider } from '@/components/library/calls/api';
import { CallsSection } from '@/components/library/calls/CallsSection';
import { CallsSidebarGroup } from '@/components/library/calls/CallsSidebarGroup';
import '@/components/live/tokens.generated.css';

type Screen = 'l1' | 'l2' | 'l3' | 'l4' | 'l5';
const SCREENS: readonly Screen[] = ['l1', 'l2', 'l3', 'l4', 'l5'];

const BROWSE = [
  [LayoutGrid, 'Inicio'],
  [Image, 'Imágenes'],
  [Film, 'Videos'],
  [Sparkles, 'Lienzo'],
  [Layers2, 'Elementos'],
  [PackageOpen, 'Archivos originales'],
  [LayoutTemplate, 'Plantillas'],
  [ShieldAlert, 'Necesita revisión'],
  [HardDrive, 'Todo'],
  [Type, 'Tipografía'],
  [Workflow, 'Flujos'],
] as const;

/** `n` invented calls for the speed check: the eight of the screens, then weekly reviews back in time. */
function manyCalls(n: number): CallLibraryRow[] {
  const out = [...FIX_LIB_CALLS];
  const base = FIX_LIB_CALLS[3] as CallLibraryRow;
  for (let i = out.length; i < n; i += 1) {
    const at = new Date(
      Date.parse('2026-09-01T18:00:00.000Z') - (i - 8) * 86_400_000,
    ).toISOString();
    out.push({
      ...base,
      id: `00000000-0000-4000-8000-${String(100_000_000_000 + i).slice(-12)}`,
      occurredAt: at,
      endedAt: null,
      words: { state: 'gone', at: '2026-12-01T10:20:00.000Z', reason: 'retention', byName: null },
    });
  }
  return out.slice(0, n);
}

function Shell({ children, count }: { children: React.ReactNode; count: number }) {
  return (
    <div className="fixed inset-0 flex bg-background text-foreground">
      <nav className="flex w-[52px] shrink-0 flex-col items-center gap-1.5 border-r border-[var(--live-chrome-line)] bg-sidebar py-2.5">
        <div className="mb-2 grid size-7 place-items-center rounded-lg bg-[var(--live-chrome-accent)] text-[13px] font-extrabold text-white">
          C
        </div>
        {[Radio, TrendingUp, Sprout, Hammer, Images, Calendar, Sparkles, Search].map(
          (Icon, index) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed stand-in column
              key={index}
              className={
                index === 4
                  ? 'grid size-[34px] place-items-center rounded-[9px] bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]'
                  : 'grid size-[34px] place-items-center rounded-[9px] text-foreground/60'
              }
            >
              <Icon className="size-[18px]" />
            </div>
          ),
        )}
        <div className="flex-1" />
        <div className="grid size-[34px] place-items-center text-foreground/60">
          <SlidersHorizontal className="size-[18px]" />
        </div>
        <div className="size-7 rounded-full bg-gradient-to-br from-orange-300 to-pink-400" />
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-[43px] shrink-0 items-end gap-1 border-b border-border px-4">
          <span className="mr-3.5 inline-flex items-center gap-[7px] self-center text-[13px] font-semibold">
            <span className="grid size-5 place-items-center rounded-md bg-gradient-to-br from-orange-400 to-rose-500 text-[9px] font-extrabold text-white">
              SF
            </span>
            {FIX_LIB_BRAND_NAME}
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </span>
          <span className="-mb-px border-b-2 border-primary px-3 py-2 text-sm font-medium">
            Media
          </span>
          <span className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground">
            Inspiration
          </span>
        </div>
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-56 shrink-0 flex-col border-r border-border/50 bg-muted/30 px-2.5 pt-2">
            <div className="px-2 pt-1 pb-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Explorar
              </span>
            </div>
            {BROWSE.map(([Icon, label]) => (
              <div key={label} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                {label}
              </div>
            ))}
            <CallsSidebarGroup lang="es" selected count={count} onOpen={() => undefined} />
            <div className="mt-3 flex items-center justify-between px-2 pb-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Vistas guardadas
              </span>
              <BookmarkPlus className="size-4 text-muted-foreground" />
            </div>
            <p className="px-2 py-1 text-xs text-muted-foreground/70">
              Aún no hay vistas guardadas.
            </p>
            <div className="mt-3 flex items-center justify-between px-2 pb-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Colecciones
              </span>
              <FolderPlus className="size-4 text-muted-foreground" />
            </div>
            <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm">
              <Folder className="size-4 shrink-0 text-muted-foreground" />
              Fotos de clases
            </div>
          </aside>
          <div className="relative flex min-w-0 flex-1 flex-col gap-[var(--app-shell-gap)] overflow-y-auto p-[var(--card-pad)]">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

function Screen() {
  const params = useSearchParams();
  const asked = params.get('s') as Screen | null;
  const screen: Screen = asked && SCREENS.includes(asked) ? asked : 'l1';
  const n = Number(params.get('n') ?? '0');
  const delayMs = Number(params.get('delay') ?? '0');
  const calls = useMemo(() => (n > 8 ? manyCalls(Math.min(n, 500)) : FIX_LIB_CALLS), [n]);
  const api = useMemo(() => fixCallLibraryApi({ calls, delayMs }), [calls, delayMs]);
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    [],
  );
  const [open, setOpen] = useState<{ callId: string | null; at: number | null }>(() =>
    screen === 'l3'
      ? { callId: FIX_CALL_REVIEW, at: 492 }
      : screen === 'l5'
        ? { callId: FIX_CALL_KICKOFF, at: null }
        : { callId: params.get('call'), at: null },
  );
  return (
    <QueryClientProvider client={client}>
      <CallLibraryApiProvider value={api}>
        <Shell count={calls.length}>
          <CallsSection
            brandId={FIX_LIB_BRAND}
            brandName={FIX_LIB_BRAND_NAME}
            lang="es"
            brandRole="owner"
            callId={open.callId}
            atSeconds={open.at}
            onNavigate={(callId, at) => setOpen({ callId, at: at ?? null })}
            onOpenBoard={() => undefined}
            now={() => FIX_LIB_NOW}
            initial={
              screen === 'l2'
                ? { q: 'descuento' }
                : screen === 'l4'
                  ? {
                      retentionOpen: true,
                      retentionChoice: { retainDays: 14, scope: 'words', understood: true },
                    }
                  : undefined
            }
          />
        </Shell>
      </CallLibraryApiProvider>
    </QueryClientProvider>
  );
}

export function LibraryCallsHarness({
  messages,
  locale,
}: {
  messages: AbstractIntlMessages;
  locale: 'es' | 'en';
}) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="America/Mexico_City">
      <Screen />
    </NextIntlClientProvider>
  );
}
