/**
 * The Turn tab: what the next turn owes and how each round went, from the shared clientTurnReport.
 */
import { describe, expect, mock, test } from 'bun:test';
import type { MediaAssetVersion, MediaComment } from '@continuum/contracts';

mock.module('@/lib/library/review', () => ({
  listReviewEvents: async () => ({
    events: [
      {
        id: 'e',
        brandId: 'b',
        assetId: 'a',
        fromStatus: 'in_review',
        toStatus: 'needs_changes',
        versionId: 'v2',
        actorName: 'Client',
        createdAt: '2026-12-01T12:00:00Z',
      },
    ],
  }),
}));

import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ClientTurnPanel } from './ClientTurnPanel';

const note = (id: string, over: Partial<MediaComment> = {}) =>
  ({
    id,
    brandId: 'b',
    assetId: 'a',
    body: `note ${id}`,
    mentions: [],
    attachments: [],
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    versionId: 'v2',
    ...over,
  }) as MediaComment;
const version = (id: string, n: number, createdAt: string) =>
  ({
    id,
    versionNumber: n,
    createdAt,
    fileName: `spot_v${n}.mp4`,
    isHead: n === 2,
  }) as MediaAssetVersion;

describe('ClientTurnPanel', () => {
  test('client notes first, older cuts flagged, a note opens its thread, rounds show decisions', async () => {
    const opened: string[] = [];
    render(
      <ClientTurnPanel
        brandId="b"
        assetId="a"
        comments={[
          note('team', { authorName: 'Dee' }),
          note('client', {
            authorName: 'Ana',
            visibility: 'external',
            annotation: { kind: 'time', timeMs: 1000 },
          }),
          note('old', { versionId: 'v1' }),
        ]}
        versions={[
          version('v1', 1, '2026-11-30T00:00:00Z'),
          version('v2', 2, '2026-12-01T09:00:00Z'),
        ]}
        headVersionId="v2"
        onOpenNote={(id) => opened.push(id)}
      />,
    );
    expect(screen.getByText('3 notes owed · 1 from the client · 1 on an older cut')).toBeTruthy();
    const notes = screen.getAllByRole('button');
    expect(notes[0]?.textContent).toContain('note client');
    expect(screen.getByText('older cut')).toBeTruthy();
    fireEvent.click(notes[0] as HTMLElement);
    expect(opened).toEqual(['client']);
    await waitFor(() =>
      expect(screen.getByText(/In review → Needs changes · Client/)).toBeTruthy(),
    );
  });
});
