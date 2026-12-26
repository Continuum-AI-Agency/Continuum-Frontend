import { describe, expect, it } from 'bun:test';
import { legacyJainaHref } from './legacyRedirect';

describe('legacyJainaHref — the old Jaina tabs open her page', () => {
  it('sends /scale?tab=jaina to /jaina, keeping the thread, the account and the question', () => {
    expect(legacyJainaHref('/scale', { tab: 'jaina' })).toBe('/jaina');
    expect(
      legacyJainaHref('/scale', { tab: 'jaina', sessionId: 'thread-1', adAccountId: 'act_1' }),
    ).toBe('/jaina?sessionId=thread-1&adAccountId=act_1');
    expect(
      legacyJainaHref(
        '/scale',
        new URLSearchParams('tab=jaina&platform=google_ads&new=1&prompt=%C2%BFQu%C3%A9%20pasa%3F'),
      ),
    ).toBe('/jaina?platform=google_ads&new=1&prompt=%C2%BFQu%C3%A9+pasa%3F');
  });

  it('reads a /scale link with a thread or a question and no tab as Jaina (toasts sent those)', () => {
    expect(legacyJainaHref('/scale', { sessionId: 'thread-1' })).toBe('/jaina?sessionId=thread-1');
    expect(legacyJainaHref('/scale', { prompt: 'q' })).toBe('/jaina?prompt=q');
  });

  it("leaves the Scale page's own tabs alone", () => {
    expect(legacyJainaHref('/scale', {})).toBeNull();
    expect(legacyJainaHref('/scale', { tab: 'performance' })).toBeNull();
    expect(legacyJainaHref('/scale', { tab: 'performance', sessionId: 'thread-1' })).toBeNull();
  });

  it('sends /organic?tab=agent to /jaina with the thread, and nothing else of the studio', () => {
    expect(legacyJainaHref('/organic', { tab: 'agent', sessionId: 'thread-2' })).toBe(
      '/jaina?sessionId=thread-2',
    );
    expect(legacyJainaHref('/organic', { tab: ['agent', 'planner'] })).toBe('/jaina');
    expect(legacyJainaHref('/organic', { tab: 'agent', draftId: 'd1' })).toBe('/jaina');
  });

  it("leaves the Organic studio's own tabs and its chat pane's thread alone", () => {
    expect(legacyJainaHref('/organic', {})).toBeNull();
    expect(legacyJainaHref('/organic', { tab: 'planner' })).toBeNull();
    expect(legacyJainaHref('/organic', { sessionId: 'thread-2' })).toBeNull();
  });

  it('drops blank values', () => {
    expect(legacyJainaHref('/scale', { tab: 'jaina', sessionId: '  ', prompt: '' })).toBe('/jaina');
  });
});
