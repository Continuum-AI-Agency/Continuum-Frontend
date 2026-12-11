import { afterEach, expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { forgeQueryKeys } from '../queryKeys';
import { ChangeList, changesOf, mergeBaseIn } from './changes';
import { CoreHistory } from './core';
import { ConflictPicker, MergeRefusal } from './merge-revert';
import { ProposalList } from './proposals';

afterEach(cleanup);

const edit = (layer: string, before: string, after: string) => ({
  op: 'layer.edit',
  target: `comp:c_1/layer:${layer}/prop:Source Text`,
  comp: 'Carrusel',
  layer,
  property: 'Source Text',
  before,
  after,
});

test('a part changed twice reads first before → last after; one put back is dropped', () => {
  const changes = changesOf({
    changes: [
      edit('Bajada', 'orig', 'one'),
      edit('Titular', 'title', 'two'),
      edit('Bajada', 'one', 'three'),
      edit('Titular', 'two', 'title'),
    ],
  });
  expect(changes.map((c) => [c.layer, c.before, c.after])).toEqual([['Bajada', 'orig', 'three']]);
});

test('an answer without changes[] falls back to the ops that name a target', () => {
  const changes = changesOf({
    ops: [
      { op: 'd6a835d8' },
      { op: 'layer.edit', target: 'comp:c/layer:7/prop:text', before: 'Hi', after: 'Hello' },
    ],
  });
  expect(changes).toEqual([
    { op: 'layer.edit', target: 'comp:c/layer:7/prop:text', before: 'Hi', after: 'Hello' },
  ]);
});

test('the list names each change by comp, layer and property with its values', () => {
  render(<ChangeList changes={[edit('Bajada', 'orig', 'three')]} />);
  expect(screen.getByText('Carrusel')).toBeTruthy();
  expect(screen.getByText('Bajada')).toBeTruthy();
  expect(screen.getByText('Source Text')).toBeTruthy();
  expect(screen.getByText('Bajada').closest('li')?.textContent).toBe(
    'Bajada › Source Text: orig → three',
  );
});

test('a conflict names its layer and property and shows the readable sides', () => {
  render(
    <ConflictPicker
      conflicts={[
        {
          target: 'comp:c_1/layer:18/prop:Source Text',
          comp: 'org-tpl',
          layer: 'Cargo empresa',
          property: 'Source Text',
          base: { text: 'raw' },
          ours: 'S4 proposal',
          theirs: 'S4 other',
          display: { base: 'Founder', ours: 'S4 proposal', theirs: 'S4 other' },
        },
      ]}
      busy={false}
      onMerge={() => {}}
      onCancel={() => {}}
    />,
  );
  expect(screen.getByText('Cargo empresa')).toBeTruthy();
  expect(screen.getByText('Source Text')).toBeTruthy();
  expect(screen.getByText(/Founder/)).toBeTruthy();
  expect(screen.getByText('S4 other')).toBeTruthy();
});

const refused = (message: string, code: string | null) =>
  Object.assign(new Error(message), { code, status: 409 });

test('a guard refusal shows its code, what it means, and Refresh', () => {
  let refreshed = 0;
  render(
    <MergeRefusal
      error={refused(
        "published is protected: published's head needs an approval",
        'APPROVAL_REQUIRED',
      )}
      onRefresh={() => refreshed++}
      onPreview={() => {}}
    />,
  );
  expect(screen.getByRole('alert').textContent).toContain('APPROVAL_REQUIRED');
  expect(screen.getByRole('alert').textContent).toContain('approving review');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(refreshed).toBe(1);
});

test('a merge that moved since its preview offers Preview again', () => {
  let previewed = 0;
  render(
    <MergeRefusal
      error={refused('stale', 'MERGE_PREVIEW_STALE')}
      onRefresh={() => {}}
      onPreview={() => previewed++}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Preview again' }));
  expect(previewed).toBe(1);
});

test('an unknown refusal still names its code and offers Refresh', () => {
  render(
    <MergeRefusal
      error={refused('something else', 'SOMETHING_NEW')}
      onRefresh={() => {}}
      onPreview={() => {}}
    />,
  );
  expect(screen.getByRole('alert').textContent).toContain('SOMETHING_NEW');
  expect(screen.getByRole('alert').textContent).toContain('something else');
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
});

const brandId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';
const key = (action: string, ...rest: string[]) =>
  forgeQueryKeys.forgeHistory(brandId, assetId, action, ...rest);
const at = '2026-12-09T10:00:00Z';
const seeded = (data: Array<[readonly unknown[], unknown]>) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const [queryKey, value] of data) client.setQueryData(queryKey, value);
  return client;
};

test('the newest version says what it changed and offers to undo it', () => {
  const client = seeded([
    [key('diff', 'v1', 'v2'), { files: null, changes: [edit('Titular', 'two', 'four')] }],
  ]);
  render(
    <QueryClientProvider client={client}>
      <CoreHistory
        brandId={brandId}
        assetId={assetId}
        versions={[
          { id: 'v2', parent: 'v1', merge: null, by: 'ana', at, refs: ['published'] },
          { id: 'v1', parent: null, merge: null, by: 'ana', at, refs: [] },
        ]}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByText('Titular').closest('li')?.textContent).toBe(
    'Titular › Source Text: two → four',
  );
  expect(screen.getByRole('button', { name: 'Undo this change' })).toBeTruthy();
});

test('a branch with no proposal shows what it would bring into published once opened', () => {
  const branch = { id: 'b1', name: 'climb-mergeable', archivedAt: null };
  const proposed = { id: 'b2', name: 'already-proposed', archivedAt: null };
  const client = seeded([
    [
      key('proposals'),
      {
        proposals: [
          {
            id: 'p',
            title: 'T',
            from: 'draft.b2',
            into: 'published',
            state: 'open',
            approved: false,
          },
        ],
      },
    ],
    [
      key('branches'),
      {
        branches: [
          { branch, draft: 'h1', published: null },
          { branch: proposed, draft: 'h2', published: null },
        ],
      },
    ],
    [key('merge-base', 'published', 'draft.b1'), { base: 'v0' }],
    [key('diff', 'v0', 'h1'), { files: null, changes: [edit('Bajada', 'orig', 'S2 mergeable')] }],
  ]);
  render(
    <QueryClientProvider client={client}>
      <ProposalList brandId={brandId} assetId={assetId} ready versions={[]} />
    </QueryClientProvider>,
  );
  expect(screen.getByText('Not proposed yet')).toBeTruthy();
  const row = screen.getByText('climb-mergeable').closest('li') as HTMLElement;
  expect(screen.queryByText('Bajada')).toBeNull();
  fireEvent.click(within(row).getByRole('button', { name: 'Details' }));
  expect(screen.getByText('Bajada').closest('li')?.textContent).toBe(
    'Bajada › Source Text: orig → S2 mergeable',
  );
  expect(screen.queryByText('already-proposed')).toBeNull();
});

test('a revert refused on a protected ref names the code and offers to propose it', () => {
  let proposed = 0;
  render(
    <MergeRefusal
      error={refused('published is protected: it moves by an approved proposal', 'PROTECTED_REF')}
      onRefresh={() => {}}
      onPropose={() => proposed++}
    />,
  );
  expect(screen.getByRole('alert').textContent).toContain(' PROTECTED_REF ');
  expect(screen.getByRole('alert').textContent).toContain('Propose your change');
  fireEvent.click(screen.getByRole('button', { name: 'Propose it' }));
  expect(proposed).toBe(1);
});

/** A graph newest first, as forge-store answers it: `[id, parent, merge?]`, ids sorting by time. */
const graphOf = (rows: Array<[string, string | null, string?]>) =>
  rows.map(([id, parent, merge]) => ({ id, parent, merge: merge ?? null, by: 'a', at, refs: [] }));

test('where two heads last met is read from the graph when the graph can tell', () => {
  // v1 ← v2 ← v3 (published); v2 ← v4 (a branch); v5 merges the branch into published.
  const graph = graphOf([
    ['v5', 'v3', 'v4'],
    ['v4', 'v2'],
    ['v3', 'v2'],
    ['v2', 'v1'],
    ['v1', null],
  ]);
  expect(mergeBaseIn(graph, 'v3', 'v4')).toBe('v2');
  expect(mergeBaseIn(graph, 'v3', 'v3')).toBe('v3');
  expect(mergeBaseIn(graph, 'v5', 'v4')).toBe('v4');
  expect(mergeBaseIn(graph, 'v3', 'v1')).toBe('v1');
});

test('the graph defers to the merge base read when it cannot tell', () => {
  // A head outside the graph, a walk that leaves its window, and two meeting points that tie.
  const window = graphOf([
    ['v3', 'v1'],
    ['v2', 'v0'],
    ['v1', 'v0'],
  ]);
  expect(mergeBaseIn(window, 'v3', 'v9')).toBeUndefined();
  expect(mergeBaseIn(window, 'v3', 'v2')).toBeUndefined();
  const crossed = graphOf([
    ['v6', 'v3', 'v4'],
    ['v5', 'v4', 'v3'],
    ['v4', 'v1'],
    ['v3', 'v1'],
    ['v1', null],
  ]);
  expect(mergeBaseIn(crossed, 'v6', 'v5')).toBeUndefined();
});
