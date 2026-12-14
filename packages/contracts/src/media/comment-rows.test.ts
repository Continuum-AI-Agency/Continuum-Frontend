import { describe, expect, test } from 'bun:test';
import {
  commentRowToMediaComment,
  displayNameFromEmail,
  type MediaCommentRow,
} from './comment-rows';

function makeRow(overrides: Partial<MediaCommentRow> = {}): MediaCommentRow {
  return {
    id: 'c1',
    brand_id: 'brand-1',
    asset_id: 'asset-1',
    version_id: null,
    parent_comment_id: null,
    body: 'Looks great',
    annotation: null,
    resolved_at: null,
    resolved_by: null,
    created_by: 'user-1',
    created_at: '2026-07-10T10:00:00Z',
    updated_at: '2026-07-10T10:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

describe('displayNameFromEmail', () => {
  test('prettifies the local part', () => {
    expect(displayNameFromEmail('jane.doe@acme.com')).toBe('Jane Doe');
    expect(displayNameFromEmail('duane+work@continuumai.agency')).toBe('Duane Work');
    expect(displayNameFromEmail('bob@x.io')).toBe('Bob');
  });

  test('returns null for missing or empty email', () => {
    expect(displayNameFromEmail(null)).toBeNull();
    expect(displayNameFromEmail(undefined)).toBeNull();
    expect(displayNameFromEmail('@acme.com')).toBeNull();
  });
});

describe('commentRowToMediaComment', () => {
  test('maps snake_case row to the contract shape', () => {
    const comment = commentRowToMediaComment(
      makeRow({
        annotation: { kind: 'box', x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
        parent_comment_id: 'c0',
      }),
    );
    expect(comment.id).toBe('c1');
    expect(comment.brandId).toBe('brand-1');
    expect(comment.assetId).toBe('asset-1');
    expect(comment.parentCommentId).toBe('c0');
    expect(comment.annotation).toEqual({ kind: 'box', x: 0.1, y: 0.2, width: 0.3, height: 0.4 });
  });

  test('resolves author name/email from the authors map', () => {
    const authors = new Map([['user-1', { name: null, email: 'jane.doe@acme.com' }]]);
    const comment = commentRowToMediaComment(makeRow(), authors);
    expect(comment.authorEmail).toBe('jane.doe@acme.com');
    expect(comment.authorName).toBe('Jane Doe');
  });

  test('a malformed annotation degrades to null instead of throwing', () => {
    const comment = commentRowToMediaComment(makeRow({ annotation: { kind: 'blob', x: 99 } }));
    expect(comment.annotation).toBeNull();
  });

  test('a time range survives the round trip', () => {
    const comment = commentRowToMediaComment(
      makeRow({ annotation: { kind: 'time', timeMs: 1000, endMs: 4000 } }),
    );
    expect(comment.annotation).toEqual({ kind: 'time', timeMs: 1000, endMs: 4000 });
  });

  // jsonb is unvalidated at the DB level, so a row written by an older client,
  // a bad MCP call, or a hand-edited record can carry any shape at all.
  test('a malformed endMs degrades the annotation to null instead of throwing', () => {
    const inverted = commentRowToMediaComment(
      makeRow({ annotation: { kind: 'time', timeMs: 5000, endMs: 1000 } }),
    );
    expect(inverted.annotation).toBeNull();
    expect(inverted.body).toBe('Looks great');

    const stringly = commentRowToMediaComment(
      makeRow({ annotation: { kind: 'time', timeMs: 5000, endMs: '9000' } }),
    );
    expect(stringly.annotation).toBeNull();

    const equal = commentRowToMediaComment(
      makeRow({ annotation: { kind: 'time', timeMs: 5000, endMs: 5000 } }),
    );
    expect(equal.annotation).toBeNull();
  });

  test('time annotations with a box survive the round trip', () => {
    const comment = commentRowToMediaComment(
      makeRow({
        annotation: { kind: 'time', timeMs: 4200, box: { x: 0, y: 0, width: 0.5, height: 0.5 } },
      }),
    );
    expect(comment.annotation).toEqual({
      kind: 'time',
      timeMs: 4200,
      box: { x: 0, y: 0, width: 0.5, height: 0.5 },
    });
  });
});
