import { afterEach, describe, expect, it, mock } from 'bun:test';
import { CREATIVE_STEP_FAILURE_TEXT, type CreativeProposal } from '@continuum/contracts';
import { cleanup, fireEvent } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { CreativeResultActions } from './CreativeResultActions';
import { campaignFixture, proposalFixture } from './proposals/proposalFixture';
import { resultMediaRefs } from './proposals/proposalModel';

afterEach(cleanup);

function results(overrides: Partial<CreativeProposal> = {}) {
  const base = proposalFixture();
  const proposal = proposalFixture({
    status: 'running',
    input: {
      ...base.input,
      nodes: base.input.nodes.map((node) =>
        node.ref === 'hero' ? { ...node, type: 'nanoGen' } : node,
      ),
      placements: [],
    },
    receipts: [{ status: 'done' }],
    ...overrides,
  });
  const onFocus = mock((_ref: string, _review?: boolean) => {});
  const onPrepare = mock((_brief: string) => {});
  const view = render(
    <CreativeResultActions
      proposal={proposal}
      busy={false}
      onFocus={onFocus}
      onPrepare={onPrepare}
    />,
  );
  return { ...view, proposal, onPrepare, onFocus };
}

describe('actions on Canvas results', () => {
  it('opens the finished media, routes unplanned outputs to review and drafts a variation request', () => {
    const { getByRole, proposal, onFocus, onPrepare } = results();
    expect(resultMediaRefs(proposal)).toEqual(['hero']);
    fireEvent.click(getByRole('button', { name: 'Open on Canvas' }));
    expect(onFocus.mock.calls).toEqual([['hero']]);
    fireEvent.click(getByRole('button', { name: 'Select for Planner' }));
    expect(onFocus.mock.calls.at(-1)).toEqual(['hero', true]);
    expect(onPrepare).not.toHaveBeenCalled();
    fireEvent.click(getByRole('button', { name: 'Create variations' }));
    expect(onPrepare.mock.calls[0]?.[0]).toContain(proposal.input.title);
    expect(onPrepare.mock.calls[0]?.[0]).toContain('hero');
  });

  it('never offers the Planner for campaign ads', () => {
    const { queryByRole, getByRole } = results({
      input: {
        ...proposalFixture().input,
        nodes: proposalFixture().input.nodes.map((node) =>
          node.ref === 'hero' ? { ...node, type: 'nanoGen' } : node,
        ),
        placements: [],
        campaign: campaignFixture,
      },
    });
    expect(queryByRole('button', { name: 'Select for Planner' })).toBeNull();
    expect(getByRole('button', { name: 'Open on Canvas' })).toBeTruthy();
  });

  it('keeps reviewed slots on the placement gate and never replaces an unfinished review', () => {
    const { queryByRole } = results({ input: proposalFixture().input });
    expect(queryByRole('button', { name: 'Select for Planner' })).toBeNull();
    expect(queryByRole('button', { name: 'Create variations' })).toBeNull();
  });

  it('never offers to replay an ambiguous failure or an unfinished run', () => {
    const failed = results({ status: 'failed', error: CREATIVE_STEP_FAILURE_TEXT.step_stopped });
    expect(failed.getAllByRole('button').map((b) => b.textContent)).toEqual(['Open on Canvas']);
    cleanup();
    expect(results({ receipts: [{ status: 'queued' }] }).queryAllByRole('button')).toHaveLength(0);
  });

  it('prepares an explicit recovery request only for a safely interrupted run', () => {
    const { getByRole, onPrepare } = results({
      status: 'failed',
      receipts: [{ status: 'queued' }],
      error: CREATIVE_STEP_FAILURE_TEXT.run_interrupted,
    });
    fireEvent.click(getByRole('button', { name: 'Review retry' }));
    expect(onPrepare.mock.calls[0]?.[0]).toContain('Spring drop hero');
  });
});
