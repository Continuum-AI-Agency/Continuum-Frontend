import {
  type HyperframesFilm,
  type HyperframesFilmRequest,
  hyperframesFilmRequestSchema,
  hyperframesFilmSchema,
  type TemplateSource,
  templateSourceSchema,
} from '@continuum/contracts';
import { z } from 'zod';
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

const filmJobSchema = z.object({ jobId: z.string().uuid() });
const filmPollSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('running') }),
  z.object({ state: z.literal('done'), film: hyperframesFilmSchema }),
]);
const POLL_MS = 3_000;
// A film is at most 180 s of video; its render has taken about 6 minutes.
const FILM_DEADLINE_MS = 20 * 60_000;

/**
 * Render the template to a Library film. A film takes minutes and Cloudflare ends a request at
 * 100 s, so the Backend answers 202 with a job and this polls it until the film is filed. A
 * Backend that predates the job answers the film directly.
 */
export async function renderHyperframesFilm(
  assetId: string,
  body: HyperframesFilmRequest,
  signal?: AbortSignal,
): Promise<HyperframesFilm> {
  const started = await request({
    path: `${path(assetId)}/hyperframes/films`,
    method: 'POST',
    headers: { Prefer: 'respond-async' },
    body: hyperframesFilmRequestSchema.parse(body),
    schema: z.union([filmJobSchema, hyperframesFilmSchema]),
    signal,
  });
  if (!('jobId' in started)) return started;
  const query = new URLSearchParams({ brandId: body.brandId });
  const deadline = Date.now() + FILM_DEADLINE_MS;
  while (Date.now() < deadline) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, POLL_MS);
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason);
        },
        { once: true },
      );
    });
    const poll = await request({
      path: `${path(assetId)}/hyperframes/films/${started.jobId}?${query}`,
      schema: filmPollSchema,
      signal,
    });
    if (poll.state === 'done') return poll.film;
  }
  throw new Error('The film is still rendering. It will appear in the Library when it is done.');
}
