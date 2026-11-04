// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// Climb harness: one assertion per rubric claim (docs/hillclimb/forge-editing-20261104.md, rubric v1).
// Train and sealed checks share these so a claim means the same thing on every case. Every wait is
// ≤ 3000 ms, so a missing capability fails on an assertion, not on the test timeout. Not a spec.
import { expect } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { BRAND, resetHarness, spies, state, writeSpies } from './backend';
import { isDisabled, mainButtons, mainStatuses, mainTextMatching, nameOf, nearbyText, visibleText } from './screen';

/** Per-test budget. Individual waits stay ≤ 3000 ms. */
export const T = 30_000;
const WAIT = { timeout: 3000 };
const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));
const fail = (message: string): never => {
  throw new Error(message);
};

// "Download original…" / "Download edited…": the ellipsis stands for the rest of the name.
export const DOWNLOAD_ORIGINAL = /^download original/i;
export const DOWNLOAD_EDITED = /^download edited/i;

async function findMainButton(name: RegExp, { enabled = false } = {}) {
  let found: HTMLElement | undefined;
  await waitFor(() => {
    found = mainButtons(name).find((button) => !enabled || !isDisabled(button));
    if (!found)
      fail(`no ${enabled ? 'enabled ' : ''}main-screen button named ${name}; main-screen buttons: ${JSON.stringify(mainButtons(/./).map(nameOf))}`);
  }, WAIT);
  return found!;
}
const called = async (spy: { mock: { calls: unknown[] } }, what: string) =>
  waitFor(() => { if (!spy.mock.calls.length) fail(`${what} was not called`); }, WAIT);

/** C1: one downloadLibraryAsset call for the golden source. */
export async function checkDownloadOriginal(expected: { assetId: string; versionId?: string }) {
  fireEvent.click(await findMainButton(DOWNLOAD_ORIGINAL));
  await called(spies.downloads, 'downloadLibraryAsset');
  await settle();
  expect(spies.downloads).toHaveBeenCalledTimes(1);
  const [request] = spies.downloads.mock.calls[0]!;
  expect(request.brandId).toBe(BRAND);
  expect(request.assetId).toBe(expected.assetId);
  if (expected.versionId) expect(request.versionId).toBe(expected.versionId);
}

/** C2: an enabled "Download edited…" fetches this revision's package and starts a browser download. */
export async function checkDownloadEdited(revision: number) {
  fireEvent.click(await findMainButton(DOWNLOAD_EDITED, { enabled: true }));
  await called(spies.packageFetches, 'fetchTemplateAuthoringArtifactPackage');
  const [, artifact] = spies.packageFetches.mock.calls.at(-1)!;
  expect(artifact.draftRevision).toBe(revision);
  expect(artifact.artifactId).toBe(state.compiled?.artifactId ?? '');
  let download = '';
  await waitFor(() => {
    const click = state.anchorClicks.find((item) => item.download && item.href);
    if (!click) fail(`no anchor with download + href was clicked: ${JSON.stringify(state.anchorClicks)}`);
    download = click!.download;
  }, WAIT);
  return download;
}

/** C3: "Download edited…" is present, disabled, says it is being prepared, and fetches nothing. */
export async function checkEditedPreparing() {
  const button = await findMainButton(DOWNLOAD_EDITED);
  expect(isDisabled(button)).toBe(true);
  expect(nearbyText(button)).toMatch(/preparing/i);
  fireEvent.click(button);
  await settle();
  expect(spies.packageFetches).not.toHaveBeenCalled();
}

/** C4: neither download makes a write call. */
export async function checkDownloadsWriteNothing() {
  const writes = writeSpies();
  const counts = () => Object.fromEntries(Object.entries(writes).map(([key, spy]) => [key, spy.mock.calls.length]));
  const before = counts();
  fireEvent.click(await findMainButton(DOWNLOAD_ORIGINAL));
  await called(spies.downloads, 'downloadLibraryAsset');
  await settle();
  expect(counts()).toEqual(before);
  fireEvent.click(await findMainButton(DOWNLOAD_EDITED, { enabled: true }));
  await called(spies.packageFetches, 'fetchTemplateAuthoringArtifactPackage');
  await settle();
  expect(counts()).toEqual(before);
}

/** C5: the edited file name has the template name, `r<N>` and the package's extension. */
export function checkEditedFileName(download: string, { templateName, revision, packageFilename }: {
  templateName: string; revision: number; packageFilename: string;
}) {
  // Case and separators are free (a file name may slug "Gallo Prices" as gallo-prices).
  const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  expect(slug(download)).toContain(slug(templateName));
  expect(download).toMatch(new RegExp(`(?:^|[^A-Za-z])r${revision}(?![0-9])`));
  const extension = packageFilename.slice(packageFilename.lastIndexOf('.')).toLowerCase();
  expect(download.toLowerCase().endsWith(extension)).toBe(true);
}

/**
 * C6: every published revision row in the Variants panel offers "Download…", which downloads that
 * revision's exact source. A row is the variant's card in the family tree (`data-variant`), which
 * shows its "Published · Revision N"; the person may open its collapsed sections. When the row has
 * several Download buttons (one per listed revision), one of them must download the published one.
 */
export async function checkPublishedRowsDownload(published: Array<{ variantId: string; sourceAssetId: string; sourceVersionId: string }>) {
  for (const details of document.querySelectorAll('details')) details.setAttribute('open', '');
  for (const revision of published) {
    let buttons: HTMLElement[] = [];
    await waitFor(() => {
      const row = document.querySelector(`[data-variant="${revision.variantId}"]`) ?? fail(`no row for variant ${revision.variantId}`);
      buttons = [...row.querySelectorAll<HTMLElement>('button,[role="button"]')].filter((item) => /^download/i.test(nameOf(item)));
      if (!buttons.length) fail(`published row ${revision.variantId} has no button named Download…; it has ${JSON.stringify([...row.querySelectorAll('button')].map(nameOf))}`);
    }, WAIT);
    const downloaded: unknown[] = [];
    let matched = false;
    for (const button of buttons) {
      spies.downloads.mockClear();
      fireEvent.click(button);
      await called(spies.downloads, 'downloadLibraryAsset');
      const [request] = spies.downloads.mock.calls.at(-1)!;
      downloaded.push({ assetId: request.assetId, versionId: request.versionId });
      if (request.assetId === revision.sourceAssetId && request.versionId === revision.sourceVersionId) {
        matched = true;
        break;
      }
    }
    if (!matched)
      fail(`no Download… in row ${revision.variantId} downloads ${revision.sourceAssetId}@${revision.sourceVersionId}; got ${JSON.stringify(downloaded)}`);
  }
}

/** C7: on a golden template, the original stays unchanged and publishing names a new variant. */
export async function checkOriginalStaysUnchanged() {
  await waitFor(() => {
    if (!mainTextMatching(/original/i, /intact|unchanged|untouched|stays/i).length)
      fail('no main-screen text says the original stays unchanged');
  }, WAIT);
  const publish = mainButtons(/publish/i);
  if (!publish.length) fail('no main-screen publish button');
  for (const button of publish) expect(nameOf(button)).toMatch(/new variant/i);
}

/** C8 (golden): the main screen names the Original as what is being edited. */
export async function checkNamesOriginal() {
  await waitFor(() => {
    if (!/\bOriginal\b/.test(visibleText())) fail('the main screen never says "Original"');
  }, WAIT);
}
/** C8 (variant): the main screen names the variant and its revision number. */
export async function checkNamesVariant(name: string, revision: number) {
  await waitFor(() => {
    const text = visibleText();
    if (!text.includes(name)) fail(`the main screen never names the variant "${name}"`);
    if (!new RegExp(`\\brevision\\s+${revision}\\b|\\br\\s?${revision}\\b`, 'i').test(text))
      fail(`the main screen never shows "revision ${revision}" or "r ${revision}"`);
  }, WAIT);
}

/**
 * C10: with a saved draft, a /^(discard|reset)/i button asks for confirmation; confirming writes a
 * draft with zero commands at the current expected revision, and never saves a variant or commits.
 * Each candidate button is tried on a fresh render of the case (`setup`), so one that clears without
 * asking cannot spoil the next.
 */
export async function checkDiscardConfirms(setup: () => Promise<void>) {
  const DISCARD = /^(discard|reset)/i;
  await setup();
  const candidates = () => screen.queryAllByRole('button', { name: DISCARD }).filter((button) => !isDisabled(button));
  const total = candidates().length;
  if (!total) fail(`no enabled button named ${DISCARD}; buttons: ${JSON.stringify(screen.queryAllByRole('button').map(nameOf))}`);
  const reasons: string[] = [];
  for (let index = 0; index < total; index++) {
    if (index) {
      cleanup();
      resetHarness();
      await setup();
    }
    const button = candidates()[index];
    if (!button) {
      reasons.push(`candidate ${index} vanished on re-render`);
      continue;
    }
    const outcome = await tryDiscard(button);
    if (outcome === true) return;
    reasons.push(`${nameOf(button)}: ${outcome}`);
  }
  fail(`no ${DISCARD} button confirms and clears the draft: ${reasons.join(' | ')}`);
}
async function tryDiscard(button: HTMLElement): Promise<true | string> {
  const revision = state.draft?.revision ?? 0;
  const puts = spies.draftPuts.mock.calls.length;
  state.confirms.length = 0;
  state.confirmAnswer = false;
  fireEvent.click(button);
  let dialog: HTMLElement | null = null;
  try {
    await waitFor(() => {
      dialog = screen.queryAllByRole('alertdialog')[0] ?? screen.queryAllByRole('dialog')[0] ?? null;
      if (!dialog && !state.confirms.length) fail('no confirmation');
    }, WAIT);
  } catch {
    return 'did not ask for confirmation';
  }
  if (spies.draftPuts.mock.calls.length !== puts) return 'wrote the draft before confirmation';
  if (dialog) {
    const confirm = within(dialog).queryAllByRole('button')
      .find((item) => /^(discard|reset|confirm|yes|clear|delete|remove)/i.test(nameOf(item)) && !/cancel|keep|back|close/i.test(nameOf(item)));
    if (!confirm) return 'the confirmation has no confirming button';
    fireEvent.click(confirm);
  } else {
    state.confirmAnswer = true;
    fireEvent.click(button);
  }
  try {
    await waitFor(() => {
      const put = spies.draftPuts.mock.calls.slice(puts).find(([, request]) => request.commands.length === 0);
      if (!put) fail('no empty draft write');
    }, WAIT);
  } catch {
    return 'confirming did not write a draft with zero commands';
  }
  const [, request] = spies.draftPuts.mock.calls.slice(puts).find(([, item]) => item.commands.length === 0)!;
  if (request.expectedRevision !== revision) return `empty draft written at expectedRevision ${request.expectedRevision}, not ${revision}`;
  await settle(500);
  if (spies.saveLayerVariant.mock.calls.length || spies.commit.mock.calls.length) return 'saved a variant or committed';
  return true;
}

/** C11 stage vocabulary (rubric: saving, checking, waiting for After Effects, ready to publish). */
export const STAGES = {
  saving: /saving/i,
  checking: /checking|preparing/i,
  waitingForAfterEffects: /waiting.{0,40}after effects/i,
  readyToPublish: /ready to publish/i,
} as const;
/**
 * C11: at each point, exactly one main-screen `role="status"` element names the current stage, and
 * its text changes from one stage to the next. `enter` drives the fake backend into the stage.
 */
export async function checkStageStatus(points: Array<{ stage: keyof typeof STAGES; enter: () => Promise<void> }>) {
  const seen: string[] = [];
  for (const point of points) {
    await point.enter();
    let text = '';
    await waitFor(() => {
      const naming = mainStatuses().filter((status) => STAGES[point.stage].test(status.text));
      if (naming.length !== 1)
        fail(`stage "${point.stage}": ${naming.length} main-screen status elements name it; statuses: ${JSON.stringify(mainStatuses().map((status) => status.text))}`);
      text = naming[0]!.text;
    }, WAIT);
    seen.push(text);
  }
  for (let index = 1; index < seen.length; index++) expect(seen[index]).not.toBe(seen[index - 1]);
}

/** C12: the agent request carries the selected layer's node id. */
export async function checkAgentCarriesSelection(nodeIds: string[]) {
  const toggle = screen.queryAllByRole('button', { name: /agent/i })[0] ?? fail('no Agent button');
  if (toggle.getAttribute('aria-pressed') !== 'true') fireEvent.click(toggle);
  const prompt = await screen.findByRole('textbox', { name: /agent|ask/i }, WAIT);
  fireEvent.change(prompt, { target: { value: 'Make this layer stand out more.' } });
  // The Send button beside the prompt (layer rows have "Send <layer> backward" buttons too).
  let send: HTMLElement | undefined;
  for (let scope = prompt.parentElement, level = 0; scope && !send && level < 4; scope = scope.parentElement, level++)
    send = within(scope).queryAllByRole('button', { name: /^send$/i }).find((button) => !isDisabled(button));
  if (send) fireEvent.click(send);
  else fireEvent.keyDown(prompt, { key: 'Enter' });
  let body = '';
  await waitFor(() => {
    const agentFetch = state.fetches.find((item) => /\/agent\b/.test(item.url));
    const request = state.agentRequests.at(-1) ?? agentFetch?.body;
    if (!request) fail('no agent request was sent');
    body = JSON.stringify(request);
  }, WAIT);
  for (const nodeId of nodeIds) expect(body).toContain(nodeId);
}

/** C13: "Replace image" takes a differently sized Library image and records a draft command. */
export async function checkReplaceImageAnySize({ pick, assetId }: { pick: string; assetId: string }) {
  const puts = spies.draftPuts.mock.calls.length;
  fireEvent.click(await screen.findByRole('button', { name: /replace image/i }, WAIT));
  const dialog = await screen.findByRole('dialog', {}, WAIT);
  fireEvent.click(within(dialog).getByRole('button', { name: pick }));
  await waitFor(() => {
    const recorded = spies.draftPuts.mock.calls.slice(puts).some(([, request]) => JSON.stringify(request.commands).includes(assetId));
    if (!recorded) fail(`no draft write recorded a command for the picked image; page says: ${visibleText().slice(0, 300)}`);
  }, WAIT);
  expect(visibleText()).not.toMatch(/exact\s+\d+\s*[×x]\s*\d+|exact (format and )?dimensions/i);
}
