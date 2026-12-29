import type { CreativeProposal, PipelineQuote } from '@continuum/contracts';

// One proposal in each shape the card tests need, built from a single proposed base so a test
// changes only the field it is about.

export const FUTURE = '2099-01-01T00:00:00.000Z';
export const PAST = '2000-01-01T00:00:00.000Z';

export function quoteFixture(overrides: Partial<PipelineQuote> = {}): PipelineQuote {
  return {
    currency: 'USD',
    runs: [
      {
        lines: [
          {
            node_id: 'node-hero',
            kind: 'image',
            model: 'nano-banana-3',
            quantity: 1,
            unit: 'image',
            amount_minor: 40,
          },
        ],
        expected_minor: 40,
        worst_case_minor: 120,
        attempts_max: 3,
      },
    ],
    expected_minor: 40,
    worst_case_minor: 120,
    unknown: [],
    assumptions: ['One image per run.'],
    quoted_at: '2026-12-19T00:00:00.000Z',
    expires_at: FUTURE,
    ...overrides,
  };
}

/** Two ads, one per ad set: a proposal whose piece goes to a campaign and not to the Planner. */
export const campaignFixture: NonNullable<CreativeProposal['input']['campaign']> = {
  platform: 'meta',
  adAccountId: 'act_1',
  campaignId: '10',
  campaignName: 'January bookings',
  adSets: [{ id: '20' }, { id: '21' }],
  ads: [{ ref: 'hero', name: 'Hero ad', primaryText: 'Spring is here.' }],
};

export function proposalFixture(overrides: Partial<CreativeProposal> = {}): CreativeProposal {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    sessionId: 'session-1',
    roomId: '22222222-2222-4222-8222-222222222222',
    revision: 2,
    baseRevision: 1,
    status: 'proposed',
    input: {
      title: 'Spring drop hero',
      nodes: [
        { ref: 'brief', type: 'text', data: { text: 'Spring linen, warm light' } },
        {
          ref: 'hero',
          type: 'imageGeneration',
          data: { model: 'nano-banana-3', positivePrompt: 'A sunlit studio, linen shirt' },
        },
      ],
      connections: [{ from_ref: 'brief', to_ref: 'hero', role: 'prompt' }],
      placements: [
        {
          ref: 'hero',
          caption: 'Spring is here.',
          platform: 'instagram',
          accountId: 'ig-account-1',
          scheduledAt: '2027-01-05T15:00:00.000Z',
        },
      ],
    },
    quote: quoteFixture(),
    refToId: { brief: 'node-brief', hero: 'node-hero' },
    receipts: [],
    ...overrides,
  };
}
