import { beforeEach, describe, expect, mock, test } from 'bun:test';
import type { MediaComment } from '@continuum/contracts';

const requestMock = mock((_options: unknown): Promise<unknown> => Promise.resolve({}));

mock.module('@/lib/api/http', () => ({
  http: { request: requestMock },
}));

const {
  buildCommentThreads,
  initialsFor,
  listComments,
  listCommentsWithVersion,
  summarizeReactions,
  upsertComment,
} = await import('./comments');

function makeComment(overrides: Partial<MediaComment> = {}): MediaComment {
  return {
    id: 'c1',
    brandId: 'brand-1',
    assetId: 'asset-1',
    versionId: null,
    parentCommentId: null,
    body: 'Looks great',
    annotation: null,
    resolvedAt: null,
    resolvedBy: null,
    createdBy: 'user-1',
    authorName: null,
    authorEmail: null,
    createdAt: '2026-07-10T10:00:00Z',
    updatedAt: '2026-07-10T10:00:00Z',
    ...overrides,
  };
}

describe('initialsFor', () => {
  test('first and last word initials', () => {
    expect(initialsFor('Jane Doe')).toBe('JD');
    expect(initialsFor('Jane Ann Doe')).toBe('JD');
    expect(initialsFor('Jane')).toBe('J');
  });

  test('falls back to ? without a name', () => {
    expect(initialsFor(null)).toBe('?');
    expect(initialsFor('   ')).toBe('?');
  });
});

describe('buildCommentThreads', () => {
  test('groups replies under their root, ordered by createdAt', () => {
    const comments = [
      makeComment({ id: 'r2', createdAt: '2026-07-10T12:00:00Z' }),
      makeComment({ id: 'r1', createdAt: '2026-07-10T10:00:00Z' }),
      makeComment({
        id: 'r1-b',
        parentCommentId: 'r1',
        createdAt: '2026-07-10T11:30:00Z',
      }),
      makeComment({
        id: 'r1-a',
        parentCommentId: 'r1',
        createdAt: '2026-07-10T10:30:00Z',
      }),
    ];
    const { open, resolved } = buildCommentThreads(comments);
    expect(resolved).toHaveLength(0);
    expect(open.map((t) => t.root.id)).toEqual(['r1', 'r2']);
    expect(open[0]?.replies.map((r) => r.id)).toEqual(['r1-a', 'r1-b']);
  });

  test('resolved roots partition into the resolved group with their replies', () => {
    const comments = [
      makeComment({ id: 'r1', resolvedAt: '2026-07-10T12:00:00Z' }),
      makeComment({ id: 'r1-a', parentCommentId: 'r1', createdAt: '2026-07-10T11:00:00Z' }),
      makeComment({ id: 'r2', createdAt: '2026-07-10T13:00:00Z' }),
    ];
    const { open, resolved } = buildCommentThreads(comments);
    expect(open.map((t) => t.root.id)).toEqual(['r2']);
    expect(resolved.map((t) => t.root.id)).toEqual(['r1']);
    expect(resolved[0]?.replies.map((r) => r.id)).toEqual(['r1-a']);
  });

  test('orphan replies are promoted to roots instead of vanishing', () => {
    const comments = [makeComment({ id: 'orphan', parentCommentId: 'gone' })];
    const { open } = buildCommentThreads(comments);
    expect(open.map((t) => t.root.id)).toEqual(['orphan']);
  });
});

describe('upsertComment', () => {
  test('appends unknown ids and replaces known ids in place', () => {
    const a = makeComment({ id: 'a' });
    const b = makeComment({ id: 'b' });
    const appended = upsertComment([a], b);
    expect(appended.map((c) => c.id)).toEqual(['a', 'b']);

    const edited = upsertComment(appended, makeComment({ id: 'a', body: 'edited' }));
    expect(edited.map((c) => c.id)).toEqual(['a', 'b']);
    expect(edited[0]?.body).toBe('edited');
  });
});

describe('listCommentsWithVersion', () => {
  beforeEach(() => {
    requestMock.mockReset();
  });

  test('reads the Backend comments route and surfaces the head version id', async () => {
    requestMock.mockResolvedValue({
      comments: [makeComment({ id: 'c1', versionId: 'v1' })],
      headVersionId: 'v2',
    });

    const snapshot = await listCommentsWithVersion('brand-1', 'asset-1');
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/media/library/comments?brandId=brand-1&assetId=asset-1',
      }),
    );
    expect(snapshot.headVersionId).toBe('v2');
    expect(snapshot.comments.map((c) => c.id)).toEqual(['c1']);
  });

  test('normalizes a missing head version to null', async () => {
    requestMock.mockResolvedValue({ comments: [] });

    const snapshot = await listCommentsWithVersion('brand-1', 'asset-1');
    expect(snapshot.headVersionId).toBeNull();
  });

  test('listComments keeps its array shape for existing callers', async () => {
    requestMock.mockResolvedValue({ comments: [makeComment({ id: 'c1' })], headVersionId: 'v1' });

    const comments = await listComments('brand-1', 'asset-1');
    expect(comments.map((c) => c.id)).toEqual(['c1']);
  });
});

describe('summarizeReactions', () => {
  test('groups by comment and emoji in first-use order, counting people and marking your own', () => {
    const at = '2026-09-27T00:00:00Z';
    const base = { brandId: 'b', assetId: 'a', createdAt: at };
    const summaries = summarizeReactions(
      [
        { ...base, commentId: 'c1', userId: 'me', emoji: '👍' },
        { ...base, commentId: 'c1', userId: 'you', emoji: '🎉' },
        { ...base, commentId: 'c1', userId: 'you', emoji: '👍' },
        { ...base, commentId: 'c2', userId: 'you', emoji: '👀' },
      ],
      'me',
    );
    expect(summaries.get('c1')).toEqual([
      { emoji: '👍', count: 2, mine: true },
      { emoji: '🎉', count: 1, mine: false },
    ]);
    expect(summaries.get('c2')).toEqual([{ emoji: '👀', count: 1, mine: false }]);
  });
});
