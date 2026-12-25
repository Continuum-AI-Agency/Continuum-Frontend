import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Next.js refuses connection()/cookies() inside after(): the request is over. This mock holds
// that rule, so anything the completion schedules with after() that still reads the request
// (the cookie-bound Supabase server client calls connection()) fails here as it does in prod.
let insideAfter = false;
const afterTasks: Array<() => Promise<void> | void> = [];
const requestOnly = (api: string) => () => {
  if (insideAfter) {
    throw new Error(`Route /[locale]/onboarding used \`${api}\` inside \`after()\``);
  }
  return Promise.resolve({ getAll: () => [], set: () => {} });
};

mock.module('server-only', () => ({}));
mock.module('next/server', () => ({
  after: (task: () => Promise<void> | void) => afterTasks.push(task),
  connection: requestOnly('connection()'),
}));
mock.module('next/headers', () => ({ cookies: requestOnly('cookies()') }));

mock.module('@/lib/auth/claims', () => ({
  getClaimsIdentity: () => Promise.resolve({ id: 'user-1' }),
}));
mock.module('@/lib/billing/brandAccess.server', () => ({
  readBrandAccess: () => Promise.resolve({ billingLive: false, products: [] }),
}));
mock.module('@/lib/onboarding/storage', () => ({
  applyOnboardingPatch: () => Promise.resolve({ connections: {} }),
}));
mock.module('@/lib/posthog-server', () => ({
  getPostHogClient: () => ({ capture: () => {}, shutdown: () => Promise.resolve() }),
}));

const logError = mock(() => {});
mock.module('@/lib/observability/logger', () => ({
  log: { error: logError, warn: () => {}, info: () => {}, debug: () => {} },
}));

const invoke = mock(() => Promise.resolve({ data: { status: 'ok' }, error: null }));
mock.module('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({ functions: { invoke } }),
}));

import { completeOnboarding } from '@/lib/onboarding/complete.server';

async function runAfterTasks() {
  insideAfter = true;
  try {
    for (const task of afterTasks.splice(0)) await task();
  } finally {
    insideAfter = false;
  }
}

describe('completeOnboarding brand warm', () => {
  beforeEach(() => {
    afterTasks.length = 0;
    logError.mockClear();
    invoke.mockClear();
  });

  it('warms the brand from after() without touching the finished request', async () => {
    await completeOnboarding('brand-1');
    expect(invoke).not.toHaveBeenCalled();

    await runAfterTasks();

    expect(invoke).toHaveBeenCalledWith('warm-brand-now', { body: { brandId: 'brand-1' } });
    expect(logError).not.toHaveBeenCalled();
  });

  it('logs a failed warm instead of failing onboarding', async () => {
    invoke.mockImplementationOnce(() =>
      Promise.resolve({ data: null, error: { message: 'boom' } } as never),
    );

    await completeOnboarding('brand-1');
    await runAfterTasks();

    expect(logError).toHaveBeenCalledWith(
      '[completeOnboardingAction] brand warm failed',
      expect.any(Error),
      { brandId: 'brand-1' },
    );
  });
});
