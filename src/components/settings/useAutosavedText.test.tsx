import { afterEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useAutosavedText } from './useAutosavedText';

afterEach(cleanup);

type Save = (next: string) => Promise<boolean>;

function setup(save: Save, stored = 'Acme') {
  const onEmpty = mock(() => {});
  const view = renderHook((props: { stored: string }) => useAutosavedText({ ...props, save, onEmpty }), {
    initialProps: { stored },
  });
  const type = (text: string) => act(() => view.result.current.setValue(text));
  const commit = () => act(async () => view.result.current.commit());
  return { ...view, type, commit, onEmpty };
}

/** A save the test settles by hand. */
function heldSave() {
  const settle: Array<(ok: boolean) => void> = [];
  const save = mock((_next: string) => new Promise<boolean>((resolve) => settle.push(resolve)));
  return { save, settle: (ok: boolean) => act(async () => settle.shift()?.(ok)) };
}

describe('useAutosavedText', () => {
  it('saves a real change once, though Enter submits and the field then blurs', async () => {
    const save = mock(async (_next: string) => true);
    const field = setup(save);
    await field.commit();
    expect(save).not.toHaveBeenCalled();

    field.type('  Acme Two ');
    await field.commit();
    await field.commit();
    expect(save.mock.calls).toEqual([['Acme Two']]);
    expect(field.result.current.value).toBe('Acme Two');
  });

  it('puts the stored value back when the save fails', async () => {
    const field = setup(async () => false);
    field.type('Nope');
    await field.commit();
    expect(field.result.current.value).toBe('Acme');
  });

  it('puts the stored value back, and says so, when the field is emptied', async () => {
    const save = mock(async (_next: string) => true);
    const field = setup(save);
    field.type('   ');
    await field.commit();
    expect(field.result.current.value).toBe('Acme');
    expect(field.onEmpty).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });

  it('keeps and then saves what is typed while an earlier save runs', async () => {
    const { save, settle } = heldSave();
    const field = setup(save);
    field.type('First');
    await field.commit();
    field.type('Second');
    await field.commit();
    expect(save.mock.calls).toEqual([['First']]);

    await settle(true);
    expect(field.result.current.value).toBe('Second');
    expect(save.mock.calls).toEqual([['First'], ['Second']]);

    await settle(false);
    expect(field.result.current.value).toBe('First');
  });

  it('takes a new stored value, but not over an edit in progress', () => {
    const field = setup(async () => true);
    field.rerender({ stored: 'Renamed elsewhere' });
    expect(field.result.current.value).toBe('Renamed elsewhere');
    field.type('Mine');
    field.rerender({ stored: 'Renamed again' });
    expect(field.result.current.value).toBe('Mine');
  });
});
