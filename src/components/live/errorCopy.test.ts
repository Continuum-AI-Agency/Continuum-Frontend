import { describe, expect, it } from 'bun:test';
import { LIVE_ERROR_CODES } from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import { LIVE_ERROR_COPY, liveErrorText } from './errorCopy';

const refusal = (status: number, code: string) =>
  new ApiError('An English sentence for the logs.', status, undefined, {
    error: code,
    message: 'An English sentence for the logs.',
  });

describe('a Live refusal in the reader’s words (surfaces-14)', () => {
  it('every LiveError code has its own words in both languages', () => {
    for (const code of LIVE_ERROR_CODES) {
      const words = LIVE_ERROR_COPY[code];
      expect(words?.es.trim().length, code).toBeGreaterThan(0);
      expect(words?.en.trim().length, code).toBeGreaterThan(0);
      expect(words?.es, code).not.toBe(words?.en);
    }
  });

  it('says the code’s words, never the Backend’s message', () => {
    expect(liveErrorText(refusal(409, 'canvas_locked'), 'es')).toBe(
      'Este lienzo está bloqueado; no cambia.',
    );
    expect(liveErrorText(refusal(409, 'canvas_locked'), 'en')).toBe(
      'This canvas is locked; it does not change.',
    );
    expect(liveErrorText(refusal(500, 'live_failed'), 'es')).not.toContain('live_failed');
  });

  it('an unknown code reads by its status; anything else by the surface’s fallback', () => {
    const unknown = liveErrorText(refusal(404, 'a_code_from_a_newer_backend'), 'es');
    expect(unknown).toBe('Esto ya no existe.');
    expect(liveErrorText(new TypeError('Failed to fetch'), 'en', 'Could not save.')).toBe(
      'Could not save.',
    );
    expect(liveErrorText(new Error('Raw English'), 'es')).toBe('Algo falló. Intenta de nuevo.');
  });

  // Codes the Backend answered with before the contract listed them (surfaces-14): until then each
  // read as its status's sentence, or as the generic one, never as what happened.
  const ANSWERED_BEFORE_LISTED: ReadonlyArray<readonly [string, number]> = [
    ['invalid_account_id', 400],
    ['twin_not_found', 409],
    ['twin_remove_not_allowed', 403],
    ['twin_is_read', 409],
    ['twin_has_scheduled_posts', 409],
    ['twin_already_removed', 404],
    ['optimizer_unavailable', 503],
    ['recommendation_gone', 409],
    ['owner_or_admin_only', 403],
    ['call_words_gone', 409],
    ['call_is_live', 409],
    ['consent_required', 400],
    ['reached_platform', 409],
    ['live_store_failed', 502],
    ['payment_required', 402],
  ];

  it('a code the Backend already answers with says its own words, not its status’s', () => {
    for (const [code, status] of ANSWERED_BEFORE_LISTED) {
      for (const locale of ['es', 'en'] as const) {
        const said = liveErrorText(refusal(status, code), locale);
        const byStatus = liveErrorText(refusal(status, 'a_code_from_a_newer_backend'), locale);
        expect(said, `${code} (${locale})`).not.toBe(byStatus);
        expect(said, `${code} (${locale})`).not.toContain(code);
      }
    }
    expect(liveErrorText(refusal(409, 'twin_has_scheduled_posts'), 'es')).toBe(
      'Todavía hay publicaciones programadas que salen por esta conexión. Cámbialas a la otra conexión o espera a que se publiquen, y luego quítala.',
    );
    expect(liveErrorText(refusal(409, 'recommendation_gone'), 'en')).toBe(
      'This recommendation is no longer pending: it expired or someone else decided it. Reload Execute to see the current ones.',
    );
  });
});
