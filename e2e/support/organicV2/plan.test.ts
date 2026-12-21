import { devNotice } from './diagnostics';
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import {
  assertLoopback,
  assertRunId,
  BENCH_EMAIL_DOMAIN,
  bogotaDayId,
  colourFor,
  isBenchEmail,
  isLoopbackUrl,
  loadCatalog,
  nextBogotaWeek,
  PLATFORMS,
  requireRunDir,
  runIdentity,
  slotPlan,
  solidPng,
  uuidFrom,
} from './plan';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('loopback fence', () => {
  test('accepts only this machine', () => {
    expect(isLoopbackUrl('http://127.0.0.1:54321')).toBe(true);
    expect(isLoopbackUrl('http://localhost:3047/es/organic')).toBe(true);
    expect(isLoopbackUrl('postgresql://postgres:x@127.0.0.1:54322/postgres')).toBe(true);
    expect(isLoopbackUrl('https://abc.supabase.co')).toBe(false);
    expect(isLoopbackUrl('https://api.trycontinuum.ai')).toBe(false);
    expect(isLoopbackUrl('http://127.0.0.1.evil.example')).toBe(false);
    expect(isLoopbackUrl('not a url')).toBe(false);
  });

  test('names the variable and withholds the value', () => {
    expect(() => assertLoopback('SUPABASE_URL', 'https://secret-ref.supabase.co')).toThrow(
      /SUPABASE_URL is not a loopback URL \(value withheld\)/,
    );
    try {
      assertLoopback('SUPABASE_URL', 'https://secret-ref.supabase.co');
    } catch (error) {
      expect(String(error)).not.toContain('secret-ref');
    }
    expect(() => assertLoopback('X', undefined)).toThrow(/X is not a loopback URL/);
    expect(assertLoopback('X', 'http://127.0.0.1:1')).toBe('http://127.0.0.1:1');
  });
});

describe('run directory and run id', () => {
  test('RUN_DIR is required, absolute and deep', () => {
    expect(() => requireRunDir({})).toThrow(/RUN_DIR is required/);
    expect(() => requireRunDir({ RUN_DIR: 'relative/dir/here' })).toThrow(/absolute/);
    expect(() => requireRunDir({ RUN_DIR: '/tmp' })).toThrow(/three levels/);
    expect(requireRunDir({ RUN_DIR: '/tmp/a/b' })).toBe('/tmp/a/b');
  });

  test('run ids are short, lower-case and path-safe', () => {
    expect(assertRunId('20261221t1810-a1')).toBe('20261221t1810-a1');
    for (const bad of ['short', 'UPPER-case-id', '../escape-id', 'with space id', 'x'.repeat(41)]) {
      expect(() => assertRunId(bad)).toThrow(/run id/);
    }
  });
});

describe('run identity', () => {
  test('is deterministic per run and disjoint across runs', () => {
    const a = runIdentity('run-aaaaaa');
    const again = runIdentity('run-aaaaaa');
    const b = runIdentity('run-bbbbbb');
    expect(again).toEqual(a);
    const ids = (r: typeof a) => [
      r.userId,
      r.brandId,
      r.decoyBrandId,
      ...Object.values(r.accounts).map((x) => x.id),
    ];
    for (const id of [...ids(a), ...ids(b)]) expect(id).toMatch(UUID_V4);
    expect(new Set([...ids(a), ...ids(b)]).size).toBe(ids(a).length * 2);
    expect(a.email).toBe(`owner-run-aaaaaa@${BENCH_EMAIL_DOMAIN}`);
  });

  test('every planned network has its own account, plus one decoy', () => {
    const r = runIdentity('run-cccccc');
    expect(r.accounts.decoyInstagram.platform).toBe('instagram');
    expect(r.accounts.decoyInstagram.id).not.toBe(r.accounts.instagram.id);
    expect(new Set(PLATFORMS.map((p) => r.accounts[p].id)).size).toBe(3);
  });

  test('uuidFrom sets the v4 version and variant nibbles', () => {
    for (let i = 0; i < 50; i++) expect(uuidFrom(`label-${i}`)).toMatch(UUID_V4);
  });

  test('only synthetic owners count as bench users', () => {
    expect(isBenchEmail(`owner-run-x@${BENCH_EMAIL_DOMAIN}`)).toBe(true);
    expect(isBenchEmail('local@continuum.test')).toBe(false);
    expect(isBenchEmail(`someone@${BENCH_EMAIL_DOMAIN}`)).toBe(false);
    expect(isBenchEmail(`owner-x@${BENCH_EMAIL_DOMAIN}.example.com`)).toBe(false);
    expect(isBenchEmail(null)).toBe(false);
  });
});

describe('Bogotá week', () => {
  test('reads the day on Bogotá wall time (UTC−5)', () => {
    expect(bogotaDayId(new Date('2026-12-22T04:59:00Z'))).toBe('2026-12-21');
    expect(bogotaDayId(new Date('2026-12-22T05:00:00Z'))).toBe('2026-12-22');
  });

  test('always the NEXT Monday–Sunday week, never the current one', () => {
    // Monday 2026-12-21 in Bogotá → next Monday 2026-12-28.
    expect(nextBogotaWeek(new Date('2026-12-21T15:00:00Z')).start).toBe('2026-12-28');
    // Sunday 2026-12-27, 23:30 in Bogotá (04:30Z Monday) → still the 28th.
    expect(nextBogotaWeek(new Date('2026-12-28T04:30:00Z')).start).toBe('2026-12-28');
    // Monday 00:30 in Bogotá → the Monday after.
    expect(nextBogotaWeek(new Date('2026-12-28T05:30:00Z')).start).toBe('2027-01-04');
    // Wednesday → the coming Monday.
    expect(nextBogotaWeek(new Date('2026-12-23T12:00:00Z')).start).toBe('2026-12-28');
  });

  test('crosses the year boundary with seven consecutive days', () => {
    const week = nextBogotaWeek(new Date('2026-12-30T12:00:00Z'));
    expect(week.start).toBe('2027-01-04');
    expect(week.days).toEqual([
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
    ]);
    for (const day of week.days) expect(new Date(`${day}T00:00:00Z`).getUTCDay()).not.toBeNaN();
    expect(new Date(`${week.days[0]}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(new Date(`${week.days[6]}T00:00:00Z`).getUTCDay()).toBe(0);
  });
});

describe('slot plan', () => {
  const identity = runIdentity('run-dddddd');
  const now = new Date('2026-12-21T15:00:00Z');
  const week = nextBogotaWeek(now);
  const slots = slotPlan(identity, week);

  test('21 distinct (day, network) slots, three per day', () => {
    expect(slots).toHaveLength(21);
    expect(new Set(slots.map((s) => `${s.dayId}/${s.platform}`)).size).toBe(21);
    for (const day of week.days) expect(slots.filter((s) => s.dayId === day)).toHaveLength(3);
    expect(new Set(slots.map((s) => s.ref)).size).toBe(21);
    expect(new Set(slots.map((s) => s.prompt)).size).toBe(21);
    expect(new Set(slots.map((s) => s.caption)).size).toBe(21);
  });

  test('each slot sits on its network account at 10:00 Bogotá, in the future', () => {
    for (const slot of slots) {
      expect(slot.accountId).toBe(identity.accounts[slot.platform].id);
      expect(slot.accountId).not.toBe(identity.accounts.decoyInstagram.id);
      expect(slot.scheduledAt).toMatch(/^\d{4}-\d{2}-\d{2}T10:00:00-05:00$/);
      const instant = new Date(slot.scheduledAt);
      expect(instant.getTime()).toBeGreaterThan(now.getTime());
      expect(bogotaDayId(instant)).toBe(slot.dayId);
      expect(instant.toISOString().slice(11, 16)).toBe('15:00');
    }
  });
});

describe('catalog', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'organic-v2-catalog-'));
  fs.mkdirSync(path.join(dir, 'organic'));
  fs.writeFileSync(
    path.join(dir, 'organic', 'es.json'),
    JSON.stringify({
      studioShell: { paneCanvas: 'Lienzo', expandPane: 'Ampliar {pane}' },
      plural: '{count, plural, one {# nodo} other {# nodos}}',
    }),
  );
  fs.writeFileSync(
    path.join(dir, 'organic', 'en.json'),
    JSON.stringify({ studioShell: { paneCanvas: 'Canvas', expandPane: 'Expand {pane}' } }),
  );
  const catalog = loadCatalog(dir);

  test('reads nested keys in both locales and substitutes values', () => {
    expect(catalog.es('organic.studioShell.paneCanvas')).toBe('Lienzo');
    expect(catalog.en('organic.studioShell.paneCanvas')).toBe('Canvas');
    expect(catalog.es('organic.studioShell.expandPane', { pane: 'Chat' })).toBe('Ampliar Chat');
  });

  test('a missing key or an ICU plural fails loudly', () => {
    expect(() => catalog.es('organic.studioShell.nope')).toThrow(/missing es catalog key/);
    expect(() => catalog.es('organic')).toThrow(/bad catalog key/);
    expect(() => catalog.es('organic.plural', { count: 2 })).toThrow(/ICU/);
    expect(() => catalog.es('absent.key')).toThrow();
  });

  test('the real Spanish catalog carries every key the spec selects by', () => {
    const real = loadCatalog(path.join(import.meta.dir, '../../../messages'));
    for (const key of [
      'organic.studioShell.paneChat',
      'organic.studioShell.paneCanvas',
      'organic.studioShell.panePlanner',
      'organic.studioShell.popOutCanvas',
      'organic.studioShell.returnToOrganic',
      'organic.studioShell.canvasDetachedTitle',
      'organic.studioShell.resizePanes',
      'organic.studioShell.restorePanes',
      'organic.previous_week_c0f8bbc',
      'organic.next_week_21fbde1',
      'organic.week_e78041a',
      'studio.proposalEyebrow',
      'studio.proposalActionRun',
      'studio.proposalActionPlace',
      'studio.proposalActionSchedule',
      'studio.proposalActionPublish',
      'studio.proposalSlotsHeading',
      'studio.proposalStatusPlaced',
      'auth.m_b04e3410b5',
      'auth.m_ada2e9e96f',
    ]) {
      expect(real.es(key).length).toBeGreaterThan(0);
      expect(real.en(key).length).toBeGreaterThan(0);
    }
    expect(real.es('organic.studioShell.paneCanvas')).not.toBe(
      real.en('organic.studioShell.paneCanvas'),
    );
  });
});

describe('synthetic media', () => {
  test('solidPng is a decodable PNG of the asked size', () => {
    const png = solidPng(16, 130, [200, 40, 10]);
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect(png.readUInt32BE(16)).toBe(16);
    expect(png.readUInt32BE(20)).toBe(130);
    const idatLength = png.readUInt32BE(33);
    expect(png.subarray(37, 41).toString('ascii')).toBe('IDAT');
    const raw = inflateSync(png.subarray(41, 41 + idatLength));
    expect(raw.length).toBe(130 * (1 + 16 * 3));
    expect([raw[1], raw[2], raw[3]]).toEqual([100, 20, 5]);
    expect([...raw.subarray(64 * 49 + 1, 64 * 49 + 4)]).toEqual([200, 40, 10]);
  });

  test('colourFor is stable and spreads labels', () => {
    expect(colourFor('pieza1')).toEqual(colourFor('pieza1'));
    const colours = new Set(
      Array.from({ length: 21 }, (_, i) => colourFor(`pieza${i + 1}`).join(',')),
    );
    expect(colours.size).toBe(21);
  });
});

test('dev diagnostics keep unknown warnings, errors and non-loopback preloads actionable', () => {
  const preload = "The resource http://localhost:3047/_next/static/media/font.woff2 was preloaded using link preload but not used within a few seconds";
  expect(devNotice('warning', preload)).toBe(true);
  expect(devNotice('error', preload)).toBe(false);
  expect(devNotice('warning', preload.replace('localhost', 'example.org'))).toBe(false);
  expect(devNotice('warning', preload.replace('woff2', 'png'))).toBe(false);
  expect(devNotice('warning', 'Missing scoped message')).toBe(false);
});
