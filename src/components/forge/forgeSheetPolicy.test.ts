import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import {
  FORGE_FIXTURE,
  promoContract,
  templateSourceSummaries,
} from '../../../e2e/support/forge-studio-fixtures';
import { loadForgeHostedEnv } from '../../../e2e/support/forgeHosted';
import {
  allowedRequest,
  api,
  app,
  assertPublication,
  auth,
  brandId,
  checkDisk,
  localOrigins,
} from '../../../e2e/support/forgeSheet';
import { templateChecks } from './templateChecks';

test('refuses non-local paths and inherited hosted settings before any session', () => {
  expect(localOrigins({}).NEXT_PUBLIC_SUPABASE_URL).toBe(auth);
  for (const key of Object.keys(localOrigins({}))) {
    for (const url of ['https://example.test', app + '/path', 'http://127.0.0.1@evil.test']) {
      expect(() => localOrigins({ [key]: url })).toThrow();
    }
  }
  for (const key of ['FORGE_STUDIO_LIVE', 'FORGE_STUDIO_FIRE'])
    expect(() => localOrigins({ [key]: '1' })).toThrow();
  for (const url of [app, api, auth]) expect(allowedRequest(new URL(url + '/test'))).toBeTrue();
  for (const url of [
    'https://example.test',
    'http://127.0.0.1:54322',
    'http://user@127.0.0.1:3115',
  ])
    expect(allowedRequest(new URL(url))).toBeFalse();
  expect(() => checkDisk(49 * 1024 ** 3, true)).toThrow('50 GiB');
  expect(() => checkDisk(19 * 1024 ** 3)).toThrow('safety');
  checkDisk(50 * 1024 ** 3, true);
});

test('both direct specs and dedicated config require explicit hosted mode', async () => {
  const previous = process.env.FORGE_STUDIO_LIVE;
  const previousURL = process.env.PLAYWRIGHT_BASE_URL;
  try {
    delete process.env.FORGE_STUDIO_LIVE;
    expect(() => loadForgeHostedEnv()).toThrow('Hosted Forge');
    await expect(import('../../../playwright.forge-studio.config')).rejects.toThrow('Hosted Forge');
    process.env.PLAYWRIGHT_BASE_URL = 'https://example.test';
    for (const mode of ['1', 'hosted-fixtures']) {
      process.env.FORGE_STUDIO_LIVE = mode;
      expect(() => loadForgeHostedEnv()).toThrow('non-local');
    }
  } finally {
    if (previousURL === undefined) delete process.env.PLAYWRIGHT_BASE_URL;
    else process.env.PLAYWRIGHT_BASE_URL = previousURL;
    delete process.env.FORGE_STUDIO_LIVE;
    if (previous !== undefined) process.env.FORGE_STUDIO_LIVE = previous;
  }
  const specs = readdirSync(import.meta.dir + '/../../../e2e').filter((name) =>
    name.endsWith('forge-studio.bench.spec.ts'),
  );
  expect(specs.length).toBeGreaterThan(0);
  for (const name of [...specs, '../playwright.forge-studio.config.ts']) {
    const source = readFileSync(import.meta.dir + '/../../../e2e/' + name, 'utf8');
    expect(source).toContain('loadForgeHostedEnv()');
    expect(source).not.toContain('support/prodEnv');
  }
});

test('rejects the old spinner and an always-hidden spinner', () => {
  expect(() => assertPublication('pending', 'Published · checking the layout…', 1)).toThrow();
  expect(() => assertPublication('promoting', 'Publishing', 0)).toThrow();
  expect(() => assertPublication('verified', 'Published · checking the layout…', 0)).toThrow();
  assertPublication('pending', 'Published · checking the layout…', 0);
  assertPublication('verified', 'Published · 0 image spots checked', 0);
  assertPublication('failed-read', "Published, but we couldn't double-check the layout", 0);
  assertPublication('promoting', 'Publishing', 1);
});

test('local catalog has the exact brand and drives both publish states through the real checks', () => {
  const { promo } = FORGE_FIXTURE;
  expect(promoContract(promo.title).template.key).toBe(promo.templateKey);
  for (const promoting of [false, true]) {
    const [source] = templateSourceSummaries({ brandId, promoting, promoTitle: promo.title });
    expect(source.brandId).toBe(brandId);
    expect(source.templateKey).toBe(promoting ? null : promo.templateKey);
    const rows = templateChecks({
      parseState: source.parseState,
      parseError: null,
      variableCount: source.slotCount,
      formatCount: source.ratios.length,
      fontReadiness: null,
      fontCheckFailed: false,
      run: null,
      templateKey: source.templateKey ?? null,
      forgeState: source.forgeState,
    });
    expect(rows.map((row) => row.id)).toEqual([
      'parse',
      'fonts',
      'build',
      'mapping',
      'test',
      'publish',
    ]);
    const publish = rows[5];
    assertPublication(
      promoting ? 'promoting' : 'pending',
      publish.result,
      Number(publish.state === 'running'),
    );
  }
});
