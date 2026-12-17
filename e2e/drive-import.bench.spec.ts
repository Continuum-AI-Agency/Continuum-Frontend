import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

// `drive:import:e2e:bench` — the browser half of the Google Drive import.
//
// REAL: GoogleDriveImportButton, useGoogleDriveImport, src/lib/api/googleDrive.ts and
// http.request, the @continuum/contracts schemas, the Workspace consent popup and its
// BroadcastChannel completion, the queue (concurrency 3) and the dialog.
// STUBBED, STATED: the Backend's two Drive routes and the Workspace sync route (page.route),
// the consent popup's Google page (a same-origin stub that posts oauth:success), and Google's
// Picker iframe (the dev-preview stand-in answers with four fixture files). The Backend and
// Drive hops are proven by App/brand-knowledge/drive tests and the live drive-import bench.

const BRAND_ID = '0d7f3a51-8f8a-4c1e-9a3b-2b7c5d9e1f00';
const DOC_IDS = {
  'drive-doc': '11111111-1111-4111-8111-111111111111',
  'drive-pdf': '22222222-2222-4222-8222-222222222222',
  'drive-sheet': '33333333-3333-4333-8333-333333333333',
} as const;
const SESSION = {
  accessToken: 'ya29.bench-token',
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  developerKey: 'bench-picker-key',
  appId: '123456789012',
  accountEmail: 'bench@example.com',
};
const SHOT_DIR = process.env.DRIVE_IMPORT_SCREENSHOT_DIR ?? path.join(os.tmpdir(), 'drive-import-bench');

type ImportBody = { brand_id: string; file: { id: string; name: string; mimeType: string }; category?: string };

async function routeBackend(page: Page, options: { connected: boolean }) {
  const calls = { session: 0, sync: [] as string[], imports: [] as ImportBody[], peak: 0 };
  let inFlight = 0;
  await page.route('**/brand-knowledge/drive-imports/session?**', async (route) => {
    calls.session += 1;
    if (!options.connected && calls.session === 1) {
      await route.fulfill({
        status: 409,
        json: { error: 'google_drive_not_connected', code: 'google_drive_not_connected', message: 'Connect Google Drive.' },
      });
      return;
    }
    await route.fulfill({ json: SESSION });
  });
  await page.route('**/integrations/google-workspace/sync?**', async (route) => {
    calls.sync.push(route.request().url());
    const origin = new URL(page.url()).origin;
    await route.fulfill({ json: { url: `${origin}/__drive-consent-stub`, state: 'bench-state' } });
  });
  await page.context().route('**/__drive-consent-stub', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script>
        new BroadcastChannel('continuum-oauth').postMessage({ type: 'oauth:success', provider: 'google_workspace', context: 'drive-import', state: 'bench-state' });
        setTimeout(() => window.close(), 100);
      </script>`,
    }),
  );
  await page.route('**/brand-knowledge/drive-imports', async (route) => {
    const body = route.request().postDataJSON() as ImportBody;
    calls.imports.push(body);
    inFlight += 1;
    calls.peak = Math.max(calls.peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 400));
    inFlight -= 1;
    const id = body.file.id;
    if (id === 'drive-deck') {
      await route.fulfill({
        status: 413,
        json: { error: 'export_too_large', code: 'export_too_large', message: 'Too large to export.' },
      });
      return;
    }
    const documentId = DOC_IDS[id as keyof typeof DOC_IDS];
    await route.fulfill({
      json: {
        documentId,
        status: id === 'drive-pdf' ? 'unchanged' : 'processing',
        category: 'misc',
        driveFileId: id,
        replaced: id !== 'drive-doc',
      },
    });
  });
  return calls;
}

test('connects Drive, imports a pick three at a time and names every outcome', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const calls = await routeBackend(page, { connected: false });

  await page.goto('/dev-preview/google-drive-import');
  const consent = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Import from Google Drive' }).click();
  await consent;

  const picker = page.getByRole('dialog', { name: 'Stand-in Google Picker' });
  await expect(picker).toBeVisible({ timeout: 30_000 });
  await expect(picker).toHaveAttribute('data-token', SESSION.accessToken);
  await picker.getByRole('button', { name: 'Pick fixture files' }).click();

  const dialog = page.getByRole('dialog', { name: 'Import from Google Drive' });
  const row = (name: string) => dialog.locator('[data-status]', { hasText: name });

  // Each imported file then shows its parse: a step, a bar, and skeleton lines until the excerpt.
  const brandVoice = row('Brand voice guide');
  await expect(brandVoice.locator('[data-ingest="progress"] [role="progressbar"]')).toBeVisible({ timeout: 30_000 });
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOT_DIR, 'drive-import-parsing.png') });
  await expect(brandVoice.getByText('Our voice is warm, direct')).toBeVisible({ timeout: 15_000 });

  await expect(dialog.getByText('4 of 4 files done').first()).toBeVisible({ timeout: 30_000 });
  await expect(brandVoice.locator('[data-ingest="success"]')).toBeVisible();
  // An unchanged file was already parsed: straight to its preview, with its page count.
  await expect(row('Product catalogue.pdf')).toContainText('12 pp');
  await expect(row('Launch deck').locator('[data-ingest]')).toHaveCount(0);
  await expect(row('Brand voice guide')).toHaveAttribute('data-status', 'added');
  await expect(row('Product catalogue.pdf')).toHaveAttribute('data-status', 'unchanged');
  await expect(row('Price list')).toHaveAttribute('data-status', 'updated');
  await expect(row('Launch deck')).toHaveAttribute('data-status', 'failed');
  await expect(row('Launch deck')).toContainText('Google can only export files up to 10 MB');

  await page.screenshot({ path: path.join(SHOT_DIR, 'drive-import-queue.png') });

  // Consent asked for the Drive capability only, then the session was fetched again.
  expect(calls.sync).toHaveLength(1);
  expect(new URL(calls.sync[0] ?? '').searchParams.get('capability')).toBe('drive_import');
  expect(calls.session).toBe(2);
  // One call per file, for this brand, no category forced, never more than three at once.
  expect(calls.imports.map((body) => body.file.id).sort()).toEqual(
    ['drive-deck', 'drive-doc', 'drive-pdf', 'drive-sheet'],
  );
  expect(calls.imports.every((body) => body.brand_id === BRAND_ID && body.category === undefined)).toBe(true);
  expect(calls.peak).toBeLessThanOrEqual(3);
  expect(errors).toEqual([]);
});

test('cancelling the Picker imports nothing and leaves the button ready', async ({ page }) => {
  const calls = await routeBackend(page, { connected: true });
  await page.goto('/dev-preview/google-drive-import');
  const button = page.getByRole('button', { name: 'Import from Google Drive' });
  await button.click();
  const picker = page.getByRole('dialog', { name: 'Stand-in Google Picker' });
  await picker.getByRole('button', { name: 'Cancel' }).click();
  await expect(picker).toBeHidden();
  await expect(button).toBeEnabled();
  expect(calls.sync).toHaveLength(0);
  expect(calls.imports).toHaveLength(0);
});
