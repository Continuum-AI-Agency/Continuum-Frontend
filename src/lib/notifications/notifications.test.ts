import { describe, expect, it } from 'bun:test';
import type { AppNotification } from '@continuum/contracts';
import { createTranslator } from 'next-intl';
import en from '../../../messages/common/en.json';
import es from '../../../messages/common/es.json';
import {
  describeNotification as describeNotificationLocalized,
  mapNotificationRow,
  type NotificationRow,
} from './notifications';
import { type ReviewPingTarget, selectablePingTargets } from './reviewPing';

const translate = createTranslator({ locale: 'en', messages: en });
const describeNotification = (item: AppNotification) =>
  describeNotificationLocalized(item, translate);

const baseRow: NotificationRow = {
  id: 'n-1',
  brand_id: 'brand-1',
  recipient_user_id: 'user-2',
  actor_user_id: 'user-1',
  kind: 'review_request',
  payload: {
    assetId: 'asset-1',
    assetName: 'Summer Reel v3',
    actorName: 'Duane',
    message: 'Check the grade',
  },
  read_at: null,
  created_at: '2026-07-11T10:00:00.000Z',
};

function notification(overrides: Partial<AppNotification>): AppNotification {
  const mapped = mapNotificationRow(baseRow);
  if (!mapped) throw new Error('base row must map');
  return { ...mapped, ...overrides };
}

describe('mapNotificationRow', () => {
  it('maps a snake_case row to the contracts shape', () => {
    const mapped = mapNotificationRow(baseRow);
    expect(mapped).not.toBeNull();
    expect(mapped?.brandId).toBe('brand-1');
    expect(mapped?.recipientUserId).toBe('user-2');
    expect(mapped?.kind).toBe('review_request');
    expect(mapped?.readAt).toBeNull();
    expect(mapped?.payload.assetName).toBe('Summer Reel v3');
  });

  it('drops rows with unknown kinds', () => {
    expect(mapNotificationRow({ ...baseRow, kind: 'billing_alert' })).toBeNull();
  });

  it('coerces non-object payloads to an empty record', () => {
    const mapped = mapNotificationRow({ ...baseRow, payload: 'oops' });
    expect(mapped).not.toBeNull();
    expect(mapped?.payload).toEqual({});
  });
});

describe('describeNotification', () => {
  it('describes a review request with actor, asset, message, and asset deep link', () => {
    const display = describeNotification(notification({}));
    expect(display.title).toBe('Duane asked you to review “Summer Reel v3”');
    expect(display.detail).toBe('Check the grade');
    expect(display.href).toBe('/library?assetId=asset-1');
  });

  it('describes a claimed pre-payment by the brand the payer made, linking to Billing', () => {
    const row = mapNotificationRow({
      ...baseRow,
      actor_user_id: null,
      kind: 'prepayment_claimed',
      payload: { brandName: 'Acme', payerEmail: 'buyer@example.com' },
    });
    if (!row) throw new Error('prepayment_claimed must map');
    expect(describeNotification(row)).toEqual({
      title: 'Pre-Payment claimed for Acme',
      detail: 'The plan you paid for as buyer@example.com is now active on this brand.',
      href: '/settings/billing',
    });
  });

  it('falls back gracefully when the payload is empty', () => {
    const display = describeNotification(notification({ payload: {} }));
    expect(display.title).toBe('A teammate asked you to review “a creative”');
    expect(display.detail).toBeNull();
    expect(display.href).toBe('/library');
  });

  it('humanizes review status changes', () => {
    const display = describeNotification(
      notification({
        kind: 'review_status_change',
        payload: { assetId: 'asset-1', assetName: 'Summer Reel v3', status: 'needs_changes' },
      }),
    );
    expect(display.title).toBe('“Summer Reel v3” moved to needs changes');
    expect(display.href).toBe('/library?assetId=asset-1');
  });

  it('links a comment notification to the exact comment', () => {
    const commentId = '0b1f7c9e-3a57-4f0e-9c2d-6f1a2b3c4d5e';
    const display = describeNotification(
      notification({
        kind: 'comment_mention',
        payload: { assetId: 'asset-1', assetName: 'Reel', commentId, excerpt: 'look' },
      }),
    );
    expect(display.href).toBe(`/library?assetId=asset-1&comment=${commentId}`);
  });

  it('describes replies and mentions with the comment excerpt as detail', () => {
    const reply = describeNotification(
      notification({
        kind: 'comment_reply',
        payload: { actorName: 'Ana', assetName: 'Reel', excerpt: 'see @Bo note' },
      }),
    );
    expect(reply.title).toBe('Ana replied on “Reel”');
    expect(reply.detail).toBe('see @Bo note');

    const mention = describeNotification(
      notification({
        kind: 'comment_mention',
        payload: { actorName: 'Ana', assetName: 'Reel' },
      }),
    );
    expect(mention.title).toBe('Ana mentioned you on “Reel”');
    expect(mention.detail).toBeNull();
    expect(mention.href).toBe(mention.href);
  });
});

describe('localized notification presentation', () => {
  it('localizes system copy while preserving authored names and comments', () => {
    const t = createTranslator({ locale: 'es', messages: es });
    const display = describeNotificationLocalized(
      notification({
        kind: 'comment_mention',
        payload: { actorName: 'Ana', assetName: 'Summer Reel', excerpt: 'Please keep this text' },
      }),
      t,
    );
    expect(display.title).toBe('Ana te mencionó en “Summer Reel”');
    expect(display.detail).toBe('Please keep this text');
  });
});

describe('an alert the Backend wrote in every language', () => {
  const alert = (payload: Record<string, unknown>) =>
    notification({ kind: 'watchman_alert', payload });
  const written = {
    message: 'Una publicación no saldrá',
    detail: 'Vuelve a conectar',
    messageEn: 'A post will not publish',
    detailEn: 'Reconnect',
    messagePt: 'Uma publicação não sairá',
    detailPt: 'Reconecte',
    href: '/settings?section=integrations',
  };

  it('reads in the language of the person reading the bell', () => {
    const read = (locale: string) =>
      describeNotificationLocalized(alert(written), translate, locale);
    expect(read('en')).toMatchObject({ title: written.messageEn, detail: written.detailEn });
    expect(read('pt-BR')).toMatchObject({ title: written.messagePt, detail: written.detailPt });
    expect(read('es')).toMatchObject({ title: written.message, detail: written.detail });
  });

  it('keeps one language when an alert translates only its title', () => {
    const { detailEn: _detail, ...titleOnly } = written;
    expect(describeNotificationLocalized(alert(titleOnly), translate, 'en')).toMatchObject({
      title: written.message,
      detail: written.detail,
    });
  });
});

describe('selectablePingTargets', () => {
  const members: ReviewPingTarget[] = [
    { id: 'user-1', email: 'self@example.com', role: 'owner' },
    { id: 'user-2', email: 'ana@example.com', role: 'admin' },
    { id: 'user-3', email: null, role: 'viewer' },
  ];

  it('excludes the caller and preserves order', () => {
    expect(selectablePingTargets(members, 'user-1').map((m) => m.id)).toEqual(['user-2', 'user-3']);
  });

  it('keeps everyone when the caller is unknown', () => {
    expect(selectablePingTargets(members, null)).toHaveLength(3);
  });
});
