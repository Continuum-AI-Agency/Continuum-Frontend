import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type React from 'react';

const show = mock(() => {});
mock.module('@/components/ui/ToastProvider', () => ({
  TOAST_VARIANTS: ['success', 'info', 'warning', 'error'] as const,
  ToastProvider: ({ children }: { children: React.ReactNode }) => children,
  ToastError: class ToastError extends Error {},
  coerceToastOptions: (_error: unknown, fallback: unknown) => fallback,
  useToastContext: () => ({ show }),
  useToast: () => ({ show }),
  throwToastError: (options: { title: string }) => {
    throw new Error(options.title);
  },
}));

const checkPipeline = mock(async (_candidate: unknown): Promise<unknown> => ({}));
const publishPipeline = mock(async (_candidate: unknown) => ({}));
const draftPipelineGuide = mock(async () => ({
  description: 'Makes one launch still from a brief.',
  agent_guide: {
    version: 1 as const,
    use_when: ['A launch needs one still.'],
    avoid_when: [],
    input_guidance: [],
    invocation_notes: [],
  },
}));
mock.module('@/lib/ai-studio/pipelines', () => ({
  checkPipeline,
  draftPipelineGuide,
  publishPipeline,
}));

import type { PipelineCapabilityV2, PipelineCheckResponse } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { useStudioStore } from '../../stores/useStudioStore';
import { PublishPipelinePanel } from './PublishPipelinePanel';
import { closePublishPanel, openPublishPanel } from './publishPanelStore';

const BRAND = '868a01f9-101b-4e0e-8392-6358a127ad97';
const SLOW = { timeout: 3_000 };

type StoreNode = ReturnType<typeof useStudioStore.getState>['nodes'][number];
const PROMPT = {
  id: 'prompt',
  type: 'text',
  position: { x: 0, y: 0 },
  data: { label: 'Brief' },
} as StoreNode;
const BRIEF_MARK = {
  direction: 'input',
  id: 'brief',
  label: 'Brief',
  kind: 'text',
  handleId: 'prompt',
} as const;
const STILL_MARK = { direction: 'output', id: 'still', label: 'Still' } as const;
const GEN = {
  id: 'gen',
  type: 'nanoGen',
  position: { x: 200, y: 0 },
  data: { label: 'Hero still', pipelinePorts: [BRIEF_MARK, STILL_MARK] },
} as StoreNode;

const marksOf = (id: string) =>
  (
    useStudioStore.getState().nodes.find((node) => node.id === id)?.data as {
      pipelinePorts?: Array<{ direction: string; id: string; label: string }>;
    }
  ).pipelinePorts;

type Candidate = {
  nodes: Array<{ id: string }>;
  pipeline: {
    inputPorts: Array<{ id: string; nodeRef: string; handleId?: string }>;
    outputPorts: Array<{ id: string; nodeRef: string }>;
  };
};
const lastCandidate = () => checkPipeline.mock.calls.at(-1)?.[0] as Candidate;

const capability = {
  contract_version: 2,
  pipeline_id: '33333333-3333-4333-8333-333333333333',
  identity: {
    family_id: '11111111-1111-4111-8111-111111111111',
    revision: 1,
    contract_hash: 'a'.repeat(64),
  },
  name: 'Launch still',
  source: 'brand',
  inputs: [
    {
      input_id: 'in-1',
      kind: 'text',
      label: 'Creative brief',
      required: true,
      semantic_role: 'creative_brief',
      min_length: 1,
      max_length: 2000,
    },
  ],
  outputs: [{ output_id: 'out-1', kind: 'asset', label: 'Still', media: 'image', count: 1 }],
  execution_policy: {
    runtime: 'server',
    timeout_seconds: 300,
    max_attempts: 2,
    max_generations: 1,
  },
  cost_policy: {
    currency: 'USD',
    max_amount_minor: 40,
    approval: 'within_limit',
    on_exceed: 'refuse',
  },
  quality_policy: { minimum_score: 0, required_checks: [], on_failure: 'refuse' },
} as unknown as PipelineCapabilityV2;

const passing = (id: string) => ({ check_id: id, ok: true });

const blocked: PipelineCheckResponse = {
  publishable: false,
  blocked: 'Every output is produced: an output is never written.',
  checks: [
    passing('runnable'),
    passing('inputs_unwired'),
    passing('declares_output'),
    {
      check_id: 'outputs_produced',
      ok: false,
      reason: 'An output is never written.',
      node_ids: ['gen'],
    },
    passing('outputs_terminal'),
    passing('acyclic'),
    passing('batch_bounded'),
  ] as PipelineCheckResponse['checks'],
  capability,
};

const publishable: PipelineCheckResponse = {
  publishable: true,
  checks: blocked.checks.map((entry) => ({ check_id: entry.check_id, ok: true })),
  capability,
  quote: {
    currency: 'USD',
    runs: [
      {
        lines: [
          {
            node_id: 'gen',
            kind: 'image',
            model: 'nano-banana',
            quantity: 1,
            unit: 'image',
            amount_minor: 20,
          },
        ],
        expected_minor: 20,
        worst_case_minor: 40,
        attempts_max: 2,
      },
    ],
    expected_minor: 20,
    worst_case_minor: 40,
    unknown: [],
    assumptions: [],
    quoted_at: '2026-12-06T10:00:00.000Z',
    expires_at: '2026-12-06T10:05:00.000Z',
  },
};

const renderPanel = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PublishPipelinePanel brandProfileId={BRAND} roomId="room-1" />
    </QueryClientProvider>,
  );

const publishButton = () =>
  screen.getAllByRole('button', { name: 'Publish pipeline' }).at(-1) as HTMLButtonElement;

beforeEach(() => {
  checkPipeline.mockReset();
  publishPipeline.mockClear();
  draftPipelineGuide.mockClear();
  show.mockClear();
  useStudioStore.setState({
    brandId: BRAND,
    nodes: [PROMPT, GEN],
    edges: [{ id: 'prompt->gen', source: 'prompt', target: 'gen', targetHandle: 'prompt' }],
  });
  openPublishPanel(['gen']);
});

afterEach(() => {
  cleanup();
  closePublishPanel();
  useStudioStore.setState({ nodes: [], edges: [] });
});

describe('PublishPipelinePanel', () => {
  it('stays closed until opened', () => {
    closePublishPanel();
    renderPanel();
    expect(screen.queryByTestId('publish-pipeline-panel')).toBeNull();
  });

  it('runs the checks on the marked selection and names the node a failure points at', async () => {
    checkPipeline.mockResolvedValue(blocked);
    renderPanel();

    expect(await screen.findByText('6 of 7 passing', undefined, SLOW)).toBeDefined();
    const candidate = checkPipeline.mock.calls[0]?.[0] as {
      brand_profile_id: string;
      nodes: Array<{ id: string }>;
      pipeline: { inputPorts: Array<{ nodeRef: string }> };
    };
    expect(candidate.brand_profile_id).toBe(BRAND);
    expect(candidate.nodes.map((node) => node.id)).toEqual(['gen']);
    expect(candidate.pipeline.inputPorts.map((port) => port.nodeRef)).toContain('gen');

    const failed = document.querySelector('[data-check="outputs_produced"]') as HTMLElement;
    expect(failed.dataset.ok).toBe('false');
    expect(failed.textContent).toContain('An output is never written.');
    fireEvent.click(screen.getAllByRole('button', { name: 'Hero still' }).at(-1) as HTMLElement);
    await waitFor(() =>
      expect(useStudioStore.getState().nodes.find((node) => node.id === 'gen')?.selected).toBe(
        true,
      ),
    );

    expect(screen.getByText('Fix the failing checks to publish.')).toBeDefined();
    expect(publishButton().disabled).toBe(true);
  });

  it('seeds its ports from the marks on the canvas', async () => {
    checkPipeline.mockResolvedValue(blocked);
    renderPanel();
    await screen.findByText('6 of 7 passing', undefined, SLOW);

    expect(lastCandidate().pipeline.inputPorts).toEqual([
      expect.objectContaining({ id: 'brief', nodeRef: 'gen', handleId: 'prompt' }),
    ]);
    expect(lastCandidate().pipeline.outputPorts).toEqual([
      expect.objectContaining({ id: 'still', nodeRef: 'gen' }),
    ]);
    expect((screen.getByLabelText('Name of port brief') as HTMLInputElement).value).toBe('Brief');
  });

  it('never publishes an inferred port silently: it is offered, and accepting it marks the node', async () => {
    checkPipeline.mockResolvedValue(blocked);
    useStudioStore.setState({ nodes: [PROMPT, { ...GEN, data: { label: 'Hero still' } }] });
    renderPanel();
    await screen.findByText('6 of 7 passing', undefined, SLOW);

    expect(lastCandidate().pipeline.inputPorts).toEqual([]);
    expect(lastCandidate().pipeline.outputPorts).toEqual([]);
    expect(screen.getByText('A pipeline needs at least one declared port.')).toBeDefined();

    fireEvent.click(
      screen.getAllByRole('button', { name: /^Mark Image as a port/ })[0] as HTMLElement,
    );
    expect(marksOf('gen')).toEqual([{ direction: 'output', id: 'image', label: 'Image' }]);
    await waitFor(
      () => expect(lastCandidate().pipeline.outputPorts.map((port) => port.id)).toEqual(['image']),
      SLOW,
    );
  });

  it('unmarks and relabels through the store, so the save and an MCP reader see it', async () => {
    checkPipeline.mockResolvedValue(blocked);
    renderPanel();
    await screen.findByText('6 of 7 passing', undefined, SLOW);

    const name = screen.getByLabelText('Name of port brief');
    fireEvent.change(name, { target: { value: 'Creative brief' } });
    fireEvent.blur(name);
    expect(marksOf('gen')?.find((mark) => mark.id === 'brief')?.label).toBe('Creative brief');

    fireEvent.click(screen.getByRole('button', { name: 'Unmark Still' }));
    expect(marksOf('gen')?.map((mark) => mark.id)).toEqual(['brief']);
    await waitFor(() => expect(lastCandidate().pipeline.outputPorts).toEqual([]), SLOW);
  });

  it('lists what is wrong with the marks by name and will not publish them', async () => {
    checkPipeline.mockResolvedValue(publishable);
    const twin = {
      ...GEN,
      id: 'gen-2',
      data: { label: 'Second still', pipelinePorts: [STILL_MARK] },
    } as StoreNode;
    useStudioStore.setState({ nodes: [PROMPT, GEN, twin] });
    openPublishPanel(['gen', 'gen-2']);
    renderPanel();

    expect(
      await screen.findByText(/Output "Still" \(still\) is marked on both "gen" and "gen-2"/),
    ).toBeDefined();
    await screen.findByText('7 of 7 passing', undefined, SLOW);
    expect(screen.getByText('Fix the port marks to publish.')).toBeDefined();
    expect(publishButton().disabled).toBe(true);
  });

  it('shows the per-run price and the app form once every check passes, then publishes', async () => {
    checkPipeline.mockResolvedValue(publishable);
    renderPanel();

    expect(await screen.findByText('7 of 7 passing', undefined, SLOW)).toBeDefined();
    // The expected total and the one node's line, in the house money spelling («$0.20 USD»).
    expect(screen.getAllByText('$0.20 USD')).toHaveLength(2);
    expect(screen.getByText('$0.40 USD')).toBeDefined();
    expect(screen.getByLabelText(/Creative brief/)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Run pipeline' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Launch still' } });
    fireEvent.click(screen.getByRole('button', { name: 'Draft guide' }));
    await screen.findByDisplayValue('A launch needs one still.');
    await waitFor(() => expect(publishButton().disabled).toBe(false), SLOW);
    fireEvent.click(publishButton());

    await waitFor(() => expect(publishPipeline).toHaveBeenCalledTimes(1));
    const payload = publishPipeline.mock.calls[0]?.[0] as {
      name: string;
      description: string;
      agent_guide: { use_when: string[] };
      source_room_id: string;
    };
    expect(payload.name).toBe('Launch still');
    expect(payload.description).toBe('Makes one launch still from a brief.');
    expect(payload.agent_guide.use_when).toEqual(['A launch needs one still.']);
    expect(payload.source_room_id).toBe('room-1');
    await waitFor(() => expect(screen.queryByTestId('publish-pipeline-panel')).toBeNull());
  });

  it('says why the checks could not run rather than guessing', async () => {
    checkPipeline.mockRejectedValue(new Error('Access denied to brand'));
    renderPanel();

    expect(await screen.findByText('Access denied to brand', undefined, SLOW)).toBeDefined();
    expect(publishButton().disabled).toBe(true);
    expect(publishPipeline).not.toHaveBeenCalled();
  });
});
