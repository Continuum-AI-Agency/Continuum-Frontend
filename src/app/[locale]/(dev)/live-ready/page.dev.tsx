import { cookies } from 'next/headers';
import { connection } from 'next/server';
import type { AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Suspense } from 'react';
import { hintNamesBrand, LIVE_CANVAS_HINT_COOKIE } from '@/lib/live/canvasHint';
import type { LiveServerRead } from '@/lib/live/serverRead';
import { PERF_BRAND_ID, perfNow } from '../live-perf/perfCanvas';
import { LiveReadyBoard } from './LiveReadyBoard';

// Dev-only: the time until the Live canvas is ready, first visit and revisit, measured by
// scripts/live/canvas-ready.bench.ts. The page takes /dashboard's Now path as it is
// (dashboard/page.tsx): await the Backend's Now read on a first visit; stream the shell and hand
// the read down when the browser keeps a canvas for the brand. The Backend is a stand-in that
// answers the invented 50-module canvas (live-perf/perfCanvas.ts) after `?backend=` ms. The client
// is NowPanel with what LiveShell mounts on its canvas path (priming, the browser-kept canvas).
// `?ahora=1` serves the canvas with Ahora's plan, as the Backend serves Now since 2026-12-29.
// `page.dev.tsx` is a page extension only in development (next.config.ts).

const SCOPES = ['common', 'dashboard'] as const;

type Params = { backend?: string; ahora?: string };

async function backendNowRead(ms: number, ahora: boolean): Promise<LiveServerRead> {
  await new Promise((resolve) => setTimeout(resolve, ms));
  return { kind: 'ready', now: perfNow({ ahora }) };
}

async function Harness({ searchParams }: { searchParams: Promise<Params> }) {
  await connection();
  const [params, cookieStore, messages] = await Promise.all([
    searchParams,
    cookies(),
    getMessages({ locale: 'en' }),
  ]);
  const picked: AbstractIntlMessages = {};
  for (const scope of SCOPES) {
    const value = messages[scope];
    if (value && typeof value === 'object') picked[scope] = value;
  }
  const nowRead = backendNowRead(Number(params.backend ?? 1500), params.ahora === '1');
  const kept = hintNamesBrand(cookieStore.get(LIVE_CANVAS_HINT_COOKIE)?.value, PERF_BRAND_ID);
  const live = kept ? null : await nowRead;
  return (
    <LiveReadyBoard
      messages={picked}
      initialNow={live?.kind === 'ready' ? live.now : null}
      serverReads={live ? undefined : { now: nowRead }}
    />
  );
}

export default function LiveReadyPage(props: { searchParams: Promise<Params> }) {
  return (
    <Suspense fallback={null}>
      <Harness searchParams={props.searchParams} />
    </Suspense>
  );
}
