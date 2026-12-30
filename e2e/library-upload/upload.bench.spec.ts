import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, statSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { expect, type Page, test } from '@playwright/test';

// The Library's own upload queue and strip in a real browser, against a real Supabase storage server.
// Every test ends on the same question: are the stored bytes the chosen file's bytes?
// Counts are exact on purpose; how fast a line is belongs to the line, not to this code.

const MIB = 1024 * 1024;
const PIECE = 8 * MIB;
const STORAGE = 'https://abcdefghijklmnopqrst.storage.supabase.co/**';
type Seen = {
  seen: { method: string; part: number | null; tus: boolean; status: number; bytes: number }[];
  registered: { storagePath: string; sizeBytes: number }[];
  busiest: number;
};

function clip(name: string, bytes: number): string {
  const path = `/tmp/${name}`;
  writeFileSync(path, randomBytes(bytes));
  return path;
}
async function sha256(stream: Readable): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}
const seen = async (page: Page): Promise<Seen> => (await page.request.get('/seen')).json();
const pieces = (log: Seen) => log.seen.filter((call) => call.part !== null);
const item = (page: Page) => page.getByTestId('upload-item');
const shown = (page: Page) => page.evaluate(() => window.shown);

async function open(page: Page, who = 'member'): Promise<void> {
  await page.goto(`/?who=${who}`);
  await page.getByTestId('file').waitFor();
  await seen(page);
}
const choose = (page: Page, path: string) => page.getByTestId('file').setInputFiles(path);

/** A line with this many MB/s up, so there is time to do something in the middle of an upload. */
async function line(page: Page, megabytesPerSecond: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: megabytesPerSecond * 1e6,
  });
}
const reaches = (page: Page, percent: number) =>
  page.waitForFunction((least) => (window.shown.at(-1)?.progress ?? 0) >= least, percent, {
    timeout: 120_000,
  });

/**
 * The file arrived whole, and by the way expected: the app falls back to TUS without saying so, so
 * arriving is not enough.
 */
async function finishes(
  page: Page,
  path: string,
  way: 'in pieces' | 'one at a time' = 'in pieces',
): Promise<Seen> {
  await page.waitForFunction(
    () => ['done', 'error'].includes(window.shown.at(-1)?.status ?? ''),
    null,
    { timeout: 0 },
  );
  expect((await shown(page)).at(-1)).toEqual({ status: 'done', progress: 100 });
  const log = await seen(page);
  const size = statSync(path).size;
  expect(log.seen.some((call) => call.tus)).toBe(way === 'one at a time');
  expect(pieces(log).length > 0).toBe(way === 'in pieces');
  expect(log.registered).toHaveLength(1);
  expect(log.registered[0].sizeBytes).toBe(size);
  const service = await (await page.request.get('/service')).text();
  const stored = await fetch(
    `http://storage:5000/object/authenticated/media-source/${log.registered[0].storagePath}`,
    { headers: { authorization: `Bearer ${service}` } },
  );
  expect(stored.status).toBe(200);
  expect(stored.headers.get('content-type')).toBe('video/mp4');
  expect(await sha256(Readable.fromWeb(stored.body as never))).toBe(
    await sha256(createReadStream(path)),
  );
  return log;
}

/** Pieces the browser holds a receipt for, as it would remember them after a reload. */
const receipts = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.includes('library-upload-resume'));
    const { uploadUrl } = JSON.parse(localStorage.getItem(key ?? '') ?? '{}');
    return new URL(uploadUrl).hash
      .slice(1)
      .split(',')
      .filter(Boolean)
      .map((entry) => Number(entry.split('=')[0]));
  });

test('sends a large file several pieces at a time, each byte once', async ({ page }) => {
  const path = clip("several (1)+'x!.mp4", 100 * MIB + 777);
  await open(page);
  await choose(page, path);
  const log = await finishes(page, path);
  expect(
    pieces(log)
      .map((call) => call.part)
      .sort((a, b) => Number(a) - Number(b)),
  ).toEqual(Array.from({ length: 13 }, (_, index) => index + 1));
  expect(pieces(log).reduce((sum, call) => sum + call.bytes, 0)).toBe(100 * MIB + 777);
  expect(log.busiest).toBeGreaterThan(1);
  expect(log.busiest).toBeLessThanOrEqual(4);
  // Opening, the pieces, joining: nothing else was asked of storage.
  expect(log.seen).toHaveLength(13 + 2);
});

test('keeps a slow line to one piece at a time', async ({ page }) => {
  const path = clip('slow.mp4', 4 * PIECE);
  await open(page);
  await line(page, 1.1);
  await choose(page, path);
  const log = await finishes(page, path);
  expect(pieces(log)).toHaveLength(4);
  expect(log.busiest).toBe(1);
});

test('continues after a pause without sending a kept piece again', async ({ page }) => {
  const path = clip('paused.mp4', 96 * MIB);
  await open(page);
  await line(page, 20);
  await choose(page, path);
  await reaches(page, 25);
  await page.getByTestId('upload-pause').click();
  await expect(item(page)).toHaveAttribute('data-status', 'paused');
  const kept = await receipts(page);
  expect(kept.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await seen(page);
  await page.getByTestId('upload-resume').click();
  const log = await finishes(page, path);
  const sent = pieces(log).map((call) => call.part);
  for (const part of sent) expect(kept).not.toContain(part);
  expect(new Set([...kept, ...sent]).size).toBe(12);
});

test('continues after a reload when the same file is chosen again', async ({ page }) => {
  const path = clip('reloaded.mp4', 96 * MIB);
  await open(page);
  await line(page, 20);
  await choose(page, path);
  await reaches(page, 25);
  await page.reload();
  await page.getByTestId('file').waitFor();
  const kept = await receipts(page);
  expect(kept.length).toBeGreaterThan(0);
  await seen(page);
  await choose(page, path);
  const log = await finishes(page, path);
  const sent = pieces(log).map((call) => call.part);
  for (const part of sent) expect(kept).not.toContain(part);
  expect(new Set([...kept, ...sent]).size).toBe(12);
});

test('waits out a lost connection and continues by itself', async ({ page, context }) => {
  const path = clip('offline.mp4', 96 * MIB);
  await open(page);
  await line(page, 20);
  await choose(page, path);
  await reaches(page, 25);
  await context.setOffline(true);
  await expect(item(page)).toHaveAttribute('data-paused-by', 'network');
  await context.setOffline(false);
  await finishes(page, path);
});

test('sends a piece again when it was dropped', async ({ page }) => {
  const path = clip('dropped.mp4', 64 * MIB);
  await open(page);
  let drops = 2;
  await page.route(/partNumber=3&/, (route) =>
    drops-- > 0 ? route.abort('connectionreset') : route.continue(),
  );
  await choose(page, path);
  const log = await finishes(page, path);
  expect(drops).toBeLessThan(0);
  expect(pieces(log)).toHaveLength(8);
});

for (const [how, reason] of [
  ['cannot be reached', 'connectionrefused'],
  ['refuses', 403],
] as const)
  test(`uses the one-at-a-time way when the parallel one ${how}`, async ({ page }) => {
    const path = clip(`fallback-${reason}.mp4`, 40 * MIB);
    await open(page);
    await page.route(STORAGE, (route) =>
      typeof reason === 'string'
        ? route.abort(reason)
        : route.fulfill({ status: reason, headers: { 'access-control-allow-origin': '*' } }),
    );
    await choose(page, path);
    await finishes(page, path, 'one at a time');
  });

test('starts over when the saved upload is gone, and shows no progress it does not have', async ({
  page,
}) => {
  const path = clip('expired.mp4', 96 * MIB);
  await open(page);
  await line(page, 20);
  await choose(page, path);
  await reaches(page, 40);
  await page.reload();
  await page.getByTestId('file').waitFor();
  await page.request.get('/expire');
  await choose(page, path);
  await finishes(page, path);
  const progress = (await shown(page)).map((state) => state.progress);
  expect(progress).toEqual([...progress].sort((a, b) => a - b));
});

test('stores nothing for someone outside the brand', async ({ page }) => {
  const path = clip('outsider.mp4', 40 * MIB);
  await open(page, 'outsider');
  await choose(page, path);
  await expect(item(page)).toHaveAttribute('data-status', 'error');
  const log = await seen(page);
  expect(log.registered).toHaveLength(0);
  expect(log.seen.length).toBeGreaterThan(1); // both ways were tried
  expect(log.seen.filter((call) => call.status < 400)).toEqual([]);
});

test('takes the largest file the Library allows, 5 GB', async ({ page }) => {
  test.setTimeout(900_000);
  const path = '/tmp/largest.mp4';
  expect(statSync(path).size).toBe(5 * 1024 * MIB);
  await open(page);
  await choose(page, path);
  const log = await finishes(page, path);
  expect(pieces(log)).toHaveLength(640);
});
