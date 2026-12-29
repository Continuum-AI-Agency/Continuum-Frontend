'use client';

// The planner in Live drawn with the real components on invented data: «Publicaciones que no
// salieron» in the real module frame (one row per case, the planner's words and button, the
// reschedule window on the TikTok row), Jaina's Ejecutar card for a planner fix (approve, apply,
// re-read, «Aplicado»), and «Esta semana en el planner». Stand-in: the Backend. The reschedule and
// executions routes are answered in the page; nothing leaves the browser.
//
//   ?shot=l1|l3|l4   which screen
//   ?lang=es|en      the brand's language

import {
  type AlertData,
  type CalendarData,
  type Execution,
  type ExecutionStep,
  executionStepCredits,
  type LiveExecutionPlanFrame,
  type LiveModule,
  liveExecutionsHttpPath,
  type PlannerFailure,
  type PublishFailureNotice,
  plannerDraftHref,
  plannerFailureActionLabel,
  plannerFailureSentence,
  readStoredPlannerFailure,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { check, execution, step } from '@/components/live/execute/__fixtures__/executions';
import { ExecutionPlanCard } from '@/components/live/execute/ExecutionPlanCard';
import { LiveModuleFrame } from '@/components/live/now/LiveModuleFrame';
import { LiveContextProvider } from '@/components/live/shell/LiveContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import '@/components/live/tokens.generated.css';
import { notice, REASONS } from '../planner-failures/plannerFailureFixtures';

type Lang = 'es' | 'en';
const BRAND_ID = '00000000-0000-4000-8000-00000000f1f1';
const TIKTOK = '00000000-0000-4000-8000-000000000301';
const PROMO = '00000000-0000-4000-8000-000000000402';
const FIRST_CLASS = '00000000-0000-4000-8000-000000000201';
const LINKEDIN = [
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000102',
  '00000000-0000-4000-8000-000000000103',
];
const PLAN_ID = '00000000-0000-4000-8000-00000000a601';
const STEP_ID = '00000000-0000-4000-8000-00000000a602';
const APPLY_MS = 1_800;
const RESCHEDULE_MS = 900;

const WORDS = {
  es: {
    failedTitle: 'Publicaciones que no salieron',
    failedReason: 'Esta semana · cada una dice qué pasó y tiene un solo botón',
    headline: '6 publicaciones no salieron',
    linkedinTitle: 'LinkedIn · 3 publicaciones',
    span: 'lun 28 a mié 30',
    tiktok: '«Reto 15 min: día 1»',
    promo: '«Promo enero: inscripción sin costo»',
    firstClass: '«Tu primera clase va por nosotros»',
    checkInPlanner: 'Revisar en el planner',
    weekTitle: 'Esta semana en el planner',
    weekReason: 'Lo que el planner tiene programado, publicado y pendiente',
    ask: '¿Por qué no salió el reto de TikTok de ayer?',
    answer:
      'TikTok limita cuántas publicaciones hace una cuenta desde apps en 24 horas, y esa cuenta llegó al límite. Te propongo moverla a mañana a la misma hora.',
    planTitle: 'Reprogramar «Reto 15 min: día 1» para el jue 31 a las 19:00',
    planSummary: 'Un paso, en el planner. Sale cuando pasa el límite de TikTok.',
    stepTitle: 'Reprogramar la publicación',
  },
  en: {
    failedTitle: 'Posts that did not go out',
    failedReason: 'This week · each says what happened and has one button',
    headline: '6 posts did not go out',
    linkedinTitle: 'LinkedIn · 3 posts',
    span: 'Mon 28 – Wed 30',
    tiktok: '“15 min challenge: day 1”',
    promo: '“January promo: free sign-up”',
    firstClass: '“Your first class is on us”',
    checkInPlanner: 'Check in the planner',
    weekTitle: 'This week in the planner',
    weekReason: 'What the planner has scheduled, published and pending',
    ask: 'Why did yesterday’s TikTok challenge not go out?',
    answer:
      'TikTok limits how many posts an account makes from apps in 24 hours, and this one hit the limit. I suggest moving it to tomorrow at the same time.',
    planTitle: 'Reschedule “15 min challenge: day 1” for Thu 31 at 19:00',
    planSummary: 'One step, in the planner. It goes out once the TikTok limit has passed.',
    stepTitle: 'Reschedule the post',
  },
} as const;

/**
 * A failed row as the Backend stores it, with the same notice the planner harness's row carries,
 * read the way the Backend's failedPostsAlert reads it. The row's sentence is then the planner's.
 */
function failureOf(
  lang: Lang,
  platform: PublishFailureNotice['platform'],
  kind: PublishFailureNotice['kind'],
  action: PublishFailureNotice['action'],
  reason: string,
  stored: { publishError?: string; publishErrorCode?: string } = {},
): PlannerFailure {
  const failure = readStoredPlannerFailure({
    status: 'failed',
    platform,
    publishError: stored.publishError ?? REASONS[reason]?.en,
    publishErrorCode: stored.publishErrorCode,
    publishFailure: notice(lang, kind, action, platform, reason),
  });
  if (!failure) throw new Error(`The ${reason} row did not read as a failure.`);
  return failure;
}

function failedData(lang: Lang): AlertData {
  const words = WORDS[lang];
  const linkedin = failureOf(lang, 'linkedin', 'connection_expired', 'reconnect', 'linkedin');
  const tiktok = failureOf(lang, 'tiktok', 'rate_limited', 'reschedule', 'rate');
  const promo = failureOf(lang, 'facebook', 'unconfirmed', 'check_account', 'unconfirmed', {
    publishError: 'Facebook may have published this post; check the page before retrying.',
    publishErrorCode: 'publish_unconfirmed',
  });
  const firstClass = failureOf(lang, 'instagram', 'meta_permission', 'reconnect_facebook', 'meta');
  const label = (failure: PlannerFailure) =>
    plannerFailureActionLabel(failure.action ?? 'edit', failure.platform, lang);
  const day = (dayId: string, time: string) =>
    `${new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' })
      .format(new Date(`${dayId}T12:00:00Z`))
      .replace('.', '')} ${Number(dayId.slice(8))} · ${time}`;
  return {
    severity: 'critical',
    headline: words.headline,
    items: [
      {
        id: 'linkedin:connection_expired',
        title: words.linkedinTitle,
        when: words.span,
        body: plannerFailureSentence(linkedin, lang),
        tone: 'bad',
        platform: 'linkedin',
        href: plannerDraftHref(LINKEDIN[0] as string, { weekStartId: '2026-12-28' }),
        action: { label: label(linkedin), kind: 'href', value: '/settings/integrations' },
        failure: linkedin,
        draftIds: LINKEDIN,
      },
      {
        id: TIKTOK,
        title: words.tiktok,
        when: day('2026-12-29', '19:00'),
        body: plannerFailureSentence(tiktok, lang),
        tone: 'bad',
        platform: 'tiktok',
        href: plannerDraftHref(TIKTOK, { weekStartId: '2026-12-29' }),
        action: {
          label: label(tiktok),
          kind: 'href',
          value: plannerDraftHref(TIKTOK, { weekStartId: '2026-12-29' }),
        },
        failure: tiktok,
        draftIds: [TIKTOK],
        revision: '2026-12-29T01:00:05.000Z',
        dayId: '2026-12-29',
        time: '19:00',
      },
      {
        id: PROMO,
        title: words.promo,
        when: day('2026-12-29', '13:00'),
        body: plannerFailureSentence(promo, lang),
        tone: 'warning',
        platform: 'facebook',
        href: plannerDraftHref(PROMO, { weekStartId: '2026-12-29' }),
        action: {
          label: words.checkInPlanner,
          kind: 'href',
          value: plannerDraftHref(PROMO, { weekStartId: '2026-12-29' }),
        },
        failure: promo,
        draftIds: [PROMO],
      },
      {
        id: FIRST_CLASS,
        title: words.firstClass,
        when: day('2026-12-29', '18:00'),
        body: plannerFailureSentence(firstClass, lang),
        tone: 'bad',
        platform: 'instagram',
        href: plannerDraftHref(FIRST_CLASS, { weekStartId: '2026-12-29' }),
        action: { label: label(firstClass), kind: 'href', value: '/settings/integrations' },
        failure: firstClass,
        draftIds: [FIRST_CLASS],
      },
    ],
    firedAt: '2026-12-29T05:00:00.000Z',
  };
}

const STAND = {
  es: {
    published: 'Publicada',
    scheduled: 'Programada',
    failed: 'No salió',
    draft: 'Borrador',
    open: 'Abrir en el planner',
    live: 'Desde Live',
  },
  en: {
    published: 'Published',
    scheduled: 'Scheduled',
    failed: 'Did not go out',
    draft: 'Draft',
    open: 'Open in the planner',
    live: 'From Live',
  },
} as const;

const TITLES = {
  es: [
    ['p1', '2026-12-28', '08:00', 'Rutina de 20 min para empezar', 'published'],
    ['f1', '2026-12-28', '09:00', 'Bienestar en tu empresa', 'failed'],
    ['f2', '2026-12-29', '19:00', 'Reto 15 min: día 1', 'failed'],
    ['p2', '2026-12-29', '09:00', 'Horarios de fin de año', 'published'],
    ['s1', '2026-12-31', '17:00', 'Clase de prueba gratis', 'scheduled'],
    ['d1', '2026-12-31', '12:00', 'Entrena 15 min, siente la diferencia', 'draft'],
    ['s2', '2027-01-01', '10:00', 'Reto de enero: 30 días', 'scheduled'],
    ['l1', '2027-01-02', '10:00', '¿Primera vez? La clase va por nosotros', 'live'],
    ['l2', '2027-01-02', '10:00', '¿Primera vez? La clase va por nosotros', 'live'],
    ['s3', '2027-01-03', '11:00', 'Clases en grupo: así se entrena', 'scheduled'],
  ],
  en: [
    ['p1', '2026-12-28', '08:00', '20 min routine to start', 'published'],
    ['f1', '2026-12-28', '09:00', 'Wellness at work', 'failed'],
    ['f2', '2026-12-29', '19:00', '15 min challenge: day 1', 'failed'],
    ['p2', '2026-12-29', '09:00', 'Year-end schedule', 'published'],
    ['s1', '2026-12-31', '17:00', 'Free trial class', 'scheduled'],
    ['d1', '2026-12-31', '12:00', 'Train 15 min, feel the difference', 'draft'],
    ['s2', '2027-01-01', '10:00', 'January challenge: 30 days', 'scheduled'],
    ['l1', '2027-01-02', '10:00', 'First time? The class is on us', 'live'],
    ['l2', '2027-01-02', '10:00', 'First time? The class is on us', 'live'],
    ['s3', '2027-01-03', '11:00', 'Group classes: how we train', 'scheduled'],
  ],
} as const;

function weekData(lang: Lang): CalendarData {
  const stand = STAND[lang];
  const tone = {
    published: 'good',
    scheduled: 'info',
    live: 'info',
    failed: 'bad',
    draft: 'neutral',
  };
  return {
    from: '2026-12-28',
    to: '2027-01-03',
    events: TITLES[lang]
      .map(([id, date, time, title, kind]) => ({
        id,
        date,
        time,
        title,
        status: kind === 'live' ? stand.scheduled : stand[kind],
        tone: tone[kind] as 'good' | 'info' | 'bad' | 'neutral',
        ...(kind === 'live' ? { badge: { label: stand.live, tone: 'info' as const } } : {}),
        action: {
          label: stand.open,
          kind: 'href' as const,
          value: plannerDraftHref(`00000000-0000-4000-8000-0000000000${id}`, { weekStartId: date }),
        },
      }))
      // In day and time order, as the Backend's plannerWeekGlance sends them.
      .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)),
  };
}

const moduleOf = (
  id: string,
  type: string,
  archetype: 'alert' | 'calendar',
  size: LiveModule['size'],
  title: string,
  reason: string,
  data: unknown,
): LiveModule =>
  ({
    id,
    brandId: BRAND_ID,
    canvasId: null,
    type,
    archetype,
    title,
    reason,
    origin: 'user',
    sessionRef: null,
    params: {},
    spec: { tool: 'planner', args: {} },
    envelope: {
      status: 'ready',
      source: { surface: 'http', endpoint: '/api/organic/calendar/drafts' },
      data,
      asOf: '2026-12-29T05:00:00.000Z',
    },
    zone: 'focus',
    size,
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: '2026-12-29T05:00:00.000Z',
    updatedAt: '2026-12-29T05:00:00.000Z',
    seq: 1,
  }) as LiveModule;

function planOf(lang: Lang): Execution {
  const words = WORDS[lang];
  return execution({
    id: PLAN_ID,
    brandId: BRAND_ID,
    title: words.planTitle,
    summary: words.planSummary,
    language: lang,
    // The check and rows as the Backend's planPlannerFix writes them; the card words them.
    checks: [
      check(
        'planner',
        'green',
        'La publicación sigue sin salir y espera este arreglo.',
        'The post still has not gone out and waits on this fix.',
      ),
    ],
    steps: [
      step({
        id: STEP_ID,
        title: words.stepTitle,
        kind: 'organic',
        params: {
          kind: 'organic',
          draftId: TIKTOK,
          publish: false,
          op: 'reschedule_failed',
          dayId: '2026-12-31',
          timeOfDay: '19:00',
        },
        credits: executionStepCredits('organic'),
        changeClass: 'reversible',
        undo: { available: false, reason: null },
        diff: {
          target: { platform: 'organic', level: 'draft', id: TIKTOK, name: words.stepTitle },
          rows: [
            { field: 'status', label: 'Status', before: 'failed', after: 'scheduled' },
            { field: 'day', label: 'Day', before: '2026-12-29 19:00', after: '2026-12-31 19:00' },
          ],
        },
      }),
    ],
  });
}

const at = () => new Date().toISOString();

function appliedOf(plan: Execution): Execution {
  return {
    ...plan,
    status: 'done',
    steps: plan.steps.map(
      (s): ExecutionStep => ({
        ...s,
        status: 'done',
        attempts: 1,
        result: {
          summary: 'Rescheduled and read back.',
          platformRef: TIKTOK,
          at: at(),
          verified: {
            at: at(),
            method: 'planner_read',
            matched: true,
            rows: [
              { field: 'status', label: 'Status', expected: 'scheduled', actual: 'scheduled' },
              { field: 'day', label: 'Day', expected: '2026-12-31', actual: '2026-12-31' },
            ],
          },
        },
        finishedAt: at(),
      }),
    ),
  };
}

/** The reschedule and executions routes, answered in the page. */
function installStandInBackend(plan: Execution) {
  const marker = window as unknown as { __plannerLiveStandIn?: boolean };
  if (marker.__plannerLiveStandIn) return;
  marker.__plannerLiveStandIn = true;
  let current = plan;
  const approve = liveExecutionsHttpPath('approve', plan.id);
  const one = liveExecutionsHttpPath('one', plan.id);
  const real = window.fetch.bind(window);
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  const reply = () =>
    json({ execution: current, events: [], access: { canApprove: true, canPropose: true } });
  const standIn = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    if (url.pathname.endsWith('/reschedule-failed')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { dayId?: string; timeOfDay?: string };
      await new Promise((resolve) => setTimeout(resolve, RESCHEDULE_MS));
      const [hour = 19, minute = 0] = (body.timeOfDay ?? '19:00').split(':').map(Number);
      const twelve = hour % 12 === 0 ? 12 : hour % 12;
      return json({
        draft_id: TIKTOK,
        status: 'scheduled',
        scheduled_date: `${body.dayId}T${body.timeOfDay}:00-06:00`,
        updated_at: at(),
        day_id: body.dayId ?? null,
        time_label: `${twelve}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`,
      });
    }
    if (url.pathname === approve) {
      await new Promise((resolve) => setTimeout(resolve, APPLY_MS));
      current = appliedOf(current);
      return reply();
    }
    if (url.pathname === one) return reply();
    if (url.origin !== window.location.origin && url.pathname.startsWith('/api/')) {
      return new Promise<Response>(() => {});
    }
    return real(input, init);
  };
  window.fetch = Object.assign(standIn, { preconnect: window.fetch.preconnect }) as typeof fetch;
}

function FailedShot({ lang }: { lang: Lang }) {
  const words = WORDS[lang];
  const module = useMemo(
    () =>
      moduleOf(
        '00000000-0000-4000-8000-0000000000e1',
        'publish-failed-alert',
        'alert',
        'L',
        words.failedTitle,
        words.failedReason,
        failedData(lang),
      ),
    [lang, words],
  );
  return (
    <div
      className="h-[460px] w-full max-w-[900px] [container-name:piece] [container-type:size] max-[640px]:h-[640px]"
      data-planner-live-module="failed"
    >
      <LiveModuleFrame module={module} state="active" />
    </div>
  );
}

function WeekShot({ lang }: { lang: Lang }) {
  const words = WORDS[lang];
  const module = useMemo(
    () =>
      moduleOf(
        '00000000-0000-4000-8000-0000000000e2',
        'planner-week-glance',
        'calendar',
        'XL',
        words.weekTitle,
        words.weekReason,
        weekData(lang),
      ),
    [lang, words],
  );
  return (
    <div
      className="h-[300px] w-full max-w-[1180px] [container-name:piece] [container-type:size] max-[640px]:h-[1500px]"
      data-planner-live-module="week"
    >
      <LiveModuleFrame module={module} state="active" />
    </div>
  );
}

function PlanShot({ lang, frame }: { lang: Lang; frame: LiveExecutionPlanFrame }) {
  const words = WORDS[lang];
  return (
    <div className="mx-auto grid w-full max-w-[440px] gap-[10px]">
      <p className="m-0 justify-self-end rounded-[10px] bg-[var(--live-chrome-accent)] px-[10px] py-[7px] text-[12.5px] text-white">
        {words.ask}
      </p>
      <p className="m-0 text-[12.5px] text-[var(--live-chrome-ink)]">{words.answer}</p>
      <ExecutionPlanCard data={frame} />
    </div>
  );
}

export function PlannerLiveHarness({ messages }: { messages: Record<Lang, AbstractIntlMessages> }) {
  const params = useSearchParams();
  const lang: Lang = params.get('lang') === 'en' ? 'en' : 'es';
  const shot = params.get('shot') ?? 'l1';
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { enabled: false, retry: false, staleTime: Number.POSITIVE_INFINITY },
          mutations: { retry: false },
        },
      }),
  );
  const frame = useMemo<LiveExecutionPlanFrame>(() => {
    const plan = planOf(lang);
    return {
      partId: `execution:${plan.id}`,
      execution: plan,
      actions: ['approve_and_execute', 'edit', 'discard'],
      access: { canApprove: true, canPropose: true, canApproveAdmin: false },
    };
  }, [lang]);
  // Installed in the browser only, before anything is clicked.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    installStandInBackend(frame.execution);
    setReady(true);
  }, [frame]);

  return (
    <NextIntlClientProvider locale={lang} messages={messages[lang]} timeZone="America/Mexico_City">
      <ToastProvider>
        <QueryClientProvider client={client}>
          <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
            <main
              className="min-h-screen bg-[var(--live-chrome-app)] p-[16px] font-sans text-[var(--live-chrome-ink)] sm:p-[24px]"
              data-planner-live-shot={ready ? shot : undefined}
            >
              {ready && shot === 'l1' ? <FailedShot lang={lang} /> : null}
              {ready && shot === 'l3' ? <PlanShot lang={lang} frame={frame} /> : null}
              {ready && shot === 'l4' ? <WeekShot lang={lang} /> : null}
            </main>
          </LiveContextProvider>
        </QueryClientProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}
