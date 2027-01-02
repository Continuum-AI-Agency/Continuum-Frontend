// Only what is still valid today stays in Ejecutar (owner 2027-01-01): a plan nobody decided expires
// after EXECUTION_OPEN_HOURS, a newer plan on the same object replaces it, or it no longer applies.
// Each leaves the board as a discard with its reason — never a person's «Descartar» — and the card
// says which, in the brand's language.

import { describe, expect, it } from 'bun:test';
import {
  EXECUTION_OPEN_HOURS,
  type Execution,
  executionApprovalSchema,
  executionCardStateOf,
  executionSettledNoteOf,
  liveExecutionFromRows,
  liveExecutionToRow,
} from './executions';

const AT = '2027-01-01T12:00:00.000Z';

const plan = (approval: Partial<Execution['approval']> = {}): Execution => ({
  id: '44444444-4444-4444-8444-444444444444',
  brandId: '11111111-1111-4111-8111-111111111111',
  title: 'Bajar el presupuesto de la Campaña A',
  summary: null,
  source: 'live_chat',
  category: 'change',
  status: 'pending_approval',
  steps: [],
  checks: [],
  credits: {
    perStep: [],
    total: 0,
    balance: null,
    billingLive: false,
    unmetered: false,
    affordable: null,
    charged: 0,
  },
  approval: {
    rule: 'any_member',
    reasons: [],
    approvedBy: null,
    approvedAt: null,
    note: null,
    exceptionNote: null,
    ...approval,
  },
  expectedImpact: null,
  requestedBy: { agent: 'jaina', userId: null },
  sessionRef: null,
  scheduledFor: null,
  measurements: [],
  readOnly: false,
  sourceRef: null,
  executedAt: null,
  createdAt: AT,
  updatedAt: AT,
  language: 'es',
});

describe('a plan that left the board with nobody deciding it', () => {
  it('waits 48 h for a decision', () => {
    expect(EXECUTION_OPEN_HOURS).toBe(48);
  });

  it('keeps its reason through the rows, and a server without it reads the same approval', () => {
    const expired = plan({
      discardedAt: AT,
      discardedBy: null,
      discardReason: { code: 'replaced', replacedBy: { executionId: 'x-2', title: 'Subir 10%' } },
    });
    const back = liveExecutionFromRows(liveExecutionToRow(expired, null), []);
    expect(back.ok && back.value.approval.discardReason).toEqual({
      code: 'replaced',
      replacedBy: { executionId: 'x-2', title: 'Subir 10%' },
    });
    expect(executionApprovalSchema.safeParse(plan().approval).success).toBe(true);
  });

  it('is still «Descartado» on the card, so an older card shows no live buttons', () => {
    expect(
      executionCardStateOf(plan({ discardedAt: AT, discardReason: { code: 'expired' } })),
    ).toBe('discarded');
  });

  it('says why under «Descartado», in the brand language', () => {
    const note = (reason: NonNullable<Execution['approval']['discardReason']>, lang: 'es' | 'en') =>
      executionSettledNoteOf(plan({ discardedAt: AT, discardReason: reason }), lang);
    expect(note({ code: 'expired' }, 'es')).toBe(
      'Venció: pasaron 48 h sin que nadie lo decidiera.',
    );
    expect(note({ code: 'expired' }, 'en')).toBe('Expired: 48 h went by with no decision.');
    expect(note({ code: 'expired', waitedFor: 'admin' }, 'es')).toBe(
      'Venció mientras esperaba a un administrador: sus cifras ya no son las de hoy.',
    );
    expect(
      note({ code: 'replaced', replacedBy: { executionId: 'x-2', title: 'Subir 10%' } }, 'es'),
    ).toBe('Reemplazada por una más nueva: Subir 10%');
    expect(note({ code: 'replaced' }, 'en')).toBe('Replaced by a newer one');
    expect(
      note(
        {
          code: 'no_longer_applies',
          detail: { es: 'el anuncio está archivado', en: 'the ad is archived' },
        },
        'es',
      ),
    ).toBe('Ya no aplica: el anuncio está archivado');
  });

  it('says nothing for a person’s «Descartar» or an open plan', () => {
    expect(executionSettledNoteOf(plan({ discardedAt: AT, discardedBy: null }), 'es')).toBeNull();
    expect(executionSettledNoteOf(plan({ discardReason: { code: 'expired' } }), 'es')).toBeNull();
  });
});
