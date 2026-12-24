import { describe, expect, it } from 'bun:test';
import { createTranslator } from 'next-intl';
import { toApiError } from '@/lib/api/errors';
import en from '../../../../messages/studio/en.json';
import es from '../../../../messages/studio/es.json';
import type { WorkflowText } from '../../utils/workflowUiFailure';
import { describeDraftWriteError } from './draftWriteErrors';

const translator = (locale: 'en' | 'es') =>
  createTranslator({
    locale,
    messages: { studio: locale === 'en' ? en : es },
    namespace: 'studio',
  }) as unknown as WorkflowText;
const t = translator('en');

/** The error exactly as the HTTP client raises it for a Backend answer. */
const refused = (status: number, body: Record<string, unknown>) =>
  toApiError(Response.json(body, { status }));

describe('describeDraftWriteError', () => {
  it('turns a lost concurrency race into an instruction, not a code', async () => {
    const message = describeDraftWriteError(await refused(409, { error: 'draft_changed' }), t);
    expect(message).toContain('Re-select it');
    expect(message).not.toContain('draft_changed');
  });

  it('names the refused field instead of asking the user to check everything', async () => {
    const cause = await refused(400, {
      error: 'invalid_payload',
      details: [{ code: 'invalid_format', path: ['dayId'], message: 'day must be YYYY-MM-DD' }],
    });
    expect(describeDraftWriteError(cause, t)).toBe(en.draftWriteDay);
    expect(describeDraftWriteError(cause, translator('es'))).toBe(es.draftWriteDay);
  });

  it('names every refused field once, and a field it has no sentence for', async () => {
    const both = await refused(400, {
      error: 'invalid_payload',
      details: [{ path: ['caption'] }, { path: ['assets', 0, 'assetId'] }, { path: ['assets', 1] }],
    });
    expect(describeDraftWriteError(both, t)).toBe(`${en.draftWriteCaption} ${en.draftWriteMedia}`);
    const other = await refused(400, {
      error: 'invalid_payload',
      details: [{ path: ['hashtags', 'high'] }],
    });
    expect(describeDraftWriteError(other, t)).toContain('hashtags');
  });

  it('keeps a readable message and never shows a bare code or an empty string', async () => {
    expect(describeDraftWriteError(new Error('network down'), t)).toBe('network down');
    expect(describeDraftWriteError(await refused(500, { error: 'publishing_failed' }), t)).toBe(
      en.draftWriteUnknown,
    );
    expect(describeDraftWriteError(null, t)).toBe(en.draftWriteUnknown);
    expect(describeDraftWriteError(new Error(''), t)).toBe(en.draftWriteUnknown);
  });
});
