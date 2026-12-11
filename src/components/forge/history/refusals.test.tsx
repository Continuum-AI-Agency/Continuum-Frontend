import { afterEach, expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { REFUSALS, Refusal, type RefusalHandlers } from './refusals';

afterEach(cleanup);

const scope = {
  brandId: '22222222-2222-4222-8222-222222222222',
  assetId: '33333333-3333-4333-8333-333333333333',
};
const refused = (code: string, status = 409) =>
  Object.assign(new Error(`server words for ${code}`), { code, status });

function show(error: Error, handlers: Partial<RefusalHandlers> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Refusal scope={scope} error={error} onRefresh={() => {}} {...handlers} />
    </QueryClientProvider>,
  );
  return screen.getByRole('alert');
}

// Every refusal forge-store answers through /vcs (git-library CONTRACT.md "Refusals everywhere"),
// and each spelling the Backend's own routes give it (the harness's backend.mjs CODES and aliases).
const FORGE_CODES = [
  'PROTECTED_REF',
  'TRACKING_REF',
  'TAG_IMMUTABLE',
  'RELEASE_REQUIRED',
  'APPROVAL_REQUIRED',
  'SELF_REVIEW',
  'SOURCE_CLOSED',
  'FORBIDDEN',
  'REF_CONFLICT',
  'REF_MOVED',
  'MERGE_PREVIEW_STALE',
  'MERGE_CONFLICTS',
  'MERGE_UNRESOLVED',
  'INVALID_RESOLUTION',
  'NOT_FAST_FORWARD',
  'PROPOSAL_MOVED',
  'IDEMPOTENCY_REUSED',
  'EVENTS_BUSY',
  'REPLAY_NEEDS_APPLIER',
  'BRANCH_EXISTS',
  'VERSION_NOT_FOUND',
  'REF_NOT_FOUND',
  'TEMPLATE_NOT_FOUND',
];
const BACKEND_CODES = [
  'template_revision_head_conflict',
  'template_merge_preview_stale',
  'template_merge_conflicts_unresolved',
  'template_merge_resolution_invalid',
  'template_revision_not_found',
  'template_variant_not_found',
  'template_revision_source_missing',
  'template_protected_ref',
  'template_variant_exists',
  'template_merge_source_review_required',
  'template_forbidden',
  'template_forge_tracking_ref',
  'template_forge_tag_immutable',
  'template_forge_release_required',
  'template_forge_approval_required',
  'template_forge_self_review',
  'template_forge_source_closed',
  'template_forge_idempotency_reused',
  'template_forge_events_busy',
  'template_release_head_conflict',
  'template_release_idempotency_conflict',
];

test('every forge-store refusal and every Backend spelling of one has a meaning and a way', () => {
  const missing = [...FORGE_CODES, ...BACKEND_CODES].filter((code) => !REFUSALS[code]);
  expect(missing).toEqual([]);
});

test('each refusal shows its code as a word, a reason in plain words, and one control', () => {
  for (const code of [...FORGE_CODES, ...BACKEND_CODES]) {
    const alert = show(refused(code), {
      onPropose: () => {},
      onUpdate: () => {},
      onPreview: () => {},
      onMode: () => {},
      onFetch: () => {},
      onClose: () => {},
      onRetry: () => {},
      onRetype: () => {},
      retypeLabel: 'pick_another_name_708fafe1',
    });
    expect(alert.textContent).toContain(` ${code} `);
    // The reason is the table's, never the server's message.
    expect(alert.textContent).not.toContain('server words');
    expect(alert.querySelectorAll('button').length).toBeGreaterThan(0);
    cleanup();
  }
});

test('each way is a control that does it', () => {
  const ran: string[] = [];
  const handlers: Partial<RefusalHandlers> = {
    onPropose: () => ran.push('propose'),
    onUpdate: () => ran.push('update'),
    onPreview: () => ran.push('preview'),
    onClose: () => ran.push('close'),
    onRetry: () => ran.push('retry'),
    onFetch: () => ran.push('fetch'),
    onMode: (mode) => ran.push(mode),
  };
  const press = (code: string, name: string, status = 409) => {
    const alert = show(refused(code, status), handlers);
    fireEvent.click(screen.getByRole('button', { name }));
    expect(alert.textContent).toContain(code);
    cleanup();
  };
  press('PROTECTED_REF', 'Propose instead');
  press('REF_CONFLICT', 'Refresh and try again');
  press('MERGE_CONFLICTS', 'Resolve the conflicts');
  press('MERGE_PREVIEW_STALE', 'Preview again');
  press('SOURCE_CLOSED', 'Close this proposal', 403);
  press('EVENTS_BUSY', 'Try again', 503);
  press('IDEMPOTENCY_REUSED', 'Try again');
  press('TRACKING_REF', 'Check for updates', 403);
  press('NOT_FAST_FORWARD', 'Rebase my changes onto it');
  expect(ran).toEqual([
    'propose',
    'update',
    'preview',
    'preview',
    'close',
    'retry',
    'retry',
    'fetch',
    'rebase',
  ]);
});

test('a way the section cannot take falls back to one it can', () => {
  // A protected ref with nowhere to propose from, and a closed source with no close: ask the owner.
  show(refused('PROTECTED_REF'));
  expect(screen.getByRole('button', { name: 'Ask the owner' })).toBeTruthy();
  cleanup();
  show(refused('SOURCE_CLOSED', 403));
  expect(screen.getByRole('button', { name: 'Ask the owner' })).toBeTruthy();
  cleanup();
  // A moved head with no rerun reads the state again.
  show(refused('REF_CONFLICT'));
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
  cleanup();
  // A release or a tag moves only by releasing.
  show(refused('RELEASE_REQUIRED', 403));
  expect(screen.getByRole('button', { name: 'Go to Releases' })).toBeTruthy();
});

test('a code the table does not know shows itself, the server words, and the way its status gives', () => {
  let retried = 0;
  const alert = show(refused('SOMETHING_NEW', 503), { onRetry: () => retried++ });
  expect(alert.textContent).toContain(' SOMETHING_NEW ');
  expect(alert.textContent).toContain('server words for SOMETHING_NEW');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retried).toBe(1);
  cleanup();
  show(refused('SOMETHING_NEW', 403));
  expect(screen.getByRole('button', { name: 'Ask the owner' })).toBeTruthy();
  cleanup();
  show(refused('SOMETHING_NEW', 422));
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
});
