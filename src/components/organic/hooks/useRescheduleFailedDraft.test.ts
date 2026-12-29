import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { act, cleanup } from '@testing-library/react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { renderHook } from '@/i18n/__tests__/render';
import { useCalendarStore } from '@/lib/organic/store';

const show = vi.fn();
const requestMock = vi.fn();
const cancelDraftGroup = vi.fn();
const persistDraftFields = vi.fn();
const approveAndSchedule = vi.fn();
const steps: string[] = [];

vi.mock('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));
vi.mock('@/lib/api/http', () => ({
  request: (...args: unknown[]) => requestMock(...args),
  http: { request: (...args: unknown[]) => requestMock(...args) },
}));
vi.mock('./useUnscheduleDraft', () => ({
  cancelDraftGroup: (...args: unknown[]) => cancelDraftGroup(...args),
}));
vi.mock('./useDraftFieldEditor', () => ({
  scheduleFieldPatch: (dayId: string, timeLabel: string) =>
    /\d/.test(timeLabel) ? { dayId, timeOfDay: '19:00' } : null,
  useDraftFieldPersistence: () => ({ persistDraftFields }),
}));
vi.mock('./useApproveScheduleDraft', () => ({
  useApproveScheduleDraft: () => ({ approveAndSchedule }),
}));

import { useRescheduleFailedDraft } from './useRescheduleFailedDraft';

const ROW = '00000000-0000-4000-8000-0000000000b1';
const failedCard = {
  id: 'card-tt',
  backendDraftId: ROW,
  title: 'Reto 15 min',
  summary: '',
  timeLabel: '7:00 PM',
  dateLabel: 'Tue, Dec 29',
  status: 'failed',
  platforms: ['tiktok'],
  format: 'Video',
  objective: 'engagement',
  captionPreview: 'Día 1',
  tags: [],
  mediaCount: 1,
  updatedAt: '2026-12-29T19:00:00.000Z',
  publishError: 'TikTok limits how many posts an account can make in 24 hours',
  publishErrorCode: 'rate_limited',
} as OrganicCalendarDraft;

const day = (id: string, slots: OrganicCalendarDraft[]) => ({
  id,
  label: id,
  dateLabel: id,
  suggestedTimes: [],
  slots,
});
const dayOf = (draftId: string) =>
  useCalendarStore.getState().days.find((item) => item.slots.some((slot) => slot.id === draftId))
    ?.id;

async function run(card: OrganicCalendarDraft = failedCard, time = '7:00 PM') {
  const { result } = renderHook(() => useRescheduleFailedDraft());
  let ok: boolean | undefined;
  await act(async () => {
    ok = await result.current.reschedule(card, '2026-12-31', time, 'Thu, Dec 31 · 7:00 PM');
  });
  return { ok, result };
}

describe('useRescheduleFailedDraft', () => {
  beforeEach(() => {
    for (const fn of [show, requestMock, cancelDraftGroup, persistDraftFields, approveAndSchedule])
      fn.mockReset();
    steps.length = 0;
    useCalendarStore.setState({
      days: [day('2026-12-29', [structuredClone(failedCard)]), day('2026-12-31', [])],
      calendarRefetchNonce: 0,
    });
    cancelDraftGroup.mockImplementation(async () => {
      steps.push('unschedule');
      return { complete: true, description: '' };
    });
    persistDraftFields.mockImplementation(async () => {
      steps.push('fields');
      return { ok: true, updatedAt: '2026-12-29T19:02:00.000Z' };
    });
    approveAndSchedule.mockImplementation(async () => {
      steps.push('approve');
      return true;
    });
    requestMock.mockImplementation(async () => {
      steps.push('read');
      return steps.includes('approve')
        ? { status: 'scheduled', updated_at: '2026-12-29T19:03:00.000Z' }
        : { status: 'draft', updated_at: '2026-12-29T19:01:00.000Z' };
    });
  });
  afterEach(() => cleanup());

  it('runs unschedule, new time, approve, and says «Reprogramada» only after reading it back', async () => {
    const { ok } = await run();
    expect(ok).toBe(true);
    expect(steps).toEqual(['unschedule', 'read', 'fields', 'approve', 'read']);
    // The field edit is guarded on the row as the unschedule left it.
    expect(persistDraftFields.mock.calls[0]).toEqual([
      { id: 'card-tt', backendDraftId: ROW, updatedAt: '2026-12-29T19:01:00.000Z' },
      { dayId: '2026-12-31', timeOfDay: '19:00' },
    ]);
    expect(requestMock.mock.calls[0][0]).toEqual({
      path: `/api/organic/calendar/drafts/${ROW}`,
    });
    expect(dayOf('card-tt')).toBe('2026-12-31');
    expect(approveAndSchedule.mock.calls[0][1]).toMatchObject({ silent: true });
    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toMatchObject({
      title: 'Rescheduled',
      description: 'Goes out Thu, Dec 31 · 7:00 PM.',
      variant: 'success',
    });
    expect(useCalendarStore.getState().calendarRefetchNonce).toBeGreaterThan(0);
  });

  it('skips the unschedule for a row that is not failed', async () => {
    const { ok } = await run({ ...failedCard, status: 'draft' });
    expect(ok).toBe(true);
    expect(cancelDraftGroup).not.toHaveBeenCalled();
  });

  it('stops where the unschedule stopped, and says why', async () => {
    cancelDraftGroup.mockResolvedValue({
      complete: false,
      description: 'TikTok is still sending.',
    });
    const { ok } = await run();
    expect(ok).toBe(false);
    expect(persistDraftFields).not.toHaveBeenCalled();
    expect(show.mock.calls[0][0]).toMatchObject({
      title: 'Not rescheduled',
      description: 'TikTok is still sending.',
      variant: 'error',
    });
  });

  it('stops when the new day and time are not saved, before approving', async () => {
    persistDraftFields.mockResolvedValue({ ok: false });
    const { ok } = await run();
    expect(ok).toBe(false);
    expect(approveAndSchedule).not.toHaveBeenCalled();
    expect(show.mock.calls[0][0].description).toBe(
      'We couldn’t save the new day and time. The post is a draft now.',
    );
  });

  it("passes the approval's own refusal on", async () => {
    approveAndSchedule.mockImplementation(
      async (_card: unknown, options: { onFailure: (message: string) => void }) => {
        options.onFailure('Instagram needs an image.');
        return false;
      },
    );
    const { ok } = await run();
    expect(ok).toBe(false);
    expect(show.mock.calls[0][0].description).toBe('Instagram needs an image.');
  });

  it('does not claim success when the row does not read back scheduled', async () => {
    requestMock.mockResolvedValue({ status: 'approved', updated_at: null });
    const { ok } = await run();
    expect(ok).toBe(false);
    expect(show.mock.calls[0][0]).toMatchObject({
      title: 'Not rescheduled',
      description: 'We couldn’t confirm it’s scheduled. Check the card.',
    });
  });

  it('refuses a time it cannot read, or a post never saved, without calling anything', async () => {
    expect((await run(failedCard, 'later')).ok).toBe(false);
    expect((await run({ ...failedCard, backendDraftId: undefined })).ok).toBe(false);
    expect(cancelDraftGroup).not.toHaveBeenCalled();
    expect(show.mock.calls[0][0].description).toBe('This post isn’t saved yet.');
  });
});
