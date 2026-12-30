'use client';

// Reads other brands' public posts only when asked to, and stops when the customer leaves.

import {
  type InspirationPost,
  type OnboardingExampleFailure,
  type OnboardingInspirationsStreamFrame,
  onboardingExampleFailureSchema,
} from '@continuum/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { streamCompetitorExamples } from '@/lib/onboarding/inspirationsClient';

export type ExampleBrand = { name: string } & (
  | { status: 'loading' }
  | { status: 'ready'; posts: InspirationPost[] }
  | { status: 'failed'; reason: OnboardingExampleFailure }
);

export type CompetitorExamplesState = {
  phase: 'idle' | 'loading' | 'done' | 'failed';
  brands: ExampleBrand[];
};

const IDLE: CompetitorExamplesState = { phase: 'idle', brands: [] };

const withBrand = (brands: ExampleBrand[], next: ExampleBrand): ExampleBrand[] =>
  brands.some(({ name }) => name === next.name)
    ? brands.map((brand) => (brand.name === next.name ? next : brand))
    : [...brands, next];

export function applyExampleFrame(
  brands: ExampleBrand[],
  frame: OnboardingInspirationsStreamFrame,
): ExampleBrand[] {
  switch (frame.type) {
    case 'competitor_discovered':
      return withBrand(brands, { name: frame.data.competitorName, status: 'loading' });
    case 'competitor_done':
      return withBrand(brands, {
        name: frame.data.competitorName,
        status: 'ready',
        posts: frame.data.organicPosts,
      });
    case 'error': {
      // Without a name it is the whole list that failed, and the stream ends incomplete.
      if (!frame.data.competitorName) return brands;
      const reason = onboardingExampleFailureSchema.safeParse(frame.data.message);
      return withBrand(brands, {
        name: frame.data.competitorName,
        status: 'failed',
        reason: reason.success ? reason.data : 'unavailable',
      });
    }
    default:
      return brands;
  }
}

/** A brand nobody answered for has failed: it must not look like it is still being read. */
const settle = (brands: ExampleBrand[]): ExampleBrand[] =>
  brands.map((brand) =>
    brand.status === 'loading'
      ? { name: brand.name, status: 'failed', reason: 'unavailable' }
      : brand,
  );

export function useCompetitorExamples(brandId: string) {
  const [state, setState] = useState(IDLE);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setState({ phase: 'loading', brands: [] });
    const finish = (phase: 'done' | 'failed') => {
      if (!signal.aborted) setState(({ brands }) => ({ phase, brands: settle(brands) }));
    };
    try {
      await streamCompetitorExamples({
        brandId,
        signal,
        onFrame: (frame) => {
          if (signal.aborted) return;
          setState((current) => ({
            ...current,
            brands: applyExampleFrame(current.brands, frame),
          }));
        },
      });
      finish('done');
    } catch (error) {
      if (!signal.aborted) console.error('[onboarding] competitor examples failed', error);
      finish('failed');
    }
  }, [brandId]);

  /** Stops a read in progress; examples already read stay for the next time. */
  const stop = useCallback(() => {
    request.current?.abort();
    setState((current) => (current.phase === 'loading' ? IDLE : current));
  }, []);

  return { ...state, load, stop };
}
