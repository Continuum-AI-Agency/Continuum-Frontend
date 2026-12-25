import { afterEach, describe, expect, mock, test } from 'bun:test';
import type {
  SaveTemplateLayerVariantRequest,
  TemplateEditableLayer,
  TemplateLayerInventoryResponse,
  TemplateLayerPreviewRequest,
  TemplateLineage,
} from '@continuum/contracts';
import type { TemplateVariablesResponse } from '@/lib/library/templateSources';

const layer = (over: Partial<TemplateEditableLayer>): TemplateEditableLayer => ({
  compId: 63,
  comp: 'Middle Text line',
  layerId: 1,
  name: 'Layer',
  kind: 'artwork',
  visible: true,
  visibilityReason: null,
  textReason: null,
  text: null,
  font: null,
  fontSize: null,
  slotKeys: [],
  visibilitySlotKeys: [],
  index: 0,
  position: [100, 200],
  rotation: 0,
  scale: [100, 100],
  opacity: 100,
  transformLocks: {},
  parentName: null,
  parentId: null,
  ...over,
});
const LAYERS = [
  layer({
    layerId: 114,
    name: 'MENOS',
    text: 'MENOS DE 2.5',
    kind: 'text',
    index: 0,
    fontSize: 50,
  }),
  layer({
    layerId: 71,
    name: 'Red Box',
    index: 1,
    transformLocks: { scale: 'Scale is set by an expression and must be edited in its source.' },
  }),
  layer({
    layerId: 70,
    name: 'White Box',
    index: 2,
    transformLocks: {
      position: 'Position is set by an expression and must be edited in its source.',
    },
  }),
  layer({ layerId: 9, compId: 412, comp: 'Card B', name: 'Card', index: 0 }),
];
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' +
  '<g data-layer-id="70"><polygon points="0,0 400,0 400,300 0,300"/></g>' +
  '<g data-layer-id="71"><polygon points="10,10 20,10 20,20 10,20"/></g>' +
  '<g data-layer-id="114"><text x="100" y="200">MENOS</text></g></svg>';
const GOLDEN: TemplateLineage = { role: 'golden', parent: null };
let inventory: TemplateLayerInventoryResponse;
const fresh = (
  over: Partial<TemplateLayerInventoryResponse> = {},
): TemplateLayerInventoryResponse => ({
  compId: 63,
  comps: [
    { id: 63, name: 'Middle Text line', orderReason: null },
    {
      id: 412,
      name: 'Card B',
      orderReason:
        'An expression finds layers by their position in this composition, so their order is fixed.',
    },
  ],
  layers: LAYERS,
  warnings: [],
  lineage: GOLDEN,
  designImport: false,
  ...over,
});
inventory = fresh();
let readInventory: () => Promise<TemplateLayerInventoryResponse> = async () => inventory;
const inventories = mock(() => readInventory());
const scenes = mock(async (_b: string, _a: string, _v: string, compId: number | null) => ({
  compId: compId ?? inventory.compId,
  svg: SVG,
  warnings: [],
}));
const compose = async (_assetId: string, request: TemplateLayerPreviewRequest) => {
  const { lineage: _l, designImport: _d, ...view } = inventory;
  return { ...view, compId: request.compId ?? inventory.compId, svg: SVG };
};
const previews = mock(compose);
const save = async (_assetId: string, request: SaveTemplateLayerVariantRequest) => ({
  assetId: request.saveTo === 'new_variant' ? '00000000-0000-4000-8000-0000000000c1' : 'a',
  versionId: '00000000-0000-4000-8000-0000000000v2'.replace('v', '0'),
  parseState: 'parsed',
  checksum: 'a'.repeat(64),
});
const saves = mock(save);
const variantList = mock(async () => ({
  lineage: GOLDEN,
  variants: [{ assetId: 'v1', name: 'Bigger labels' }],
}));
const fieldReads = mock(
  async (): Promise<TemplateVariablesResponse> => ({
    variables: [],
    edits: [],
    parseState: 'parsed',
  }),
);
const sources = { ...(await import('@/lib/library/templateSources')) };
mock.module('@/lib/library/templateSources', () => ({
  ...sources,
  fetchTemplateLayerInventory: inventories,
  fetchTemplateLayerScene: scenes,
  previewTemplateLayers: previews,
  saveTemplateLayerVariant: saves,
  fetchTemplateLayerVariants: variantList,
  fetchTemplateVariables: fieldReads,
  editableTemplateFonts: async () => [],
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { LayerDraftState } from './layerDraft';
import { applyLayerChange, stackOf, TemplateLayerEditor } from './TemplateLayerEditor';

const BRAND = '00000000-0000-4000-8000-000000000001';
const VERSION = '00000000-0000-4000-8000-000000000002';
const nextRevision = {
  assetId: 'a',
  versionId: '00000000-0000-4000-8000-000000000003',
  parseState: 'parsed' as const,
  checksum: 'b'.repeat(64),
};
afterEach(() => {
  cleanup();
  for (const spy of [inventories, scenes, previews, saves, variantList, fieldReads])
    spy.mockClear();
  saves.mockImplementation(save);
  inventory = fresh();
  readInventory = async () => inventory;
  previews.mockImplementation(compose);
});
const editor = (
  onOpenVariant = mock((_id: string) => {}),
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  onDraftChange?: (draft: LayerDraftState | null) => void,
  onSaved: () => Promise<void> = async () => {},
  versionId = VERSION,
) =>
  render(
    <QueryClientProvider client={client}>
      <TemplateLayerEditor
        brandId={BRAND}
        assetId="a"
        versionId={versionId}
        name="Card B"
        active
        onSaved={onSaved}
        onOpenVariant={onOpenVariant}
        onDraftChange={onDraftChange}
      />
    </QueryClientProvider>,
  );

describe('applyLayerChange', () => {
  test('a value equal to the file drops out, and a layer with nothing left is not edited', () => {
    const [text] = LAYERS;
    const moved = applyLayerChange({}, LAYERS, text!, { position: [120, 200], rotation: 0 });
    expect(moved).toEqual({ 114: { compId: 63, layerId: 114, position: [120, 200] } });
    expect(applyLayerChange(moved, LAYERS, text!, { position: [100, 200] })).toEqual({});
  });
  test('a shared Show field moves every layer it drives', () => {
    const shared = [
      layer({ layerId: 1, visibilitySlotKeys: ['show-logo'] }),
      layer({ layerId: 2, compId: 412, visibilitySlotKeys: ['show-logo'] }),
    ];
    expect(Object.keys(applyLayerChange({}, shared, shared[0]!, { visible: false }))).toEqual([
      '1',
      '2',
    ]);
  });
});

test('stackOf lists a comp front first', () => {
  expect(stackOf([...LAYERS].reverse(), 63)).toEqual([114, 71, 70]);
});

describe('TemplateLayerEditor', () => {
  test('undo and redo restore layer edits and report dirty state to the guard', async () => {
    let draft: LayerDraftState | null = null;
    editor(undefined, undefined, (next) => {
      draft = next;
    });
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    await waitFor(() => expect(draft?.dirty).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    await waitFor(() => expect(draft?.dirty).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Redo layer change' }));
    await waitFor(() => expect(draft?.dirty).toBe(true));
    expect((screen.getByLabelText('Position X') as HTMLInputElement).value).toBe('140');
    const nativeInput = screen.getByLabelText('Variant name');
    const nativeUndo = fireEvent.keyDown(nativeInput, { key: 'z', ctrlKey: true });
    expect(nativeUndo).toBe(true);
    expect(draft?.dirty).toBe(true);
  });

  test('separate transform edits and a re-order each have their own undo step', async () => {
    editor();
    const rotation = await screen.findByLabelText('Rotation');
    fireEvent.change(rotation, { target: { value: '20' } });
    fireEvent.blur(rotation);
    const list = screen.getByRole('list', { name: 'Layers' });
    fireEvent.click(within(list).getByRole('button', { name: 'Bring Red Box forward' }));
    await waitFor(() =>
      expect(within(list).getAllByRole('listitem')[0]?.textContent).toContain('Red Box'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    expect(within(list).getAllByRole('listitem')[0]?.textContent).toContain('MENOS');
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    expect((screen.getByLabelText('Rotation') as HTMLInputElement).value).not.toBe('20');
    fireEvent.click(screen.getByRole('button', { name: 'Redo layer change' }));
    expect((screen.getByLabelText('Rotation') as HTMLInputElement).value).toBe('20');
  });

  test('an external version refresh pins a dirty draft until undo or discard', async () => {
    let draft: LayerDraftState | null = null;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = editor(undefined, client, (next) => {
      draft = next;
    });
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    await waitFor(() => expect(draft?.dirty).toBe(true));
    const latestVersion = '00000000-0000-4000-8000-000000000009';
    view.rerender(
      <QueryClientProvider client={client}>
        <TemplateLayerEditor
          brandId={BRAND}
          assetId="a"
          versionId={latestVersion}
          name="Card B"
          active
          onSaved={async () => {}}
          onDraftChange={(next) => {
            draft = next;
          }}
        />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText(/source version changed while this draft was open/i),
    ).toBeTruthy();
    expect((screen.getByLabelText('Position X') as HTMLInputElement).value).toBe('140');
    expect(inventories.mock.calls.some(([, , version]) => version === latestVersion)).toBe(false);
    expect(draft?.saveLabel).toBe('Save as a new variant');
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    await waitFor(() => expect(draft?.dirty).toBe(false));
    await waitFor(() =>
      expect(inventories.mock.calls.some(([, , version]) => version === latestVersion)).toBe(true),
    );
  });

  test('several numeric scrub updates commit as one undo step', async () => {
    let draft: LayerDraftState | null = null;
    editor(undefined, undefined, (next) => {
      draft = next;
    });
    const x = await screen.findByLabelText('Position X');
    fireEvent.change(x, { target: { value: '110' } });
    fireEvent.change(x, { target: { value: '120' } });
    fireEvent.blur(x);
    await waitFor(() => expect(draft?.dirty).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    await waitFor(() => expect(draft?.dirty).toBe(false));
  });

  test('multi-sample canvas drag coalesces into one editor history step', async () => {
    const { container } = editor();
    const canvas = await screen.findByRole('application', { name: 'Interactive template preview' });
    const svg = container.querySelector('svg');
    Object.assign(canvas, { setPointerCapture: mock(() => {}), hasPointerCapture: () => false });
    Object.defineProperty(svg, 'getScreenCTM', {
      value: () => ({ inverse: () => ({ a: 1, b: 0, c: 0, d: 1 }) }),
    });
    const target = container.querySelector('[data-layer-id="114"] text')!;
    fireEvent.pointerDown(target, { button: 0, pointerId: 3, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(canvas, { pointerId: 3, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 3, clientX: 30, clientY: 40 });
    fireEvent.pointerMove(canvas, { pointerId: 3, clientX: 40, clientY: 50 });
    fireEvent.pointerUp(canvas, { pointerId: 3 });
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Undo layer change' }).hasAttribute('disabled'),
      ).toBe(true),
    );
    expect((screen.getByLabelText('Position X') as HTMLInputElement).value).toBe('100');
  });

  test('exposure changes undo and redo with the rest of the layer draft', async () => {
    fieldReads.mockImplementation(async () => ({
      variables: [
        {
          key: 'headline',
          label: 'Headline',
          kind: 'text',
          required: false,
          multiple: false,
          accept: [],
          options: [],
          description: null,
          reserved: false,
          role: null,
          roleSource: null,
          charBudget: null,
          comps: [],
          sample: null,
          placement: null,
          exposed: true,
          clip: null,
        },
      ],
      edits: [],
      parseState: 'parsed',
    }));
    let draft: LayerDraftState | null = null;
    const { container } = editor(undefined, undefined, (next) => {
      draft = next;
    });
    fireEvent.click(await screen.findByText('Fields each render row asks for'));
    await waitFor(() =>
      expect(container.querySelector('label[for="expose-headline"]')).toBeTruthy(),
    );
    fireEvent.click(container.querySelector('label[for="expose-headline"]')!);
    await waitFor(() => expect(draft?.dirty).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    await waitFor(() => expect(draft?.dirty).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Redo layer change' }));
    await waitFor(() => expect(draft?.dirty).toBe(true));
  });

  test('guard save persists a golden-source variant without opening it', async () => {
    const onOpenVariant = mock((_id: string) => {});
    const onSaved = mock(async () => {});
    let draft: LayerDraftState | null = null;
    editor(
      onOpenVariant,
      undefined,
      (next) => {
        draft = next;
      },
      onSaved,
    );
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    await waitFor(() => expect(draft?.dirty).toBe(true));
    expect(draft?.saveLabel).toBe('Save as a new variant');
    expect(await draft!.save()).toBe(true);
    expect(saves.mock.calls.at(-1)?.[1].saveTo).toBe('new_variant');
    expect(onOpenVariant).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(draft?.dirty).toBe(false));
  });

  test('a delayed save preserves edits made while the write is in flight', async () => {
    inventory = fresh({ lineage: { role: 'variant', parent: { assetId: 'g', name: 'Card B' } } });
    let resolveWrite: ((value: typeof nextRevision) => void) | undefined;
    saves.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveWrite = resolve;
        }),
    );
    let draft: LayerDraftState | null = null;
    editor(undefined, undefined, (next) => {
      draft = next;
    });
    fireEvent.change(await screen.findByLabelText('Rotation'), { target: { value: '20' } });
    fireEvent.blur(screen.getByLabelText('Rotation'));
    await waitFor(() => expect(draft?.dirty).toBe(true));
    const savePromise = draft!.save();
    await waitFor(() => expect(saves).toHaveBeenCalledTimes(1));
    const list = screen.getByRole('list', { name: 'Layers' });
    fireEvent.click(within(list).getByRole('button', { name: 'Bring Red Box forward' }));
    resolveWrite!(nextRevision);
    expect(await savePromise).toBe(false);
    await waitFor(() => expect(draft?.dirty).toBe(true));
    expect(
      screen.getByText('Saved the earlier changes. Newer edits are still unsaved.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    await waitFor(() => expect(draft?.dirty).toBe(false));
  });

  test('saving with newer edits keeps them pinned to the version they were authored against', async () => {
    inventory = fresh({ lineage: { role: 'variant', parent: { assetId: 'g', name: 'Card B' } } });
    let resolveWrite: ((value: typeof nextRevision) => void) | undefined;
    saves.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveWrite = resolve;
        }),
    );
    let draft: LayerDraftState | null = null;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let view: ReturnType<typeof render>;
    const refreshVersion: () => Promise<void> = async () => {
      inventory = fresh({
        lineage: { role: 'variant', parent: { assetId: 'g', name: 'Card B' } },
        layers: LAYERS.map((entry) => (entry.layerId === 114 ? { ...entry, rotation: 20 } : entry)),
      });
      view.rerender(
        <QueryClientProvider client={client}>
          <TemplateLayerEditor
            brandId={BRAND}
            assetId="a"
            versionId={nextRevision.versionId}
            name="Card B"
            active
            onSaved={refreshVersion}
            onDraftChange={(next) => {
              draft = next;
            }}
          />
        </QueryClientProvider>,
      );
    };
    view = editor(
      undefined,
      client,
      (next) => {
        draft = next;
      },
      refreshVersion,
    );
    fireEvent.change(await screen.findByLabelText('Rotation'), { target: { value: '20' } });
    fireEvent.blur(screen.getByLabelText('Rotation'));
    await waitFor(() => expect(draft?.dirty).toBe(true));
    const savePromise = draft!.save();
    await waitFor(() => expect(saves).toHaveBeenCalledTimes(1));
    expect(saves.mock.calls[0]?.[1].expectedVersionId).toBe(VERSION);
    fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '25' } });
    fireEvent.blur(screen.getByLabelText('Rotation'));
    resolveWrite!(nextRevision);
    expect(await savePromise).toBe(false);
    expect(inventories.mock.calls.some(([, , version]) => version === nextRevision.versionId)).toBe(
      false,
    );
    expect(screen.getByText(/source version changed while this draft was open/i)).toBeTruthy();
    expect((screen.getByLabelText('Rotation') as HTMLInputElement).value).toBe('25');
    expect(draft?.dirty).toBe(true);
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Undo layer change' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
    await waitFor(() => expect(draft?.dirty).toBe(false));
    expect((screen.getByLabelText('Rotation') as HTMLInputElement).value).toBe('20');
  });

  test('a clean save adopts the new file baseline for typing and Reset', async () => {
    inventory = fresh({ lineage: { role: 'variant', parent: { assetId: 'g', name: 'Card B' } } });
    let draft: LayerDraftState | null = null;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let view: ReturnType<typeof render>;
    const refreshVersion: () => Promise<void> = async () => {
      inventory = fresh({
        lineage: { role: 'variant', parent: { assetId: 'g', name: 'Card B' } },
        layers: LAYERS.map((entry) =>
          entry.layerId === 114 ? { ...entry, position: [140, 200] as [number, number] } : entry,
        ),
      });
      view.rerender(
        <QueryClientProvider client={client}>
          <TemplateLayerEditor
            brandId={BRAND}
            assetId="a"
            versionId={nextRevision.versionId}
            name="Card B"
            active
            onSaved={refreshVersion}
            onDraftChange={(next) => {
              draft = next;
            }}
          />
        </QueryClientProvider>,
      );
    };
    view = editor(
      undefined,
      client,
      (next) => {
        draft = next;
      },
      refreshVersion,
    );
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    fireEvent.blur(screen.getByLabelText('Position X'));
    await waitFor(() => expect(draft?.dirty).toBe(true));
    expect(await draft!.save()).toBe(true);
    await waitFor(() =>
      expect(
        inventories.mock.calls.some(([, , version]) => version === nextRevision.versionId),
      ).toBe(true),
    );
    await waitFor(() => expect(draft?.dirty).toBe(false));
    const x = await screen.findByLabelText('Position X');
    expect((x as HTMLInputElement).value).toBe('140');
    fireEvent.change(x, { target: { value: '140' } });
    fireEvent.blur(x);
    expect(draft?.dirty).toBe(false);
    fireEvent.change(x, { target: { value: '160' } });
    await waitFor(() => expect(draft?.dirty).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(draft?.dirty).toBe(false));
  });

  test('regular save rechecks dirty state after refresh before opening the new variant', async () => {
    const onOpenVariant = mock((_id: string) => {});
    let finishRefresh: (() => void) | undefined;
    const onSaved = mock(
      () =>
        new Promise<void>((resolve) => {
          finishRefresh = resolve;
        }),
    );
    let draft: LayerDraftState | null = null;
    editor(
      onOpenVariant,
      undefined,
      (next) => {
        draft = next;
      },
      onSaved,
    );
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as variant' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const list = screen.getByRole('list', { name: 'Layers' });
    fireEvent.click(within(list).getByRole('button', { name: 'Bring Red Box forward' }));
    finishRefresh!();
    await waitFor(() =>
      expect(
        screen.getByText('Saved the earlier changes. Newer edits are still unsaved.'),
      ).toBeTruthy(),
    );
    expect(onOpenVariant).not.toHaveBeenCalled();
    expect(draft?.dirty).toBe(true);
  });

  test('guard save keeps an invalid name and a failed write recoverable', async () => {
    let draft: LayerDraftState | null = null;
    editor(undefined, undefined, (next) => {
      draft = next;
    });
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    await waitFor(() => expect(draft?.dirty).toBe(true));
    fireEvent.change(screen.getByLabelText('Variant name'), { target: { value: '   ' } });
    expect(await draft!.save()).toBe(false);
    expect(saves).not.toHaveBeenCalled();
    expect(draft?.dirty).toBe(true);
    fireEvent.change(screen.getByLabelText('Variant name'), { target: { value: 'Valid name' } });
    saves.mockImplementation(async () => {
      throw new Error('Write unavailable');
    });
    expect(await draft!.save()).toBe(false);
    expect(saves).toHaveBeenCalledTimes(1);
    expect(draft?.dirty).toBe(true);
    await screen.findByText('Write unavailable');
  });

  test('a golden source only forks: Save as variant sends the move and a name', async () => {
    const onOpenVariant = mock((_id: string) => {});
    editor(onOpenVariant);
    await screen.findByText('Golden source');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    const x = await screen.findByLabelText('Position X');
    fireEvent.change(x, { target: { value: '140' } });
    fireEvent.blur(x);
    fireEvent.click(screen.getByRole('button', { name: 'Save as variant' }));
    await waitFor(() => expect(saves).toHaveBeenCalledTimes(1));
    const [, request] = saves.mock.calls[0]!;
    expect(request.saveTo).toBe('new_variant');
    expect(request.name).toBe('Card B variant');
    expect(request.edits).toEqual([{ compId: 63, layerId: 114, position: [140, 200] }]);
    await waitFor(() =>
      expect(onOpenVariant).toHaveBeenCalledWith('00000000-0000-4000-8000-0000000000c1'),
    );
  });

  test('on a variant, Save writes this variant without a name', async () => {
    inventory = fresh({ lineage: { role: 'variant', parent: { assetId: 'g', name: 'Card B' } } });
    editor();
    await screen.findByText('of Card B');
    const rotation = await screen.findByLabelText('Rotation');
    fireEvent.change(rotation, { target: { value: '15' } });
    fireEvent.blur(rotation);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saves).toHaveBeenCalledTimes(1));
    const [, request] = saves.mock.calls[0]!;
    expect(request.saveTo).toBe('this_variant');
    expect(request.name).toBeUndefined();
    expect(request.edits).toEqual([{ compId: 63, layerId: 114, rotation: 15 }]);
  });

  test('re-stacking a comp previews and saves the whole front-first order', async () => {
    editor();
    const list = await screen.findByRole('list', { name: 'Layers' });
    fireEvent.click(within(list).getByRole('button', { name: 'Send MENOS DE 2.5 backward' }));
    await waitFor(
      () =>
        expect(
          previews.mock.calls.some(([, r]) => r.orders.length === 1 && r.orders[0]?.compId === 63),
        ).toBe(true),
      { timeout: 3000 },
    );
    const [, sent] = previews.mock.calls.find(([, r]) => r.orders.length)!;
    expect(sent.orders).toEqual([{ compId: 63, layerIds: [71, 114, 70] }]);
  });

  test('a locked property is shown but cannot be written', async () => {
    editor();
    const list = await screen.findByRole('list', { name: 'Layers' });
    fireEvent.click(within(list).getByRole('button', { name: 'White Box' }));
    expect((await screen.findByLabelText('Position X')).hasAttribute('disabled')).toBe(true);
    expect(
      screen.getByText('Position is set by an expression and must be edited in its source.'),
    ).toBeTruthy();
    expect((screen.getByLabelText('Rotation') as HTMLInputElement).disabled).toBe(false);
  });

  test('a comp found by layer position cannot be re-stacked, and says why', async () => {
    inventory = fresh({ compId: 412 });
    editor();
    const list = await screen.findByRole('list', { name: 'Layers' });
    expect(within(list).getAllByRole('listitem').length).toBe(1);
    expect(within(list).queryByRole('button', { name: /Drag|forward|backward/ })).toBeNull();
    expect(screen.getByText(/order is fixed/)).toBeTruthy();
  });

  test('an edit shows in the preview at once, before the forge composes it', async () => {
    const { container } = editor();
    const x = await screen.findByLabelText('Position X');
    await waitFor(() => expect(container.querySelector('[data-layer-id="114"]')).toBeTruthy());
    fireEvent.change(x, { target: { value: '140' } });
    fireEvent.blur(x);
    await waitFor(() =>
      expect(container.querySelector('[data-layer-id="114"]')?.getAttribute('transform')).toContain(
        'translate(140 200)',
      ),
    );
    expect(previews).not.toHaveBeenCalled();
  });

  test('searching another composition selects the same layer in the inspector and preview', async () => {
    editor();
    await screen.findByRole('list', { name: 'Layers' });
    fireEvent.change(screen.getByLabelText('Search layers'), { target: { value: 'Card' } });
    fireEvent.click(
      within(screen.getByRole('list', { name: 'Layers' })).getByRole('button', { name: /^Card/ }),
    );
    await waitFor(() => expect(scenes.mock.calls.at(-1)?.[3]).toBe(412));
    expect(screen.getByText('Selected: Card')).toBeTruthy();
    expect(
      within(screen.getByRole('combobox', { name: 'Composition' })).getByText('Card B'),
    ).toBeTruthy();
  });

  test('a failed composition is a local estimate with a retry, not a successful preview', async () => {
    previews.mockImplementation(async () => {
      throw new Error('Composition unavailable');
    });
    editor();
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    await waitFor(
      () => expect(screen.getByText('Local estimate · composition unavailable')).toBeTruthy(),
      { timeout: 3000 },
    );
    expect(screen.queryByText('Composed preview')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Composition unavailable');
    fireEvent.change(screen.getByLabelText('Position X'), { target: { value: '160' } });
    expect(screen.getByText('Local estimate · updating')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(
      () => expect(screen.getByText('Local estimate · composition unavailable')).toBeTruthy(),
      { timeout: 3000 },
    );
    previews.mockImplementation(compose);
    fireEvent.click(screen.getByRole('button', { name: 'Retry preview' }));
    await screen.findByText('Composed preview');
  });

  test('a failed refresh keeps the fidelity of an already composed current preview', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    editor(undefined, client);
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    await screen.findByText('Composed preview', {}, { timeout: 3000 });
    previews.mockImplementation(async () => {
      throw new Error('Refresh unavailable');
    });
    await client.refetchQueries({ queryKey: ['forge-layer-preview'], type: 'active' });
    await screen.findByText('Composed preview · refresh unavailable');
    expect(screen.queryByText('Local estimate · composition unavailable')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('Refresh unavailable');
  });

  test('opening the tab asks for the layer list and the scene only; the rest loads when opened', async () => {
    editor();
    await screen.findByRole('list', { name: 'Layers' });
    expect(inventories).toHaveBeenCalledTimes(1);
    expect(scenes).toHaveBeenCalledTimes(1);
    expect(fieldReads).not.toHaveBeenCalled();
    expect(variantList).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Fields each render row asks for/ }));
    await waitFor(() => expect(fieldReads).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: /Variants of this template/ }));
    expect(await screen.findByRole('button', { name: 'Bigger labels' })).toBeTruthy();
  });

  test('the shell stands in until the layer list lands, and the scene can arrive first', async () => {
    let land: (value: TemplateLayerInventoryResponse) => void = () => {};
    readInventory = () => new Promise((resolve) => (land = resolve));
    const { container } = editor();
    expect(await screen.findByRole('status', { name: 'Reading template layers…' })).toBeTruthy();
    await waitFor(() => expect(container.querySelector('[data-layer-id="114"]')).toBeTruthy());
    expect(
      (screen.getByRole('button', { name: 'Save as variant' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    land(inventory);
    expect(await screen.findByRole('list', { name: 'Layers' })).toBeTruthy();
  });
});
