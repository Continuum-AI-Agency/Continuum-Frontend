// The organic runtime's cards on the /jaina page, drawn with the Organic panel's own row. That row
// wraps each message in ChatMessage, which registers with a MessageScroller; the Jaina chat has
// none, and the first job card a turn carried threw "MessageScrollerItem must be used within a
// MessageScroller" and took the page down (found by the local facade wire e2e, 2026-12-22). The
// Organic panel's own tests mock ChatMessage, so this renders the real one. Invented data.

import { afterEach, describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { OrganicFrame } from '@/lib/jaina/turnParts';
import JainaOrganicCards from './JainaOrganicCards';

const BRAND = '00000000-0000-4000-8000-0000000000c1';

// The order the organic runtime writes a post: the job under its tool call, then the post card.
const POST_FRAMES: OrganicFrame[] = [
  {
    partId: 'organic:evt_1',
    type: 'job.enqueued',
    seq: 1,
    data: {
      jobId: 'job-1',
      brandId: BRAND,
      toolCallId: 'tool-1',
      platform: 'instagram',
      scheduledAt: '2026-12-24T15:00:00Z',
      trendId: null,
    },
  },
  {
    partId: 'organic:evt_2',
    type: 'ui.post_card',
    seq: 2,
    data: {
      draftId: 'draft-1',
      jobId: 'job-1',
      brandId: BRAND,
      platform: 'instagram',
      scheduledAt: '2026-12-24T15:00:00Z',
      caption: 'Tres preguntas, tres respuestas',
      hashtags: ['#preguntas'],
      imageUrl: null,
      format: 'carousel',
      topic: 'preguntas frecuentes',
      quality: { score: 90, passed: true },
      trendId: null,
    },
  },
];

const noop = () => {};

function renderCards(frames: OrganicFrame[], streaming: boolean) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <JainaOrganicCards
        turnKey="turn-1"
        brandId={BRAND}
        frames={frames}
        streaming={streaming}
        busy={false}
        onApprove={noop}
        onPlanDecision={noop}
        onAsk={noop}
      />
    </QueryClientProvider>,
  );
}

afterEach(() => cleanup());

describe('JainaOrganicCards', () => {
  it('draws a post job card outside any MessageScroller without throwing', async () => {
    renderCards(POST_FRAMES, true);
    await waitFor(() => expect(screen.getByTestId('jaina-organic-cards')).toBeTruthy());
    expect(
      screen
        .getByTestId('jaina-organic-cards')
        .querySelector('[data-slot="message-scroller-item"]'),
    ).toBeTruthy();
  });

  it('draws nothing for a turn with no card', () => {
    const { container } = renderCards([], false);
    expect(container.querySelector('[data-testid="jaina-organic-cards"]')).toBeNull();
  });
});
