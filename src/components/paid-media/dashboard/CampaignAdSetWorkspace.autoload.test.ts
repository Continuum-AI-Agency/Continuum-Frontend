import { describe, expect, it } from 'bun:test';
import { shouldAutoLoadAdSets } from './CampaignAdSetWorkspace';

describe('shouldAutoLoadAdSets', () => {
  it('loads a campaign that has never been read', () => {
    expect(shouldAutoLoadAdSets(undefined)).toBe(true);
    expect(shouldAutoLoadAdSets({ status: 'idle' })).toBe(true);
  });

  it('leaves a read in flight or already answered alone', () => {
    expect(shouldAutoLoadAdSets({ status: 'loading' })).toBe(false);
    expect(shouldAutoLoadAdSets({ status: 'success' })).toBe(false);
  });

  it('never retries a failed read on its own: the error waits for Retry', () => {
    expect(shouldAutoLoadAdSets({ status: 'error' })).toBe(false);
  });
});
