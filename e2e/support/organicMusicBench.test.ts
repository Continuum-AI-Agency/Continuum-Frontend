import { describe, expect, it } from 'bun:test';
import { musicBrowserFixtureSchema } from './organicMusicBench';

const id = (value: number) => `11111111-1111-4111-8111-${String(value).padStart(12, '0')}`;
const placement = (
  value: number,
  platform: 'instagram' | 'tiktok',
  origin: 'manual' | 'agent' | 'teammate',
) => ({
  draftId: id(value),
  accountId: id(platform === 'instagram' ? 20 : 21),
  platform,
  origin,
  trackIds: ['123', '456'],
});
const fixture = () => ({
  isolatedLocal: true,
  brandId: id(1),
  placements: [
    {
      ...placement(2, 'instagram', 'manual'),
      alternateAccountId: id(22),
      duplicateToDay: '2026-11-13',
    },
    placement(3, 'tiktok', 'teammate'),
    { ...placement(4, 'instagram', 'agent'), allowApproveSchedule: true },
  ],
  groups: [{ instagramDraftId: id(2), tiktokDraftId: id(3) }],
});

describe('real music browser fixture admission', () => {
  it('requires every declared release case by default', () => {
    expect(musicBrowserFixtureSchema.parse(fixture()).requireFullCoverage).toBe(true);
    for (const missing of ['manual', 'agent', 'teammate'] as const) {
      const value = fixture();
      value.placements = value.placements.filter((row) => row.origin !== missing);
      expect(musicBrowserFixtureSchema.safeParse(value).success).toBe(false);
    }
    for (const override of [
      { groups: [] },
      { placements: [placement(2, 'instagram', 'manual')] },
    ]) {
      expect(musicBrowserFixtureSchema.safeParse({ ...fixture(), ...override }).success).toBe(
        false,
      );
    }
  });
  it('rejects an omitted alternate account, duplicate day or approved schedule fixture', () => {
    for (const field of ['alternateAccountId', 'duplicateToDay', 'allowApproveSchedule'] as const) {
      const value = fixture();
      const placements = value.placements.map((row) =>
        Object.fromEntries(Object.entries(row).filter(([key]) => key !== field)),
      );
      expect(musicBrowserFixtureSchema.safeParse({ ...value, placements }).success).toBe(false);
    }
  });
  it('allows an explicitly partial local fixture while retaining the coverage mode', () => {
    const parsed = musicBrowserFixtureSchema.parse({
      isolatedLocal: true,
      requireFullCoverage: false,
      brandId: id(1),
      placements: [placement(2, 'instagram', 'manual')],
    });
    expect(parsed.requireFullCoverage).toBe(false);
    expect(parsed.groups).toEqual([]);
  });
  it('binds groups to declared platform rows and refuses an implicit group schedule', () => {
    const value = fixture();
    for (const groups of [
      [{ instagramDraftId: id(3), tiktokDraftId: id(2) }],
      [{ instagramDraftId: id(5), tiktokDraftId: id(3) }],
      [{ instagramDraftId: id(4), tiktokDraftId: id(3) }],
    ])
      expect(musicBrowserFixtureSchema.safeParse({ ...value, groups }).success).toBe(false);
  });
  it('refuses duplicate placement identities and reselecting the current account as an alternate', () => {
    const value = fixture();
    expect(
      musicBrowserFixtureSchema.safeParse({
        ...value,
        placements: [...value.placements, value.placements[0]],
      }).success,
    ).toBe(false);
    expect(
      musicBrowserFixtureSchema.safeParse({
        ...value,
        placements: value.placements.map((row) => ({ ...row, alternateAccountId: row.accountId })),
      }).success,
    ).toBe(false);
  });
  it('refuses a normalized-but-nonexistent duplicate day', () => {
    const value = fixture();
    value.placements[0] = { ...value.placements[0], duplicateToDay: '2026-02-30' };
    expect(musicBrowserFixtureSchema.safeParse(value).success).toBe(false);
  });
});
