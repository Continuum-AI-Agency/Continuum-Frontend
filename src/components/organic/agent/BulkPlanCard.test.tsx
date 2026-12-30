import { afterEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { BulkPlanCard } from './BulkPlanCard';
import type { BulkContentPlan } from './types';

afterEach(cleanup);

const plan = {
  planId: 'plan-1',
  title: 'Week one',
  strategyBrief: { summary: 'Launch', pillars: [], mix: [], platformSplit: [] },
  schedule: { horizonWeeks: 1, postsPerDayPerPlatform: 1 },
  placements: [],
} as unknown as BulkContentPlan;

const mount = (approve: () => Promise<boolean>) => {
  const view = render(
    <BulkPlanCard plan={plan} onApproveAction={approve} onRejectAction={() => {}} />,
  );
  return view.getByTestId('bulk-plan-approve') as HTMLButtonElement;
};

describe('BulkPlanCard decision', () => {
  it('stays decided once the plan is approved', async () => {
    const approve = mock(async () => true);
    const button = mount(approve);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(button.disabled).toBe(true);
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('can be approved again after the server refused it', async () => {
    const approve = mock(async () => false);
    const button = mount(approve);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(button.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(approve).toHaveBeenCalledTimes(2);
  });
});
