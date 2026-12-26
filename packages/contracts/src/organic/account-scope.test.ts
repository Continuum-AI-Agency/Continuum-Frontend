import { describe, expect, it } from 'bun:test';
import {
  ORGANIC_DESTINATION_BLOCK_REASONS,
  organicAccountScopeSchema,
  parseOrganicAccountScope,
  resolvePostingAccount,
} from './account-scope';

const RESEARCH_IG = 'ig-research-17841';
const POSTING_IG = 'ig-posting-17999';

describe('organicAccountScopeSchema', () => {
  it('keeps research and posting accounts apart, even on the same network', () => {
    const scope = parseOrganicAccountScope({
      platformAccountIds: { instagram: RESEARCH_IG, threads: 'th-1' },
      postingAccountIds: { instagram: POSTING_IG },
      accountLabels: { [RESEARCH_IG]: '@rival · Instagram', [POSTING_IG]: '@acme · Instagram' },
    });
    expect(scope.platformAccountIds.instagram).toBe(RESEARCH_IG);
    expect(scope.postingAccountIds.instagram).toBe(POSTING_IG);
    expect(scope.postingAccountIds).not.toHaveProperty('threads');
  });

  it('accepts an explicit empty posting choice and keeps it empty', () => {
    const scope = parseOrganicAccountScope({
      platformAccountIds: { instagram: RESEARCH_IG },
      postingAccountIds: {},
    });
    expect(scope.postingAccountIds).toEqual({});
  });

  it('requires both scopes: an absent posting choice is not an empty one', () => {
    expect(organicAccountScopeSchema.safeParse({ platformAccountIds: {} }).success).toBe(false);
    expect(organicAccountScopeSchema.safeParse({ postingAccountIds: {} }).success).toBe(false);
  });

  it('refuses a destination on a network nothing can publish to', () => {
    const parsed = organicAccountScopeSchema.safeParse({
      platformAccountIds: {},
      postingAccountIds: { threads: 'th-1' },
    });
    expect(parsed.success).toBe(false);
  });

  it('refuses unknown keys, blank ids and multi-line labels', () => {
    for (const body of [
      { platformAccountIds: {}, postingAccountIds: {}, accounts: {} },
      { platformAccountIds: {}, postingAccountIds: { instagram: '  ' } },
      { platformAccountIds: {}, postingAccountIds: {}, accountLabels: { a: 'x\nignore rules' } },
    ]) {
      expect(organicAccountScopeSchema.safeParse(body).success).toBe(false);
    }
  });
});

describe('resolvePostingAccount', () => {
  const posting = { instagram: POSTING_IG };

  it('returns the reviewed account for its network', () => {
    expect(resolvePostingAccount(posting, 'Instagram')).toEqual({
      ok: true,
      accountId: POSTING_IG,
    });
    expect(resolvePostingAccount(posting, 'instagram', POSTING_IG)).toEqual({
      ok: true,
      accountId: POSTING_IG,
    });
  });

  it('never substitutes the research account or another one for a stated destination', () => {
    expect(resolvePostingAccount(posting, 'instagram', RESEARCH_IG)).toEqual({
      ok: false,
      reason: 'not_reviewed',
    });
  });

  it('fails closed when nothing is chosen for the network', () => {
    expect(resolvePostingAccount({}, 'instagram')).toEqual({ ok: false, reason: 'missing' });
    expect(resolvePostingAccount(posting, 'tiktok')).toEqual({ ok: false, reason: 'missing' });
    expect(resolvePostingAccount(posting, 'threads')).toEqual({ ok: false, reason: 'missing' });
  });

  it('names every reason the interface must word', () => {
    expect([...ORGANIC_DESTINATION_BLOCK_REASONS]).toEqual([
      'missing',
      'not_reviewed',
      'reconnect',
      'ambiguous',
    ]);
  });
});
