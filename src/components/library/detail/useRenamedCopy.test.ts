import { afterEach, describe, expect, it } from 'bun:test';
import type { MediaAsset } from '@continuum/contracts';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useRenamedCopy } from './useRenamedCopy';

const file = { id: 'asset-1', title: 'Hero shot', fileName: 'hero.jpg' } as MediaAsset;
const mine = { assetId: 'asset-1', title: 'Mine', fileName: 'Mine.jpg' };

afterEach(cleanup);

describe('useRenamedCopy', () => {
  const open = (asset: MediaAsset | null) =>
    renderHook(({ shown }) => useRenamedCopy(shown), { initialProps: { shown: asset } });

  it('shows the new name at once on the open asset', () => {
    const { result } = open(file);
    act(() => result.current[1](mine));
    expect(result.current[0]).toMatchObject({ title: 'Mine', fileName: 'Mine.jpg' });
  });

  it('shows the newer name when the asset is reopened from a fresh grid', () => {
    const { result, rerender } = open(file);
    act(() => result.current[1](mine));
    rerender({ shown: null });
    rerender({ shown: { ...file, title: 'Someone else' } });
    expect(result.current[0]?.title).toBe('Someone else');
  });

  it('ignores a save that answers after the asset was reopened', () => {
    const { result, rerender } = open(file);
    const saveFromBefore = result.current[1];
    rerender({ shown: { ...file, title: 'Someone else' } });
    act(() => saveFromBefore(mine));
    expect(result.current[0]?.title).toBe('Someone else');
  });
});
