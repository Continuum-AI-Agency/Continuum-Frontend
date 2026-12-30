import { describe, expect, test } from 'bun:test';
import {
  emptyStarterSlots,
  isSameStarterDirection,
  onboardingStarterRefusalSchema,
  onboardingStarterRunSchema,
  retryableStarterCreatives,
  starterDirectionSchema,
  starterProgress,
  starterReferenceSchema,
  starterSlotSchema,
  startOnboardingStarterSchema,
} from './starter-kit';

describe('onboarding starter kit', () => {
  test('counts the three creatives, never Elements, and remains company funded', () => {
    const slots = emptyStarterSlots();
    slots.product.status = 'ready';
    slots.character.status = 'failed';
    slots.creative_product.status = 'ready';
    slots.creative_hybrid.status = 'failed';
    const run = onboardingStarterRunSchema.parse({
      id: crypto.randomUUID(),
      brandId: crypto.randomUUID(),
      status: 'running',
      slots,
      updatedAt: new Date().toISOString(),
      fundedBy: 'continuum',
    });
    expect(starterProgress(run)).toEqual({ ready: 1, failed: 1, total: 3, active: true });
    expect(onboardingStarterRunSchema.safeParse({ ...run, fundedBy: 'user' }).success).toBe(false);
    expect(starterSlotSchema.safeParse({ ...slots.product, attempts: 3 }).success).toBe(false);
  });

  test('only a failed creative with a try or an approved image left can be retried', () => {
    const slots = emptyStarterSlots();
    slots.style = { ...slots.style, status: 'failed', attempts: 1 };
    slots.creative_product = { ...slots.creative_product, status: 'failed', attempts: 1 };
    slots.creative_brand_awareness = {
      ...slots.creative_brand_awareness,
      status: 'failed',
      attempts: 2,
    };
    slots.creative_hybrid = {
      ...slots.creative_hybrid,
      status: 'failed',
      attempts: 2,
      quality: { sha256: 'a'.repeat(64), score: 0.9, reason: 'Accepted' },
    };
    expect(retryableStarterCreatives({ slots })).toEqual(['creative_product', 'creative_hybrid']);
  });

  test('an interrupted paid request cannot buy a second image on manual retry', () => {
    const slots = emptyStarterSlots();
    const slot = slots.creative_product;
    slot.status = 'failed';
    slot.attempts = 1;
    slot.errorCode = 'timeout';
    expect(retryableStarterCreatives({ slots })).toEqual(['creative_product']);
    slot.providerReservations.image = 1;
    expect(retryableStarterCreatives({ slots })).toEqual([]);
    slot.quality = { sha256: 'a', score: 1, reason: 'ok' };
    expect(retryableStarterCreatives({ slots })).toEqual(['creative_product']);
  });

  test('a refusal needs a known code and a sentence for the person', () => {
    const refusal = { error: 'Already used.', code: 'sponsorship_used' };
    expect(onboardingStarterRefusalSchema.parse(refusal)).toEqual(refusal);
    expect(onboardingStarterRefusalSchema.safeParse({ ...refusal, code: 'other' }).success).toBe(
      false,
    );
    expect(onboardingStarterRefusalSchema.safeParse({ ...refusal, error: '' }).success).toBe(false);
  });

  test('a stored slot without an error code still parses, and a failed one carries its code', () => {
    const { errorCode: _code, errorReason: _reason, ...legacy } = emptyStarterSlots().character;
    expect(starterSlotSchema.parse({ ...legacy, status: 'failed' })).toMatchObject({
      errorCode: null,
      errorReason: null,
    });
    const failed = starterSlotSchema.parse({
      ...legacy,
      status: 'failed',
      errorCode: 'credits_exhausted',
      errorReason: 'billing:credits_exhausted',
    });
    expect(failed.errorCode).toBe('credits_exhausted');
    expect(starterSlotSchema.safeParse({ ...failed, errorCode: 'provider_said_x' }).success).toBe(
      false,
    );
  });
});

describe('choosing photos', () => {
  const start = (extra: Record<string, unknown>) =>
    startOnboardingStarterSchema.safeParse({ brandId: crypto.randomUUID(), ...extra }).success;
  const chosen = { kind: 'references', referenceIds: ['instagram:1', 'library:a:b'] };

  test('a choice names the revision it was made from; a skip need not', () => {
    expect(start({ direction: chosen, directionRevision: 'r1' })).toBe(true);
    expect(start({ direction: chosen })).toBe(false);
    expect(start({ direction: { kind: 'style', style: 'people' } })).toBe(false);
    expect(start({ direction: { kind: 'skipped' } })).toBe(true);
    expect(start({ direction: { kind: 'skipped' }, directionRevision: 'r1' })).toBe(true);
    expect(start({ directionRevision: 'r1' })).toBe(false);
    expect(start({ direction: { kind: 'skipped' }, prepareOnly: true })).toBe(false);
  });

  test('a business confirmation is a UUID and comes with a direction', () => {
    const onboardingChoiceId = crypto.randomUUID();
    expect(start({ direction: { kind: 'skipped' }, onboardingChoiceId })).toBe(true);
    expect(start({ direction: { kind: 'skipped' }, onboardingChoiceId: 'trail' })).toBe(false);
    expect(start({ onboardingChoiceId })).toBe(false);
    expect(start({ onboardingChoiceId, prepareOnly: true })).toBe(false);
  });

  test('older callers still start without a direction', () => {
    expect(start({})).toBe(true);
    expect(start({ inspiration: null })).toBe(true);
    expect(start({ prepareOnly: true })).toBe(true);
  });

  test('an id is never a URL, is picked once, and at most four are', () => {
    const ids = (referenceIds: string[]) =>
      starterDirectionSchema.safeParse({ kind: 'references', referenceIds }).success;
    expect(ids(['https://example.com/a.jpg'])).toBe(false);
    expect(ids(['library:../other'])).toBe(false);
    expect(ids([])).toBe(false);
    expect(ids(['instagram:1', 'instagram:1'])).toBe(false);
    expect(ids(['1', '2', '3', '4'].map((id) => `instagram:${id}`))).toBe(true);
    expect(ids(['1', '2', '3', '4', '5'].map((id) => `instagram:${id}`))).toBe(false);
  });

  test('a source is only ever a web address, since it becomes a link', () => {
    const photo = (sourceUrl: string) =>
      starterReferenceSchema.safeParse({
        id: 'website:a',
        source: 'website',
        imageUrl: 'https://storage.example/a.jpg',
        sourceUrl,
        title: null,
        publishedAt: null,
      }).success;
    expect(photo('https://example.com/a')).toBe(true);
    expect(photo('javascript:alert(1)')).toBe(false);
    expect(photo('data:text/html,x')).toBe(false);
  });

  test('the same photos in another order are the same decision', () => {
    const pick = (...referenceIds: string[]) => ({ kind: 'references' as const, referenceIds });
    expect(
      isSameStarterDirection(pick('website:a', 'website:b'), pick('website:b', 'website:a')),
    ).toBe(true);
    expect(isSameStarterDirection(pick('website:a'), pick('website:b'))).toBe(false);
    expect(isSameStarterDirection(pick('website:a'), { kind: 'skipped' })).toBe(false);
    expect(
      isSameStarterDirection(
        { kind: 'style', style: 'people' },
        { kind: 'style', style: 'graphic' },
      ),
    ).toBe(false);
  });

  test('a run made without a direction carries none of the new keys', () => {
    const run = onboardingStarterRunSchema.parse({
      id: crypto.randomUUID(),
      brandId: crypto.randomUUID(),
      status: 'completed',
      slots: emptyStarterSlots(),
      updatedAt: new Date().toISOString(),
      fundedBy: 'continuum',
    });
    expect(Object.keys(run)).not.toContain('direction');
    expect(Object.keys(run)).not.toContain('onboardingChoiceId');
    expect(Object.keys(run)).not.toContain('favorite');
    expect(Object.keys(run.slots.creative_product)).not.toContain('caption');
  });
});
