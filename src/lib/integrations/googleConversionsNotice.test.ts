import { describe, expect, it } from 'bun:test';
import {
  GOOGLE_CONVERSIONS_RECONNECT_COPY,
  type GoogleConversionsAccess,
} from '@continuum/contracts';
import en from '../../../messages/settings/en.json';
import es from '../../../messages/settings/es.json';
import { googleConversionsNoticeOf } from './googleConversionsNotice';

const access = (over: Partial<GoogleConversionsAccess>): GoogleConversionsAccess => ({
  state: 'reconnect',
  requested: true,
  customerId: '1234567890',
  reason: 'scope_missing',
  connection: { integrationId: 'i-1', email: null, ownedByViewer: true },
  heldBack: 0,
  ...over,
});

describe('googleConversionsNoticeOf', () => {
  it('shows the banner only when reconnecting fixes it', () => {
    expect(googleConversionsNoticeOf(access({ heldBack: 1200 }))).toEqual({
      reason: 'scope_missing',
      ownedByViewer: true,
      heldBack: 1200,
    });
    expect(
      googleConversionsNoticeOf(access({ reason: 'login_expired', connection: null })),
    ).toEqual({ reason: 'login_expired', ownedByViewer: false, heldBack: 0 });
    for (const state of ['off', 'not_requested', 'no_connection', 'ready', 'unknown'] as const) {
      expect(googleConversionsNoticeOf(access({ state, reason: null }))).toBeNull();
    }
    // The Backend not answering (route not deployed, a failed read) shows nothing.
    expect(googleConversionsNoticeOf(null)).toBeNull();
  });

  it('the Settings banner says what the bell and the email say', () => {
    expect(es.googleConversionsReconnectTitle).toBe(GOOGLE_CONVERSIONS_RECONNECT_COPY.es.title);
    expect(es.googleConversionsReconnectBody).toBe(GOOGLE_CONVERSIONS_RECONNECT_COPY.es.body);
    expect(es.googleConversionsReconnectCta).toBe(GOOGLE_CONVERSIONS_RECONNECT_COPY.es.cta);
    expect(en.googleConversionsReconnectTitle).toBe(GOOGLE_CONVERSIONS_RECONNECT_COPY.en.title);
    expect(en.googleConversionsReconnectBody).toBe(GOOGLE_CONVERSIONS_RECONNECT_COPY.en.body);
  });
});
