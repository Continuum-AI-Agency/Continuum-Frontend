// Shape fixtures for the remake gesture — invented data (the Frontend repo is public): a synthetic
// brand, a synthetic reference account and synthetic ids. The Backend answers these shapes; the
// contracts parse them here so a drift in either copy fails the test, not the browser.

import {
  type RemakeConfirmResponse,
  type RemakeInspectionResponse,
  remakeConfirmResponseSchema,
  remakeInspectionResponseSchema,
} from '@continuum/contracts';

export const SYNTHETIC_BRAND_ID = '00000000-0000-4000-8000-000000000001';
export const SYNTHETIC_INSPECTION_ID = '00000000-0000-4000-8000-0000000000a1';
export const SYNTHETIC_URL = 'https://www.instagram.com/reel/SyntheticCode1/';

const SOURCE = { surface: 'mcp', tool: 'content_reference', action: 'inspect' } as const;

export const RUNNING: RemakeInspectionResponse = remakeInspectionResponseSchema.parse({
  inspectionId: SYNTHETIC_INSPECTION_ID,
  status: 'running',
  startedAt: '2026-12-03T12:00:00.000Z',
});

function readyIn(locale: 'es' | 'en', overrides: Record<string, unknown> = {}) {
  const es = locale === 'es';
  return remakeInspectionResponseSchema.parse({
    inspectionId: SYNTHETIC_INSPECTION_ID,
    status: 'ready',
    readyAt: '2026-12-03T12:00:30.000Z',
    expiresAt: '2026-12-03T12:25:00.000Z',
    reference: {
      url: SYNTHETIC_URL,
      account: 'reference_account_a',
      kind: 'reel',
      reused: false,
    },
    modules: [
      {
        type: 'remake-beats',
        archetype: 'table',
        title: es ? 'Estructura de la referencia' : 'The reference’s structure',
        envelope: {
          status: 'ready',
          source: SOURCE,
          data: {
            columns: [
              { key: 'step', label: es ? 'Paso' : 'Step', kind: 'text' },
              { key: 'role', label: es ? 'Rol' : 'Role', kind: 'badge' },
              { key: 'purpose', label: es ? 'Para qué sirve' : 'What it does', kind: 'text' },
            ],
            rows: [
              {
                key: 'beat-1',
                cells: {
                  step: { text: '1' },
                  role: { badge: { label: es ? 'Gancho' : 'Hook', tone: 'info' } },
                  purpose: {
                    text: es
                      ? 'Frena el scroll con una pregunta.'
                      : 'Stops the scroll with a question.',
                  },
                },
              },
              {
                key: 'beat-2',
                cells: {
                  step: { text: '2' },
                  role: { badge: { label: es ? 'Prueba' : 'Proof', tone: 'neutral' } },
                  purpose: { text: es ? 'Muestra el resultado.' : 'Shows the result.' },
                },
              },
            ],
          },
        },
      },
      {
        type: 'remake-facts',
        archetype: 'narrative',
        title: es ? 'Qué la hace funcionar' : 'What makes it work',
        envelope: {
          status: 'ready',
          source: SOURCE,
          data: {
            headline: es ? 'Pregunta directa al problema' : 'A direct question at the problem',
            paragraphs: [es ? 'Cierre: invita a escribir.' : 'Close: invites a message.'],
          },
        },
      },
    ],
    why: es
      ? 'Un reel corto es la forma sintética del anuncio.'
      : 'A short reel is the synthetic shape of the ad.',
    engine: 'headless_guided',
    cost: {
      credits: 230,
      usd: 2.3,
      spends: true,
      balance: 5000,
      unmetered: false,
      billingLive: true,
      planCode: 'plan_a',
      affordable: true,
    },
    draft: {
      tool: 'content_reference',
      action: 'recreate',
      mode: 'confirm',
      engine: 'headless_guided',
      maxUsd: 2.3,
      delivers: 'headless_run',
    },
    canConfirm: true,
    ...overrides,
  });
}

export const READY_ES = readyIn('es');
export const READY_EN = readyIn('en');
export const READY_BLOCKED = readyIn('es', {
  canConfirm: false,
  blocked: 'El costo (230 créditos) supera tu saldo (100 créditos).',
  cost: { ...(READY_ES.status === 'ready' ? READY_ES.cost : {}), balance: 100, affordable: false },
});

/** The read the client role gets: the structure, no cost, balance or plan, and nothing to confirm. */
export const READY_CLIENT = readyIn('es', {
  canConfirm: false,
  blocked: 'Tu agencia confirma esta versión antes de hacerla.',
  cost: {
    credits: null,
    usd: null,
    spends: true,
    balance: null,
    unmetered: false,
    billingLive: false,
    planCode: '',
    affordable: null,
  },
  draft: {
    tool: 'content_reference',
    action: 'recreate',
    mode: 'confirm',
    engine: 'headless_guided',
    maxUsd: null,
    delivers: 'headless_run',
  },
});

export const FAILED: RemakeInspectionResponse = remakeInspectionResponseSchema.parse({
  inspectionId: SYNTHETIC_INSPECTION_ID,
  status: 'failed',
  reasonCode: 'no_data',
  code: 'reference_post_not_found',
  reason: 'Instagram did not return that post: it must be public.',
});

export const STARTED: RemakeConfirmResponse = remakeConfirmResponseSchema.parse({
  status: 'started',
  inspectionId: SYNTHETIC_INSPECTION_ID,
  engine: 'headless_guided',
  published: false,
  draft: { kind: 'headless_run', ids: {}, jobId: 'job_synthetic' },
  credits: 230,
  message: 'Está en marcha: el reel aparecerá como borrador en tu biblioteca. No se publica.',
});

export const REFUSED: RemakeConfirmResponse = remakeConfirmResponseSchema.parse({
  status: 'refused',
  inspectionId: SYNTHETIC_INSPECTION_ID,
  code: 'insufficient_credits',
  reason: 'El costo (230 créditos) supera tu saldo (100 créditos).',
});
