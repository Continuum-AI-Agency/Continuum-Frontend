// Invented, neutral Ejecutar data for the render tests and the dev harness (/live-execute): a demo
// brand's week laid out as the approved mockup's (four columns, a week plan, three launches, four
// blockers, four measured changes). Nothing here is a real client, id or figure.

import type {
  Execution,
  ExecutionCheck,
  ExecutionListResponse,
  ExecutionListView,
  ExecutionMeasurement,
  ExecutionStep,
} from '@continuum/contracts';

export const EXECUTE_BRAND_ID = '00000000-0000-4000-8000-00000000e001';
export const EXECUTE_USER_ID = '00000000-0000-4000-8000-00000000e002';
/** Wednesday of the week of 14 to 20 December 2026: every date is read against it. */
export const EXECUTE_NOW = new Date('2026-12-16T15:00:00.000Z');

const at = (days: number, hour = 12) =>
  new Date(Date.UTC(2026, 11, 16 + days, hour, 0, 0)).toISOString();
let serial = 0;
const uuid = (prefix: string) =>
  `00000000-0000-4000-8000-${prefix}${String((serial += 1)).padStart(12 - prefix.length, '0')}`;

const reason = (es: string, en: string) => ({ es, en });
export const check = (
  key: ExecutionCheck['key'],
  status: ExecutionCheck['status'],
  es: string,
  en = es,
): ExecutionCheck => ({ key, status, reason: reason(es, en), stepId: null });

type StepInit = Partial<ExecutionStep> & { title: string };

export function step(init: StepInit): ExecutionStep {
  return {
    id: uuid('5'),
    position: 0,
    kind: 'platform_change',
    params: { kind: 'platform_change', write: 'update_entity', params: {} },
    status: 'pending',
    diff: { target: null, rows: [] },
    checks: [],
    credits: 5,
    undo: { available: false, reason: null },
    result: null,
    error: null,
    attempts: 0,
    completedBy: null,
    startedAt: null,
    finishedAt: null,
    ...init,
  };
}

export function humanTask(
  title: string,
  owner: string,
  side: 'team' | 'client',
  dueDays: number,
  instructions: string,
  status: ExecutionStep['status'] = 'waiting',
): ExecutionStep {
  return step({
    title,
    kind: 'human_task',
    params: {
      kind: 'human_task',
      owner: { userId: null, name: owner, side },
      dueAt: at(dueDays, 15),
      instructions,
    },
    credits: 0,
    status,
  });
}

const measurement = (
  horizonDays: 7 | 14,
  executedDays: number,
  values: {
    metric: string;
    before: number;
    after: number | null;
    verdict: ExecutionMeasurement['verdict'];
    currency?: string;
  },
): ExecutionMeasurement => ({
  horizonDays,
  dueAt: at(executedDays + horizonDays),
  measuredAt: values.after === null ? null : at(executedDays + horizonDays),
  verdict: values.after === null ? null : values.verdict,
  metric: values.metric,
  before: values.before,
  after: values.after,
  ...(values.currency ? { currency: values.currency } : {}),
  note: null,
});

type ExecutionInit = Partial<Execution> & { title: string };

export function execution(init: ExecutionInit): Execution {
  const steps = init.steps ?? [step({ title: init.title })];
  const total = steps.reduce((sum, s) => sum + s.credits, 0);
  return {
    id: uuid('e'),
    brandId: EXECUTE_BRAND_ID,
    summary: null,
    source: 'live_chat',
    category: 'change',
    status: 'pending_approval',
    checks: steps.flatMap((s) => s.checks),
    credits: {
      perStep: steps.map((s) => ({ stepId: s.id, kind: s.kind, credits: s.credits })),
      total,
      balance: 1200,
      billingLive: true,
      unmetered: false,
      affordable: true,
      charged: 0,
    },
    approval: {
      rule: 'any_member',
      reasons: [],
      approvedBy: null,
      approvedByName: null,
      approvedAt: null,
      note: null,
      exceptionNote: null,
    },
    expectedImpact: null,
    requestedBy: { agent: 'jaina', userId: null },
    sessionRef: null,
    scheduledFor: null,
    measurements: [],
    readOnly: false,
    sourceRef: null,
    executedAt: null,
    createdAt: at(-1),
    updatedAt: at(-1),
    ...init,
    steps,
  };
}

const approved = (name: string, days = -1) => ({
  rule: 'any_member' as const,
  reasons: [],
  approvedBy: EXECUTE_USER_ID,
  approvedByName: name,
  approvedAt: at(days),
  note: null,
  exceptionNote: null,
});
const impact = (
  text: string,
  metric: string | null = null,
  better: 'up' | 'down' | null = null,
) => ({
  text,
  metric,
  better,
});

const doneStep = (title: string, undo = true) =>
  step({
    title,
    status: 'done',
    undo: { available: undo, reason: undo ? null : 'La plataforma no lo permite.' },
    result: { summary: 'Aplicado.', platformRef: null, at: at(-2) },
    startedAt: at(-2),
    finishedAt: at(-2),
  });

const launchTarget = (platform: string, level: string, name: string) => ({
  platform,
  level,
  id: `${level}-1`,
  name,
});

/** The brand's open items (view=active). */
export function activeExecutions(): Execution[] {
  return [
    execution({
      title: 'Pausar el anuncio con menos clics',
      source: 'optimizer',
      status: 'draft',
      expectedImpact: impact('+$900 al mes'),
      approval: approved('Ana R.', 0),
      createdAt: at(0),
    }),
    execution({
      title: 'Subir el presupuesto de prospección a $500 por día',
      source: 'live_chat',
      status: 'pending_approval',
      expectedImpact: impact('+12 resultados por semana'),
    }),
    execution({
      title: 'Excluir una ubicación de baja calidad',
      source: 'optimizer',
      status: 'draft',
      expectedImpact: impact('−3% costo'),
      approval: approved('Diego P.', -1),
    }),
    execution({
      title: 'Responder a la promo de un competidor con la oferta de enero',
      source: 'recommended_actions',
      status: 'scheduled',
      scheduledFor: at(0, 13),
      expectedImpact: impact('+6% alcance'),
      approval: approved('Lucía M.'),
    }),
    execution({
      title: 'Cambiar la puja a costo objetivo',
      source: 'optimizer',
      status: 'scheduled',
      scheduledFor: at(2, 11),
      expectedImpact: impact('−5% costo por resultado'),
      approval: approved('Ana R.'),
    }),
    execution({
      title: 'Prueba A/B de titulares en prospección',
      source: 'live_chat',
      status: 'running',
      steps: [
        doneStep('Crear la variante B'),
        step({ title: 'Medir 7 días', status: 'running', startedAt: at(-4) }),
        step({ title: 'Elegir la ganadora' }),
      ],
      expectedImpact: impact('−8% costo esperado'),
      approval: approved('Ana R.', -4),
    }),
    execution({
      title: 'Duplicar el video testimonio con un público nuevo',
      source: 'manual',
      status: 'running',
      steps: [
        doneStep('Duplicar el conjunto'),
        step({ title: 'Salir de aprendizaje', status: 'running', startedAt: at(-5) }),
      ],
      expectedImpact: impact('+10 resultados'),
      approval: approved('Lucía M.', -5),
    }),
    execution({
      title: 'Prospección enero',
      category: 'launch',
      source: 'live_chat',
      status: 'scheduled',
      scheduledFor: at(20, 12),
      approval: approved('Lucía M.'),
      steps: [
        step({
          title: 'Crear la campaña',
          diff: { target: launchTarget('meta', 'campaign', 'DEMO_PROSP_ENE'), rows: [] },
          checks: [
            check('naming', 'green', 'Sigue el esquema de la marca'),
            check('budget', 'green', '$500 por día, dentro del tope del mes'),
            check('pixel', 'green', 'Evento recibido hace 2 horas'),
            check('utm', 'green', 'Completas en los 4 anuncios'),
            check('dates', 'green', '5 al 31 de enero'),
          ],
        }),
      ],
    }),
    execution({
      title: 'Reel de presentación, 9:16',
      category: 'launch',
      source: 'live_chat',
      status: 'pending_approval',
      steps: [
        step({
          title: 'Aprobar el render',
          kind: 'forge_render',
          params: { kind: 'forge_render', actionId: '00000000-0000-4000-8000-0000000000f1' },
          diff: { target: launchTarget('meta', 'creative', 'DEMO_REEL_V3'), rows: [] },
          credits: 2,
          checks: [
            check('naming', 'green', 'Sigue el esquema de la marca'),
            check('budget', 'green', 'Usa el del conjunto de prospección'),
            check('pixel', 'green', 'Evento activo'),
            check('utm', 'yellow', 'Falta utm_content'),
            check('dates', 'green', 'Desde el lun 4 ene'),
          ],
        }),
      ],
    }),
    execution({
      title: 'Carrusel: 5 consejos de la semana',
      category: 'launch',
      source: 'manual',
      status: 'scheduled',
      scheduledFor: at(2, 22),
      approval: approved('Ana R.'),
      steps: [
        step({
          title: 'Programar el carrusel',
          kind: 'organic',
          params: {
            kind: 'organic',
            draftId: '00000000-0000-4000-8000-0000000000f2',
            publish: false,
          },
          diff: {
            target: launchTarget('instagram', 'post', 'Carrusel: 5 consejos de la semana'),
            rows: [],
          },
          credits: 2,
          checks: [
            check('naming', 'green', 'Título y texto alternativo listos'),
            check('budget', 'skipped', 'No aplica, es orgánico'),
            check('pixel', 'skipped', 'No aplica'),
            check('utm', 'yellow', 'El link de la bio no tiene UTM'),
            check('dates', 'yellow', 'Choca con otro post a la misma hora'),
          ],
        }),
      ],
    }),
  ];
}

/** Done, undone and the read-only mirrors (view=history). */
export function historyExecutions(): Execution[] {
  return [
    execution({
      title: 'Mover presupuesto de alcance a prospección',
      status: 'done',
      steps: [doneStep('Mover el presupuesto')],
      approval: approved('Ana R.', -15),
      executedAt: at(-15),
      updatedAt: at(-1),
      expectedImpact: impact('−10% costo por resultado', 'cost_per_result', 'down'),
      measurements: [
        measurement(7, -15, {
          metric: 'cost_per_result',
          before: 52,
          after: 47,
          verdict: 'worked',
          currency: 'MXN',
        }),
        measurement(14, -15, {
          metric: 'cost_per_result',
          before: 52,
          after: 44,
          verdict: 'worked',
          currency: 'MXN',
        }),
      ],
    }),
    execution({
      title: 'Creativo nuevo: reel de presentación',
      source: 'manual',
      status: 'done',
      steps: [doneStep('Publicar el reel')],
      approval: approved('Lucía M.', -1),
      executedAt: at(-1),
      measurements: [
        measurement(7, -1, { metric: 'results', before: 40, after: null, verdict: null }),
        measurement(14, -1, { metric: 'results', before: 40, after: null, verdict: null }),
      ],
    }),
    execution({
      title: 'Renombrar 12 conjuntos con el esquema de nombres',
      source: 'optimizer',
      status: 'done',
      readOnly: true,
      sourceRef: { kind: 'optimizer_action', id: 'opt-1' },
      steps: [doneStep('Renombrar', false)],
      approval: approved('Diego P.', -2),
      executedAt: at(-2),
      expectedImpact: impact('sin efecto en costo'),
    }),
    execution({
      title: 'Pausar 2 anuncios cansados',
      source: 'optimizer',
      status: 'done',
      readOnly: true,
      sourceRef: { kind: 'optimizer_action', id: 'opt-2' },
      steps: [doneStep('Pausar', false)],
      executedAt: at(-18),
      updatedAt: at(-18),
      expectedImpact: impact('CTR más alto', 'ctr', 'up'),
      measurements: [
        measurement(7, -18, { metric: 'ctr', before: 1.2, after: 1.23, verdict: 'inconclusive' }),
        measurement(14, -18, { metric: 'ctr', before: 1.2, after: 1.21, verdict: 'inconclusive' }),
      ],
    }),
    execution({
      title: 'Público nuevo en mensajes',
      source: 'manual',
      status: 'done',
      steps: [doneStep('Cambiar el público')],
      executedAt: at(-21),
      updatedAt: at(-21),
      expectedImpact: impact('Costo por resultado más bajo', 'cost_per_result', 'down'),
      measurements: [
        measurement(7, -21, {
          metric: 'cost_per_result',
          before: 40,
          after: 44,
          verdict: 'did_not_work',
          currency: 'MXN',
        }),
        measurement(14, -21, {
          metric: 'cost_per_result',
          before: 40,
          after: 46,
          verdict: 'did_not_work',
          currency: 'MXN',
        }),
      ],
    }),
    execution({
      title: 'Puja automática en mensajes',
      source: 'optimizer',
      status: 'done',
      readOnly: true,
      sourceRef: { kind: 'optimizer_action', id: 'opt-3' },
      steps: [doneStep('Cambiar la puja', false)],
      executedAt: at(-26),
      updatedAt: at(-26),
      expectedImpact: impact('Más resultados', 'results', 'up'),
      measurements: [
        measurement(7, -26, { metric: 'results', before: 60, after: 67, verdict: 'worked' }),
        measurement(14, -26, { metric: 'results', before: 60, after: 74, verdict: 'worked' }),
      ],
    }),
  ];
}

/** The week's tasks (view=week). */
export function weekExecutions(): Execution[] {
  const task = (
    title: string,
    owner: string,
    side: 'team' | 'client',
    due: number,
    status: Execution['status'],
    extra: Partial<Execution> = {},
  ) =>
    execution({
      title,
      category: side === 'client' ? 'client_blocker' : 'weekly_task',
      source: 'manual',
      status,
      steps: [
        humanTask(title, owner, side, due, `${title}.`, status === 'done' ? 'done' : 'waiting'),
      ],
      ...extra,
    });
  return [
    task('Conectar la analítica del sitio', 'Lucía M.', 'client', -2, 'done', { source: 'manual' }),
    task('Armar 3 variantes de copy para prospección', 'Ana R.', 'team', 0, 'running', {
      source: 'recommended_actions',
    }),
    task('Aprobar el copy y el creativo de enero', 'Lucía M.', 'client', 1, 'pending_approval', {
      source: 'live_chat',
    }),
    task(
      'Revisar los nombres que propone el Optimizer',
      'Diego P.',
      'team',
      2,
      'pending_approval',
      {
        source: 'optimizer',
      },
    ),
    task('Mandar los precios de los planes nuevos', 'Lucía M.', 'client', -1, 'running', {
      source: 'live_chat',
    }),
    task('Publicar el reel de presentación', 'Ana R.', 'team', 3, 'scheduled', {
      source: 'manual',
    }),
  ];
}

/** What the client still owes (view=blockers). */
export function blockerExecutions(): Execution[] {
  const blocker = (title: string, days: number, due: number, message: string) =>
    execution({
      title,
      category: 'client_blocker',
      source: 'manual',
      status: 'running',
      createdAt: at(-days),
      steps: [humanTask(title, 'Lucía M.', 'client', due, message)],
    });
  return [
    blocker(
      'Acceso de administrador a la cuenta de anuncios',
      4,
      1,
      'Hola, para arrancar la prueba de búsqueda necesitamos acceso de administrador a la cuenta de anuncios. ¿Podrás antes del jueves? Gracias.',
    ),
    blocker(
      '6 fotos nuevas del local',
      1,
      2,
      'Hola, para la campaña de enero nos faltan 6 fotos nuevas. ¿Llegas para el viernes?',
    ),
    blocker(
      'Aprobar el copy y el creativo de enero',
      2,
      1,
      'Hola, ya está listo el reel de enero con el copy nuevo. ¿Lo puedes aprobar?',
    ),
    blocker(
      'Precios de los planes nuevos',
      3,
      -1,
      'Hola, para armar la página de la oferta nos faltan los precios de los planes.',
    ),
  ];
}

export function listResponse(
  view: ExecutionListView,
  executions: Execution[],
  access = { canApprove: true, canPropose: true },
): ExecutionListResponse {
  const counts: Record<string, number> = {};
  for (const e of executions) counts[e.status] = (counts[e.status] ?? 0) + 1;
  return { view, executions, access, counts, unavailable: [] };
}

/** All four views, as the Backend answers them. */
export function executeViews(access = { canApprove: true, canPropose: true }) {
  return {
    active: listResponse('active', activeExecutions(), access),
    history: listResponse('history', historyExecutions(), access),
    week: listResponse('week', weekExecutions(), access),
    blockers: listResponse('blockers', blockerExecutions(), access),
  };
}
