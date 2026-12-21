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
});
