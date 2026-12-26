import { afterEach, describe, expect, it, mock } from 'bun:test';
import type { CreativeProposal } from '@continuum/contracts';
import { act, cleanup, renderHook } from '@testing-library/react';
import { PAST, proposalFixture, quoteFixture } from './proposalFixture';
import { useAutoReprice } from './useAutoReprice';

type Props = { proposal: CreativeProposal; eligible: boolean; live: boolean };

const keyOf = (proposal: CreativeProposal) => `${proposal.id}/${proposal.revision}`;
const expired = (revision: number) =>
  proposalFixture({ revision, quote: quoteFixture({ expires_at: PAST }) });

function setup(initial: Props) {
  const reprice = mock((_proposal: CreativeProposal) => {});
  const view = renderHook(
    ({ proposal, eligible, live }: Props) =>
      useAutoReprice(proposal, eligible ? keyOf(proposal) : null, live, reprice),
    { initialProps: initial },
  );
  return { ...view, reprice };
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
}

describe('useAutoReprice', () => {
  afterEach(() => {
    cleanup();
    setVisibility('visible');
  });

  it('asks once for the expired saved revision and reports which one it asked for', () => {
    const proposal = expired(2);
    const { reprice, result, rerender } = setup({ proposal, eligible: true, live: false });
    expect(reprice.mock.calls).toEqual([[proposal]]);
    expect(result.current).toBe(keyOf(proposal));
    rerender({ proposal: { ...proposal }, eligible: true, live: false });
    expect(reprice).toHaveBeenCalledTimes(1);
  });

  it('never asks while the revision is not eligible (edits, open confirmation, busy)', () => {
    const { reprice, result } = setup({ proposal: expired(2), eligible: false, live: false });
    expect(reprice).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it('does not loop when the refresh comes back already expired, or fails', () => {
    const { reprice, rerender } = setup({ proposal: expired(2), eligible: true, live: false });
    rerender({ proposal: expired(3), eligible: true, live: false });
    rerender({ proposal: expired(4), eligible: true, live: false });
    expect(reprice).toHaveBeenCalledTimes(1);
  });

  it('asks again only after a live price was seen and then expired', () => {
    const { reprice, rerender } = setup({ proposal: expired(2), eligible: true, live: false });
    rerender({ proposal: proposalFixture({ revision: 3 }), eligible: false, live: true });
    const later = expired(3);
    rerender({ proposal: later, eligible: true, live: false });
    expect(reprice.mock.calls.map(([asked]) => asked.revision)).toEqual([2, 3]);
  });

  it('waits for a hidden tab to become visible', () => {
    setVisibility('hidden');
    const proposal = expired(2);
    const { reprice } = setup({ proposal, eligible: true, live: false });
    expect(reprice).not.toHaveBeenCalled();
    setVisibility('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(reprice.mock.calls).toEqual([[proposal]]);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(reprice).toHaveBeenCalledTimes(1);
  });

  it('stops waiting when the revision stops being eligible before the tab is shown', () => {
    setVisibility('hidden');
    const proposal = expired(2);
    const { reprice, rerender } = setup({ proposal, eligible: true, live: false });
    rerender({ proposal, eligible: false, live: false });
    setVisibility('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(reprice).not.toHaveBeenCalled();
  });
});
