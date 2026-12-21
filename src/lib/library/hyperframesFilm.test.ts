import { afterAll, afterEach, expect, mock, test } from 'bun:test';

const ASSET = '22222222-2222-4222-8222-222222222222';
const BRAND = '11111111-1111-4111-8111-111111111111';
const JOB = '44444444-4444-4444-8444-444444444444';
const film = { assetId: ASSET, versionId: JOB, url: 'https://example.test/film.mp4' };
const calls: { path: string; method?: string; headers?: Record<string, string> }[] = [];
let answers: unknown[] = [];
mock.module('@/lib/api/http', () => ({
  request: async (options: {
    path: string;
    method?: string;
    headers?: Record<string, string>;
    schema?: { parse: (value: unknown) => unknown };
  }) => {
    calls.push(options);
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return options.schema ? options.schema.parse(answer) : answer;
  },
}));
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout;
const { renderHyperframesFilm } = await import('./hyperframesFilm');

afterEach(() => {
  calls.length = 0;
  answers = [];
});
afterAll(() => {
  globalThis.setTimeout = realSetTimeout;
});

const films = `/api/ai-studio/templates/${ASSET}/hyperframes/films`;
const poll = `${films}/${JOB}?brandId=${BRAND}`;

test('asks for a job with ?async=1 — no custom header to fail CORS — and polls it until the film is filed', async () => {
  answers = [
    { jobId: JOB },
    { jobId: JOB, state: 'running', attempt: 1 },
    { jobId: JOB, state: 'running', attempt: 2 },
    { jobId: JOB, state: 'done', film },
  ];
  expect(await renderHyperframesFilm(ASSET, { brandId: BRAND, edits: [] })).toEqual(film);
  expect(calls[0]).toMatchObject({ path: `${films}?async=1`, method: 'POST' });
  expect(calls[0]?.headers).toBeUndefined();
  expect(calls.slice(1).map((call) => call.path)).toEqual([poll, poll, poll]);
});

test("passes on the render's refusal from the poll", async () => {
  answers = [{ jobId: JOB }, new Error('Films are at most 180 seconds long.')];
  await expect(renderHyperframesFilm(ASSET, { brandId: BRAND, edits: [] })).rejects.toThrow(
    'Films are at most 180 seconds long.',
  );
});

test('stops polling when the caller aborts', async () => {
  const controller = new AbortController();
  controller.abort(new Error('closed'));
  answers = [{ jobId: JOB }];
  await expect(
    renderHyperframesFilm(ASSET, { brandId: BRAND, edits: [] }, controller.signal),
  ).rejects.toThrow('closed');
  expect(calls).toHaveLength(1);
});
