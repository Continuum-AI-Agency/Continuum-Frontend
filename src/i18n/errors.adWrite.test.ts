import { describe, expect, it } from 'bun:test';
import { createTranslator } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import en from '../../messages/common/en.json';
import es from '../../messages/common/es.json';
import ptBR from '../../messages/common/pt-BR.json';
import { uiErrorSentence } from './errors';

// The Backend's refusals for a write to an ad platform (RR1 a, 2027-01-01). Its `message` is
// English; the reader sees their own copy, never that sentence and never a generic 403.
const refusal = (status: number, code: string) =>
  new ApiError('ignored', status, undefined, {
    error: code,
    message: 'An admin of the brand approves this change.',
  });

describe('an ad-platform write the Backend refuses says why, in the reader language', () => {
  const t = createTranslator({ locale: 'es', messages: es });

  it('needs an admin', () => {
    expect(uiErrorSentence(refusal(403, 'needs_admin'), t)).toBe(
      'Este cambio lo aprueba un admin de la marca. No se cambió nada; pídele a un admin que lo haga.',
    );
  });

  it('the confirmation expired or was already used', () => {
    expect(uiErrorSentence(refusal(428, 'confirmation_required'), t)).toBe(
      'La confirmación venció o ya se usó. No se cambió nada; inténtalo de nuevo.',
    );
  });

  it('the change is no longer the one that was previewed', () => {
    expect(uiErrorSentence(refusal(409, 'confirmation_mismatch'), t)).toBe(
      'El cambio ya no es el que revisaste. No se cambió nada; revísalo e inténtalo de nuevo.',
    );
  });

  it("the confirmation is someone else's", () => {
    expect(uiErrorSentence(refusal(403, 'confirmation_not_yours'), t)).toBe(
      'Esta confirmación es de otra persona. No se cambió nada; inténtalo de nuevo desde tu cuenta.',
    );
  });

  it('every refusal has its copy in English and Portuguese too', () => {
    for (const messages of [en, ptBR]) {
      const translate = createTranslator({ locale: 'en', messages });
      for (const [status, code] of [
        [403, 'needs_admin'],
        [428, 'confirmation_required'],
        [409, 'confirmation_mismatch'],
        [403, 'confirmation_not_yours'],
      ] as const) {
        const said = uiErrorSentence(refusal(status, code), translate);
        expect(said).not.toBe('An admin of the brand approves this change.');
        expect(said).not.toContain('common.');
      }
    }
  });
});
