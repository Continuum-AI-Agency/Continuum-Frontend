import { apiRenderTemplateContractSchema } from '@continuum/contracts';
import type { Browser } from 'playwright';
import { mintSessionWithPassword } from './auth';
import { FORGE_FIXTURE, installForgeFixtures, promoContract } from './forge-studio-fixtures';
import {
  allowedRequest,
  api,
  app,
  assertPublication,
  auth,
  brandId,
  localOrigins,
  type scenarios,
  type widths,
} from './forgeSheet';

const labels = ['Read your file', 'Fonts', 'Set up', 'Connect layers', 'Test render', 'Publish'];
type Step = 'sheet' | 'pending' | 'result' | 'spinner';
type Scenario = (typeof scenarios)[number];

export async function verifyCase(
  browser: Browser,
  width: (typeof widths)[number],
  scenario: Scenario,
  save: (name: string, data: Buffer) => void,
) {
  const viewport = { width, height: width === 1280 ? 800 : 1200 };
  const trace: string[] = [];
  let assertions = 0;
  let external = 0;
  let stage: Step = 'sheet';
  let failed: Step | null = null;
  const { promo } = FORGE_FIXTURE;
  localOrigins(process.env);
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== auth || process.env.PLAYWRIGHT_BASE_URL !== app)
    throw new Error('Missing verified origins');
  const storageState = await mintSessionWithPassword('forge@continuum.test', 'localdev123');
  const context = await browser.newContext({
    viewport,
    storageState,
    locale: 'en-US',
    serviceWorkers: 'block',
  });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested = false;
  let received!: () => void;
  const contract = new Promise<void>((resolve) => {
    received = resolve;
  });
  try {
    const fixtures = await installForgeFixtures(context, {
      brandId,
      promoting: scenario === 'promoting',
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (!allowedRequest(url)) {
        external++;
        return route.abort();
      }
      if (
        url.origin === api &&
        url.pathname === '/api/ai-studio/renders/templates/' + promo.templateKey + '/contract' &&
        request.method() === 'GET'
      ) {
        requested = true;
        received();
        trace.push('contract:get');
        await held;
        const headers = {
          'access-control-allow-origin': app,
          'access-control-allow-credentials': 'true',
        };
        if (scenario === 'failed-read')
          return route.fulfill({ status: 503, headers, json: { error: 'fixture_error' } });
        const json = apiRenderTemplateContractSchema.parse({
          ...promoContract(promo.title),
          publishCheck: { state: 'pass', workerAttachmentId: 7, issues: [], media: [] },
        });
        return route.fulfill({ headers, json });
      }
      if (url.origin === api && !url.pathname.startsWith('/api/ai-studio/'))
        return route.fulfill({ status: 404, json: { error: 'local_fixture_only' } });
      return route.fallback();
    });
    await context.routeWebSocket('**/*', (socket) => {
      const url = new URL(socket.url());
      if (url.protocol === 'ws:' && ['127.0.0.1:3115', '127.0.0.1:54321'].includes(url.host))
        socket.connectToServer();
      else {
        external++;
        void socket.close();
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    let errors = 0;
    page.on('pageerror', () => {
      errors++;
    });
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.origin === api)
        trace.push(
          req.method() + ':' + (url.pathname.split('/')[3] === 'renders' ? 'render' : 'template'),
        );
    });
    const check = (ok: boolean) => {
      assertions++;
      if (!ok) throw new Error('Sheet assertion failed');
    };
    await page.goto(app + '/forge', { waitUntil: 'domcontentloaded', timeout: 180_000 });
    const card = page.getByRole('button', { name: 'Open ' + promo.title, exact: true }).first();
    await card.click();
    await page.locator('h2').filter({ hasText: promo.title }).waitFor();
    const checks = page.getByRole('list', { name: 'Checks', exact: true });
    if (!(await checks.isVisible()))
      await page.getByRole('tab', { name: 'Checks', exact: true }).click();
    await checks.waitFor();
    const rows = checks.getByRole('listitem');
    check((await rows.count()) === labels.length);
    for (const [i, label] of labels.entries())
      check(await rows.nth(i).getByText(label, { exact: true }).isVisible());
    const publish = rows.last();
    const running = publish.getByRole('img', { name: 'Running', exact: true });
    const capture = async (name: string) =>
      save(name, await checks.screenshot({ animations: 'disabled' }));
    stage = scenario === 'promoting' ? 'spinner' : 'pending';
    await capture('before');
    assertions++;
    assertPublication(
      scenario === 'promoting' ? 'promoting' : 'pending',
      await publish.innerText(),
      await running.count(),
    );
    if (scenario !== 'promoting') {
      if (!requested) await Promise.race([contract, Bun.sleep(10_000)]);
      if (!requested) throw new Error('No contract request');
      trace.push('contract:release');
      release();
      stage = 'result';
      await publish
        .getByRole('img', { name: scenario === 'verified' ? 'Passed' : 'Warning', exact: true })
        .waitFor();
      await publish
        .getByText(scenario === 'verified' ? /image spots checked/ : /couldn't double-check/)
        .waitFor();
      assertions++;
      assertPublication(scenario, await publish.innerText(), await running.count());
    } else check(!requested);
    await capture('after');
    if (
      fixtures.brandIds.size !== 1 ||
      !fixtures.brandIds.has(brandId) ||
      errors ||
      fixtures.violations.length ||
      fixtures.unhandled.length
    )
      throw new Error('Unexpected fixture traffic');
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !['Sheet assertion failed', 'Unexpected publication or worker verification state'].includes(
        error.message,
      )
    )
      throw error;
    failed = stage;
    trace.push('failure:' + stage);
  } finally {
    release();
    await context.close();
  }
  return {
    viewport: width + 'x' + viewport.height,
    scenario,
    locale: 'en',
    assertions,
    skipped: 0,
    external,
    failed,
    grade: failed || external ? 'FAIL' : 'PASS',
    trace,
  };
}
