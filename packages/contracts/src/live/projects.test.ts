import { describe, expect, test } from 'bun:test';
import { creativeProposalSchema } from '../organic/creative-workspace';
import {
  LIVE_PROJECT_STALE_REASONS,
  liveCreateProjectRequestSchema,
  liveProjectCampaignSchema,
  liveProjectDecideRequestSchema,
  liveProjectDecideResponseSchema,
  liveProjectHttpPath,
  liveProjectProposalRequestSchema,
  liveProjectProposalResponseSchema,
  liveProjectTurnOnRequestSchema,
} from './projects';
import { creativeWorkspaceReasonSchema } from '../organic/workspace-error';

const BRAND = '00000000-0000-4000-8000-0000000000b1';
const CANVAS = '00000000-0000-4000-8000-0000000000c1';
const ROOM = '00000000-0000-4000-8000-0000000000d1';
const PROPOSAL = '00000000-0000-4000-8000-0000000000e1';

const project = {
  canvasId: CANVAS,
  brandId: BRAND,
  name: 'Promo enero',
  kind: 'creative',
  roomId: ROOM,
  createdBy: null,
  createdAt: '2026-12-28T10:00:00.000Z',
  mine: true,
};

const proposal = creativeProposalSchema.parse({
  id: PROPOSAL,
  sessionId: 'thread-1',
  roomId: ROOM,
  revision: 2,
  baseRevision: 4,
  status: 'proposed',
  input: {
    title: 'Tres variaciones del carrusel',
    nodes: [{ ref: 'v1', type: 'nanoGen', data: { prompt: 'Una persona levantando pesas' } }],
    connections: [],
    placements: [],
  },
  quote: null,
  refToId: { v1: `creative_${PROPOSAL}_0` },
  receipts: [],
});

const filed = {
  executionId: 'plan-1',
  status: 'done',
  waitingFor: null,
  ads: [
    {
      adId: '1',
      name: 'Hook A',
      adSetId: '20',
      state: 'paused',
      reviewUrl: 'https://ads.example/1',
    },
  ],
  turnOn: null,
};

describe('live project contracts', () => {
  test('paths name the project', () => {
    expect(liveProjectHttpPath('projects')).toBe('/api/live/projects');
    expect(liveProjectHttpPath('proposal', CANVAS)).toBe(`/api/live/projects/${CANVAS}/proposal`);
    expect(liveProjectHttpPath('decide', CANVAS)).toBe(`/api/live/projects/${CANVAS}/decide`);
  });

  test('a project is made by name; a blank or unknown field is refused', () => {
    expect(liveCreateProjectRequestSchema.parse({ brandId: BRAND, name: '  Promo  ' }).name).toBe(
      'Promo',
    );
    expect(liveCreateProjectRequestSchema.safeParse({ brandId: BRAND, name: ' ' }).success).toBe(
      false,
    );
    expect(
      liveCreateProjectRequestSchema.safeParse({ brandId: BRAND, name: 'x', roomId: ROOM }).success,
    ).toBe(false);
  });

  test('a read may name its conversation or not', () => {
    expect(liveProjectProposalRequestSchema.safeParse({ brandId: BRAND }).success).toBe(true);
    expect(
      liveProjectProposalRequestSchema.safeParse({ brandId: BRAND, sessionId: 't', reprice: true })
        .success,
    ).toBe(true);
    expect(
      liveProjectProposalResponseSchema.parse({
        project,
        sessionId: 'thread-1',
        proposal,
        previews: { status: 'pending', items: [] },
        mine: false,
        openUrl: '/organic',
        campaign: filed,
      }),
    ).toMatchObject({ mine: false, proposal: { revision: 2 }, campaign: filed });
    expect(
      liveProjectProposalResponseSchema.safeParse({
        project,
        sessionId: null,
        proposal: null,
        previews: null,
        mine: true,
        openUrl: '/organic',
        campaign: null,
      }).success,
    ).toBe(true);
  });

  test('turning ads on names the proposal, and an ad is paused, on or unverified', () => {
    const turnOn = { brandId: BRAND, sessionId: 'thread-1', proposalId: PROPOSAL };
    expect(liveProjectTurnOnRequestSchema.safeParse(turnOn).success).toBe(true);
    expect(liveProjectTurnOnRequestSchema.safeParse({ ...turnOn, force: true }).success).toBe(false);
    expect(liveProjectHttpPath('turnOn', CANVAS)).toBe(`/api/live/projects/${CANVAS}/turn-on`);
    const unknown = { ...filed, ads: [{ ...filed.ads[0], state: 'created' }] };
    expect(liveProjectCampaignSchema.safeParse(unknown).success).toBe(false);
  });

  test('Live decides run, schedule, publish, campaign and reject — never a bare place', () => {
    const decide = (action: string) =>
      liveProjectDecideRequestSchema.safeParse({
        brandId: BRAND,
        sessionId: 'thread-1',
        decision: { id: PROPOSAL, revision: 2, action },
      }).success;
    for (const action of ['run', 'schedule', 'publish', 'campaign', 'reject'])
      expect(decide(action)).toBe(true);
    expect(decide('place')).toBe(false);
  });

  test('a refusal carries the engine reason and the proposal read after it', () => {
    const parsed = liveProjectDecideResponseSchema.parse({
      project,
      sessionId: 'thread-1',
      outcome: 'refused',
      reason: 'price_changed',
      proposal,
      campaign: null,
    });
    expect(parsed.outcome).toBe('refused');
    for (const reason of LIVE_PROJECT_STALE_REASONS)
      expect(creativeWorkspaceReasonSchema.options).toContain(reason);
  });
});
