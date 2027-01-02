// The one action flow as a person sees it, on both surfaces: the inbox card and the executable form
// draw the same preview (before → after, the spend effect, whether it can be reverted), approving is
// an explicit click only someone allowed to decide gets, and a receipt offers Revert only when the
// platform allows it — and says plainly when it does not. Shape fixtures only: invented ids,
// names and figures.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type {
  ExecutableFormData,
  LiveActionsAccess,
  LiveInboxAction,
  LiveModule,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import type * as CopyModule from '../executable/copy';
import type * as ExecutableModule from '../executable/ExecutableForm';
import type * as CardModule from './ActionCard';
import type * as ReceiptModule from './ReceiptCard';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('@/lib/api/http', () => ({
  request: async ({ path }: { path: string }) => {
    throw new Error(`unexpected request ${path}`);
  },
}));
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: () => () => undefined,
}));

let Card: typeof CardModule;
let Receipt: typeof ReceiptModule;
let Executable: typeof ExecutableModule;
let Copy: typeof CopyModule;
beforeAll(async () => {
  Card = await import('./ActionCard');
  Receipt = await import('./ReceiptCard');
  Executable = await import('../executable/ExecutableForm');
  Copy = await import('../executable/copy');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ common: commonEn }} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const BRAND = '9a8b7c6d-1111-4222-8333-444455556666';
const PERSON = '9a8b7c6d-1111-4222-8333-000000000001';
const OPERATOR: LiveActionsAccess = { role: 'operator', canApprove: true, canApproveAdmin: false };
const VIEWER: LiveActionsAccess = { role: 'viewer', canApprove: false, canApproveAdmin: false };
const AT = '2026-12-13T10:00:00.000Z';

const budgetAction: LiveInboxAction = {
  id: '9a8b7c6d-1111-4222-8333-0000000000a1',
  brandId: BRAND,
  origin: 'chat',
  sourceRef: { id: 'module-1' },
  kind: 'budget',
  title: 'Daily budget 100 → 150',
  target: { platform: 'meta', level: 'campaign', id: 'c-1', name: 'Sample campaign' },
  before: [{ label: 'Daily budget', value: '100' }],
  after: [{ label: 'Daily budget', value: '150' }],
  projectedImpact: null,
  status: 'proposed',
  confirm: { tool: 'live_execute', action: 'confirm', token: 'tok', args: { moduleId: 'm-1' } },
  writesPlatform: true,
  requiresAdmin: false,
  adminReasons: [],
  sessionRef: null,
  proposedBy: { agent: 'jaina', userId: PERSON },
  decidedBy: null,
  decidedAt: null,
  note: null,
  error: null,
  receipt: null,
  revertOf: null,
  revertedBy: null,
  expiresAt: null,
  spendEffect: {
    label: 'Daily budget',
    before: 100,
    after: 150,
    delta: 50,
    currency: 'USD',
    cadence: 'per_day',
  },
  audit: [
    {
      step: 'proposed',
      actor: { agent: 'jaina', userId: PERSON },
      at: AT,
      what: 'paid_manage update · Daily budget 100 → 150',
      result: 'ok',
      detail: null,
    },
    {
      step: 'refused',
      actor: { agent: 'user', userId: PERSON },
      at: AT,
      what: 'paid_manage update · Daily budget 100 → 150',
      result: 'refused',
      detail: 'read_only',
    },
  ],
  createdAt: AT,
  updatedAt: AT,
  seq: 1,
};

const executed = (revertible: boolean): LiveInboxAction => ({
  ...budgetAction,
  status: 'executed',
  decidedBy: PERSON,
  decidedAt: AT,
  receipt: {
    before: budgetAction.before,
    after: budgetAction.after,
    executedAt: AT,
    summary: 'Daily budget set to 150',
    revertPayload: revertible
      ? { tool: 'live_execute', action: 'undo', args: { moduleId: 'm-1' }, label: 'Undo' }
      : null,
    ...(revertible ? {} : { revertUnavailableReason: 'The platform keeps no undo for this.' }),
    platformRef: 'op-1',
  },
});

function renderCard(action: LiveInboxAction, access: LiveActionsAccess) {
  const approved: Array<string | undefined> = [];
  render(
    <Providers>
      <Card.ActionCard
        action={action}
        access={access}
        selected={false}
        onSelect={() => undefined}
        onApprove={(note) => approved.push(note)}
        onReject={() => undefined}
        busy={null}
      />
    </Providers>,
  );
  return approved;
}

describe('the inbox card previews the change before anyone approves it', () => {
  it('shows before → after, the spend effect, the revert line and the trail', () => {
    renderCard(budgetAction, OPERATOR);
    const [row] = screen.getAllByTestId('inbox-diff-row');
    expect(row?.textContent).toContain('Daily budget');
    expect(within(row as HTMLElement).getByText('100')).toBeTruthy();
    expect(within(row as HTMLElement).getByText('150')).toBeTruthy();
    const spend = screen.getByTestId('action-spend').textContent ?? '';
    expect(spend).toContain('+');
    expect(spend).toContain('50');
    expect(spend).toContain('per day');
    expect(screen.getByTestId('action-revert').getAttribute('data-revert')).toBe('after_execution');
    expect(screen.getByTestId('action-approval-note')).toBeTruthy();
    const steps = screen.getAllByTestId('action-audit-entry');
    expect(steps.map((s) => s.getAttribute('data-step'))).toEqual(['proposed', 'refused']);
    expect(steps[1]?.textContent).toContain('read_only');
  });

  it('runs only on an explicit Approve click, which a viewer never gets', () => {
    const approved = renderCard(budgetAction, OPERATOR);
    expect(approved).toEqual([]);
    fireEvent.click(screen.getByTestId('inbox-action-approve'));
    expect(approved.length).toBe(1);
    cleanup();
    renderCard(budgetAction, VIEWER);
    expect(screen.queryByTestId('inbox-action-approve')).toBeNull();
  });
});

describe('the receipt offers Revert only when the platform allows it', () => {
  function renderReceipt(action: LiveInboxAction) {
    const reverts: string[] = [];
    render(
      <Providers>
        <Receipt.ReceiptCard
          action={action}
          access={OPERATOR}
          onRevert={() => reverts.push(action.id)}
          reverting={false}
        />
      </Providers>,
    );
    return reverts;
  }

  it('reverts on click when the platform keeps an undo', () => {
    const reverts = renderReceipt(executed(true));
    expect(screen.getByTestId('action-revert').getAttribute('data-revert')).toBe('available');
    fireEvent.click(screen.getByTestId('inbox-receipt-revert'));
    expect(reverts).toEqual([budgetAction.id]);
  });

  it('a change that only scheduled a draft is «Scheduled», not «Executed» (RR2)', () => {
    const base = executed(false);
    renderReceipt({
      ...base,
      receipt: base.receipt
        ? { ...base.receipt, verified: false, scheduledFor: '2027-01-08T19:00:00+00:00' }
        : undefined,
    });
    const card = screen.getByTestId('inbox-receipt');
    expect(card.getAttribute('data-status')).toBe('scheduled');
    expect(card.textContent).toContain('Scheduled');
    expect(card.textContent).not.toContain('Executed');
  });

  it('says it cannot be reverted, and why, when the platform keeps none', () => {
    renderReceipt(executed(false));
    expect(screen.queryByTestId('inbox-receipt-revert')).toBeNull();
    const line = screen.getByTestId('action-revert');
    expect(line.getAttribute('data-revert')).toBe('unavailable');
    expect(line.textContent).toContain('Cannot be reverted');
    expect(line.textContent).toContain('The platform keeps no undo for this.');
  });
});

describe('the executable form draws the same preview and receipt', () => {
  const data: ExecutableFormData = {
    tool: 'paid_manage',
    previewAction: 'update',
    confirmAction: 'update',
    writesPlatform: true,
    summary: 'Daily budget 100 → 150',
    fields: [
      {
        key: 'changes.daily_budget',
        label: 'Daily budget',
        kind: 'currency',
        value: '150',
        current: '100',
        currency: 'USD',
        required: false,
      },
    ],
    preview: {
      token: 'tok',
      diff: [{ label: 'Daily budget', from: '100', to: '150' }],
      requiresAdmin: false,
    },
  };
  const moduleOf = (envelopeData: ExecutableFormData) =>
    ({
      id: '9a8b7c6d-1111-4222-8333-0000000000b1',
      brandId: BRAND,
      type: 'paid-entity-budget',
      archetype: 'executable_form',
      envelope: { status: 'ready', source: { surface: 'mcp' }, data: envelopeData },
      seq: 1,
      updatedAt: AT,
    }) as unknown as LiveModule;

  function renderForm(envelopeData: ExecutableFormData) {
    const confirmed: unknown[] = [];
    render(
      <Providers>
        <Executable.ExecutableFormBody
          module={moduleOf(envelopeData)}
          data={envelopeData}
          copy={Copy.EXECUTABLE_COPY.en}
          onPreview={() => undefined}
          onConfirm={(review) => confirmed.push(review)}
          previewing={false}
          confirming={false}
          error={null}
          clearError={() => undefined}
        />
      </Providers>,
    );
    return confirmed;
  }

  it('previews before → after and the spend effect, and sends nothing until clicked', () => {
    const confirmed = renderForm(data);
    const panel = screen.getByTestId('executable-preview-panel');
    expect(within(panel).getAllByTestId('executable-diff-row').length).toBe(1);
    expect(within(panel).getByTestId('action-spend').textContent).toContain('per day');
    expect(within(panel).getByTestId('action-approval-note')).toBeTruthy();
    expect(confirmed).toEqual([]);
  });

  it('says plainly that a receipt cannot be undone when the platform keeps no undo', () => {
    const { preview: _spent, ...rest } = data;
    renderForm({ ...rest, receipt: { at: AT, summary: 'Done', undoable: false } });
    const receipt = screen.getByTestId('executable-receipt');
    expect(within(receipt).queryByTestId('executable-undo')).toBeNull();
    expect(within(receipt).getByTestId('action-revert').getAttribute('data-revert')).toBe(
      'unavailable',
    );
  });
});
