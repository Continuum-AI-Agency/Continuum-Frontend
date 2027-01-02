import { describe, expect, it } from 'bun:test';
import { plannerFieldPatchToContentJson } from '@continuum/contracts';
import { buildWeekDays } from '@/components/organic/primitives/calendar-utils';
import {
  buildPersistedDraftPayload,
  mapPersistedRowToCalendarEntry,
  type PersistedOrganicDraftRow,
} from './calendar-draft-persistence';

const librarySuggestion = {
  assetId: '00000000-0000-4000-8000-000000000001',
  versionId: null,
  title: 'Rainy street',
  width: 1080,
  height: 1350,
  similarity: 0.82,
};
const repeatedScene = { draftId: 'other', title: null, similarity: 0.9 };

const days = buildWeekDays(new Date('2027-01-05T12:00:00'));
const rowWith = (
  mediaSuggestion: Record<string, unknown>,
  slot: Record<string, unknown> = {},
): PersistedOrganicDraftRow =>
  ({
    id: '11111111-1111-4111-8111-111111111111',
    platform: 'instagram',
    platform_account_id: 'account',
    status: 'draft',
    scheduled_date: '2027-01-05T15:00:00.000Z',
    updated_at: '2027-01-01T00:00:00.000Z',
    slot_data: { dayId: days[1]?.id, ...slot },
    content_json: {
      content: { format: 'post', titleTopic: 'Rain' },
      copy: { caption: 'A caption' },
      creative: { mediaSuggestion },
    },
  }) as unknown as PersistedOrganicDraftRow;
const draftOf = (row: PersistedOrganicDraftRow) => {
  const draft = mapPersistedRowToCalendarEntry(row, days, 'UTC')?.draft;
  if (!draft) throw new Error('the row was dropped');
  return draft;
};

describe('what the week check left on a draft row', () => {
  it('reaches the planner', () => {
    const draft = draftOf(rowWith({ mediaStatus: 'pending', librarySuggestion, repeatedScene }));
    expect(draft.mediaSuggestion).toMatchObject({ librarySuggestion, repeatedScene });
  });

  // The autosave stores a snapshot of the draft; the findings are written to the row later.
  it('is read from the row, not from an older snapshot of the draft', () => {
    const snapshot = { mediaSuggestion: { mediaStatus: 'pending', librarySuggestion } };
    const found = draftOf(rowWith({ repeatedScene }, { draftSnapshot: snapshot }));
    expect(found.mediaSuggestion).toMatchObject({ librarySuggestion: null, repeatedScene });
  });

  it('costs nothing but itself when it is malformed', () => {
    const draft = draftOf(rowWith({ prompt: 'p', librarySuggestion: { assetId: 7 } }));
    expect(draft.mediaSuggestion).toMatchObject({ prompt: 'p', librarySuggestion: null });
  });

  it('is left alone by an autosave and by a caption edit', () => {
    const draft = draftOf(rowWith({ mediaStatus: 'pending', librarySuggestion }));
    const autosave = buildPersistedDraftPayload({
      brandId: 'brand',
      weekStartId: '2027-01-04',
      dayId: '2027-01-05',
      draft,
    });
    expect(autosave).not.toHaveProperty('content_json');
    expect(plannerFieldPatchToContentJson({ caption: 'New' })).toEqual({
      copy: { caption: 'New' },
    });
  });
});
