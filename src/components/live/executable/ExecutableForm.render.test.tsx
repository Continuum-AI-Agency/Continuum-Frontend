// The executable form, driven by modules recorded from the real execute service on a beta brand
// (__fixtures__/recorded.json, written by `bun run live:execute:bench -- --record`): a portfolio's
// settings before and after its preview, a Meta campaign draft previewed by paid_manage, a
// recommendation approval, and a confirmed guardrail change with its undo. A previewed write goes
// to the inbox (F14), and a campaign runs the pre-launch review (F16) first, answered with reviews
// recorded from the real prelaunch route. The HTTP client is the only stub: it answers with the
// recorded bodies and records what the form sends.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type LiveModule, liveModuleSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import recordedInbox from '../inbox/__fixtures__/recorded.json';
import recordedReviews from '../prelaunch/__fixtures__/recorded.json';
import recordedJson from './__fixtures__/recorded.json';
import type * as ExecutableModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

/** A recorded preview carries the expiry its token had when the bench ran; the form counts down
 *  against the wall clock, so each preview is replayed as freshly minted (ten minutes left). */
function asFreshlyMinted(module: LiveModule): LiveModule {
  const data = module.envelope.data as { preview?: { expiresAt?: string | null } } | undefined;
  if (!data?.preview?.expiresAt) return module;
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
  return {
    ...module,
    envelope: { ...module.envelope, data: { ...data, preview: { ...data.preview, expiresAt } } },
  } as LiveModule;
}

const recorded = Object.fromEntries(
  Object.entries(recordedJson as Record<string, unknown>).map(([name, module]) => [
    name,
    asFreshlyMinted(liveModuleSchema.parse(module)),
  ]),
) as Record<
  | 'portfolioForm'
  | 'portfolioPreview'
  | 'campaignDraftPreview'
  | 'decisionPreview'
  | 'guardrailReceipt'
  | 'guardrailUndoPreview',
  LiveModule
>;

type Sent = { path: string; method: string; body: Record<string, unknown> };
const sent: Sent[] = [];
let answers: Record<string, LiveModule> = {};
/** Bodies other than a module: the inbox proposal and the pre-launch review. */
let bodies: Record<string, unknown> = {};

mock.module('@/lib/api/http', () => ({
  request: async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: Record<string, unknown>;
  }) => {
    sent.push({ path, method, body: body ?? {} });
    if (path in bodies) {
      const answer = bodies[path];
      return typeof answer === 'function' ? answer(body) : answer;
    }
    const module = answers[path];
    if (!module) throw new Error(`unexpected ${method} ${path}`);
    return { module };
  },
}));

let Executable: typeof ExecutableModule;
beforeAll(async () => {
  Executable = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  answers = {};
  bodies = {};
});

const PREVIEW = '/api/live/execute/preview';
const PROPOSE = '/api/live/actions/from-execute';
const PRELAUNCH = '/api/live/prelaunch';
const proposedAction = recordedInbox.pendingDatasetOwner.actions[0];
const MESSAGES = { common: { loading_dc38088: 'Loading' } };

function Providers({ locale, children }: { locale: string; children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={MESSAGES} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const formData = (module: LiveModule) =>
  module.envelope.data as {
    fields: { key: string; value: string | null; label: string }[];
    preview?: { token: string; diff: { label: string; from: string | null; to: string | null }[] };
    receipt?: { summary: string; undoable: boolean };
  };

const fieldInput = (key: string) =>
  within(screen.getByTestId('executable-form'))
    .getAllByTestId('executable-field')
    .find((node) => node.getAttribute('data-field-key') === key) as HTMLElement;

describe('executable form on recorded beta-brand modules', () => {
  it('edits every variable, says a raise by its real %, previews, and shows the exact diff', async () => {
    answers[PREVIEW] = recorded.portfolioPreview;
    render(
      <Providers locale="en">
        <Executable.ExecutableForm module={recorded.portfolioForm} />
      </Providers>,
    );
    const form = screen.getByTestId('executable-form');
    const fields = within(form).getAllByTestId('executable-field');
    expect(fields.length).toBe(formData(recorded.portfolioForm).fields.length);
    expect(within(form).getByText('Continuum only')).toBeTruthy();

    const budget = within(fieldInput('daily_total')).getByRole('textbox') as HTMLInputElement;
    expect(budget.value).toBe('2795');
    fireEvent.change(budget, { target: { value: '4000' } });
    const warnings = within(form).getByTestId('executable-warnings');
    expect(warnings.textContent).toContain('Raises 43%');
    // The brand's raise limit is not on the form: the form never states one of its own.
    expect(warnings.textContent).not.toMatch(/\+\d+%/);
    const changes = within(form).getByTestId('executable-local-changes');
    expect(changes.textContent).toContain('2795');
    expect(changes.textContent).toContain('4000');

    fireEvent.click(within(form).getByTestId('executable-preview'));
    await waitFor(() => expect(screen.getByTestId('executable-preview-panel')).toBeTruthy());
    expect(sent[0]?.path).toBe(PREVIEW);
    expect(sent[0]?.body.values).toMatchObject({ daily_total: '4000' });

    const rows = screen.getAllByTestId('executable-diff-row');
    const diff = formData(recorded.portfolioPreview).preview?.diff ?? [];
    expect(rows.length).toBe(diff.length);
    for (const row of diff) expect(screen.getByText(row.label)).toBeTruthy();
    expect(screen.getByTestId('executable-confirm')).toBeTruthy();
  });

  it('marks a Meta campaign draft as born PAUSED, reviews it, and sends it to the inbox', async () => {
    bodies[PRELAUNCH] = recordedReviews.paidBlockedByName;
    // The Backend keeps the review it ran and the note that covers it on the Action it files.
    bodies[PROPOSE] = (body: { prelaunch: { target: unknown; exception?: { note: string } } }) => ({
      action: {
        ...proposedAction,
        status: 'proposed',
        confirm: {
          ...proposedAction.confirm,
          args: {
            prelaunch: {
              target: body.prelaunch.target,
              targetHash: recordedReviews.paidBlockedByName.targetHash,
              redKeys: ['naming'],
              exception: { note: body.prelaunch.exception?.note, redKeys: ['naming'] },
            },
          },
        },
      },
    });
    render(
      <Providers locale="es">
        <Executable.ExecutableForm module={recorded.campaignDraftPreview} />
      </Providers>,
    );
    expect(screen.getByTestId('executable-paused-badge').textContent).toContain('Se crea en PAUSA');
    const panel = screen.getByTestId('executable-preview-panel');
    expect(within(panel).getAllByTestId('executable-diff-row').length).toBeGreaterThan(0);
    expect(within(panel).getByText('act_100000000000001')).toBeTruthy();

    // The review runs on the previewed campaign; a red blocks sending until a note excepts it.
    await waitFor(() => expect(screen.getByTestId('prelaunch-checks')).toBeTruthy());
    expect(sent.find((call) => call.path === PRELAUNCH)?.body.target).toMatchObject({
      kind: 'paid',
      level: 'campaign',
      intent: 'create',
    });
    const send = screen.getByTestId('executable-confirm') as HTMLButtonElement;
    expect(send.textContent).toContain('Enviar a la bandeja');
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('prelaunch-exception-note'), {
      target: { value: 'Nombre aprobado por el cliente para la campaña de diciembre.' },
    });
    await waitFor(() => expect(send.disabled).toBe(false));

    fireEvent.click(send);
    await waitFor(() => expect(sent.some((call) => call.path === PROPOSE)).toBe(true));
    const proposal = sent.find((call) => call.path === PROPOSE);
    // The review travels with the proposal: what was reviewed and the note that covers its red.
    expect(proposal?.body).toEqual({
      brandId: recorded.campaignDraftPreview.brandId,
      moduleId: recorded.campaignDraftPreview.id,
      prelaunch: {
        target: sent.find((call) => call.path === PRELAUNCH)?.body.target,
        exception: { note: 'Nombre aprobado por el cliente para la campaña de diciembre.' },
      },
    });
    // Nothing is redeemed from the form: the inbox's approval redeems the token.
    expect(sent.some((call) => call.path.endsWith('/execute/confirm'))).toBe(false);
    await waitFor(() => expect(screen.getByTestId('executable-sent')).toBeTruthy());
    expect(screen.getByTestId('executable-sent').textContent).toContain('Enviado a la bandeja');
    expect(screen.getByTestId('executable-sent-note').textContent).toContain(
      'Nombre aprobado por el cliente para la campaña de diciembre.',
    );
    expect(screen.queryByTestId('executable-confirm')).toBeNull();
  });

  it('says only what the Backend kept: no carried note on the Action, none claimed in the inbox', async () => {
    bodies[PRELAUNCH] = recordedReviews.paidCompliantName;
    bodies[PROPOSE] = { action: { ...proposedAction, status: 'proposed' } };
    render(
      <Providers locale="en">
        <Executable.ExecutableForm module={recorded.campaignDraftPreview} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getByTestId('prelaunch-checks')).toBeTruthy());
    // Pacing is red in this recording: a note is what opens the send button.
    fireEvent.change(screen.getByTestId('prelaunch-exception-note'), {
      target: { value: 'The month runs over on purpose: Black Friday.' },
    });
    const send = screen.getByTestId('executable-confirm') as HTMLButtonElement;
    await waitFor(() => expect(send.disabled).toBe(false));
    fireEvent.click(send);
    await waitFor(() => expect(sent.some((call) => call.path === PROPOSE)).toBe(true));
    expect(
      (
        sent.find((call) => call.path === PROPOSE)?.body.prelaunch as {
          exception?: { note: string };
        }
      ).exception?.note,
    ).toBe('The month runs over on purpose: Black Friday.');
    await waitFor(() => expect(screen.getByTestId('executable-sent')).toBeTruthy());
    // The Action came back with no carried note (a stub): nothing is claimed to be in the inbox.
    expect(screen.queryByTestId('executable-sent-note')).toBeNull();
  });

  it('shows the decision diff read from pending recommendations', () => {
    render(
      <Providers locale="en">
        <Executable.ExecutableForm module={recorded.decisionPreview} />
      </Providers>,
    );
    const panel = screen.getByTestId('executable-preview-panel');
    const status = formData(recorded.decisionPreview).preview?.diff.find(
      (row) => row.from === 'pending',
    );
    expect(status).toBeTruthy();
    expect(within(panel).getByText('pending')).toBeTruthy();
  });

  it('shows the receipt and previews its undo, then sends the undo to the inbox', async () => {
    answers[PREVIEW] = recorded.guardrailUndoPreview;
    bodies[PROPOSE] = { action: { ...proposedAction, status: 'proposed' } };
    render(
      <Providers locale="en">
        <Executable.ExecutableForm module={recorded.guardrailReceipt} />
      </Providers>,
    );
    const receipt = screen.getByTestId('executable-receipt');
    expect(
      within(receipt).getByText(formData(recorded.guardrailReceipt).receipt?.summary ?? ''),
    ).toBeTruthy();
    fireEvent.click(within(receipt).getByTestId('executable-undo'));
    await waitFor(() => expect(screen.getByTestId('executable-preview-panel')).toBeTruthy());
    expect(sent[0]?.body.values).toEqual({ $undo: 'true' });
    const undoRow = formData(recorded.guardrailUndoPreview).preview?.diff[0];
    expect(undoRow?.to).toBeTruthy();
    // A guardrail is internal: no pre-launch review, sending is open at once.
    expect(screen.queryByTestId('prelaunch-checklist')).toBeNull();
    fireEvent.click(screen.getByTestId('executable-confirm'));
    await waitFor(() => expect(sent.length).toBe(2));
    expect(sent[1]?.path).toBe(PROPOSE);
    expect(sent[1]?.body.moduleId).toBe(recorded.guardrailUndoPreview.id);
  });

  // «Aplicado» only after a confirming re-read (QE-03): a form that writes to the platform says
  // «Enviado · sin confirmar» until the Backend read the new value back.
  const platformReceipt = (verified: boolean | undefined): LiveModule => {
    const module = recorded.guardrailReceipt;
    const data = module.envelope.data as { receipt: Record<string, unknown> };
    return {
      ...module,
      envelope: {
        ...module.envelope,
        data: {
          ...data,
          writesPlatform: true,
          receipt: { ...data.receipt, ...(verified === undefined ? {} : { verified }) },
        },
      },
    } as LiveModule;
  };

  it('a platform write read back says «Aplicado»; one only sent says «Enviado · sin confirmar»', () => {
    const { unmount } = render(
      <Providers locale="es">
        <Executable.ExecutableForm module={platformReceipt(true)} />
      </Providers>,
    );
    const read = screen.getByTestId('executable-receipt');
    expect(within(read).getByRole('heading').textContent).toBe('Hecho');
    expect(read.textContent).toContain('Aplicado ');
    unmount();
    for (const verified of [false, undefined]) {
      const { unmount: drop } = render(
        <Providers locale="es">
          <Executable.ExecutableForm module={platformReceipt(verified)} />
        </Providers>,
      );
      const receipt = screen.getByTestId('executable-receipt');
      expect(within(receipt).getByRole('heading').textContent).toBe('Enviado · sin confirmar');
      expect(receipt.textContent).not.toContain('Aplicado');
      expect(receipt.textContent).toContain('Enviado ');
      // The way back stays: an unconfirmed change may still have landed.
      expect(within(receipt).getByTestId('executable-undo')).toBeTruthy();
      drop();
    }
  });

  it('asks to preview again once a value changes after the preview', async () => {
    render(
      <Providers locale="en">
        <Executable.ExecutableForm module={recorded.portfolioPreview} />
      </Providers>,
    );
    fireEvent.click(screen.getByText('Edit'));
    const budget = within(fieldInput('daily_total')).getByRole('textbox') as HTMLInputElement;
    fireEvent.change(budget, { target: { value: '3100' } });
    expect(screen.queryByTestId('executable-confirm')).toBeNull();
    expect(screen.getByTestId('executable-preview').textContent).toContain('Preview again');
  });
});
