import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { act, cleanup, screen } from '@testing-library/react';
import * as React from 'react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { renderHook } from '@/i18n/__tests__/render';
import { patchUnlessUserSupplied } from './attachWinsGuard';
import { useGenerateDraftMedia } from './useGenerateDraftMedia';

// happy-dom does not expose SyntaxError on its window object, which crashes
// @testing-library/dom's querySelectorAll internals.
(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;
Object.assign(globalThis, {
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
});

// No mock.module: it is process-wide in bun. Stubbing fetch exercises the real request.
const originalFetch = globalThis.fetch;
type FetchCall = { url: string; method: string | undefined; body: Record<string, unknown> };
let calls: FetchCall[] = [];
let respond: () => Response;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const draft = (over: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft =>
  ({
    id: 'fe-1',
    backendDraftId: 'be-1',
    title: 'Launch day',
    summary: '',
    timeLabel: '9:00 AM',
    dateLabel: 'Mon, Dec 21',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Post',
    objective: '',
    captionPreview: '',
    tags: [],
    mediaCount: 0,
    mediaSuggestion: { mediaStatus: 'pending' },
    ...over,
  }) as OrganicCalendarDraft;

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(ToastProvider, null, children);

const renderMedia = () => renderHook(() => useGenerateDraftMedia(), { wrapper }).result;

beforeEach(() => {
  calls = [];
  respond = () => json({ jobs: [{ draftId: 'be-1', jobId: 'job-1' }] });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method,
      body: JSON.parse(String(init?.body ?? '{}')),
    });
    return respond();
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  cleanup();
});

describe('useGenerateDraftMedia — no hidden generation', () => {
  it('exposes no realize or reel-generation entry point', () => {
    const result = renderMedia();
    expect(Object.keys(result.current).sort()).toEqual(['stitchDraftReel', 'stitchingDraftIds']);
  });
});

describe('useGenerateDraftMedia — stitchDraftReel', () => {
  it('opens the shared render inbox and makes no request', async () => {
    let opened = 0;
    const onOpen = () => {
      opened += 1;
    };
    window.addEventListener('continuum:client-render:open-inbox', onOpen);
    const result = renderMedia();

    await act(async () => {
      await result.current.stitchDraftReel('brand-1', {
        feId: 'fe-1',
        backendDraftId: 'be-1',
        durationSec: 12,
      });
    });
    window.removeEventListener('continuum:client-render:open-inbox', onOpen);

    expect(opened).toBe(1);
    expect(calls).toHaveLength(0);
    expect(await screen.findByText('Reel ready to render')).toBeTruthy();
  });
});

describe('useGenerateDraftMedia — attach-wins guard (patchUnlessUserSupplied)', () => {
  const withStatus = (
    mediaStatus: NonNullable<OrganicCalendarDraft['mediaSuggestion']>['mediaStatus'],
  ) => draft({ mediaSuggestion: { mediaStatus, assetUrl: 'mine.jpg' } });

  const applyTo = (target: OrganicCalendarDraft): OrganicCalendarDraft => {
    let captured = target;
    patchUnlessUserSupplied(
      (_id, fn) => {
        captured = fn(target);
      },
      target.id,
      (d) => ({ ...d, status: 'streaming' }),
    );
    return captured;
  };

  it('applies the optimistic patch while the draft still waits for media', () => {
    expect(applyTo(withStatus('pending')).status).toBe('streaming');
  });

  it("preserves the user's creative when they attached their own mid-flight", () => {
    const result = applyTo(withStatus('user_supplied'));
    expect(result.status).toBe('draft');
    expect(result.mediaSuggestion?.assetUrl).toBe('mine.jpg');
  });
});
