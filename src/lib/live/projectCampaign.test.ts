// What may be said about a campaign plan and its ads, from the read alone.

import { describe, expect, it } from 'bun:test';
import type { LiveProjectCampaign } from '@continuum/contracts';
import { campaignIsMoving, campaignStateOf } from './projectCampaign';

const ad = (adId: string, state: 'paused' | 'on' | 'unverified') => ({
  adId,
  name: `Ad ${adId}`,
  adSetId: '20',
  state,
  reviewUrl: 'https://ads.example/1',
});
const plan = (patch: Partial<LiveProjectCampaign> = {}): LiveProjectCampaign => ({
  executionId: 'plan-1',
  status: 'done',
  waitingFor: null,
  ads: [ad('1', 'paused'), ad('2', 'paused')],
  turnOn: null,
  ...patch,
});
const asked = (status: string, waitingFor: 'admin' | null = null) => ({
  turnOn: { executionId: 'plan-2', status, waitingFor },
});

describe('campaignStateOf', () => {
  it('a finished plan gives each ad its own state and can be turned on', () => {
    const state = campaignStateOf(plan({ ads: [ad('1', 'on'), ad('2', 'paused'), ad('3', 'unverified')] }));
    expect(state.counts).toEqual({ paused: 1, on: 1, unverified: 1 });
    expect(state.canTurnOn).toBe(true);
  });

  it('a plan still running claims nothing about its ads', () => {
    const state = campaignStateOf(plan({ status: 'running', ads: [ad('1', 'on')] }));
    expect(state.ads[0]?.state).toBe('unverified');
    expect(state.canTurnOn).toBe(false);
  });

  it('a failed plan shows the ads it made with their state, and cannot turn them on', () => {
    const state = campaignStateOf(plan({ status: 'failed', ads: [ad('1', 'paused')] }));
    expect(state.phase).toBe('failed');
    expect(state.ads[0]?.state).toBe('paused');
    expect(state.canTurnOn).toBe(false);
  });

  it('waiting for an admin comes from waitingFor, not from the status', () => {
    expect(campaignStateOf(plan({ status: 'scheduled', waitingFor: 'admin' }))).toMatchObject({
      phase: 'admin',
      ads: [],
    });
    expect(campaignStateOf(plan({ status: 'scheduled' })).phase).toBe('scheduled');
    expect(campaignStateOf(plan({ status: 'pending_approval', ads: [] })).phase).toBe('approval');
  });

  it('a plan that could not be read, or is missing, claims no ads', () => {
    expect(campaignStateOf(plan({ status: 'unknown' }))).toMatchObject({ phase: 'unread', ads: [] });
    expect(campaignStateOf(null)).toMatchObject({ phase: 'unread', ads: [], executionId: null });
  });

  it('once asked for, turning on is offered again only after that plan was undone', () => {
    for (const status of ['scheduled', 'pending_approval', 'running', 'done', 'failed', 'unknown']) {
      const state = campaignStateOf(plan(asked(status)));
      expect(state.canTurnOn).toBe(false);
      expect(state.executionId).toBe('plan-2');
    }
    expect(campaignStateOf(plan(asked('scheduled', 'admin'))).turnOn).toBe('admin');
    expect(campaignStateOf(plan(asked('undone')))).toMatchObject({
      turnOn: null,
      canTurnOn: true,
      executionId: 'plan-1',
    });
  });
});

describe('campaignIsMoving', () => {
  it('only while one of the two plans runs', () => {
    expect(campaignIsMoving(plan({ status: 'running' }))).toBe(true);
    expect(campaignIsMoving(plan(asked('running')))).toBe(true);
    expect(campaignIsMoving(plan(asked('scheduled', 'admin')))).toBe(false);
    expect(campaignIsMoving(plan())).toBe(false);
    expect(campaignIsMoving(null)).toBe(false);
  });
});
