import { afterEach, expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { forgeQueryKeys } from './queryKeys';
import {
  ConflictPicker,
  type ForgeGraphVersion,
  type ForgeResolution,
  forgeHistoryGraph,
  TemplateHistoryPanel,
} from './TemplateHistoryPanel';

/** Every History section starts closed (history/fold.tsx); these tests read each one open. */
const openSections = () => {
  for (const heading of document.querySelectorAll('section > h3 > button[aria-expanded="false"]'))
    fireEvent.click(heading);
};

afterEach(cleanup);
const brandId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';
const [v1, v2, v3] = [
  'aaaaaaaa-0000-4000-8000-000000000001',
  'aaaaaaaa-0000-4000-8000-000000000002',
  'aaaaaaaa-0000-4000-8000-000000000003',
];
const key = (action: string, ...rest: string[]) =>
  forgeQueryKeys.forgeHistory(brandId, assetId, action, ...rest);
const versions: ForgeGraphVersion[] = [
  {
    id: v3,
    parent: v2,
    merge: v1,
    by: { user: 'ana' },
    at: '2026-12-09T10:00:00Z',
    refs: ['published'],
  },
  { id: v2, parent: v1, merge: null, by: { user: 'ana' }, at: '2026-12-08T10:00:00Z', refs: [] },
  {
    id: v1,
    parent: null,
    merge: null,
    by: { user: 'bo' },
    at: '2026-12-07T10:00:00Z',
    refs: ['draft.x'],
  },
];

function mount(access?: 'owner' | 'admin' | 'editor' | 'commenter' | 'viewer') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(key('graph'), { versions, access });
  client.setQueryData(key('proposals'), {
    proposals: [
      {
        id: 'p1',
        title: 'Bigger headline',
        from: 'draft.x',
        into: 'published',
        state: 'open',
        approved: false,
      },
    ],
  });
  client.setQueryData(key('upstream'), { state: 'available', latest: v3 });
  client.setQueryData(key('diff', v1, v3), {
    files: [{ path: 'a.aep' }],
    semantic: {
      ops: [{ op: 'layer.edit', target: 'comp:c/layer:7/prop:text', before: 'Hi', after: 'Hello' }],
    },
  });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  openSections();
}

test('viewers can compare and inspect proposals without write controls', () => {
  mount('viewer');
  expect(screen.getByText('Pick two versions to compare.')).toBeTruthy();
  expect(screen.getByText('Bigger headline')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Merge / })).toBeNull();
  expect(screen.queryByText('Take the update')).toBeNull();
  expect(screen.queryByLabelText('Write a comment')).toBeNull();
  expect(screen.getByText('Viewer · Read only')).toBeTruthy();
});

test('commenters can write feedback without merging', () => {
  mount('commenter');
  expect(screen.getByLabelText('Write a comment')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Merge / })).toBeNull();
  expect(screen.getByText('Commenter · View and comment')).toBeTruthy();
});

test('a Backend that does not name the role leaves the controls to its own checks', () => {
  mount();
  expect(
    screen.getByRole('button', { name: 'Merge Bigger headline draft.x → published' }),
  ).toBeTruthy();
  expect(screen.queryByText(/Read only|Manage members/)).toBeNull();
});

test('editors can merge but cannot enable automatic pulls', () => {
  mount('editor');
  expect(
    screen.getByRole('button', { name: 'Merge Bigger headline draft.x → published' }),
  ).toBeTruthy();
  expect(document.querySelector<HTMLOptionElement>('option[value="auto"]')?.disabled).toBe(true);
});

test('the graph shows each version with its refs, and a merge as one', () => {
  mount();
  // The ref pickers name refs too: the graph's are its badges.
  const badge = (ref: string) => screen.getAllByText(ref).some((e) => e.dataset.slot === 'badge');
  expect(badge('published')).toBe(true);
  expect(badge('draft.x')).toBe(true);
  expect(screen.getAllByText('merge').length).toBeGreaterThan(0);
});

test('a fork with a newer parent version asks before taking it', () => {
  mount();
  expect(screen.getByRole('status').textContent).toContain('new version');
  expect(screen.getByText('Take the update')).toBeTruthy();
  expect(screen.getByText('Not now')).toBeTruthy();
});

test('picking two versions compares them oldest to newest, part by part', () => {
  mount();
  expect(screen.getByText('Pick two versions to compare.')).toBeTruthy();
  fireEvent.click(screen.getByLabelText(v3));
  fireEvent.click(screen.getByLabelText(v1));
  expect(screen.getByText('comp:c/layer:7/prop:text')).toBeTruthy();
  expect(screen.getByText(/Files changed/).textContent).toContain('a.aep');
  // The compare is what the pick came to: focus lands on it, not on the checkbox.
  expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Compare' }));
});

test('open proposals list with a merge action', () => {
  mount();
  expect(screen.getByText('Bigger headline')).toBeTruthy();
  // Each proposal's Merge is named after its proposal, so a list of them is not a list of "Merge".
  expect(
    screen.getByRole('button', { name: 'Merge Bigger headline draft.x → published' }),
  ).toBeTruthy();
});

test('a conflicting merge waits until every part has a side, then sends each choice', () => {
  const sent: ForgeResolution[][] = [];
  render(
    <ConflictPicker
      conflicts={[
        { target: 'comp:c/layer:7/prop:text', ours: 'Hi', theirs: 'Hello' },
        { target: 'comp:c/layer:2/prop:position', ours: [0, 0], theirs: [10, 0] },
      ]}
      busy={false}
      onMerge={(r) => sent.push(r)}
      onCancel={() => {}}
    />,
  );
  const go = screen.getByRole('button', { name: 'Merge with these choices' }) as HTMLButtonElement;
  const [keepText, , , takePosition] = screen.getAllByRole('radio');
  fireEvent.click(keepText as HTMLElement);
  expect(go.disabled).toBe(true);
  fireEvent.click(takePosition as HTMLElement);
  expect(go.disabled).toBe(false);
  fireEvent.click(go);
  expect(sent).toEqual([
    [
      { target: 'comp:c/layer:7/prop:text', choice: 'ours' },
      { target: 'comp:c/layer:2/prop:position', choice: 'theirs' },
    ],
  ]);
});

test('a brand off forge-store is asked once; a failing forge is asked again', () => {
  const { retry } = forgeHistoryGraph(brandId, assetId);
  expect(retry(0, new Error('template_forge_versioning_off'))).toBe(false);
  expect(retry(0, new Error('template_revision_source_missing'))).toBe(false);
  expect(retry(0, new Error('Template history failed (502)'))).toBe(true);
  expect(retry(1, new Error('Template history failed (502)'))).toBe(false);
});
