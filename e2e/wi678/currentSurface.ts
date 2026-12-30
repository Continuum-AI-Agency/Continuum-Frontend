/**
 * WI-678: how a customer gets through onboarding as it is built now: one box that takes a link or
 * anything else, "is this you?", which photos the first posts are made from, then the posts, a
 * favorite and the way in.
 *
 * Copy is read from the app's own messages, so a reworded button does not break the bench. The
 * scripted customer knows only what they typed. When the page needs an answer that is not in
 * there, or says it failed, the journey ends with that reason. It never sends feedback to the guide:
 * every answer is a paid model call. Corrections go through the fields, which cost nothing.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { createTranslator } from 'next-intl';
import common from '../../messages/common/en.json';
import onboarding from '../../messages/onboarding/en.json';
import { buildUniversalIntake } from '../../src/lib/onboarding/universalIntake';
import { type ObserverConfig, readPosts } from './observer';

export type Phase = 'backend' | 'customer' | 'external';

export interface Intake {
  kind: string;
  /** Everything the customer types, in one go. */
  text: string;
  /** Empty when they did not say. Already part of `text`. */
  brandName: string;
  files: { filename: string; text: string }[];
}

/** What the customer settles on the way. The runner compares each with what was saved. */
export type Decision = 'identity' | 'photos' | 'opened' | 'favorite' | 'reviewed';

export interface JourneyControls {
  page: Page;
  intake: Intake;
  /** Whether this customer picks from what is offered, or skips the photos. */
  photos: 'choose' | 'skip';
  /** Reports a decision once the page has taken it. */
  decide(what: Decision, choice: string, note?: string): void;
  /** Runs one wait and books its time to whoever caused it. The rest is the customer's time. */
  waitingOn<T>(phase: Phase, work: () => Promise<T>): Promise<T>;
  /** Asks the runner for something the browser cannot do, and waits for it. */
  need(what: 'entitlement'): Promise<void>;
}

export interface Surface {
  name: string;
  /** Intake kinds this UI accepts as a first input. */
  kinds: string[];
  observer: ObserverConfig;
  start(controls: JourneyControls): Promise<void>;
  /** Ends with the first brand information on screen. */
  reachInformation(controls: JourneyControls): Promise<void>;
  /** Corrects a fact, waits until the page calls it saved, and returns the text that must survive. */
  correctInformation(controls: JourneyControls): Promise<string>;
  readInformation(controls: JourneyControls): Promise<string>;
  /** Says "yes, that's us", after putting right a name that is not theirs. */
  confirmIdentity(controls: JourneyControls): Promise<void>;
  /** Picks photos, a style or neither, and ends once the page shows that posts are being made. */
  choosePhotos(controls: JourneyControls): Promise<void>;
  /** Ends with three posts on screen, or throws. */
  reachPosts(controls: JourneyControls): Promise<void>;
  /** Opens a post at full size and saves it as the favorite. */
  chooseFavorite(controls: JourneyControls): Promise<void>;
  /** Looks everything over once more, before going in. */
  review(controls: JourneyControls): Promise<void>;
  enterApplication(controls: JourneyControls): Promise<void>;
}

const SLOTS = ['creative_product', 'creative_brand_awareness', 'creative_hybrid'];
const say = createTranslator({ locale: 'en', messages: { common, onboarding } });

export const TEXT = {
  composer: onboarding.xpInputLabel,
  start: onboarding.xpSubmit,
  overview: onboarding.xpFieldSummary,
  audience: onboarding.m_5cc6318e21,
  brandName: onboarding.m_6b4b8b5df0,
  brandNameUnknown: onboarding.xpNameQuestion,
  saved: onboarding.liveSaved,
  whichBusiness: onboarding.xpCandidatesTitle,
  nothingFound: onboarding.xpNothingFound,
  posts: onboarding.xpCreationsTitle,
  postsNotStarted: onboarding.m_8d61ae21c9,
  yes: onboarding.xpGuideYes,
  changed: onboarding.xpGuideChanged,
  confirmProblems: [onboarding.xpGuideUnsaved, onboarding.xpGuideSaveFailed],
  details: onboarding.xpGuideDetails,
  photos: common.starterPhotosTitle,
  photosLoading: common.starterPhotosLoading,
  photosFailed: common.starterPhotosFailed,
  photosOutdated: common.starterPhotosOutdated,
  useStyle: common.starterPhotosContinue,
  skipPhotos: common.starterPhotosSkip,
  saveFavorite: common.starterFavoriteSave,
  savedFavorite: common.starterFavoriteSaved,
  readyToReview: say('onboarding.xpFlowReview', { total: SLOTS.length }),
  goInWithout: [onboarding.xpFlowContinueReady, onboarding.xpFlowContinueWithout],
  enter: onboarding.xpLooksGood,
  planNext: onboarding.xpNextPlan,
  plan: onboarding.m_12a7bc47d4,
  checkAgain: onboarding.m_e185048ce3,
  enterFailed: [onboarding.m_b9b4bbde58, onboarding.m_e6c7d3d651],
};

export const photosActionLabel = (count: number) => say('common.starterPhotosUse', { count });
export const openPostLabel = (name: string) => say('common.starterCreationOpen', { name });

/** The two sentences under "Is this you?", in order. Only their own words, without a label. */
const STATEMENT = 'main section > div > h2 + div';
export const STATEMENTS = {
  overview: `${STATEMENT} > p:first-child`,
  audience: `${STATEMENT} + div > p:first-child`,
};
export const PHOTO_LIST = `ul[aria-label="${common.starterPhotosList}"]`;
/** Enough to show that a choice of several is kept. */
const PHOTOS_TO_PICK = 2;
/** What we know can change under the question. Someone who still sees it new after this gives up. */
const CONFIRM_TRIES = 3;

const STEP_MS = 60_000;
const ANALYSIS_MS = 300_000;
const POSTS_MS = 600_000;
const POLL_MS = 250;
export const POSTS = {
  list: `ul[aria-label="${TEXT.posts}"]`,
  // Waiting, being made, and stored with its image still loading.
  working: [onboarding.m_0bc8a5b243, onboarding.m_94d7d8ee47, onboarding.m_dfa1a003bb],
  labels: [common.m_e0f4f87da3, common.m_0b91825e50, common.m_9785c7de73],
};
const MIME: Record<string, string> = { csv: 'text/csv', md: 'text/markdown' };

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const fieldValue = async (locator: Locator) =>
  (await locator.count()) > 0 ? (await locator.inputValue()).trim() : '';
const textIfShown = async (locator: Locator) =>
  (await locator.count()) > 0 ? (await locator.first().innerText()).replaceAll(/\s+/g, ' ') : null;

const address = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/$/, '');
const sameAddress = (one: string, other: string) =>
  one === other || one.startsWith(`${other}/`) || other.startsWith(`${one}/`);

/** The links and accounts in what the customer typed, read the way the app reads them. */
function addressesIn(text: string): string[] {
  const read = buildUniversalIntake({ text, fallbackName: '-' });
  if (!read.ok) return [];
  return [read.intake.url, read.intake.reference_url, ...read.unusedLinks].flatMap((url) =>
    url ? [address(url)] : [],
  );
}

/**
 * Which offered business is theirs, or null when what they gave does not settle it. Each offer is
 * its lines of text. An address they gave decides first, when it fits one offer only. A name
 * decides only when one offer has it and shows no address other than theirs.
 */
export function theirOffer(
  offers: readonly (readonly string[])[],
  intake: Pick<Intake, 'text' | 'brandName'>,
): number | null {
  const given = addressesIn(intake.text);
  const name = intake.brandName.trim().toLowerCase();
  const read = offers.map((lines, index) => {
    const last = address(lines.at(-1) ?? '');
    const shown = /^[^\s/]+\.[^\s/.]{2,}(\/|$)/.test(last) ? last : null;
    return {
      index,
      named: name !== '' && lines.some((line) => line.trim().toLowerCase() === name),
      addressed: shown !== null && given.some((theirs) => sameAddress(theirs, shown)),
      conflicts: shown !== null && given.length > 0,
    };
  });
  const byAddress = read.filter((offer) => offer.addressed);
  if (byAddress.length === 1) return byAddress[0]?.index ?? null;
  const [only, ...sharing] = read.filter((offer) => offer.named);
  if (!only || sharing.length > 0) return null;
  return only.conflicts && !only.addressed ? null : only.index;
}

/** The action that turns every offer down and keeps the name the page shows. */
export const keepNameLabel = (name: string) => onboarding.xpKeepName.replace('{name}', () => name);

const questionOn = (page: Page) =>
  page.getByRole('region', { name: TEXT.whichBusiness, exact: true });
/** The profiles only. The button below the list turns them all down. */
const offersOn = (page: Page) => questionOn(page).locator('li').getByRole('button');

/** Being asked twice would mean the first answer was lost, so it ends the journey. */
const answered = new WeakSet<Intake>();

async function sayWhichBusiness({ page, intake }: JourneyControls): Promise<void> {
  const question = questionOn(page);
  const offers = offersOn(page);
  if ((await offers.count()) === 0) return;
  if (answered.has(intake)) throw new Error('asked again which business is theirs');
  answered.add(intake);
  const theirs = theirOffer(
    (await offers.allInnerTexts()).map((text) => text.split('\n').filter((line) => line.trim())),
    intake,
  );
  const name = field(page, TEXT.brandName).or(field(page, TEXT.brandNameUnknown));
  if (theirs !== null) await offers.nth(theirs).click();
  else if (!intake.brandName)
    throw new Error('asked which business is theirs, and what they gave does not settle it');
  else if ((await fieldValue(name)) === intake.brandName)
    // The field saves only a changed value, so a name already shown is kept with its own button.
    await question
      .getByRole('button', { name: keepNameLabel(intake.brandName), exact: true })
      .click();
  else {
    await name.fill(intake.brandName);
    await name.blur();
  }
  await expect(question).toBeHidden({ timeout: STEP_MS });
}

/** Answers the page's one question on the way. `failure` says when waiting longer is pointless. */
async function waitUntil(
  controls: JourneyControls,
  what: string,
  timeoutMs: number,
  reached: () => Promise<boolean>,
  failure: () => Promise<string | null>,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await reached())) {
    const problem = await failure();
    if (problem) throw new Error(problem);
    if (Date.now() > deadline) throw new Error(`${what}: not reached in ${timeoutMs / 1000} s`);
    await sayWhichBusiness(controls);
    await controls.page.waitForTimeout(POLL_MS);
  }
}

/** Letters and digits only, so "Café Luna" and "cafe-luna" are one name. */
const plainName = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Whether a customer would answer yes to this name. Theirs may be a longer or shorter form. */
export function isTheirName(asked: string, theirs: string): boolean {
  const [one, other] = [plainName(asked), plainName(theirs)];
  return one !== '' && other !== '' && (one.includes(other) || other.includes(one));
}

/** The name inside a sentence of ours, or null when the text is another sentence. */
export function nameIn(sentence: string, template: string): string | null {
  const [before = '', after = ''] = template.split('{name}');
  const text = sentence.replaceAll(/\s+/g, ' ').trim();
  if (!text.startsWith(before) || !text.endsWith(after)) return null;
  return text.slice(before.length, text.length - after.length).trim() || null;
}

async function nameShown(page: Page, template: string): Promise<string | null> {
  for (const text of await page
    .getByRole('main')
    .getByRole('heading', { level: 2 })
    .allInnerTexts()) {
    const name = nameIn(text, template);
    if (name) return name;
  }
  return null;
}
const nameAsked = (page: Page) => nameShown(page, onboarding.xpGuideAskNamed);

/** The fields are folded away behind their own button. */
async function openDetails(page: Page): Promise<void> {
  const details = button(page, TEXT.details);
  if ((await details.getAttribute('aria-expanded')) !== 'true') await details.click();
  await expect(field(page, TEXT.overview)).toBeVisible();
}

/** Writes over a field as a customer does, and waits until the page calls it saved. */
async function writeName({ page, waitingOn }: JourneyControls, name: string): Promise<void> {
  await openDetails(page);
  const box = field(page, TEXT.brandName).or(field(page, TEXT.brandNameUnknown));
  await box.fill(name);
  await box.blur();
  await waitingOn('backend', () =>
    expect.poll(() => nameAsked(page), { timeout: STEP_MS }).toBe(name),
  );
}

/** Which offered photos can be seen, in order. Runs in the browser. */
export function readPhotos(list: string) {
  return [...document.querySelectorAll<HTMLButtonElement>(`${list} button[aria-pressed]`)].map(
    (tile) => {
      const image = tile.querySelector('img');
      // The page takes a broken picture out, so one that is still there may yet arrive.
      if (!image) return 'failed' as const;
      return image.complete && image.naturalWidth > 0 && !tile.disabled
        ? ('shown' as const)
        : ('loading' as const);
    },
  );
}

/** Makes the choice in the picker, up to but not including its button. */
async function pick(
  { page, waitingOn, photos }: JourneyControls,
  picker: Locator,
): Promise<{ send: string; choice: string; note?: string }> {
  const skip = (note?: string) => ({
    send: TEXT.skipPhotos,
    choice: 'skipped',
    ...(note ? { note } : {}),
  });
  if (photos === 'skip') return skip();
  await waitingOn('backend', () =>
    expect(picker.getByText(TEXT.photosLoading, { exact: true })).toBeHidden({ timeout: STEP_MS }),
  );
  if ((await picker.locator(PHOTO_LIST).count()) > 0) {
    const deadline = Date.now() + STEP_MS;
    let seen = await page.evaluate(readPhotos, PHOTO_LIST);
    await waitingOn('backend', async () => {
      const waiting = () =>
        seen.includes('loading') && seen.filter((one) => one === 'shown').length < PHOTOS_TO_PICK;
      while (waiting() && Date.now() < deadline) {
        await page.waitForTimeout(POLL_MS);
        seen = await page.evaluate(readPhotos, PHOTO_LIST);
      }
    });
    const chosen = seen
      .flatMap((state, index) => (state === 'shown' ? [index] : []))
      .slice(0, PHOTOS_TO_PICK);
    if (chosen.length === 0) return skip(`none of ${seen.length} photos could be seen`);
    const suggestion = picker.locator('button[data-suggested-count]');
    if (await suggestion.count()) {
      const count = Number(await suggestion.getAttribute('data-suggested-count'));
      if (count > 0 && count <= seen.filter((state) => state === 'shown').length)
        return { send: photosActionLabel(count), choice: 'references:' + count };
    }
    const tiles = picker.locator(`${PHOTO_LIST} button[aria-pressed]`);
    for (const index of chosen) {
      await tiles.nth(index).click();
      await expect(tiles.nth(index)).toHaveAttribute('aria-pressed', 'true');
    }
    return { send: photosActionLabel(chosen.length), choice: `references:${chosen.length}` };
  }
  const styles = picker.getByRole('radio');
  if ((await styles.count()) > 0) {
    await styles.first().click();
    await expect(styles.first()).toBeChecked();
    return { send: TEXT.useStyle, choice: 'style' };
  }
  const failed = await picker.getByText(TEXT.photosFailed, { exact: true }).count();
  return skip(failed > 0 ? 'the photos could not be loaded' : 'nothing was offered');
}

const postsNotStarted = (page: Page) =>
  textIfShown(page.getByRole('alert').filter({ hasText: TEXT.postsNotStarted }));

const inApplication = (page: Page) => /\/dashboard(\/|$)/.test(new URL(page.url()).pathname);

export const currentSurface: Surface = {
  name: 'confirm-direct-review',
  // Google Drive is offered, but its files can only come from a signed-in Google account.
  kinds: ['website', 'instagram', 'description', 'documents', 'name'],
  observer: {
    information: [
      { field: 'overview', label: TEXT.overview, statement: STATEMENTS.overview },
      { field: 'audience', label: TEXT.audience, statement: STATEMENTS.audience },
    ],
    posts: SLOTS.map((post, index) => ({
      post,
      image: `${POSTS.list} img[alt="${POSTS.labels[index]}"]`,
    })),
  },

  async start({ page, intake, waitingOn }) {
    const composer = field(page, TEXT.composer);
    await waitingOn('backend', async () => {
      await expect(composer).toBeVisible({ timeout: STEP_MS });
      // Until React has taken over the form, a submit reloads the page and loses the text.
      await page.waitForFunction(() => {
        const form = document.querySelector('form:has([data-testid="intake-composer"])');
        return form && Object.keys(form).some((key) => key.startsWith('__reactProps$'));
      });
    });
    if (intake.files.length > 0) {
      await page.locator('form input[type="file"]').setInputFiles(
        intake.files.map(({ filename, text }) => ({
          name: filename,
          mimeType: MIME[filename.split('.').at(-1) ?? ''] ?? 'text/plain',
          buffer: Buffer.from(text),
        })),
      );
      for (const { filename } of intake.files)
        await expect(page.getByText(filename, { exact: true })).toBeVisible();
    }
    if (intake.text) {
      await composer.fill(intake.text);
      await expect(composer).toHaveValue(intake.text);
    }
    await button(page, TEXT.start).click();
  },

  async reachInformation(controls) {
    const { page, waitingOn } = controls;
    const main = page.getByRole('main');
    await waitingOn('backend', () =>
      waitUntil(
        controls,
        'brand information',
        ANALYSIS_MS,
        // A correction made before saying which business this is could be about another one.
        async () =>
          (await offersOn(page).count()) === 0 &&
          (await fieldValue(field(page, TEXT.overview))) !== '' &&
          ((await page.locator(STATEMENTS.overview).first().isVisible()) ||
            (await field(page, TEXT.overview).isVisible())),
        async () =>
          (await textIfShown(main.getByRole('alert'))) ??
          (await textIfShown(main.getByText(TEXT.nothingFound, { exact: true }))),
      ),
    );
  },

  async correctInformation({ page, waitingOn }) {
    const correction = 'We answer every customer ourselves.';
    await openDetails(page);
    const overview = field(page, TEXT.overview);
    const saved = page.getByRole('main').getByText(TEXT.saved, { exact: true });
    await overview.press('Control+End');
    await overview.pressSequentially(` ${correction}`);
    await expect(saved).toBeHidden();
    await overview.blur();
    await waitingOn('backend', () => expect(saved).toBeVisible({ timeout: STEP_MS }));
    await expect(overview).toHaveValue(new RegExp(correction.replace('.', '\\.')));
    return correction;
  },

  async readInformation(controls) {
    const { page, waitingOn } = controls;
    // The posts were asked for before they left, so the page has to come back to them by itself.
    await waitingOn('backend', () =>
      waitUntil(
        controls,
        'the posts of a returning customer',
        STEP_MS,
        async () => (await page.locator(POSTS.list).count()) > 0,
        () => postsNotStarted(page),
      ),
    );
    await currentSurface.reachInformation(controls);
    if (await nameAsked(page)) throw new Error('asked again whether the brand is theirs');
    if (await page.getByRole('region', { name: TEXT.photos, exact: true }).isVisible())
      throw new Error('asked again which photos to use');
    await openDetails(controls.page);
    return fieldValue(field(controls.page, TEXT.overview));
  },

  async confirmIdentity(controls) {
    const { page, intake, waitingOn, decide } = controls;
    const main = page.getByRole('main');
    const problemShown = async () => {
      for (const text of TEXT.confirmProblems) {
        const shown = await textIfShown(main.getByText(text, { exact: true }));
        if (shown) return `confirming the brand failed: ${shown}`;
      }
      return null;
    };
    for (let attempt = 1; attempt <= CONFIRM_TRIES; attempt += 1) {
      const asked = await nameAsked(page);
      if (!asked && !intake.brandName)
        throw new Error('asked for a business name, and the customer gave none');
      if (!asked || (intake.brandName && !isTheirName(asked, intake.brandName)))
        await writeName(controls, intake.brandName);
      const name = (await nameAsked(page)) ?? '';
      await button(page, TEXT.yes).click();
      let confirmed = false;
      await waitingOn('backend', () =>
        waitUntil(
          controls,
          'the confirmed brand',
          STEP_MS,
          async () => {
            confirmed = await page.getByRole('region', { name: TEXT.photos }).isVisible();
            return confirmed || (await main.getByText(TEXT.changed, { exact: true }).isVisible());
          },
          problemShown,
        ),
      );
      if (confirmed) {
        decide('identity', name);
        return;
      }
    }
    throw new Error('what we know kept changing while the customer was confirming it');
  },

  async choosePhotos(controls) {
    const { page, waitingOn, decide } = controls;
    const picker = page.getByRole('region', { name: TEXT.photos, exact: true });
    const started = async () => (await page.locator(POSTS.list).count()) > 0;
    // Nothing is made, and nothing is spent, before the customer has decided.
    if (await started()) throw new Error('posts were started before the customer chose');
    const { send, choice, note } = await pick(controls, picker);
    const sendButton = picker.getByRole('button', { name: send, exact: true });
    const refusal = picker.getByRole('alert');
    await sendButton.click();
    await waitingOn('backend', async () => {
      const settled = async () =>
        (await started()) || ((await refusal.count()) > 0 && (await sendButton.isEnabled()));
      const failed = () => postsNotStarted(page);
      await waitUntil(controls, 'first posts started', ANALYSIS_MS, settled, failed);
      if (await started()) return;
      const reason = await textIfShown(refusal);
      // Only this refusal asks the customer to look again. Nothing was spent for it.
      if (reason !== TEXT.photosOutdated)
        throw new Error(`the photo choice was refused: ${reason}`);
      await sendButton.click();
      await waitUntil(controls, 'first posts started', ANALYSIS_MS, started, async () => {
        const again = (await sendButton.isEnabled().catch(() => false))
          ? await textIfShown(refusal)
          : null;
        return again ? `the photo choice was refused twice: ${again}` : failed();
      });
    });
    decide('photos', choice, note);
  },

  async reachPosts(controls) {
    const { page, waitingOn } = controls;
    let posts: Awaited<ReturnType<typeof readPosts>> = [];
    await waitingOn('backend', () =>
      waitUntil(
        controls,
        'three finished posts',
        POSTS_MS,
        async () => {
          posts = await page.evaluate(readPosts, POSTS);
          return posts.every((post) => post.state === 'shown');
        },
        async () => {
          // The others may still finish and are timed, so one failure does not end the wait.
          if (posts.some((post) => post.state === 'working')) return postsNotStarted(page);
          const failed = posts.filter((post) => post.state === 'failed');
          return `posts failed: ${failed.map((post) => `${post.label}: ${post.detail}`).join('; ')}`;
        },
      ),
    );
  },

  async chooseFavorite({ page, waitingOn, decide }) {
    // The one in the large place, which is the one they saw first.
    const label = (await page.locator(`${POSTS.list} > li img`).first().getAttribute('alt')) ?? '';
    const post = SLOTS[POSTS.labels.indexOf(label)];
    if (!post) throw new Error(`the first post has an unknown name: ${label}`);
    await button(page, openPostLabel(label)).click();
    const opened = page.getByRole('dialog', { name: label, exact: true });
    const picture = opened.getByRole('img', { name: label, exact: true });
    await waitingOn('backend', () =>
      expect
        .poll(
          () =>
            picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
          { timeout: STEP_MS },
        )
        .toBe(true),
    );
    decide('opened', post);
    await opened.getByRole('button', { name: TEXT.saveFavorite, exact: true }).click();
    const saved = opened.getByRole('button', { name: TEXT.savedFavorite, exact: true });
    const failed = opened.getByRole('alert');
    await waitingOn('backend', () => expect(saved.or(failed)).toBeVisible({ timeout: STEP_MS }));
    const reason = await textIfShown(failed);
    if (reason) throw new Error(`the favorite was not saved: ${reason}`);
    await expect(saved).toHaveAttribute('aria-pressed', 'true');
    decide('favorite', post);
    await page.keyboard.press('Escape');
    await expect(opened).toBeHidden();
  },

  async review(controls) {
    const { page, waitingOn, decide } = controls;
    const enter = button(page, TEXT.enter).or(button(page, TEXT.planNext));
    await waitingOn('backend', () =>
      waitUntil(
        controls,
        'the review',
        STEP_MS,
        async () =>
          (await page.getByText(TEXT.readyToReview, { exact: true }).isVisible()) &&
          (await enter.isEnabled()),
        async () => {
          for (const name of TEXT.goInWithout)
            if (await button(page, name).isVisible()) return `the page offered only "${name}"`;
          return null;
        },
      ),
    );
    const name = (await page.locator('[data-brand-identity]').innerText()).trim();
    if (!name) throw new Error('the review does not show the brand they confirmed');
    decide('reviewed', name);
  },

  async enterApplication(controls) {
    const { page, waitingOn, need } = controls;
    const plan = page.getByRole('heading', { name: TEXT.plan, exact: true });
    const enterFailed = async () => {
      for (const title of TEXT.enterFailed) {
        const shown = await textIfShown(page.getByText(title, { exact: true }));
        if (shown) return `entering the application failed: ${shown}`;
      }
      return null;
    };
    const arrive = (orPlan: boolean) =>
      waitingOn('backend', () =>
        waitUntil(
          controls,
          'the application',
          // Going in while the brand is still being read waits for the reading.
          ANALYSIS_MS,
          async () => inApplication(page) || (orPlan && (await plan.isVisible())),
          enterFailed,
        ),
      );
    await button(page, TEXT.enter).or(button(page, TEXT.planNext)).click();
    await arrive(true);
    if (!inApplication(page)) {
      await waitingOn('external', () => need('entitlement'));
      await button(page, TEXT.checkAgain).click();
      await arrive(false);
    }
    await waitingOn('backend', () =>
      expect(page.getByRole('main').first()).toBeVisible({ timeout: STEP_MS }),
    );
    // The dashboard may still send an unfinished brand back.
    if (!inApplication(page)) throw new Error('the application sent the customer back');
  },
};
