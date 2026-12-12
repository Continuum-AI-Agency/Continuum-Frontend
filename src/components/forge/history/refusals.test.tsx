import { afterEach, expect, test } from 'bun:test';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { codeMeaning, REFUSALS, Refusal } from './refusals';
import type { FocusRequest } from './shared';

afterEach(cleanup);

const refused = (message: string, code: string | null, status = 409) =>
  Object.assign(new Error(message), { code, status });
const alert = () => screen.getByRole('alert').textContent ?? '';
const counter = () => {
  const calls: string[] = [];
  return { calls, as: (name: string) => () => calls.push(name) };
};

test('a protected ref names its code, says it moves by proposal, and offers Propose instead', () => {
  const { calls, as } = counter();
  render(
    <Refusal
      error={refused('published is protected', 'PROTECTED_REF')}
      onRefresh={as('refresh')}
      onPropose={as('propose')}
    />,
  );
  expect(alert()).toContain(' PROTECTED_REF ');
  expect(alert()).toContain('Propose your change');
  fireEvent.click(screen.getByRole('button', { name: 'Propose instead' }));
  expect(calls).toEqual(['propose']);
});

test('a refusal takes focus when it arrives, so a keyboard user lands on it', () => {
  render(<Refusal error={refused('protected', 'PROTECTED_REF')} onRefresh={() => {}} />);
  expect(document.activeElement).toBe(screen.getByRole('alert'));
});

test('a read nobody asked for is announced but leaves focus where the person is', () => {
  const input = document.body.appendChild(document.createElement('input'));
  input.focus();
  render(<Refusal error={refused('gone', 'NOPE_CODE')} request={null} onRefresh={() => {}} />);
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(document.activeElement).toBe(input);
  input.remove();
});

test('a refused read takes focus only while the person is still on the control that asked', () => {
  const [asker, away] = ['button', 'input'].map((tag) =>
    document.body.appendChild(document.createElement(tag)),
  ) as [HTMLElement, HTMLElement];
  const request: FocusRequest = { current: asker };
  away.focus();
  const { rerender } = render(
    <Refusal error={refused('gone', 'NOPE_CODE')} request={request} onRefresh={() => {}} />,
  );
  expect(document.activeElement).toBe(away);
  expect(request.current).toBeUndefined();
  // Asked again from the control that is still focused: the next refusal answers it.
  asker.focus();
  request.current = asker;
  rerender(
    <Refusal error={refused('again', 'NOPE_CODE')} request={request} onRefresh={() => {}} />,
  );
  expect(document.activeElement).toBe(screen.getByRole('alert'));
  asker.remove();
  away.remove();
});

test('focus on the page body moves only when the asking control was removed', () => {
  const asker = document.body.appendChild(document.createElement('button'));
  const request: FocusRequest = { current: asker };
  (document.activeElement as HTMLElement | null)?.blur();
  const { rerender } = render(
    <Refusal error={refused('gone', 'NOPE_CODE')} request={request} onRefresh={() => {}} />,
  );
  expect(document.activeElement).toBe(document.body);
  asker.remove();
  request.current = asker;
  rerender(
    <Refusal error={refused('again', 'NOPE_CODE')} request={request} onRefresh={() => {}} />,
  );
  expect(document.activeElement).toBe(screen.getByRole('alert'));
});

test('a way the section cannot take falls back to Refresh, with the reason still said', () => {
  const { calls, as } = counter();
  render(<Refusal error={refused('protected', 'PROTECTED_REF')} onRefresh={as('refresh')} />);
  expect(alert()).toContain('Propose your change');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(calls).toEqual(['refresh']);
});

test('a merge that moved since its preview offers Preview again', () => {
  const { calls, as } = counter();
  render(
    <Refusal
      error={refused('stale', 'MERGE_PREVIEW_STALE')}
      onRefresh={as('refresh')}
      onPreview={as('preview')}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Preview again' }));
  expect(calls).toEqual(['preview']);
});

test('a ref that follows another template offers to take its update', () => {
  const { calls, as } = counter();
  render(
    <Refusal
      error={refused('upstream.published is read-only', 'TRACKING_REF', 403)}
      onRefresh={as('refresh')}
      onPull={as('pull')}
    />,
  );
  expect(alert()).toContain("take that template's update");
  fireEvent.click(screen.getByRole('button', { name: 'Take the update' }));
  expect(calls).toEqual(['pull']);
});

test('not a fast-forward offers merge and rebase', () => {
  const modes: string[] = [];
  render(
    <Refusal
      error={refused('not a fast-forward', 'NOT_FAST_FORWARD')}
      onRefresh={() => {}}
      onMode={(mode) => modes.push(mode)}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Merge the update in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Rebase my changes onto it' }));
  expect(modes).toEqual(['merge', 'rebase']);
});

test('a busy server says so and offers Retry, which sends the request again', () => {
  const { calls, as } = counter();
  render(
    <Refusal
      error={refused('too many clients are waiting for events', 'EVENTS_BUSY', 503)}
      onRefresh={as('refresh')}
      onRetry={as('retry')}
    />,
  );
  expect(alert()).toContain(' EVENTS_BUSY ');
  expect(alert()).toContain('busy');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(calls).toEqual(['retry']);
});

test("an unknown code shows the server's message and Retry", () => {
  const { calls, as } = counter();
  render(<Refusal error={refused('something new', 'SOMETHING_NEW')} onRefresh={as('refresh')} />);
  expect(alert()).toContain('SOMETHING_NEW');
  expect(alert()).toContain('something new');
  // With no request to send again, Retry reads the state again.
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(calls).toEqual(['refresh']);
});

test("a section's own word for a code wins over the shared one", () => {
  render(
    <Refusal
      error={refused('forbidden', 'FORBIDDEN', 403)}
      meanings={{
        FORBIDDEN: { key: 'only_people_on_this_brand_can_comme_f94a832a', way: 'refresh' },
      }}
      onRefresh={() => {}}
    />,
  );
  expect(alert()).toContain('Only people on this brand can comment');
});

test("the Backend's template_forge_ spelling of a forge-store code means the same", () => {
  expect(codeMeaning('template_forge_tag_immutable')).toBe(REFUSALS.TAG_IMMUTABLE);
  expect(codeMeaning('template_forge_events_busy')).toBe(REFUSALS.EVENTS_BUSY);
  expect(codeMeaning('template_forge_route_not_found')).toBeUndefined();
  expect(codeMeaning(null)).toBeUndefined();
});

test('every guard and conflict forge-store answers has a meaning', () => {
  const guards = ['PROTECTED_REF', 'TRACKING_REF', 'RELEASE_REQUIRED', 'TAG_IMMUTABLE'];
  const access = ['FORBIDDEN', 'RECORDER_REQUIRED', 'SOURCE_CLOSED', 'APPROVAL_REQUIRED'];
  const conflicts = [
    'REF_CONFLICT',
    'MERGE_PREVIEW_STALE',
    'MERGE_UNRESOLVED',
    'MERGE_CONFLICTS',
    'NOT_FAST_FORWARD',
    'PROPOSAL_MOVED',
    'PROPOSAL_CLOSED',
  ];
  const busy = ['EVENTS_BUSY', 'CATALOG_CONTENDED', 'DATABASE_BUSY', 'MIGRATION_PENDING'];
  for (const code of [...guards, ...access, ...conflicts, ...busy])
    expect(codeMeaning(code)).toBeDefined();
  for (const code of busy) expect(codeMeaning(code)?.way).toBe('retry');
});
