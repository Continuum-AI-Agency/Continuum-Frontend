// «Quitar esta conexión» names ONE link to the Backend (DELETE /api/live/connections/twins/:id),
// never the board's whole account list.
import { describe, expect, it, mock } from 'bun:test';

const sent: Array<Record<string, unknown>> = [];
mock.module('@/lib/api/http', () => ({
  request: async (options: Record<string, unknown>) => {
    sent.push(options);
    return { removed: 'link-old', readFrom: 'link-new' };
  },
}));

import { LIVE_CONNECTION_TWINS_PATH, removeConnectionTwin } from './connectionTwins';

describe('removeConnectionTwin', () => {
  it('asks the Backend to delete the one link, scoped to the brand', async () => {
    const answer = await removeConnectionTwin('brand-1', 'link-old');
    expect(answer).toEqual({ removed: 'link-old', readFrom: 'link-new' });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.method).toBe('DELETE');
    expect(sent[0]?.path).toBe(`${LIVE_CONNECTION_TWINS_PATH}/link-old?brandId=brand-1`);
    expect(sent[0]?.body).toBeUndefined();
  });
});
