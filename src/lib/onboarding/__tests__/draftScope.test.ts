// A routine edit touches one brand's draft of one user, and never writes an old copy over a
// newer one. These drive the real storage path over an in-memory table of drafts.

import { describe, expect, it, mock } from 'bun:test';
import { createDefaultOnboardingState, type OnboardingState } from '../state';

const activeClient: { current: unknown } = { current: null };
mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => activeClient.current,
}));
const { applyOnboardingPatch } = await import('../storage');

const ME = 'user-1';
type Row = {
  user_id: string;
  brand_id: string;
  state: OnboardingState;
  is_active: boolean;
  updated_at: string;
};
type Read = { table: string; op: string; filters: Record<string, unknown> };

const row = (user: string, brand: string, over: Partial<Row> = {}): Row => ({
  user_id: user,
  brand_id: brand,
  state: createDefaultOnboardingState({ id: user, email: null, role: 'owner' }),
  is_active: true,
  updated_at: '2026-12-29T06:00:00.000001+00:00',
  ...over,
});

/** `beforeSave` runs just before a draft update is applied: where another tab gets in. */
function useDrafts(rows: Row[], beforeSave: () => void = () => {}) {
  const log: Read[] = [];
  const brandRow = {
    id: 'brand-a',
    brand_name: "user-1's Brand",
    logo_path: null,
    completed_at: null,
    created_by: 'somebody-else',
    email_report_opt_in: true,
  };

  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    let op = 'select';
    let values: Partial<Row> = {};
    const apply = () => {
      log.push({ table, op, filters });
      if (table === 'brand_profiles') return [brandRow];
      if (table !== 'user_onboarding_states') return [];
      if (op === 'update' && 'updated_at' in filters) beforeSave();
      const found = rows.filter((r) =>
        Object.entries(filters).every(([column, value]) => r[column as keyof Row] === value),
      );
      if (op === 'update') for (const r of found) Object.assign(r, values);
      return structuredClone(found);
    };
    const query = {
      select: () => query,
      order: () => query,
      eq: (column: string, value: unknown) => {
        filters[column] = value;
        return query;
      },
      update: (next: Partial<Row>) => {
        op = 'update';
        values = next;
        return query;
      },
      maybeSingle: async () => ({ data: apply()[0] ?? null, error: null }),
      // biome-ignore lint/suspicious/noThenProperty: PostgREST builders are awaited directly.
      then: (done: (value: { data: unknown; error: null }) => unknown) =>
        Promise.resolve({ data: apply(), error: null }).then(done),
    };
    return query;
  };
  activeClient.current = {
    auth: {
      getClaims: async () => ({
        data: { claims: { sub: ME, email: 'user-1@example.com', user_metadata: {} } },
        error: null,
      }),
    },
    schema: () => ({ from }),
  };
  return log;
}

describe('saving a draft', () => {
  it('reads and writes only the caller’s draft of that brand', async () => {
    const mine = row(ME, 'brand-a');
    const theirs = row('user-2', 'brand-a');
    const other = row(ME, 'brand-b', { is_active: false });
    const log = useDrafts([mine, theirs, other]);

    const saved = await applyOnboardingPatch('brand-a', { step: 3 });

    expect(saved.step).toBe(3);
    expect([mine.state.step, theirs.state.step, other.state.step]).toEqual([3, 0, 0]);
    const drafts = log.filter((entry) => entry.table === 'user_onboarding_states');
    expect(drafts.map((entry) => entry.op)).toEqual(['select', 'update']);
    for (const { filters } of drafts) {
      expect(filters).toMatchObject({ user_id: ME, brand_id: 'brand-a' });
    }
  });

  it('reapplies the change when another tab saved first, keeping both edits', async () => {
    const mine = row(ME, 'brand-a');
    let raced = false;
    useDrafts([mine], () => {
      if (raced) return;
      raced = true;
      mine.state = {
        ...mine.state,
        brand: { ...mine.state.brand, overview: 'Typed in the other tab' },
        correctedFields: ['overview'],
      };
      mine.updated_at = '2026-12-29T06:00:01.000Z';
    });

    await applyOnboardingPatch('brand-a', {
      origin: 'analysis',
      brand: { overview: 'From a late analysis', tagline: 'Go solar' },
    });

    expect(mine.state.brand.overview).toBe('Typed in the other tab');
    expect(mine.state.brand.tagline).toBe('Go solar');
  });

  it('says so when the draft never stops changing, and saves nothing', async () => {
    const mine = row(ME, 'brand-a');
    let n = 0;
    useDrafts([mine], () => {
      n += 1;
      mine.updated_at = `2026-12-29T06:01:0${n}.000Z`;
    });
    await expect(applyOnboardingPatch('brand-a', { step: 3 })).rejects.toThrow(
      'being changed somewhere else',
    );
    expect(mine.state.step).toBe(0);
  });
});
