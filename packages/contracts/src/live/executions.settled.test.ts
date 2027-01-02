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
  executionOpenSinceOf,
  executionSettledNoteOf,
  executionWaitNoteOf,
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

// «Descartado por Ana R.» (follow-up, 2027-01-02): a read names the person who discarded a plan,
// from the id the row keeps.
describe('who discarded it', () => {
  it('keeps the name a read fills in', () => {
    const discarded = plan({
      discardedAt: AT,
      discardedBy: '22222222-2222-4222-8222-222222222222',
      discardedByName: 'Ana Rodríguez',
    });
    const parsed = executionApprovalSchema.safeParse(discarded.approval);
    expect(parsed.success && parsed.data.discardedByName).toBe('Ana Rodríguez');
    expect(
      executionApprovalSchema.safeParse({ ...discarded.approval, discardedByName: null }).success,
    ).toBe(true);
  });
});

// A member approved it and it waits for an admin (owner via coordinator, 2027-01-02, F9): the 48 h
// restart from that approval, and whoever reads the card sees how long is left.
describe('the wait for an admin', () => {
  const waiting = (approval: Partial<Execution['approval']>, over: Partial<Execution> = {}) => ({
    ...plan({ approvedAt: AT, waitingFor: 'admin', ...approval }),
    status: 'scheduled' as const,
    createdAt: '2026-12-30T12:00:00.000Z',
    ...over,
  });
  const hoursLater = (h: number) => new Date(Date.parse(AT) + h * 3_600_000);

  it('counts from when it began to wait, not from the proposal', () => {
    expect(executionOpenSinceOf(waiting({ waitingSince: AT }))).toBe(AT);
    expect(executionOpenSinceOf(waiting({}))).toBe(AT);
    expect(executionOpenSinceOf(plan())).toBe(plan().createdAt);
  });

  it('says «Vence en X h si nadie lo aprueba», rounded up, in the brand language', () => {
    expect(executionWaitNoteOf(waiting({ waitingSince: AT }), 'es', hoursLater(2.5))).toBe(
      'Vence en 46 h si nadie lo aprueba',
    );
    expect(executionWaitNoteOf(waiting({ waitingSince: AT }), 'en', hoursLater(47.9))).toBe(
      'Expires in 1 h unless someone approves it',
    );
  });

  it('says nothing once past, for a person’s own plan, or when it does not wait', () => {
    expect(executionWaitNoteOf(waiting({ waitingSince: AT }), 'es', hoursLater(48))).toBeNull();
    expect(
      executionWaitNoteOf(waiting({ waitingSince: AT }, { source: 'manual' }), 'es', hoursLater(1)),
    ).toBeNull();
    expect(executionWaitNoteOf(plan(), 'es', hoursLater(1))).toBeNull();
  });
});
