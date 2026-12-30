import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import https from 'node:https';

// Kept in memory, so the test leaves no file behind and has none to delete.
const written: string[] = [];
const append = spyOn(fs, 'appendFileSync').mockImplementation((_path, line) => {
  written.push(String(line));
});
const supabaseUrl = process.env.SUPABASE_URL;
const real = { fetch: globalThis.fetch, request: https.request };
const entries = () => written.map((line) => JSON.parse(line) as Record<string, unknown>);
const calls = (host: string) =>
  entries().filter((entry) => entry.type === 'call' && entry.host === host);
const GOOGLE = 'generativelanguage.googleapis.com';
const modelUrl = (model: string) =>
  `https://${GOOGLE}/v1beta/models/${model}:generateContent?key=SECRET`;

const answers: Record<string, () => Response | Promise<Response>> = {
  text: () =>
    new Response(
      'data: {"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":1}}\n\n' +
        'data: {"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":7,"thoughtsTokenCount":3}}\n\n',
    ),
  picture: () =>
    new Response(
      '{"candidates":[{"content":{"parts":[{"inlineData":{"mimeType":"image/png","data":"AA"}}]}}],"usageMetadata":{"promptTokenCount":4}}',
    ),
  embedding: () => new Response('{"embedding":[1]}'),
  refused: () => new Response('{}', { status: 429 }),
  broken: () => Promise.reject(new Error('socket closed')),
};

beforeAll(async () => {
  // No request leaves this test: the meter wraps these stand-ins.
  globalThis.fetch = (async (input: string | URL | Request) => {
    const model = /models\/(\w+)/.exec(String(input))?.[1] ?? '';
    return (answers[model] ?? (() => new Response('ok')))();
  }) as typeof fetch;
  https.request = (() =>
    Object.assign(new EventEmitter(), {
      getHeader: () => 'api.firecrawl.dev:443',
    })) as unknown as typeof https.request;
  process.env.WI678_PROVIDER_LEDGER = 'in-memory';
  process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
  await import('./providerMeter.preload');
});

afterAll(() => {
  globalThis.fetch = real.fetch;
  https.request = real.request;
  delete process.env.WI678_PROVIDER_LEDGER;
  if (supabaseUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = supabaseUrl;
  append.mockRestore();
});

test('announces itself, so a Backend without the meter is noticed', () => {
  expect(entries()[0]).toMatchObject({ type: 'meter', pid: process.pid });
});

test('records usage from streams and pictures and hands the answer on untouched', async () => {
  const text = await fetch(modelUrl('text'));
  expect(await text.text()).toContain('"candidatesTokenCount":7');
  await fetch(modelUrl('picture'), { method: 'POST', body: '{"imageConfig":{"imageSize":"1K"}}' });
  await fetch(modelUrl('embedding'));
  await Bun.sleep(20);
  expect(calls(GOOGLE)).toMatchObject([
    { model: 'text', status: 200, inputTokens: 10, outputTokens: 10, images: 0, usageRead: true },
    { model: 'picture', images: 1, imageSize: '1K', usageRead: true },
    { model: 'embedding', inputTokens: 0, usageRead: false },
  ]);
});

test('records refusals and dropped connections without hiding them from the caller', async () => {
  expect((await fetch(modelUrl('refused'))).status).toBe(429);
  expect(fetch(modelUrl('broken'))).rejects.toThrow('socket closed');
  await Bun.sleep(20);
  expect(calls(GOOGLE).slice(-2)).toMatchObject([
    { model: 'refused', status: 429 },
    { model: 'broken', status: null },
  ]);
});

test('sees node:https too, once a call, and leaves local traffic alone', async () => {
  const request = https.request('https://api.firecrawl.dev/v2/scrape');
  const response = Object.assign(new EventEmitter(), { statusCode: 200 });
  request.emit('response', response as never);
  response.emit('close');
  request.emit('close');
  expect(calls('api.firecrawl.dev')).toMatchObject([{ status: 200, model: null }]);

  const before = entries().length;
  await fetch('http://127.0.0.1:54321/rest/v1/');
  expect(entries()).toHaveLength(before);
});

test('never writes a URL, because some carry the key', () => {
  expect(written.join('')).not.toContain('SECRET');
});
