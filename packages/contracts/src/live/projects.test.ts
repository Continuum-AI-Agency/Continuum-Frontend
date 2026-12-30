import { describe, expect, test } from 'bun:test';
import { creativeProposalSchema } from '../organic/creative-workspace';
import {
  LIVE_PROJECT_STALE_REASONS,
  liveCreateProjectRequestSchema,
  liveProjectDecideRequestSchema,
  liveProjectDecideResponseSchema,
  liveProjectHttpPath,
  liveProjectProposalRequestSchema,
  liveProjectProposalResponseSchema,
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
      liveProjectProposalResponseSchema.parse({ project, sessionId: 'thread-1', proposal }).proposal
        ?.revision,
    ).toBe(2);
    expect(
      liveProjectProposalResponseSchema.safeParse({ project, sessionId: null, proposal: null })
        .success,
    ).toBe(true);
  });

  test('Live decides run, schedule, publish and reject — never a bare place', () => {
    const decide = (action: string) =>
      liveProjectDecideRequestSchema.safeParse({
        brandId: BRAND,
        sessionId: 'thread-1',
        decision: { id: PROPOSAL, revision: 2, action },
      }).success;
    for (const action of ['run', 'schedule', 'publish', 'reject']) expect(decide(action)).toBe(true);
    expect(decide('place')).toBe(false);
  });

  test('a refusal carries the engine reason and the proposal read after it', () => {
    const parsed = liveProjectDecideResponseSchema.parse({
      project,
      sessionId: 'thread-1',
      outcome: 'refused',
      reason: 'price_changed',
      proposal,
    });
    expect(parsed.outcome).toBe('refused');
    for (const reason of LIVE_PROJECT_STALE_REASONS)
      expect(creativeWorkspaceReasonSchema.options).toContain(reason);
  });
});
