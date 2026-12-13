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
    schema?: { parse: (v: unknown) => unknown };
  }) => {
    calls.push(options);
    const answer = answers.shift();
    return options.schema ? options.schema.parse(answer) : answer;
  },
}));
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout;
const { renderHyperframesFilm } = await import('./hyperframesFilm');

afterEach(() => {
  calls.length = 0;
});
afterAll(() => {
  globalThis.setTimeout = realSetTimeout;
});

test('asks for an async render and polls its job until the film is filed', async () => {
  answers = [{ jobId: JOB }, { state: 'running' }, { state: 'done', film }];
  expect(await renderHyperframesFilm(ASSET, { brandId: BRAND, edits: [] })).toEqual(film);
  expect(calls[0]?.headers).toEqual({ Prefer: 'respond-async' });
  expect(calls.slice(1).map((call) => call.path)).toEqual([
    `/api/ai-studio/templates/${ASSET}/hyperframes/films/${JOB}?brandId=${BRAND}`,
    `/api/ai-studio/templates/${ASSET}/hyperframes/films/${JOB}?brandId=${BRAND}`,
  ]);
});

test('takes the film a Backend without jobs answers directly', async () => {
  answers = [film];
  expect(await renderHyperframesFilm(ASSET, { brandId: BRAND, edits: [] })).toEqual(film);
  expect(calls).toHaveLength(1);
});
