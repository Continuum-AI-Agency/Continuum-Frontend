import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Live's Language no longer keeps a choice of its own: it saves the account's, the one source
// the app and Live both read, and clears the old Live cookie.

const state = {
  saved: [] as Array<{ locale: unknown; scope: unknown }>,
  result: { success: true } as { success: true } | { success: false; error: string },
  set: [] as string[],
  deleted: [] as string[],
};

mock.module('next/headers', () => ({
  cookies: async () => ({
    set: (name: string) => state.set.push(name),
    delete: (name: string) => state.deleted.push(name),
  }),
}));
mock.module('@/i18n/actions', () => ({
  setUiLocaleAction: async (locale: unknown, scope: unknown) => {
    state.saved.push({ locale, scope });
    return state.result;
  },
}));

const { setLiveLocaleAction } = await import('./liveLocale.actions');

beforeEach(() => {
  state.saved = [];
  state.result = { success: true };
  state.set = [];
  state.deleted = [];
});

describe('Live language choice', () => {
  it('saves the account language and clears the old Live cookie', async () => {
    expect(await setLiveLocaleAction('es')).toEqual({ success: true });
    expect(state.saved).toEqual([{ locale: 'es', scope: 'account' }]);
    expect(state.set).toEqual([]);
    expect(state.deleted).toEqual(['LIVE_LOCALE']);
  });

  it('leaves everything as it was when the account cannot be saved', async () => {
    state.result = { success: false, error: 'Could not save language' };
    expect(await setLiveLocaleAction('en')).toEqual({
      success: false,
      error: 'Could not save language',
    });
    expect(state.set).toEqual([]);
    expect(state.deleted).toEqual([]);
  });

  it('refuses a language Live does not write', async () => {
    expect((await setLiveLocaleAction('pt-BR')).success).toBe(false);
    expect(state.saved).toEqual([]);
  });
});
