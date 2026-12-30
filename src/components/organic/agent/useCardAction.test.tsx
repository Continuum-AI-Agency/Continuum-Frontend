import { describe, expect, it, mock } from 'bun:test';
import { act } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';
import { useCardAction } from './useCardAction';

const mount = () => renderHook(() => useCardAction()).result;

describe('useCardAction', () => {
  it('sends one step for a double click, before React has drawn the first', async () => {
    const card = mount();
    const { promise, resolve } = Promise.withResolvers<void>();
    const step = mock(() => promise);
    act(() => {
      card.current.run(step);
      card.current.run(step);
    });
    expect(step).toHaveBeenCalledTimes(1);
    expect(card.current).toMatchObject({ pending: true, accepted: false });
    await act(async () => resolve());
    expect(card.current).toMatchObject({ pending: false, accepted: true });
  });

  it('offers the step again after a refusal', async () => {
    const card = mount();
    const step = mock(async () => false);
    await act(async () => card.current.run(step));
    expect(card.current).toMatchObject({ pending: false, accepted: false });
    await act(async () => card.current.run(step));
    expect(step).toHaveBeenCalledTimes(2);
  });

  it('offers the step again when it throws on the way', async () => {
    const card = mount();
    await act(async () => card.current.run(() => Promise.reject(new Error('offline'))));
    expect(card.current).toMatchObject({ pending: false, accepted: false });
  });

  it('counts a step that answers nothing as handed over', () => {
    const card = mount();
    act(() => card.current.run(() => {}));
    expect(card.current).toMatchObject({ pending: false, accepted: true });
  });
});
