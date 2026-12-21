import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  type NodeProps,
  type NodeTypes,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Viewport,
} from '@xyflow/react';
import { Profiler } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { PortHandle } from '../nodes/PortHandle';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import {
  activateVersionPatch,
  CARD_ZOOM,
  nodeRunCredits,
  nodeShellStatus,
  nodeThumbnail,
  outputVersionsOf,
  withNodeShell,
} from './NodeShell';

// happy-dom never measures a node, so React Flow keeps every node `visibility: hidden`,
// and a hidden element has no computed accessible name: controls are found by label.

// The body a shell frames: a prompt input and an image output, like a generator.
function Body({ data }: NodeProps) {
  return (
    <div data-testid="node-body" style={{ width: 300, height: 200 }}>
      {String((data as { label?: string }).label ?? '')}
      <PortHandle type="target" position={Position.Left} id="prompt" />
      <PortHandle type="source" position={Position.Right} id="image" />
    </div>
  );
}

const renders = new Map<string, number>();
const ShelledBody = withNodeShell(Body);
const Counted = (props: NodeProps) => (
  <Profiler id={props.id} onRender={() => renders.set(props.id, (renders.get(props.id) ?? 0) + 1)}>
    <ShelledBody {...props} />
  </Profiler>
);
const nodeTypes: NodeTypes = {
  nanoGen: Counted,
  omniGen: Counted,
  plannerDraft: Counted,
  organicPublish: Counted,
};

const shellNode = (
  id: string,
  data: Record<string, unknown> = {},
  index = 0,
  type = 'nanoGen',
): StudioNode =>
  ({
    id,
    type,
    position: { x: (index % 10) * 400, y: Math.floor(index / 10) * 300 },
    data: { label: id, ...data },
  }) as unknown as StudioNode;

function Canvas({ viewport }: { viewport: Viewport }) {
  const nodes = useStudioStore((state) => state.nodes);
  const edges = useStudioStore((state) => state.edges);
  return (
    <div style={{ width: 1200, height: 800 }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        viewport={viewport}
        minZoom={0.05}
      />
    </div>
  );
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

async function mount(nodes: StudioNode[], zoom = 1) {
  useStudioStore.setState({ brandId: undefined, nodes, edges: [] });
  const view = render(
    <ReactFlowProvider>
      <Canvas viewport={{ x: 0, y: 0, zoom }} />
    </ReactFlowProvider>,
  );
  await settle();
  await settle();
  return {
    rezoom: async (next: number) => {
      view.rerender(
        <ReactFlowProvider>
          <Canvas viewport={{ x: 0, y: 0, zoom: next }} />
        </ReactFlowProvider>,
      );
      await settle();
    },
  };
}

beforeEach(() => {
  renders.clear();
  useStudioStore.setState({ brandId: undefined, nodes: [], edges: [] });
});

afterEach(cleanup);

describe('nodeShellStatus', () => {
  it('reads the five states from the runtime keys a run writes', () => {
    expect(nodeShellStatus({})).toBe('idle');
    expect(nodeShellStatus({ isExecuting: true, runPhase: 'queued' })).toBe('queued');
    expect(nodeShellStatus({ isExecuting: true, runPhase: 'running' })).toBe('running');
    expect(nodeShellStatus({ isExecuting: true })).toBe('running');
    expect(nodeShellStatus({ isComplete: true })).toBe('done');
    expect(nodeShellStatus({ isComplete: true, error: 'quota' })).toBe('error');
    expect(nodeShellStatus({ isExecuting: true, error: 'quota' })).toBe('error');
  });

  it('reads the cost of the last run only when the run reported one', () => {
    expect(nodeRunCredits({ runCost: { credits: 12, billed_usd: 0.12, generations: 1 } })).toBe(12);
    expect(nodeRunCredits({ runCost: null })).toBeNull();
    expect(nodeRunCredits({})).toBeNull();
  });
});

describe('output versions', () => {
  it("lists an Omni node's finished variations, the active one marked", () => {
    const data = {
      activeVariationId: 'v1',
      variations: [
        {
          id: 'v1',
          status: 'done',
          videoUrl: 'https://cdn/v1.mp4',
          storagePath: 'p/v1',
          bucket: 'b',
        },
        { id: 'v2', status: 'pending' },
        {
          id: 'v3',
          status: 'done',
          videoUrl: 'https://cdn/v3.mp4',
          storagePath: 'p/v3',
          bucket: 'b',
        },
      ],
    };
    const { versions, active } = outputVersionsOf('omniGen', data);
    expect(versions.map((version) => version.id)).toEqual(['v1', 'v3']);
    expect(active).toBe(0);
    expect(activateVersionPatch('omniGen', data, versions[1])).toMatchObject({
      activeVariationId: 'v3',
      generatedVideoUrl: 'https://cdn/v3.mp4',
      generatedVideoStoragePath: 'p/v3',
    });
  });

  it('lists the outputs a run filed into any other node, active by storage path', () => {
    const data = {
      generatedImageStoragePath: 'runs/a.png',
      outputVersions: [
        { kind: 'image', storagePath: 'runs/a.png', bucket: 'canvas', assetVersionId: 'av-a' },
        { kind: 'image', storagePath: 'runs/b.png', bucket: 'canvas', assetVersionId: 'av-b' },
        { kind: 'nonsense', storagePath: 'runs/c.png' },
      ],
    };
    const { versions, active } = outputVersionsOf('nanoGen', data);
    expect(versions.map((version) => version.id)).toEqual(['runs/a.png', 'runs/b.png']);
    expect(active).toBe(0);
    // Stepping clears the signed URL so it is minted for the new path, never left stale.
    expect(activateVersionPatch('nanoGen', data, versions[1])).toEqual({
      generatedImage: undefined,
      generatedImageUrl: undefined,
      generatedImageStoragePath: 'runs/b.png',
      generatedImageBucket: 'canvas',
      renderOutputAssetId: undefined,
      renderOutputAssetVersionId: 'av-b',
      assetId: undefined,
      assetVersionId: 'av-b',
    });
  });

  it('has nothing to step on a node with one output', () => {
    expect(outputVersionsOf('nanoGen', { generatedImageUrl: 'https://x' }).versions).toHaveLength(
      0,
    );
  });
});

describe('the shell around a node', () => {
  it('draws a status rail and names the status for screen readers', async () => {
    await mount([shellNode('gen', { isExecuting: true, runPhase: 'queued' })]);
    const rail = document.querySelector('[data-slot="node-status-rail"]');
    expect(rail?.getAttribute('data-status')).toBe('queued');
    expect(screen.getAllByText('Queued').length).toBeGreaterThan(0);
  });

  it("shows the last run's cost beside the status", async () => {
    await mount([
      shellNode('gen', {
        isComplete: true,
        runCost: { credits: 8, billed_usd: 0.08, generations: 1 },
      }),
    ]);
    expect(screen.getByText('8 cr')).toBeTruthy();
    expect(document.querySelector('[data-status="done"]')).toBeTruthy();
  });

  it('colours each handle by the type of its port and names it', async () => {
    await mount([shellNode('gen')]);
    const prompt = document.querySelector('[data-handleid="prompt"]');
    const image = document.querySelector('[data-handleid="image"]');
    expect(prompt?.getAttribute('data-port-type')).toBe('text');
    expect(image?.getAttribute('data-port-type')).toBe('image');
    expect(image?.getAttribute('aria-label')).toContain('output');
    expect(image?.getAttribute('data-port-label')).toBe('Image · Output');
    expect(prompt?.getAttribute('data-port-label')).toContain('Text · Input');
    expect(prompt?.getAttribute('aria-label')).toContain('0 of 1 connected');
    expect((image as HTMLElement).style.getPropertyValue('--edge-color')).toBe('var(--edge-image)');
  });

  it('steps output versions with the arrow keys, writing the chosen one as active', async () => {
    await mount([
      shellNode('gen', {
        generatedImageStoragePath: 'runs/b.png',
        generatedImageUrl: 'https://signed/b.png',
        outputVersions: [
          { kind: 'image', storagePath: 'runs/a.png', bucket: 'canvas' },
          { kind: 'image', storagePath: 'runs/b.png', bucket: 'canvas' },
        ],
      }),
    ]);
    expect(screen.getByText('2 of 2')).toBeTruthy();
    const strip = screen.getByLabelText('Output versions');

    await act(async () => {
      fireEvent.keyDown(strip, { key: 'ArrowLeft' });
    });
    await settle();

    const data = useStudioStore.getState().nodes[0].data as Record<string, unknown>;
    expect(data.generatedImageStoragePath).toBe('runs/a.png');
    expect(data.generatedImageUrl).toBeUndefined();
    expect(screen.getByText('1 of 2')).toBeTruthy();
  });

  it('opens a compare view with a wipe, and Escape closes it', async () => {
    await mount([
      shellNode(
        'omni',
        {
          activeVariationId: 'v2',
          variations: [
            { id: 'v1', status: 'done', videoUrl: 'https://cdn/v1.mp4' },
            { id: 'v2', status: 'done', videoUrl: 'https://cdn/v2.mp4' },
          ],
        },
        0,
        'omniGen',
      ),
    ]);
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Compare versions'));
    });
    const compareRegion = () => document.querySelector('section[aria-label="Compare versions"]');
    const compare = compareRegion() as HTMLElement;
    expect(compare).toBeTruthy();
    const wipe = screen.getByLabelText('Wipe between versions');
    expect(compare.querySelector('video[src="https://cdn/v1.mp4"]')).toBeTruthy();
    expect(compare.querySelector('video[src="https://cdn/v2.mp4"]')).toBeTruthy();

    await act(async () => {
      fireEvent.change(wipe, { target: { value: '20' } });
    });
    expect((compare.querySelectorAll('.absolute.inset-0')[1] as HTMLElement).style.clipPath).toBe(
      'inset(0 80% 0 0)',
    );

    await act(async () => {
      fireEvent.keyDown(wipe, { key: 'Escape' });
    });
    expect(compareRegion()).toBeNull();
  });
});

describe('zoomed out, a node is a card', () => {
  const generated = shellNode('gen', {
    label: 'Hero shot',
    generatedImageUrl: 'https://signed/hero.png',
    isExecuting: true,
  });

  it(`draws the title, thumbnail and status and no body below zoom ${CARD_ZOOM}`, async () => {
    await mount([generated], CARD_ZOOM / 2);
    expect(screen.queryByTestId('node-body')).toBeNull();
    const card = screen.getByTestId('node-card');
    expect(card.style.width).toBe('240px');
    expect(card.style.height).toBe('160px');
    expect(card.getAttribute('data-status')).toBe('running');
    expect(card.querySelector('.node-shell-card-title')?.textContent).toBe('Hero shot');
    expect(card.querySelector('[data-slot="node-preview"]')?.textContent).toBe('');
    expect(card.querySelector('[data-handleid="prompt"]')).toBeTruthy();
    expect(card.querySelector('img')?.getAttribute('src')).toBe('https://signed/hero.png');
    // Its ports stay where edges can reach them.
    expect(card.querySelectorAll('.react-flow__handle').length).toBeGreaterThan(0);
  });

  it('names the Planner draft required for publishing on both ends of the wire', async () => {
    await mount(
      [shellNode('d', {}, 0, 'plannerDraft'), shellNode('p', {}, 1, 'organicPublish')],
      CARD_ZOOM / 2,
    );
    expect(
      document.querySelector('[data-handleid="draft"]')?.getAttribute('data-port-label'),
    ).toContain('Planner draft · Output');
    expect(
      document.querySelector('[data-handleid="draft-in"]')?.getAttribute('data-port-label'),
    ).toContain('Planner draft · Input');
  });

  it('swaps back to the body when zoomed in', async () => {
    const { rezoom } = await mount([generated], CARD_ZOOM / 2);
    await rezoom(1);
    expect(screen.queryByTestId('node-card')).toBeNull();
    expect(screen.getByTestId('node-body')).toBeTruthy();
  });

  it('prefers the output over a reference and never shows a blob', () => {
    expect(nodeThumbnail({ generatedImageUrl: 'https://out', image: 'https://ref' })).toBe(
      'https://out',
    );
    expect(nodeThumbnail({ image: 'blob:https://x' })).toBeUndefined();
    expect(
      nodeThumbnail({ sourceUrl: 'https://video', posterUrl: 'https://poster' }, 'video'),
    ).toBe('https://poster');
    expect(nodeThumbnail({ sourceUrl: 'https://video' }, 'video')).toBeUndefined();
  });
});

describe('render isolation through the shell', () => {
  const many = () => Array.from({ length: 40 }, (_, index) => shellNode(`n${index}`, {}, index));

  it('a drag frame re-renders only the dragged node', async () => {
    await mount(many());
    const before = new Map(renders);
    await act(async () => {
      useStudioStore
        .getState()
        .onNodesChange([
          { type: 'position', id: 'n7', position: { x: 5, y: 9_000 }, dragging: true },
        ]);
    });
    await settle();
    const rerendered = [...renders.keys()].filter(
      (id) => (renders.get(id) ?? 0) > (before.get(id) ?? 0),
    );
    expect(rerendered).toEqual(['n7']);
  });

  it.each([
    1,
    CARD_ZOOM * 0.8,
  ])('zooming within the same detail level at %f re-renders no node', async (zoom) => {
    const { rezoom } = await mount(many(), zoom);
    const before = new Map(renders);
    await rezoom(zoom * 0.8);
    const rerendered = [...renders.keys()].filter(
      (id) => (renders.get(id) ?? 0) > (before.get(id) ?? 0),
    );
    expect(rerendered).toEqual([]);
  });
});

describe('pipeline port marks', () => {
  const marked = shellNode('gen', {
    pipelinePorts: [
      { direction: 'input', id: 'brief', label: 'Brief', kind: 'text', handleId: 'prompt' },
      { direction: 'input', id: 'persona', label: 'Persona', kind: 'element' },
      { direction: 'output', id: 'still', label: 'Still' },
    ],
  });
  const badge = (selector: string) => document.querySelector(selector) as HTMLElement | null;

  it('shows an input at its handle, a handle-less one on the header, the output on its side', async () => {
    await mount([marked]);

    const atHandle = badge('[data-handleid="prompt"] .pipeline-port-badge');
    expect(atHandle?.textContent).toBe('Brief');
    expect(atHandle?.dataset.kind).toBe('text');

    const header = badge(
      '[data-slot="pipeline-port-marks"][data-side="header"] .pipeline-port-badge',
    );
    expect(header?.textContent).toBe('Persona');
    expect(header?.dataset.kind).toBe('element');

    const output = badge(
      '[data-slot="pipeline-port-marks"][data-side="output"] .pipeline-port-badge',
    );
    expect(output?.textContent).toBe('Still');
    expect(output?.dataset.kind).toBe('image');
  });

  it('keeps every mark on the zoomed-out card', async () => {
    await mount([marked], 0.3);

    expect(screen.getByTestId('node-card')).toBeTruthy();
    const inputs = document.querySelectorAll(
      '[data-slot="pipeline-port-marks"][data-side="input"] .pipeline-port-badge',
    );
    expect([...inputs].map((entry) => entry.textContent)).toEqual(['Brief', 'Persona']);
    expect(
      badge('[data-slot="pipeline-port-marks"][data-side="output"] .pipeline-port-badge')
        ?.textContent,
    ).toBe('Still');
  });

  it('draws nothing for a node with no marks', async () => {
    await mount([shellNode('plain')]);
    expect(document.querySelector('.pipeline-port-badge')).toBeNull();
  });
});
