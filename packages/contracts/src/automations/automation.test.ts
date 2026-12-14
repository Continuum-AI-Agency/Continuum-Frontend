import { describe, expect, it } from 'bun:test';

import {
  automationRecipientsSchema,
  automationScheduleSchema,
  recipientCandidateSchema,
} from './automation';
import { createAutomationWebhookDestinationRequestSchema } from './webhook-destinations';

const weeklySchedule = {
  kind: 'weekly' as const,
  dayOfWeek: 1,
  time: '09:30',
  timezone: 'America/New_York',
};

describe('automationScheduleSchema', () => {
  it('accepts every preset kind and cron', () => {
    const cases = [
      { kind: 'daily', time: '07:00', timezone: 'UTC' },
      weeklySchedule,
      { kind: 'monthly', dayOfMonth: 28, time: '23:59', timezone: 'UTC' },
      { kind: 'cron', expr: '*/30 * * * *', timezone: 'Europe/London' },
    ];
    for (const schedule of cases) {
      expect(automationScheduleSchema.safeParse(schedule).success).toBe(true);
    }
  });

  it('rejects out-of-range time, dayOfWeek, and dayOfMonth', () => {
    expect(
      automationScheduleSchema.safeParse({
        kind: 'daily',
        time: '24:00',
        timezone: 'UTC',
      }).success,
    ).toBe(false);
    expect(
      automationScheduleSchema.safeParse({
        ...weeklySchedule,
        dayOfWeek: 7,
      }).success,
    ).toBe(false);
    expect(
      automationScheduleSchema.safeParse({
        kind: 'monthly',
        dayOfMonth: 29,
        time: '09:00',
        timezone: 'UTC',
      }).success,
    ).toBe(false);
  });
});

describe('automationRecipientsSchema', () => {
  it('defaults both lists to empty', () => {
    const parsed = automationRecipientsSchema.safeParse({});
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.memberUserIds).toEqual([]);
      expect(parsed.data.externalEmails).toEqual([]);
    }
  });

  it('rejects invalid external emails', () => {
    expect(
      automationRecipientsSchema.safeParse({
        memberUserIds: [],
        externalEmails: ['not-an-email'],
      }).success,
    ).toBe(false);
  });
});

describe('recipientCandidateSchema', () => {
  it('needs an email, so an unsynced member never reaches the picker', () => {
    expect(
      recipientCandidateSchema.safeParse({ userId: 'u1', email: '', role: 'owner' }).success,
    ).toBe(false);
  });
});

describe('createAutomationWebhookDestinationRequestSchema', () => {
  const destination = {
    brandId: '11111111-1111-4111-8111-111111111111',
    name: 'CRM',
    url: 'https://crm.example.com/hook',
  };

  it('defaults the method to POST', () => {
    expect(createAutomationWebhookDestinationRequestSchema.parse(destination).method).toBe('POST');
  });

  it('refuses a destination that is not HTTPS', () => {
    expect(
      createAutomationWebhookDestinationRequestSchema.safeParse({
        ...destination,
        url: 'http://crm.example.com/hook',
      }).success,
    ).toBe(false);
  });
});
