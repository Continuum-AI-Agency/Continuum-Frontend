import { describe, expect, it, mock } from 'bun:test';
import type {
  CanvasRenderContinuationClaimRequest,
  CanvasRenderContinuationFinishRequest,
} from '@continuum/contracts';
import { resumeTimelineRenderContinuation } from './useTimelineRenderContinuations';

const request: CanvasRenderContinuationClaimRequest = {
  jobId: 'f5f608a9-cbac-49d2-9572-72b0c6f4f80e',
  brandProfileId: 'f8cf8a04-2920-4ce8-a60b-36675ef9f379',
  roomId: '999dad2e-64a0-4eb3-aefb-c10afdcc93df',
  nodeId: 'timeline-1',
  claimantId: 'dc77a29f-299b-4d82-8c28-5a655584f427',
};
const claimToken = '55446d22-ab20-469f-996f-a2e7d325bcdf';
const claimed = (completedLeafIds: string[] = []) => ({
  claimed: true,
  downstreamLeafIds: ['leaf-a', 'leaf-b'],
  completedLeafIds,
  claimToken,
});
const finishMock = () =>
  mock(async (_body: CanvasRenderContinuationFinishRequest) => ({ updated: true }));

describe('resumeTimelineRenderContinuation', () => {
  it('claims once, queues the unfinished leaves as one server run, and marks the handoff done', async () => {
    const runOnServer = mock(async (_nodeIds: string[]) => true);
    const finish = finishMock();

    await expect(
      resumeTimelineRenderContinuation(request, {
        claim: async () => claimed(['leaf-a']),
        runOnServer,
        finish,
      }),
    ).resolves.toBe(true);

    expect(runOnServer).toHaveBeenCalledWith(['leaf-b']);
    expect(finish).toHaveBeenCalledWith({
      ...request,
      claimToken,
      completedLeafIds: ['leaf-a', 'leaf-b'],
      status: 'done',
    });
  });

  it('leaves the claim to lapse when another run holds the room, so a later pass retries', async () => {
    const finish = finishMock();

    await expect(
      resumeTimelineRenderContinuation(request, {
        claim: async () => claimed(),
        runOnServer: async () => false,
        finish,
      }),
    ).resolves.toBe(false);

    expect(finish).not.toHaveBeenCalled();
  });

  it('records a run that could not start before surfacing it', async () => {
    const finish = finishMock();

    await expect(
      resumeTimelineRenderContinuation(request, {
        claim: async () => claimed(),
        runOnServer: async () => {
          throw new Error('run refused');
        },
        finish,
      }),
    ).rejects.toThrow('run refused');

    expect(finish).toHaveBeenCalledWith({
      ...request,
      claimToken,
      completedLeafIds: [],
      status: 'error',
      error: 'run refused',
    });
  });

  it('does nothing when another client already claimed the continuation', async () => {
    const runOnServer = mock(async (_nodeIds: string[]) => true);
    const finish = finishMock();

    await expect(
      resumeTimelineRenderContinuation(request, {
        claim: async () => ({ claimed: false, downstreamLeafIds: [], completedLeafIds: [] }),
        runOnServer,
        finish,
      }),
    ).resolves.toBe(false);

    expect(runOnServer).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
  });
});
