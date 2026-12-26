import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type EditorClip,
  type EditorProjectV2,
  HEADLESS_CONCEPTS,
  registerGeneratedAssetResponseSchema,
  type VideoEditorOpInput,
} from '@continuum/contracts';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { Recorder } from '../../Continuum-Backend/scripts/_bench/recorder';
import { mintSessionBundleForEmail } from './support/auth';
import { loadLocalSupabaseEnv, loadProdSupabaseEnv, readBackendEnv } from './support/prodEnv';
import {
  FRONTEND_REVISION_STEP,
  PRODUCTION_BACKEND,
  productionOrigin,
  type Revisions,
  servingRevisions,
  verifyServingRevisions,
} from './video-editor-prod/prodMode';
import { bootBackend, bootFrontend, freePort, type Server } from './video-editor-workspace/harness';
import {
  type GradedStep,
  jobRows,
  type OwnedObject,
  ownedStorage,
  projectAssets,
  proveNetZero,
  removeProjects,
  type StorageLedger,
  unkeptTranscripts,
} from './video-editor-workspace/ledger';

// ---------------------------------------------------------------------------
// videoeditor:generate:e2e:bench — generating inside the Video Studio, end to end, as the
// bench login on the bench brand against PRODUCTION Supabase and providers, a local Backend
// from this tree (every worker off) and a Next dev server.
//
//   /studio/video/new → an existing bench video with speech lands on V1 through
//   /ops/add_clip (never a dropped file: that opens the First-cut Brief) → Generate ▸ Music
//   Bed with the "Calm lo-fi" chip → the job completes → the bed is on an audio lane with a
//   visible ducking line, and the project holds its audio.volume keys → Generate ▸ Voiceover
//   with a short script lands at the playhead → the Concept Reel card shows the headless
//   catalog and its cost and is cancelled (never generated: it is paid) → a Library image
//   shows "Edit in timeline" and opens a timeline with the image on it.
//
// Every step is asserted on the persisted project, read back through the Backend. Paid: one
// Lyria bed and one TTS line (cents), plus STT of the 6.6 s source. Writes, deleted at exit
// and proven gone by owned id with a planted control: the editor projects, the two generated
// Library assets and their stored audio, and the source version's kept transcript (when this
// run made it). The generation job rows and register receipts cannot be removed with the
// service role: SKIPs that name the ids left to sweep.
// ---------------------------------------------------------------------------

test.describe.configure({ timeout: 1_200_000 });

// VIDEO_EDITOR_PROD runs the Library journey on the deployed Frontend and the production Backend,
// as the bench user on the bench brand in hosted Supabase; nothing is booted locally.
const PROD = productionOrigin();
const LIBRARY_JOURNEY = process.env.VIDEO_EDITOR_LIBRARY_JOURNEY === '1';
const NATIVE_EXPORT_URL = process.env.VIDEO_EDITOR_LIBRARY_EXPORT_URL;
if (PROD && NATIVE_EXPORT_URL)
  throw new Error('Native Library export is local-only: unset VIDEO_EDITOR_LIBRARY_EXPORT_URL.');
if (
  NATIVE_EXPORT_URL &&
  (!LIBRARY_JOURNEY || !['127.0.0.1', 'localhost'].includes(new URL(NATIVE_EXPORT_URL).hostname))
) {
  throw new Error(
    'Native Library export requires explicit loopback Library and Render dependencies.',
  );
}
const BENCH = 'videoeditor:generate:e2e:bench';
const BRAND = PROD
  ? 'b411bba9-d09c-4892-9b86-5ff340ce64e5'
  : (process.env.CONTINUUM_TEST_BRAND_ID ??
    (LIBRARY_JOURNEY
      ? '00000000-0000-4000-8000-0000000000b2'
      : 'b411bba9-d09c-4892-9b86-5ff340ce64e5'));
const OWNER_EMAIL =
  LIBRARY_JOURNEY && !PROD
    ? 'local@continuum.test'
    : (readBackendEnv('CONTINUUM_BENCH_OWNER_EMAIL') ?? 'bench@trycontinuum.ai');
/** "Solicita tu Day Pass en Agencia Demo 4047" — a 6.6 s Agencia Demo clip on the bench brand, spoken. */
const SOURCE_ASSET_ID =
  process.env.VIDEO_GENERATE_SOURCE_ASSET ?? 'd0cae5f0-d938-4825-952b-f1d24cef0069';
const VOICE_AT_SEC = 3;
const SCRIPT = 'Tu primera clase es gratis.';
const JOB_MS = 360_000;
const STEP_MS = 20_000;
const RUN = randomUUID().slice(0, 8);

const { url: supabaseUrl, serviceRoleKey } =
  LIBRARY_JOURNEY && !PROD ? loadLocalSupabaseEnv() : loadProdSupabaseEnv();
process.env.SUPABASE_URL = supabaseUrl;
const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const media = admin.schema('media');
const rec = new Recorder(BENCH);
const results: { step: string; grade: 'PASS' | 'FAIL' | 'SKIP'; detail?: string }[] = [];
const notes: string[] = [];
const startedAt = new Date().toISOString();
const startedMs = Date.now();

function check(step: string, ok: boolean, detail?: string): boolean {
  rec.check(step, ok, detail);
  results.push({ step, grade: ok ? 'PASS' : 'FAIL', ...(detail ? { detail } : {}) });
  return ok;
}
function note(message: string): void {
  rec.note(message);
  notes.push(message);
}
function grade(step: GradedStep): void {
  rec.record(step.step, step.grade, step.detail);
  results.push(step);
}
/** The Recorder envelope, printed last so the factory runner can read the run. */
function printEnvelope(): number {
  const counts = rec.summary();
  const exitCode = counts.fail > 0 ? 1 : 0;
  console.log(
    JSON.stringify({
      bench: BENCH,
      startedAt,
      durationMs: Date.now() - startedMs,
      results,
      notes,
      counts,
      exitCode,
    }),
  );
  return counts.fail;
}

type Api = { base: string; token: string };
const getProject = async (api: Api, projectId: string): Promise<EditorProjectV2> => {
  const response = await fetch(`${api.base}/api/ai-studio/video-projects/${projectId}`, {
    headers: { Authorization: `Bearer ${api.token}` },
  });
  if (!response.ok) throw new Error(`get project ${response.status}: ${await response.text()}`);
  return ((await response.json()) as { project: EditorProjectV2 }).project;
};
const postOp = async (api: Api, projectId: string, op: string, body: unknown) => {
  const response = await fetch(`${api.base}/api/ai-studio/video-projects/${projectId}/ops/${op}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${api.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
};
const resolveBound = async (api: Api, assetId: string): Promise<string | null> => {
  const query = new URLSearchParams({
    brandId: BRAND,
    bindingType: 'library_asset',
    externalId: assetId,
  });
  const response = await fetch(`${api.base}/api/ai-studio/video-projects/resolve?${query}`, {
    headers: { Authorization: `Bearer ${api.token}` },
  });
  if (!response.ok) throw new Error(`resolve ${response.status}: ${await response.text()}`);
  return ((await response.json()) as { projectId: string | null }).projectId;
};

async function until<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  timeoutMs = STEP_MS,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let value = await read();
  while (!done(value) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    value = await read();
  }
  return value;
}

const clips = (project: EditorProjectV2) => project.tracks.flatMap((track) => track.clips);
const audioClips = (project: EditorProjectV2) =>
  clips(project).filter(
    (clip): clip is Extract<EditorClip, { kind: 'audio' }> => clip.kind === 'audio',
  );
const tagged = (project: EditorProjectV2, tag: string) =>
  audioClips(project).filter((clip) => clip.tags.includes(tag));
const volumeKeys = (clip: EditorClip | undefined) =>
  clip && 'keyframes' in clip
    ? clip.keyframes.filter((key) => key.property === 'audio.volume')
    : [];
const near = (value: number | undefined, target: number, tolerance: number) =>
  value !== undefined && Math.abs(value - target) <= tolerance;
const visible = (locator: Locator) => locator.filter({ visible: true });
/** Whether a locator reaches `count` visible matches in time — never throws. */
const shows = (locator: Locator, count = 1, timeout = 10_000) =>
  expect(visible(locator))
    .toHaveCount(count, { timeout })
    .then(() => true)
    .catch(() => false);

/** Seek by clicking the ruler at `sec`; the default zoom is read off a clip's width. */
async function seek(page: Page, pxPerSec: number, sec: number) {
  const ruler = await page.locator('[data-timeline-ruler]:visible').boundingBox();
  if (!ruler) throw new Error('ruler not visible');
  await page.mouse.click(ruler.x + pxPerSec * sec, ruler.y + ruler.height / 2);
}

/** Opens a Generate card; the dialog it opens. */
async function openCard(page: Page, id: string): Promise<Locator> {
  await visible(page.getByRole('tab', { name: 'Generate', exact: true })).click();
  await visible(page.locator(`[data-quick-start="${id}"]`)).click();
  const dialog = visible(page.locator('[data-testid="quick-start-dialog"]'));
  await dialog.waitFor({ state: 'visible', timeout: 10_000 });
  return dialog;
}

/** Waits for a generation row to settle; its state and text. */
async function settled(page: Page, jobId: string) {
  const row = page.locator(`[data-generation-job="${jobId}"]`).first();
  await expect(row)
    .toHaveAttribute('data-state', /completed|failed/, { timeout: JOB_MS })
    .catch(() => undefined);
  return {
    state: (await row.getAttribute('data-state').catch(() => null)) ?? 'missing',
    text: ((await row.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 300),
  };
}

test(BENCH, async ({ browser }) => {
  test.skip(LIBRARY_JOURNEY, 'Explicit local Library import case does not call paid generators.');
  test.skip(
    Boolean(PROD),
    'Production mode covers the Library journey only (VIDEO_EDITOR_LIBRARY_JOURNEY=1).',
  );
  const servers: Server[] = [];
  const createdProjects: string[] = [];
  const jobIds: string[] = [];
  let previousActiveBrand: string | null = null;
  let session: Awaited<ReturnType<typeof mintSessionBundleForEmail>> | null = null;
  let sourceTranscripts: OwnedObject[] = [];
  try {
    // ── servers + identity ────────────────────────────────────────────────────────────
    const fePort = await freePort();
    const backend = await bootBackend(`http://localhost:${fePort}`);
    servers.push(backend);
    const frontend = await bootFrontend(fePort, backend.url, '.next/video-generate-e2e');
    servers.push(frontend);
    note(`local Backend ${backend.url} (workers off, log ${backend.log}); Next ${frontend.url}`);
    process.env.PLAYWRIGHT_BASE_URL = frontend.url;
    session = await mintSessionBundleForEmail(OWNER_EMAIL);
    const api: Api = { base: backend.url, token: session.accessToken };

    // The bed hears the source to duck under it, and keeps that version's transcript.
    const { data: sourceRow } = await media
      .from('assets')
      .select('head_version_id')
      .eq('id', SOURCE_ASSET_ID)
      .maybeSingle();
    const sourceVersion = (sourceRow as { head_version_id?: string } | null)?.head_version_id;
    if (sourceVersion) sourceTranscripts = await unkeptTranscripts(admin, BRAND, [sourceVersion]);

    const { data: preference } = await admin
      .schema('brand_profiles')
      .from('user_brand_preferences')
      .select('active_brand_id')
      .eq('user_id', session.userId)
      .maybeSingle();
    previousActiveBrand =
      (preference as { active_brand_id?: string } | null)?.active_brand_id ?? null;
    await admin
      .schema('brand_profiles')
      .from('user_brand_preferences')
      .upsert(
        { user_id: session.userId, active_brand_id: BRAND, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );

    // ── a blank edit, then the spoken source on V1 from outside ───────────────────────
    const context = await browser.newContext({
      storageState: session.state,
      viewport: { width: 1600, height: 1000 },
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const generateInputs: Array<VideoEditorOpInput<'generate'>> = [];
    page.on('request', (request) => {
      if (!request.url().includes('/ops/generate') || request.url().includes('generate_status'))
        return;
      try {
        generateInputs.push(request.postDataJSON() as VideoEditorOpInput<'generate'>);
      } catch {
        // not JSON: nothing to record
      }
    });
    page.on('response', (response) => {
      if (!response.url().endsWith('/ops/generate') || !response.ok()) return;
      void response
        .json()
        .then((body: { jobId?: string }) => {
          if (body.jobId && !jobIds.includes(body.jobId)) jobIds.push(body.jobId);
        })
        .catch(() => undefined);
    });
    await page.goto(`${frontend.url}/studio/video/new`, { timeout: 300_000 });
    await page.waitForURL(/\/studio\/video\/[0-9a-f-]{36}/, { timeout: 180_000 });
    const projectId = /\/studio\/video\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
    createdProjects.push(projectId);
    await expect(page.locator('[data-testid="video-studio-edit"]:visible')).toHaveCount(1, {
      timeout: 180_000,
    });

    const placed = await postOp(api, projectId, 'add_clip', { assetId: SOURCE_ASSET_ID, atSec: 0 });
    let project = await until(
      () => getProject(api, projectId),
      (value) => clips(value).some((clip) => clip.kind === 'video'),
    );
    const source = clips(project).find((clip) => clip.kind === 'video');
    if (
      !check(
        '/ops/add_clip places the spoken bench video on V1',
        placed.status === 200 && Boolean(source),
        `${placed.status} ${placed.status === 200 ? '' : placed.text.slice(0, 200)} · ${project.durationSec.toFixed(2)} s`,
      ) ||
      !source
    ) {
      await context.close();
      return;
    }
    await expect(page.locator('[data-clip-kind="video"]:visible')).toHaveCount(1, {
      timeout: 15_000,
    });
    const clipBox = await page.locator(`[data-clip-id="${source.id}"]:visible`).boundingBox();
    const pxPerSec = clipBox ? clipBox.width / source.durationSec : 60;

    // ── Generate ▸ Music Bed, a mood chip, ducked by default ──────────────────────────
    let dialog = await openCard(page, 'music_bed');
    await dialog.locator('[data-music-mood="lofi"]').click();
    const length = await dialog.getByLabel('Length (s)').inputValue();
    const duckOn = await dialog.getByRole('switch', { name: 'Duck under speech' }).isChecked();
    check(
      'Music Bed: the chip fills the mood, the length shows the timeline, ducking is on',
      (await dialog.locator('#quick-start-prompt').inputValue()).startsWith('Calm instrumental') &&
        near(Number(length), project.durationSec, 0.051) &&
        duckOn,
      `length "${length}" vs ${project.durationSec.toFixed(3)} s · duck ${duckOn}`,
    );
    await dialog.getByRole('button', { name: 'Generate', exact: true }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 30_000 });
    const bedRequest = generateInputs.find((input) => input.quickStart === 'music_bed');
    const bedJob = await until(
      async () => jobIds[0],
      (value) => Boolean(value),
      10_000,
    );
    check(
      'the card starts generate with the chip’s mood, duck on, from 0:00 and no length of its own',
      Boolean(bedJob) &&
        bedRequest?.duck === true &&
        bedRequest.place?.atSec === 0 &&
        bedRequest.durationSec === undefined &&
        (bedRequest.prompt ?? '').startsWith('Calm instrumental'),
      `${bedJob ?? 'no job'} · ${JSON.stringify(bedRequest)}`,
    );
    const bedStartedMs = Date.now();
    const bedDone = bedJob ? await settled(page, bedJob) : { state: 'missing', text: '' };
    check(
      'the music bed job completes in the Results list',
      bedDone.state === 'completed',
      `${bedDone.state} after ${((Date.now() - bedStartedMs) / 1000).toFixed(1)} s · ${bedDone.text}`,
    );
    project = await until(
      () => getProject(api, projectId),
      (value) => tagged(value, 'music-bed').length > 0,
    );
    const bed = tagged(project, 'music-bed')[0];
    const bedKeys = volumeKeys(bed);
    const dips = bedKeys.filter((key) => Number(key.value) < (bed?.volume ?? 1) * 0.5);
    check(
      'the bed is on an audio lane from 0:00, as long as the edit, with audio.volume ducking keys',
      Boolean(bed) &&
        near(bed?.timelineStartSec, 0, 0.01) &&
        near(bed?.durationSec, project.durationSec, 0.05) &&
        bedKeys.length >= 4 &&
        dips.length >= 2,
      bed
        ? `${bed.durationSec.toFixed(2)} s @${bed.timelineStartSec} · ${bedKeys.length} keys (${bedKeys
            .map((key) => `${key.timeSec.toFixed(2)}=${Number(key.value).toFixed(2)}`)
            .join(' ')})`
        : 'no music-bed clip',
    );
    const line = page.locator(`[data-clip-id="${bed?.id}"]:visible [data-volume-line]`);
    const lineShown = await shows(line, 1, 15_000);
    check(
      'the audio lane draws the bed’s ducking as a volume line over its waveform',
      lineShown && (await line.getAttribute('data-volume-line')) === String(bedKeys.length),
      `line ${lineShown ? `with ${await line.getAttribute('data-volume-line')} keys` : 'not visible'}`,
    );

    // ── Generate ▸ Voiceover at the playhead ──────────────────────────────────────────
    await seek(page, pxPerSec, VOICE_AT_SEC);
    dialog = await openCard(page, 'voiceover');
    await dialog.getByRole('textbox', { name: 'Script' }).fill(SCRIPT);
    await dialog.locator('[data-voice-preset="Warm, confident, Mexican Spanish"]').click();
    const placeLabel = await dialog.locator('label[for="quick-start-place"]').innerText();
    await dialog.getByRole('button', { name: 'Generate', exact: true }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 30_000 });
    const voiceRequest = generateInputs.find((input) => input.quickStart === 'voiceover');
    const voiceJob = await until(
      async () => jobIds[1],
      (value) => Boolean(value),
      10_000,
    );
    const playheadAt = voiceRequest?.place?.atSec;
    check(
      'Voiceover: the script and a voice preset go to generate, placed at the playhead',
      Boolean(voiceJob) &&
        voiceRequest?.prompt === SCRIPT &&
        voiceRequest.voice === 'Warm, confident, Mexican Spanish' &&
        near(playheadAt, VOICE_AT_SEC, 0.15),
      `${voiceJob ?? 'no job'} · "${placeLabel}" · ${JSON.stringify(voiceRequest)}`,
    );
    const voiceDone = voiceJob ? await settled(page, voiceJob) : { state: 'missing', text: '' };
    check(
      'the voiceover job completes in the Results list',
      voiceDone.state === 'completed',
      `${voiceDone.state} · ${voiceDone.text}`,
    );
    project = await until(
      () => getProject(api, projectId),
      (value) => tagged(value, 'voiceover').length > 0,
    );
    const voice = tagged(project, 'voiceover')[0];
    check(
      'the voiceover sits on an audio lane at the playhead',
      Boolean(voice) && near(voice?.timelineStartSec, playheadAt ?? VOICE_AT_SEC, 0.01),
      voice
        ? `@${voice.timelineStartSec.toFixed(3)} s for ${voice.durationSec.toFixed(2)} s (playhead ${playheadAt})`
        : 'no voiceover clip',
    );
    await expect(visible(page.locator(`[data-clip-id="${voice?.id}"]`)))
      .toHaveCount(1, { timeout: 15_000 })
      .catch(() => undefined);
    const reducked = volumeKeys(tagged(project, 'music-bed')[0]);
    note(
      `after the voiceover the bed has ${reducked.length} audio.volume keys (was ${bedKeys.length}): ${reducked
        .map((key) => `${key.timeSec.toFixed(2)}=${Number(key.value).toFixed(2)}`)
        .join(' ')}`,
    );

    // ── Concept Reel: the catalog, its cost, cancelled ───────────────────────────────
    const requestsBefore = generateInputs.length;
    dialog = await openCard(page, 'headless_concept');
    const concepts = dialog.locator('[data-concept]');
    await expect(concepts).toHaveCount(HEADLESS_CONCEPTS.length, { timeout: 10_000 });
    const firstConcept = HEADLESS_CONCEPTS[0];
    const firstText = firstConcept
      ? await dialog.locator(`[data-concept="${firstConcept.id}"]`).innerText()
      : '';
    await dialog.locator(`[data-concept="${firstConcept?.id}"] [role="radio"]`).click();
    const cost = await dialog.locator('[data-testid="concept-cost"]').innerText();
    const guarded = await visible(dialog.getByRole('button', { name: 'Generate reel' })).count();
    const listed = await concepts.count();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 10_000 });
    check(
      'Concept Reel: the whole headless catalog with label, summary and when-to-use, and its dollar cost',
      Boolean(firstConcept) &&
        firstText.includes(firstConcept?.label ?? '?') &&
        firstText.includes(firstConcept?.summary.slice(0, 40) ?? '?') &&
        firstText.includes(firstConcept?.whenToUse.slice(0, 40) ?? '?') &&
        /Up to \$\d+/.test(cost) &&
        guarded === 1,
      `${listed} concepts · "${cost}"`,
    );
    check(
      'Concept Reel: cancelled — no reel was generated',
      generateInputs.length === requestsBefore &&
        !generateInputs.some((input) => input.quickStart === 'headless_concept'),
      `${generateInputs.length - requestsBefore} generate request(s) after opening it`,
    );

    // ── the Library: an image starts a timeline ───────────────────────────────────────
    const { data: images } = await media
      .from('assets')
      .select('id')
      .eq('brand_id', BRAND)
      .eq('kind', 'image')
      .not('head_version_id', 'is', null)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(1);
    const imageId = (images as Array<{ id: string }> | null)?.[0]?.id;
    if (imageId) {
      const boundBefore = await resolveBound(api, imageId);
      await page.goto(`${frontend.url}/library?assetId=${imageId}`, { timeout: 300_000 });
      const edit = visible(page.getByRole('button', { name: 'Edit in timeline' }));
      const offered = await shows(edit, 1, 60_000);
      let opened: EditorProjectV2 | null = null;
      if (offered) {
        await edit.click();
        await page.waitForURL(/\/studio\/video\/[0-9a-f-]{36}/, { timeout: 120_000 });
        const openedId = /\/studio\/video\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
        if (openedId && openedId !== boundBefore) createdProjects.push(openedId);
        opened = openedId ? await getProject(api, openedId) : null;
      }
      const overlay = opened
        ? clips(opened).find(
            (clip) =>
              clip.kind === 'overlay' &&
              clip.source.sourceType === 'library_asset' &&
              clip.source.assetId === imageId,
          )
        : undefined;
      check(
        'a Library image offers "Edit in timeline" and opens an edit with the image on it',
        offered && Boolean(opened) && (boundBefore !== null || Boolean(overlay)),
        `${imageId} · offered ${offered} · ${opened ? `project ${opened.projectId} (${boundBefore ? 'already bound' : 'new'}), ${clips(opened).length} clip(s), overlay ${Boolean(overlay)}` : 'not opened'}`,
      );
    } else {
      check('a Library image offers "Edit in timeline"', false, 'the bench brand has no image');
    }

    check(
      'no uncaught page errors',
      pageErrors.length === 0,
      pageErrors.slice(0, 3).join(' | ') || 'none',
    );
    note(
      'NOT EXERCISED here: generating a concept reel (paid, owner-gated), the workspace preview hearing the ducked bed (unit-tested: webAudioPreviewEngine volumeAutomation), export of the ducked mix (videoeditor:audio:render:bench), audio and image "Edit in timeline" beyond this one image.',
    );
    await context.close();
  } catch (error) {
    check(
      'bench ran to completion',
      false,
      error instanceof Error ? error.message.slice(0, 500) : String(error),
    );
  } finally {
    // ── cleanup + net-zero ────────────────────────────────────────────────────────────
    try {
      // Generated sound is filed under the project that asked for it.
      const generated = await projectAssets(admin, BRAND, createdProjects);
      const ids = generated.map((asset) => asset.id);
      // The run's storage, read while the rows exist, and the source's transcript when this run
      // was the first to keep it.
      const ledger = await ownedStorage(admin, BRAND, generated);
      ledger.objects.push(...sourceTranscripts);
      if (ids.length > 0) {
        // A probe a deployed worker is mid-way through would write after the delete.
        await until(
          async () =>
            (
              await media
                .from('media_probe_jobs')
                .select('state')
                .in('asset_id', ids)
                .in('state', ['queued', 'leased'])
            ).data ?? [],
          (rows) => rows.length === 0,
          120_000,
        );
        for (const table of ['preview_jobs', 'media_probe_jobs', 'asset_renditions']) {
          await media.from(table).delete().in('asset_id', ids);
        }
      }
      const netZero = await proveNetZero(admin, BRAND, {
        id: RUN,
        ledger,
        assets: generated,
        projects: createdProjects,
      });
      for (const step of netZero.steps) grade(step);
      for (const line of netZero.notes) note(line);
      note(
        `generated assets ${ids.length}; the source transcript ${sourceTranscripts.length > 0 ? 'was not kept before, so this run owned it' : 'was kept before the run, so it stays'}`,
      );
      if (session) grade(await jobRows(admin, session.userId, jobIds));
    } catch (error) {
      check('cleanup', false, error instanceof Error ? error.message : String(error));
    }
    if (session && previousActiveBrand && previousActiveBrand !== BRAND) {
      await admin.schema('brand_profiles').from('user_brand_preferences').upsert(
        {
          user_id: session.userId,
          active_brand_id: previousActiveBrand,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      );
    }
    for (const server of servers.reverse()) server.stop();
  }
  note(`run ${RUN}`);
  const failures = printEnvelope();
  expect(failures, 'graded FAIL steps').toBe(0);
});

test('Library native: recorded images and audio on appropriate tracks', async ({ browser }) => {
  test.skip(!LIBRARY_JOURNEY, 'Set VIDEO_EDITOR_LIBRARY_JOURNEY=1 for loopback Library imports.');
  const folder = process.env.VIDEO_EDITOR_LIBRARY_OUTPUT ?? `/tmp/video-library-${RUN}`;
  mkdirSync(folder, { recursive: true });
  const servers: Server[] = [],
    projectIds: string[] = [];
  const owned: Array<{
    assetId?: string;
    versionId?: string;
    path: string;
    kind: 'image' | 'audio';
    file: string;
    durationSec?: number;
  }> = [];
  const timings: Array<{ case: number; kind: string; durationMs: number }> = [];
  let session: Awaited<ReturnType<typeof mintSessionBundleForEmail>> | undefined;
  let context: Awaited<ReturnType<typeof browser.newContext>> | undefined;
  let previousBrand: string | null | undefined,
    changedBrand = false;
  let before: Revisions | undefined;
  let ledger: StorageLedger | undefined;
  const ledgerAssets: { id: string; storagePath: string }[] = [];
  try {
    if (!/^[a-f0-9-]{36}$/.test(BRAND)) throw new Error('Invalid fixture brand');
    const file = process.env.VIDEO_EDITOR_RECORDED_FIXTURE;
    if (!file) throw new Error('Library journey requires actual recorded source.');
    const sourceBytes = readFileSync(file);
    note(`f03 recorded source SHA256: ${createHash('sha256').update(sourceBytes).digest('hex')}`);
    const skip = PROD
      ? 'f03 paid generation, STT, upload/recording, GCS and native Export'
      : `f03 paid generation, STT, upload/recording, GCS, ${NATIVE_EXPORT_URL ? 'full browser-export feature certification' : 'native Export'} and current production`;
    const scope = `Actual stored Library image/audio picker imports on ${PROD ? 'the deployed app' : 'loopback'} only.`;
    rec.record(skip, 'SKIP', scope);
    results.push({
      step: skip,
      grade: 'SKIP',
      detail: scope,
    });
    let frontendUrl: string;
    let backendUrl: string;
    if (PROD) {
      try {
        before = await servingRevisions(PROD);
      } catch (error) {
        check(
          FRONTEND_REVISION_STEP,
          false,
          error instanceof Error ? error.message : String(error),
        );
        throw error;
      }
      frontendUrl = PROD;
      backendUrl = PRODUCTION_BACKEND;
      note(
        `production: Frontend ${PROD} at ${before.frontend}, Backend ${PRODUCTION_BACKEND} at ${before.backend}`,
      );
    } else {
      const port = await freePort(),
        backend = await bootBackend(
          `http://localhost:${port}`,
          NATIVE_EXPORT_URL ? { CONTINUUM_RENDER_SERVICE_URL: NATIVE_EXPORT_URL } : {},
        );
      servers.push(backend);
      const frontend = await bootFrontend(port, backend.url, '.next/video-generate-e2e');
      servers.push(frontend);
      frontendUrl = frontend.url;
      backendUrl = backend.url;
    }
    process.env.PLAYWRIGHT_BASE_URL = frontendUrl;
    session = await mintSessionBundleForEmail(OWNER_EMAIL);
    const api: Api = { base: backendUrl, token: session.accessToken };
    const prefs = admin.schema('brand_profiles').from('user_brand_preferences');
    const { data: pref, error: prefError } = await prefs
      .select('active_brand_id')
      .eq('user_id', session.userId)
      .maybeSingle();
    if (prefError) throw prefError;
    previousBrand = pref ? pref.active_brand_id : undefined;
    const { error: setError } = await prefs.upsert(
      { user_id: session.userId, active_brand_id: BRAND, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
    if (setError) throw setError;
    changedBrand = true;
    writeFileSync(
      join(folder, 'cleanup-identity.json'),
      JSON.stringify(
        {
          userId: session.userId,
          previousBrand,
          sessionId: JSON.parse(
            Buffer.from(session.accessToken.split('.')[1]!, 'base64url').toString(),
          ).session_id,
        },
        null,
        2,
      ),
    );
    const { buildRegisterGeneratedAssetOperation } = await import(
      '../../Continuum-Backend/App/media/registerGeneratedAsset'
    );
    for (let i = 0; i < 3; i += 1) {
      for (const kind of ['image', 'audio'] as const) {
        const ext = kind === 'image' ? 'png' : 'wav',
          fileName = `library-${RUN}-${i}.${ext}`;
        const derived = join(folder, fileName),
          durationSec = 3 + i;
        execFileSync('ffmpeg', [
          '-v',
          'error',
          '-y',
          '-ss',
          String(kind === 'image' ? i * 2 : 0),
          '-i',
          file,
          ...(kind === 'image'
            ? ['-frames:v', '1']
            : ['-vn', '-t', String(durationSec), '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le']),
          derived,
        ]);
        const bytes = readFileSync(derived),
          path = `${BRAND}/video-library-bench/${RUN}/${fileName}`;
        const item = { path, kind, file: derived, ...(kind === 'audio' ? { durationSec } : {}) };
        owned.push(item);
        const mime = kind === 'image' ? 'image/png' : 'audio/wav';
        const { error: uploadError } = await admin.storage
          .from('media-library')
          .upload(path, bytes, { contentType: mime });
        if (uploadError) throw uploadError;
        const operation = buildRegisterGeneratedAssetOperation({
          brandId: BRAND,
          kind,
          bucket: 'media-library',
          storagePath: path,
          fileName,
          mimeType: mime,
          createdBy: session.userId,
          ...(kind === 'image' ? { width: 800, height: 450 } : { durationMs: durationSec * 1000 }),
          sizeBytes: bytes.length,
          checksum: createHash('sha256').update(bytes).digest('hex'),
          source: 'canvas',
          operation: 'video_editor_library_fixture',
          originRef: { bench: BENCH, recordedSource: true },
        });
        const { data, error } = await media.rpc('library_execute_operation', {
          p_action: operation.action,
          p_payload: { ...operation, actor: session.userId },
        });
        if (error) throw error;
        const receipt = registerGeneratedAssetResponseSchema.parse(data);
        Object.assign(item, { assetId: receipt.assetId, versionId: receipt.versionId });
        check(
          `f03 case${i} ${kind}: actual recorded bytes registered`,
          receipt.status === 'created',
        );
      }
    }
    writeFileSync(
      join(folder, 'sources.json'),
      JSON.stringify(
        owned.map((x) => ({
          ...x,
          sha256: createHash('sha256').update(readFileSync(x.file)).digest('hex'),
        })),
        null,
        2,
      ),
    );
    context = await browser.newContext({
      storageState: session.state,
      viewport: { width: 1600, height: 1000 },
    });
    await context.grantPermissions(['local-network-access'], { origin: frontendUrl });
    await context.addInitScript(() => {
      const starts: Array<{ sampleRate: number; offset: number; whenSec: number; pcm: number[] }> =
        [];
      Object.assign(window, { __libraryAudioStarts: starts });
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
        const offset = args[1] ?? 0;
        if (this.buffer)
          starts.push({
            sampleRate: this.buffer.sampleRate,
            whenSec: args[0] ?? 0,
            offset,
            pcm: Array.from(
              this.buffer
                .getChannelData(0)
                .slice(
                  Math.round(offset * this.buffer.sampleRate),
                  Math.round(offset * this.buffer.sampleRate) + 4096,
                ),
            ),
          });
        return Reflect.apply(start, this, args);
      };
    });
    const page = await context.newPage(),
      errors: string[] = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(e.message));
    for (let i = 0; i < 3; i += 1) {
      await page.goto(`${frontendUrl}/studio/video/new`, { timeout: 300000 });
      await page.waitForURL(/\/studio\/video\/[0-9a-f-]{36}/, { timeout: 180000 });
      const id = /\/studio\/video\/([0-9a-f-]{36})/.exec(page.url())?.[1];
      if (!id) throw new Error('Missing native project');
      projectIds.push(id);
      await page.locator('[data-testid="video-studio-edit"]').waitFor({ timeout: 180000 });
      const initial = await getProject(api, id);
      for (const kind of ['image', 'audio'] as const) {
        const asset = owned[i * 2 + (kind === 'image' ? 0 : 1)]!;
        const before = await getProject(api, id);
        const start = await page.evaluate(() => performance.now());
        await page.getByRole('button', { name: 'Add media', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Add media from the Library' });
        const tile = dialog.locator(`[data-asset-id="${asset.assetId}"]`);
        await tile.waitFor({ timeout: 10000 });
        const loaded = await page.evaluate(() => performance.now());
        await tile.click();
        const selected = await page.evaluate(() => performance.now());
        const responsePromise = page.waitForResponse(
          (r) =>
            r.url().endsWith(`/video-projects/${id}/ops/add_clip`) &&
            r.request().method() === 'POST',
        );
        await dialog.getByRole('button', { name: 'Add 1', exact: true }).click();
        const response = await responsePromise,
          output = await response.json();
        check(
          `f03 case${i} ${kind}: native picker operation succeeds`,
          response.ok(),
          `HTTP${response.status()}`,
        );
        if (!response.ok()) throw new Error(JSON.stringify(output));
        const saved = await page.evaluate(() => performance.now());
        await page.locator(`[data-clip-id="${output.clipId}"]:visible`).waitFor();
        if (kind === 'image')
          await page.waitForFunction(
            (path) =>
              Array.from(
                document.querySelectorAll<HTMLImageElement>('[data-testid="edit-stage"] img'),
              ).some(
                (img) => img.currentSrc.includes(path) && img.complete && img.naturalWidth === 800,
              ),
            asset.path,
          );
        const end = await page.evaluate(() => performance.now()),
          after = await getProject(api, id);
        timings.push({ case: i, kind, durationMs: end - start });
        const timingComponents = {
          libraryLoadMs: loaded - start,
          selectionMs: selected - loaded,
          confirmAndCommitMs: saved - selected,
          refreshAndPreviewMs: end - saved,
        };
        const track = after.tracks.find((t) => t.id === output.trackId),
          clip = track?.clips.find((c) => c.id === output.clipId);
        check(
          `f03 case${i} ${kind}: immutable source on appropriate track`,
          track?.kind === (kind === 'image' ? 'overlay' : 'audio') &&
            clip?.kind === (kind === 'image' ? 'overlay' : 'audio') &&
            'source' in clip &&
            clip.source.sourceType === 'library_asset' &&
            clip.source.assetId === asset.assetId &&
            clip.source.renditionId === asset.versionId,
        );
        check(
          `f03 case${i} ${kind}: exactly one persisted revision`,
          after.revision === before.revision + 1 && output.commit.revision === after.revision,
        );
        check(
          `f03 case${i} ${kind}: real source duration`,
          Boolean(
            clip &&
              Math.abs(clip.durationSec - (kind === 'image' ? 3 : asset.durationSec!)) < 0.001,
          ),
        );
        writeFileSync(
          join(folder, `${i}-${kind}-readback.json`),
          JSON.stringify(
            { before, after, output, timing: timings.at(-1), timingComponents },
            null,
            2,
          ),
        );
      }
      const offer = page.locator('[data-testid="brief-dialog"]:visible');
      if (await offer.count()) {
        await page.keyboard.press('Escape');
        await expect(offer).toHaveCount(0);
      }
      await page.screenshot({ path: join(folder, `${i}-native.png`) });
      check(
        `f03 case${i}: image-only sequence has no empty-video prompt`,
        (await page
          .getByText('Drag clips from the media bin onto the timeline', { exact: true })
          .count()) === 0,
      );
      const play = page.getByRole('button', { name: 'Play preview', exact: true });
      const enabled = await play.isEnabled();
      check(`f03 case${i}: image/audio sequence permits native playback`, enabled);
      if (enabled) {
        await play.click();
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                (window as unknown as { __libraryAudioStarts: unknown[] }).__libraryAudioStarts
                  .length,
            ),
          )
          .toBeGreaterThan(0);
        await page.getByRole('button', { name: 'Pause preview', exact: true }).click();
        const started = await page.evaluate(
          () =>
            (
              window as unknown as {
                __libraryAudioStarts: Array<{
                  sampleRate: number;
                  offset: number;
                  whenSec: number;
                  pcm: number[];
                }>;
              }
            ).__libraryAudioStarts,
        );
        const observed = {
          ...started[0]!,
          pcm: started.flatMap((chunk) => chunk.pcm).slice(0, 4096),
        };
        const contiguous =
          started.length >= 2 &&
          Math.abs(
            started[1]!.whenSec -
              started[0]!.whenSec -
              started[0]!.pcm.length / observed.sampleRate,
          ) < 0.000001;
        const expected = execFileSync('ffmpeg', [
          '-v',
          'error',
          '-i',
          owned[i * 2 + 1]!.file,
          '-f',
          'f32le',
          '-ac',
          '1',
          '-ar',
          String(observed.sampleRate),
          'pipe:1',
        ]);
        let error = 0,
          energy = 0;
        for (let n = 0; n < observed.pcm.length; n += 1) {
          const value = expected.readFloatLE(
            (n + Math.round(observed.offset * observed.sampleRate)) * 4,
          );
          energy += value * value;
          error += (observed.pcm[n]! - value) ** 2;
        }
        check(
          `f03 case${i}: native scheduled audio matches independent recorded PCM`,
          contiguous &&
            observed.sampleRate > 0 &&
            observed.pcm.length === 4096 &&
            energy > 0.000001 &&
            error / energy <= 0.001,
          JSON.stringify({ energy, relativeSquaredError: error / energy }),
        );
        writeFileSync(
          join(folder, `${i}-audio-playback.json`),
          JSON.stringify(
            {
              observed,
              firstChunks: started.slice(0, 2),
              energy,
              relativeSquaredError: error / energy,
            },
            null,
            2,
          ),
        );
      }
      const added = await getProject(api, id);
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect
        .poll(
          async () =>
            (await getProject(api, id)).tracks
              .filter((t) => t.kind === 'audio')
              .flatMap((t) => t.clips).length,
        )
        .toBe(0);
      const undoneAudio = await getProject(api, id);
      writeFileSync(
        join(folder, `${i}-first-undo.json`),
        JSON.stringify(
          {
            undoneAudio,
            priorImage: JSON.parse(readFileSync(join(folder, `${i}-image-readback.json`), 'utf8'))
              .after,
          },
          null,
          2,
        ),
      );
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect
        .poll(async () => JSON.stringify((await getProject(api, id)).tracks))
        .toBe(JSON.stringify(initial.tracks));
      check(`f03 case${i}: native undo restores exact blank tracks`, true);
      for (let redo = 0; redo < 2; redo += 1) {
        await page.getByRole('button', { name: 'Redo', exact: true }).click();
        await expect.poll(async () => clips(await getProject(api, id)).length).toBe(redo + 1);
      }
      await page.reload();
      await page.locator('[data-testid="video-studio-edit"]').waitFor({ timeout: 180000 });
      const reopened = await getProject(api, id);
      check(
        `f03 case${i}: both appropriate tracks survive reload`,
        JSON.stringify(reopened.tracks) === JSON.stringify(added.tracks),
      );
      if (NATIVE_EXPORT_URL) {
        const button = page.getByRole('button', { name: 'Export', exact: true });
        const enabled = await button.isEnabled();
        check(`native export case${i}: real image/audio sequence can export`, enabled);
        await page.screenshot({ path: join(folder, `${i}-export-ready.png`) });
        if (!enabled) continue;
        await button.click();
        const dialog = page.locator('[data-testid="video-studio-export-dialog"]');
        await dialog.locator('[data-testid="export-preset-youtube"]').click();
        await dialog.getByRole('button', { name: 'Fit (letterbox)', exact: true }).click();
        const exported = page.waitForResponse(
          (response) =>
            response.url().endsWith(`/video-projects/${id}/ops/export`) &&
            response.request().method() === 'POST',
        );
        const start = performance.now();
        await dialog.locator('[data-testid="export-start"]').click();
        const response = await exported,
          output = await response.json();
        check(
          `native export case${i}: actual export operation succeeds`,
          response.ok(),
          `HTTP${response.status()}`,
        );
        writeFileSync(join(folder, `${i}-export-operation.json`), JSON.stringify(output, null, 2));
        if (!response.ok()) continue;
        const terminal = await until(
          async () => {
            const status = await postOp(api, id, 'export_status', { jobId: output.jobId });
            if (status.status !== 200) throw new Error(status.text);
            return JSON.parse(status.text) as { state: string; error?: string };
          },
          (status) => ['completed', 'failed'].includes(status.state),
          180000,
        );
        writeFileSync(join(folder, `${i}-export-terminal.json`), JSON.stringify(terminal, null, 2));
        if (terminal.state !== 'completed')
          throw new Error(
            `Native export ${terminal.state}: ${terminal.error ?? 'no terminal result'}`,
          );
        await dialog.locator('[data-testid="export-complete"]').waitFor();
        const downloadPromise = page.waitForEvent('download');
        await dialog.getByRole('link', { name: 'Download MP4', exact: true }).click();
        const download = await downloadPromise,
          path = join(folder, `${i}-native-export.mp4`);
        await download.saveAs(path);
        const durationMs = performance.now() - start;
        const metadata = JSON.parse(
          execFileSync(
            'ffprobe',
            ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path],
            { encoding: 'utf8' },
          ),
        ) as {
          streams: Array<{ codec_type: string; width?: number; height?: number }>;
          format: { duration: string };
        };
        const picture = metadata.streams.find((stream) => stream.codec_type === 'video');
        const project = await getProject(api, id);
        check(
          `native export case${i}: downloaded MP4 has actual picture audio and duration`,
          picture?.width === 1920 &&
            picture.height === 1080 &&
            metadata.streams.some((stream) => stream.codec_type === 'audio') &&
            Math.abs(Number(metadata.format.duration) - project.durationSec) <= 1 / 30,
        );
        check(
          `native export case${i}: complete native export and download within120000ms`,
          durationMs > 0 && durationMs <= 120000,
        );
        writeFileSync(
          join(folder, `${i}-export-readback.json`),
          JSON.stringify(
            {
              project,
              output,
              durationMs,
              metadata,
              sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
              downloadFailure: await download.failure(),
            },
            null,
            2,
          ),
        );
        await page.screenshot({ path: join(folder, `${i}-export-complete.png`) });
        await page.keyboard.press('Escape');
      }
    }
    check('f03 no uncaught native page errors', errors.length === 0, errors.join(' | '));
    check(
      'f03 all six full Library load/select/add samples pass1000ms',
      timings.length === 6 && timings.every((t) => t.durationMs > 0 && t.durationMs <= 1000),
    );
  } catch (e) {
    check('f03 actual native journey completes', false, e instanceof Error ? e.message : String(e));
  } finally {
    writeFileSync(join(folder, 'save-timings.json'), JSON.stringify(timings, null, 2));
    note(`speed samples: ${JSON.stringify({ library_import: timings.map((t) => t.durationMs) })}`);
    await context?.close();
    if (PROD) {
      // Production has no SQL door to storage.objects: the fixtures' own paths, then everything
      // the rows name, read while the rows exist.
      ledgerAssets.push(
        ...owned.flatMap((x) => (x.assetId ? [{ id: x.assetId, storagePath: x.path }] : [])),
      );
      ledger = {
        objects: owned.map((x) => ({ bucket: 'media-library', path: x.path })),
        folders: [],
      };
      try {
        ledgerAssets.push(...(await projectAssets(admin, BRAND, projectIds)));
        const rows = await ownedStorage(admin, BRAND, ledgerAssets);
        ledger.objects.push(...rows.objects);
        ledger.folders.push(...rows.folders);
      } catch (e) {
        check('f03 owned cleanup completes', false, e instanceof Error ? e.message : String(e));
      }
    }
    try {
      await (async () => {
        if (NATIVE_EXPORT_URL && projectIds.length) {
          const { data: jobs, error: jobError } = await media
            .from('client_render_jobs')
            .select('id,state,result_asset_ids')
            .eq('brand_id', BRAND)
            .in('source_id', projectIds);
          if (jobError) throw jobError;
          writeFileSync(join(folder, 'export-cleanup-jobs.json'), JSON.stringify(jobs, null, 2));
          if (
            (jobs ?? []).some((job) => !['completed', 'failed', 'superseded'].includes(job.state))
          )
            throw new Error('Owned export remains live; retain exact fixtures for recovery.');
          for (const assetId of (jobs ?? []).flatMap((job) => job.result_asset_ids as string[])) {
            const { data: versions, error: versionError } = await media
              .from('asset_versions')
              .select('bucket,storage_path')
              .eq('asset_id', assetId)
              .eq('brand_id', BRAND);
            if (versionError) throw versionError;
            for (const version of versions ?? []) {
              const { error } = await admin.storage
                .from(version.bucket)
                .remove([version.storage_path]);
              if (error) throw error;
            }
            const { error } = await media
              .from('assets')
              .delete()
              .eq('id', assetId)
              .eq('brand_id', BRAND);
            if (error) throw error;
            execFileSync('docker', [
              'exec',
              '-i',
              'supabase_db_continuum',
              'psql',
              '-U',
              'postgres',
              '-d',
              'postgres',
              '-v',
              'ON_ERROR_STOP=1',
              '-At',
              '-c',
              `delete from library_internal.operation_receipts where brand_id='${BRAND}' and response->>'assetId'='${assetId}';`,
            ]);
          }
          const { error } = await media
            .from('client_render_jobs')
            .delete()
            .eq('brand_id', BRAND)
            .in('source_id', projectIds);
          if (error) throw error;
          check('native export owned jobs and output assets removed', true);
        }
      })();
      await removeProjects(admin, BRAND, projectIds);
      const { count, error } = await media
        .from('editor_projects')
        .select('id', { count: 'exact', head: true })
        .in('id', projectIds);
      check('f03 owned projects removed', !error && count === 0);
      for (const asset of owned) {
        const { error: storageError } = await admin.storage
          .from('media-library')
          .remove([asset.path]);
        const { error: assetError } = asset.assetId
          ? await media.from('assets').delete().eq('id', asset.assetId).eq('brand_id', BRAND)
          : { error: null };
        check(`f03 owned ${asset.kind} media removed`, !storageError && !assetError);
        // In production proveNetZero sweeps these receipts by asset id ('net zero: register receipts').
        if (asset.assetId && !PROD)
          execFileSync(
            'docker',
            [
              'exec',
              '-i',
              'supabase_db_continuum',
              'psql',
              '-U',
              'postgres',
              '-d',
              'postgres',
              '-v',
              'ON_ERROR_STOP=1',
              '-At',
              '-c',
              `delete from library_internal.operation_receipts where brand_id='${BRAND}' and response->>'assetId'='${asset.assetId}'; select count(*) from library_internal.operation_receipts where brand_id='${BRAND}' and response->>'assetId'='${asset.assetId}';`,
            ],
            { encoding: 'utf8' },
          );
      }
      if (session && changedBrand) {
        const prefs = admin.schema('brand_profiles').from('user_brand_preferences');
        const { error } =
          previousBrand === undefined
            ? await prefs.delete().eq('user_id', session.userId)
            : await prefs.upsert(
                {
                  user_id: session.userId,
                  active_brand_id: previousBrand,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'user_id' },
              );
        check('f03 prior brand preference restored', !error);
      }
      if (session) {
        const { error } = await admin.auth.admin.signOut(session.accessToken, 'local');
        check('f03 own session revoked', !error);
      }
    } catch (e) {
      check('f03 owned cleanup completes', false, e instanceof Error ? e.message : String(e));
    }
    if (ledger)
      try {
        const proof = await proveNetZero(admin, BRAND, {
          id: RUN,
          ledger,
          assets: ledgerAssets,
          projects: projectIds,
        });
        for (const step of proof.steps) grade(step);
        for (const message of proof.notes) note(message);
      } catch (e) {
        check('f03 owned cleanup completes', false, e instanceof Error ? e.message : String(e));
      }
    for (const server of servers.reverse()) server.stop();
  }
  if (PROD && before) await verifyServingRevisions({ check, note }, PROD, before);
  writeFileSync(join(folder, 'summary.json'), JSON.stringify({ results, notes }, null, 2));
  expect(printEnvelope(), 'graded FAIL steps').toBe(0);
});
