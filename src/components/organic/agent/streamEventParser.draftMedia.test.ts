import { describe, expect, it } from 'bun:test';
import type { MediaCostPlan } from '@continuum/contracts';
import { parseOrganicStreamEvent } from './streamEventParser';
import type { UiCard } from './types';
import { upsertUiCard } from './useOrganicAgentReducer';

const DRAFT = '33333333-3333-4333-8333-333333333333';
// A literal plan: the Backend prices it; the Frontend only reads it.
const costPlan: MediaCostPlan = {
  lines: [
    {
      kind: 'image',
      what: 'Image (1K)',
      model: 'nano-banana-2@1k',
      quantity: 1,
      unit: 'image',
      unitUsd: 0.067,
      usd: 0.067,
    },
  ],
  expectedUsd: 0.07,
  capUsd: 0.21,
  billedExpectedUsd: 0.1,
  billedCapUsd: 0.3,
  videoSeconds: 0,
  images: 1,
};
const quote = {
  items: [
    {
      draftId: DRAFT,
      platform: 'instagram',
      format: 'image',
      label: 'Café de origen',
      scheduledAt: null,
      images: 1,
      needsPreview: false,
      expectedUsd: costPlan.expectedUsd,
      capUsd: costPlan.capUsd,
      billedExpectedUsd: costPlan.billedExpectedUsd,
      billedCapUsd: costPlan.billedCapUsd,
      billedCapCredits: 30,
    },
  ],
  skipped: [],
  costPlan,
  totalBilledCapCredits: 30,
};

const approvalFrame = (draftMediaQuote: unknown) => ({
  type: 'tool.approval_required',
  data: {
    approvalId: 'a1',
    toolCallId: 'c1',
    toolName: 'generate_draft_media',
    input: { draftIds: [DRAFT] },
    draftMediaQuote,
    costPlan,
  },
});

const progressFrame = (state: string, done: boolean) => ({
  type: 'ui.draft_media',
  data: {
    toolCallId: 'c1',
    done,
    items: [{ draftId: DRAFT, label: 'Café de origen', format: 'image', state }],
  },
});

describe('generate_draft_media frames', () => {
  it('reads the priced card with its quote', () => {
    const parsed = parseOrganicStreamEvent(approvalFrame(quote));
    expect(parsed.kind).toBe('toolApproval');
    if (parsed.kind !== 'toolApproval') return;
    expect(parsed.approval.draftMediaQuote?.items[0]?.draftId).toBe(DRAFT);
    expect(parsed.approval.costPlan?.billedCapUsd).toBe(costPlan.billedCapUsd);
  });

  it('drops an unreadable quote so the card fails closed', () => {
    const parsed = parseOrganicStreamEvent(approvalFrame({ items: 'nope' }));
    expect(parsed.kind).toBe('toolApproval');
    if (parsed.kind !== 'toolApproval') return;
    expect(parsed.approval.draftMediaQuote).toBeUndefined();
  });

  it('turns progress into one card per call, replaced in place', () => {
    const first = parseOrganicStreamEvent(progressFrame('generating', false));
    const last = parseOrganicStreamEvent(progressFrame('ready', true));
    expect(first.kind).toBe('uiCard');
    if (first.kind !== 'uiCard' || last.kind !== 'uiCard') return;
    let cards: UiCard[] = upsertUiCard([], first.card);
    cards = upsertUiCard(cards, last.card);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ type: 'draft_media', data: { done: true } });
  });
});
