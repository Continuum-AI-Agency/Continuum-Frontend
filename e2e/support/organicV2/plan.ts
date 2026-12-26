// Pure plumbing for organic:v2:workspace:e2e:bench: identities, the week it plans, the 21 slots,
// the loopback fence and the Spanish catalog the spec selects by. No I/O beyond reading catalogs,
// so every rule here is unit-tested (plan.test.ts) before a browser ever runs.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

export const BENCH = 'organic:v2:workspace:e2e:bench';
export const FE_PORT = 3047;
export const BE_PORT = 4047;
export const TAP_PORT = 4048;
export const FE_ORIGIN = `http://localhost:${FE_PORT}`;
export const BE_URL = `http://127.0.0.1:${BE_PORT}`;
export const TAP_URL = `http://127.0.0.1:${TAP_PORT}`;
export const BRAND_TIME_ZONE = 'America/Bogota';
/** Bogotá has no daylight saving: UTC−5 all year, so a local wall time maps to one instant. */
const BOGOTA_OFFSET = '-05:00';
const BOGOTA_OFFSET_MS = -5 * 3_600_000;
export const BENCH_TAG = 'organic-v2-browser-bench';
/** Synthetic users only: the fixture refuses to touch any account outside this domain. */
export const BENCH_EMAIL_DOMAIN = 'organic-v2.bench.invalid';
export const PLATFORMS = ['instagram', 'facebook', 'tiktok'] as const;
export type BenchPlatform = (typeof PLATFORMS)[number];
export const SLOT_LOCAL_TIME = '10:00';
export const BASE_NODE_COUNT = 29;
export const PROPOSAL_NODE_COUNT = 21;
export const ROOM_NODE_COUNT = BASE_NODE_COUNT + PROPOSAL_NODE_COUNT;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/** True for an http(s)/ws(s)/postgres URL whose host is this machine. */
export function isLoopbackUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** Throws, naming the variable but never its value, unless `raw` is a loopback URL. */
export function assertLoopback(name: string, raw: string | undefined): string {
  if (!raw || !isLoopbackUrl(raw)) {
    throw new Error(`[${BENCH}] refusing: ${name} is not a loopback URL (value withheld).`);
  }
  return raw;
}

/** The run's evidence directory: required, absolute, and never the repo root or a system dir. */
export function requireRunDir(env: Record<string, string | undefined>): string {
  const raw = env.RUN_DIR;
  if (!raw) throw new Error(`[${BENCH}] RUN_DIR is required: an absolute, run-owned directory.`);
  const resolved = path.resolve(raw);
  if (!path.isAbsolute(raw) || resolved.split(path.sep).filter(Boolean).length < 3) {
    throw new Error(`[${BENCH}] RUN_DIR must be an absolute path at least three levels deep.`);
  }
  return resolved;
}

/** Run ids are file- and email-safe; anything else is refused rather than escaped. */
export function assertRunId(runId: string): string {
  if (!/^[a-z0-9][a-z0-9-]{5,39}$/.test(runId)) {
    throw new Error(`[${BENCH}] run id must match [a-z0-9-]{6,40}.`);
  }
  return runId;
}

/** A stable RFC 4122 v4-shaped uuid from a label: the same run always names the same rows. */
export function uuidFrom(label: string): string {
  const hex = createHash('sha256').update(label).digest('hex');
  const variant = ((Number.parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export type RunIdentity = {
  runId: string;
  email: string;
  userId: string;
  brandId: string;
  decoyBrandId: string;
  brandName: string;
  roomName: string;
  accounts: Record<BenchPlatform | 'decoyInstagram', BenchAccount>;
};

export type BenchAccount = {
  platform: BenchPlatform;
  /** brand_profiles.integration_accounts_assets.id: what drafts stamp as platform_account_id. */
  id: string;
  integrationId: string;
  externalId: string;
  type: string;
  provider: 'meta' | 'tiktok';
  name: string;
  handle: string;
};

/** Every id this run will write, derived from the run id alone: a fresh, isolated fixture. */
export function runIdentity(runId: string): RunIdentity {
  assertRunId(runId);
  const id = (label: string) => uuidFrom(`${BENCH}:${runId}:${label}`);
  const account = (
    platform: BenchPlatform,
    key: string,
    provider: BenchAccount['provider'],
    type: string,
  ): BenchAccount => ({
    platform,
    id: id(`account:${key}`),
    integrationId: id(`integration:${provider}`),
    externalId: `bench-${key}-${runId}`,
    type,
    provider,
    name: `Bench ${key}`,
    handle: `@bench_v2_${key}`,
  });
  return {
    runId,
    email: `owner-${runId}@${BENCH_EMAIL_DOMAIN}`,
    userId: id('user'),
    brandId: id('brand'),
    decoyBrandId: id('decoy-brand'),
    brandName: `Organic V2 Bench ${runId}`,
    roomName: `Sala bench ${runId}`,
    accounts: {
      instagram: account('instagram', 'ig', 'meta', 'meta_instagram_account'),
      facebook: account('facebook', 'fb', 'meta', 'meta_page'),
      tiktok: account('tiktok', 'tt', 'tiktok', 'tiktok_user'),
      decoyInstagram: account('instagram', 'ig_decoy', 'meta', 'meta_instagram_account'),
    },
  };
}

export function isBenchEmail(email: string | null | undefined): boolean {
  return (
    typeof email === 'string' &&
    email.endsWith(`@${BENCH_EMAIL_DOMAIN}`) &&
    email.startsWith('owner-')
  );
}

/** YYYY-MM-DD of an instant, read on Bogotá's wall clock. */
export function bogotaDayId(instant: Date): string {
  return new Date(instant.getTime() + BOGOTA_OFFSET_MS).toISOString().slice(0, 10);
}

const addDays = (dayId: string, days: number) =>
  new Date(Date.parse(`${dayId}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * The next full Monday–Sunday week on Bogotá's calendar, strictly after today: never the
 * current week, so no slot can fall in the past whatever the hour (cases 5, 19, E6).
 */
export function nextBogotaWeek(now: Date): { start: string; days: string[] } {
  const today = bogotaDayId(now);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const daysToMonday = ((8 - weekday) % 7) + (weekday === 1 ? 7 : 0) || 7;
  const start = addDays(today, daysToMonday);
  return { start, days: Array.from({ length: 7 }, (_, i) => addDays(start, i)) };
}

export type PlannedSlot = {
  index: number;
  ref: string;
  dayId: string;
  platform: BenchPlatform;
  accountId: string;
  scheduledAt: string;
  caption: string;
  prompt: string;
};

const SUBJECTS = [
  'una taza de cerámica sobre madera clara',
  'manos amasando pan al amanecer',
  'una bicicleta azul frente a una pared amarilla',
  'hojas de café recién recogidas',
  'una mesa de mercado con frutas tropicales',
  'un cuaderno abierto junto a una ventana',
  'zapatillas blancas sobre adoquines',
] as const;

const CHANNEL_HOOK: Record<BenchPlatform, string> = {
  instagram: 'Plano cuadrado y cercano',
  facebook: 'Plano abierto con contexto',
  tiktok: 'Encuadre vertical con movimiento',
};

/** 7 days × 3 networks: 21 distinct slots, each on its declared account, at 10:00 in Bogotá. */
export function slotPlan(identity: RunIdentity, week: { days: string[] }): PlannedSlot[] {
  return week.days.flatMap((dayId, day) =>
    PLATFORMS.map((platform, p) => {
      const index = day * PLATFORMS.length + p;
      const subject = SUBJECTS[day] ?? SUBJECTS[0];
      return {
        index,
        ref: `pieza${index + 1}`,
        dayId,
        platform,
        accountId: identity.accounts[platform].id,
        scheduledAt: `${dayId}T${SLOT_LOCAL_TIME}:00${BOGOTA_OFFSET}`,
        caption: `Día ${day + 1}, ${platform}: ${subject}. Publicación de prueba del bench.`,
        prompt: `${CHANNEL_HOOK[platform]}: ${subject}, luz natural suave, sin texto.`,
      };
    }),
  );
}

// --- Spanish catalog --------------------------------------------------------------------------

export type Catalog = {
  /** The Spanish value at `namespace.path`; throws when the key is missing. */
  es(key: string, values?: Record<string, string | number>): string;
  /** The English value of the same key, so a spec can assert it is absent. */
  en(key: string, values?: Record<string, string | number>): string;
};

type Tree = { [key: string]: string | Tree };

function lookup(tree: Tree, dotted: string[]): string | undefined {
  let node: string | Tree | undefined = tree;
  for (const part of dotted) {
    if (!node || typeof node === 'string') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

/** ICU-lite: `{name}` substitution only. Plural/select keys are refused, not guessed. */
function format(template: string, values?: Record<string, string | number>): string {
  if (/\{\s*\w+\s*,\s*(plural|select)/.test(template)) {
    throw new Error(`[${BENCH}] catalog value needs ICU formatting; select it another way.`);
  }
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    values && name in values ? String(values[name]) : match,
  );
}

/**
 * Catalogs live at `messages/<namespace>/<locale>.json`; a key is `namespace.path.to.key`. The
 * spec selects by these values, so an English leak fails a locator instead of passing quietly.
 */
export function loadCatalog(messagesDir: string): Catalog {
  const cache = new Map<string, Tree>();
  const tree = (namespace: string, locale: 'es' | 'en'): Tree => {
    const file = path.join(messagesDir, namespace, `${locale}.json`);
    const cached = cache.get(file);
    if (cached) return cached;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Tree;
    cache.set(file, parsed);
    return parsed;
  };
  const resolve = (locale: 'es' | 'en', key: string, values?: Record<string, string | number>) => {
    const [namespace, ...rest] = key.split('.');
    if (!namespace || rest.length === 0) throw new Error(`[${BENCH}] bad catalog key: ${key}`);
    const value = lookup(tree(namespace, locale), rest);
    if (value === undefined) throw new Error(`[${BENCH}] missing ${locale} catalog key: ${key}`);
    return format(value, values);
  };
  return {
    es: (key, values) => resolve('es', key, values),
    en: (key, values) => resolve('en', key, values),
  };
}

// --- Synthetic media ---------------------------------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A solid-colour RGB PNG with a darker band, so two stills of one colour still differ in shape. */
export function solidPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(2, 9); // colour type: truecolour
  const row = Buffer.alloc(1 + width * 3);
  const band = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) {
    row.set(rgb, 1 + x * 3);
    band.set(
      rgb.map((v) => Math.floor(v / 2)),
      1 + x * 3,
    );
  }
  const raw = Buffer.concat(
    Array.from({ length: height }, (_, y) => (Math.floor(y / 64) % 4 === 0 ? band : row)),
  );
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A deterministic colour per label: the fake generator's output differs for every node. */
export function colourFor(label: string): [number, number, number] {
  const digest = createHash('sha256').update(label).digest();
  return [digest[0] ?? 0, digest[1] ?? 0, digest[2] ?? 0];
}
