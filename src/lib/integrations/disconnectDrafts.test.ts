import { describe, expect, it } from 'bun:test';
import type { AffectedDraft } from '@/lib/api/integrations';
import { normalizeAffectedDrafts, summarizeAffectedDrafts } from './disconnectDrafts';

const draft = (overrides: Partial<AffectedDraft>): AffectedDraft => ({
  id: 'd',
  brandId: 'brand-1',
  platform: 'instagram',
  status: 'draft',
  scheduledDate: null,
  title: 'Holiday carousel',
  relinksTo: null,
  ...overrides,
});

describe('normalizeAffectedDrafts', () => {
  it('reads nothing from an older Backend that sends no drafts', () => {
    expect(normalizeAffectedDrafts(undefined)).toEqual([]);
    expect(normalizeAffectedDrafts(null)).toEqual([]);
    expect(normalizeAffectedDrafts({ id: 'x' })).toEqual([]);
  });

  it('drops malformed entries and fills absent fields', () => {
    expect(normalizeAffectedDrafts([null, 'x', { title: 'no id' }, { id: 'ok' }])).toEqual([
      {
        id: 'ok',
        brandId: null,
        platform: null,
        status: 'draft',
        scheduledDate: null,
        title: null,
        relinksTo: null,
      },
    ]);
  });
});

describe('summarizeAffectedDrafts', () => {
  it('counts the drafts that re-link and the ones left without an account', () => {
    const summary = summarizeAffectedDrafts([
      draft({ id: 'a', relinksTo: 'login-2' }),
      draft({ id: 'b' }),
      draft({ id: 'c', relinksTo: 'login-2' }),
    ]);
    expect(summary.total).toBe(3);
    expect(summary.relinkCount).toBe(2);
    expect(summary.unlinkedCount).toBe(1);
    expect(summary.hiddenCount).toBe(0);
  });

  it('puts drafts left without an account first, then by date, undated last', () => {
    const summary = summarizeAffectedDrafts([
      draft({ id: 'relinks-early', relinksTo: 'x', scheduledDate: '2026-12-01T10:00:00Z' }),
      draft({ id: 'unlinked-undated' }),
      draft({ id: 'unlinked-late', scheduledDate: '2026-12-20T10:00:00Z' }),
      draft({ id: 'unlinked-early', scheduledDate: '2026-12-05T10:00:00Z' }),
    ]);
    expect(summary.shown.map((d) => d.id)).toEqual([
      'unlinked-early',
      'unlinked-late',
      'unlinked-undated',
      'relinks-early',
    ]);
  });

  it('shows ten and says how many more there are', () => {
    const drafts = Array.from({ length: 13 }, (_, i) => draft({ id: `d${i}` }));
    const summary = summarizeAffectedDrafts(drafts);
    expect(summary.shown).toHaveLength(10);
    expect(summary.hiddenCount).toBe(3);
    expect(summary.total).toBe(13);
  });

  it('is empty for a login no draft uses', () => {
    expect(summarizeAffectedDrafts([])).toEqual({
      shown: [],
      hiddenCount: 0,
      total: 0,
      relinkCount: 0,
      unlinkedCount: 0,
    });
  });
});
