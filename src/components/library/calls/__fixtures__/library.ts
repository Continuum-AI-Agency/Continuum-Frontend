// An invented brand's calls for «Llamadas» (the approved screens L1–L5): the same people, titles,
// minutes and states the mockups draw, so the built screens can be laid beside them. Nothing here
// is a real brand, person or conversation. Times are UTC; the screens read them in Mexico City.
//
// The «hasta el …» days follow the mockups, which counted 3 months as calendar months (25 nov →
// 25 feb); the Backend counts 90 days (→ 23 feb). That is a question for the owner, not the UI.

import type {
  CallLibraryResponse,
  CallLibraryRow,
  CallPageItem,
  CallPageLine,
  CallPageResponse,
  CallParticipant,
  CallRetention,
  CallSearchResponse,
  CallTextMark,
} from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import type { CallLibraryApi } from '../api';

export const FIX_LIB_BRAND = '00000000-0000-4000-8000-0000000ca11b';
export const FIX_LIB_BRAND_NAME = 'Studio Fuerza';
export const FIX_LIB_BOARD = '00000000-0000-4000-8000-0000000ca1b0';
/** The day the screens are drawn: 28 Dec 2026, 21:00 in Mexico City (tonight's run is 29 Dec 04:20). */
export const FIX_LIB_NOW = new Date('2026-12-29T03:00:00.000Z');

const id = (n: number) => `00000000-0000-4000-8000-0000000ca${String(n).padStart(3, '0')}`;
export const FIX_CALL_REVIEW = id(1);
export const FIX_CALL_KICKOFF = id(7);
export const FIX_CALL_NOVEMBER = id(5);

const ANA: CallParticipant = { name: 'Ana López', side: 'agency' };
const MARCO: CallParticipant = { name: 'Marco Ruiz', side: 'agency' };
const DIEGO: CallParticipant = { name: 'Diego Gómez', side: 'client' };
const LAURA: CallParticipant = { name: 'Laura Peña', side: 'client' };

const BOARD_NAME = 'Revisión semanal con Studio Fuerza';

export const FIX_RETENTION: CallRetention = {
  retainDays: 90,
  scope: 'words',
  updatedAt: null,
  updatedByName: null,
};

type RowSeed = {
  n: number;
  at: string;
  minutes: number | null;
  title: string;
  source: CallLibraryRow['source'];
  format?: CallLibraryRow['format'];
  people: CallParticipant[];
  decisions: number;
  tasks: number;
  done: number;
  board?: boolean;
  until?: string;
  goneAt?: string;
};

const row = (seed: RowSeed): CallLibraryRow => ({
  id: id(seed.n),
  title: seed.title,
  source: seed.source,
  format: seed.format ?? 'txt',
  status: 'extracted',
  occurredAt: seed.at,
  endedAt:
    seed.minutes === null
      ? null
      : new Date(Date.parse(seed.at) + seed.minutes * 60_000).toISOString(),
  durationSeconds: seed.minutes === null ? null : seed.minutes * 60,
  participants: seed.people,
  counts: {
    decisions: seed.decisions,
    requests: seed.tasks,
    tasks: seed.tasks,
    tasksDone: seed.done,
  },
  board: seed.board ? { canvasId: FIX_LIB_BOARD, name: BOARD_NAME } : null,
  words: seed.goneAt
    ? { state: 'gone', at: seed.goneAt, reason: 'retention', byName: null }
    : { state: 'kept', until: seed.until ?? null },
});

export const FIX_LIB_CALLS: CallLibraryRow[] = [
  row({
    n: 1,
    at: '2026-12-28T18:15:00.000Z',
    minutes: 34,
    title: 'Revisión semanal',
    source: 'listen',
    people: [ANA, MARCO, DIEGO],
    decisions: 2,
    tasks: 3,
    done: 0,
    board: true,
    until: '2027-03-28T18:15:00.000Z',
  }),
  row({
    n: 2,
    at: '2026-12-21T18:00:00.000Z',
    minutes: 29,
    title: 'Revisión semanal',
    source: 'listen',
    people: [ANA, DIEGO],
    decisions: 1,
    tasks: 2,
    done: 2,
    board: true,
    until: '2027-03-21T18:00:00.000Z',
  }),
  row({
    n: 3,
    at: '2026-12-17T23:30:00.000Z',
    minutes: 47,
    title: 'Plan de promos de enero',
    source: 'upload',
    format: 'vtt',
    people: [ANA, MARCO, DIEGO, LAURA],
    decisions: 3,
    tasks: 4,
    done: 1,
    until: '2027-03-17T23:30:00.000Z',
  }),
  row({
    n: 4,
    at: '2026-12-14T18:00:00.000Z',
    minutes: 31,
    title: 'Revisión semanal',
    source: 'listen',
    people: [ANA, DIEGO],
    decisions: 1,
    tasks: 1,
    done: 1,
    board: true,
    until: '2027-03-14T18:00:00.000Z',
  }),
  row({
    n: 5,
    at: '2026-11-25T16:00:00.000Z',
    minutes: 52,
    title: 'Revisión mensual de noviembre',
    source: 'paste',
    people: [ANA, DIEGO, LAURA],
    decisions: 3,
    tasks: 2,
    done: 1,
    until: '2027-02-25T16:00:00.000Z',
  }),
  row({
    n: 6,
    at: '2026-11-12T22:00:00.000Z',
    minutes: 38,
    title: 'Brief de la campaña de Año Nuevo',
    source: 'granola',
    people: [ANA, MARCO, DIEGO],
    decisions: 2,
    tasks: 3,
    done: 3,
    until: '2027-02-12T22:00:00.000Z',
  }),
  row({
    n: 7,
    at: '2026-09-21T17:00:00.000Z',
    minutes: 61,
    title: 'Arranque con Studio Fuerza',
    source: 'upload',
    format: 'docx',
    people: [ANA, MARCO, DIEGO, LAURA],
    decisions: 4,
    tasks: 6,
    done: 5,
    goneAt: '2026-12-22T10:20:00.000Z',
  }),
  row({
    n: 8,
    at: '2026-09-08T19:00:00.000Z',
    minutes: null,
    title: 'Diagnóstico de la cuenta',
    source: 'paste',
    people: [ANA, DIEGO],
    decisions: 2,
    tasks: 2,
    done: 2,
    goneAt: '2026-12-09T10:20:00.000Z',
  }),
];

export const fixLibrary = (over: Partial<CallLibraryResponse> = {}): CallLibraryResponse => ({
  calls: FIX_LIB_CALLS,
  retention: FIX_RETENTION,
  canChange: true,
  ...over,
});

const s = (clock: string) => {
  const [m, sec] = clock.split(':').map(Number);
  return (m ?? 0) * 60 + (sec ?? 0);
};

const item = (over: Partial<CallPageItem> & Pick<CallPageItem, 'title'>): CallPageItem => ({
  who: null,
  side: null,
  atSeconds: null,
  lineIdx: null,
  quote: null,
  state: 'none',
  executionId: null,
  executionState: null,
  cardStatus: null,
  platform: null,
  dueAt: null,
  ...over,
});

/** L3: «Revisión semanal» of 28 Dec, its words kept. 214 lines: the mockup's 12, then the rest. */
export function fixReviewPage(): CallPageResponse {
  const said: [string, 'Ana' | 'Marco' | 'Diego', string, CallPageLine['mark']][] = [
    ['00:12', 'Ana', 'Arrancamos con lo de diciembre y después vemos enero.', null],
    ['03:12', 'Diego', '¿Cuánto llevamos gastado en Meta este mes?', null],
    ['03:24', 'Ana', 'Lo agrego al tablero: van $126,800, el 68% del mes.', null],
    ['07:40', 'Diego', '¿Y cuántas clases de prueba nos trajo cada canal?', null],
    ['08:12', 'Diego', 'Entonces quedamos en subir 20% el presupuesto en enero.', 'decision'],
    ['08:31', 'Marco', 'Lo dejo anotado y lo armo en Ejecutar para el 1 de enero.', null],
    ['10:02', 'Diego', 'Compáralo con TikTok, por favor.', null],
    ['12:35', 'Diego', 'Ese video de 15 segundos ya cansó. Pausemos ese anuncio.', 'platform'],
    ['12:50', 'Ana', 'Lo dejamos pausado hasta tener uno nuevo.', 'decision'],
    ['15:10', 'Diego', 'Y bájale 10% al de remarketing.', 'platform'],
    ['18:40', 'Diego', 'Mándame el reporte del mes el viernes.', 'request'],
    ['22:15', 'Diego', 'Les mando fotos nuevas de la clase de HIIT esta semana.', 'request'],
  ];
  const lines: CallPageLine[] = said.map(([clock, speaker, text, mark], idx) => ({
    idx,
    atSeconds: s(clock),
    side: speaker === 'Diego' ? 'client' : 'agency',
    speaker,
    text,
    mark,
  }));
  const filler = [
    'Va, eso lo vemos la semana que entra.',
    'Perfecto, lo anoto.',
    '¿Algo más de enero?',
    'Sí, lo revisamos con el equipo.',
  ];
  for (let idx = lines.length; idx < 214; idx += 1) {
    const at = s('22:30') + (idx - lines.length) * 5;
    lines.push({
      idx,
      atSeconds: at,
      side: idx % 3 === 0 ? 'client' : 'agency',
      speaker: idx % 3 === 0 ? 'Diego' : idx % 3 === 1 ? 'Ana' : 'Marco',
      text: filler[idx % filler.length] as string,
      mark: null,
    });
  }
  const base = FIX_LIB_CALLS[0] as CallLibraryRow;
  return {
    call: { ...base, language: 'es', byName: 'Ana' },
    retention: FIX_RETENTION,
    canDelete: true,
    lines,
    decisions: [
      item({
        title: 'Subir 20% el presupuesto en enero',
        who: 'Diego',
        side: 'client',
        atSeconds: s('08:12'),
        lineIdx: 4,
        state: 'in_progress',
        executionState: 'task_open',
        dueAt: '2027-01-01',
      }),
      item({
        title: 'Dejar pausado el video de 15 s hasta tener uno nuevo',
        who: 'Ana',
        side: 'agency',
        atSeconds: s('12:50'),
        lineIdx: 8,
      }),
    ],
    platform: [
      item({
        title: 'Pausar «Prospección – Video 15s»',
        who: 'Diego',
        side: 'client',
        atSeconds: s('12:35'),
        lineIdx: 7,
        state: 'done',
        cardStatus: 'applied',
        platform: 'meta',
      }),
      item({
        title: 'Bajar 10% «Remarketing – Carrusel»',
        who: 'Diego',
        side: 'client',
        atSeconds: s('15:10'),
        lineIdx: 9,
        state: 'not_yet',
        cardStatus: 'not_applied',
        platform: 'meta',
      }),
    ],
    tasks: [
      item({
        title: 'Mandar el reporte de diciembre',
        who: 'Ana',
        side: 'agency',
        atSeconds: s('18:40'),
        lineIdx: 10,
        state: 'in_progress',
        executionState: 'task_open',
        dueAt: '2027-01-01',
      }),
      item({
        title: 'Conseguir fotos nuevas de la clase de HIIT',
        who: 'Diego',
        side: 'client',
        atSeconds: s('22:15'),
        lineIdx: 11,
        state: 'in_progress',
        executionState: 'task_open',
        dueAt: '2026-12-31',
      }),
      item({
        title: 'Subir el reel de rutina como anuncio',
        who: 'Marco',
        side: 'agency',
        atSeconds: s('27:03'),
        state: 'not_yet',
        executionState: 'to_approve',
        dueAt: '2026-12-29',
      }),
    ],
    board: { canvasId: FIX_LIB_BOARD, name: BOARD_NAME, modules: 6, notes: 1 },
  };
}

/** L5: «Arranque con Studio Fuerza» of 21 Sep, its words gone at 3 months. */
export function fixKickoffPage(): CallPageResponse {
  const base = FIX_LIB_CALLS[6] as CallLibraryRow;
  const done = (title: string, who: string, clock: string, side: 'agency' | 'client') =>
    item({ title, who, side, atSeconds: s(clock), state: 'done', executionState: 'task_done' });
  return {
    call: { ...base, language: 'es', byName: 'Ana' },
    retention: FIX_RETENTION,
    canDelete: true,
    lines: [],
    decisions: [
      item({
        title: 'Pautar solo en Meta y Google hasta marzo',
        who: 'Diego',
        side: 'client',
        atSeconds: s('14:20'),
      }),
      item({
        title: 'Meta del mes: 300 clases de prueba',
        who: 'Laura',
        side: 'client',
        atSeconds: s('22:05'),
      }),
      item({
        title: 'Los anuncios no publican precios ni descuentos',
        who: 'Diego',
        side: 'client',
        atSeconds: s('37:40'),
      }),
      item({
        title: 'Reporte mensual el primer viernes de cada mes',
        who: 'Ana',
        side: 'agency',
        atSeconds: s('55:10'),
      }),
    ],
    platform: [],
    tasks: [
      done('Conectar Meta y Google a Continuum', 'Marco', '08:30', 'agency'),
      done('Mandar fotos de las clases', 'Diego', '31:15', 'client'),
      done('Armar la campaña de clase gratis', 'Ana', '40:02', 'agency'),
      item({
        title: 'Instalar el píxel en la página de inscripción',
        who: 'Marco',
        side: 'agency',
        atSeconds: s('47:30'),
        state: 'not_yet',
        executionState: 'to_approve',
      }),
      done('Subir el primer reel', 'Ana', '50:12', 'agency'),
      done('Revisar los textos de los anuncios', 'Marco', '58:40', 'agency'),
    ],
    board: null,
  };
}

/**
 * L6 / L6b: «Revisión mensual de noviembre» (25 Nov, pasted by Ana), the call a chat answer cites at
 * «min 22:02». Kept: its lines from 18:02 to 26:40, the mockup's nine around the decision. Gone: the
 * brand keeps the words 2 weeks, so they went on 10 Dec; the decision stays, with who and the minute.
 */
export function fixNovemberPage({ gone = false }: { gone?: boolean } = {}): CallPageResponse {
  const base = FIX_LIB_CALLS[4] as CallLibraryRow;
  const said: [string, 'Ana' | 'Diego' | 'Laura', string, CallPageLine['mark']][] = [
    ['18:02', 'Diego', 'Google no nos trae clases, bájale a la mitad en diciembre.', 'platform'],
    ['18:30', 'Ana', 'Va, lo preparo para que lo apruebes.', null],
    ['19:10', 'Laura', '¿Y el Buen Fin cómo nos fue al final?', null],
    ['19:45', 'Ana', 'Ahora lo vemos, traje los números de la semana.', null],
    ['20:34', 'Ana', 'Pasemos a lo del Buen Fin.', null],
    ['20:51', 'Laura', 'Entraron 140 inscripciones esa semana.', null],
    ['21:15', 'Diego', 'El descuento del Buen Fin nos llenó de gente que no se quedó.', null],
    ['21:40', 'Ana', 'Lo vimos: 6 de cada 10 que entraron con descuento no renovaron.', null],
    [
      '22:02',
      'Diego',
      'Entonces el año que viene nada de descuento. Mejor clase gratis.',
      'decision',
    ],
    ['22:30', 'Ana', 'Va, lo dejo anotado como decisión.', null],
    ['23:05', 'Laura', '¿Y lo de Google cómo quedó?', null],
    ['23:12', 'Ana', 'Lo bajo a la mitad a partir del 1 de diciembre.', null],
    ['24:40', 'Diego', 'Perfecto. ¿Qué más traes para enero?', null],
    ['25:30', 'Ana', 'Dos ideas: el reel de rutina y una clase gratis por inscripción.', null],
    ['26:40', 'Ana', 'Para enero probemos el reel de rutina como anuncio.', 'request'],
  ];
  const lines: CallPageLine[] = said.map(([clock, speaker, text, mark], idx) => ({
    idx,
    atSeconds: s(clock),
    side: speaker === 'Ana' ? 'agency' : 'client',
    speaker,
    text,
    mark,
  }));
  const kept = (over: Partial<CallPageItem> & Pick<CallPageItem, 'title'>) =>
    item(gone ? { ...over, lineIdx: null, quote: null } : over);
  return {
    call: {
      ...base,
      language: 'es',
      byName: 'Ana',
      ...(gone
        ? {
            words: {
              state: 'gone' as const,
              at: '2026-12-10T10:20:00.000Z',
              reason: 'retention' as const,
              byName: null,
            },
          }
        : {}),
    },
    retention: gone ? { ...FIX_RETENTION, retainDays: 14 } : FIX_RETENTION,
    canDelete: true,
    lines: gone ? [] : lines,
    decisions: [
      kept({
        title: 'No repetir el descuento del Buen Fin',
        who: 'Diego',
        side: 'client',
        atSeconds: s('22:02'),
        lineIdx: 8,
        quote: 'Entonces el año que viene nada de descuento. Mejor clase gratis.',
      }),
    ],
    platform: [
      kept({
        title: 'Bajar Google a la mitad en diciembre',
        who: 'Diego',
        side: 'client',
        atSeconds: s('18:02'),
        lineIdx: 0,
        quote: 'Google no nos trae clases, bájale a la mitad en diciembre.',
        state: 'done',
        cardStatus: 'applied',
        platform: 'google',
      }),
    ],
    tasks: [
      kept({
        title: 'Probar el reel de rutina como anuncio en enero',
        who: 'Ana',
        side: 'agency',
        atSeconds: s('26:40'),
        lineIdx: 14,
        quote: 'Para enero probemos el reel de rutina como anuncio.',
        state: 'not_yet',
        executionState: 'to_approve',
      }),
    ],
    board: null,
  };
}

/** Marks every word that starts with the search (and its plural), as the Backend's search does. */
export function marksOf(text: string, q: string): CallTextMark[] {
  const marks: CallTextMark[] = [];
  const hay = text.toLowerCase();
  let at = hay.indexOf(q.toLowerCase());
  while (at !== -1) {
    let end = at + q.length;
    while (end < text.length && /\p{L}/u.test(text[end] as string)) end += 1;
    marks.push({ start: at, end });
    at = hay.indexOf(q.toLowerCase(), end);
  }
  return marks;
}

/** L2: «descuento» across the brand's calls. */
export function fixSearch(q = 'descuento'): CallSearchResponse {
  const pick = (n: number) => {
    const c = FIX_LIB_CALLS[n - 1] as CallLibraryRow;
    return {
      id: c.id,
      title: c.title,
      source: c.source,
      format: c.format,
      occurredAt: c.occurredAt,
      durationSeconds: c.durationSeconds,
      words: c.words,
    };
  };
  const line = (
    idx: number,
    clock: string,
    speaker: string,
    side: 'agency' | 'client',
    text: string,
  ) => ({
    idx,
    atSeconds: s(clock),
    side,
    speaker,
    text,
    marks: marksOf(text, q),
  });
  const decision = (
    index: number,
    clock: string,
    owner: string,
    text: string,
    state: CallPageItem['state'],
  ) => ({
    index,
    text,
    owner,
    side: 'client' as const,
    atSeconds: s(clock),
    state,
    executionState: null,
    marks: marksOf(text, q),
  });
  return {
    q,
    counts: { lines: 5, linesCalls: 2, decisions: 3, decisionsCalls: 3 },
    groups: [
      {
        call: pick(3),
        lines: [
          line(
            40,
            '12:48',
            'Laura',
            'client',
            'Nada de descuentos en la inscripción; mejor la primera clase gratis.',
          ),
          line(
            42,
            '13:05',
            'Ana',
            'agency',
            'Va. Entonces el anuncio no dice descuento, dice «tu primera clase va por nosotros».',
          ),
          line(
            97,
            '31:02',
            'Diego',
            'client',
            'Si alguien pide descuento en recepción, que se lo den, pero que no salga en Meta.',
          ),
        ],
        decisions: [
          decision(
            1,
            '31:40',
            'Diego',
            'La promo de enero va sin descuento: primera clase gratis',
            'done',
          ),
        ],
      },
      {
        call: pick(5),
        lines: [
          line(
            61,
            '21:15',
            'Diego',
            'client',
            'El descuento del Buen Fin nos llenó de gente que no se quedó.',
          ),
          line(
            63,
            '21:40',
            'Ana',
            'agency',
            'Lo vimos: 6 de cada 10 que entraron con descuento no renovaron.',
          ),
        ],
        decisions: [decision(2, '22:02', 'Diego', 'No repetir el descuento del Buen Fin', 'none')],
      },
      {
        call: pick(7),
        lines: [],
        decisions: [
          decision(2, '37:40', 'Diego', 'Los anuncios no publican precios ni descuentos', 'none'),
        ],
      },
    ],
  };
}

/** An in-page Backend over the fixtures: what the harness and the render tests read. */
export function fixCallLibraryApi(
  opts: {
    canChange?: boolean;
    delayMs?: number;
    calls?: CallLibraryRow[];
    /** L6b: the November call's words are gone (the brand keeps them 2 weeks). */
    novemberGone?: boolean;
  } = {},
): CallLibraryApi {
  let retention = FIX_RETENTION;
  let calls = opts.calls ?? FIX_LIB_CALLS;
  const wait = <T>(value: T) =>
    opts.delayMs
      ? new Promise<T>((resolve) => setTimeout(() => resolve(value), opts.delayMs))
      : Promise.resolve(value);
  return {
    library: () => wait(fixLibrary({ calls, retention, canChange: opts.canChange ?? true })),
    search: (query) => wait(fixSearch(query.q)),
    page: (_brandId, callId) => {
      if (callId === FIX_CALL_KICKOFF) return wait(fixKickoffPage());
      if (callId === FIX_CALL_REVIEW) return wait(fixReviewPage());
      if (callId === FIX_CALL_NOVEMBER) return wait(fixNovemberPage({ gone: opts.novemberGone }));
      const found = calls.find((call) => call.id === callId);
      if (!found) return Promise.reject(new ApiError('not found', 404));
      return wait({
        ...fixReviewPage(),
        call: { ...found, language: 'es', byName: 'Ana' },
        board: null,
      });
    },
    setRetention: (input) => {
      retention = { ...retention, retainDays: input.retainDays, scope: input.scope };
      return wait({ retention, canChange: true });
    },
    remove: (_brandId, callId, scope) => {
      const found = calls.find((call) => call.id === callId) ?? null;
      calls = scope === 'all' ? calls.filter((call) => call.id !== callId) : calls;
      return wait({
        scope,
        call:
          scope === 'all' || !found
            ? null
            : {
                ...found,
                words: {
                  state: 'gone',
                  at: new Date().toISOString(),
                  reason: 'person',
                  byName: 'Ana',
                },
              },
      });
    },
    transcript: () =>
      wait({
        name: 'revision-semanal-2026-12-28.txt',
        text: '[00:12] Ana (agencia): Arrancamos…\n',
      }),
  };
}
