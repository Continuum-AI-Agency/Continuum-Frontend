/**
 * forge-history driver — the web surface's client driver for the git-library climb
 * (template-forge bench/git-library/CONTRACT.md).
 *
 * For every operation L01-L27 and every scenario role in the fixtures, it renders the real
 * History panel with a fetch stub that answers from the role's fixture and records every request,
 * works the operation through the panel's own controls, and writes one case file. It never calls
 * the network: the stub answers everything, and an answer the fixture lacks is a fixture-missing
 * step. Product bugs are captured as they are, not fixed here.
 *
 *   GITLIB_FIXTURES  default <template-forge>/bench/git-library/fixtures, or sample-fixtures/ while
 *                    that is empty
 *   GITLIB_CASES     default <template-forge>/bench/git-library/cases/web (sample-cases/web when
 *                    reading the samples, so sample answers never land beside recorded ones)
 *   GITLIB_SPLIT     train (default) | test | all
 *
 * Runs under `bun test` for the happy-dom preload in bunfig.toml.
 */
import { afterEach, expect, mock, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { englishMessages } from '@/i18n/__tests__/render';
import { retryUnlessTimeout } from '@/lib/react-query/retry';
import {
  type Access,
  type AccessControl,
  announced,
  describeControl,
  focusOf,
  refusalBox,
  refusalShown,
} from './access';
import { BOUND, type BoundOp, familyOf, OPS, type Region, ROLES } from './ops';

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: 'driver' } } }) },
  }),
}));
const { TemplateHistoryPanel } = await import('@/components/forge/TemplateHistoryPanel');

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS = join(
  process.env.TEMPLATE_FORGE_DIR ?? join(homedir(), 'Developer/GitHub/worktrees/tf-gitlib'),
  'bench/git-library',
);
const BRAND = 'b411bba9-d09c-4892-9b86-5ff340ce64e5';
const SPLIT = process.env.GITLIB_SPLIT ?? 'train';

type Answer = { status: number; body: unknown };
type Fixture = {
  contract: string;
  scenario: string;
  role: string;
  templateId: string;
  assetId: string;
  split: string;
  answers: Record<string, Answer | Answer[]>;
  /** From index.json (rubric v2): the operations the role covers, the names its scenario gave. */
  ops?: string[];
  names?: Record<string, string>;
};
type Step = {
  request: { method: string; action: string | null; query: Record<string, string>; body?: unknown };
  answer: { status: number | null; code: string | null };
  shown: { text: string; codes: string[]; actions: string[] };
  fixtureKey: string;
};

/** One fixture per scenario template: the files index.json lists, else every <scenario>/*.json. */
const fixtureFiles = (dir: string): string[] => {
  const index = join(dir, 'index.json');
  const listed = existsSync(index)
    ? (
        (JSON.parse(readFileSync(index, 'utf8')) as { roles?: Array<{ file?: string }> }).roles ??
        []
      )
        .map((r) => r.file)
        .filter((file): file is string => Boolean(file))
    : [];
  if (listed.length) return listed.map((file) => join(dir, file));
  return existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .flatMap((d) =>
          readdirSync(join(dir, d.name))
            .filter((f) => f.endsWith('.json'))
            .map((f) => join(dir, d.name, f)),
        )
    : [];
};

const realFixtures = join(HARNESS, 'fixtures');
const sample = !process.env.GITLIB_FIXTURES && fixtureFiles(realFixtures).length === 0;
const FIXTURES =
  process.env.GITLIB_FIXTURES ?? (sample ? join(HERE, 'sample-fixtures') : realFixtures);
const CASES =
  process.env.GITLIB_CASES ??
  (sample ? join(HERE, 'sample-cases/web') : join(HARNESS, 'cases/web'));
/** index.json's word on each fixture file: a held-out role is new, so it names its own operations. */
const indexed = (dir: string): Map<string, Pick<Fixture, 'ops' | 'names'>> => {
  const index = join(dir, 'index.json');
  if (!existsSync(index)) return new Map();
  const roles =
    (
      JSON.parse(readFileSync(index, 'utf8')) as {
        roles?: Array<{ file?: string } & Pick<Fixture, 'ops' | 'names'>>;
      }
    ).roles ?? [];
  return new Map(
    roles.flatMap((r) =>
      r.file ? [[join(dir, r.file), { ops: r.ops, names: r.names }] as const] : [],
    ),
  );
};
const meta = indexed(FIXTURES);
/** An operation's cases: the roles ROLES names for it, and any role whose index entry lists it. */
const covers = (op: string, f: Fixture) =>
  Boolean(ROLES[op]?.includes(f.role) || f.ops?.includes(op));
const fixtures = fixtureFiles(FIXTURES)
  .map((file) => ({ ...(JSON.parse(readFileSync(file, 'utf8')) as Fixture), ...meta.get(file) }))
  .filter((f) => SPLIT === 'all' || f.split === SPLIT);

const forge = englishMessages.forge as Record<string, string>;
const label = (key: string) => forge[key] ?? key;

const errorCode = (body: unknown): string | null => {
  const b = body as { errors?: Array<{ code?: string }>; error?: string; code?: string } | null;
  return b?.errors?.[0]?.code ?? b?.error ?? b?.code ?? null;
};
/** What a refusal shows a person: its code and its message, as the answer body gave them. */
const refusalTexts = (body: unknown): string[] => {
  const b = body as {
    errors?: Array<{ code?: unknown; message?: unknown }>;
    error?: unknown;
    code?: unknown;
    message?: unknown;
  } | null;
  const texts = [b?.errors?.[0]?.code, b?.errors?.[0]?.message, b?.error, b?.code, b?.message];
  return [...new Set(texts.filter((t): t is string => typeof t === 'string' && t.length > 0))];
};
const queryKeyOf = (query: Record<string, string>) =>
  new URLSearchParams(Object.entries(query).sort(([a], [b]) => a.localeCompare(b))).toString();

/**
 * The History tab's events long-poll (history/events.ts) against a forge where nothing else moves:
 * the first ask gets a cursor, every later one is held until the panel closes. It is the panel's
 * background, not an operation's step, so it is neither logged nor counted as busy; `held` counts
 * the asks still open, which closing the panel must bring to zero.
 */
function quietEvents() {
  const events = { held: 0 };
  const answer = (href: string, signal: AbortSignal | null | undefined) => {
    if (!new URL(href, 'http://localhost').searchParams.has('since')) {
      return Promise.resolve(Response.json({ events: [], next: 'driver.0' }));
    }
    events.held += 1;
    return new Promise<Response>((_, reject) => {
      const closed = () => {
        events.held -= 1;
        reject(new DOMException('The panel closed', 'AbortError'));
      };
      if (signal?.aborted) closed();
      else signal?.addEventListener('abort', closed, { once: true });
    });
  };
  return { events, answer };
}

/** A fetch that answers from the fixture, in order for a write, and logs every request. */
function fixtureFetch(fixture: Fixture) {
  const steps: Array<Omit<Step, 'shown'> & { phase: number; refusal?: string[] }> = [];
  const writes: Array<{ method: string; url: string }> = [];
  const cursors = new Map<string, number>();
  const state = { inflight: 0, phase: 0 };
  const quiet = quietEvents();
  const answerFor = (key: string, write: boolean): Answer | undefined => {
    const entry = fixture.answers[key];
    if (!Array.isArray(entry)) return entry;
    const at = cursors.get(key) ?? 0;
    cursors.set(key, at + 1);
    // A read repeats its last answer; a write past the recorded ones is not in the fixture.
    return write ? entry[at] : entry[Math.min(at, entry.length - 1)];
  };
  const fetchStub = async (input: string | URL | Request, init?: RequestInit) => {
    const href = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    if (new URL(href, 'http://localhost').pathname.endsWith('/forge/events')) {
      return quiet.answer(href, init?.signal);
    }
    state.inflight += 1;
    try {
      const url = new URL(
        typeof input === 'string' || input instanceof URL ? input : input.url,
        'http://localhost',
      );
      const method = (init?.method ?? 'GET').toUpperCase();
      const write = method !== 'GET';
      if (write) writes.push({ method, url: url.pathname });
      // backend.mjs routeKey: a /vcs/* action is its own key; another Backend route of the template
      // (GET /releases, POST /releases) is keyed '/' + the route and sent by its full path.
      const vcs = url.pathname.match(/\/vcs\/(.+)$/);
      const route = url.pathname.match(/^\/api\/ai-studio\/templates\/[^/]+(\/.+)$/);
      const action = vcs
        ? decodeURIComponent(vcs[1] as string)
        : route
          ? decodeURIComponent(url.pathname)
          : null;
      const routeKey = vcs ? action : route ? decodeURIComponent(route[1] as string) : null;
      const query = Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'brandId'));
      const sent =
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined;
      const { brandId: _brand, ...body } = sent ?? {};
      const fixtureKey = `${method} ${routeKey ?? url.pathname}${!write && Object.keys(query).length ? `?${queryKeyOf(query)}` : ''}`;
      const answer = routeKey ? answerFor(fixtureKey, write) : undefined;
      steps.push({
        phase: state.phase,
        fixtureKey,
        request: { method, action, query, ...(write ? { body } : {}) },
        answer: answer
          ? { status: answer.status, code: answer.status >= 400 ? errorCode(answer.body) : null }
          : { status: null, code: 'fixture-missing' },
        // A refused step (4xx, CONTRACT.md "Rubric v2.1"): the text the panel may show for it.
        ...(answer && answer.status >= 400 && answer.status < 500
          ? { refusal: refusalTexts(answer.body) }
          : {}),
      });
      await Promise.resolve();
      return new Response(JSON.stringify(answer?.body ?? { error: 'fixture_missing' }), {
        status: answer?.status ?? 404,
        headers: { 'content-type': 'application/json' },
      });
    } finally {
      state.inflight -= 1;
    }
  };
  return { fetchStub, steps, writes, state, events: quiet.events };
}

const CODE = /\b(?:template_[a-z0-9_]+|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\b/g;
const buttonNames = (el: Element | null) =>
  el
    ? [...el.querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '').filter(Boolean)
    : [];

async function runCase(op: string, fixture: Fixture, bound: BoundOp | undefined) {
  const base = {
    contract: 'git-library-case/1',
    surface: 'web',
    op,
    scenario: fixture.scenario,
    role: fixture.role,
    templateId: fixture.templateId,
  };
  if (!bound) {
    const access: Access = { controls: [], announced: null, focus: null };
    return {
      ...base,
      reach: { bound: false, control: null },
      steps: [],
      writes: [],
      error: null,
      access,
    };
  }
  const { fetchStub, steps, writes, state, events } = fixtureFetch(fixture);
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchStub as typeof fetch;
  const client = new QueryClient({
    defaultOptions: {
      // The app's defaults (src/lib/react-query/provider.tsx), without the waits between retries.
      queries: {
        staleTime: 5 * 60 * 1000,
        retry: retryUnlessTimeout(1),
        retryDelay: 0,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={BRAND} assetId={fixture.assetId} />
    </QueryClientProvider>,
  );
  const region = (r: Region): Element | null =>
    'banner' in r
      ? view.container.querySelector('[role="status"]')
      : view.container.querySelector(`section[aria-label="${label(r.section)}"]`);
  const settle = async () => {
    for (let quiet = 0; quiet < 2; quiet++) {
      await waitFor(
        () => {
          if (state.inflight || client.isFetching() || client.isMutating()) throw new Error('busy');
        },
        { timeout: 5000 },
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
  };
  const shownAfter: Array<Step['shown']> = [];
  // Rubric v2.1 access: each control as the driver reaches it, and per refused step whether its text
  // landed in a live region once its phase settled.
  const controls: AccessControl[] = [];
  const heard: boolean[] = [];
  const use = (el: Element) => {
    controls.push(describeControl(el));
    (el as HTMLElement).focus?.();
  };
  let before = buttonNames(region(bound.region));
  const snapshot = () => {
    for (const step of steps)
      if (step.phase === state.phase && step.refusal)
        heard.push(announced(document.body, step.refusal));
    const el = region(bound.region);
    const text = (el?.textContent ?? '').trim();
    const now = buttonNames(el);
    shownAfter[state.phase] = {
      text,
      codes: [...new Set(text.match(CODE) ?? [])],
      actions: now.filter((name) => !before.includes(name)),
    };
    before = now;
  };
  const press = async (el: Element | null | undefined) => {
    if (!el) return false;
    state.phase += 1;
    // A keyboard user's press: the control takes focus, then activates.
    await act(async () => {
      use(el);
      fireEvent.click(el);
    });
    await settle();
    snapshot();
    return true;
  };
  const button = (name: string, within: Element | null = view.container) =>
    [...(within?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim() === name);

  let error: string | null = null;
  let focus: Access['focus'] = null;
  try {
    await settle();
    snapshot();
    // Every History section but the upstream banner is closed until its heading is pressed.
    const fold = bound.fold ?? ('section' in bound.region ? bound.region.section : null);
    if (fold) {
      await press(
        view.container.querySelector(
          `section[aria-label="${label(fold)}"] > h3 > button[aria-expanded="false"]`,
        ),
      );
    }
    if (bound.drive.kind === 'compare') {
      const boxes = [
        ...(region({ section: 'versions_f89ea270' })?.querySelectorAll('input[type="checkbox"]') ??
          []),
      ];
      // Newest and oldest: the whole history between the two ends.
      if (boxes.length >= 2) {
        state.phase += 1;
        await act(async () => {
          for (const box of [boxes[0], boxes[boxes.length - 1]] as Element[]) {
            use(box);
            fireEvent.click(box);
          }
        });
        await settle();
        snapshot();
      }
    }
    if (bound.drive.kind === 'banner') {
      for (const which of bound.drive.press) {
        const name = label(which === 'take' ? 'take_the_update_aeb54cb1' : 'not_now_a0e63d7c');
        await press(button(name, region(bound.region)));
      }
    }
    if (bound.drive.kind === 'branch-create') {
      const within = region(bound.region);
      const input = within?.querySelector(
        `input[aria-label="${label('new_branch_name_514cee61')}"]`,
      );
      if (input) {
        await act(async () => {
          use(input);
          fireEvent.change(input, { target: { value: (bound.drive as { name: string }).name } });
        });
        await press(button(label('create_branch_f102a103'), region(bound.region)));
        // A branch with work of its own: not the one just made from published.
        const details = label('details_45989de4');
        const made = (bound.drive as { name: string }).name;
        const row = [...(region(bound.region)?.querySelectorAll('ul > li') ?? [])].find(
          (r) => r.firstElementChild?.textContent !== made && button(details, r),
        );
        await press(row ? button(details, row) : null);
      }
    }
    if (bound.drive.kind === 'branch-archive') {
      const name = fixture.names?.mergeable ?? bound.drive.name;
      const rows = [...(region(bound.region)?.querySelectorAll('ul > li') ?? [])];
      const archive = (row: Element) => button(label('archive_66f4804e'), row);
      const row =
        rows.find((r) => r.firstElementChild?.textContent === name && archive(r)) ??
        rows.find((r) => archive(r));
      await press(row ? archive(row) : null);
    }
    if (bound.drive.kind === 'branch-switch') {
      const rows = region(bound.region)?.querySelectorAll('ul > li').length ?? 0;
      for (let i = 0; i < rows; i++) {
        const row = region(bound.region)?.querySelectorAll('ul > li')[i] ?? null;
        await press(button(label('view_dcc839a4'), row));
      }
    }
    // Fork and upstream (history/fork.tsx): a <select> is set by its label's text, then pressed.
    const choose = async (labelKey: string, value: string, { onlyIfChanged = false } = {}) => {
      const field = [...(region(bound.region)?.querySelectorAll('label') ?? [])]
        .find((l) => l.textContent?.startsWith(label(labelKey)))
        ?.querySelector('select');
      if (!field) return false;
      // A select already on the value is no step a person takes.
      if (onlyIfChanged && field.value === value) return true;
      await act(async () => {
        use(field);
        fireEvent.change(field, { target: { value } });
      });
      return true;
    };
    // The conflict picker (history/merge-revert.tsx) gives each side's radio its side as its value.
    const takeTheirs = async () => {
      const theirs = [
        ...(region(bound.region)?.querySelectorAll('input[type="radio"][value="theirs"]') ?? []),
      ];
      if (!theirs.length) return;
      await act(async () => {
        for (const radio of theirs) {
          use(radio);
          fireEvent.click(radio);
        }
      });
      await press(button(label('merge_with_these_choices_3db76e03'), region(bound.region)));
    };
    if (bound.drive.kind === 'fork') {
      const input = region(bound.region)?.querySelector(
        `input[aria-label="${label('title_for_the_fork_3de8276d')}"]`,
      );
      if (input) {
        await act(async () => {
          use(input);
          fireEvent.change(input, { target: { value: (bound.drive as { title: string }).title } });
        });
        await press(button(label('fork_this_template_e81d1875'), region(bound.region)));
      }
    }
    if (bound.drive.kind === 'fetch') {
      await press(button(label('check_for_updates_f26f3275'), region(bound.region)));
    }
    if (bound.drive.kind === 'pull') {
      const { mode, then } = bound.drive;
      if (await choose('take_updates_b9985973', mode, { onlyIfChanged: true })) {
        await press(button(label('take_the_update_now_56de87fa'), region(bound.region)));
        const way =
          then === 'merge' ? 'merge_the_update_in_d5596fd4' : 'rebase_my_changes_onto_it_9062d81b';
        if (await press(button(label(way), region(bound.region)))) await takeTheirs();
      }
    }
    if (bound.drive.kind === 'policy') {
      if (await choose('when_it_has_a_new_version_a58bc9e8', bound.drive.policy))
        await press(button(label('save_1509f561'), region(bound.region)));
    }
    if (bound.drive.kind === 'revert') {
      await press(button(label('undo_this_change_c1497e90'), region(bound.region)));
    }
    // A field in the region, found by its aria-label, set to `value`.
    const type = async (labelKey: string, value: string) => {
      const field = region(bound.region)?.querySelector(`[aria-label="${label(labelKey)}"]`);
      if (!field) return false;
      await act(async () => {
        use(field);
        fireEvent.change(field, { target: { value } });
      });
      return true;
    };
    if (bound.drive.kind === 'release') {
      await press(button(label('release_this_version_858e06dd'), region(bound.region)));
    }
    if (bound.drive.kind === 'comment') {
      if (await type('write_a_comment_134e8c4a', bound.drive.body))
        await press(button(label('comment_44f5e3fb'), region(bound.region)));
    }
    if (bound.drive.kind === 'culprit') {
      await press(button(label('find_what_broke_it_12b21306'), region(bound.region)));
    }
    if (bound.drive.kind === 'unprotect') {
      const boxes = [
        ...(region(bound.region)?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ??
          []),
      ];
      await act(async () => {
        for (const box of boxes.filter((b) => b.checked)) {
          use(box);
          fireEvent.click(box);
        }
      });
      await press(button(label('save_1509f561'), region(bound.region)));
    }
    // The first list row of the region that offers the named button.
    const rowsWith = (name: string) =>
      [...(region(bound.region)?.querySelectorAll('ul > li') ?? [])].find((r) => button(name, r));
    // The operation sections (history/ops.tsx) list their rows as [data-history-row].
    const rowsOf = () => [...(region(bound.region)?.querySelectorAll('[data-history-row]') ?? [])];
    const proposeInstead = () =>
      press(button(label('propose_instead_02384657'), region(bound.region)));
    const pickSides = async () => {
      if (!region(bound.region)?.querySelector('input[type="radio"]')) return false;
      await takeTheirs();
      return true;
    };
    if (bound.drive.kind === 'cherry-pick') {
      if (await press(button(label('preview_324b134f'), region(bound.region)))) {
        if (!(await pickSides()))
          await press(button(label('copy_it_fded3c90'), region(bound.region)));
        await proposeInstead();
      }
    }
    if (bound.drive.kind === 'stash') {
      await press(button(label('put_aside_40934b5f'), region(bound.region)));
      const first = () => rowsOf()[0] ?? null;
      if (await press(button(label('preview_324b134f'), first()))) {
        if (!(await pickSides())) await press(button(label('apply_31e392d1'), first()));
      }
      await press(button(label('drop_c8af9ae3'), first()));
    }
    if (bound.drive.kind === 'reflog-undo') {
      const undo = label('undo_this_move_be7a4d53');
      const row = rowsOf().find((r) => button(undo, r));
      if (row && (await press(button(undo, row)))) await proposeInstead();
    }
    if (bound.drive.kind === 'search') {
      if (await type('search_messages_authors_layers_and_d7d913a6', bound.drive.q)) {
        await press(button(label('search_49c266ba'), region(bound.region)));
        const open = label('open_ed077f3d');
        const row = rowsOf().find((r) => button(open, r));
        await press(row ? button(open, row) : null);
      }
    }
    if (bound.drive.kind === 'merge-proposals') {
      if (bound.drive.details) {
        const details = label('details_45989de4');
        const row = rowsWith(details);
        await press(row ? button(details, row) : null);
      }
      const rows = region(bound.region)?.querySelectorAll('ul > li').length ?? 0;
      for (let i = 0; i < rows; i++) {
        const row = region(bound.region)?.querySelectorAll('ul > li')[i] ?? null;
        await press(button(label('merge_8851aaa7'), row));
        await takeTheirs();
      }
    }
    if (bound.drive.kind === 'merge-branches') {
      const rowNamed = (name: string) =>
        [...(region(bound.region)?.querySelectorAll('ul > li') ?? [])].find(
          (r) => r.firstElementChild?.textContent === name,
        ) ?? null;
      const { update, merge } = bound.drive;
      const updated = button(
        label('update_from_published_d3d9cdbb'),
        rowNamed(fixture.names?.conflicting ?? update),
      );
      if (await press(updated)) await takeTheirs();
      await press(
        button(label('merge_into_published_eb595a46'), rowNamed(fixture.names?.mergeable ?? merge)),
      );
    }
  } catch (caught) {
    error = `driver: ${(caught as Error).message}`;
  } finally {
    // Every refusal still on screen: focus inside one of them is on the refusal.
    const shown = steps.flatMap((s) => (s.refusal ? refusalShown(document.body, s.refusal) : []));
    focus = focusOf(document, region(bound.region), shown.map(refusalBox));
    view.unmount();
    client.clear();
    globalThis.fetch = realFetch;
  }
  if (!error && events.held) error = `driver: ${events.held} events long-poll(s) outlived the panel`;
  const first = steps[0];
  if (!error && first?.answer.code === 'fixture-missing')
    error = `fixture-missing: ${first.fixtureKey}`;
  if (!error && !steps.length) error = 'driver: the panel sent no request';
  return {
    ...base,
    reach: {
      bound: true,
      control: bound.control,
      ...(bound.missing.length ? { partial: true, missing: bound.missing } : {}),
    },
    steps: steps.map(({ phase, fixtureKey, refusal: _refusal, ...step }) => ({
      ...step,
      ...(step.answer.code === 'fixture-missing' ? { fixtureKey } : {}),
      shown: shownAfter[phase] ?? { text: '', codes: [], actions: [] },
    })),
    writes,
    error,
    access: {
      controls,
      announced: heard.length ? heard.every(Boolean) : null,
      focus,
    } satisfies Access,
  };
}

afterEach(cleanup);

const written: string[] = [];
mkdirSync(CASES, { recursive: true });
for (const op of OPS) {
  const roles = fixtures.filter((f) => covers(op, f));
  for (const fixture of roles) {
    const id8 = fixture.templateId.slice(0, 8);
    test(`${op} ${familyOf(op)} on ${fixture.scenario} ${fixture.role}.${id8}`, async () => {
      const caseFile = await runCase(op, fixture, BOUND[op]);
      // One case per (operation, template): several templates share a role.
      const path = join(CASES, `${op}.${fixture.role}.${id8}.json`);
      writeFileSync(path, `${JSON.stringify(caseFile, null, 2)}\n`);
      written.push(path);
      expect(caseFile.error ?? '').not.toStartWith('driver:');
    });
  }
}

test('run manifest for the validator', () => {
  writeFileSync(
    join(HERE, '.last-run.json'),
    `${JSON.stringify({ fixtures: FIXTURES, sample, cases: CASES, split: SPLIT, roles: fixtures.map((f) => `${f.role}.${f.templateId.slice(0, 8)}`), expected: fixtures.reduce((n, f) => n + OPS.filter((op) => covers(op, f)).length, 0), written }, null, 2)}\n`,
  );
  expect(fixtures.length).toBeGreaterThan(0);
});
