// «Elegir cuentas» sends only what the person changed: the rows they checked and the links of the
// rows they unchecked, never the list it drew.
import { describe, expect, it, mock } from 'bun:test';

const sent: Array<Record<string, unknown>> = [];
mock.module('@/lib/api/http', () => {
  const request = async (options: Record<string, unknown>) => {
    sent.push(options);
    return { added: ['ig-new'], removed: [], unchanged: [], refused: [] };
  };
  return { request, http: { request } };
});

import {
  assignmentChangeOf,
  assignmentChangesSchema,
  hasAssignmentChange,
  LIVE_CONNECTION_ASSIGNMENTS_PATH,
  ownLinkedIds,
  saveAssignmentChanges,
} from './assignmentChanges';

describe('assignmentChangeOf', () => {
  it('adds what was checked, removes what was unchecked, and leaves the rest alone', () => {
    const change = assignmentChangeOf(
      ['page-1', 'ig-1', 'not-listed'],
      { 'page-1': true, 'ig-1': false, 'ig-new': true, 'ads-1': false },
      new Map(),
    );
    expect(change).toEqual({ add: ['ig-new'], remove: ['ig-1'] });
    expect(hasAssignmentChange(change)).toBe(true);
  });

  it('a link the dialog holds no choice for is never removed', () => {
    const change = assignmentChangeOf(['hidden-1', 'hidden-2'], { 'ig-1': false }, new Map());
    expect(change).toEqual({ add: [], remove: [] });
    expect(hasAssignmentChange(change)).toBe(false);
  });

  it('a row standing for two logins of one account: linked through either is no change', () => {
    const rows = new Map([['ig-new-login', ['ig-new-login', 'ig-old-login']]]);
    expect(assignmentChangeOf(['ig-old-login'], { 'ig-new-login': true }, rows)).toEqual({
      add: [],
      remove: [],
    });
    expect(
      assignmentChangeOf(['ig-old-login', 'ig-new-login'], { 'ig-new-login': false }, rows),
    ).toEqual({ add: [], remove: ['ig-new-login', 'ig-old-login'] });
    expect(assignmentChangeOf([], { 'ig-new-login': true }, rows)).toEqual({
      add: ['ig-new-login'],
      remove: [],
    });
  });
});

describe('ownLinkedIds («Quitar todo»)', () => {
  it("names the person's own linked accounts, through every login, and never anyone else's", () => {
    const ownRows = new Map([
      ['ig-new-login', ['ig-new-login', 'ig-old-login']],
      ['page-own', ['page-own']],
      ['ads-own', ['ads-own']],
    ]);
    expect(
      ownLinkedIds(['ig-old-login', 'page-own', 'teammate-page', 'hidden-ads'], ownRows),
    ).toEqual(['ig-old-login', 'page-own']);
    expect(ownLinkedIds(['teammate-page', 'hidden-ads'], ownRows)).toEqual([]);
  });
});

describe('saveAssignmentChanges', () => {
  it('posts the adds and removes for the brand and nothing else', async () => {
    const answer = await saveAssignmentChanges('brand-1', { add: ['ig-new'], remove: [] });
    expect(answer.added).toEqual(['ig-new']);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.method).toBe('POST');
    expect(sent[0]?.path).toBe(`${LIVE_CONNECTION_ASSIGNMENTS_PATH}?brandId=brand-1`);
    expect(sent[0]?.body).toEqual({ add: ['ig-new'], remove: [] });
  });
});

describe('assignmentChangesSchema', () => {
  it('reads a removal the Backend could not save as a refusal, not a failed answer', () => {
    // BE #396 (review 396-1): a removal that fails mid-save comes back refused as `remove_failed`,
    // next to the adds that were saved, instead of a 500.
    const answer = assignmentChangesSchema.parse({
      added: ['ig-new'],
      removed: [],
      unchanged: [],
      refused: [{ integrationAccountId: 'page-1', change: 'remove', code: 'remove_failed' }],
    });
    expect(answer.added).toEqual(['ig-new']);
    expect(answer.refused[0]?.code).toBe('remove_failed');
  });
});
