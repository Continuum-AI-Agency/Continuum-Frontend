import { afterEach, describe, expect, it, mock } from 'bun:test';
import type { ContentTraceResponse } from '@continuum/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

const request = mock();
mock.module('@/lib/api/http', () => ({ http: { request }, request }));
const { ContentTracePanel } = await import('./ContentTracePanel');

const trace: ContentTraceResponse = {
  draftId: 'd1',
  platform: 'facebook',
  recordedSince: '2026-12-25T10:00:00Z',
  assets: [
    {
      assetId: 'export',
      title: 'Launch cut',
      kind: 'video',
      source: 'canvas',
      operation: 'video_editor_export',
      model: null,
      generative: true,
      reason: 'made_from_generated',
      createdAt: null,
      madeFrom: ['clip'],
    },
    {
      assetId: 'clip',
      title: 'Sunrise',
      kind: 'video',
      source: 'ai_generated',
      operation: null,
      model: 'veo-3',
      generative: true,
      reason: 'generated',
      createdAt: null,
      madeFrom: [],
    },
  ],
  steps: [
    {
      kind: 'person_acted',
      at: '2026-12-25T09:00:00Z',
      action: 'approved',
      actorId: 'u1',
      actorName: 'Ana',
      source: 'web',
    },
    {
      kind: 'sent',
      at: '2026-12-25T10:01:00Z',
      publishId: 'p1',
      platform: 'facebook',
      requests: [
        {
          method: 'POST',
          endpoint: 'https://graph.facebook.com/v25.0/1/photos',
          fields: { caption: 'Hello' },
          httpStatus: 200,
          answer: { post_id: '1_2' },
          times: 1,
          at: '2026-12-25T10:01:00Z',
        },
      ],
    },
    {
      kind: 'ai_label',
      at: '2026-12-25T10:02:00Z',
      publishId: 'p1',
      platform: 'facebook',
      outcome: { status: 'failed', error: 'Permissions error' },
    },
  ],
};

afterEach(() => {
  cleanup();
  request.mockReset();
});

describe('ContentTracePanel', () => {
  it('tells where the media came from, who approved it and what was sent', async () => {
    request.mockResolvedValue(trace);
    render(<ContentTracePanel draftId="d1" />);
    expect(await screen.findByText('Launch cut')).toBeTruthy();
    expect(screen.getByText('Made from AI media · From Sunrise')).toBeTruthy();
    expect(screen.getByText('Made with AI · veo-3')).toBeTruthy();
    expect(screen.getByText('Approved by Ana')).toBeTruthy();
    expect(screen.getByText('Sent to Facebook (1 request)')).toBeTruthy();
    expect(screen.getByText(/graph\.facebook\.com/)).toBeTruthy();
    expect(request.mock.calls[0]?.[0].path).toBe('/api/organic/calendar/drafts/d1/trace');
  });

  it('says plainly when the post went out without its label', async () => {
    request.mockResolvedValue(trace);
    render(<ContentTracePanel draftId="d1" />);
    expect(
      await screen.findByText('Posted without its AI label. Turn it on in the Facebook app'),
    ).toBeTruthy();
    expect(screen.getByText('Permissions error')).toBeTruthy();
  });

  it('offers a retry when the read fails', async () => {
    request.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(trace);
    render(<ContentTracePanel draftId="d1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Approved by Ana')).toBeTruthy();
  });
});
