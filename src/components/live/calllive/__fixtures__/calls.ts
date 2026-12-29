// An invented weekly call for the tests and the dev harness: a gym's review with three people and
// round numbers. No real brand, person, account or figure; ids are fixed and fake.

import type {
  CallBoard,
  CallBoardView,
  CallCard,
  CallCardsResponse,
  CallLiveCloseResponse,
  CallRequest,
  LiveCallStream,
} from '@continuum/contracts';

export const FIX_BRAND = '00000000-0000-4000-8000-0000000000a1';
export const FIX_STREAM = '00000000-0000-4000-8000-0000000000e5';
export const FIX_CANVAS = '00000000-0000-4000-8000-0000000000d4';
export const FIX_ANA = '00000000-0000-4000-8000-00000000a0a1';
export const FIX_MARCO = '00000000-0000-4000-8000-00000000a0a2';
export const FIX_MODULE_SPEND = '00000000-0000-4000-8000-00000000b001';
export const FIX_MODULE_CHANNELS = '00000000-0000-4000-8000-00000000b002';
export const FIX_MODULE_ADS = '00000000-0000-4000-8000-00000000b003';

const STARTED = '2026-12-28T18:15:00.000Z';
const at = (seconds: number) => new Date(Date.parse(STARTED) + seconds * 1000).toISOString();
const idOf = (n: number) => `00000000-0000-4000-8000-${String(0xc000 + n).padStart(12, '0')}`;

type Lang = 'es' | 'en';
const say = (lang: Lang, es: string, en: string) => (lang === 'es' ? es : en);

export function fixStream(patch: Partial<LiveCallStream> = {}): LiveCallStream {
  return {
    id: FIX_STREAM,
    brandId: FIX_BRAND,
    title: 'Revisión semanal',
    status: 'live',
    canvasId: FIX_CANVAS,
    callId: null,
    createdBy: FIX_ANA,
    chunks: 12,
    transcriptChars: 2400,
    settledChars: 2400,
    questions: [],
    startedAt: STARTED,
    closedAt: null,
    ...patch,
  };
}

function base(n: number, patch: Partial<CallCard>): CallCard {
  return {
    id: idOf(n),
    brandId: FIX_BRAND,
    streamId: FIX_STREAM,
    canvasId: FIX_CANVAS,
    status: 'proposed',
    title: 'card',
    quote: { text: 'quote', speaker: 'Diego', side: 'client', atSeconds: 400, spanStart: 0, spanEnd: 5 },
    resolves: null,
    target: { kind: 'note', text: 'note', date: '2026-12-28' },
    by: 'model',
    moduleId: null,
    approval: null,
    outcome: null,
    proposedMs: 2100,
    createdAt: at(n * 10),
    updatedAt: at(n * 10),
    ...patch,
  };
}

export function fixNewModule(lang: Lang, patch: Partial<CallCard> = {}): CallCard {
  return base(1, {
    title: say(lang, 'Clases de prueba por canal', 'Trial classes by channel'),
    quote: {
      text: say(lang, '¿Y cuántas clases de prueba nos trae cada canal?', 'And how many trial classes does each channel bring?'),
      speaker: 'Diego',
      side: 'client',
      atSeconds: 461,
      spanStart: 10,
      spanEnd: 60,
    },
    target: {
      kind: 'new_module',
      type: 'paid-results-by-channel',
      title: say(lang, 'Clases de prueba por canal', 'Trial classes by channel'),
      params: {},
      reads: say(lang, 'Meta y Google', 'Meta and Google'),
    },
    by: 'rules',
    ...patch,
  });
}

export function fixNote(lang: Lang, patch: Partial<CallCard> = {}): CallCard {
  return base(2, {
    title: say(lang, 'Decisión · 28 dic: subir 20 % el presupuesto en enero', 'Decision · Dec 28: raise the budget 20 % in January'),
    quote: {
      text: say(lang, 'Subamos un 20 % el presupuesto en enero.', "Let's raise the budget 20 % in January."),
      speaker: 'Diego',
      side: 'client',
      atSeconds: 640,
      spanStart: 70,
      spanEnd: 110,
    },
    target: {
      kind: 'note',
      text: say(lang, 'Subir 20 % el presupuesto en enero', 'Raise the budget 20 % in January'),
      date: '2026-12-28',
    },
    ...patch,
  });
}

export function fixChange(lang: Lang, patch: Partial<CallCard> = {}): CallCard {
  return base(3, {
    title: say(lang, 'Sumar TikTok a «Inversión por canal»', 'Add TikTok to “Spend by channel”'),
    quote: {
      text: say(lang, 'Compáralo con TikTok.', 'Compare it with TikTok.'),
      speaker: 'Diego',
      side: 'client',
      atSeconds: 512,
      spanStart: 120,
      spanEnd: 140,
    },
    resolves: say(lang, '«lo» = Inversión por canal', '“it” = Spend by channel'),
    target: {
      kind: 'change_module',
      moduleId: FIX_MODULE_CHANNELS,
      moduleTitle: say(lang, 'Inversión por canal', 'Spend by channel'),
      before: { type: 'paid-spend-by-channel', params: { platforms: 'meta,google' } },
      after: { type: 'paid-spend-by-channel', params: { platforms: 'meta,google,tiktok' } },
      adds: 'TikTok',
      reads: say(lang, 'Meta, Google y TikTok', 'Meta, Google and TikTok'),
    },
    ...patch,
  });
}

export function fixPlatform(lang: Lang, patch: Partial<CallCard> = {}): CallCard {
  return base(4, {
    title: say(lang, 'Pausar el anuncio «Prospección – Video 15s»', 'Pause the ad “Prospecting – Video 15s”'),
    quote: {
      text: say(lang, 'Ese video de 15 segundos ya cansó. Pausemos ese anuncio.', "That 15-second video is tired. Let's pause that ad."),
      speaker: 'Diego',
      side: 'client',
      atSeconds: 731,
      spanStart: 150,
      spanEnd: 210,
    },
    target: {
      kind: 'platform_change',
      platform: 'meta',
      level: 'ad',
      entityId: 'ad-demo-1',
      entityName: say(lang, 'Prospección – Video 15s', 'Prospecting – Video 15s'),
      field: 'status',
      before: 'ACTIVE',
      after: 'PAUSED',
      executionId: '00000000-0000-4000-8000-00000000e001',
      credits: 2,
      undoable: true,
    },
    ...patch,
  });
}

/** A daily budget heard on the call: Meta's minor units in the account's currency (invented). */
export function fixBudget(lang: Lang, patch: Partial<CallCard> = {}): CallCard {
  const pause = fixPlatform(lang);
  return {
    ...pause,
    id: '00000000-0000-4000-8000-00000000c0b1',
    title: say(lang, 'Presupuesto diario de «Prospección – Video 15s»: $800 MXN → $1200 MXN', 'Daily budget of «Prospecting – Video 15s»: $800 MXN → $1,200 MXN'),
    target: {
      ...(pause.target as Extract<CallCard['target'], { kind: 'platform_change' }>),
      level: 'adset',
      field: 'daily_budget',
      before: '80000',
      after: '120000',
      currency: 'MXN',
    },
    ...patch,
  };
}

export function fixApproval(name: string, userId: string, atSeconds: number, via: 'desktop' | 'phone' = 'desktop') {
  return { userId, name, via, at: at(atSeconds), atSeconds };
}

export function fixCards(lang: Lang, cards: CallCard[], patch: Partial<CallCardsResponse> = {}): CallCardsResponse {
  return {
    cards,
    sharer: { userId: FIX_ANA, name: 'Ana' },
    viewers: [
      { userId: FIX_ANA, name: 'Ana López' },
      { userId: FIX_MARCO, name: 'Marco Ruiz' },
    ],
    you: { canApproveBoard: true, canApprovePlatform: true, canStop: true },
    ...patch,
  };
}

export function fixRequests(lang: Lang): CallRequest[] {
  return [
    {
      index: 0,
      title: say(lang, 'Mandar el reporte de diciembre', 'Send the December report'),
      quote: {
        text: say(lang, 'Mándame el reporte del mes el viernes.', 'Send me the monthly report on Friday.'),
        speaker: 'Diego',
        side: 'client',
        atSeconds: 1120,
        spanStart: 300,
        spanEnd: 340,
      },
      owner: { userId: FIX_ANA, name: 'Ana', side: 'team' },
      dueAt: '2027-01-01',
    },
    {
      index: 1,
      title: say(lang, 'Conseguir fotos nuevas de la clase de HIIT', 'Get new photos of the HIIT class'),
      quote: {
        text: say(lang, 'Les mando fotos nuevas de la clase de HIIT esta semana.', "I'll send you new photos of the HIIT class this week."),
        speaker: 'Diego',
        side: 'client',
        atSeconds: 1335,
        spanStart: 350,
        spanEnd: 400,
      },
      owner: { userId: null, name: 'Diego', side: 'client' },
      dueAt: '2026-12-31',
    },
  ];
}

export function fixClosed(lang: Lang, cards: CallCard[]): CallLiveCloseResponse {
  return {
    stream: fixStream({ status: 'closed', closedAt: '2026-12-28T18:49:00.000Z' }),
    call: null,
    filed: { actions: 0, events: 0 },
    by: 'rules',
    cards,
    requests: fixRequests(lang),
  };
}

export function fixBoard(lang: Lang, patch: Partial<CallBoard> = {}): CallBoard {
  return {
    canvasId: FIX_CANVAS,
    brandId: FIX_BRAND,
    name: say(lang, 'Revisión semanal', 'Weekly review'),
    keptAt: '2026-12-28T18:50:00.000Z',
    keptBy: FIX_ANA,
    lastStreamId: FIX_STREAM,
    lastCallAt: '2026-12-28T18:15:00.000Z',
    refreshedAt: null,
    baseline: [],
    baselineAt: '2026-12-28T18:49:00.000Z',
    notes: [
      {
        cardId: idOf(2),
        text: say(lang, 'Decisión · 28 dic: subir 20 % el presupuesto en enero', 'Decision · Dec 28: raise the budget 20 % in January'),
        date: '2026-12-28',
        quote: say(lang, 'Subamos un 20 % el presupuesto en enero.', "Let's raise the budget 20 % in January."),
        speaker: 'Diego',
      },
    ],
    ...patch,
  };
}

export function fixBoardView(lang: Lang, patch: Partial<CallBoardView> = {}, board: Partial<CallBoard> = {}): CallBoardView {
  const money = (value: number | null) => ({
    label: say(lang, 'Inversión', 'Spend'),
    value,
    unit: 'currency' as const,
    currency: 'USD',
  });
  return {
    board: fixBoard(lang, board),
    changes: [
      {
        moduleId: FIX_MODULE_SPEND,
        title: say(lang, 'Inversión del mes en Meta', 'Meta spend this month'),
        status: 'ready',
        before: money(6300),
        beforeAsOf: '2026-12-28',
        after: money(1200),
        change: { kind: 'new_month', month: '2027-01' },
      },
      {
        moduleId: FIX_MODULE_CHANNELS,
        title: say(lang, 'Clases de prueba por canal', 'Trial classes by channel'),
        status: 'ready',
        before: { label: say(lang, 'Clases', 'Classes'), value: 300, unit: 'count' },
        beforeAsOf: '2026-12-28',
        after: { label: say(lang, 'Clases', 'Classes'), value: 336, unit: 'count' },
        change: { kind: 'delta', percent: 12, good: true },
      },
      {
        moduleId: FIX_MODULE_ADS,
        title: say(lang, 'Costo por clase de prueba', 'Cost per trial class'),
        status: 'ready',
        before: money(14),
        beforeAsOf: '2026-12-28',
        after: money(12.9),
        change: { kind: 'delta', percent: -8, good: true },
      },
    ],
    leftover: [
      {
        kind: 'decision',
        title: say(lang, 'Subir 20 % el presupuesto en enero', 'Raise the budget 20 % in January'),
        owner: null,
        dueAt: null,
        executionId: null,
        state: 'done',
        executionState: 'applied',
        overdue: false,
      },
      {
        kind: 'task',
        title: say(lang, 'Mandar el reporte de diciembre', 'Send the December report'),
        owner: { name: 'Ana', side: 'team' },
        dueAt: '2027-01-01',
        executionId: '00000000-0000-4000-8000-00000000e002',
        state: 'in_progress',
        executionState: 'to_approve',
        overdue: false,
      },
      {
        kind: 'task',
        title: say(lang, 'Conseguir fotos nuevas de la clase de HIIT', 'Get new photos of the HIIT class'),
        owner: { name: 'Diego', side: 'client' },
        dueAt: '2026-12-31',
        executionId: '00000000-0000-4000-8000-00000000e003',
        state: 'not_yet',
        executionState: 'task_open',
        overdue: true,
      },
    ],
    progress: { updated: 0, reading: 0, failed: 0 },
    ...patch,
  };
}
