import { readFileSync, statfsSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { z } from 'zod';

export const localMusicOrigin = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      url.pathname === '/' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  }, 'Music browser acceptance requires explicit local HTTP origins.');
const privatePath = z.string().refine(isAbsolute);
const dayId = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Use an actual calendar day.');
const configSchema = z
  .object({
    frontendUrl: localMusicOrigin,
    apiUrl: localMusicOrigin,
    supabaseUrl: localMusicOrigin,
    fixtureFile: privatePath,
    storageState: privatePath,
    tokenFile: privatePath,
    outputDir: privatePath,
  })
  .strict();
const placementSchema = z
  .object({
    draftId: z.string().uuid(),
    accountId: z.string().uuid(),
    platform: z.enum(['instagram', 'tiktok']),
    origin: z.enum(['manual', 'teammate', 'agent']),
    trackIds: z.tuple([z.string().regex(/^\d+$/), z.string().regex(/^\d+$/)]),
    allowApproveSchedule: z.boolean().default(false),
    alternateAccountId: z.string().uuid().optional(),
    duplicateToDay: dayId.optional(),
  })
  .strict()
  .refine(
    (placement) => placement.trackIds[0] !== placement.trackIds[1],
    'Use two different real tracks.',
  )
  .refine(
    (placement) => placement.alternateAccountId !== placement.accountId,
    'The alternate account must differ from the current account.',
  );
export const musicBrowserFixtureSchema = z
  .object({
    isolatedLocal: z.literal(true),
    requireFullCoverage: z.boolean().default(true),
    brandId: z.string().uuid(),
    placements: z.array(placementSchema).min(1).max(6),
    groups: z
      .array(
        z
          .object({
            instagramDraftId: z.string().uuid(),
            tiktokDraftId: z.string().uuid(),
          })
          .strict(),
      )
      .max(3)
      .default([]),
  })
  .strict()
  .superRefine((fixture, context) => {
    const ids = new Set(fixture.placements.map((placement) => placement.draftId));
    if (ids.size !== fixture.placements.length)
      context.addIssue({ code: 'custom', message: 'Placement IDs must be unique.' });
    for (const group of fixture.groups) {
      const instagram = fixture.placements.find(
        (placement) => placement.draftId === group.instagramDraftId,
      );
      const tiktok = fixture.placements.find(
        (placement) => placement.draftId === group.tiktokDraftId,
      );
      if (instagram?.platform !== 'instagram' || tiktok?.platform !== 'tiktok')
        context.addIssue({
          code: 'custom',
          message: 'A group must reference declared Instagram and TikTok placements.',
        });
      if (instagram?.allowApproveSchedule || tiktok?.allowApproveSchedule)
        context.addIssue({
          code: 'custom',
          message: 'The approval fixture must be a separate lone placement.',
        });
    }
    if (!fixture.requireFullCoverage) return;
    for (const origin of ['manual', 'teammate', 'agent']) {
      if (!fixture.placements.some((placement) => placement.origin === origin))
        context.addIssue({
          code: 'custom',
          message: `Full coverage requires a real ${origin} draft.`,
        });
    }
    if (!fixture.groups.length)
      context.addIssue({
        code: 'custom',
        message: 'Full coverage requires a real Instagram/TikTok group.',
      });
    if (!fixture.placements.some((placement) => placement.alternateAccountId))
      context.addIssue({
        code: 'custom',
        message: 'Full coverage requires an eligible alternate account.',
      });
    if (!fixture.placements.some((placement) => placement.duplicateToDay))
      context.addIssue({
        code: 'custom',
        message: 'Full coverage requires an explicit local duplicate target day.',
      });
    if (!fixture.placements.some((placement) => placement.allowApproveSchedule))
      context.addIssue({
        code: 'custom',
        message: 'Full coverage requires an explicitly approved far-future lone schedule fixture.',
      });
  });
export type MusicBrowserPlacement = z.infer<typeof placementSchema>;

function readJson(file: string): unknown {
  if (statSync(file).size > 1024 ** 2) throw new Error('Bench input exceeds one MiB.');
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

export function musicBrowserInputs() {
  const path = process.env.ORGANIC_MUSIC_BROWSER_CONFIG;
  if (!path || !isAbsolute(path))
    throw new Error(
      'Use organic:music:browser:bench with an explicit local fixture and private auth files.',
    );
  const config = configSchema.parse(readJson(path));
  const storage = statfsSync(config.outputDir);
  if (storage.bavail * storage.bsize < 50 * 1024 ** 3)
    throw new Error('Browser acceptance requires at least 50 GiB free.');
  const fixture = musicBrowserFixtureSchema.parse(readJson(config.fixtureFile));
  for (const file of [config.storageState, config.tokenFile]) {
    if ((statSync(file).mode & 0o077) !== 0)
      throw new Error('Browser auth state and token files must be private (0600).');
  }
  const browserState = z
    .object({
      cookies: z.array(z.object({ domain: z.string() })),
      origins: z.array(z.object({ origin: localMusicOrigin })).optional(),
    })
    .parse(readJson(config.storageState));
  if (
    browserState.cookies.some(
      ({ domain }) =>
        !['localhost', '127.0.0.1', '::1', '[::1]'].includes(domain.replace(/^\./, '')),
    )
  ) {
    throw new Error('The supplied browser state contains hosted cookies.');
  }
  if (statSync(config.tokenFile).size > 16_384) throw new Error('Token file exceeds 16 KiB.');
  const token = readFileSync(config.tokenFile, 'utf8').trim();
  const payload: unknown = JSON.parse(
    Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
  );
  const session = z.object({ iss: z.string().url(), sub: z.string().uuid() }).parse(payload);
  const issuer = session.iss;
  if (new URL(issuer).origin !== new URL(config.supabaseUrl).origin)
    throw new Error('The access token belongs to another Supabase host.');
  const databaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!databaseKey)
    throw new Error('A local SUPABASE_SERVICE_ROLE_KEY is required to verify persisted fixtures.');
  return { config, fixture, token, userId: session.sub, databaseKey };
}
