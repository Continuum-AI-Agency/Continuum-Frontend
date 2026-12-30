// A yes and the chosen photos, saved with the draft: what keeps them, what ends them, and whose
// posts a run holds. The storage half runs the real load, save and reset over an in-memory table.

import { expect, mock, test } from 'bun:test';
import type { OnboardingIntake } from '@continuum/contracts';
import {
  businessKey,
  confirmedBusiness,
  createDefaultOnboardingState,
  mergeOnboardingState,
  normalizeOnboardingState,
  type OnboardingState,
  ownsPosts,
  repairOnboardingState,
} from '../state';

const FIRST = '00000000-0000-4000-8000-000000000001';
const SECOND = '00000000-0000-4000-8000-000000000002';
const photos = { kind: 'references' as const, referenceIds: ['library:cup', 'library:beans'] };
const website: OnboardingIntake = {
  kind: 'website',
  brand_name: 'Luna',
  url: 'https://luna.mx/',
  description: null,
};

const draft = (intake: OnboardingIntake | null = website): OnboardingState => ({
  ...createDefaultOnboardingState(),
  intake,
});
const sayYes = (state: OnboardingState, choiceId = FIRST) =>
  mergeOnboardingState(state, { confirmBusiness: { choiceId, business: businessKey(state) } });
const pick = (state: OnboardingState, choiceId = FIRST) =>
  mergeOnboardingState(state, { chooseDirection: { choiceId, direction: photos } });
const chosen = (intake?: OnboardingIntake) => pick(sayYes(draft(intake)));
const reload = (state: OnboardingState) =>
  normalizeOnboardingState(JSON.parse(JSON.stringify(state)));

test('a yes and the picked photos survive saving, loading and unrelated edits', () => {
  const edited = mergeOnboardingState(reload(chosen()), {
    step: 5,
    brand: { name: 'Café Luna', overview: 'Roasts coffee.' },
  });
  expect(confirmedBusiness(reload(edited))).toEqual({ id: FIRST, direction: photos });
});

test('a second yes, here or on another device, keeps the first one and the photos', () => {
  expect(confirmedBusiness(sayYes(chosen(), SECOND))).toEqual({ id: FIRST, direction: photos });
});

test('more about the same business asks again but keeps the id, the photos and the posts', () => {
  for (const intake of [
    { ...website, reference_url: 'https://www.instagram.com/luna/' },
    { ...website, url: 'https://new.mx/', reference_url: website.url ?? undefined },
  ]) {
    const more = mergeOnboardingState(chosen(), { intake });
    expect(confirmedBusiness(more)).toBeNull();
    expect(ownsPosts(more, { onboardingChoiceId: FIRST })).toBe(true);
    expect(confirmedBusiness(sayYes(more, SECOND))).toEqual({ id: FIRST, direction: photos });
  }
});

test('another business ends the yes, the photos and the claim to the posts', () => {
  const words = {
    kind: 'description' as const,
    brand_name: 'Luna',
    url: null,
    description: 'Luna',
  };
  const switches: Array<[OnboardingIntake, OnboardingIntake]> = [
    [website, { ...website, url: 'https://sol.mx/' }],
    [website, { ...words, description: 'A bakery.' }],
    [words, { ...words, description: 'A bakery.' }],
    // One of several businesses with that name was picked.
    [words, { ...words, kind: 'website', brand_name: 'Luna Bar', url: 'https://lunabar.mx/' }],
  ];
  for (const [before, after] of switches) {
    const other = mergeOnboardingState(chosen(before), { intake: after });
    expect(other.onboardingChoiceId).toBeNull();
    expect(other.onboardingChoice).toBeNull();
    for (const run of [{}, { onboardingChoiceId: FIRST }]) {
      expect(ownsPosts(other, run)).toBe(false);
      expect(ownsPosts(sayYes(other, SECOND), run)).toBe(false);
    }
    expect(ownsPosts(sayYes(other, SECOND), { onboardingChoiceId: SECOND })).toBe(true);
  }
});

test('coming back to a business is a new yes', () => {
  const away = mergeOnboardingState(chosen(), { intake: { ...website, url: 'https://sol.mx/' } });
  const back = mergeOnboardingState(away, { intake: website });
  expect(confirmedBusiness(back)).toBeNull();
  expect(confirmedBusiness(sayYes(back, SECOND))).toEqual({ id: SECOND, direction: null });
});

test('a late save from an older tab changes nothing', () => {
  const other = mergeOnboardingState(chosen(), { intake: { ...website, url: 'https://sol.mx/' } });
  const lateYes = mergeOnboardingState(other, {
    confirmBusiness: { choiceId: SECOND, business: businessKey(draft()) },
  });
  expect(lateYes.onboardingChoiceId).toBeNull();
  expect(pick(sayYes(other, SECOND)).onboardingChoice?.direction).toBeNull();
});

test('a draft from before the yes was saved still shows its posts, also after a quick yes', () => {
  expect(ownsPosts(draft(), {})).toBe(true);
  expect(ownsPosts(reload(sayYes(draft())), {})).toBe(true);
  expect(ownsPosts(sayYes(draft()), { onboardingChoiceId: FIRST })).toBe(true);
  expect(ownsPosts(sayYes(draft()), { onboardingChoiceId: SECOND })).toBe(false);
  const switched = mergeOnboardingState(draft(), {
    intake: { ...website, url: 'https://sol.mx/' },
  });
  expect(ownsPosts(switched, {})).toBe(false);
});

test('an unreadable choice asks again and never costs the rest of the draft', () => {
  const state = { ...chosen(), step: 5 };
  const broken = { ...state, onboardingChoiceId: 'nope', onboardingChoice: { direction: 1 } };
  const loaded = repairOnboardingState(broken);
  expect(loaded.repaired).toBe(false);
  expect(loaded.state).toMatchObject({ onboardingChoiceId: null, onboardingChoice: null, step: 5 });
  // A draft repaired for another reason keeps it.
  const repaired = repairOnboardingState({ ...state, step: 'x' });
  expect(repaired.repaired).toBe(true);
  expect(confirmedBusiness(repaired.state)).toEqual({ id: FIRST, direction: photos });
});

type Row = {
  user_id: string;
  brand_id: string;
  state: unknown;
  is_active: boolean;
  updated_at: string;
};
const BRAND = '00000000-0000-4000-8000-0000000000b2';
const row: Row = {
  user_id: 'user-1',
  brand_id: BRAND,
  state: draft(),
  is_active: true,
  updated_at: '2026-12-29T00:00:00.000Z',
};
const touched = new Set<string>();

/** One draft row and one brand row: all that loading, saving and starting over read. */
class Query implements PromiseLike<{ data: unknown; error: null }> {
  private write: Partial<Row> | null = null;
  private filters: Array<[string, unknown]> = [];
  constructor(private readonly table: string) {}
  select() {
    return this;
  }
  order() {
    return this;
  }
  neq() {
    return this;
  }
  in() {
    return this;
  }
  delete() {
    touched.add(`delete ${this.table}`);
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push([column, value]);
    return this;
  }
  update(values: Partial<Row>) {
    this.write = values;
    return this;
  }
  upsert(values: Partial<Row> | Array<Partial<Row>>) {
    this.write = Array.isArray(values) ? (values[0] ?? null) : values;
    return this;
  }
  insert() {
    return this;
  }
  async maybeSingle() {
    const { data } = await this;
    return { data: data[0] ?? null, error: null };
  }
  // biome-ignore lint/suspicious/noThenProperty: PostgREST builders are awaited directly.
  then<A = { data: Record<string, unknown>[]; error: null }, B = never>(
    onFulfilled?:
      | ((value: { data: Record<string, unknown>[]; error: null }) => A | PromiseLike<A>)
      | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve({ data: this.run(), error: null }).then(onFulfilled, onRejected);
  }
  private run(): Record<string, unknown>[] {
    touched.add(this.table);
    if (this.table === 'brand_profiles')
      return [{ id: BRAND, brand_name: 'Luna', created_by: 'user-1', email_report_opt_in: true }];
    if (this.table !== 'user_onboarding_states') return [];
    const found = this.filters.every(([column, value]) => row[column as keyof Row] === value);
    if (!found) return [];
    // As the database does: what is stored is JSON.
    if (this.write) Object.assign(row, JSON.parse(JSON.stringify(this.write)));
    return [{ ...row }];
  }
}

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getClaims: async () => ({
        data: { claims: { sub: 'user-1', email: 'owner@example.com', user_metadata: {} } },
        error: null,
      }),
      updateUser: async () => ({ data: { user: null }, error: null }),
    },
    schema: () => ({ from: (table: string) => new Query(table) }),
  }),
}));

test('another device loads the saved yes; starting over ends it and leaves the posts alone', async () => {
  const { applyOnboardingPatch, fetchOnboardingState, resetOnboardingState } = await import(
    '../storage'
  );
  const business = businessKey(await fetchOnboardingState(BRAND));
  await applyOnboardingPatch(BRAND, { confirmBusiness: { choiceId: FIRST, business } });
  await applyOnboardingPatch(BRAND, { chooseDirection: { choiceId: FIRST, direction: photos } });
  expect(row.state).toMatchObject({ onboardingChoiceId: FIRST });
  expect(confirmedBusiness(await fetchOnboardingState(BRAND))).toEqual({
    id: FIRST,
    direction: photos,
  });

  await resetOnboardingState(BRAND);
  // Null in the row itself: left out would read as a draft from before, which shows any posts.
  expect(row.state).toMatchObject({ onboardingChoiceId: null, onboardingChoice: null });
  const after = await fetchOnboardingState(BRAND);
  expect(ownsPosts(after, {})).toBe(false);
  expect(ownsPosts(after, { onboardingChoiceId: FIRST })).toBe(false);
  // A tab that still shows the old yes cannot bring it back.
  await applyOnboardingPatch(BRAND, { chooseDirection: { choiceId: FIRST, direction: photos } });
  expect(await fetchOnboardingState(BRAND)).toMatchObject({ onboardingChoiceId: null });
  expect([...touched].some((name) => name.includes('onboarding_creative_runs'))).toBe(false);
});
