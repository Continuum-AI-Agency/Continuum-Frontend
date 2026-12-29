import { beforeEach, describe, expect, it, mock } from 'bun:test';

const switchActiveBrandActionMock = mock(async (_brandId: string) => {});

mock.module('@/app/[locale]/(post-auth)/settings/actions', () => ({
  switchActiveBrandAction: switchActiveBrandActionMock,
}));

const { switchBrand } = await import('./switch-brand');

describe('switchBrand', () => {
  beforeEach(() => {
    switchActiveBrandActionMock.mockClear();
    switchActiveBrandActionMock.mockImplementation(async () => {});
  });

  it('returns false when targetBrandId is not provided', async () => {
    const result = await switchBrand({});

    expect(result).toBe(false);
    expect(switchActiveBrandActionMock).not.toHaveBeenCalled();
  });

  it('returns false when target matches the current active brand', async () => {
    const result = await switchBrand({
      targetBrandId: 'brand-a',
      activeBrandId: 'brand-a',
    });

    expect(result).toBe(false);
    expect(switchActiveBrandActionMock).not.toHaveBeenCalled();
  });

  it('calls switchActiveBrandAction with targetBrandId when brands differ', async () => {
    const result = await switchBrand({
      targetBrandId: 'brand-b',
      activeBrandId: 'brand-a',
    });

    expect(result).toBe(true);
    expect(switchActiveBrandActionMock).toHaveBeenCalledTimes(1);
    expect(switchActiveBrandActionMock).toHaveBeenCalledWith('brand-b');
  });

  it('propagates errors thrown by switchActiveBrandAction', async () => {
    switchActiveBrandActionMock.mockImplementation(async () => {
      throw new Error('DB write failed');
    });

    let caughtError: unknown;
    try {
      await switchBrand({
        targetBrandId: 'brand-b',
        activeBrandId: 'brand-a',
        });
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(Error);
    expect((caughtError as Error).message).toBe('DB write failed');
  });
});
