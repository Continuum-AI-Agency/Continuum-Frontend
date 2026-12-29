import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import en from '../messages/organic/en.json';
import es from '../messages/organic/es.json';
import pt from '../messages/organic/pt-BR.json';
import { createBenchRecorder } from './support/benchRecorder';

// ---------------------------------------------------------------------------
// planner:panels:visual:bench — the Planner's small panels in a real Chrome, at 375 and 1280, in
// each language: a Reel's Music row in every state, the Library image offer, the repeated-picture
// note and the hidden-posts notice. Real components, messages and Tailwind build.
//
// Asserted: nothing scrolls sideways, no message is missing, and each button does its one thing
// (a song is only saved by "Use", an image only by "Use this image", a viewer gets no offer).
// Screenshots land in artifacts/planner-panels-visual/<locale>-<width>.png.
//
// NOT exercised: the Planner around the panels, the Backend, Instagram's real catalog and the
// Library's real signing. The page routes answer those. $0, no writes.
// ---------------------------------------------------------------------------

test.describe.configure({ timeout: 180_000 });

const ROOT = resolve(__dirname, '..');
const ARTIFACTS = resolve(ROOT, '../artifacts/planner-panels-visual');
const ORIGIN = 'http://127.0.0.1:4173';
const WORDS = { en, es, 'pt-BR': pt } as const;
type Locale = keyof typeof WORDS;
const PIXEL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#b45309"/></svg>';

const notes: string[] = [];
const rec = createBenchRecorder('planner:panels:visual:bench', notes);

function buildBundle(): string {
  const outfile = join(tmpdir(), `planner-panels-bench-${process.pid}.js`);
  execFileSync(
    'bun',
    [
      'build',
      'e2e/support/plannerPanelsVisualEntry.tsx',
      '--target=browser',
      '--outfile',
      outfile,
    ],
    { cwd: ROOT, stdio: 'pipe' },
  );
  const code = readFileSync(outfile, 'utf8');
  rmSync(outfile, { force: true });
  return code;
}

/** The app's own stylesheet, built for the files these panels are made of. */
async function buildCss(): Promise<string> {
  const css = resolve(ROOT, 'src/app/globals.css');
  const compiler = await compile(readFileSync(css, 'utf8'), {
    base: dirname(css),
    onDependency: () => undefined,
  });
  const filesIn = (dir: string) =>
    readdirSync(resolve(ROOT, dir))
      .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
      .map((name) => join(dir, name));
  const files = [
    ...filesIn('src/components/organic/publish-options'),
    ...filesIn('src/components/ui'),
    'src/components/organic/primitives/DraftWeekFindings.tsx',
    'src/components/organic/primitives/HiddenPostsNotice.tsx',
    'e2e/support/plannerPanelsVisualEntry.tsx',
  ];
  return compiler.build(
    new Scanner({}).scanFiles(
      files.map((file) => ({
        content: readFileSync(resolve(ROOT, file), 'utf8'),
        extension: 'tsx',
      })),
    ),
  );
}

const song = {
  audioId: '1234567890',
  title: 'Song A',
  artist: 'Artist A',
  previewUrl: 'https://example.com/song.mp3',
};
const libraryAsset = {
  id: '6f1c1c7e-2f3c-4d4e-9a1b-6c5d4e3f2a1b',
  brandId: '6f1c1c7e-2f3c-4d4e-9a1b-6c5d4e3f2a10',
  kind: 'image',
  bucket: 'media-library',
  storagePath: 'bench/window.png',
  fileName: 'window.png',
  mimeType: 'image/png',
  source: 'upload',
  status: 'ready',
  tags: [],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

/** Every network answer the panels ask for; anything else is recorded and refused. */
async function answer(page: Page, role: 'owner' | 'viewer', unexpected: string[]) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/rpc/brand_role')) return json(role);
    if (url.pathname.startsWith('/auth/v1/')) return json({});
    if (url.pathname === '/api/library/sign')
      return json({ signedUrl: `${ORIGIN}/window.svg`, url: `${ORIGIN}/window.svg` });
    if (url.pathname === '/window.svg')
      return route.fulfill({ contentType: 'image/svg+xml', body: PIXEL });
    if (url.pathname === '/api/organic/audio/settings')
      return json({
        enabled: url.searchParams.get('brandId') !== 'brand-music-off',
        unavailablePolicy: 'block',
      });
    if (url.pathname === '/api/organic/audio/search') {
      const instagramOnly = url.searchParams.get('accountId') === 'account-instagram-only';
      return json({
        settings: { enabled: true, unavailablePolicy: 'block' },
        eligibility: instagramOnly
          ? { eligible: false, reason: 'x', authMode: 'instagram' }
          : { eligible: true, reason: null },
        tracks: instagramOnly ? [] : [song],
      });
    }
    if (url.pathname === '/api/library/assets') return json({ items: [libraryAsset] });
    unexpected.push(`${route.request().method()} ${url.pathname}`);
    return json({ error: 'not answered by this bench' }, 404);
  });
}

async function open(
  browser: Browser,
  built: { bundle: string; css: string },
  args: { locale: Locale; width: number; role: 'owner' | 'viewer' },
) {
  const context = await browser.newContext({
    viewport: { width: args.width, height: 900 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.text().includes('MISSING_MESSAGE')) problems.push(message.text());
  });
  const unexpected: string[] = [];
  await answer(page, args.role, unexpected);
  await page.route('**/planner-panels-bench', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="${args.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script>window.process={env:{NEXT_PUBLIC_API_URL:"${ORIGIN}",NEXT_PUBLIC_SUPABASE_URL:"${ORIGIN}",NEXT_PUBLIC_SUPABASE_ANON_KEY:"browser-bench-anon-key"}};window.__plannerPanels={locale:"${args.locale}"}</script><style>${built.css}</style></head><body class="bg-background text-foreground"><div id="root"></div></body></html>`,
    }),
  );
  await page.goto(`${ORIGIN}/planner-panels-bench`);
  await page.addScriptTag({ content: built.bundle, type: 'module' });
  await expect(page.locator('[data-case]')).toHaveCount(8);
  const box = (id: string) => page.locator(`[data-case="${id}"]`);
  return { context, page, box, problems, unexpected, did: page.getByTestId('did') };
}

test('the Planner panels read and work in every language', async ({ browser }) => {
  const built = await rec.step('build bundle and stylesheet', async () => ({
    bundle: buildBundle(),
    css: await buildCss(),
  }));
  mkdirSync(ARTIFACTS, { recursive: true });
  try {
    for (const locale of Object.keys(WORDS) as Locale[]) {
      const words = WORDS[locale];
      for (const width of [375, 1280]) {
        const at = `${locale} ${width}`;
        const view = await open(browser, built, { locale, width, role: 'owner' });
        const { page, box, did } = view;

        await rec.step(`${at}: every state names its next step`, async () => {
          await expect(box('hidden-posts').getByRole('button')).toBeVisible();
          await expect(box('week-findings')).toContainText('Morning coffee');
          await expect(box('week-findings').getByRole('img')).toBeVisible();
          await expect(box('music-ready').getByText(words.add_music_611cc9a)).toBeVisible();
          await expect(box('music-off')).toContainText(words.musicOffForBrand);
          await expect(box('music-off').getByRole('switch').first()).toBeVisible();
          await expect(box('music-no-account')).toContainText(words.musicChooseAccount);
          await expect(box('music-scheduled')).toContainText(words.musicDraftOnly);
          await expect(box('music-tiktok')).toContainText(words.musicTikTokApp);
          await box('music-instagram-only').getByText(words.add_music_611cc9a).click();
          await expect(box('music-instagram-only')).toContainText(words.musicReconnectFacebook);
        });

        await rec.step(`${at}: nothing scrolls sideways`, async () => {
          const over = await page.evaluate(() => [
            document.documentElement.scrollWidth - window.innerWidth,
            ...[...document.querySelectorAll('[data-case]')].map(
              (element) => element.scrollWidth - element.clientWidth,
            ),
          ]);
          expect(Math.max(...over)).toBeLessThanOrEqual(0);
        });
        await page.screenshot({ path: join(ARTIFACTS, `${locale}-${width}.png`), fullPage: true });

        await rec.step(`${at}: each button does one thing, and only when pressed`, async () => {
          await expect(did).toHaveText('');
          await box('hidden-posts').getByRole('button').click();
          await box('music-no-account').getByText(words.musicChooseAccountAction).click();
          await box('music-scheduled').getByRole('button', { name: 'Back to draft' }).click();
          await box('music-ready').getByText(words.add_music_611cc9a).click();
          await expect(box('music-ready')).toContainText('Song A');
          const before = 'show-all,choose-account,move-to-draft';
          await expect(did).toHaveText(before);
          await box('week-findings').getByText(words.weekFindings.use).click();
          await expect(did).toHaveText(`${before},use:${libraryAsset.id}`);
          await box('week-findings').getByText(words.weekFindings.dismiss, { exact: true }).click();
          await expect(box('week-findings').getByRole('img')).toHaveCount(0);
          await expect(did).toHaveText(`${before},use:${libraryAsset.id}`);
        });

        await rec.step(`${at}: no page error, missing message or unknown request`, async () => {
          expect(view.problems).toEqual([]);
          expect(view.unexpected).toEqual([]);
        });
        await view.context.close();
      }
    }

    await rec.step('a viewer sees the note but no image offer', async () => {
      const view = await open(browser, built, { locale: 'en', width: 1280, role: 'viewer' });
      await expect(view.box('week-findings')).toContainText('Morning coffee');
      await expect(view.box('music-off').getByRole('switch').first()).toBeVisible();
      await expect(view.box('week-findings').getByRole('button')).toHaveCount(0);
      await view.context.close();
    });
  } finally {
    rec.print();
  }
});
