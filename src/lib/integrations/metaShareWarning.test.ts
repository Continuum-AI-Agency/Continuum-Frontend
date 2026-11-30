import { describe, expect, it } from 'bun:test';
import { needsMetaShareWarning } from './metaShareWarning';

const connection = (id: string, status: string | null = 'active', provider = 'meta') => ({
  id,
  provider,
  status,
});
const link = (providerIntegrationId: string, status: string | null = 'active') => ({
  providerIntegrationId,
  status,
});

describe('needsMetaShareWarning', () => {
  it('warns when the caller has a Meta connection and the brand has no Facebook/Instagram link', () => {
    expect(needsMetaShareWarning([connection('conn-new')], [])).toBe(true);
  });

  it('stays quiet when the brand links through the caller’s active connection', () => {
    expect(needsMetaShareWarning([connection('conn-new')], [link('conn-new')])).toBe(false);
  });

  it('warns when the brand links only through an older, invalidated connection of the caller', () => {
    const connections = [connection('conn-new'), connection('conn-old', 'needs_reauth')];
    expect(needsMetaShareWarning(connections, [link('conn-old')])).toBe(true);
  });

  it('stays quiet when one link already runs through the newer connection', () => {
    const connections = [connection('conn-new'), connection('conn-old', 'revoked')];
    expect(needsMetaShareWarning(connections, [link('conn-old'), link('conn-new')])).toBe(false);
  });

  it('stays quiet when the brand links through a teammate’s working connection', () => {
    expect(needsMetaShareWarning([connection('conn-mine')], [link('conn-teammate')])).toBe(false);
  });

  it('warns when the only teammate link has gone bad', () => {
    expect(
      needsMetaShareWarning([connection('conn-mine')], [link('conn-teammate', 'revoked')]),
    ).toBe(true);
  });

  it('stays quiet when the caller has no working Meta connection to share', () => {
    expect(needsMetaShareWarning([], [])).toBe(false);
    expect(needsMetaShareWarning([connection('conn-old', 'needs_reauth')], [])).toBe(false);
    expect(needsMetaShareWarning([connection('g-1', 'active', 'google')], [])).toBe(false);
  });
});
