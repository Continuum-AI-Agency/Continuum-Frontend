import { afterEach, describe, expect, it, mock } from 'bun:test';
import type { CreativeProposal } from '@continuum/contracts';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { englishMessages } from '@/i18n/__tests__/render';
import { useCalendarStore } from '@/lib/organic/store';
import { CreativeProposalCard } from './CreativeProposalCard';
import packet from './creativeProposal.messages.json';
import { PAST, proposalFixture, quoteFixture } from './proposalFixture';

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

function renderCard(proposal: CreativeProposal = proposalFixture(), busy = false) {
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
    />
  );
  const view = render(element(proposal), { wrapper: Provider });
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

const VERSION = 'abcdef12-3456-4789-8abc-def012345678';
const readySlot = { status: 'ready', ref: 'hero', assetId: 'asset-1', versionId: VERSION };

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
    expect(dialog.textContent).toContain('ig-account-1');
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

  it('keeps the Canvas status without three empty counters for a room-only proposal', () => {
    const base = proposalFixture({ status: 'running', receipts: [{ status: 'saved' }] });
    const { container } = renderCard({ ...base, input: { ...base.input, placements: [] } });
    expect(steps(container)).toEqual([]);
    expect(container.querySelector('[data-field="status"]')?.textContent).toBe('Saved');
    expect(container.textContent).toContain('No calendar slots yet');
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
    expect(slot.querySelector('[data-field="slot-time"]')?.textContent).toBe(
      'Jan 5, 2027, 3:00 PM UTC',
    );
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

  it('asks before running, with the cost, and sends run only on confirm', () => {
    const { action, getByRole, queryByRole, onDecision } = renderCard();
    fireEvent.click(action('run'));
    const dialog = getByRole('alertdialog', { name: 'Run 2 nodes?' });
    expect(dialog.textContent?.match(/\$0\.40/g)).toHaveLength(1);
    expect(dialog.textContent?.match(/\$1\.20/g)).toHaveLength(1);
    expect(dialog.textContent).toContain('Quote valid until');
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
      expect(action('run').disabled).toBe(true);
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
      name: 'Caption for the Instagram post at Jan 5, 2027, 3:00 PM UTC',
    });
    fireEvent.change(caption, { target: { value: 'New caption' } });
    fireEvent.click(getByRole('button', { name: 'Discard edits' }));
    expect(
      (getByRole('textbox', { name: /Caption for the Instagram post/ }) as HTMLTextAreaElement)
        .value,
    ).toBe('Spring is here.');
    fireEvent.click(
      getByRole('button', { name: 'Remove the Instagram post at Jan 5, 2027, 3:00 PM UTC' }),
    );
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
    expect(slots.textContent).toContain('ig-account-1');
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
    expect(dialog.textContent).toContain('ig-account-1');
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

  it('fails closed without a price, or with an expired one', () => {
    const unpriced = renderCard(proposalFixture({ quote: null }));
    expect(unpriced.action('run').disabled).toBe(true);
    expect(unpriced.gate('run').textContent).toContain('Waiting for a price.');
    expect(unpriced.container.querySelector('[data-field="unquoted"]')).toBeTruthy();
    expect(unpriced.container.querySelector('[data-field="node-cost"]')).toBeNull();
    cleanup();
    const expired = renderCard(proposalFixture({ quote: quoteFixture({ expires_at: PAST }) }));
    expect(expired.action('run').disabled).toBe(true);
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
    expect(container.querySelector('[data-field="error"]')?.textContent).toBe(
      'The last step failed: Generation timed out',
    );
    expect(queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(action('run').disabled).toBe(true);
    expect(gate('run').textContent).toContain('This proposal is closed.');
  });
});

describe('creative proposal message packet', () => {
  const keys = (messages: Record<string, string>) => Object.keys(messages).sort();
  const argsOf = (message: string) =>
    [...message.matchAll(/\{(\w+)/g)].map((match) => match[1]).sort();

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
