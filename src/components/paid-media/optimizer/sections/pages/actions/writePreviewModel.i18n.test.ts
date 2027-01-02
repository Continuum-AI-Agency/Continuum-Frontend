import { describe, expect, it } from 'bun:test';
import { createTranslator } from 'next-intl';
import en from '../../../../../../../messages/scale/en.json';
import es from '../../../../../../../messages/scale/es.json';
import { guardrailChecks } from './writePreviewModel';

const portfolio = {
  apply_mode: 'autopilot' as const,
  max_change_pct_per_cycle: 0.2,
  max_daily_apply_minor: 130_000,
  daily_total: 1_180,
};

describe('guardrailChecks in the page language', () => {
  it('words every check in Spanish when given the Spanish catalog', () => {
    const uiTranslate = createTranslator({
      locale: 'es',
      messages: { scale: es },
      namespace: 'scale',
    });
    const checks = guardrailChecks({
      portfolio,
      moves: [{ change_pct: 0.35 }],
      currency: 'MXN',
      uiTranslate,
      uiLocale: 'es',
    });
    expect(checks.map((check) => check.label)).toEqual([
      'Máx. 20% por ciclo',
      'Máx. $1,300 MXN/día aplicado',
      'Los objetos nuevos se crean EN PAUSA',
      'Deshacer el mismo día',
    ]);
    expect(checks[0]?.detail).toBe('1 movimiento lo supera y espera a una persona');
    const words = checks.flatMap((check) => [check.label, check.detail]).join(' ');
    expect(words).not.toMatch(/\b(Max|per cycle|applied|moves?|person|Undo|created)\b/);
  });

  it('keeps the English catalog equal to the English fallback', () => {
    const uiTranslate = createTranslator({
      locale: 'en',
      messages: { scale: en },
      namespace: 'scale',
    });
    const input = {
      portfolio,
      moves: [{ change_pct: 0.35 }, { change_pct: 0.4 }],
      currency: 'MXN',
    };
    const translated = guardrailChecks({ ...input, uiTranslate, uiLocale: 'en' });
    const fallback = guardrailChecks(input);
    expect(translated).toEqual(fallback);
  });
});
