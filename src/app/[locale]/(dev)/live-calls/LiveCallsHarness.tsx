'use client';

// «Live escucha la llamada», screen by screen (the approved mockups 1a to 13), drawn by the real
// components on an invented call: the start dialog, the board while Live listens, the grey cards
// and what they say after a tap, the phone, the failures, «Solo te oigo a ti», the close, and the
// board kept for the next call. Stand-ins: the Backend (an in-page fake of the calllive routes),
// Chrome's recognizer and the sound levels. Nothing leaves the browser; no real brand or figure.
//
//   ?s=1a|1b|2|3a|3b|3c|4a|4b|4c|5a|5b|5c|6|7|8|9|10|11|12|13   the screen
//   ?lang=es|en                                               the brand's language (the page's locale by default)

import type {
  CallBoardView,
  CallCard,
  CallCardsResponse,
  CallLiveCloseResponse,
  CallTranscriptLine,
  LiveModule,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Ellipsis } from '@/components/icons';
import { galleryFixtures, galleryModule } from '@/components/live/__gallery__/fixtures';
import {
  FIX_ANA,
  FIX_BRAND,
  FIX_CANVAS,
  FIX_MARCO,
  FIX_MODULE_ADS,
  FIX_MODULE_CHANNELS,
  FIX_MODULE_SPEND,
  fixApproval,
  fixBoardView,
  fixCards,
  fixChange,
  fixClosed,
  fixNewModule,
  fixNote,
  fixPlatform,
  fixRequests,
  fixStream,
} from '@/components/live/calllive/__fixtures__/calls';
import type { CallLiveApi } from '@/components/live/calllive/api';
import { CallBoardLayer } from '@/components/live/calllive/CallBoardLayer';
import { CallListenRow, type CallListenState } from '@/components/live/calllive/CallListenRow';
import { CallStartDialog } from '@/components/live/calllive/CallStartDialog';
import { callLiveCopy } from '@/components/live/calllive/copy';
import { CallLiveDeps } from '@/components/live/calllive/hooks';
import { type CallLiveSession, createCallLiveSession } from '@/components/live/calllive/session';
import type { CallTranscriber } from '@/components/live/calllive/transcriber';
import {
  TopbarMenu,
  TopbarMenuContent,
  TopbarMenuTrigger,
} from '@/components/live/header/TopbarMenu';
import { topbarIconButton } from '@/components/live/header/topbarStyles';
import { LiveCanvasView } from '@/components/live/now/LiveCanvasView';
import { LiveFrameHarness } from '@/components/live/shell/LiveFrameHarness';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { useIsMobile } from '@/hooks/use-mobile';
import '@/components/live/tokens.generated.css';

type Lang = 'es' | 'en';
type Screen =
  | '1a'
  | '1b'
  | '2'
  | '3a'
  | '3b'
  | '3c'
  | '4a'
  | '4b'
  | '4c'
  | '5a'
  | '5b'
  | '5c'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | '11'
  | '12'
  | '13';
const SCREENS: readonly Screen[] = [
  '1a',
  '1b',
  '2',
  '3a',
  '3b',
  '3c',
  '4a',
  '4b',
  '4c',
  '5a',
  '5b',
  '5c',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '13',
];

const M_DAILY = '00000000-0000-4000-8000-00000000b004';
const M_GAUGE = '00000000-0000-4000-8000-00000000b005';
const M_NEW = '00000000-0000-4000-8000-00000000b006';
const START = '2026-12-28T18:15:00.000Z';
const NEXT_START = '2027-01-04T18:15:00.000Z';

function modulesOf(
  lang: Lang,
  ids: readonly string[],
  pending: readonly string[] = [],
  failed: readonly string[] = [],
) {
  const fixtures = new Map(galleryFixtures(lang).map((fixture) => [fixture.key, fixture]));
  // Real catalog types, so the Live grid lays them out as it would on a brand's board.
  const pick: Record<string, { fixture: string; type: string }> = {
    [FIX_MODULE_SPEND]: { fixture: 'gauge', type: 'home-pacing' },
    [FIX_MODULE_CHANNELS]: { fixture: 'comparison-single', type: 'opt-google-mix' },
    [FIX_MODULE_ADS]: { fixture: 'media_grid', type: 'organic-top-posts' },
    [M_DAILY]: { fixture: 'timeseries-spend', type: 'paid-account-read' },
    [M_GAUGE]: { fixture: 'metric_hero-count', type: 'organic-new-followers-hero' },
    [M_NEW]: { fixture: 'metric_hero', type: 'home-goal' },
  };
  return ids.flatMap((id): LiveModule[] => {
    const chosen = pick[id];
    const fixture = chosen ? fixtures.get(chosen.fixture) : undefined;
    if (!chosen || !fixture) return [];
    const status = pending.includes(id) ? 'pending' : failed.includes(id) ? 'unavailable' : 'ready';
    const envelope =
      status === 'ready'
        ? ({
            status,
            data: fixture.data,
            asOf: START,
            source: { surface: 'http', endpoint: '/harness' },
          } as const)
        : status === 'pending'
          ? ({ status, source: { surface: 'http', endpoint: '/harness' } } as const)
          : ({
              status,
              reason:
                lang === 'es'
                  ? 'Instagram no respondió a tiempo.'
                  : 'Instagram did not answer in time.',
              reasonCode: 'platform_error',
              source: { surface: 'http', endpoint: '/harness' },
            } as const);
    return [
      {
        ...galleryModule(fixture, envelope as LiveModule['envelope'], id),
        id,
        type: chosen.type,
        canvasId: FIX_CANVAS,
        size: id === FIX_MODULE_ADS || id === M_DAILY ? 'L' : 'M',
      },
    ];
  });
}

// The banner's clock counts from the call's start to Date.now(): the harness moves Date.now() to a
// few minutes into the invented call (it keeps running), so the call's dates stay the mockups'.
const REAL_NOW = Date.now.bind(Date);
function pinClock(at: string, elapsedMs: number) {
  const offset = Date.parse(at) + elapsedMs - REAL_NOW();
  Date.now = () => REAL_NOW() + offset;
}

const titleOf = (modules: LiveModule[], id: string) =>
  modules.find((module) => module.id === id)?.title ?? '';

type Scenario = {
  cards: CallCard[];
  modules: LiveModule[];
  /** This computer shares the call (Ana). */
  sharing: boolean;
  /** A call runs on the board (on someone's computer). */
  live: boolean;
  kept: CallBoardView | null;
  noTabSound?: boolean;
  close?: boolean;
  /** What the Backend holds once this computer's tap arrives a second after someone else's. */
  later?: CallCard[];
  me: string;
};

function scenarioOf(screen: Screen, lang: Lang): Scenario {
  const ana = fixApproval('Ana', FIX_ANA, 192);
  const marcoPhone = fixApproval('Marco', FIX_MARCO, 755, 'phone');
  const modules2 = modulesOf(lang, [FIX_MODULE_SPEND, FIX_MODULE_CHANNELS]);
  const added = (id: string, seconds: number, quote: string): CallCard => {
    const title = titleOf(modulesOf(lang, [id]), id);
    const base = fixNewModule(lang);
    return fixNewModule(lang, {
      id: id.replace('b0', 'c1'),
      status: 'added',
      moduleId: id,
      title,
      target: { ...(base.target as Extract<CallCard['target'], { kind: 'new_module' }>), title },
      quote: {
        text: quote,
        speaker: 'Diego',
        side: 'client',
        atSeconds: seconds,
        spanStart: 0,
        spanEnd: 5,
      },
      approval: { ...ana, atSeconds: seconds + 8 },
      outcome: { reason: null, at: START, confirmedBy: 'module_read' },
    });
  };
  const say = (es: string, en: string) => (lang === 'es' ? es : en);
  const spendCard = added(
    FIX_MODULE_SPEND,
    192,
    say('¿Cuánto llevamos este mes?', 'How much are we at this month?'),
  );
  const channelsCard = added(
    FIX_MODULE_CHANNELS,
    280,
    say('¿Y en Google cuánto va?', 'And how much on Google?'),
  );
  const base = { sharing: true, live: true, kept: null, me: FIX_ANA } as const;
  const costCard = fixNewModule(lang, {
    id: '00000000-0000-4000-8000-00000000c201',
    title: say('Costo por clase de prueba, 14 días', 'Cost per trial class, 14 days'),
    quote: {
      text: say(
        '¿Y a cuánto nos sale cada clase de prueba?',
        'And how much does each trial class cost us?',
      ),
      speaker: 'Diego',
      side: 'client',
      atSeconds: 530,
      spanStart: 0,
      spanEnd: 5,
    },
    target: {
      kind: 'new_module',
      type: 'paid-cost-per-result',
      title: say('Costo por clase de prueba, 14 días', 'Cost per trial class, 14 days'),
      params: {},
      reads: 'Meta',
    },
    createdAt: '2026-12-28T18:24:00.000Z',
  });
  const channelsTitle = titleOf(modules2, FIX_MODULE_CHANNELS);
  const change = fixChange(lang, {
    title: say(`Sumar TikTok a «${channelsTitle}»`, `Add TikTok to “${channelsTitle}”`),
    resolves: say(`«lo» = ${channelsTitle}`, `“it” = ${channelsTitle}`),
    target: {
      ...(fixChange(lang).target as Extract<CallCard['target'], { kind: 'change_module' }>),
      moduleTitle: channelsTitle,
    },
  });
  switch (screen) {
    case '2':
      return { ...base, cards: [spendCard, channelsCard], modules: modules2 };
    case '3a':
      return {
        ...base,
        cards: [
          spendCard,
          fixNewModule(lang, {
            id: '00000000-0000-4000-8000-00000000c202',
            status: 'applying',
            moduleId: FIX_MODULE_ADS,
            title: titleOf(modulesOf(lang, [FIX_MODULE_ADS]), FIX_MODULE_ADS),
            approval: { ...ana, atSeconds: 610 },
          }),
          fixNewModule(lang),
          costCard,
          fixNote(lang),
        ],
        modules: modulesOf(lang, [FIX_MODULE_SPEND, FIX_MODULE_ADS], [FIX_MODULE_ADS]),
      };
    case '3b':
      return { ...base, cards: [spendCard, channelsCard, change], modules: modules2 };
    case '3c':
      return {
        ...base,
        cards: [
          spendCard,
          channelsCard,
          {
            ...change,
            status: 'changed',
            moduleId: FIX_MODULE_CHANNELS,
            approval: { ...ana, atSeconds: 520 },
            outcome: { reason: null, at: START, confirmedBy: 'module_read' },
          },
        ],
        modules: modules2,
      };
    case '4a':
    case '4b':
    case '4c':
      return {
        ...base,
        cards: [
          spendCard,
          channelsCard,
          fixPlatform(
            lang,
            screen === '4a'
              ? {}
              : screen === '4b'
                ? { status: 'applying', approval: marcoPhone }
                : {
                    status: 'applied',
                    approval: marcoPhone,
                    outcome: { reason: null, at: START, confirmedBy: 'platform_read' },
                  },
          ),
        ],
        modules: modules2,
      };
    case '5a':
      return {
        ...base,
        sharing: false,
        me: FIX_MARCO,
        cards: [spendCard, fixNewModule(lang), fixNote(lang)],
        modules: modulesOf(lang, [FIX_MODULE_SPEND]),
      };
    case '5b':
      return {
        ...base,
        sharing: false,
        me: FIX_MARCO,
        cards: [
          spendCard,
          fixNewModule(lang, { status: 'applying', approval: marcoPhone }),
          fixNote(lang),
        ],
        modules: modulesOf(lang, [FIX_MODULE_SPEND]),
      };
    case '5c': {
      const waiting = fixNewModule(lang);
      return {
        ...base,
        cards: [spendCard, waiting, costCard],
        modules: modulesOf(lang, [FIX_MODULE_SPEND]),
        later: [spendCard, { ...waiting, status: 'applying', approval: marcoPhone }, costCard],
      };
    }
    case '6':
      return {
        ...base,
        cards: [
          spendCard,
          fixNewModule(lang, {
            status: 'read_failed',
            moduleId: M_GAUGE,
            title: titleOf(modulesOf(lang, [M_GAUGE]), M_GAUGE),
            approval: { ...ana, atSeconds: 900 },
            outcome: {
              reason: {
                es: 'Instagram no respondió a tiempo. No se muestra el módulo a medias.',
                en: 'Instagram did not answer in time. The module is not shown half-read.',
              },
              at: START,
              confirmedBy: null,
            },
          }),
          fixPlatform(lang, {
            title: say(
              'Bajar 10% el presupuesto de «Remarketing – Carrusel»',
              'Lower the “Remarketing – Carousel” budget 10%',
            ),
            quote: {
              text: say(
                'Bájale un 10% al de remarketing, ya está muy arriba.',
                'Take 10% off remarketing, it is running high.',
              ),
              speaker: 'Diego',
              side: 'client',
              atSeconds: 860,
              spanStart: 0,
              spanEnd: 5,
            },
            status: 'not_applied',
            approval: fixApproval('Ana', FIX_ANA, 960),
            target: {
              ...(fixPlatform(lang).target as Extract<
                CallCard['target'],
                { kind: 'platform_change' }
              >),
              entityName: say('Remarketing – Carrusel', 'Remarketing – Carousel'),
              field: 'daily_budget',
              // Meta's minor units in the account's currency: $500 → $450.
              before: '50000',
              after: '45000',
              currency: 'MXN',
            },
            outcome: {
              reason: {
                es: 'Nada cambió. La campaña sigue en revisión en Meta; se puede reintentar cuando la aprueben.',
                en: 'Nothing changed. The campaign is still in review on Meta; try again once it is approved.',
              },
              at: START,
              confirmedBy: null,
            },
          }),
        ],
        modules: modulesOf(lang, [FIX_MODULE_SPEND, M_GAUGE], [], [M_GAUGE]),
      };
    case '7':
    case '9': {
      const id = (n: number) => `00000000-0000-4000-8000-00000000c4${String(n).padStart(2, '0')}`;
      const platform = fixPlatform(lang);
      const budget = platform.target as Extract<CallCard['target'], { kind: 'platform_change' }>;
      return {
        ...base,
        modules: modules2,
        close: true,
        cards: [
          spendCard,
          channelsCard,
          {
            ...change,
            id: id(1),
            status: 'changed',
            approval: { ...ana, atSeconds: 520 },
            outcome: { reason: null, at: START, confirmedBy: 'module_read' },
          },
          fixNote(lang, { id: id(2), status: 'added', approval: { ...ana, atSeconds: 650 } }),
          fixNewModule(lang, {
            id: id(3),
            status: 'read_failed',
            moduleId: M_GAUGE,
            title: titleOf(modulesOf(lang, [M_GAUGE]), M_GAUGE),
            approval: { ...ana, atSeconds: 900 },
            outcome: {
              reason: {
                es: 'Instagram no respondió a tiempo.',
                en: 'Instagram did not answer in time.',
              },
              at: START,
              confirmedBy: null,
            },
          }),
          { ...costCard, id: id(4), status: 'discarded' },
          { ...fixNewModule(lang), id: id(5), status: 'discarded' },
          {
            ...platform,
            id: id(6),
            status: 'applied',
            approval: marcoPhone,
            outcome: { reason: null, at: START, confirmedBy: 'platform_read' },
          },
          {
            ...platform,
            id: id(7),
            title: say('Bajar 10% «Remarketing – Carrusel»', 'Lower “Remarketing – Carousel” 10%'),
            target: {
              ...budget,
              entityName: say('Remarketing – Carrusel', 'Remarketing – Carousel'),
              field: 'daily_budget',
              before: '90000',
              after: '81000',
              currency: 'MXN',
            },
            status: 'not_applied',
            approval: fixApproval('Ana', FIX_ANA, 960),
            outcome: {
              reason: {
                es: 'Nada cambió: la campaña está en revisión.',
                en: 'Nothing changed: the campaign is in review.',
              },
              at: START,
              confirmedBy: null,
            },
          },
        ],
      };
    }
    case '8':
      return { ...base, cards: [], modules: [], noTabSound: true };
    case '10':
    case '13': {
      const view = keptView(lang, true);
      return {
        sharing: false,
        live: false,
        me: FIX_ANA,
        cards: [],
        kept: view,
        modules: modulesOf(
          lang,
          [FIX_MODULE_CHANNELS, FIX_MODULE_SPEND, FIX_MODULE_ADS, M_DAILY, M_GAUGE],
          [M_DAILY],
          [M_GAUGE],
        ),
      };
    }
    case '12': {
      const view = keptView(lang, false);
      return {
        ...base,
        kept: view,
        cards: [
          fixNewModule(lang, {
            id: '00000000-0000-4000-8000-00000000c301',
            status: 'applying',
            moduleId: M_NEW,
            title: titleOf(modulesOf(lang, [M_NEW]), M_NEW),
            approval: { ...ana, atSeconds: 408 },
            quote: {
              text: say('¿Ya se nota el 20% que subimos?', 'Is the 20% we raised showing yet?'),
              speaker: 'Diego',
              side: 'client',
              atSeconds: 408,
              spanStart: 0,
              spanEnd: 5,
            },
          }),
          fixNote(lang, {
            aboutModuleId: FIX_MODULE_ADS,
            title: say(
              'Decisión · 4 ene: dejar pausado el video de 15 s todo enero',
              'Decision · Jan 4: keep the 15 s video paused all January',
            ),
            target: {
              kind: 'note',
              text: say(
                '«Prospección – Video 15s» sigue pausado en enero.',
                '“Prospecting – Video 15s” stays paused in January.',
              ),
              date: '2027-01-04',
            },
            quote: {
              text: say(
                'El de 15 segundos lo dejamos apagado todo enero.',
                'We keep the 15-second one off all January.',
              ),
              speaker: 'Diego',
              side: 'client',
              atSeconds: 512,
              spanStart: 0,
              spanEnd: 5,
            },
          }),
          { ...costCard, aboutModuleId: FIX_MODULE_CHANNELS },
        ],
        modules: modulesOf(
          lang,
          [FIX_MODULE_SPEND, M_NEW, FIX_MODULE_CHANNELS, FIX_MODULE_ADS],
          [M_NEW],
        ),
      };
    }
    default:
      return { ...base, cards: [], modules: [] };
  }
}

function keptView(lang: Lang, between: boolean): CallBoardView {
  const opened = fixBoardView(
    lang,
    {},
    between
      ? {
          refreshedAt: '2027-01-02T15:00:00.000Z',
          name: lang === 'es' ? 'Revisión semanal' : 'Weekly review',
        }
      : { refreshedAt: NEXT_START },
  );
  const money = (value: number) => ({
    label: lang === 'es' ? 'Inversión' : 'Spend',
    value,
    unit: 'currency' as const,
    currency: 'USD',
  });
  // The month turned since the call: how December closed, read over December's dates.
  const closed = {
    moduleId: FIX_MODULE_SPEND,
    month: '2026-12',
    status: 'ready' as const,
    figure: money(7450),
    readAt: opened.board.refreshedAt ?? NEXT_START,
  };
  const view: CallBoardView = {
    ...opened,
    board: { ...opened.board, closes: [closed] },
    changes: opened.changes.map((change) =>
      change.change.kind === 'new_month'
        ? { ...change, change: { ...change.change, closed } }
        : change,
    ),
  };
  const changes = [
    ...view.changes,
    {
      moduleId: M_DAILY,
      title: 'daily',
      status: 'pending' as const,
      before: money(4200),
      beforeAsOf: '2026-12-28',
      after: null,
      change: { kind: 'reading' as const },
    },
    {
      moduleId: M_GAUGE,
      title: 'gauge',
      status: 'unavailable' as const,
      before: money(5800),
      beforeAsOf: '2026-12-28',
      after: null,
      change: {
        kind: 'no_new_data' as const,
        reason:
          lang === 'es'
            ? 'TikTok pide volver a conectar la cuenta.'
            : 'TikTok asks to reconnect the account.',
        reconnect: { platform: 'TikTok', href: '/settings?section=integrations&platform=tiktok' },
      },
    },
  ];
  return {
    ...view,
    changes: between ? changes : view.changes,
    leftover: [
      ...view.leftover,
      {
        kind: 'platform',
        title:
          lang === 'es'
            ? 'Bajar 10% «Remarketing – Carrusel»'
            : 'Lower “Remarketing – Carousel” 10%',
        owner: null,
        dueAt: null,
        executionId: null,
        state: 'not_yet',
        executionState: 'not_applied',
        overdue: false,
      },
    ],
    progress: between
      ? { updated: 4, reading: 1, failed: 1 }
      : { updated: 4, reading: 0, failed: 0 },
  };
}

/** The invented call's transcript, as the Backend keeps it: who spoke and at what minute. */
function transcriptOf(lang: Lang): CallTranscriptLine[] {
  const es = lang === 'es';
  const line = (
    atSeconds: number,
    side: 'client' | 'agency',
    speaker: string | null,
    text: string,
  ) => ({ atSeconds, side, speaker, text });
  return [
    line(
      12,
      'agency',
      'Ana',
      es
        ? 'Arrancamos con lo de diciembre y después vemos enero.'
        : 'We start with December and then look at January.',
    ),
    line(
      192,
      'client',
      'Diego',
      es ? '¿Cuánto llevamos este mes?' : 'How much are we at this month?',
    ),
    line(
      204,
      'agency',
      'Ana',
      es
        ? 'Lo agrego al tablero, son dos segundos.'
        : "I'll add it to the board, it takes two seconds.",
    ),
    line(280, 'client', 'Diego', es ? '¿Y en Google cuánto va?' : 'And how much on Google?'),
    line(
      461,
      'client',
      'Diego',
      es
        ? '¿Y cuántas clases de prueba nos trae cada canal?'
        : 'And how many trial classes does each channel bring us?',
    ),
    line(
      512,
      'agency',
      'Marco',
      es
        ? 'Instagram trae más que Google esta semana.'
        : 'Instagram brings more than Google this week.',
    ),
    line(
      650,
      'client',
      'Diego',
      es ? 'Subamos un 20% el presupuesto en enero.' : "Let's raise the budget 20% in January.",
    ),
    line(
      755,
      'agency',
      'Marco',
      es
        ? 'Pauso el video de 15 segundos, ya cansó.'
        : "I'm pausing the 15-second video, it's worn out.",
    ),
    line(
      1120,
      'client',
      null,
      es ? 'Mándame el reporte del mes el viernes.' : 'Send me the month report on Friday.',
    ),
  ];
}

function fakeApi(
  lang: Lang,
  scenario: Scenario,
  closed: CallLiveCloseResponse,
): { api: CallLiveApi } {
  let cards = scenario.cards;
  const startedAt = scenario.kept ? NEXT_START : START;
  const stream = fixStream({ startedAt });
  const response = (): CallCardsResponse =>
    fixCards(lang, cards, {
      sharer: { userId: FIX_ANA, name: 'Ana' },
      you: { canApproveBoard: true, canApprovePlatform: true, canStop: scenario.me === FIX_ANA },
    });
  const later = <T,>(value: T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value), 150));
  const put = (card: CallCard) => {
    cards = cards.map((held) => (held.id === card.id ? card : held));
    return card;
  };
  const api: CallLiveApi = {
    start: () => later({ stream }),
    listLive: () => later({ streams: scenario.live ? [stream] : [] }),
    get: () => later({ stream }),
    chunk: () =>
      later({
        stream,
        placed: [],
        replayed: false,
        capped: false,
        cards: [],
        timings: { totalMs: 0 },
      }),
    close: () => later(closed),
    cards: () => later(response()),
    approve: (_brand, _stream, cardId) => {
      if (scenario.later) {
        cards = scenario.later;
        const won = cards.find((held) => held.id === cardId) as CallCard;
        return later({
          outcome: 'already' as const,
          card: won,
          firstBy: won.approval,
          reason: null,
        });
      }
      const card = cards.find((held) => held.id === cardId) as CallCard;
      const approved = put({
        ...card,
        status: 'applying',
        approval: fixApproval('Ana', FIX_ANA, 800),
      });
      return later({ outcome: 'approved' as const, card: approved, firstBy: null, reason: null });
    },
    approveAll: () => {
      const approved = cards
        .filter((card) => card.status === 'proposed' && card.target.kind !== 'platform_change')
        .map((card) =>
          put({ ...card, status: 'applying', approval: fixApproval('Ana', FIX_ANA, 800) }),
        );
      return later({ approved, skipped: [] });
    },
    press: (button, _brand, _stream, cardId) => {
      const card = cards.find((held) => held.id === cardId) as CallCard;
      return later({
        card: put({
          ...card,
          status: button === 'discard' ? 'discarded' : button === 'undo' ? 'undone' : 'applying',
        }),
      });
    },
    tasks: () => later({ executions: [] }),
    keep: () => later({ board: null, archived: false }),
    boards: () =>
      later({
        boards: scenario.kept
          ? [{ ...scenario.kept.board, moduleCount: scenario.modules.length }]
          : [],
      }),
    board: () => later(scenario.kept as CallBoardView),
    transcript: () =>
      later({
        state: 'kept' as const,
        title: closed.stream.title,
        startedAt: closed.stream.startedAt,
        retainDays: null,
        lines: transcriptOf(lang),
      }),
    // A refresh that takes its time, so the page shows it while it reads.
    refresh: () =>
      new Promise((resolve) =>
        setTimeout(() => resolve({ ...(scenario.kept as CallBoardView), refreshed: [] }), 60_000),
      ),
  };
  return { api };
}

const quietHearing: CallTranscriber = {
  name: 'harness',
  hearsTracks: true,
  listen: () => ({ stop: () => undefined }),
};

function wavyMeter(track: MediaStreamTrack | null) {
  const started = Date.now();
  return {
    level: () => (track ? 0.25 + 0.2 * Math.abs(Math.sin((Date.now() - started) / 300)) : 0),
    stop: () => undefined,
  };
}

function fakeTab(withSound: boolean) {
  const stream = typeof MediaStream === 'undefined' ? ({} as MediaStream) : new MediaStream();
  return {
    stream,
    track: withSound
      ? ({ readyState: 'live', stop: () => undefined } as unknown as MediaStreamTrack)
      : null,
    label: withSound ? 'Revisión semanal – Meet' : 'zoom.us',
    surface: withSound ? ('browser' as const) : ('window' as const),
  };
}

function fakeMic(lang: Lang) {
  return {
    stream: typeof MediaStream === 'undefined' ? ({} as MediaStream) : new MediaStream(),
    track: { readyState: 'live', stop: () => undefined } as unknown as MediaStreamTrack,
    label: lang === 'es' ? 'Micrófono de la computadora' : 'Computer microphone',
    deviceId: 'mic-1',
  };
}

function Board({ screen, lang }: { screen: Screen; lang: Lang }) {
  const scenario = useMemo(() => scenarioOf(screen, lang), [screen, lang]);
  const callStart = scenario.kept ? NEXT_START : START;
  useState(() => pinClock(callStart, 6 * 60_000 + 30_000));
  useEffect(() => {
    pinClock(callStart, 6 * 60_000 + 30_000);
    return () => {
      Date.now = REAL_NOW;
    };
  }, [callStart]);
  const phone = useIsMobile();
  const client = useQueryClient();
  const [{ api }] = useState(() => {
    const ended = fixClosed(lang, [...scenario.cards]);
    const closed: CallLiveCloseResponse = {
      ...ended,
      stream: { ...ended.stream, transcriptChars: 18_400 },
      call: {
        id: '00000000-0000-4000-8000-00000000d001',
        brandId: FIX_BRAND,
        title: ended.stream.title,
        source: 'paste',
        format: 'txt',
        occurredAt: START,
        status: 'extracted',
        createdBy: FIX_ANA,
        createdAt: START,
      },
      requests: fixRequests(lang),
    };
    return fakeApi(lang, scenario, closed);
  });
  const [session] = useState<CallLiveSession>(() =>
    createCallLiveSession({
      api,
      transcriber: quietHearing,
      meter: wavyMeter,
      pickTab: async () => fakeTab(true),
    }),
  );
  useEffect(() => {
    if (!scenario.sharing) return;
    void session
      .start({
        brandId: FIX_BRAND,
        title: lang === 'es' ? 'Revisión semanal' : 'Weekly review',
        locale: lang,
        lang: lang === 'es' ? 'es-419' : 'en-US',
        canvasId: FIX_CANVAS,
        tab: fakeTab(!scenario.noTabSound),
        mic: fakeMic(lang),
      })
      .then(() => (scenario.close ? session.stop() : undefined));
    return () => session.reset();
  }, [scenario, session, lang]);

  return (
    <CallLiveDeps api={api} session={session}>
      <div
        className="relative min-h-[100dvh] bg-background"
        data-testid="live-calls-board"
        data-screen={screen}
      >
        <CallBoardLayer
          brandId={FIX_BRAND}
          canvasId={FIX_CANVAS}
          canvasName={lang === 'es' ? 'Revisión semanal' : 'Weekly review'}
          readerId={scenario.me}
          phone={phone}
          onOpenCanvas={() => undefined}
        >
          <LiveFrameHarness brandId={FIX_BRAND} client={client}>
            <div className="px-4 pt-5 pb-16 md:px-8">
              <LiveCanvasView
                lede
                modules={scenario.modules}
                order={scenario.modules.map((module) => module.id)}
              />
            </div>
          </LiveFrameHarness>
        </CallBoardLayer>
      </div>
    </CallLiveDeps>
  );
}

function StartScreen({ lang, kept }: { lang: Lang; kept: boolean }) {
  const copy = callLiveCopy(lang);
  const view = keptView(lang, false);
  const [open, setOpen] = useState(true);
  return (
    <div className="min-h-[100dvh] bg-background p-6" data-testid="live-calls-start">
      <CallStartDialog
        copy={copy}
        open={open}
        onOpenChange={setOpen}
        boards={kept ? [{ ...view.board, moduleCount: 6 }] : []}
        openBoard={null}
        leftoverOf={() => view.leftover}
        transcribes
        problem={null}
        starting={false}
        onStart={() => setOpen(false)}
        devices={{
          pickTab: async () => fakeTab(true),
          openMic: async () => fakeMic(lang),
          listMics: async () => [{ deviceId: 'mic-1', label: fakeMic(lang).label }],
          meter: wavyMeter,
        }}
        initial={{
          tab: fakeTab(true),
          mic: fakeMic(lang),
          mics: [{ deviceId: 'mic-1', label: fakeMic(lang).label }],
        }}
      />
    </div>
  );
}

/** 1a, navigation v2: the row at the top of "…", as a starter, live on the brand, and as a viewer. */
function ButtonScreen() {
  const live = fixStream({ startedAt: new Date(Date.now() - 12 * 60_000).toISOString() });
  const rows: Array<{ key: string; state: CallListenState }> = [
    { key: 'ready', state: { access: 'ready', live: null } },
    { key: 'live', state: { access: 'ready', live } },
    { key: 'locked', state: { access: 'locked', live: null } },
  ];
  return (
    <div className="min-h-[60dvh] bg-background" data-testid="live-calls-button">
      <div className="flex flex-col items-end gap-[110px] p-6 pr-[340px]">
        {rows.map(({ key, state }) => (
          <TopbarMenu key={key} open modal={false}>
            <TopbarMenuTrigger
              className={topbarIconButton(true)}
              aria-label="…"
              data-testid={`live-calls-menu-${key}`}
            >
              <Ellipsis aria-hidden="true" />
            </TopbarMenuTrigger>
            <TopbarMenuContent className="w-[314px]">
              <CallListenRow
                state={state}
                onStart={() => undefined}
                onOpenCanvas={() => undefined}
              />
            </TopbarMenuContent>
          </TopbarMenu>
        ))}
      </div>
    </div>
  );
}

export function LiveCallsHarness({
  messages,
  locale: pageLocale,
}: {
  messages: Record<Lang, AbstractIntlMessages>;
  locale: Lang;
}) {
  const params = useSearchParams();
  const asking = params.get('lang');
  const locale: Lang = asking === 'es' || asking === 'en' ? asking : pageLocale;
  const asked = params.get('s') as Screen | null;
  const screen: Screen = asked && SCREENS.includes(asked) ? asked : '2';
  const [client] = useState<QueryClient>(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  let body: ReactNode;
  if (screen === '1a') body = <ButtonScreen />;
  else if (screen === '1b' || screen === '11')
    body = <StartScreen lang={locale} kept={screen === '11'} />;
  else body = <Board screen={screen} lang={locale} key={screen} />;
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages[locale]}
      timeZone="America/Mexico_City"
    >
      <ToastProvider>
        <QueryClientProvider client={client}>{body}</QueryClientProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}
