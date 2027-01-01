import { afterEach, describe, expect, it, mock } from 'bun:test';
import {
  CREATIVE_STEP_FAILURE_TEXT,
  type CreativeProposal,
  creativeStepFailureSchema,
  creativeWorkspaceError,
  creativeWorkspaceReasonSchema,
  creativeWorkspaceRecoverySchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { englishMessages } from '@/i18n/__tests__/render';
import { liveProjectKeys } from '@/lib/live/projects';
import { type PublishAccount, publishAccountsKey } from '@/lib/organic/publishTargets';
import { useCalendarStore } from '@/lib/organic/store';
import organicEs from '../../../../messages/organic/es.json';
import organicPt from '../../../../messages/organic/pt-BR.json';
import {
  accountScopeStorageKey,
  resetAccountScopeStore,
  saveAccountScope,
} from '../hooks/useOrganicAccountScope';
import { CreativeProposalCard, WorkspaceNotice } from './CreativeProposalCard';
import packet from './creativeProposal.messages.json';
import { campaignFixture, PAST, proposalFixture, quoteFixture } from './proposalFixture';

// The proposal keys travel as a packet until the coordinator merges them into
// messages/studio/<locale>.json; the provider layers them over the shipped catalog, and the
// shipped catalog wins once a key exists there. Missing keys still throw, as in the shared helper.
function Provider({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="America/New_York"
      messages={{ ...englishMessages, studio: { ...packet.en, ...englishMessages.studio } }}
      onError={(error) => {
        throw error;
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}

const account = (id: string, handle: string, overrides: Partial<PublishAccount> = {}) =>
  ({
    id,
    platform: 'instagram',
    handle,
    displayName: handle.toUpperCase(),
    avatarUrl: null,
    needsReauth: false,
    isDefault: false,
    ...overrides,
  }) satisfies PublishAccount;

/** The Live project tab whose Canvas room the fixture's proposal is in. */
// The slot as the card writes it, on the browser's clock. The word between date and time is the
// runtime's ICU data, not the card's: «Jan 5, 2027, 3:00 PM UTC» with ICU 78, «Jan 5, 2027 at
// 3:00 PM UTC» with the ICU 74 Bun ships.
const SLOT_TIME = new Intl.DateTimeFormat('en', {
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
}).format(new Date('2027-01-05T15:00:00.000Z'));
const LIVE_TAB = '99999999-9999-4999-8999-999999999999';
const STUDIO = account('ig-account-1', 'studio');
const OTHER = account('ig-other', 'other');

/**
 * The brand's publish accounts and its "Post to" choice. By default the proposal's account is
 * the chosen destination, so gates read exactly as they did before destinations were checked.
 */
type DestinationSetup = { accounts?: PublishAccount[]; posting?: Record<string, string> | null };

function QueryWrapper({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function renderCard(
  proposal: CreativeProposal = proposalFixture(),
  busy = false,
  selectedTargets?: readonly { draftId: string; label: string }[],
  { accounts = [STUDIO, OTHER], posting = { instagram: STUDIO.id } }: DestinationSetup = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(publishAccountsKey('brand'), { accounts });
  queryClient.setQueryData(liveProjectKeys.list('brand'), {
    projects: [{ canvasId: LIVE_TAB, roomId: proposalFixture().roomId }],
  });
  window.localStorage.removeItem(accountScopeStorageKey('brand'));
  resetAccountScopeStore();
  if (posting) {
    saveAccountScope('brand', { platformAccountIds: {}, postingAccountIds: posting });
  }
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <Provider>{children}</Provider>
    </QueryClientProvider>
  );
  const onRevise = mock((_next: CreativeProposal['input']) => {});
  const onDecision = mock((_action: string) => {});
  const onFocus = mock((_ref: string) => {});
  const element = (next: CreativeProposal, nextBusy = busy) => (
    <CreativeProposalCard
      brandId="brand"
      proposal={next}
      busy={nextBusy}
      onRevise={onRevise}
      onDecision={onDecision}
      onFocus={onFocus}
      onPrepare={() => {}}
      selectedTargets={selectedTargets}
    />
  );
  const view = render(element(proposal), { wrapper: Wrapper });
  const gate = (key: string) => view.container.querySelector(`[data-gate="${key}"]`) as HTMLElement;
  const action = (name: string) =>
    view.container.querySelector(`[data-action="${name}"]`) as HTMLButtonElement;
  const rerender = (next: CreativeProposal, nextBusy = busy) =>
    view.rerender(element(next, nextBusy));
  return { ...view, gate, action, rerender, onRevise, onDecision, onFocus };
}

// Each progress step as `key:state:visible value`, in order.
function steps(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>('[data-step]')].map(
    (step) =>
      `${step.dataset.step}:${step.dataset.state}:${step.querySelector('[data-field="step-value"]')?.textContent}`,
  );
}

// The visible state word of each progress step, in order.
function stepStates(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>('[data-field="step-state"]')].map(
    (state) => state.textContent,
  );
}

const VERSION = 'abcdef12-3456-4789-8abc-def012345678';
const readySlot = { status: 'ready', ref: 'hero', assetId: 'asset-1', versionId: VERSION };

describe('CreativeProposalCard for campaign ads', () => {
  const request = {
    summary: 'One image for the January campaign',
    base: { media: 'image' as const, label: 'Winter hero', nodeId: 'node-winter' },
    variations: [
      { ref: 'hero', group: '1', changes: [{ kind: 'photo' as const, text: 'Spring light' }] },
    ],
    campaign: campaignFixture,
  };
  const input = { ...proposalFixture().input, placements: [], ...request };

  it('says where the ads go and opens the project in Live, with no Planner step', () => {
    for (const status of ['proposed', 'running'] as const) {
      const { container, getByRole, action } = renderCard(
        proposalFixture({
          status,
          input,
          receipts: status === 'running' ? [{ status: 'done', runId: 'run-1' }] : [],
        }),
      );
      const section = container.querySelector('[data-section="campaign"]');
      expect(section?.textContent).toContain('This proposal makes 2 ads');
      expect(section?.textContent).toContain('“January bookings”');
      const href = new URL(
        getByRole('link', { name: 'Open in Live' }).getAttribute('href') ?? '',
        'https://app.example',
      );
      expect(href.pathname).toEndWith('/dashboard');
      expect(href.searchParams.get('canvas')).toBe(LIVE_TAB);
      expect(href.searchParams.get('chat')).toBe('session-1');
      expect(container.textContent).not.toContain('No calendar slots yet');
      for (const name of ['place', 'schedule', 'publish']) {
        const button = action(name);
        expect(!button || button.disabled).toBe(true);
      }
      cleanup();
    }
  });

  it('a revision keeps the summary, base, variations and campaign it was sent', () => {
    const { getByRole, getByLabelText, onRevise } = renderCard(proposalFixture({ input }));
    fireEvent.change(getByLabelText('Proposal title'), { target: { value: 'A new title' } });
    fireEvent.click(getByRole('button', { name: 'Save revision' }));
    expect(onRevise.mock.calls[0]?.[0]).toEqual({ ...input, title: 'A new title' });
  });
});

describe('CreativeProposalCard progress', () => {
  it('previews only the exact output version before placement', () => {
    const assetId = 'aa111111-1111-4111-8111-111111111111';
    const proposal = proposalFixture({
      status: 'running',
      receipts: [
        { status: 'done', runId: 'run-1' },
        { ...readySlot, assetId },
      ],
    });
    const { container, rerender } = renderCard(proposal);
    expect(container.querySelector('[data-media-key]')?.getAttribute('data-media-key')).toBe(
      'library:' + assetId + '@' + VERSION,
    );
    rerender({
      ...proposal,
      receipts: [
        { status: 'done', runId: 'run-1' },
        { ...readySlot, assetId, versionId: undefined },
      ],
    });
    expect(container.querySelector('[data-media-key]')).toBeNull();
  });
  it('brings one pinned preview and the complete post into the active decision', () => {
    const assetId = 'aa111111-1111-4111-8111-111111111111';
    const { action, getByRole, container } = renderCard(
      proposalFixture({
        status: 'placed',
        receipts: [
          { status: 'done', runId: 'run-1' },
          { ...readySlot, assetId, status: 'placed', revision: 'v1', draftId: 'draft-1' },
        ],
      }),
    );
    fireEvent.click(action('schedule'));
    const dialog = getByRole('alertdialog');
    expect(dialog.querySelector('[data-media-key]')?.getAttribute('data-media-key')).toBe(
      'library:' + assetId + '@' + VERSION,
    );
    expect(container.querySelectorAll('[data-slot-index]')).toHaveLength(1);
    expect(container.querySelector('[data-section="gates"]')?.hasAttribute('hidden')).toBe(true);
    expect(dialog.textContent).toContain('Spring is here.');
    expect(dialog.textContent).toContain('@studio');
    expect(dialog.textContent).not.toContain('ig-account-1');
    expect(dialog.textContent).toContain('UTC');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(document.activeElement === action('schedule')).toBe(true);
  });

  it('shows effect values, ordered commands, and focuses existing edited nodes', () => {
    const proposal = proposalFixture();
    proposal.input = {
      title: 'Edit two nodes',
      nodes: [],
      connections: [],
      placements: [],
      edits: [
        { kind: 'edit', ref: 'soft', data: { config: { radiusPx: 18 } } },
        {
          kind: 'timeline',
          ref: 'cut',
          operations: [{ op: 'trim_clip', clipRef: 'c1', durationSec: 3 }],
        },
      ],
    };
    proposal.editReview = [
      {
        ref: 'soft',
        label: 'Blur',
        summary: 'config',
        effect: { actionId: 'image.blur', config: { radiusPx: 4 } },
      },
      { ref: 'cut', label: 'Video Editor', summary: '1 clip · 3s', fingerprint: 'private-pin' },
    ];
    const { container, onFocus } = renderCard(proposal);
    const root = within(container);
    expect(root.getByText('2 nodes')).toBeTruthy();
    expect(root.getByText('gaussian')).toBeTruthy();
    expect(root.getByText('Radius (px)')).toBeTruthy();
    expect(root.getByText('18')).toBeTruthy();
    expect(root.getByRole('button', { name: 'Operation settings' })).toBeTruthy();
    const steps = root.getByText('Trim clip').closest('details');
    expect(steps?.open).toBe(false);
    fireEvent.click(root.getByText('Steps (1)'));
    expect(steps?.open).toBe(true);
    expect(container.textContent).not.toContain('private-pin');
    fireEvent.click(root.getByRole('button', { name: 'Show soft on the canvas' }));
    expect(onFocus).toHaveBeenCalledWith('soft');
  });

  afterEach(() => cleanup());

  it('shows the Canvas generating while the reviewed run is queued', () => {
    const { container } = renderCard(
      proposalFixture({ status: 'running', receipts: [{ status: 'queued', runId: 'run-1' }] }),
    );
    expect(steps(container)).toEqual([
      'canvas:active:Generating',
      'outputs:waiting:0 of 1',
      'planner:waiting:0 of 1',
      'delivery:waiting:0 of 1',
    ]);
    const slot = container.querySelector('[data-slot-index="0"]') as HTMLElement;
    expect(slot.dataset.stage).toBe('waiting');
    expect(slot.querySelector('[data-field="slot-stage"]')?.textContent).toBe('Waiting for output');
    expect(slot.querySelector('[data-field="slot-version"]')).toBeNull();
    const canvas = container.querySelector('[data-step="canvas"]') as HTMLElement;
    expect(canvas.textContent).toContain('In progress');
  });

  it('shows the exact pinned version once the output is ready', () => {
    const { container } = renderCard(
      proposalFixture({
        status: 'running',
        receipts: [{ status: 'done', runId: 'run-1' }, readySlot],
      }),
    );
    expect(container.querySelector('[data-field="status"]')?.textContent).toBe('Generated');
    expect(steps(container)).toEqual([
      'canvas:done:Generated',
      'outputs:done:1 of 1',
      'planner:waiting:0 of 1',
      'delivery:waiting:0 of 1',
    ]);
    expect(container.querySelector('[data-field="slot-stage"]')?.textContent).toBe('Output ready');
    expect(container.querySelector('[data-field="slot-version"]')?.textContent).toBe(
      'Version abcdef12',
    );
  });

  it("never shows another slot's output when a receipt names a different ref", () => {
    const { container, action } = renderCard(
      proposalFixture({
        status: 'running',
        receipts: [{ status: 'done' }, { ...readySlot, ref: 'brief' }],
      }),
    );
    expect(container.querySelector('[data-field="slot-version"]')).toBeNull();
    expect(container.querySelector('[data-field="slot-stage"]')?.textContent).toBe(
      'Waiting for output',
    );
    expect(steps(container)[1]).toBe('outputs:active:0 of 1');
    expect(action('place').disabled).toBe(true);
  });

  it('counts Planner drafts slot by slot while placing', () => {
    const base = proposalFixture();
    const [first] = base.input.placements;
    if (!first) throw new Error('Missing first placement in fixture');
    const second = { ...first, platform: 'facebook' as const };
    const { container } = renderCard(
      proposalFixture({
        status: 'applying',
        input: { ...base.input, placements: [first, second] },
        receipts: [
          { status: 'done' },
          { ...readySlot, status: 'placed', draftId: 'draft-1', revision: 'rev-1' },
          readySlot,
        ],
      }),
    );
    expect(steps(container)).toEqual([
      'canvas:done:Generated',
      'outputs:done:2 of 2',
      'planner:active:1 of 2',
      'delivery:waiting:0 of 2',
    ]);
    const stages = [...container.querySelectorAll<HTMLElement>('[data-slot-index]')].map(
      (slot) => slot.dataset.stage,
    );
    expect(stages).toEqual(['placed', 'ready']);
  });

  it('shows each delivered slot as scheduled or published', () => {
    const base = proposalFixture();
    const [first] = base.input.placements;
    if (!first) throw new Error('Missing first placement in fixture');
    const second = { ...first, platform: 'facebook' as const };
    const placed = { ...readySlot, draftId: 'draft-1', revision: 'rev-1' };
    const { container } = renderCard(
      proposalFixture({
        status: 'delivered',
        input: { ...base.input, placements: [first, second] },
        receipts: [
          { status: 'done' },
          { ...placed, status: 'published' },
          { ...placed, status: 'scheduled' },
        ],
      }),
    );
    expect(steps(container)[3]).toBe('delivery:done:2 of 2');
    expect(
      [...container.querySelectorAll('[data-field="slot-stage"]')].map((chip) => chip.textContent),
    ).toEqual(['Published', 'Scheduled']);
  });

  it('marks the step where a failed proposal stopped', () => {
    const stoppedRun = renderCard(
      proposalFixture({ status: 'failed', receipts: [{ status: 'queued', runId: 'run-1' }] }),
    );
    expect(steps(stoppedRun.container)[0]).toBe('canvas:failed:Stopped');
    expect(
      (stoppedRun.container.querySelector('[data-step="canvas"]') as HTMLElement).textContent,
    ).toContain('Stopped here');
    cleanup();
    const stoppedPins = renderCard(
      proposalFixture({ status: 'failed', receipts: [{ status: 'done', runId: 'run-1' }] }),
    );
    expect(steps(stoppedPins.container).slice(0, 2)).toEqual([
      'canvas:done:Generated',
      'outputs:failed:0 of 1',
    ]);
  });

  it('shows a canvas-only run as its one Canvas step, without empty post counters', () => {
    const base = proposalFixture({ status: 'running', receipts: [{ status: 'saved' }] });
    const roomOnly = { ...base.input, placements: [] };
    const { container, rerender } = renderCard({ ...base, input: roomOnly });
    expect(steps(container)).toEqual(['canvas:done:Saved']);
    expect(stepStates(container)).toEqual(['Done']);
    expect(container.querySelector('[data-field="status"]')?.textContent).toBe('Saved');
    expect(container.textContent).toContain('No calendar slots yet');
    rerender({ ...base, input: roomOnly, receipts: [{ status: 'queued', runId: 'run-1' }] });
    expect(steps(container)).toEqual(['canvas:active:Generating']);
    expect(stepStates(container)).toEqual(['In progress']);
    rerender({
      ...base,
      status: 'failed',
      input: roomOnly,
      receipts: [{ status: 'queued', runId: 'run-1' }],
    });
    expect(steps(container)).toEqual(['canvas:failed:Stopped']);
    expect(stepStates(container)).toEqual(['Stopped here']);
  });

  it('names every step state in visible words, not color alone', () => {
    const { container } = renderCard(
      proposalFixture({ status: 'failed', receipts: [{ status: 'done', runId: 'run-1' }] }),
    );
    expect(stepStates(container)).toEqual(['Done', 'Stopped here', 'Not started', 'Not started']);
    for (const state of container.querySelectorAll('[data-field="step-state"]'))
      expect(state.className).not.toContain('sr-only');
  });

  it('shows no progress for a proposal rejected before anything ran', () => {
    const { container } = renderCard(proposalFixture({ status: 'rejected' }));
    expect(container.querySelector('[data-section="progress"]')).toBeNull();
  });
});

describe('CreativeProposalCard', () => {
  afterEach(() => cleanup());

  it('keeps the generation brief and price visible while the editing fields are folded', () => {
    const { container, action } = renderCard();
    const fields = container.querySelector(
      'details[data-section="node-review"]',
    ) as HTMLDetailsElement;
    expect(fields.open).toBe(false);
    expect(fields.querySelector('summary')?.textContent).toContain('A sunlit studio, linen shirt');
    expect(container.querySelector('[data-field="expected"]')?.closest('details')).toBeNull();
    fireEvent.click(fields.querySelector('summary')!);
    expect(fields.open).toBe(true);
    fireEvent.click(action('run'));
    expect(container.querySelector('[data-node="hero"]')?.closest('details')).toBeNull();
  });

  it('shows the canvas nodes, cost, calendar slot, outputs and three gates', () => {
    const { getByRole, container, gate } = renderCard();
    const card = getByRole('group', { name: 'Creative proposal Spring drop hero' });
    expect(card.dataset.slot).toBe('creative-proposal');
    expect(container.querySelector('[data-field="status"]')?.textContent).toBe('Proposed');
    expect(container.querySelector('[data-field="revision"]')?.textContent).toBe('Revision 2');

    const hero = container.querySelector('[data-node="hero"]') as HTMLElement;
    expect(hero.textContent).toContain('Image Generation');
    expect(hero.textContent).toContain('Model nano-banana-3');
    expect(hero.textContent).toContain('Takes brief (prompt)');
    expect(within(hero).getByText('$0.40')).toBeTruthy();
    const brief = container.querySelector('[data-node="brief"]') as HTMLElement;
    expect(brief.querySelector('[data-field="node-cost"]')?.textContent).toBe('No charge');

    expect(container.querySelector('[data-field="expected"]')?.textContent).toBe('Expected $0.40');
    expect(container.querySelector('[data-field="worst-case"]')?.textContent).toBe(
      'Up to $1.20 if every retry runs',
    );

    const slot = container.querySelector('[data-slot-index="0"]') as HTMLElement;
    expect(slot.textContent).toContain('Instagram');
    expect(SLOT_TIME).toMatch(/^Jan 5, 2027(,| at) 3:00 PM UTC$/);
    expect(slot.querySelector('[data-field="slot-time"]')?.textContent).toBe(SLOT_TIME);
    expect(slot.textContent).toContain('From hero');

    expect(slot.querySelector('[data-field="slot-stage"]')).toBeNull();
    expect(steps(container)).toEqual([]);

    expect(gate('run').dataset.state).toBe('open');
    expect(gate('place').dataset.state).toBe('locked');
    expect(gate('place').textContent).toContain('Run the canvas first.');
    expect(gate('deliver').textContent).toContain('Place on the calendar first.');
  });

  it('opens large recipes in one click, keeping the quote and every editable node accessible', () => {
    const p = proposalFixture();
    p.input.nodes.push(
      ...Array.from({ length: 12 }, (_, i) => ({
        type: 'text' as const,
        ref: 'step_' + i,
        data: { text: 'Draft' },
      })),
    );
    const { container, getByRole, action } = renderCard(p);
    const details = container.querySelector(
      'details[data-section="node-review"]',
    ) as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')?.textContent).toContain('14 nodes');
    expect(details.querySelector('[data-section="cost"]')).toBeNull();
    fireEvent.click(details.querySelector('summary') as HTMLElement);
    expect(details.open).toBe(true);
    fireEvent.change(getByRole('textbox', { name: 'Prompt for step_11' }), {
      target: { value: 'A new edit' },
    });
    expect(action('run').disabled).toBe(true);
    expect(details.open).toBe(true);
    fireEvent.click(getByRole('button', { name: 'Discard edits' }));
    fireEvent.click(action('run'));
    expect(getByRole('alertdialog', { name: 'Run 14 nodes?' })).toBeTruthy();
    expect(container.querySelectorAll('[data-node]')).toHaveLength(14);
  });

  it('lets only Run be pressed on a proposed proposal', () => {
    const { action } = renderCard();
    expect(action('run').disabled).toBe(false);
    expect(action('place').disabled).toBe(true);
    expect(action('schedule').disabled).toBe(true);
    expect(action('publish').disabled).toBe(true);
  });

  it('offers only the missing node for review and keeps the saved batch read-only', () => {
    const { action, getByRole, queryByRole, getByText, onDecision } = renderCard(
      proposalFixture({
        retryRefs: ['hero'],
        receipts: [{ status: 'partial', runId: 'run-1' }],
      }),
    );
    expect(getByText(/Completed pieces are saved/)).toBeDefined();
    expect(queryByRole('textbox')).toBeNull();
    fireEvent.click(action('run'));
    const dialog = getByRole('alertdialog', { name: 'Run 1 node?' });
    expect(onDecision).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Run' }));
    expect(onDecision.mock.calls).toEqual([['run']]);
  });

  it('asks before running, with the cost, and sends run only on confirm', () => {
    const { action, getByRole, queryByRole, onDecision } = renderCard();
    fireEvent.click(action('run'));
    const dialog = getByRole('alertdialog', { name: 'Run 2 nodes?' });
    expect(dialog.textContent?.match(/\$0\.40/g)).toHaveLength(1);
    expect(dialog.textContent?.match(/\$1\.20/g)).toHaveLength(1);
    expect(dialog.textContent).toContain('Prices can change');
    expect(onDecision).not.toHaveBeenCalled();
    const confirm = within(dialog).getByRole('button', { name: 'Run' });
    expect(dialog.querySelector('dl')?.textContent).toContain('Expected cost$0.40');
    expect(dialog.querySelector('dl')?.textContent).toContain('Maximum with retries$1.20');
    expect(document.activeElement === within(dialog).getByRole('button', { name: 'Cancel' })).toBe(
      true,
    );
    fireEvent.click(confirm);
    expect(onDecision.mock.calls).toEqual([['run']]);
    expect(queryByRole('alertdialog')).toBeNull();
  });

  it('closes the confirmation on Cancel or Escape without deciding, focus back on the trigger', () => {
    const { action, getByRole, queryByRole, onDecision } = renderCard();
    fireEvent.click(action('run'));
    fireEvent.click(within(getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(action('run'));
    fireEvent.click(action('run'));
    fireEvent.keyDown(getByRole('alertdialog'), { key: 'Escape' });
    expect(queryByRole('alertdialog')).toBeNull();
    expect(onDecision).not.toHaveBeenCalled();
  });

  it('expires an open review at decision time even if its expiry timer has not fired', () => {
    const { action, getByRole, onDecision } = renderCard(
      proposalFixture({
        quote: quoteFixture({ expires_at: new Date(Date.now() + 60000).toISOString() }),
      }),
    );
    fireEvent.click(action('run'));
    const dialog = getByRole('alertdialog');
    const now = Date.now;
    Date.now = () => now() + 120000;
    try {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Run' }));
      expect(onDecision).not.toHaveBeenCalled();
      expect(getByRole('button', { name: 'Update price' })).toBeTruthy();
    } finally {
      Date.now = now;
    }
  });

  it('invalidates confirmation when a price changes and locks the revision after submitting', () => {
    const { action, getByRole, queryByRole, onDecision, rerender } = renderCard();
    fireEvent.click(action('run'));
    const revised = proposalFixture({ quote: quoteFixture({ worst_case_minor: 400 }) });
    rerender(revised);
    expect(queryByRole('alertdialog')).toBeNull();
    fireEvent.click(action('run'));
    const dialog = getByRole('alertdialog');
    expect(dialog.textContent).toContain('$4.00');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Run' }));
    expect(action('run').disabled).toBe(true);
    fireEvent.click(action('run'));
    expect(onDecision).toHaveBeenCalledTimes(1);
    rerender(revised, true);
    rerender(revised, false);
    expect(action('run').disabled).toBe(false);
    expect(queryByRole('alertdialog')).toBeNull();
  });

  it('does not offer a spend decision when an amount is unknown', () => {
    const { action } = renderCard(
      proposalFixture({
        quote: quoteFixture({ unknown: [{ node_id: 'node-brief', reason: 'No price row' }] }),
      }),
    );
    expect(action('run').disabled).toBe(true);
  });
  it('waits for pinned output versions before offering placement', () => {
    const { action } = renderCard(
      proposalFixture({ status: 'running', receipts: [{ status: 'queued' }] }),
    );
    expect(action('place').disabled).toBe(true);
  });

  it('edits a prompt locally, locks Run until saved, and sends the revised input', () => {
    const { getByRole, gate, action, onRevise, container } = renderCard();
    const prompt = getByRole('textbox', { name: 'Prompt for hero' });
    fireEvent.change(prompt, { target: { value: 'Golden hour, linen shirt' } });
    expect(container.textContent).toContain('Unsaved edits');
    expect(gate('run').textContent).toContain('Save or discard your edits first.');
    expect(action('run').disabled).toBe(true);
    fireEvent.click(getByRole('button', { name: 'Save revision' }));
    expect(onRevise).toHaveBeenCalledTimes(1);
    const next = onRevise.mock.calls[0]?.[0];
    expect(next?.nodes[1]?.data).toEqual({
      model: 'nano-banana-3',
      positivePrompt: 'Golden hour, linen shirt',
    });
    expect(next?.placements).toEqual(proposalFixture().input.placements);
  });

  it('edits and removes a tentative slot, and discards edits back to the proposal', () => {
    const { getByRole, onRevise, container } = renderCard();
    const caption = getByRole('textbox', {
      name: `Caption for the Instagram post at ${SLOT_TIME}`,
    });
    fireEvent.change(caption, { target: { value: 'New caption' } });
    fireEvent.click(getByRole('button', { name: 'Discard edits' }));
    expect(
      (getByRole('textbox', { name: /Caption for the Instagram post/ }) as HTMLTextAreaElement)
        .value,
    ).toBe('Spring is here.');
    fireEvent.click(getByRole('button', { name: `Remove the Instagram post at ${SLOT_TIME}` }));
    expect(container.textContent).toContain('No calendar slots yet.');
    fireEvent.click(getByRole('button', { name: 'Save revision' }));
    expect(onRevise.mock.calls[0]?.[0].placements).toEqual([]);
  });

  it('moves a slot time through the datetime field', () => {
    const { getByLabelText, getByRole, onRevise } = renderCard();
    const time = getByLabelText('Time for the Instagram post') as HTMLInputElement;
    const local = '2027-02-01T09:30';
    fireEvent.change(time, { target: { value: local } });
    fireEvent.click(getByRole('button', { name: 'Save revision' }));
    expect(onRevise.mock.calls[0]?.[0].placements[0]?.scheduledAt).toBe(
      new Date(local).toISOString(),
    );
  });

  it('refuses to save an invalid edit and says why', () => {
    const { getByRole, onRevise, container } = renderCard();
    fireEvent.change(getByRole('textbox', { name: /Caption for the Instagram post/ }), {
      target: { value: '   ' },
    });
    fireEvent.click(getByRole('button', { name: 'Save revision' }));
    expect(onRevise).not.toHaveBeenCalled();
    expect(container.querySelector('[data-field="invalid"]')?.getAttribute('role')).toBe('alert');
  });

  it('drops local edits when a new revision arrives', () => {
    const { getByRole, rerender, container } = renderCard();
    fireEvent.change(getByRole('textbox', { name: 'Prompt for hero' }), {
      target: { value: 'Local only' },
    });
    const next = proposalFixture({ revision: 3 });
    rerender({
      ...next,
      input: {
        ...next.input,
        nodes: next.input.nodes.map((node) =>
          node.ref === 'hero'
            ? { ...node, data: { ...node.data, positivePrompt: 'Server copy' } }
            : node,
        ),
      },
    });
    expect((getByRole('textbox', { name: 'Prompt for hero' }) as HTMLTextAreaElement).value).toBe(
      'Server copy',
    );
    expect(container.textContent).not.toContain('Unsaved edits');
  });

  it('shows prompts and slots read-only once running, and opens Place', () => {
    const { queryAllByRole, action, getByRole, onDecision, container } = renderCard(
      proposalFixture({
        status: 'running',
        receipts: [
          { status: 'done' },
          { ref: 'hero', status: 'ready', versionId: 'version', assetId: 'asset' },
        ],
      }),
    );
    expect(queryAllByRole('textbox')).toEqual([]);
    expect(container.querySelector('[data-node="hero"] [data-field="prompt"]')?.textContent).toBe(
      'A sunlit studio, linen shirt',
    );
    expect(action('run')).toBeNull();
    fireEvent.click(action('place'));
    const dialog = getByRole('alertdialog', { name: 'Place 1 post on the calendar?' });
    expect(dialog.textContent).toContain('Nothing is posted yet.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Place' }));
    expect(onDecision.mock.calls).toEqual([['place']]);
  });

  it('keeps Place locked while running with no slots', () => {
    const base = proposalFixture({ status: 'running' });
    const { action, gate } = renderCard({ ...base, input: { ...base.input, placements: [] } });
    expect(action('place').disabled).toBe(true);
    expect(gate('place').textContent).toContain('Add a calendar slot first.');
  });

  it('shows the placed asset version and confirms publish with every slot listed', () => {
    const versionId = 'abcdef12-3456-4789-8abc-def012345678';
    const { action, getByRole, container, onDecision } = renderCard(
      proposalFixture({
        status: 'placed',
        receipts: [
          { status: 'done', runId: 'run-1' },
          {
            status: 'placed',
            ref: 'hero',
            assetId: 'asset-1',
            versionId,
            draftId: 'draft-1',
            revision: 'rev-1',
          },
        ],
      }),
    );
    const history = container.querySelector(
      'details[data-section="history"]',
    ) as HTMLDetailsElement;
    expect(history.open).toBe(false);
    expect(history.querySelector('[data-section="nodes"]')).toBeTruthy();
    expect(history.querySelector('[data-section="cost"]')).toBeTruthy();
    expect(history.querySelector('[data-section="slots"]')).toBeNull();
    const version = container.querySelector('[data-field="slot-version"]') as HTMLElement;
    expect(version.textContent).toBe('Version abcdef12');
    expect(version.getAttribute('title')).toBe(versionId);
    expect(container.querySelector('[data-field="slot-stage"]')?.textContent).toBe('In Planner');
    expect(steps(container)).toEqual([
      'canvas:done:Generated',
      'outputs:done:1 of 1',
      'planner:done:1 of 1',
      'delivery:waiting:0 of 1',
    ]);
    expect(action('schedule').disabled).toBe(false);
    fireEvent.click(action('publish'));
    const dialog = getByRole('alertdialog', { name: 'Publish 1 post now?' });
    const slots = dialog.querySelector('[data-field="confirm-slots"]') as HTMLElement;
    expect(slots.textContent).toContain('Instagram');
    expect(slots.textContent).toContain('@studio');
    expect(slots.textContent).not.toContain('ig-account-1');
    expect(slots.textContent).toContain('Publish now');
    expect(slots.textContent).not.toContain('3:00 PM');
    expect(slots.textContent).toContain('Version abcdef12');
    expect(slots.textContent).toContain('Spring is here.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish now' }));
    expect(onDecision.mock.calls).toEqual([['publish']]);
  });

  it('confirms schedule separately from publish', () => {
    const { action, getByRole, onDecision } = renderCard(proposalFixture({ status: 'placed' }));
    fireEvent.click(action('schedule'));
    const dialog = getByRole('alertdialog', { name: 'Schedule 1 post?' });
    expect(dialog.textContent).toContain('UTC');
    expect(dialog.textContent).toContain('@studio');
    expect(dialog.textContent).not.toContain('ig-account-1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule' }));
    expect(onDecision.mock.calls).toEqual([['schedule']]);
  });

  it('confirms the stamped account when another profile is selected in Planner', () => {
    const previous = useCalendarStore.getState().accountContext;
    useCalendarStore.setState({
      accountContext: {
        brandId: 'brand',
        accountIds: { instagram: 'other' },
        accountOptions: {
          instagram: [
            { id: 'other', label: 'Other' },
            { id: 'ig-account-1', label: 'Studio', handle: 'studio' },
          ],
        },
      },
    });
    try {
      const { action, getByRole, unmount } = renderCard(proposalFixture({ status: 'placed' }));
      fireEvent.click(action('schedule'));
      const modal = getByRole('alertdialog');
      expect(modal.textContent).toContain('@studio');
      expect(modal.textContent).not.toContain('Other');
      unmount();
    } finally {
      useCalendarStore.setState({ accountContext: previous });
    }
  });
  it('asks before rejecting', () => {
    const { getByRole, onDecision } = renderCard();
    fireEvent.click(getByRole('button', { name: 'Reject' }));
    const dialog = getByRole('alertdialog', { name: 'Reject this proposal?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(onDecision.mock.calls).toEqual([['reject']]);
  });

  it('disables every action and edit while busy', () => {
    const { action, queryAllByRole, queryByRole, getByRole } = renderCard(proposalFixture(), true);
    expect(action('run').disabled).toBe(true);
    expect(queryAllByRole('textbox')).toEqual([]);
    expect(queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(
      (getByRole('button', { name: 'Show hero on the canvas' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(getByRole('group', { name: /^Creative proposal/ }).getAttribute('aria-busy')).toBe(
      'true',
    );
  });

  it('withdraws an open confirmation when the action stops being allowed', () => {
    const proposal = proposalFixture();
    const { action, queryByRole, rerender, onDecision } = renderCard(proposal);
    fireEvent.click(action('run'));
    rerender(proposal, true);
    expect(queryByRole('alertdialog')).toBeNull();
    rerender(proposal, false);
    expect(queryByRole('alertdialog')).toBeNull();
    expect(onDecision).not.toHaveBeenCalled();
  });

  it('shows one amount when retries cannot increase the cost', () => {
    const { container } = renderCard(
      proposalFixture({ quote: quoteFixture({ worst_case_minor: 40 }) }),
    );
    const cost = container.querySelector('[data-section="cost"]');
    expect(cost?.textContent?.match(/\$0\.40/g)).toHaveLength(1);
    expect(cost?.textContent).toContain('Your proposal stays saved.');
  });

  it('fails closed without a price, or with an expired one', () => {
    const unpriced = renderCard(proposalFixture({ quote: null }));
    expect(unpriced.action('run')).toBeNull();
    expect(unpriced.getByRole('button', { name: 'Update price' })).toBeTruthy();
    expect(unpriced.container.querySelector('[data-field="unquoted"]')).toBeTruthy();
    expect(unpriced.container.querySelector('[data-field="node-cost"]')).toBeNull();
    cleanup();
    const expired = renderCard(proposalFixture({ quote: quoteFixture({ expires_at: PAST }) }));
    expect(expired.action('run')).toBeNull();
    fireEvent.click(within(expired.container).getByRole('button', { name: 'Update price' }));
    expect(expired.onRevise.mock.calls).toEqual([[proposalFixture().input]]);
    expect(expired.onDecision).not.toHaveBeenCalled();
    expect(expired.container.querySelector('[data-field="expired"]')).toBeTruthy();
  });

  it('focuses a node on the canvas from a labelled button', () => {
    const { getByRole, onFocus } = renderCard();
    fireEvent.click(getByRole('button', { name: 'Show hero on the canvas' }));
    expect(onFocus.mock.calls).toEqual([['hero']]);
  });

  it('shows a failure and offers no decisions', () => {
    const { container, queryByRole, action, gate } = renderCard(
      proposalFixture({ status: 'failed', error: 'Generation timed out' }),
    );
    // An unrecognized stored sentence is never printed; it reads as a stopped step.
    const error = container.querySelector('[data-field="error"]');
    expect(error?.getAttribute('data-failure')).toBe('step_stopped');
    expect(error?.textContent).not.toContain('Generation timed out');
    expect(error?.textContent).toContain('This step stopped.');
    expect(queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(action('run').disabled).toBe(true);
    expect(gate('run').textContent).toContain('This proposal is closed.');
  });
});

describe('CreativeProposalCard destinations', () => {
  afterEach(cleanup);
  const placed = () => proposalFixture({ status: 'placed' });
  const twoSlots = () => {
    const base = proposalFixture();
    const slot = base.input.placements[0]!;
    return {
      ...base,
      input: {
        ...base.input,
        placements: [slot, { ...slot, scheduledAt: '2027-01-06T15:00:00.000Z' }],
      },
    };
  };

  it('names each network and account once, with how many posts go there', () => {
    const { container } = renderCard(twoSlots());
    const summary = container.querySelector('[data-field="slot-destinations"]');
    expect(summary?.textContent).toBe('Instagram @studio · 2 posts');
  });

  it('never retargets a slot when "Post to" changes: it says so and locks delivery', () => {
    const { container, action, gate } = renderCard(placed(), false, undefined, {
      posting: { instagram: OTHER.id },
    });
    expect(container.querySelector('[data-field="slot-account"]')?.textContent).toContain(
      '@studio',
    );
    expect(container.querySelector('[data-field="slot-issue"]')?.textContent).toContain(
      '“Post to” for Instagram is now @other',
    );
    expect(action('schedule').disabled).toBe(true);
    expect(action('publish').disabled).toBe(true);
    expect(gate('deliver').textContent).toContain('A destination changed');
  });

  it('locks placing until a destination is chosen when the network has several accounts', () => {
    const running = proposalFixture({
      status: 'running',
      receipts: [{ status: 'done' }, readySlot],
    });
    const { action, gate } = renderCard(running, false, undefined, { posting: null });
    expect(action('place').disabled).toBe(true);
    expect(gate('place').textContent).toContain('Several accounts on one network');
  });

  it('locks with one account but no choice, asking for "Post to"', () => {
    const { action, gate } = renderCard(placed(), false, undefined, {
      accounts: [STUDIO],
      posting: null,
    });
    expect(action('schedule').disabled).toBe(true);
    expect(gate('deliver').textContent).toContain('Choose an account in “Post to” first.');
  });

  it('locks a slot whose account needs reconnecting', () => {
    const expired = { ...STUDIO, needsReauth: true };
    const { action, gate, container } = renderCard(placed(), false, undefined, {
      accounts: [expired],
    });
    expect(action('schedule').disabled).toBe(true);
    expect(gate('deliver').textContent).toContain('Reconnect the account first.');
    expect(container.querySelector('[data-field="slot-issue"]')?.textContent).toContain(
      'Reconnect this Instagram account',
    );
  });

  it('shows a removed account by state, never by its id', () => {
    const { container, action } = renderCard(placed(), false, undefined, { accounts: [OTHER] });
    expect(container.textContent).not.toContain('ig-account-1');
    expect(container.querySelector('[data-field="slot-account"]')?.textContent).toContain(
      'no longer connected',
    );
    expect(action('schedule').disabled).toBe(true);
  });

  it('changes a slot account only on purpose, as a new revision to review', () => {
    const { getByRole, onRevise, onDecision } = renderCard(proposalFixture(), false, undefined, {
      posting: { instagram: OTHER.id },
    });
    fireEvent.click(getByRole('button', { name: 'Change' }));
    const group = getByRole('radiogroup', { name: 'Post this Instagram slot as' });
    const other = within(group).getByRole('radio', { name: /@other/ });
    fireEvent.pointerDown(other);
    fireEvent.click(other);
    fireEvent.click(getByRole('button', { name: 'Save revision' }));
    expect(onRevise).toHaveBeenCalledTimes(1);
    expect(onRevise.mock.calls[0]?.[0].placements[0]?.accountId).toBe(OTHER.id);
    expect(onDecision).not.toHaveBeenCalled();
  });
});

describe('CreativeProposalCard revision changes', () => {
  afterEach(() => cleanup());

  // Revision 1 as it was saved: one prompt, one Instagram post, a cheaper price.
  const earlier = (overrides: Partial<NonNullable<CreativeProposal['previous']>> = {}) => {
    const base = proposalFixture();
    return {
      revision: 1,
      baseRevision: base.baseRevision,
      input: base.input,
      quote: base.quote,
      ...overrides,
    };
  };

  it('restores the earlier proposal for editing without running it', () => {
    const previous = earlier();
    const { getByRole, onDecision, onRevise } = renderCard(
      proposalFixture({ previous, input: { ...previous.input, title: 'Changed' } }),
    );
    fireEvent.click(getByRole('button', { name: 'Restore revision 1 as a draft' }));
    expect(onDecision).not.toHaveBeenCalled();
    expect(onRevise).not.toHaveBeenCalled();
    fireEvent.click(getByRole('button', { name: 'Save revision' }));
    expect(onRevise).toHaveBeenCalledWith(previous.input);
  });

  it('names what a saved revision changed and shows each old and new value exactly', () => {
    const base = proposalFixture();
    const [slot] = base.input.placements;
    if (!slot) throw new Error('Missing placement in fixture');
    const proposal = proposalFixture({
      input: {
        ...base.input,
        nodes: base.input.nodes.map((node) =>
          node.ref === 'hero'
            ? { ...node, data: { ...node.data, positivePrompt: 'A sunlit studio, blue linen' } }
            : node,
        ),
        placements: [{ ...slot, caption: 'Spring is finally here.' }],
      },
      quote: quoteFixture({ expected_minor: 55, worst_case_minor: 165 }),
      previous: earlier(),
    });
    const { container } = renderCard(proposal);
    const changes = container.querySelector('[data-section="changes"]') as HTMLElement;
    expect(changes.querySelector('summary')?.textContent).toBe(
      'Changes since revision 1price, 1 node, and 1 post',
    );
    const values = (selector: string) =>
      [...changes.querySelectorAll<HTMLElement>(`${selector} [data-field="before-after"]`)].map(
        (pair) =>
          [
            pair.querySelector('p')?.textContent,
            pair.querySelector('[data-field="before"]')?.textContent,
            pair.querySelector('[data-field="after"]')?.textContent,
          ].join(' | '),
      );
    expect(values('[data-change="price"]')).toEqual([
      'Price | $0.40 expected, up to $1.20 | $0.55 expected, up to $1.65',
    ]);
    expect(values('[data-change="node"][data-ref="hero"]')).toEqual([
      'Prompt | A sunlit studio, linen shirt | A sunlit studio, blue linen',
    ]);
    expect(values('[data-change="slot"]')).toEqual([
      'Caption | Spring is here. | Spring is finally here.',
    ]);
    expect(changes.querySelector('[data-change="slot"] p')?.textContent).toContain(
      'Changed post: Instagram',
    );
  });

  it('lists added and removed nodes and posts, and a new Canvas base', () => {
    const base = proposalFixture();
    const [slot] = base.input.placements;
    if (!slot) throw new Error('Missing placement in fixture');
    const proposal = proposalFixture({
      baseRevision: 4,
      input: {
        ...base.input,
        nodes: [
          ...base.input.nodes,
          { ref: 'teaser', type: 'videoGen', data: { prompt: 'Linen in the wind' } },
        ],
        connections: [...base.input.connections, { from_ref: 'hero', to_ref: 'teaser' }],
        placements: [{ ...slot, ref: 'teaser', platform: 'facebook' }],
      },
      previous: earlier({ baseRevision: 3 }),
    });
    const { container } = renderCard(proposal);
    const changes = container.querySelector('[data-section="changes"]') as HTMLElement;
    const kinds = [...changes.querySelectorAll<HTMLElement>('[data-change]')].map((item) =>
      [item.dataset.change, item.dataset.kind ?? ''].join(':'),
    );
    expect(kinds).toEqual(['canvas:', 'node:added', 'slot:added', 'slot:removed']);
    expect(changes.querySelector('[data-change="node"] p')?.textContent).toBe(
      'Added teaser · Video Generation',
    );
    expect(changes.textContent).toContain('Rebuilt on a newer Canvas save.');
    expect(changes.textContent).toContain('Removed post: Instagram');
  });

  it('shows nothing when the earlier revision is not older, or nothing changed but the expiry', () => {
    const stale = renderCard(proposalFixture({ previous: earlier({ revision: 2 }) }));
    expect(stale.container.querySelector('[data-section="changes"]')).toBeNull();
    cleanup();
    const refreshed = renderCard(
      proposalFixture({
        previous: earlier({ quote: quoteFixture({ expires_at: PAST }) }),
      }),
    );
    expect(refreshed.container.querySelector('[data-section="changes"]')).toBeNull();
    expect(refreshed.container.querySelector('[data-field="cost-was"]')).toBeNull();
  });

  it('shows the earlier price beside the cost and again in the Run confirmation', () => {
    const { container, action, getByRole, onDecision } = renderCard(
      proposalFixture({
        quote: quoteFixture({ expected_minor: 55, worst_case_minor: 120 }),
        previous: earlier(),
      }),
    );
    expect(container.querySelector('[data-field="cost-was"]')?.textContent).toBe(
      'Revision 1: $0.40, up to $1.20',
    );
    fireEvent.click(action('run'));
    const dialog = getByRole('alertdialog', { name: 'Run 2 nodes?' });
    expect(dialog.querySelector('[data-field="confirm-price-changed"]')?.textContent).toBe(
      'The price changed since revision 1. Check it before running.',
    );
    expect(dialog.querySelector('[data-field="confirm-was-expected"]')?.textContent).toBe(
      'Was $0.40',
    );
    // The cap did not move, so it is not marked as changed.
    expect(dialog.querySelector('[data-field="confirm-was-limit"]')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Run' }));
    expect(onDecision.mock.calls).toEqual([['run']]);
  });

  it('keeps the Run confirmation plain when the price did not change', () => {
    const { action, getByRole } = renderCard(proposalFixture({ previous: earlier() }));
    fireEvent.click(action('run'));
    const dialog = getByRole('alertdialog');
    expect(dialog.querySelector('[data-field="confirm-price-changed"]')).toBeNull();
    expect(dialog.querySelector('[data-field="confirm-was-expected"]')).toBeNull();
  });
});

describe('creative proposal message packet', () => {
  const keys = (messages: Record<string, string>) => Object.keys(messages).sort();
  // An argument is `{name}` or `{name, type, …}`; a select or plural case body (`{Checking …}`)
  // starts with a word too, but is never followed straight by `}` or `,`.
  const argsOf = (message: string) =>
    [...new Set([...message.matchAll(/\{(\w+)\s*[,}]/g)].map((match) => match[1]))].sort();

  it('carries the same keys and arguments in every locale', () => {
    for (const locale of ['es', 'pt-BR'] as const) {
      expect(keys(packet[locale])).toEqual(keys(packet.en));
      for (const [key, message] of Object.entries(packet.en))
        expect([key, argsOf(packet[locale][key as keyof typeof packet.en])]).toEqual([
          key,
          argsOf(message),
        ]);
    }
  });

  it('does not collide with a different string already in the studio catalog', () => {
    const studio: Record<string, string> = englishMessages.studio;
    for (const [key, message] of Object.entries(packet.en))
      if (key in studio) expect([key, studio[key]]).toEqual([key, message]);
  });
});

describe('CreativeProposalCard existing Planner drafts', () => {
  afterEach(cleanup);
  const DRAFT = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';

  it('marks an update apart from a new post, locks its time and names a selected post left out', () => {
    const base = proposalFixture();
    const proposal = proposalFixture({
      input: {
        ...base.input,
        placements: [
          { ...base.input.placements[0]!, draftId: DRAFT, draftRevision: 'r1' },
          { ...base.input.placements[0]!, scheduledAt: '2027-01-06T15:00:00.000Z' },
        ],
      },
    });
    const { container, getByText } = renderCard(proposal, false, [
      { draftId: DRAFT, label: 'Instagram · Mon 4' },
      { draftId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', label: 'Facebook · Mon 4 · Apertura' },
    ]);
    const kinds = [...container.querySelectorAll<HTMLElement>('[data-field="slot-kind"]')].map(
      (node) => node.dataset.kind,
    );
    expect(kinds).toEqual(['update', 'new']);
    expect(getByText('1 existing draft updated, 1 new post')).toBeTruthy();
    expect(container.querySelectorAll('[data-field="slot-time-locked"]')).toHaveLength(1);
    expect(container.querySelectorAll('input[type="datetime-local"]')).toHaveLength(1);
    const missing = container.querySelector('[data-field="slot-missing"]');
    expect(missing?.textContent).toContain('1 selected post is not in this proposal');
    expect(missing?.textContent).toContain('Facebook · Mon 4 · Apertura');
    expect(missing?.textContent).not.toContain(DRAFT);
  });
});

describe('CreativeProposalCard review notes', () => {
  afterEach(cleanup);
  const base = proposalFixture();
  const slot = base.input.placements[0]!;
  const reviewed = proposalFixture({
    input: {
      ...base.input,
      nodes: [...base.input.nodes, { ref: 'martes', type: 'imageGeneration', data: {} }],
      placements: [
        { ...slot, caption: 'Primavera: 30% de descuento en lino.' },
        { ...slot, platform: 'facebook', caption: 'Primavera: 30% de descuento en lino.' },
        { ...slot, ref: 'martes', caption: 'Spring is here, again.' },
      ],
    },
    review: {
      notes: [
        { kind: 'unsourcedPromo', ref: 'hero', slots: [0, 1], text: '30% de descuento' },
        { kind: 'repeatedHook', ref: 'martes', slots: [2], other: 'hero', otherSlot: 0 },
      ],
      sourced: [],
    },
  });

  it('names each piece and what to change before spend, and runs with one confirmation', () => {
    const { container, action, getByRole, onDecision, onFocus } = renderCard(reviewed);
    const section = container.querySelector('[data-section="review"]') as HTMLElement;
    expect(within(section).getByRole('heading', { name: 'Check before spending' })).toBeTruthy();
    expect(section.textContent).toContain('2 things to check. You can still run');
    const items = [...section.querySelectorAll<HTMLElement>('[data-review]')];
    expect(items.map((item) => item.dataset.review)).toEqual(['unsourcedPromo', 'repeatedHook']);
    expect(items[0]?.textContent).toContain('Instagram, Facebook');
    expect(items[0]?.textContent).toContain(
      'the offer “30% de descuento” is not in the brief or the evidence. Confirm it before posting or remove it.',
    );
    expect(items[1]?.textContent).toMatch(/it opens almost like Instagram · .+\. Try a different/);
    fireEvent.click(within(items[1]!).getByRole('button', { name: 'Show martes on the canvas' }));
    expect(onFocus.mock.calls).toEqual([['martes']]);
    // The caption the agent wrote is shown as is; the review never rewrites it.
    expect(container.textContent).not.toContain('Spring is here.');

    expect(action('run').disabled).toBe(false);
    fireEvent.click(action('run'));
    const dialog = getByRole('alertdialog');
    expect(dialog.querySelector('[data-field="confirm-review"]')?.textContent).toBe(
      '2 review notes are still open. Running does not change them.',
    );
    expect(container.querySelector('[data-section="review"]')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Run' }));
    expect(onDecision.mock.calls).toEqual([['run']]);
  });

  it('shows nothing for a clean proposal or after the run starts', () => {
    const clean = renderCard();
    expect(clean.container.querySelector('[data-section="review"]')).toBeNull();
    cleanup();
    const running = renderCard({ ...reviewed, status: 'running' });
    expect(running.container.querySelector('[data-section="review"]')).toBeNull();
  });

  it('reads in light Spanish with the same arguments', () => {
    const view = render(
      <NextIntlClientProvider
        locale="es"
        timeZone="America/Bogota"
        messages={{
          ...englishMessages,
          studio: { ...packet.en, ...englishMessages.studio, ...packet.es },
        }}
        onError={(error) => {
          throw error;
        }}
      >
        <CreativeProposalCard
          brandId="brand"
          proposal={reviewed}
          busy={false}
          onRevise={() => {}}
          onDecision={() => {}}
          onFocus={() => {}}
        />
      </NextIntlClientProvider>,
      { wrapper: QueryWrapper },
    );
    const section = view.container.querySelector('[data-section="review"]') as HTMLElement;
    expect(section.textContent).toContain('Revisa antes de gastar');
    expect(section.textContent).toContain('2 puntos por revisar. Puedes ejecutar igual');
    expect(section.textContent).toContain(
      'la oferta «30% de descuento» no viene del brief ni de la evidencia.',
    );
    expect(section.textContent).toContain('Prueba otra primera frase.');
  });
});

describe('CreativeProposalCard failure and recovery', () => {
  afterEach(cleanup);
  it('localizes a recorded approval failure and warns against approving again', () => {
    const { container } = renderCard(
      proposalFixture({
        status: 'failed',
        error: CREATIVE_STEP_FAILURE_TEXT.approval_interrupted,
      }),
    );
    const error = container.querySelector('[data-field="error"]') as HTMLElement;
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toContain('The approval was interrupted.');
    expect(error.textContent).toContain('Check Canvas and Planner for finished work');
    expect(error.textContent).not.toContain('Approval interrupted.');
    expect(error.querySelector('[data-field="retry-unsafe"]')).not.toBeNull();
  });

  it('retries only the missing slots after an explicit confirmation', () => {
    const base = proposalFixture();
    const slot = base.input.placements[0]!;
    const { container, getByRole, onDecision } = renderCard(
      proposalFixture({
        status: 'running',
        input: { ...base.input, placements: [slot, { ...slot, caption: 'Second draft' }] },
        error: CREATIVE_STEP_FAILURE_TEXT.placement_partial,
        receipts: [
          { status: 'done' },
          { ...readySlot, status: 'placed', draftId: 'saved', revision: 'r1' },
          readySlot,
        ],
      }),
    );
    expect(steps(container)).toContain('planner:failed:1 of 2');
    fireEvent.click(getByRole('button', { name: 'Retry missing drafts' }));
    const dialog = getByRole('alertdialog', { name: 'Retry 1 missing draft?' });
    expect(onDecision).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry missing drafts' }));
    expect(onDecision.mock.calls).toEqual([['place']]);
  });

  it('names a partial placement while the saved drafts stay', () => {
    const { container } = renderCard(
      proposalFixture({
        status: 'running',
        error: CREATIVE_STEP_FAILURE_TEXT.placement_partial,
        receipts: [
          { status: 'done', runId: 'run-1' },
          { ...readySlot, draftId: 'draft-1', revision: 'r1', status: 'placed' },
        ],
      }),
    );
    const error = container.querySelector('[data-field="error"]') as HTMLElement;
    expect(error.getAttribute('data-failure')).toBe('placement_partial');
    expect(error.textContent).toContain('placing again adds only the missing ones');
    expect(error.querySelector('[data-field="retry-unsafe"]')).toBeNull();
  });
});

describe('WorkspaceNotice', () => {
  afterEach(cleanup);
  const notice = (locale: string, messages: Record<string, unknown>, node: ReactNode) =>
    render(
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={messages}
        onError={(error) => {
          throw error;
        }}
      >
        {node}
      </NextIntlClientProvider>,
    );

  it('says what failed, the safe next step, and that the latest was reloaded', () => {
    const onDismiss = mock(() => {});
    const onRestore = mock(() => {});
    const view = notice(
      'en',
      englishMessages,
      <WorkspaceNotice
        notice={{
          ...creativeWorkspaceError('proposal_changed'),
          reloaded: true,
          unsavedInput: proposalFixture().input,
        }}
        onDismiss={onDismiss}
        onRestore={onRestore}
      />,
    );
    const alert = view.getByRole('alert');
    expect(alert.dataset.reason).toBe('proposal_changed');
    expect(alert.textContent).toContain('The proposal changed since you opened it.');
    expect(alert.textContent).toContain('Review the latest version before continuing.');
    expect(alert.textContent).toContain('We loaded the latest saved version.');
    expect(alert.textContent).toContain('Your edits weren’t saved.');
    fireEvent.click(view.getByRole('button', { name: 'Restore my edits' }));
    fireEvent.click(view.getByRole('button', { name: 'Dismiss' }));
    expect(onRestore).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('reads in Spanish and Portuguese, including credits and an unconfirmed approval', () => {
    const es = notice(
      'es',
      { ...englishMessages, organic: organicEs },
      <WorkspaceNotice
        notice={{ ...creativeWorkspaceError('insufficient_credits'), reloaded: false }}
      />,
    );
    expect(es.getByRole('alert').textContent).toContain(
      'No hay créditos suficientes para ejecutar esta propuesta.',
    );
    expect(es.getByRole('alert').dataset.retrySafe).toBe('true');
    cleanup();
    const pt = notice(
      'pt-BR',
      { ...englishMessages, organic: organicPt },
      <WorkspaceNotice notice={{ ...creativeWorkspaceError('outcome_unknown'), reloaded: true }} />,
    );
    const alert = pt.getByRole('alert');
    expect(alert.textContent).toContain('Não conseguimos confirmar se esta etapa começou.');
    expect(alert.querySelector('[data-field="retry-unsafe"]')?.textContent).toContain(
      'Não aprove de novo',
    );
  });

  it('has a sentence for every reason, recovery and step in every locale', () => {
    for (const messages of [englishMessages.organic, organicEs, organicPt]) {
      const block = (
        messages as unknown as { creativeWorkspaceError: Record<string, Record<string, string>> }
      ).creativeWorkspaceError;
      for (const reason of creativeWorkspaceReasonSchema.options)
        expect(block.reason[reason]).toBeTruthy();
      for (const recovery of creativeWorkspaceRecoverySchema.options)
        expect(block.recovery[recovery]).toBeTruthy();
      for (const step of creativeStepFailureSchema.options) expect(block.step[step]).toBeTruthy();
    }
  });
});
