'use client';

import { onboardingSourceResponseSchema } from '@continuum/contracts';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { evidenceBrandPatch } from '@/lib/onboarding/brandEvidence';
import { resolveSafeBrandName } from '@/lib/onboarding/brandName';
import { internalizeLogo } from '@/lib/onboarding/internalizeLogo';
import { type ScrapeResult, scrapeSchema } from '@/lib/onboarding/scrape';
import type { OnboardingPatch } from '@/lib/onboarding/state';
import { type AgentPreviewBuckets, bucketsOf } from './agentPreview';
import { type JobKey, useBackgroundJobs } from './BackgroundJobsProvider';

function parseScrape(data: unknown): ScrapeResult | null {
  if (data == null) return null;
  const source = onboardingSourceResponseSchema.safeParse(data);
  if (source.success) return source.data.kind === 'web' ? source.data.scrape : null;
  const parsed = scrapeSchema.safeParse(data);
  return parsed.success ? (parsed.data as ScrapeResult) : null;
}

function inputKeyOf(data: unknown): string | undefined {
  return data && typeof data === 'object' && 'inputKey' in data && typeof data.inputKey === 'string'
    ? data.inputKey
    : undefined;
}

export function JobPersistor() {
  const { jobs } = useBackgroundJobs();
  const { brandId, state, updateState } = useOnboarding();
  const currentBrandName = state.brand.name;
  const persisted = useRef<Map<JobKey, unknown>>(new Map());
  const persisting = useRef<Set<JobKey>>(new Set());
  const logoInternalized = useRef<Set<string>>(new Set());
  const logoInternalizing = useRef<Set<string>>(new Set());
  const currentScrape = useRef(jobs.scrape);
  currentScrape.current = jobs.scrape;
  const [retryVersion, scheduleRetry] = useReducer((version: number) => version + 1, 0);

  // Copies a logo we only have a link to into our storage, once, if it is still the current one.
  const storeLogo = useCallback(
    (logoUrl: string, isCurrent: () => boolean) => {
      if (
        !/^https?:\/\//i.test(logoUrl) ||
        logoInternalized.current.has(logoUrl) ||
        logoInternalizing.current.has(logoUrl)
      )
        return;
      logoInternalizing.current.add(logoUrl);
      void internalizeLogo(brandId, logoUrl)
        .then(async (storagePath) => {
          if (!isCurrent()) return;
          if (storagePath) {
            await updateState({ origin: 'analysis', brand: { logoPath: storagePath } });
          }
          logoInternalized.current.add(logoUrl);
        })
        .catch(() => {
          window.setTimeout(scheduleRetry, 1_000);
        })
        .finally(() => {
          logoInternalizing.current.delete(logoUrl);
        });
    },
    [brandId, updateState],
  );

  // Evidence is saved as it lands, so a refresh minutes before the report keeps the brand.
  const evidence = bucketsOf(jobs.agentPreview.data)?.evidence ?? null;
  const currentEvidence = useRef(evidence);
  currentEvidence.current = evidence;
  const savedEvidence = useRef<string | null>(null);
  const requestKey = state.previewRequest?.inputKey;
  useEffect(() => {
    const brand = evidence && evidenceBrandPatch(evidence);
    if (!brand) return;
    const logoUrl = brand.logoPath;
    const content = JSON.stringify([requestKey, brand]);
    if (savedEvidence.current !== content) {
      savedEvidence.current = content;
      void updateState(
        { origin: 'analysis', analysisInputKey: requestKey, brand },
        { notify: false },
      ).catch(() => {
        if (savedEvidence.current === content) savedEvidence.current = null;
        window.setTimeout(scheduleRetry, 1_000);
      });
    }
    if (logoUrl) {
      storeLogo(logoUrl, () => {
        const latest = currentEvidence.current && evidenceBrandPatch(currentEvidence.current);
        return latest?.logoPath === logoUrl;
      });
    }
  }, [evidence, requestKey, retryVersion, storeLogo, updateState]);

  useEffect(() => {
    (Object.keys(jobs) as JobKey[]).forEach((key) => {
      if (
        jobs[key].status !== 'done' ||
        persisted.current.get(key) === jobs[key].data ||
        persisting.current.has(key)
      ) {
        return;
      }
      const data = jobs[key].data;
      if (
        key === 'agentPreview' &&
        state.intake &&
        (!data ||
          typeof data !== 'object' ||
          !('inputKey' in data) ||
          data.inputKey !== state.previewRequest?.inputKey)
      )
        return;
      const patch = patchFor(key, data, currentBrandName);
      if (!patch) return;
      persisting.current.add(key);
      void updateState({ ...patch, origin: 'analysis', analysisInputKey: inputKeyOf(data) })
        .then(() => {
          persisted.current.set(key, data);
          persisting.current.delete(key);
          scheduleRetry();
        })
        .catch(() => {
          persisting.current.delete(key);
          window.setTimeout(scheduleRetry, 1_000);
        });

      if (key === 'scrape') {
        const scrape = parseScrape(jobs[key].data);
        const source = onboardingSourceResponseSchema.safeParse(data);
        const logoUrl =
          scrape?.logoUrl ??
          (source.success && source.data.kind === 'instagram'
            ? (source.data.instagram_profile.profile_picture_url ??
              source.data.instagram_profile.og_image)
            : source.success && source.data.kind === 'facebook'
              ? source.data.facebook_profile.image_url
              : null);
        if (logoUrl) {
          storeLogo(
            logoUrl,
            () => currentScrape.current.status === 'done' && currentScrape.current.data === data,
          );
        }
      }
    });
  }, [
    jobs,
    storeLogo,
    currentBrandName,
    retryVersion,
    updateState,
    state.intake,
    state.previewRequest,
  ]);

  return null;
}

// `fallbackName` is the name already in onboarding state. It matters because
// the scrape is the only writer of `brand.name` that reaches
// `brand_profiles.brand_name`, and a raw `scrape.title` persisted junk verbatim
// ("Page Not Found | Framer", a brand carrying its full tagline). Routing it
// through resolveSafeBrandName rejects interstitial titles and reduces an SEO
// title to its brand segment; on rejection the existing name survives instead
// of being overwritten.
export function scrapeToBrandPatch(
  scrape: ScrapeResult,
  fallbackName?: string | null,
): OnboardingPatch {
  const typography = scrape.typography
    ? {
        primary: scrape.typography.primary ?? null,
        secondary: scrape.typography.secondary ?? null,
      }
    : undefined;
  return {
    brand: {
      website: scrape.url,
      name: resolveSafeBrandName({ scrapeTitle: scrape.title, fallbackName, url: scrape.url }),
      logoPath: scrape.logoUrl ?? undefined,
      colors: scrape.colors,
      typography,
      overview: scrape.description ?? undefined,
    },
  };
}

function patchFor(
  key: JobKey,
  data: unknown,
  fallbackName?: string | null,
): OnboardingPatch | null {
  if (key === 'scrape') {
    const scrape = parseScrape(data);
    if (scrape) return scrapeToBrandPatch(scrape, fallbackName);
    const source = onboardingSourceResponseSchema.safeParse(data);
    if (!source.success || source.data.kind === 'web') return null;
    const logo =
      source.data.kind === 'instagram'
        ? (source.data.instagram_profile.profile_picture_url ??
          source.data.instagram_profile.og_image)
        : source.data.facebook_profile.image_url;
    return { brand: { ...(logo ? { logoPath: logo } : {}) } };
  }
  if (key === 'agentPreview') {
    const b = bucketsOf(data);
    if (!b) return null;
    const brandPatch = {
      brandVoice: voiceText(b),
      targetAudience: audienceText(b),
      overview: b.business?.business_description || undefined,
      tagline: b.website?.hero_statement ?? b.business?.business_cta ?? undefined,
      values: b.voice?.core_values ?? undefined,
      readiness: b.readiness ?? undefined,
      understanding: b.result?.understanding ?? undefined,
      audits: b.result?.audits ?? undefined,
    };
    const hasAnyValue = Object.values(brandPatch).some((v) => {
      if (v === undefined || v === null) return false;
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'string') return v.length > 0;
      return true;
    });
    if (!hasAnyValue) return null;
    return { brand: brandPatch };
  }
  return null;
}

// Only parsed payloads are saved. The stream deltas these once fell back to are the
// model's half-written JSON, and 50 of 399 onboarding states carried one as prose.
function voiceText(b: AgentPreviewBuckets): string | undefined {
  const parts = [b.voice?.voice_style, b.voice?.tone, b.voice?.mission].filter(Boolean);
  return parts.length > 0 ? parts.join(' — ') : undefined;
}

function audienceText(b: AgentPreviewBuckets): string | undefined {
  return b.audience?.summary || undefined;
}
