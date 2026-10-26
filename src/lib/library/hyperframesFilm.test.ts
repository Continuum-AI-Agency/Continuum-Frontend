import { afterAll, expect, mock, test } from 'bun:test';
import type { HyperframesFilmJob, HyperframesFilmJobRequest } from '@continuum/contracts';

const apiBefore = process.env.NEXT_PUBLIC_API_URL;
process.env.NEXT_PUBLIC_API_URL = 'https://chrome-unit.test';
const { getBrowserAccessToken: tokenBefore } = await import('@/lib/auth/getBrowserAccessToken');
mock.module('@/lib/auth/getBrowserAccessToken', () => ({
  getBrowserAccessToken: async () => 'unit-token',
}));
const client = await import('./hyperframesFilm');
const fetchBefore = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = fetchBefore;
  if (apiBefore === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = apiBefore;
  mock.module('@/lib/auth/getBrowserAccessToken', () => ({ getBrowserAccessToken: tokenBefore }));
});

const brandId = crypto.randomUUID(),
  assetId = crypto.randomUUID();
const request: HyperframesFilmJobRequest = {
  submissionId: crypto.randomUUID(),
  source: {
    family: 'hyperframes',
    assetId,
    versionId: crypto.randomUUID(),
    uploadSha256: 'a'.repeat(64),
    entrySha256: 'b'.repeat(64),
    entrypoint: 'index.html',
  },
  edits: [],
  targets: [{ nodeId: 'n0', width: 64, height: 64, fps: 30, durationSeconds: 0.1, frameCount: 3 }],
};
const job: HyperframesFilmJob = {
  jobId: request.submissionId,
  submissionId: request.submissionId,
  source: request.source,
  targets: request.targets,
  wholeProject: true,
  state: 'ready',
  createdAt: '2026-10-26T00:00:00Z',
  error: null,
  outputs: [],
};
const sent: { url: string; method: string; body: unknown; auth: string | null }[] = [];
function answer(payload: unknown, status = 200) {
  globalThis.fetch = (async (input, init) => {
    sent.push({
      url: String(input),
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : null,
      auth: new Headers(init?.headers).get('authorization'),
    });
    return Response.json(payload, { status });
  }) as typeof fetch;
}

test('async submission preserves intent on HTTP retry, auth and brand; history/status/cancel parse canonical responses', async () => {
  answer({ job }, 202);
  expect(await client.submitHyperframesFilmJob(brandId, assetId, request)).toEqual({ job });
  expect(await client.submitHyperframesFilmJob(brandId, assetId, request)).toEqual({ job });
  expect(sent[0]!.body).toEqual(sent[1]!.body);
  expect(sent[0]!.auth).toBe('Bearer unit-token');
  expect(sent[0]!.url).toContain(`/templates/${assetId}/hyperframes/film-jobs?brandId=${brandId}`);
  answer(job);
  expect(await client.fetchHyperframesFilmJob(brandId, assetId, job.jobId)).toEqual(job);
  answer({ jobs: [job] });
  expect(await client.fetchHyperframesFilmJobHistory(brandId, assetId)).toEqual({ jobs: [job] });
  answer({ job: { ...job, state: 'cancelled' } });
  expect((await client.cancelHyperframesFilmJob(brandId, assetId, job.jobId)).job.state).toBe(
    'cancelled',
  );
  expect(sent.at(-1)!.method).toBe('POST');
  expect(sent.at(-1)!.url).toContain(`/${job.jobId}/cancel?brandId=${brandId}`);
});

test('invalid intent refuses before HTTP; malformed status never becomes success', async () => {
  const before = sent.length;
  expect(() =>
    client.submitHyperframesFilmJob(brandId, assetId, { ...request, targets: [] }),
  ).toThrow();
  expect(sent).toHaveLength(before);
  answer({ ...job, state: 'invented-success' });
  await expect(client.fetchHyperframesFilmJob(brandId, assetId, job.jobId)).rejects.toThrow();
});
