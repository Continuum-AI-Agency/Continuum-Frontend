import { describe, expect, it } from 'bun:test';
import {
  GOOGLE_CONVERSIONS_RECONNECT_COPY,
  GOOGLE_DATA_MANAGER_SCOPE,
  googleConversionsAccessSchema,
} from './google-data-manager';

describe('google-data-manager contract', () => {
  it('is the scope Google documents for every Data Manager method', () => {
    expect(GOOGLE_DATA_MANAGER_SCOPE).toBe('https://www.googleapis.com/auth/datamanager');
  });

  it('reads an answer from a newer Backend that adds a field', () => {
    const parsed = googleConversionsAccessSchema.parse({
      state: 'reconnect',
      requested: true,
      customerId: '1234567890',
      reason: 'scope_missing',
      connection: { integrationId: 'i-1', email: null, ownedByViewer: true },
      heldBack: 3,
      laterField: 'ignored',
    });
    expect(parsed.state).toBe('reconnect');
  });

  it('refuses a state it does not know, instead of showing the wrong notice', () => {
    expect(
      googleConversionsAccessSchema.safeParse({
        state: 'maybe',
        requested: true,
        customerId: null,
        reason: null,
        connection: null,
        heldBack: 0,
      }).success,
    ).toBe(false);
  });

  it('the title is the owner-approved sentence, with «tú»', () => {
    expect(GOOGLE_CONVERSIONS_RECONNECT_COPY.es.title).toBe(
      'Reconecta Google para enviar conversiones',
    );
    expect(GOOGLE_CONVERSIONS_RECONNECT_COPY.es.body).not.toMatch(/\busted\b|\bsu\b/i);
  });
});
