import { describe, expect, test } from 'bun:test';
import { clientTurnReport } from './client-turn';
import type { MediaComment } from './comments';
import type { AssetReviewEvent } from './review';

const V1 = '11111111-1111-4111-8111-111111111111';
const V2 = '22222222-2222-4222-8222-222222222222';
const note = (id: string, over: Partial<MediaComment> = {}): MediaComment => ({
  id,
  brandId: 'b',
  assetId: 'a',
  body: `note ${id}`,
  mentions: [],
  attachments: [],
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  versionId: V2,
  ...over,
});
const comments = [
  note('late', {
    annotation: { kind: 'time', timeMs: 5005 },
    body: 'logo is soft @[Ana](continuum-user://u1)',
    authorName: 'Dee',
  }),
  note('range', {
    annotation: { kind: 'time', timeMs: 1001, endMs: 2002 },
    visibility: 'external',
    authorName: 'Client',
  }),
  note('reply', { parentCommentId: 'range', body: 'on it', authorName: 'Dee' }),
  note('done', { annotation: { kind: 'time', timeMs: 0 }, resolvedAt: '2026-12-02T00:00:00Z' }),
  note('old', { versionId: V1, annotation: { kind: 'time', timeMs: 3000 } }),
  note('still', { annotation: { kind: 'box', x: 0.1, y: 0.2, width: 0.3, height: 0.4 } }),
] as MediaComment[];
const versions = [
  {
    id: V1,
    versionNumber: 1,
    createdAt: '2026-11-30T00:00:00Z',
    fileName: 'spot_v1.mp4',
    isHead: false,
  },
  {
    id: V2,
    versionNumber: 2,
    createdAt: '2026-12-01T09:00:00Z',
    fileName: 'spot_v2.mp4',
    isHead: true,
  },
];
const events: AssetReviewEvent[] = [
  {
    id: 'e',
    brandId: 'b',
    assetId: 'a',
    fromStatus: 'in_review',
    toStatus: 'needs_changes',
    versionId: V2,
    actorName: 'Client',
    createdAt: '2026-12-01T12:00:00Z',
  },
];

describe('clientTurnReport', () => {
  test('credits a resolution to the head at the time, puts client notes first, flags older cuts', () => {
    const report = clientTurnReport({ comments, versions, events });
    expect(report.headVersionId).toBe(V2);
    expect(report.reviewStatus).toBe('needs_changes');
    expect(report.totals).toEqual({ rounds: 2, owed: 4, clientOwed: 1, stale: 1 });
    expect(report.owed[0]).toMatchObject({ id: 'range', client: true, replies: 1, timeMs: 1001 });
    expect(report.owed.find((o) => o.id === 'late')?.text).toBe('logo is soft @Ana');
    expect(report.owed.find((o) => o.id === 'old')).toMatchObject({
      stale: true,
      versionNumber: 1,
    });
    expect(report.rounds[0]?.notesWritten).toBe(1);
    expect(report.rounds[1]).toMatchObject({ notesWritten: 4, clientNotes: 1, resolvedHere: 1 });
    expect(report.rounds[1]?.decisions[0]).toMatchObject({
      from: 'in_review',
      to: 'needs_changes',
      by: 'Client',
    });
  });

  test('without versions or events it still lists what is owed', () => {
    const report = clientTurnReport({ comments });
    expect(report.totals.owed).toBe(4);
    expect(report.reviewStatus).toBeNull();
    expect(report.owed.every((o) => !o.stale)).toBe(true);
  });
});
