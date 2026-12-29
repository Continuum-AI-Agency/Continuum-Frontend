import {
  organicAudioCatalogResponseSchema,
  organicAudioSelectionSchema,
  publishOptionsByPlatformSchema,
} from '@continuum/contracts';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createBenchRecorder } from './support/benchRecorder';
import { type MusicBrowserPlacement, musicBrowserInputs } from './support/organicMusicBench';

const { config, fixture, token, userId, databaseKey } = musicBrowserInputs();
const rec = createBenchRecorder('organic-music-browser', [
  'Real existing isolated local store, authenticated HTTP and Planner DOM; no mocked responses or route interception.',
  'Provider publishing, audible output and global poller cadence are UNRUN by this local suite.',
  'Full coverage requires explicit author, alternate-account, duplicate, group and far-future approval fixtures. Partial fixture runs name their skipped cases.',
]);
function musicStep<T>(name: string, run: () => Promise<T>): Promise<T> {
  return rec.step(name, () => test.step(name, run));
}

let completed = 0;
let completedGroups = 0;

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
async function api(
  method: string,
  route: string,
  body?: unknown,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const response = await fetch(new URL(route, config.apiUrl), {
    method,
    redirect: 'error',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, data: object(await response.json()) };
}
const pathFor = (placement: MusicBrowserPlacement) =>
  `/api/organic/calendar/drafts/${placement.draftId}`;
async function read(placement: MusicBrowserPlacement) {
  const query = new URLSearchParams({
    select: '*',
    id: `eq.${placement.draftId}`,
    brand_id: `eq.${fixture.brandId}`,
  });
  const response = await fetch(`${config.supabaseUrl}/rest/v1/organic_calendar_drafts?${query}`, {
    headers: {
      apikey: databaseKey,
      Authorization: `Bearer ${databaseKey}`,
      'Accept-Profile': 'organic',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  expect(response.status).toBe(200);
  const rows: unknown = await response.json();
  expect(Array.isArray(rows) && rows.length === 1).toBe(true);
  const row = object(Array.isArray(rows) ? rows[0] : null);
  expect(row.brand_id).toBe(fixture.brandId);
  expect(row.platform_account_id).toBe(placement.accountId);
  expect(row.platform).toBe(placement.platform);
  expect(row.platform_post_id ?? null).toBeNull();
  expect(row.published_at ?? null).toBeNull();
  return row;
}
function audioOf(row: Record<string, unknown>, placement: MusicBrowserPlacement) {
  const block = object(object(object(row.content_json).publishOptions)[placement.platform]);
  return block.audio === undefined ? undefined : organicAudioSelectionSchema.parse(block.audio);
}
function fieldsSaved(page: Page, placement: MusicBrowserPlacement) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).origin === new URL(config.apiUrl).origin &&
      new URL(response.url()).pathname === `${pathFor(placement)}/fields` &&
      response.request().method() === 'PATCH' &&
      response.ok(),
  );
}
async function open(page: Page, placement: MusicBrowserPlacement) {
  await page.goto(`/organic?tab=planner&draftId=${placement.draftId}`, {
    waitUntil: 'domcontentloaded',
  });
  await expect(page.locator('[data-planner-music]')).toBeVisible({ timeout: 60_000 });
  const frame = page.locator('[data-plan-platform]');
  await expect(frame).toHaveAttribute('data-plan-platform', /^(instagram|tiktok)$/);
  if ((await frame.getAttribute('data-plan-platform')) !== placement.platform) {
    await page
      .getByRole('button', {
        name: placement.platform === 'instagram' ? 'Instagram' : 'TikTok',
        exact: true,
      })
      .last()
      .click();
  }
  await expect(frame).toHaveAttribute('data-plan-platform', placement.platform);
}
async function openMusic(page: Page, placement: MusicBrowserPlacement) {
  const response = page.waitForResponse(
    (value) =>
      new URL(value.url()).origin === new URL(config.apiUrl).origin &&
      new URL(value.url()).pathname === '/api/organic/audio/search' &&
      value.ok(),
  );
  await page
    .locator('[data-planner-music]')
    .getByRole('button', { name: /^(Add|Change) music$/ })
    .click();
  const catalogResponse = await response;
  const query = new URL(catalogResponse.url()).searchParams;
  expect(query.get('brandId')).toBe(fixture.brandId);
  expect(query.get('accountId')).toBe(placement.accountId);
  const catalog = organicAudioCatalogResponseSchema.parse(await catalogResponse.json());
  expect(catalog.settings.enabled).toBe(true);
  expect(catalog.eligibility.eligible).toBe(true);
  const sheet = page.getByRole('dialog', {
    name: `Music for this ${placement.platform === 'instagram' ? 'Reel' : 'video'}`,
  });
  await expect(sheet.getByRole('list', { name: 'Music tracks' })).toBeVisible();
  return { sheet, catalog };
}

async function setSongVolume(page: Page, sheet: Locator, value: number) {
  const slider = sheet.getByRole('slider', { name: 'Song volume', exact: true });
  await slider.focus();
  await page.keyboard.press('End');
  for (let n = 100; n > value; n--) await page.keyboard.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuenow', String(value));
}

async function chooseTrack(page: Page, placement: MusicBrowserPlacement, audioId: string) {
  const { sheet, catalog } = await openMusic(page, placement);
  const track = catalog.tracks.find((item) => item.audioId === audioId);
  expect(track, 'A selected fixture track must be in this account’s real catalog.').toBeTruthy();
  if (!track) throw new Error('The fixture track is no longer selectable.');
  const save = fieldsSaved(page, placement);
  await sheet
    .getByRole('list', { name: 'Music tracks' })
    .getByRole('button')
    .filter({ hasText: track.title })
    .first()
    .click();
  await save;
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  expect(audioOf(await read(placement), placement)?.audioId).toBe(audioId);
}

async function brandRows() {
  const query = new URLSearchParams({
    select: '*',
    brand_id: `eq.${fixture.brandId}`,
    limit: '100',
  });
  const response = await fetch(`${config.supabaseUrl}/rest/v1/organic_calendar_drafts?${query}`, {
    headers: {
      apikey: databaseKey,
      Authorization: `Bearer ${databaseKey}`,
      'Accept-Profile': 'organic',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  expect(response.status).toBe(200);
  const rows: unknown = await response.json();
  expect(Array.isArray(rows)).toBe(true);
  if (!Array.isArray(rows) || rows.length >= 100)
    throw new Error('The isolated browser brand must contain fewer than 100 rows.');
  return rows.map(object);
}

test.describe.configure({ mode: 'serial' });
test.afterAll(() => {
  for (const origin of ['manual', 'teammate', 'agent']) {
    if (!fixture.placements.some((placement) => placement.origin === origin))
      rec.record(
        `${origin} draft browser cases`,
        'SKIP',
        'No explicit isolated local fixture for this author path.',
      );
  }
  if (!fixture.groups.length)
    rec.record('Instagram/TikTok grouped isolation', 'SKIP', 'No explicit real local group.');
  if (!fixture.placements.some((placement) => placement.alternateAccountId))
    rec.record('account retarget browser case', 'SKIP', 'No eligible alternate-account fixture.');
  if (!fixture.placements.some((placement) => placement.duplicateToDay))
    rec.record('duplication browser case', 'SKIP', 'No explicit duplicate target day.');
  if (!fixture.requireFullCoverage)
    rec.record(
      'full release coverage admission',
      'SKIP',
      'Explicit partial-fixture run; do not treat this as the full release gate.',
    );
  if (completed !== fixture.placements.length)
    rec.record(
      'every declared placement completed',
      'FAIL',
      `${completed}/${fixture.placements.length}`,
    );
  if (completedGroups !== fixture.groups.length)
    rec.record(
      'every declared group completed',
      'FAIL',
      `${completedGroups}/${fixture.groups.length}`,
    );
  if (
    fixture.requireFullCoverage &&
    completed === fixture.placements.length &&
    completedGroups === fixture.groups.length
  )
    rec.record('full local Planner music browser coverage', 'PASS');
  rec.print();
});

for (const placement of fixture.placements) {
  test(`${placement.origin} ${placement.platform}: music selection, persistence and removal`, async ({
    page,
  }) => {
    // One placement took 115s before its final reload; individual actions stay bounded.
    test.setTimeout(180_000);
    const initial = await read(placement);
    expect(initial.status).toBe('draft');
    expect(audioOf(initial, placement)).toBeUndefined();
    const slot = object(initial.slot_data);
    const author = object(slot.draftSnapshot).origin ?? slot.origin;
    if (placement.origin === 'manual') expect(author).toBe('manual');
    if (placement.origin === 'agent') expect(['agent', 'mcp']).toContain(author);
    if (placement.origin === 'teammate') expect(initial.user_id).not.toBe(userId);
    if (placement.allowApproveSchedule) {
      expect(initial.group_id ?? null).toBeNull();
      expect(Date.parse(String(initial.scheduled_date))).toBeGreaterThan(
        Date.now() + 30 * 86_400_000,
      );
    } else expect(initial.scheduled_date ?? null).toBeNull();
    const initialOptions = publishOptionsByPlatformSchema.parse(
      object(initial.content_json).publishOptions ?? {},
    );
    let selected = false;
    try {
      await musicStep(
        `${placement.origin}/${placement.platform}: select and change real tracks`,
        async () => {
          await open(page, placement);
          const { sheet, catalog } = await openMusic(page, placement);
          for (const audioId of placement.trackIds) {
            const track = catalog.tracks.find((item) => item.audioId === audioId);
            expect(
              track,
              'Fixture track must be present in the actual account catalog.',
            ).toBeTruthy();
            if (!track) throw new Error('The fixture track is not currently selectable.');
            const save = fieldsSaved(page, placement);
            await sheet
              .getByRole('list', { name: 'Music tracks' })
              .getByRole('button')
              .filter({ hasText: track.title })
              .first()
              .click();
            selected = true;
            await save;
            const persisted = audioOf(await read(placement), placement);
            expect(persisted?.audioId).toBe(audioId);
            expect(persisted?.accountId).toBe(placement.accountId);
            expect(persisted?.songVolume).toBe(100);
            expect(persisted?.videoVolume).toBe(100);
            expect(persisted?.selectedBy).toBeTruthy();
            expect(persisted?.selectedAt).toBeTruthy();
          }
          await sheet.getByRole('button', { name: 'Close', exact: true }).click();
          await open(page, placement);
          await expect(page.locator('[data-planner-music] [data-music-summary]')).toContainText(
            catalog.tracks.find((track) => track.audioId === placement.trackIds[1])?.title ?? '',
          );
        },
      );

      await musicStep(
        `${placement.origin}/${placement.platform}: failed save stays visible and retries before approval`,
        async () => {
          const before = audioOf(await read(placement), placement);
          const { sheet } = await openMusic(page, placement);
          const requestFailed = page.waitForEvent('requestfailed', {
            predicate: (request) =>
              new URL(request.url()).origin === new URL(config.apiUrl).origin &&
              new URL(request.url()).pathname === `${pathFor(placement)}/fields` &&
              request.method() === 'PATCH',
          });
          await page.context().setOffline(true);
          try {
            await setSongVolume(page, sheet, 43);
            await requestFailed;
            await expect(page.getByText('Change not saved', { exact: true }).last()).toBeVisible();
            expect(audioOf(await read(placement), placement)).toEqual(before);
            await expect(
              sheet.getByRole('slider', { name: 'Song volume', exact: true }),
            ).toHaveAttribute('aria-valuenow', '43');
          } finally {
            await page.context().setOffline(false);
          }
          const retried = fieldsSaved(page, placement);
          await sheet.getByRole('button', { name: 'Close', exact: true }).click();
          // Leaving the preview invokes its real unmount flush of the retained failed edit.
          await page.getByRole('button', { name: 'Close preview', exact: true }).click();
          await retried;
          await expect
            .poll(async () => audioOf(await read(placement), placement)?.songVolume)
            .toBe(43);
          await open(page, placement);
          const reopened = await openMusic(page, placement);
          await expect(
            reopened.sheet.getByRole('slider', { name: 'Song volume', exact: true }),
          ).toHaveAttribute('aria-valuenow', '43');
          await reopened.sheet.getByRole('button', { name: 'Close', exact: true }).click();
        },
      );

      await musicStep(
        `${placement.origin}/${placement.platform}: concurrent tab display follows the accepted server version`,
        async () => {
          const second = await page.context().newPage();
          try {
            await open(second, placement);
            const secondEditor = await openMusic(second, placement);
            const before = await read(placement);
            const firstEditor = await openMusic(page, placement);
            const firstSave = fieldsSaved(page, placement);
            await firstEditor.sheet
              .getByRole('button', { name: 'Background', exact: true })
              .click();
            await firstSave;
            await firstEditor.sheet.getByRole('button', { name: 'Close', exact: true }).click();
            const concurrentResponse = second.waitForResponse(
              (response) =>
                new URL(response.url()).origin === new URL(config.apiUrl).origin &&
                new URL(response.url()).pathname === `${pathFor(placement)}/fields` &&
                response.request().method() === 'PATCH',
            );
            await secondEditor.sheet.getByRole('button', { name: 'Balanced', exact: true }).click();
            const response = await concurrentResponse;
            const sent = object(response.request().postDataJSON());
            if (sent.expected_updated_at === before.updated_at) {
              expect(response.status()).toBe(409);
              await expect(
                second.getByText('This post changed elsewhere', { exact: true }).last(),
              ).toBeVisible();
              expect(audioOf(await read(placement), placement)?.songVolume).toBe(30);
            } else {
              expect(
                response.status(),
                'A tab that refreshed its version may save its new explicit choice.',
              ).toBe(200);
              expect(audioOf(await read(placement), placement)?.songVolume).toBe(70);
            }
            await open(second, placement);
            const restored = await openMusic(second, placement);
            await expect(
              restored.sheet.getByRole('slider', { name: 'Song volume', exact: true }),
            ).toHaveAttribute(
              'aria-valuenow',
              String(audioOf(await read(placement), placement)?.songVolume),
            );
            await restored.sheet.getByRole('button', { name: 'Close', exact: true }).click();
          } finally {
            await second.close();
          }
          await open(page, placement);
        },
      );

      await musicStep(
        `${placement.origin}/${placement.platform}: rapid volume edits persist after reload`,
        async () => {
          const { sheet } = await openMusic(page, placement);
          const save = fieldsSaved(page, placement);
          await sheet.getByRole('slider', { name: 'Song volume', exact: true }).focus();
          await page.keyboard.press('Home');
          await page.keyboard.press('ArrowRight');
          await page.keyboard.press('ArrowRight');
          await page.keyboard.press('ArrowRight');
          const expectedVolume = placement.platform === 'instagram' ? 4 : 3;
          await sheet.getByRole('slider', { name: 'Original video volume', exact: true }).focus();
          await page.keyboard.press('Home');
          await page.keyboard.press('ArrowRight');
          await page.keyboard.press('ArrowRight');
          const expectedVideoVolume = placement.platform === 'instagram' ? 3 : 2;
          await expect(
            sheet.getByRole('slider', { name: 'Song volume', exact: true }),
          ).toHaveAttribute('aria-valuenow', String(expectedVolume));
          if (placement.allowApproveSchedule) {
            // Explicit fixture opt-in only; far-future, lone LOCAL placement cannot be due.
            await sheet.getByRole('button', { name: 'Close', exact: true }).click();
            const approval = page.waitForResponse(
              (response) =>
                new URL(response.url()).origin === new URL(config.apiUrl).origin &&
                new URL(response.url()).pathname === `${pathFor(placement)}/group/approve` &&
                response.request().method() === 'POST',
            );
            await page.getByRole('button', { name: /^Approve & schedule/ }).click();
            expect((await approval).ok()).toBe(true);
            await expect.poll(async () => (await read(placement)).status).toBe('scheduled');
            rec.record(
              `${placement.origin}/${placement.platform}: rapid edit flushed before explicit local approve/schedule`,
              'PASS',
            );
          } else {
            await sheet.getByRole('button', { name: 'Close', exact: true }).click();
            rec.record(
              `${placement.origin}/${placement.platform}: rapid-edit approval flush`,
              'SKIP',
              'Fixture does not explicitly authorize local approve/schedule.',
            );
          }
          await save;
          await expect
            .poll(async () => {
              const persisted = audioOf(await read(placement), placement);
              return [persisted?.songVolume, persisted?.videoVolume];
            })
            .toEqual([expectedVolume, expectedVideoVolume]);
          await open(page, placement);
          const reopened = await openMusic(page, placement);
          await expect(
            reopened.sheet.getByRole('slider', { name: 'Song volume', exact: true }),
          ).toHaveAttribute('aria-valuenow', String(expectedVolume));
          await expect(
            reopened.sheet.getByRole('slider', { name: 'Original video volume', exact: true }),
          ).toHaveAttribute('aria-valuenow', String(expectedVideoVolume));
          if (placement.allowApproveSchedule) {
            const revokeApproval = fieldsSaved(page, placement);
            await reopened.sheet.getByRole('button', { name: 'Balanced', exact: true }).click();
            await revokeApproval;
            await expect.poll(async () => (await read(placement)).status).toBe('draft');
            expect((await read(placement)).scheduled_date).toBe(initial.scheduled_date);
            rec.record(
              `${placement.origin}/${placement.platform}: changing scheduled music requires reapproval`,
              'PASS',
            );
          }
          await reopened.sheet.getByRole('button', { name: 'Close', exact: true }).click();
        },
      );

      await musicStep(
        `${placement.origin}/${placement.platform}: incompatible format clears music and requires reselection`,
        async () => {
          await open(page, placement);
          const formatSaved = fieldsSaved(page, placement);
          await page.getByRole('button', { name: 'Change format', exact: true }).click();
          await page.getByRole('menuitem', { name: /^Post(?:\s|$)/ }).click();
          await formatSaved;
          const changed = await read(placement);
          expect(audioOf(changed, placement)).toBeUndefined();
          expect(changed.status).toBe('draft');
          expect(changed.scheduled_date).toBe(initial.scheduled_date);
          await open(page, placement);
          await expect(page.locator('[data-plan-platform]')).toHaveAttribute(
            'data-plan-format',
            'POST',
          );
          await expect(
            page
              .locator('[data-planner-music]')
              .getByRole('button', { name: 'Add music', exact: true }),
          ).toBeDisabled();
          const reelSaved = fieldsSaved(page, placement);
          await page.getByRole('button', { name: 'Change format', exact: true }).click();
          await page.getByRole('menuitem', { name: /^Reel(?:\s|$)/ }).click();
          await reelSaved;
          await open(page, placement);
          await expect(
            page
              .locator('[data-planner-music]')
              .getByRole('button', { name: 'Add music', exact: true }),
          ).toBeEnabled();
          await chooseTrack(page, placement, placement.trackIds[1]);
        },
      );

      if (placement.alternateAccountId) {
        await musicStep(
          `${placement.origin}/${placement.platform}: account change clears its bound track`,
          async () => {
            const alternate = placement.alternateAccountId;
            if (!alternate) throw new Error('Missing declared alternate account.');
            await open(page, placement);
            const accountSave = fieldsSaved(page, placement);
            await page.locator('[data-review-identity] button[data-account-id]').click();
            await page
              .getByRole('radio')
              .and(page.locator(`[data-account-id="${alternate}"]`))
              .click();
            await accountSave;
            const changed = await read({ ...placement, accountId: alternate });
            expect(audioOf(changed, placement)).toBeUndefined();
            expect(changed.status).toBe('draft');
            expect(changed.scheduled_date).toBe(initial.scheduled_date);
            await open(page, placement);
            await expect(
              page.locator('[data-review-identity] button[data-account-id]'),
            ).toHaveAttribute('data-account-id', alternate);
            await expect(page.locator('[data-planner-music] [data-music-summary]')).toHaveCount(0);
            const restored = fieldsSaved(page, placement);
            await page.locator('[data-review-identity] button[data-account-id]').click();
            await page
              .getByRole('radio')
              .and(page.locator(`[data-account-id="${placement.accountId}"]`))
              .click();
            await restored;
            await open(page, placement);
            expect(audioOf(await read(placement), placement)).toBeUndefined();
            await chooseTrack(page, placement, placement.trackIds[1]);
          },
        );
      }

      if (placement.duplicateToDay) {
        await musicStep(
          `${placement.origin}/${placement.platform}: duplicate persists without account-bound music`,
          async () => {
            const before = await brandRows();
            const ids = new Set(before.map((row) => row.id));
            const day = new Date(`${placement.duplicateToDay}T12:00:00Z`);
            expect(Number.isNaN(day.getTime())).toBe(false);
            const monday = new Date();
            monday.setUTCHours(0, 0, 0, 0);
            monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
            const week = Math.floor((day.getTime() - monday.getTime()) / (7 * 86_400_000));
            expect(
              week,
              'The declared duplicate day must be in this or the next two visible weeks.',
            ).toBeGreaterThanOrEqual(0);
            expect(week).toBeLessThanOrEqual(2);
            await open(page, placement);
            await page.getByRole('button', { name: 'Post actions', exact: true }).click();
            await page.getByRole('menuitem', { name: /^Duplicate/ }).hover();
            await expect(page.getByRole('button', { name: 'Clone', exact: true })).toBeVisible();
            for (let index = 0; index < week; index++)
              await page.getByRole('button', { name: 'Next week', exact: true }).click();
            await page
              .getByRole('button', {
                name: `${day.toLocaleString('en-US', { weekday: 'short', timeZone: 'UTC' })} ${day.getUTCDate()}`,
                exact: true,
              })
              .click();
            await page.getByRole('button', { name: 'Clone', exact: true }).click();
            await expect
              .poll(async () => (await brandRows()).filter((row) => !ids.has(row.id)).length, {
                timeout: 30_000,
              })
              .toBe(1);
            const clone = (await brandRows()).find((row) => !ids.has(row.id));
            expect(clone).toBeTruthy();
            if (!clone || typeof clone.id !== 'string')
              throw new Error('No persisted duplicate was found.');
            expect(clone.status).toBe('draft');
            expect(clone.platform).toBe(placement.platform);
            for (const options of [
              object(clone.content_json).publishOptions,
              object(object(clone.slot_data).draftSnapshot).publishOptions,
            ]) {
              for (const platform of ['instagram', 'tiktok'])
                expect(object(object(options)[platform]).audio).toBeUndefined();
            }
            expect(clone.platform_post_id ?? null).toBeNull();
            expect(clone.published_at ?? null).toBeNull();
            rec.record(
              'retained inert local duplicate',
              'PASS',
              `draftId=${clone.id}; no deletion or publication performed.`,
            );
            await open(page, { ...placement, draftId: clone.id });
            await expect(page.locator('[data-planner-music] [data-music-summary]')).toHaveCount(0);
            await open(page, placement);
            expect(audioOf(await read(placement), placement)?.audioId).toBe(placement.trackIds[1]);
          },
        );
      }

      await musicStep(
        `${placement.origin}/${placement.platform}: real stale-save version refused`,
        async () => {
          const row = await read(placement);
          const options = publishOptionsByPlatformSchema.parse(
            object(row.content_json).publishOptions,
          );
          const selectedAudio = audioOf(row, placement);
          if (!selectedAudio) throw new Error('No persisted selection for the concurrency case.');
          const changed = {
            ...options,
            [placement.platform]: {
              ...options[placement.platform],
              audio: { ...selectedAudio, songVolume: 41 },
            },
          };
          const first = await api('PATCH', `${pathFor(placement)}/fields`, {
            expected_updated_at: row.updated_at,
            publishOptions: changed,
          });
          expect(first.status).toBe(200);
          const stale = await api('PATCH', `${pathFor(placement)}/fields`, {
            expected_updated_at: row.updated_at,
            publishOptions: options,
          });
          expect(stale.status).toBe(409);
          expect(audioOf(await read(placement), placement)?.songVolume).toBe(41);
        },
      );

      await musicStep(
        `${placement.origin}/${placement.platform}: removal reloads without losing other options`,
        async () => {
          await open(page, placement);
          const save = fieldsSaved(page, placement);
          await page
            .locator('[data-planner-music]')
            .getByRole('button', { name: 'Remove music', exact: true })
            .click();
          await save;
          const row = await read(placement);
          expect(audioOf(row, placement)).toBeUndefined();
          expect(row.status).toBe('draft');
          const after = publishOptionsByPlatformSchema.parse(
            object(row.content_json).publishOptions ?? {},
          );
          expect(after).toEqual({
            ...initialOptions,
            [placement.platform]: initialOptions[placement.platform] ?? {},
          });
          await open(page, placement);
          await expect(
            page
              .locator('[data-planner-music]')
              .getByRole('button', { name: 'Add music', exact: true }),
          ).toBeVisible();
          selected = false;
        },
      );
      completed++;
    } finally {
      if (selected) {
        // Reversible cleanup touches only the explicit local placement, without deleting data.
        const latest = await read(placement);
        const cleanup = await api('PATCH', `${pathFor(placement)}/fields`, {
          expected_updated_at: latest.updated_at,
          publishOptions: initialOptions,
          accountId: placement.accountId,
          format: 'Reel',
        });
        expect(
          cleanup.status,
          'The explicit local fixture must be returned to draft with no music.',
        ).toBe(200);
      }
    }
  });
}

for (const group of fixture.groups) {
  test(`grouped Instagram/TikTok: each placement retains its own music and status`, async ({
    page,
  }) => {
    const instagram = fixture.placements.find(
      (placement) => placement.draftId === group.instagramDraftId,
    );
    const tiktok = fixture.placements.find(
      (placement) => placement.draftId === group.tiktokDraftId,
    );
    if (!instagram || !tiktok) throw new Error('The group must reference declared placements.');
    const first = await read(instagram);
    const second = await read(tiktok);
    expect(typeof first.group_id).toBe('string');
    expect(first.group_id).toBe(second.group_id);
    for (const [row, placement] of [
      [first, instagram],
      [second, tiktok],
    ] as const) {
      expect(row.status).toBe('draft');
      expect(row.scheduled_date ?? null).toBeNull();
      expect(audioOf(row, placement)).toBeUndefined();
    }
    const originalOptions = new Map(
      [first, second].map((row) => [
        String(row.id),
        publishOptionsByPlatformSchema.parse(object(row.content_json).publishOptions ?? {}),
      ]),
    );
    try {
      await musicStep(
        'grouped Instagram/TikTok: selection and levels stay on their exact account placement',
        async () => {
          await open(page, instagram);
          await chooseTrack(page, instagram, instagram.trackIds[0]);
          const savedInstagram = audioOf(await read(instagram), instagram);
          expect(savedInstagram?.provider).toBe('instagram');
          expect(savedInstagram?.accountId).toBe(instagram.accountId);
          const untouchedTikTok = await read(tiktok);
          expect(audioOf(untouchedTikTok, tiktok)).toBeUndefined();
          expect(untouchedTikTok.updated_at).toBe(second.updated_at);
          await open(page, tiktok);
          await chooseTrack(page, tiktok, tiktok.trackIds[1]);
          expect(audioOf(await read(instagram), instagram)).toEqual(savedInstagram);
          const tiktokEditor = await openMusic(page, tiktok);
          const saved = fieldsSaved(page, tiktok);
          await setSongVolume(page, tiktokEditor.sheet, 0);
          await tiktokEditor.sheet.getByRole('button', { name: 'Close', exact: true }).click();
          await saved;
          await expect.poll(async () => audioOf(await read(tiktok), tiktok)?.songVolume).toBe(0);
          expect(audioOf(await read(instagram), instagram)).toEqual(savedInstagram);
          expect((await read(instagram)).status).toBe('draft');
          expect((await read(tiktok)).status).toBe('draft');
          await open(page, tiktok);
          await expect(
            page.getByRole('region', { name: "Music across this post's platforms" }),
          ).toContainText(savedInstagram?.title ?? '');
          await expect(
            page.getByRole('region', { name: "Music across this post's platforms" }),
          ).toContainText(audioOf(await read(tiktok), tiktok)?.title ?? '');
        },
      );
      await musicStep(
        'grouped Instagram/TikTok: removal leaves sibling track, levels and approval unchanged',
        async () => {
          const siblingBefore = await read(tiktok);
          await open(page, instagram);
          const saved = fieldsSaved(page, instagram);
          await page
            .locator('[data-planner-music]')
            .getByRole('button', { name: 'Remove music', exact: true })
            .click();
          await saved;
          expect(audioOf(await read(instagram), instagram)).toBeUndefined();
          expect(await read(tiktok)).toEqual(siblingBefore);
          await open(page, tiktok);
          const reopened = await openMusic(page, tiktok);
          await expect(
            reopened.sheet.getByRole('slider', { name: 'Song volume', exact: true }),
          ).toHaveAttribute('aria-valuenow', '0');
          await reopened.sheet.getByRole('button', { name: 'Close', exact: true }).click();
        },
      );
      completedGroups++;
    } finally {
      for (const placement of [instagram, tiktok]) {
        const current = await read(placement);
        const cleanup = await api('PATCH', `${pathFor(placement)}/fields`, {
          expected_updated_at: current.updated_at,
          publishOptions: originalOptions.get(placement.draftId),
        });
        expect(
          cleanup.status,
          'Only the declared local music selection is restored; no rows are deleted.',
        ).toBe(200);
      }
    }
  });
}
