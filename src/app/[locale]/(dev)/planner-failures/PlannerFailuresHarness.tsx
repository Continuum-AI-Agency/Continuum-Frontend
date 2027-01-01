'use client';

// The planner's failure screens (o1 to o6) drawn with the real components on invented data:
// the week with its reconnect banner and one action per card, the wide cards, the reschedule
// popover, and the preview notices. Stand-in: the Backend. Every planner request waits forever
// except the brand's posting accounts, which come from the page; nothing leaves the browser.
//
//   ?shot=o1|o2|o3|o4|o5|o6   which screen (o4 opens its popover with a click: e2e does it)
//   ?shot=o7                  the o3 board with the reasons the publish worker names since 31 Dec:
//                             a platform refusal it does not explain, a temporary failure that
//                             outlasted its retries, and files outside a platform's limits
//   ?shot=p2b                 the week with two posts placed from Live, one open in the preview
//   ?lang=es|en               the brand's language (the stored reasons follow it)

import type { PlannerLiveOrigin, PublishFailureNotice } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { CalendarDraftCard } from '@/components/organic/primitives/CalendarDraftCard';
import { DraftHoverCardContent } from '@/components/organic/primitives/DraftHoverCardContent';
import { OrganicDraftPreview } from '@/components/organic/primitives/OrganicDraftPreview';
import { PlannerFailureActionsProvider } from '@/components/organic/primitives/PlannerFailureActions';
import { PlannerReconnectBanner } from '@/components/organic/primitives/PlannerReconnectBanner';
import { PlannerWorkflowRail } from '@/components/organic/primitives/PlannerWorkflowRail';
import { platformName, shortDayLabel } from '@/components/organic/primitives/RescheduleFailedPanel';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { summarizePlannerFailures } from '@/lib/organic/plannerFailure';
import { publishAccountsKey } from '@/lib/organic/publishTargets';
import { useCalendarStore } from '@/lib/organic/store';
import { type Lang, notice, REASONS } from './plannerFailureFixtures';

const BRAND_ID = '00000000-0000-4000-8000-00000000f0f0';
const HANDLE = 'studiofuerza';
const WEEK = [
  '2026-12-28',
  '2026-12-29',
  '2026-12-30',
  '2026-12-31',
  '2027-01-01',
  '2027-01-02',
  '2027-01-03',
];
const ROWS = ['linkedin', 'instagram', 'tiktok', 'facebook'] as const;
/** o1 has the reconnect banner; the o3 board shows each card's own button. */
const LINKEDIN_BANNER: ReadonlySet<string> = new Set(['linkedin']);
const NO_BANNER: ReadonlySet<string> = new Set();
/** When the person opened the account in o2 (the harness's frozen clock is 30 Dec, 12:00). */
const OPENED_AT = '2026-12-30T18:04:00.000Z';

const svg = (fill: string, width: number, height: number) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${fill}"/><stop offset="1" stop-color="#1f2937"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  )}`;

type Fixture = OrganicCalendarDraft & { dayId: string };

/** p2b: where the creative card placed the Saturday post from (a Live project tab). */
const LIVE_ORIGIN: PlannerLiveOrigin = {
  surface: 'creative_card',
  canvasId: '00000000-0000-4000-8000-00000000c0c1',
  chatSessionId: 'thread-example-1',
  moduleId: null,
  projectName: 'Promo enero',
  roomId: '00000000-0000-4000-8000-00000000a001',
  placedAt: '2026-12-28T16:51:00.000Z',
};
const FROM_LIVE_TITLE: Record<Lang, string> = {
  es: '¿Primera vez? La clase va por nosotros',
  en: 'First time? The class is on us',
};

/** p2b: the Saturday Instagram post and its Facebook twin came from Live's creative card. */
function fromLive(lang: Lang, all: Fixture[]): Fixture[] {
  const placed = (draft: Fixture): Fixture => ({
    ...draft,
    title: FROM_LIVE_TITLE[lang],
    captionPreview: FROM_LIVE_TITLE[lang],
    timeLabel: '10:00 AM',
    liveOrigin: LIVE_ORIGIN,
  });
  const instagram = all.find((draft) => draft.id === '204') as Fixture;
  return [
    ...all.map((draft) => (draft.id === '204' ? placed(draft) : draft)),
    placed({
      ...instagram,
      id: '404',
      backendDraftId: '00000000-0000-4000-8000-000000000404',
      platforms: ['facebook'],
      targetAccountId: 'acct-facebook',
    }),
  ];
}

function fixtures(lang: Lang): Fixture[] {
  const base = (
    id: string,
    dayId: string,
    platform: string,
    title: string,
    timeLabel: string,
    extra: Partial<OrganicCalendarDraft>,
  ): Fixture =>
    ({
      id,
      dayId,
      backendDraftId: `00000000-0000-4000-8000-0000000${id.padStart(5, '0')}`,
      title,
      summary: '',
      timeLabel,
      status: 'scheduled',
      platforms: [platform],
      format: 'Post',
      objective: 'engagement',
      captionPreview: title,
      tags: [],
      mediaCount: 1,
      updatedAt: '2026-12-28T10:00:00.000Z',
      targetAccountId: `acct-${platform}`,
      mediaSuggestion: {
        mediaStatus: 'user_supplied',
        assetUrl: svg('#6d28d9', 1080, 1350),
        mimeType: 'image/png',
        width: 1080,
        height: 1350,
      },
      ...(platform === 'tiktok' ? { mediaSuggestion: undefined, mediaCount: 0 } : {}),
      ...extra,
      dateLabel: shortDayLabel(dayId, lang),
    }) as Fixture;
  const failed = (
    platform: PublishFailureNotice['platform'],
    kind: PublishFailureNotice['kind'],
    action: PublishFailureNotice['action'],
    reason: string,
    code?: string,
  ): Partial<OrganicCalendarDraft> => ({
    status: 'failed',
    publishError: REASONS[reason]?.en,
    publishErrorCode: code,
    publishFailure: notice(lang, kind, action, platform, reason),
  });
  const es = lang === 'es';
  return [
    base(
      '101',
      '2026-12-28',
      'linkedin',
      es ? 'Bienestar en tu empresa: clases para equipos' : 'Wellness at work: team classes',
      '9:00 AM',
      failed('linkedin', 'connection_expired', 'reconnect', 'linkedin'),
    ),
    base(
      '102',
      '2026-12-30',
      'linkedin',
      es ? 'Cómo armamos tu plan de entrenamiento' : 'How we build your training plan',
      '9:00 AM',
      failed('linkedin', 'connection_expired', 'reconnect', 'linkedin'),
    ),
    base(
      '103',
      '2027-01-01',
      'linkedin',
      es ? 'Propósitos de año nuevo que sí se cumplen' : 'New year goals that stick',
      '9:00 AM',
      failed('linkedin', 'connection_expired', 'reconnect', 'linkedin'),
    ),
    base(
      '201',
      '2026-12-29',
      'instagram',
      es ? 'Tu primera clase va por nosotros' : 'Your first class is on us',
      '6:00 PM',
      {
        ...failed('instagram', 'meta_permission', 'reconnect_facebook', 'meta'),
        format: 'Carousel',
      },
    ),
    base(
      '202',
      '2026-12-31',
      'instagram',
      es ? 'Entrena 15 min, siente la diferencia' : 'Train 15 min, feel the difference',
      '12:00 PM',
      {
        status: 'draft',
        format: 'POST',
        mediaSuggestion: {
          mediaStatus: 'user_supplied',
          url: 'studio/clip.mp4',
          assetUrl: 'https://storage.invalid/studio/clip.mp4',
          mimeType: 'video/mp4',
        },
      },
    ),
    base(
      '203',
      '2027-01-01',
      'instagram',
      es ? 'Reto de enero: 30 días' : 'January challenge: 30 days',
      '10:00 AM',
      {
        status: 'draft',
        format: 'POST',
        mediaSuggestion: {
          mediaStatus: 'user_supplied',
          assetUrl: svg('#0f766e', 1080, 1920),
          mimeType: 'image/png',
          width: 1080,
          height: 1920,
        },
      },
    ),
    base(
      '204',
      '2027-01-02',
      'instagram',
      es ? 'Así se ve una clase de fuerza' : 'What a strength class looks like',
      '11:00 AM',
      {},
    ),
    base(
      '301',
      '2026-12-29',
      'tiktok',
      es ? 'Reto 15 min: día 1' : '15 min challenge: day 1',
      '7:00 PM',
      { ...failed('tiktok', 'rate_limited', 'reschedule', 'rate'), format: 'Video' },
    ),
    base(
      '302',
      '2026-12-28',
      'tiktok',
      es ? '3 errores en sentadilla' : '3 squat mistakes',
      '7:00 PM',
      { ...failed('tiktok', 'media', 'edit', 'repeated'), format: 'Video' },
    ),
    base(
      '303',
      '2027-01-02',
      'tiktok',
      es ? 'Reto 15 min: día 2' : '15 min challenge: day 2',
      '7:00 PM',
      { format: 'Video' },
    ),
    base(
      '401',
      '2026-12-31',
      'facebook',
      es ? 'Clase de prueba gratis' : 'Free trial class',
      '5:00 PM',
      failed('facebook', 'account_missing', 'integrations', 'account'),
    ),
    base(
      '402',
      '2026-12-29',
      'facebook',
      es ? 'Promo enero: inscripción sin costo' : 'January promo: free sign-up',
      '1:00 PM',
      {
        status: 'failed',
        publishError: 'Facebook may have published this post; check the page before retrying.',
        publishErrorCode: 'publish_unconfirmed',
        publishFailure: notice(lang, 'unconfirmed', 'check_account', 'facebook', 'unconfirmed'),
      },
    ),
    base(
      '403',
      '2027-01-03',
      'facebook',
      es ? 'Horarios de la primera semana' : 'First week schedule',
      '10:00 AM',
      {},
    ),
  ];
}

/** o7: one failed post per new reason, on the same days as the week's others. */
function newReasons(lang: Lang): Fixture[] {
  const es = lang === 'es';
  const at = (
    id: string,
    dayId: string,
    platform: PublishFailureNotice['platform'],
    title: string,
    format: string,
    kind: PublishFailureNotice['kind'],
    action: PublishFailureNotice['action'],
    reason: string,
    code: string,
  ): Fixture =>
    ({
      id,
      backendDraftId: `00000000-0000-4000-8000-000000000${id}`,
      dayId,
      title,
      summary: '',
      status: 'failed',
      timeLabel: '10:00 AM',
      platforms: [platform],
      format,
      objective: 'engagement',
      captionPreview: title,
      tags: [],
      mediaCount: 1,
      updatedAt: '2026-12-28T10:00:00.000Z',
      targetAccountId: `acct-${platform}`,
      mediaSuggestion: {
        mediaStatus: 'user_supplied',
        assetUrl: svg('#9333ea', 1080, 1350),
        mimeType: 'image/png',
        width: 1080,
        height: 1350,
      },
      publishError: REASONS[reason]?.en,
      publishErrorCode: code,
      publishFailure: notice(lang, kind, action, platform, reason),
      dateLabel: shortDayLabel(dayId, lang),
    }) as Fixture;
  return [
    at('701', '2026-12-30', 'tiktok', es ? 'Carrusel: 5 ejercicios' : 'Carousel: 5 exercises', 'Carousel', 'platform_error', 'reschedule', 'unexplained', 'api_error'),
    at('702', '2026-12-30', 'instagram', es ? 'Horario de fin de año' : 'Year-end schedule', 'Post', 'platform_error', 'reschedule', 'temporary', 'api_error'),
    at('703', '2026-12-31', 'facebook', es ? 'Nuestro equipo de coaches' : 'Our coaching team', 'Post', 'media', 'edit', 'photoTooHeavy', 'media_out_of_spec'),
    at('704', '2027-01-01', 'facebook', es ? 'Recorrido por el estudio' : 'A tour of the studio', 'Reel', 'media', 'edit', 'reelTooLong', 'media_out_of_spec'),
    at('705', '2027-01-01', 'instagram', es ? 'Rutina de movilidad' : 'Mobility routine', 'Reel', 'media', 'edit', 'stillProcessing', 'api_error'),
    at('706', '2027-01-02', 'tiktok', es ? 'Reto 15 min: día 3' : '15 min challenge: day 3', 'Video', 'media', 'edit', 'frameRate', 'media_out_of_spec'),
  ];
}

/** o7: the new reasons, on the o3 board's wide cards. */
function NewReasons() {
  return (
    <div className="grid grid-cols-3 gap-4">
      {['701', '702', '703', '704', '705', '706'].map((id) => (
        <Card key={id} id={id} wide />
      ))}
    </div>
  );
}

/** Every planner request waits; the page answers nothing on the Backend's behalf. */
function installStandInBackend() {
  const marker = window as unknown as { __plannerStandIn?: boolean };
  if (marker.__plannerStandIn) return;
  marker.__plannerStandIn = true;
  const real = window.fetch.bind(window);
  const standIn = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin && url.pathname.startsWith('/api/')) {
      return new Promise<Response>(() => {});
    }
    return real(input, init);
  };
  window.fetch = Object.assign(standIn, { preconnect: window.fetch.preconnect }) as typeof fetch;
}

function seed(lang: Lang, shot: string) {
  const all =
    shot === 'p2b'
      ? fromLive(lang, fixtures(lang))
      : shot === 'o7'
        ? [...fixtures(lang), ...newReasons(lang)]
        : fixtures(lang);
  useCalendarStore.setState({
    days: WEEK.map((id) => ({
      id,
      label: id,
      dateLabel: id,
      suggestedTimes: [],
      slots: all.filter((draft) => draft.dayId === id),
    })),
    accountContext: {
      accountIds: {},
      accountOptions: {},
      brandId: BRAND_ID,
      timeZone: 'America/Mexico_City',
    },
  });
  try {
    window.sessionStorage.setItem('continuum:organic:delivery-check-opened:402', OPENED_AT);
  } catch {
    // The opened time is a convenience of the screen.
  }
  return all;
}

const draftById = (id: string) =>
  useCalendarStore
    .getState()
    .days.flatMap((day) => day.slots)
    .find((slot) => slot.id === id) as OrganicCalendarDraft;

function Card({ id, wide = false }: { id: string; wide?: boolean }) {
  const draft = useCalendarStore((state) =>
    state.days.flatMap((day) => day.slots).find((slot) => slot.id === id),
  );
  if (!draft) return null;
  return (
    <div className={wide ? 'w-[26rem]' : 'w-full'}>
      <CalendarDraftCard
        draft={draft}
        isSelected={false}
        isMultiSelected={false}
        onSelect={() => undefined}
        onToggleSelection={() => undefined}
      />
    </div>
  );
}

function Week({ lang, aside }: { lang: Lang; aside?: ReactNode }) {
  const days = useCalendarStore((state) => state.days);
  const drafts = days.flatMap((day) => day.slots);
  const uiText = useTranslations('organic');
  const summary = summarizePlannerFailures(drafts);
  const es = lang === 'es';
  const insight =
    summary.failed > 0 ? uiText('plannerRailFailed', { count: summary.failed }) : undefined;
  const dayName = (id: string) =>
    new Intl.DateTimeFormat(lang, {
      weekday: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${id}T12:00:00Z`));
  return (
    <div className="space-y-3">
      <PlannerWorkflowRail currentStage="schedule" insight={insight} />
      <PlannerReconnectBanner reconnect={summary.reconnect} />
      <div className="flex gap-4">
        <div className="grid flex-1 grid-cols-[6rem_repeat(7,minmax(0,1fr))] gap-1.5 rounded-xl border bg-card p-2">
          <div />
          {WEEK.map((id) => (
            <p key={id} className="px-1 text-xs font-semibold capitalize text-muted-foreground">
              {dayName(id)}
            </p>
          ))}
          {ROWS.map((platform) => (
            <div key={platform} className="contents">
              <p className="self-start px-1 pt-2 text-xs font-medium">{platformName(platform)}</p>
              {days.map((day) => (
                <div
                  key={`${platform}-${day.id}`}
                  className="min-h-24 space-y-1.5 rounded-lg bg-muted/30 p-1"
                >
                  {day.slots
                    .filter((slot) => slot.platforms[0] === platform)
                    .map((slot) => (
                      <Card key={slot.id} id={slot.id} />
                    ))}
                </div>
              ))}
            </div>
          ))}
        </div>
        {aside ?? (
          <div className="w-72 shrink-0 space-y-1.5" data-shot-hover="">
            <p className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
              {es
                ? 'Al pasar el mouse por «Reto 15 min: día 1»'
                : 'Hovering “15 min challenge: day 1”'}
            </p>
            <DraftHoverCardContent draft={draftById('301')} />
          </div>
        )}
      </div>
    </div>
  );
}

function Board({ lang }: { lang: Lang }) {
  const es = lang === 'es';
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        {['101', '201', '401', '301', '302', '402'].map((id) => (
          <Card key={id} id={id} wide />
        ))}
      </div>
      <p className="text-sm font-semibold">
        {es ? 'Antes de publicar: ya no llegan a fallar' : 'Before publishing: they no longer fail'}
      </p>
      <div className="grid grid-cols-3 gap-4">
        <Card id="202" wide />
        <Card id="203" wide />
      </div>
    </div>
  );
}

function LivePreview({ id }: { id: string }) {
  const draft = useCalendarStore((state) =>
    state.days.flatMap((day) => day.slots).find((slot) => slot.id === id),
  );
  if (!draft) return null;
  return (
    <div className="h-[860px] w-[460px] shrink-0 overflow-hidden rounded-xl border bg-background shadow-sm">
      <OrganicDraftPreview
        draft={draft}
        brandName="Studio Fuerza"
        brandProfileId={BRAND_ID}
        brandTimeZone="America/Mexico_City"
        onApprove={() => undefined}
      />
    </div>
  );
}

function PreviewShot({ id }: { id: string }) {
  const draft = useCalendarStore((state) =>
    state.days.flatMap((day) => day.slots).find((slot) => slot.id === id),
  );
  if (!draft) return null;
  return (
    <div className="flex items-start gap-6">
      <Card id={id} wide />
      <div className="h-[860px] w-[460px] shrink-0 overflow-hidden rounded-xl border bg-background shadow-sm">
        <OrganicDraftPreview
          draft={draft}
          brandName="Studio Fuerza"
          brandProfileId={BRAND_ID}
          brandTimeZone="America/Mexico_City"
          onApprove={() => undefined}
        />
      </div>
    </div>
  );
}

export function PlannerFailuresHarness({
  messages,
}: {
  messages: Record<Lang, AbstractIntlMessages>;
}) {
  const params = useSearchParams();
  const lang: Lang = params.get('lang') === 'en' ? 'en' : 'es';
  const shot = params.get('shot') ?? 'o1';
  const [client] = useState(() => {
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queries.setQueryData(publishAccountsKey(BRAND_ID), {
      accounts: ROWS.map((platform) => ({
        id: `acct-${platform}`,
        platform,
        handle: HANDLE,
        displayName: 'Studio Fuerza',
        avatarUrl: null,
        needsReauth: platform === 'linkedin',
        isDefault: true,
      })),
    });
    return queries;
  });
  // Seeded in the browser only: the server's render and the first client render are both empty.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    installStandInBackend();
    seed(lang, shot);
    setReady(true);
  }, [lang, shot]);

  return (
    <NextIntlClientProvider locale={lang} messages={messages[lang]} timeZone="America/Mexico_City">
      <QueryClientProvider client={client}>
        <ToastProvider>
          <PlannerFailureActionsProvider
            onSelectDraft={() => undefined}
            onEditDraft={() => undefined}
            bannerPlatforms={shot === 'o1' ? LINKEDIN_BANNER : NO_BANNER}
            navigate={() => undefined}
          >
            <main
              className="min-h-screen bg-background p-6"
              data-planner-shot={ready ? shot : undefined}
            >
              {ready && shot === 'o1' ? <Week lang={lang} /> : null}
              {ready && shot === 'p2b' ? (
                <Week lang={lang} aside={<LivePreview id="204" />} />
              ) : null}
              {ready && shot === 'o3' ? <Board lang={lang} /> : null}
              {ready && shot === 'o7' ? <NewReasons /> : null}
              {ready && shot === 'o4' ? (
                <div className="pb-[420px]">
                  <Card id="301" wide />
                </div>
              ) : null}
              {ready && shot === 'o2' ? <PreviewShot id="402" /> : null}
              {ready && shot === 'o5' ? <PreviewShot id="202" /> : null}
              {ready && shot === 'o6' ? <PreviewShot id="203" /> : null}
            </main>
          </PlannerFailureActionsProvider>
        </ToastProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}
