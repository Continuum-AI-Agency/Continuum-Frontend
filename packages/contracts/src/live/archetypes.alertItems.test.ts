import { describe, expect, it } from 'bun:test';
import { alertDataSchema, liveCalendarEventSchema } from './archetypes';

describe('alert rows', () => {
  it('keeps each case with its planner reading and its own button', () => {
    const parsed = alertDataSchema.parse({
      severity: 'critical',
      headline: '6 posts did not go out',
      items: [
        {
          id: 'linkedin',
          title: 'LinkedIn · 3 posts',
          when: 'Mon 28 – Wed 30',
          body: 'Connection expired. Reconnect it, then schedule them again.',
          tone: 'bad',
          platform: 'linkedin',
          action: { label: 'Reconnect LinkedIn', kind: 'href', value: '/settings/integrations' },
          failure: {
            kind: 'connection_expired',
            action: 'reconnect',
            tone: 'error',
            platform: 'linkedin',
            storedReason: null,
          },
          draftIds: ['a', 'b', 'c'],
        },
      ],
    });
    expect(parsed.items?.[0]?.failure?.action).toBe('reconnect');
    expect(parsed.items?.[0]?.draftIds).toHaveLength(3);
  });

  it('refuses a row with no sentence', () => {
    expect(
      alertDataSchema.safeParse({
        severity: 'critical',
        headline: 'x',
        items: [{ id: 'a', title: 'A', body: '', tone: 'bad' }],
      }).success,
    ).toBe(false);
  });
});

describe('calendar event badge', () => {
  it('carries a mark beside the title', () => {
    expect(
      liveCalendarEventSchema.parse({
        id: 'd1',
        date: '2027-01-02',
        title: 'Primera vez',
        badge: { label: 'Desde Live', tone: 'info' },
      }).badge?.label,
    ).toBe('Desde Live');
  });
});
