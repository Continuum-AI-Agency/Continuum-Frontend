// «Lo que espera de ti» as the approved S1 draws it: one row per thing waiting, most urgent first,
// each with its source, one line of why and its own button; what is beyond the first rows is
// summed up in one line. Invented data only.
import { describe, expect, it } from 'bun:test';
import type { AlertData, LiveAlertItem, LiveInboxAction, LiveModule } from '@continuum/contracts';
import { waitingMore, waitingRows } from './waitingRows';

const module = (id: string, type: string): LiveModule =>
  ({ id, type, spec: { type, params: {} } }) as unknown as LiveModule;

const post = (over: Partial<LiveAlertItem>): LiveAlertItem => ({
  id: 'p',
  title: '«Post»',
  body: 'La plataforma la rechazó',
  tone: 'bad',
  ...over,
});

const posts: AlertData = {
  severity: 'critical',
  headline: '5 publicaciones no salieron',
  items: [
    post({
      id: 'facebook:unconfirmed',
      title: '«Clase abierta»',
      body: 'Puede que haya salido: revísala en Facebook',
      tone: 'warning',
      platform: 'facebook',
      failure: {
        kind: 'unconfirmed',
        action: null,
        tone: 'unconfirmed',
        platform: 'facebook',
        storedReason: null,
      },
      action: { label: 'Abrir en el planner', kind: 'href', value: '/organic?tab=planner' },
    }),
    post({
      id: 'd-tiktok',
      title: '«Reto 15 min: día 1»',
      body: 'TikTok limita las publicaciones desde apps: reprográmala para hoy',
      platform: 'tiktok',
      draftIds: ['d-tiktok'],
      failure: {
        kind: 'tiktok_format',
        action: 'reschedule',
        tone: 'error',
        platform: 'tiktok',
        storedReason: null,
      },
    }),
    post({
      id: 'linkedin:connection_expired',
      title: 'LinkedIn · 3 publicaciones',
      body: 'La conexión venció el lun 28',
      platform: 'linkedin',
      draftIds: ['d1', 'd2', 'd3'],
      failure: {
        kind: 'connection_expired',
        action: 'reconnect',
        tone: 'error',
        platform: 'linkedin',
        storedReason: null,
      },
      action: { label: 'Reconectar LinkedIn', kind: 'href', value: '/settings/integrations' },
    }),
  ],
};

const scout: AlertData = {
  severity: 'warning',
  headline: 'El costo por clase pasó tu regla',
  body: '$160 en Prospección; tu regla avisa arriba de $150',
};

const action = (over: Partial<LiveInboxAction>): LiveInboxAction =>
  ({
    id: 'a',
    brandId: '00000000-0000-4000-8000-000000000000',
    origin: 'optimizer',
    sourceRef: { id: 'r' },
    kind: 'pause',
    title: 'Pausar «Prospección – Video 15s»',
    target: { platform: 'meta', level: 'ad', id: '1', name: 'Prospección – Video 15s' },
    before: [{ label: 'Recomendación', value: 'pendiente' }],
    after: [
      { label: 'Recomendación', value: 'aprobada' },
      { label: 'Efecto', value: 'El Optimizer pausa el anuncio' },
    ],
    projectedImpact: null,
    status: 'proposed',
    confirm: { tool: 'optimizer_manage', action: 'set_recommendation_status', args: {} },
    writesPlatform: true,
    requiresAdmin: false,
    adminReasons: [],
    sessionRef: null,
    proposedBy: { agent: 'optimizer', userId: null },
    decidedBy: null,
    decidedAt: null,
    note: null,
    error: null,
    receipt: null,
    revertOf: null,
    revertedBy: null,
    expiresAt: null,
    createdAt: '2026-12-30T12:00:00.000Z',
    updatedAt: '2026-12-30T12:00:00.000Z',
    seq: 1,
    ...over,
  }) as LiveInboxAction;

const pause = action({ id: 'pause' });
const budget = action({
  id: 'budget',
  origin: 'chat',
  kind: 'budget',
  title: 'Subir «Carrusel – Clase gratis»',
  target: { platform: 'meta', level: 'adset', id: '2', name: 'Carrusel – Clase gratis' },
  before: [{ label: 'Presupuesto diario', value: '$1,200' }],
  after: [{ label: 'Presupuesto diario', value: '$1,440' }],
  spendEffect: {
    label: 'Presupuesto diario',
    before: 1200,
    after: 1440,
    delta: 240,
    currency: 'MXN',
    cadence: 'per_day',
  },
  sessionRef: { agent: 'jaina', sessionId: 's1' } as LiveInboxAction['sessionRef'],
  proposedBy: { agent: 'jaina', userId: null },
});
const draft = (id: string, name: string, when: string) =>
  action({
    id,
    origin: 'organic',
    kind: 'schedule',
    title: name,
    target: { platform: 'instagram', level: 'post', id, name },
    before: [{ label: 'Estado', value: 'borrador' }],
    after: [{ label: 'Estado', value: `programado para ${when}` }],
    proposedBy: { agent: 'organic', userId: null },
  });
const fromClaude = action({
  id: 'claude',
  origin: 'chat',
  kind: 'watch_rule',
  title: 'Avisarme si el costo por clase pasa de $150',
  target: { platform: 'continuum', level: 'watchman', id: 'w', name: 'Scout' },
  before: [],
  after: [{ label: 'Regla', value: 'activa' }],
  writesPlatform: false,
  sessionRef: { agent: 'mcp', sessionId: 's2' } as LiveInboxAction['sessionRef'],
  proposedBy: { agent: 'mcp', userId: null },
});

const input = (over: Partial<Parameters<typeof waitingRows>[0]> = {}) => ({
  posts: { module: module('m-posts', 'publish-failed-alert'), data: posts },
  scouts: [{ module: module('m-scout', 'watchman-paid-alert'), data: scout }],
  actions: [
    fromClaude,
    draft('d-a', 'Entrena 15 min', '2026-12-31 12:00'),
    pause,
    budget,
    draft('d-b', 'Reto de enero', '2026-12-31 18:00'),
  ],
  decidable: () => true,
  impactOf: (a: LiveInboxAction) =>
    a.id === 'pause' ? { value: '−$11', label: 'por clase', tone: 'good' as const } : undefined,
  locale: 'es' as const,
  ...over,
});

describe('waitingRows', () => {
  it('spells a budget change in money with its code, and keeps the field text without one', () => {
    const rowOf = (over: Partial<LiveInboxAction>, locale: 'es' | 'en' = 'es') =>
      waitingRows({ ...input({ actions: [{ ...budget, ...over }] }), locale }).find(
        (row) => row.key === 'action:budget',
      );
    expect(rowOf({}, 'en')?.why.change).toMatchObject({
      before: '$1,200 MXN',
      after: '$1,440 MXN',
    });
    expect(
      rowOf({ spendEffect: { ...budget.spendEffect!, before: 85.5, after: 102.6 } })?.why.change,
    ).toMatchObject({ before: '$85.50 MXN', after: '$103 MXN' });
    // No currency, no opening figure, or another field: the source's own text stays.
    for (const spendEffect of [
      { ...budget.spendEffect!, currency: null },
      { ...budget.spendEffect!, before: null },
      { ...budget.spendEffect!, label: 'Presupuesto total' },
    ])
      expect(rowOf({ spendEffect })?.why.change).toMatchObject({
        before: '$1,200',
        after: '$1,440',
      });
  });

  it('orders a refused post, Scout, the changes to apply, an unconfirmed post, drafts, a conversation', () => {
    const rows = waitingRows(input());
    expect(rows.map((row) => row.key)).toEqual([
      'post:d-tiktok',
      'post:linkedin:connection_expired',
      'scout:m-scout',
      'action:pause',
      'action:budget',
      'post:facebook:unconfirmed',
      'drafts:d-a,d-b',
      'action:claude',
    ]);
  });

  it('names each row as S1 does, with its source and one line of why', () => {
    const [tiktok, linkedin, alert, paused, raised] = waitingRows(input());
    expect(tiktok).toMatchObject({
      title: '«Reto 15 min: día 1» no salió',
      source: 'Planner',
      mark: 'tiktok',
      why: { text: 'TikTok limita las publicaciones desde apps: reprográmala para hoy' },
    });
    expect(linkedin).toMatchObject({
      title: '3 publicaciones de LinkedIn no salieron',
      mark: 'linkedin',
      why: { text: 'la conexión venció el lun 28' },
    });
    expect(alert).toMatchObject({
      title: 'El costo por clase pasó tu regla',
      source: 'Scout',
      mark: 'scout',
      why: { text: '$160 en Prospección; tu regla avisa arriba de $150' },
    });
    // The Optimizer's own fields say its recommendation is pending; a pause turns a running ad off.
    expect(paused).toMatchObject({
      title: 'Pausar «Prospección – Video 15s»',
      source: 'Optimizador',
      mark: 'meta',
      why: {
        change: { before: 'Activo', after: 'En pausa', words: true },
        impact: { value: '−$11', label: 'por clase', tone: 'good' },
      },
    });
    expect(raised).toMatchObject({
      source: 'Jaina',
      // The field text carries no currency; the spend effect's figures read with their code.
      why: {
        change: { before: '$1,200 MXN', after: '$1,440 MXN', words: false, per: 'diarios' },
      },
    });
  });

  it('gives each row its own button', () => {
    const rows = waitingRows(input());
    const byKey = new Map(rows.map((row) => [row.key, row.button]));
    expect(byKey.get('post:d-tiktok')).toEqual({
      kind: 'reschedule',
      label: 'Reprogramar',
      tone: 'bad',
    });
    expect(byKey.get('post:linkedin:connection_expired')).toEqual({
      kind: 'href',
      label: 'Reconectar LinkedIn',
      href: '/settings/integrations',
      tone: 'bad',
      icon: 'plug',
    });
    expect(byKey.get('scout:m-scout')).toEqual({
      kind: 'ask',
      label: 'Preguntar por qué',
      question: '¿Por qué el costo por clase pasó tu regla?',
    });
    expect(byKey.get('action:pause')).toEqual({
      kind: 'apply',
      label: 'Aplicar en Meta',
      platform: 'Meta',
    });
    expect(byKey.get('drafts:d-a,d-b')).toEqual({ kind: 'review', label: 'Revisar y aprobar' });
  });

  it('marks the paid buttons, which wait while the brand is paused; reconnecting stays free', () => {
    const paid = Object.fromEntries(waitingRows(input()).map((row) => [row.key, row.paid]));
    expect(paid).toEqual({
      'post:d-tiktok': true,
      'post:linkedin:connection_expired': false,
      'scout:m-scout': true,
      'action:pause': true,
      'action:budget': true,
      'post:facebook:unconfirmed': false,
      'drafts:d-a,d-b': false,
      'action:claude': true,
    });
  });

  it('sends a change this reader may not approve to the queue, unpaid', () => {
    const [row] = waitingRows(
      input({ posts: null, scouts: [], actions: [pause], decidable: () => false }),
    );
    expect(row?.button).toEqual({ kind: 'review', label: 'Revisar' });
    expect(row?.paid).toBe(false);
  });

  it('groups the drafts in one row with their names and days', () => {
    const drafts = waitingRows(input()).find((row) => row.key.startsWith('drafts:'));
    expect(drafts).toMatchObject({
      title: '2 borradores para el jueves',
      source: 'Planner',
      why: { text: '«Entrena 15 min» y «Reto de enero» · jue 31, 12:00 y 18:00' },
    });
  });

  it("says when the drafts go out from the brand's day; the summed-up line names the weekday", () => {
    const drafts = (today: string) =>
      waitingRows(input({ today })).find((row) => row.key.startsWith('drafts:'));
    expect(drafts('2026-12-30')?.title).toBe('2 borradores salen mañana');
    expect(drafts('2026-12-30')?.short.label(2)).toBe('2 borradores para el jueves');
    expect(drafts('2026-12-31')?.title).toBe('2 borradores salen hoy');
    expect(drafts('2026-12-31')?.short.label(2)).toBe('2 borradores salen hoy');
    const spread = waitingRows(
      input({
        actions: [draft('d-a', 'Uno', '2026-12-31 12:00'), draft('d-b', 'Dos', '2027-01-02 09:00')],
      }),
    ).find((row) => row.key.startsWith('drafts:'));
    expect(spread).toMatchObject({
      title: '2 borradores por aprobar',
      why: { text: '«Uno» y «Dos» · jue 31, 12:00 y sáb 2, 09:00' },
    });
  });

  it('names two drafts at most, then how many more', () => {
    const many = waitingRows(
      input({
        posts: null,
        scouts: [],
        actions: [
          draft('d-1', 'Uno', '2026-12-31 12:00'),
          draft('d-2', 'Dos', '2026-12-31 13:00'),
          draft('d-3', 'Tres', '2026-12-31 14:00'),
          draft('d-4', 'Cuatro', '2026-12-31 15:00'),
        ],
        today: '2026-12-31',
      }),
    );
    expect(many[0]).toMatchObject({
      title: '4 borradores salen hoy',
      why: { text: '«Uno», «Dos» y 2 más' },
    });
  });

  // A queue held one draft due that day and many whose day had passed without an approval; the
  // source files those with their old day before and «al aprobarlo» after. All of them read
  // «salen hoy» because the one dated draft was the only day the row found.
  describe('drafts past their date', () => {
    const late = (id: string, name: string, when: string) =>
      action({
        id,
        origin: 'organic',
        kind: 'publish',
        title: name,
        target: { platform: 'instagram', level: 'post', id, name },
        before: [
          { label: 'Estado', value: 'borrador' },
          { label: 'Fecha', value: when },
        ],
        after: [
          { label: 'Estado', value: 'publicado' },
          { label: 'Fecha', value: 'al aprobarlo' },
        ],
        proposedBy: { agent: 'organic', userId: null },
      });
    const queue = () =>
      waitingRows(
        input({
          actions: [
            late('l-1', 'Antiguo', '2026-08-01 13:00'),
            draft('d-a', 'Entrena 15 min', '2026-12-30 13:00'),
            late('l-2', 'Ayer', '2026-12-29 13:00'),
            late('l-3', 'Anteayer', '2026-12-28 13:00'),
            pause,
            fromClaude,
          ],
          today: '2026-12-30',
        }),
      );

    it('says «sale hoy» only of the draft that goes out today', () => {
      const due = queue().find((row) => row.key.startsWith('drafts:'));
      expect(due).toMatchObject({ key: 'drafts:d-a', title: '1 borrador sale hoy' });
    });

    it('puts the late ones in a row of their own, last, with two names and their dates', () => {
      const rows = queue();
      expect(rows.at(-1)).toMatchObject({
        key: 'drafts-late:l-1,l-2,l-3',
        title: '3 borradores con la fecha vencida',
        why: { text: '«Antiguo», «Ayer» y 1 más · vencieron entre el 1 ago y el 29 dic' },
        button: { kind: 'review', label: 'Revisar' },
      });
      expect(rows.at(-2)?.key).toBe('action:claude');
    });

    it('sums them up apart in the footer, in English too', () => {
      const rows = queue();
      expect(waitingMore(rows.slice(-2), 'es')).toBe(
        '1 aprobación de tu conversación con Claude y 3 borradores con la fecha vencida',
      );
      const en = waitingRows(
        input({
          posts: null,
          scouts: [],
          actions: [late('l-3', 'Anteayer', '2026-12-28 13:00')],
          locale: 'en',
        }),
      );
      expect(en[0]).toMatchObject({
        title: '1 draft past its date',
        why: { text: '«Anteayer» · was due Dec 28' },
      });
    });

    it('a day is said only when every draft goes out on it', () => {
      const mixed = waitingRows(
        input({
          posts: null,
          scouts: [],
          actions: [
            draft('d-a', 'Hoy', '2026-12-30 13:00'),
            { ...draft('d-u', 'Sin día', ''), after: [{ label: 'Estado', value: 'publicado' }] },
          ],
          today: '2026-12-30',
        }),
      );
      expect(mixed[0]?.title).toBe('2 borradores por aprobar');
    });
  });

  it('an Action that writes nowhere is approved, not «Aplicar en» a key', () => {
    const creative = action({
      id: 'creative',
      origin: 'live_executable',
      kind: 'other',
      title: 'Crear un borrador sobre «Un tema»',
      target: { platform: 'organic', level: 'draft', id: 'topic:1', name: 'Un tema' },
      before: [{ label: 'Borrador', value: null }],
      after: [{ label: 'Tendencia', value: 'Un tema' }],
      writesPlatform: false,
      proposedBy: { agent: 'jaina', userId: null },
    });
    const [row] = waitingRows(input({ posts: null, scouts: [], actions: [creative] }));
    expect(row?.button).toEqual({ kind: 'apply', label: 'Aprobar', platform: null });
    const [en] = waitingRows(
      input({ posts: null, scouts: [], actions: [creative], locale: 'en' as const }),
    );
    expect(en?.button).toEqual({ kind: 'apply', label: 'Approve', platform: null });
  });

  it('marks a post that may have gone out as amber', () => {
    const facebook = waitingRows(input()).find((row) => row.key === 'post:facebook:unconfirmed');
    expect(facebook).toMatchObject({ title: '«Clase abierta» quizá no salió', warn: true });
    expect(facebook?.button).toMatchObject({ kind: 'href', tone: 'warn', icon: 'open' });
  });

  it("production's old `body` and `actions` (the first post again) add no row", () => {
    const first = posts.items?.[0];
    if (!first) throw new Error('the fixture names a first post');
    const withOld: AlertData = {
      ...posts,
      body: `${first.title}: ${first.body}`,
      ...(first.action ? { actions: [first.action] } : {}),
    };
    const keys = (data: AlertData) =>
      waitingRows(
        input({ posts: { module: module('m-posts', 'publish-failed-alert'), data } }),
      ).map((row) => row.key);
    expect(keys(withOld)).toEqual(keys(posts));
  });

  it('is empty with nothing waiting', () => {
    expect(waitingRows(input({ posts: null, scouts: [], actions: [] }))).toEqual([]);
  });
});

describe('waitingMore', () => {
  it('sums up the rows beyond the first five as S1 does', () => {
    const rows = waitingRows(input());
    expect(waitingMore(rows.slice(5), 'es')).toBe(
      'Facebook sin confirmar, 2 borradores para el jueves y 1 aprobación de tu conversación con Claude',
    );
  });

  it('counts several of a kind together', () => {
    const rows = waitingRows(
      input({ posts: null, scouts: [], actions: [pause, action({ id: 'pause-2' })] }),
    );
    expect(waitingMore(rows, 'es')).toBe('2 cambios del Optimizador');
  });
});
