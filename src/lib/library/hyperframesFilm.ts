import {
  HYPERFRAMES_FILM_DEADLINE_MS,
  HYPERFRAMES_FILM_POLL_MS,
  type HyperframesFilm,
  type HyperframesFilmJob,
  type HyperframesFilmJobStarted,
  type HyperframesFilmRequest,
  hyperframesFilmJobSchema,
  hyperframesFilmJobStartedSchema,
  hyperframesFilmRequestSchema,
  type TemplateSource,
  templateSourceSchema,
} from '@continuum/contracts';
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

export class HyperframesFilmStillRenderingError extends Error {
  constructor(readonly jobId: string) {
    super('The film is still rendering. It will appear in the Library when it is done.');
    this.name = 'HyperframesFilmStillRenderingError';
  }
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });

/**
 * Render the template to a Library film. A film renders for minutes and the edge ends a request
 * at 100 s, so the Backend answers 202 with a job (`?async=1`) and this polls it until the film is
 * filed. The job is persisted: a Backend restart mid-render re-runs it and the poll carries on.
 */
export async function renderHyperframesFilm(
  assetId: string,
  body: HyperframesFilmRequest,
  signal?: AbortSignal,
): Promise<HyperframesFilm> {
  const { jobId } = await request<HyperframesFilmJobStarted>({
    path: `${path(assetId)}/hyperframes/films?async=1`,
    method: 'POST',
    body: hyperframesFilmRequestSchema.parse(body),
    schema: hyperframesFilmJobStartedSchema,
    signal,
  });
  const poll = `${path(assetId)}/hyperframes/films/${encodeURIComponent(jobId)}?${new URLSearchParams({ brandId: body.brandId })}`;
  const deadline = Date.now() + HYPERFRAMES_FILM_DEADLINE_MS;
  while (Date.now() < deadline) {
    await wait(HYPERFRAMES_FILM_POLL_MS, signal);
    const job = await request<HyperframesFilmJob>({
      path: poll,
      schema: hyperframesFilmJobSchema,
      signal,
    });
    if (job.state === 'done') return job.film;
  }
  throw new HyperframesFilmStillRenderingError(jobId);
}
