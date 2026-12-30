import { expect, test } from 'bun:test';
import { businessKey, createDefaultOnboardingState } from '@/lib/onboarding/state';
import { patienceFor, postsOutcome } from './postsOutcome';

const posts = { total: 3, loaded: 0, loading: 0, active: false, stalled: false };

test('posts can be reviewed only when all of them are on screen', () => {
  expect(postsOutcome({ ...posts, loaded: 3 })).toBe('reviewable');
  expect(postsOutcome({ ...posts, loaded: 2, loading: 1 })).toBe('making');
  expect(postsOutcome({ ...posts, loaded: 2, active: true })).toBe('making');
});

test('a run that ended short, or stopped moving, is never waited for without end', () => {
  expect(postsOutcome({ ...posts, loaded: 2 })).toBe('incomplete');
  expect(postsOutcome({ ...posts, active: true, stalled: true })).toBe('slow');
  expect(postsOutcome({ ...posts, loaded: 2, loading: 1, stalled: true })).toBe('slow');
  expect(postsOutcome({ ...posts, loaded: 3, stalled: true })).toBe('reviewable');
});

test('time a run spent standing still before this visit counts, and a wrong clock never adds any', () => {
  const now = Date.parse('2026-12-29T12:00:00Z');
  const active = (updatedAt: string) => patienceFor({ active: true, updatedAt }, now);
  const fresh = active('2026-12-29T12:00:00Z');
  expect(fresh).toBe(60_000);
  expect(active('2026-12-29T11:59:40Z')).toBe(fresh - 20_000);
  expect(active('2026-12-29T09:00:00Z')).toBe(0);
  expect(active('2026-12-29T13:00:00Z')).toBe(fresh);
  expect(active('unknown')).toBe(fresh);
  expect(patienceFor({ active: false, updatedAt: '2026-12-29T09:00:00Z' }, now)).toBeGreaterThan(0);
});

test('another link is another business; files and a corrected name are not', () => {
  const state = createDefaultOnboardingState();
  const intake = {
    kind: 'website' as const,
    brand_name: 'Luna',
    url: 'https://luna.mx/',
    description: null,
  };
  const key = businessKey({ ...state, intake });
  expect(businessKey({ ...state, intake: { ...intake, brand_name: 'Café Luna' } })).toBe(key);
  expect(businessKey({ ...state, intake: { ...intake, url: 'https://sol.mx/' } })).not.toBe(key);
});
