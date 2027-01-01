import { describe, expect, it } from 'bun:test';
import { homeObjectivesFailureMessage } from './homeProfile.server';

// 2026-12-30: a Spanish brand's Home told a failed goal save in English.
describe('homeObjectivesFailureMessage', () => {
  it('tells a failed save in the brand language', () => {
    expect(homeObjectivesFailureMessage('save', 'es')).toBe(
      'No se pudieron guardar tus metas. Inténtalo de nuevo.',
    );
    expect(homeObjectivesFailureMessage('reset', 'es')).toBe(
      'No se pudieron restablecer tus metas. Inténtalo de nuevo.',
    );
    expect(homeObjectivesFailureMessage('one_primary', 'es')).toBe(
      'Solo una meta puede ser la principal.',
    );
  });

  it('keeps the English words for an English brand', () => {
    expect(homeObjectivesFailureMessage('save', 'en')).toBe(
      'Could not save your goals. Try again.',
    );
    expect(homeObjectivesFailureMessage('not_switched_on', 'en')).toBe(
      'Saving goals is not switched on for this workspace yet.',
    );
  });
});
