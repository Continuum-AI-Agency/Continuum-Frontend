// cmdk needs `window.SyntaxError` (it constructs one while parsing its own value keys) and
// happy-dom does not put it on `window`. Same shim as command.filter.test.tsx.
(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

import { afterEach, describe, expect, it, mock } from 'bun:test';
import type { ElementRecord } from '@continuum/contracts';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import type { TechniqueItem } from '@/lib/ai-studio/techniques';
import { AddPalette, type AddPaletteProps, type AddPaletteTemplate } from './AddPalette';
import { ADD_NODE_GROUPS, type AddNodeRow } from './addNodeCatalog';

afterEach(cleanup);

// happy-dom renders ~70 cmdk rows plus a Base UI positioner; the first render in a run pays
// the module warmup, and this machine runs several suites at once.
const RENDER_TIMEOUT_MS = 30_000;

const ELEMENT = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Aria',
  category: 'model',
} as ElementRecord;

const TECHNIQUE: TechniqueItem = {
  id: 'tq-1',
  name: 'Palette smash-up',
  kind: 'generation',
  tier: 'brand',
  inputPorts: [{ id: 'in-1', nodeRef: 'gen', handleId: 'ref-image', dataType: 'image' }],
  outputPorts: [{ id: 'out-1', nodeRef: 'gen', handleId: 'image', dataType: 'image' }],
  nodeCount: 2,
  edgeCount: 1,
  workflow: {
    id: 'tq-1',
    brandProfileId: 'brand-1',
    name: 'Palette smash-up',
    nodes: [],
    edges: [],
    source: 'brand',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
};

const TEMPLATES: AddPaletteTemplate[] = [{ kind: 'technique', technique: TECHNIQUE }];

const FIRST_ROW = ADD_NODE_GROUPS[0].rows[0];

function renderPalette(overrides: Partial<AddPaletteProps> = {}) {
  const props = {
    anchor: { x: 200, y: 160 },
    onClose: mock(() => {}),
    brandProfileId: 'brand-1',
    onAddNode: mock((_row: AddNodeRow) => {}),
    elements: { items: [ELEMENT], isLoading: false },
    onPlaceElement: mock((_element: ElementRecord) => {}),
    onManageElements: mock(() => {}),
    templates: { items: TEMPLATES, isLoading: false },
    onApplyTemplate: mock((_item: AddPaletteTemplate, _options: { collapsed: boolean }) => {}),
    onPlaceAsset: mock(() => {}),
    onPlaceUnsplash: mock(() => {}),
    onPlaceInstagram: mock(() => {}),
    ...overrides,
  };
  render(<AddPalette {...props} />);
  return props;
}

const input = () => screen.getByTestId('add-palette-input') as HTMLInputElement;
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const enter = () => fireEvent.keyDown(input(), { key: 'Enter' });
const highlighted = () => document.querySelector('[cmdk-item][data-selected="true"]');

describe('AddPalette — open', () => {
  it(
    'filters to tool operations and restores the full catalog',
    () => {
      renderPalette();
      const tools = screen.getByRole('button', { name: 'Tools' });
      fireEvent.click(tools);
      expect(input().placeholder).toBe('Search actions…');
      const results = Array.from(document.querySelectorAll('[data-node-type]'));
      expect(results.length).toBeGreaterThan(0);
      for (const group of document.querySelectorAll('[cmdk-group]'))
        expect(group.querySelector('[cmdk-item]')).toBeTruthy();
      expect(results.every((row) => row.hasAttribute('data-action-id'))).toBe(true);
      fireEvent.click(tools);
      expect(document.querySelector('[data-node-type="nanoGen"]')).toBeTruthy();
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'opens on the search box with the first node row highlighted and every section offered',
    () => {
      renderPalette();

      expect(document.activeElement).toBe(input());
      expect(highlighted()?.getAttribute('data-node-type')).toBe(FIRST_ROW.type);
      const chips = Array.from(document.querySelectorAll('[data-section]')).map((chip) =>
        chip.getAttribute('data-section'),
      );
      expect(chips).toEqual(['nodes', 'elements', 'templates', 'library', 'unsplash', 'instagram']);
      expect(screen.getByTestId('add-palette-elements').textContent).toContain('Aria');
      expect(screen.getByTestId('add-palette-templates').textContent).toContain('Palette smash-up');
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'adds a node in two keystrokes from Tab: Enter takes the highlighted row, then closes',
    () => {
      const props = renderPalette();

      enter();

      expect(props.onAddNode).toHaveBeenCalledTimes(1);
      expect(props.onAddNode.mock.calls[0][0]).toBe(FIRST_ROW);
      expect(props.onClose).toHaveBeenCalledTimes(1);
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'narrows to one section from its chip, and a second press widens back',
    () => {
      renderPalette();
      const nodesChip = document.querySelector('[data-section="nodes"]') as HTMLElement;

      fireEvent.click(nodesChip);
      expect(nodesChip.getAttribute('aria-pressed')).toBe('true');
      expect(screen.queryByTestId('add-palette-elements')).toBeNull();

      fireEvent.click(nodesChip);
      expect(screen.getByTestId('add-palette-elements')).toBeTruthy();
    },
    RENDER_TIMEOUT_MS,
  );
});

describe('AddPalette — search', () => {
  it(
    'prioritizes delivery tools over incidental subsequence matches',
    () => {
      const props = renderPalette();
      type('deliver');
      expect(document.querySelector('[data-node-type="paidPublisher"]')).toBeTruthy();
      expect(document.querySelector('[data-node-type="designRef"]')).toBeNull();
      enter();
      expect(props.onAddNode.mock.calls[0][0].type).toBe('export');
    },
    RENDER_TIMEOUT_MS,
  );
  it(
    'ranks an exact name first, so typing a node name and Enter adds that node (D-07)',
    () => {
      const props = renderPalette();

      type('export');
      expect(screen.getByTestId('add-palette-pinned').textContent).toContain('Export');
      enter();

      expect(props.onAddNode.mock.calls[0][0].type).toBe('export');
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'matches a half-remembered subsequence across nodes, elements and templates',
    () => {
      renderPalette();

      type('palsmsh');
      expect(document.querySelector('[data-template-id="tq-1"]')).not.toBeNull();
      expect(document.querySelector(`[data-element-id="${ELEMENT.id}"]`)).toBeNull();

      type('aria');
      expect(document.querySelector(`[data-element-id="${ELEMENT.id}"]`)).not.toBeNull();
      expect(document.querySelector('[data-template-id="tq-1"]')).toBeNull();
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'says so when nothing matches',
    () => {
      renderPalette();

      type('zzzzqqqq');

      expect(screen.getByText('Nothing matches that search.')).toBeTruthy();
    },
    RENDER_TIMEOUT_MS,
  );
});

describe('AddPalette — place', () => {
  it(
    'places an Element, and opens the Elements panel from Manage elements',
    () => {
      const props = renderPalette();

      fireEvent.click(document.querySelector(`[data-element-id="${ELEMENT.id}"]`) as HTMLElement);
      expect(props.onPlaceElement).toHaveBeenCalledWith(ELEMENT);

      cleanup();
      const again = renderPalette();
      fireEvent.click(screen.getByText('Manage elements…'));
      expect(again.onManageElements).toHaveBeenCalledTimes(1);
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'applies a technique expanded, or collapsed once the toggle is on',
    () => {
      const props = renderPalette();

      fireEvent.click(screen.getByTestId('add-palette-drop-collapsed'));
      fireEvent.click(document.querySelector('[data-template-id="tq-1"]') as HTMLElement);

      expect(props.onApplyTemplate.mock.calls[0]).toEqual([TEMPLATES[0], { collapsed: true }]);
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'keeps the op id on op rows for the palette bench, and refuses a coming-soon row',
    () => {
      const props = renderPalette();
      const opRows = document.querySelectorAll('[data-node-type="action"][data-action-id]');
      expect(opRows.length).toBeGreaterThan(0);

      const soon = document.querySelector('[data-coming-soon]');
      if (soon) {
        fireEvent.click(soon);
        expect(props.onAddNode).not.toHaveBeenCalled();
      }
    },
    RENDER_TIMEOUT_MS,
  );
});

describe('AddPalette — source nodes and pipelines', () => {
  const PIPELINE: AddPaletteTemplate = {
    kind: 'pipeline',
    workflow: {
      id: '11111111-1111-4111-8111-111111111111',
      brandProfileId: 'brand-1',
      name: 'Product hero',
      nodes: [{ id: 'brief', type: 'string', position: { x: 0, y: 0 }, data: {} }],
      edges: [],
      metadata: {
        pipeline: {
          version: 1,
          kind: 'generation',
          inputPorts: [{ id: 'brief', nodeRef: 'brief', origin: 'open' }],
          outputPorts: [],
        },
      },
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  };
  const CURATED: AddPaletteTemplate = {
    kind: 'curated',
    template: {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Lookbook from a brief',
      description: null,
      inputs: [{ id: 'brief', label: 'Brief', kind: 'text', required: true }],
      outputs: [
        { id: 'still', label: 'Still', kind: 'image', required: false },
        { id: 'reel', label: 'Reel', kind: 'video', required: false },
      ],
    },
  };

  it(
    'lists the two source nodes in Nodes and never offers an empty pipeline node',
    () => {
      renderPalette();

      expect(document.querySelector('[data-node-type="unsplashSearch"]')?.textContent).toContain(
        'Unsplash Search',
      );
      expect(document.querySelector('[data-node-type="instagramPull"]')?.textContent).toContain(
        'Instagram Pull',
      );
      expect(document.querySelector('[data-node-type="pipeline"]')).toBeNull();
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'hands a brand pipeline template to onApplyTemplate, showing its port counts',
    () => {
      const props = renderPalette({ templates: { items: [PIPELINE], isLoading: false } });
      const row = document.querySelector(
        `[data-template-id="${templateIdOf(PIPELINE)}"]`,
      ) as HTMLElement;

      expect(row.getAttribute('data-template-kind')).toBe('pipeline');
      expect(row.textContent).toContain('1 in · 0 out');
      fireEvent.click(row);

      expect(props.onApplyTemplate.mock.calls[0]).toEqual([PIPELINE, { collapsed: false }]);
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'renders curated pipelines as their own rows and picks them the same way',
    () => {
      const props = renderPalette({ templates: { items: [CURATED], isLoading: false } });
      const row = document.querySelector(
        `[data-template-id="${templateIdOf(CURATED)}"]`,
      ) as HTMLElement;

      expect(row.getAttribute('data-template-kind')).toBe('curated');
      expect(row.textContent).toContain('Lookbook from a brief');
      expect(row.textContent).toContain('Curated pipeline');
      expect(row.textContent).toContain('1 in · 2 out');
      fireEvent.click(row);

      expect(props.onApplyTemplate.mock.calls[0][0]).toBe(CURATED);
    },
    RENDER_TIMEOUT_MS,
  );
});

const templateIdOf = (item: AddPaletteTemplate) =>
  item.kind === 'curated'
    ? item.template.id
    : item.kind === 'technique'
      ? item.technique.id
      : item.workflow.id;

describe('AddPalette — wire drop', () => {
  // Stands in for the connection validator: a wire from a text output fits generators.
  const acceptsText = (row: AddNodeRow) => row.type === 'nanoGen' || row.type === 'videoGen';

  it(
    'leads with the nodes that connect, so Enter wires the first one in',
    () => {
      const props = renderPalette({ wire: { compatibleOnly: false, accepts: acceptsText } });

      const connects = screen.getByTestId('add-palette-connects');
      const types = Array.from(connects.querySelectorAll('[data-node-type]')).map((row) =>
        row.getAttribute('data-node-type'),
      );
      expect(types.length).toBeGreaterThan(0);
      expect(types.every((nodeType) => nodeType === 'nanoGen' || nodeType === 'videoGen')).toBe(
        true,
      );
      // The rest of the catalog is still offered below, and only nodes are: a wire never
      // wants an Element or a template.
      expect(document.querySelector('[data-node-type="note"]')).not.toBeNull();
      expect(screen.queryByTestId('add-palette-elements')).toBeNull();
      expect(screen.getByTestId('add-palette-wire-hint').textContent).toContain('Alt');

      enter();
      expect(acceptsText(props.onAddNode.mock.calls[0][0])).toBe(true);
    },
    RENDER_TIMEOUT_MS,
  );

  it(
    'with Alt held, offers only the nodes that connect',
    () => {
      renderPalette({ wire: { compatibleOnly: true, accepts: acceptsText } });

      const offered = Array.from(document.querySelectorAll('[data-node-type]')).map((row) =>
        row.getAttribute('data-node-type'),
      );
      expect(offered.length).toBeGreaterThan(0);
      expect(new Set(offered)).toEqual(new Set(['nanoGen', 'videoGen']));
      expect(screen.getByTestId('add-palette-wire-hint').textContent).toBe(
        'Only nodes that connect to the wire.',
      );

      type('note');
      expect(document.querySelector('[data-node-type="note"]')).toBeNull();
    },
    RENDER_TIMEOUT_MS,
  );
});
