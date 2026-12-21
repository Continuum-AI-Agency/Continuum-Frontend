import { describe, expect, it } from 'bun:test';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { AiStudioWorkflow } from '@/lib/schemas/aiStudio';
import { useSavedWorkflows } from './useSavedWorkflows';

const workflow = (id: string, updatedAt: string) =>
  ({ id, name: id, updatedAt }) as unknown as AiStudioWorkflow;

type Props = { brandProfileId: string | undefined; isOpen: boolean; tick: number };

function setup(load: (brand: string) => Promise<AiStudioWorkflow[]>, initial: Props) {
  // A fresh onError on every render stands in for next-intl's `t`, whose identity changes
  // whenever the provider re-renders.
  return renderHook(
    ({ brandProfileId, isOpen }: Props) =>
      useSavedWorkflows({
        brandProfileId,
        isOpen,
        load,
        onError: (err) => `failed: ${String(err)}`,
      }),
    { initialProps: initial },
  );
}

describe('useSavedWorkflows', () => {
  it('loads once on open and not again when callbacks change identity', async () => {
    const calls: string[] = [];
    const load = async (brand: string) => {
      calls.push(brand);
      return [workflow('a', '2026-12-01'), workflow('b', '2026-12-10')];
    };
    const hook = setup(load, { brandProfileId: 'brand-1', isOpen: true, tick: 0 });
    await waitFor(() => expect(hook.result.current.workflows).toHaveLength(2));
    for (let tick = 1; tick <= 5; tick++) {
      hook.rerender({ brandProfileId: 'brand-1', isOpen: true, tick });
    }
    await act(async () => {});
    expect(calls).toEqual(['brand-1']);
    expect(hook.result.current.workflows.map((w) => w.id)).toEqual(['b', 'a']);
    expect(hook.result.current.isLoading).toBe(false);
  });

  it('does not load while closed', async () => {
    const calls: string[] = [];
    setup(
      async (brand) => {
        calls.push(brand);
        return [];
      },
      { brandProfileId: 'brand-1', isOpen: false, tick: 0 },
    );
    await act(async () => {});
    expect(calls).toEqual([]);
  });

  it('keeps the rows on screen during a refresh', async () => {
    let release: (rows: AiStudioWorkflow[]) => void = () => {};
    let first = true;
    const load = (_brand: string) =>
      first
        ? ((first = false), Promise.resolve([workflow('a', '2026-12-01')]))
        : new Promise<AiStudioWorkflow[]>((resolve) => {
            release = resolve;
          });
    const hook = setup(load, { brandProfileId: 'brand-1', isOpen: true, tick: 0 });
    await waitFor(() => expect(hook.result.current.workflows).toHaveLength(1));
    let refreshing: Promise<void> = Promise.resolve();
    act(() => {
      refreshing = hook.result.current.refresh();
    });
    expect(hook.result.current.isLoading).toBe(false);
    expect(hook.result.current.workflows).toHaveLength(1);
    await act(async () => {
      release([workflow('a', '2026-12-01'), workflow('c', '2026-12-12')]);
      await refreshing;
    });
    expect(hook.result.current.workflows.map((w) => w.id)).toEqual(['c', 'a']);
  });

  it('drops a reply for a brand the panel has left', async () => {
    const pending = new Map<string, (rows: AiStudioWorkflow[]) => void>();
    const load = (brand: string) =>
      new Promise<AiStudioWorkflow[]>((resolve) => {
        pending.set(brand, resolve);
      });
    const hook = setup(load, { brandProfileId: 'brand-1', isOpen: true, tick: 0 });
    expect(hook.result.current.isLoading).toBe(true);
    hook.rerender({ brandProfileId: 'brand-2', isOpen: true, tick: 1 });
    await act(async () => {
      pending.get('brand-2')?.([workflow('two', '2026-12-02')]);
    });
    await act(async () => {
      pending.get('brand-1')?.([workflow('one', '2026-12-01')]);
    });
    expect(hook.result.current.workflows.map((w) => w.id)).toEqual(['two']);
  });

  it('reports a failed load through onError', async () => {
    const hook = setup(
      async () => {
        throw new Error('boom');
      },
      { brandProfileId: 'brand-1', isOpen: true, tick: 0 },
    );
    await waitFor(() => expect(hook.result.current.error).toBe('failed: Error: boom'));
    expect(hook.result.current.isLoading).toBe(false);
  });
});
