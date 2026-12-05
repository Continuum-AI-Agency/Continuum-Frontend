// The pre-launch checklist, driven by results recorded from the real Backend on a beta brand
// (__fixtures__/recorded.json, written by `bun run live:prelaunch:bench -- --record`): a paid write
// off the naming convention with a budget that breaks the month, a real draft with nothing red, a
// real draft whose media is not ready. The HTTP client is the only stub: it answers with the
// recorded result for the target it is sent and records what the checklist asked.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  PRELAUNCH_EXCEPTION_MIN_LENGTH,
  type PrelaunchResult,
  type PrelaunchTarget,
  prelaunchResultSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import recordedJson from './__fixtures__/recorded.json';
import type * as PrelaunchModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recorded = Object.fromEntries(
  Object.entries(recordedJson as Record<string, unknown>).map(([name, result]) => [
    name,
    prelaunchResultSchema.parse(result),
  ]),
) as Record<
  | 'paidOffSchema'
  | 'paidCompliantName'
  | 'organicDraft'
  | 'organicDraftUnfinished'
  | 'organicInlineOffRails',
  PrelaunchResult
>;

const BRAND = '00000000-0000-4000-8000-200000000002';
const PATH = '/api/live/prelaunch';

type Sent = { path: string; method: string; body: { brandId: string; target: PrelaunchTarget } };
const sent: Sent[] = [];
let answers: Record<string, PrelaunchResult> = {};
let failNext = 0;

/** The target tells the stub which recorded result to answer with. */
const targetKey = (target: PrelaunchTarget): string =>
  target.kind === 'paid'
    ? `paid:${target.name ?? ''}`
    : `organic:${target.draftId ?? target.caption ?? ''}`;

mock.module('@/lib/api/http', () => ({
  request: async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body: Sent['body'];
  }) => {
    sent.push({ path, method, body });
    if (failNext > 0) {
      failNext -= 1;
      throw new Error('boom');
    }
    const result = answers[targetKey(body.target)];
    if (!result) throw new Error(`unexpected target ${targetKey(body.target)}`);
    return result;
  },
}));

let Prelaunch: typeof PrelaunchModule;
beforeAll(async () => {
  Prelaunch = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  answers = {};
  failNext = 0;
});

const MESSAGES = { common: { loading_dc38088: 'Loading' } };

function Providers({ locale, children }: { locale: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={MESSAGES} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const PAID_OFF: PrelaunchTarget = {
  kind: 'paid',
  level: 'adset',
  intent: 'create',
  name: 'off-schema',
};
const PAID_OK: PrelaunchTarget = {
  kind: 'paid',
  level: 'adset',
  intent: 'create',
  name: 'on-schema',
};
const DRAFT: PrelaunchTarget = {
  kind: 'organic',
  platform: 'instagram',
  draftId: '6ee0e5c9-e832-4e3f-a899-b1cf3fed2f84',
};
const UNFINISHED: PrelaunchTarget = {
  kind: 'organic',
  platform: 'instagram',
  draftId: 'dc0d8e17-dee8-430d-9d83-db5e28365ed3',
};

const rows = () => screen.getAllByTestId('prelaunch-check');
const rowOf = (key: string) =>
  rows().find((row) => row.getAttribute('data-check-key') === key) as HTMLElement;
const note = () => screen.getByTestId('prelaunch-exception-note') as HTMLTextAreaElement;

describe('pre-launch checklist on recorded beta-brand reviews', () => {
  it('draws every check in the verdict’s order with its colour and its real reason', async () => {
    answers[targetKey(PAID_OFF)] = recorded.paidOffSchema;
    render(
      <Providers locale="en">
        <Prelaunch.PrelaunchChecklist brandId={BRAND} target={PAID_OFF} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('prelaunch-checks')).toBeTruthy());
    expect(sent[0]).toMatchObject({
      path: PATH,
      method: 'POST',
      body: { brandId: BRAND, target: PAID_OFF },
    });
    const checks = recorded.paidOffSchema.checks;
    expect(rows().map((row) => row.getAttribute('data-check-key'))).toEqual(
      checks.map((c) => c.key),
    );
    for (const check of checks) {
      const row = rowOf(check.key);
      expect(row.getAttribute('data-status')).toBe(check.status);
      expect(within(row).getByTestId('prelaunch-reason').textContent).toBe(check.reason.en);
    }
    expect(within(rowOf('naming')).getByTestId('prelaunch-status').textContent).toBe('Blocks');
    expect(within(rowOf('format')).getByTestId('prelaunch-status').textContent).toBe('OK');
    expect(screen.getByTestId('prelaunch-summary').textContent).toContain('3 red');
  });

  it('says the same reasons in Spanish when the locale is Spanish', async () => {
    answers[targetKey(PAID_OFF)] = recorded.paidOffSchema;
    render(
      <Providers locale="es">
        <Prelaunch.PrelaunchChecklist brandId={BRAND} target={PAID_OFF} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('prelaunch-checks')).toBeTruthy());
    const naming = recorded.paidOffSchema.checks.find((c) => c.key === 'naming');
    expect(within(rowOf('naming')).getByTestId('prelaunch-reason').textContent).toBe(
      naming?.reason.es,
    );
    expect(within(rowOf('naming')).getByTestId('prelaunch-status').textContent).toBe('Bloquea');
    expect(screen.getByText('Revisión antes de lanzar')).toBeTruthy();
  });

  it('keeps the approval blocked while a red stands, and an exception note lets it through', async () => {
    answers[targetKey(PAID_OFF)] = recorded.paidOffSchema;
    const blocked: boolean[] = [];
    const states: { exceptionNote: string | null }[] = [];
    render(
      <Providers locale="en">
        <Prelaunch.PrelaunchChecklist
          brandId={BRAND}
          target={PAID_OFF}
          onBlockedChange={(value) => blocked.push(value)}
          onStateChange={(state) => states.push(state)}
        />
      </Providers>,
    );
    // Blocked from the first paint (no verdict yet) through the verdict with reds.
    expect(blocked[0]).toBe(true);
    await waitFor(() => expect(screen.getByTestId('prelaunch-exception')).toBeTruthy());
    expect(screen.getByTestId('prelaunch-checklist').getAttribute('data-blocked')).toBe('true');
    expect(blocked.at(-1)).toBe(true);
    expect(screen.getByTestId('prelaunch-banner').textContent).toContain('blocked');

    fireEvent.change(note(), { target: { value: 'ok' } });
    expect(blocked.at(-1)).toBe(true);
    expect(
      screen.getByText(`The note needs at least ${PRELAUNCH_EXCEPTION_MIN_LENGTH} characters.`),
    ).toBeTruthy();

    fireEvent.change(note(), {
      target: { value: 'El cliente aprobó este nombre por la campaña de diciembre' },
    });
    expect(blocked.at(-1)).toBe(false);
    expect(screen.getByTestId('prelaunch-checklist').getAttribute('data-blocked')).toBe('false');
    expect(screen.getByTestId('prelaunch-exception-accepted')).toBeTruthy();
    expect(states.at(-1)?.exceptionNote).toBe(
      'El cliente aprobó este nombre por la campaña de diciembre',
    );

    fireEvent.change(note(), { target: { value: '' } });
    expect(blocked.at(-1)).toBe(true);
    expect(states.at(-1)?.exceptionNote).toBeNull();
  });

  it('never draws a check that could not run as green, and does not block on it', async () => {
    answers[targetKey(DRAFT)] = recorded.organicDraft;
    const blocked: boolean[] = [];
    render(
      <Providers locale="en">
        <Prelaunch.PrelaunchChecklist
          brandId={BRAND}
          target={DRAFT}
          onBlockedChange={(value) => blocked.push(value)}
        />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('prelaunch-checks')).toBeTruthy());
    const skipped = recorded.organicDraft.checks.filter((c) => c.status === 'skipped');
    expect(skipped.length).toBeGreaterThan(0);
    for (const check of skipped) {
      expect(rowOf(check.key).getAttribute('data-status')).toBe('skipped');
      expect(within(rowOf(check.key)).getByTestId('prelaunch-status').textContent).toBe(
        'Not checked',
      );
    }
    // No red: nothing to except, and the approval is clear.
    expect(screen.queryByTestId('prelaunch-exception')).toBeNull();
    expect(blocked.at(-1)).toBe(false);
    expect(screen.getByTestId('prelaunch-banner').textContent).toContain('Nothing blocks');
  });

  it('shows the real figures behind a verdict on demand', async () => {
    answers[targetKey(PAID_OFF)] = recorded.paidOffSchema;
    render(
      <Providers locale="en">
        <Prelaunch.PrelaunchChecklist brandId={BRAND} target={PAID_OFF} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('prelaunch-checks')).toBeTruthy());
    const pacing = rowOf('pacing');
    expect(within(pacing).queryByTestId('prelaunch-evidence')).toBeNull();
    fireEvent.click(within(pacing).getByTestId('prelaunch-evidence-toggle'));
    const data = within(pacing).getByTestId('prelaunch-evidence');
    const evidence = recorded.paidOffSchema.checks.find((c) => c.key === 'pacing')?.evidence ?? [];
    expect(evidence.length).toBeGreaterThan(0);
    for (const item of evidence) {
      expect(data.textContent).toContain(item.label.en);
      expect(data.textContent).toContain(item.value);
    }
  });

  it('reviews again when asked, and starts a new review (a blank note) when the target changes', async () => {
    answers[targetKey(PAID_OFF)] = recorded.paidOffSchema;
    answers[targetKey(PAID_OK)] = recorded.paidCompliantName;
    const view = render(
      <Providers locale="en">
        <Prelaunch.PrelaunchChecklist brandId={BRAND} target={PAID_OFF} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('prelaunch-exception')).toBeTruthy());
    fireEvent.change(note(), { target: { value: 'Nota que solo vale para la primera revisión' } });
    expect(screen.getByTestId('prelaunch-checklist').getAttribute('data-blocked')).toBe('false');

    fireEvent.click(screen.getByTestId('prelaunch-rerun'));
    await waitFor(() => expect(sent.length).toBe(2));

    view.rerender(
      <Providers locale="en">
        <Prelaunch.PrelaunchChecklist brandId={BRAND} target={PAID_OK} />
      </Providers>,
    );
    await waitFor(() => expect(sent.at(-1)?.body.target).toEqual(PAID_OK));
    await waitFor(() => expect(rowOf('naming').getAttribute('data-status')).toBe('green'));
    // The compliant name's review still has the pacing red; its note box starts empty.
    expect(note().value).toBe('');
    expect(screen.getByTestId('prelaunch-checklist').getAttribute('data-blocked')).toBe('true');
  });

  it('blocks and offers a retry when the review fails, then recovers', async () => {
    answers[targetKey(UNFINISHED)] = recorded.organicDraftUnfinished;
    failNext = 1;
    const blocked: boolean[] = [];
    render(
      <Providers locale="en">
        <Prelaunch.PrelaunchChecklist
          brandId={BRAND}
          target={UNFINISHED}
          onBlockedChange={(value) => blocked.push(value)}
        />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('prelaunch-error')).toBeTruthy());
    expect(blocked.at(-1)).toBe(true);
    expect(screen.queryByTestId('prelaunch-checks')).toBeNull();
    fireEvent.click(within(screen.getByTestId('prelaunch-error')).getByRole('button'));
    await waitFor(() => expect(screen.getByTestId('prelaunch-checks')).toBeTruthy());
    expect(rowOf('format').getAttribute('data-status')).toBe('red');
    expect(blocked.at(-1)).toBe(true);
  });

  it('asks for nothing and keeps the approval blocked while there is no target to review', () => {
    const blocked: boolean[] = [];
    render(
      <Providers locale="en">
        <Prelaunch.PrelaunchChecklist
          brandId={BRAND}
          target={null}
          onBlockedChange={(value) => blocked.push(value)}
        />
      </Providers>,
    );
    expect(screen.getByTestId('prelaunch-empty')).toBeTruthy();
    expect(sent.length).toBe(0);
    expect(blocked.at(-1)).toBe(true);
    expect(screen.queryByTestId('prelaunch-rerun')).toBeNull();
  });
});
