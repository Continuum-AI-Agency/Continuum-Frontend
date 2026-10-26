import {
  type HyperframesFilm,
  type HyperframesFilmJobRequest,
  type HyperframesFilmRequest,
  hyperframesFilmCapabilitiesSchema,
  hyperframesFilmJobCancelSchema,
  hyperframesFilmJobHistorySchema,
  hyperframesFilmJobRequestSchema,
  hyperframesFilmJobSchema,
  hyperframesFilmJobSubmissionSchema,
  hyperframesFilmRequestSchema,
  hyperframesFilmSchema,
  type TemplateSource,
  templateSourceSchema,
} from '@continuum/contracts';
import type { z } from 'zod';
import { request } from '@/lib/api/http';

const path = (assetId: string) => `/api/ai-studio/templates/${encodeURIComponent(assetId)}`;

/** The template's editable copy, as its upload parse found it. */
export async function fetchHyperframesFilmFields(
  brandId: string,
  assetId: string,
  signal?: AbortSignal,
) {
  const source = await request<TemplateSource>({
    path: `${path(assetId)}?${new URLSearchParams({ brandId })}`,
    schema: templateSourceSchema,
    signal,
  });
  return (source.parse?.native?.fields ?? []).filter((field) => field.kind === 'text');
}

/** Render the template to a Library film. The render runs inside the request, so it waits. */
export function renderHyperframesFilm(
  assetId: string,
  body: HyperframesFilmRequest,
  signal?: AbortSignal,
) {
  return request<HyperframesFilm>({
    path: `${path(assetId)}/hyperframes/films`,
    method: 'POST',
    body: hyperframesFilmRequestSchema.parse(body),
    schema: hyperframesFilmSchema,
    // The proxy's own read timeout: the Backend answers inside it or not at all.
    timeoutMs: 300_000,
    signal,
  });
}

const jobsPath = (brandId: string, assetId: string, suffix = '') =>
  `${path(assetId)}/hyperframes/film-jobs${suffix}?${new URLSearchParams({ brandId })}`;

/** Frozen submission IDs survive a retried HTTP request. Rendering happens in the worker. */
export function submitHyperframesFilmJob(
  brandId: string,
  assetId: string,
  body: HyperframesFilmJobRequest,
  signal?: AbortSignal,
) {
  return request<z.infer<typeof hyperframesFilmJobSubmissionSchema>>({
    path: jobsPath(brandId, assetId),
    method: 'POST',
    body: hyperframesFilmJobRequestSchema.parse(body),
    schema: hyperframesFilmJobSubmissionSchema,
    signal,
  });
}

export function fetchHyperframesFilmJob(
  brandId: string,
  assetId: string,
  jobId: string,
  signal?: AbortSignal,
) {
  return request<z.infer<typeof hyperframesFilmJobSchema>>({
    path: jobsPath(brandId, assetId, `/${encodeURIComponent(jobId)}`),
    schema: hyperframesFilmJobSchema,
    signal,
  });
}

export function fetchHyperframesFilmJobHistory(
  brandId: string,
  assetId: string,
  signal?: AbortSignal,
) {
  return request<z.infer<typeof hyperframesFilmJobHistorySchema>>({
    path: jobsPath(brandId, assetId),
    schema: hyperframesFilmJobHistorySchema,
    signal,
  });
}

export function cancelHyperframesFilmJob(
  brandId: string,
  assetId: string,
  jobId: string,
  signal?: AbortSignal,
) {
  return request<z.infer<typeof hyperframesFilmJobCancelSchema>>({
    path: jobsPath(brandId, assetId, `/${encodeURIComponent(jobId)}/cancel`),
    method: 'POST',
    schema: hyperframesFilmJobCancelSchema,
    signal,
  });
}

export function fetchHyperframesFilmCapabilities(
  brandId: string,
  assetId: string,
  signal?: AbortSignal,
) {
  return request<z.infer<typeof hyperframesFilmCapabilitiesSchema>>({
    path: jobsPath(brandId, assetId, '/capabilities'),
    schema: hyperframesFilmCapabilitiesSchema,
    signal,
  });
}
