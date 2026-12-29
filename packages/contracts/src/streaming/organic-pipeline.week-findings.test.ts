import { describe, expect, it } from 'bun:test';
import { organicCalendarPlacementSchema, organicMediaSuggestionSchema } from './organic-pipeline';

const librarySuggestion = {
  assetId: '00000000-0000-4000-8000-000000000001',
  versionId: null,
  title: null,
  width: 1080,
  height: 1350,
  similarity: 0.82,
};
const repeatedScene = {
  draftId: '00000000-0000-4000-8000-000000000002',
  title: 'Rain special',
  similarity: 0.9,
};

const placementWith = (findings: Record<string, unknown>) => ({
  placementId: 'p1',
  schedule: { dayId: '2027-01-05', scheduledAt: '2027-01-05T15:00:00.000Z' },
  platform: { name: 'instagram', accountId: 'account' },
  seed: { source: 'manual', trendId: null },
  content: { format: 'post' },
  creative: { mediaSuggestion: { mediaStatus: 'pending', ...findings } },
});

describe('what the week check leaves on a placement', () => {
  it.each([
    ['neither', {}],
    ['a Library suggestion', { librarySuggestion }],
    ['no Library suggestion any more', { librarySuggestion: null }],
    ['a repeated scene', { repeatedScene }],
    ['no repeated scene any more', { repeatedScene: null }],
    ['both', { librarySuggestion, repeatedScene }],
  ])('parses with %s', (_name, findings) => {
    const parsed = organicCalendarPlacementSchema.safeParse(placementWith(findings));
    expect(parsed.error?.issues).toBeUndefined();
    expect(parsed.data?.creative?.mediaSuggestion).toMatchObject(findings);
  });

  it('refuses a suggestion that names no image', () => {
    const { assetId: _none, ...nameless } = librarySuggestion;
    const parsed = organicMediaSuggestionSchema.safeParse({ librarySuggestion: nameless });
    expect(parsed.success).toBe(false);
  });
});
