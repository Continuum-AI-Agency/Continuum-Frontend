import { describe, expect, it } from 'bun:test';
import { JAINA_STUDIO_TURN_QUERY_MAX } from '@continuum/contracts';
import type { Attachment } from '@/components/chat/attachments';
import { studioTurnLimit, studioWireMessage } from './turnLength';

const paste = (text: string): Attachment => ({
  id: 'paste-1',
  kind: 'inline-text',
  name: 'pasted-text.txt',
  type: 'text/plain',
  status: 'ready',
  text,
});

describe('the studio turn on the wire', () => {
  it('is what was typed, then the pasted text, then the preferences', () => {
    const wire = studioWireMessage('Resume esto', [paste('Notas de la junta')], 'Preferencias');
    expect(wire.startsWith('Resume esto\n\n')).toBe(true);
    expect(wire).toContain('Notas de la junta');
    expect(wire.endsWith('\n\nPreferencias')).toBe(true);
    expect(studioWireMessage('Hola', [], '')).toBe('Hola');
  });

  it('is measured whole against the facade cap, so a paste that tips it over keeps the draft', () => {
    const limit = studioTurnLimit('', (length, max) => `${length}/${max}`);
    expect(limit.max).toBe(JAINA_STUDIO_TURN_QUERY_MAX);
    expect(limit.measure('a'.repeat(JAINA_STUDIO_TURN_QUERY_MAX), [])).toBe(JAINA_STUDIO_TURN_QUERY_MAX);
    expect(
      limit.measure('a'.repeat(JAINA_STUDIO_TURN_QUERY_MAX - 10), [paste('b'.repeat(20))]),
    ).toBeGreaterThan(JAINA_STUDIO_TURN_QUERY_MAX);
    expect(studioTurnLimit('x'.repeat(40), String).measure('Hola', [])).toBe('Hola\n\n'.length + 40);
  });
});
