import { afterAll, describe, expect, it, mock } from 'bun:test';
import { toPlannerTimeLabel } from '@continuum/contracts';

// An agent row as the single-draft route returns it: no zone of its own in slot_data.
// 02:00Z Thursday is Wednesday 8:00 PM in Mexico City.
const agentRow = {
  id: 'row-tz',
  brand_id: 'brand-9',
  status: 'scheduled',
  scheduled_date: '2026-11-05T02:00:00+00:00',
  platform_account_id: null,
  slot_data: {},
  content_json: { content: { titleTopic: 'Agent post' } },
};
const requestMock = mock(() => Promise.resolve(agentRow));
mock.module('@/lib/api/http', () => ({ request: requestMock, http: { request: requestMock } }));

const { fetchDraftById } = await import('./useDraftStoryboard');

afterAll(() => mock.restore());

describe('fetchDraftById', () => {
  it('reads a row with no zone of its own in the brand zone, not the browser zone', async () => {
    const fetched = await fetchDraftById('row-tz', 'America/Mexico_City');
    expect(fetched?.draft.timeLabel).toBe(toPlannerTimeLabel('20:00'));
  });
});
