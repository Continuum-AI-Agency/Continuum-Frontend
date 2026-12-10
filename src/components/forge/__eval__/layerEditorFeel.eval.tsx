// Hillclimb grader for the Forge "Edit layers" tab: does a light compositing edit feel fast and
// easy? Each case mounts the real TemplateLayerEditor with the network mocked at the
// templateSources boundary, performs one user task, and records binary claims. It never asserts:
// it writes a gate score file to FEEL_OUT (see docs/hillclimb/forge-layer-feel.md).
//
// Not a suite test on purpose (no .test. in the name). Run:
//   FEEL_OUT=<file> FEEL_REPEATS=2 bun test --timeout=60000 ./src/components/forge/__eval__/layerEditorFeel.eval.tsx

import { afterAll, afterEach, mock, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import type {
  MediaAsset,
  TemplateAuthoringCommand,
  TemplateAuthoringDocument,
  TemplateAuthoringDraft,
  TemplateAuthoringDraftPut,
  TemplateEditableLayer,
  TemplateLayerInventory,
  TemplatePreview,
  TemplateRevisionPreviewRequest,
  TemplateRevisionVariant,
} from '@continuum/contracts';

const BRAND = '00000000-0000-4000-8000-000000000001';
const VERSION = '00000000-0000-4000-8000-000000000002';
const CHECKSUM = 'c'.repeat(64);
const scope = { brandId: BRAND, assetId: 'a', baseVersionId: VERSION };

const layer = (over: Partial<TemplateEditableLayer>): TemplateEditableLayer => ({
  compId: 63,
  comp: 'Hero',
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
  x: 100,
  y: 200,
  rotation: 0,
  scale: [100, 100],
  opacity: 100,
  transformLocks: {},
  parentName: null,
  parentId: null,
  ...over,
});
// Four text layers, three solid-fill shapes (artwork in this contract) and four images, so each capability has eight real instances.
const text = (
  layerId: number,
  name: string,
  value: string,
  index: number,
  y: number,
  fill: [number, number, number],
) =>
  layer({
    layerId,
    name,
    text: value,
    kind: 'text',
    index,
    y,
    fontSize: 40,
    fillColor: fill,
    fillReason: null,
  });
const shape = (
  layerId: number,
  name: string,
  index: number,
  x: number,
  y: number,
  fill: [number, number, number],
) => layer({ layerId, name, kind: 'artwork', index, x, y, fillColor: fill, fillReason: null });
const LAYERS: TemplateEditableLayer[] = [
  text(114, 'Headline', 'MENOS', 0, 200, [1, 0, 0]),
  text(75, 'Price', '$9', 1, 250, [1, 1, 1]),
  text(77, 'Tagline', 'Fresh daily', 2, 120, [0, 0, 0]),
  text(81, 'Footer', 'Shop now', 2, 280, [0.5, 0.5, 0.5]),
  shape(72, 'Badge', 3, 230, 35, [0, 0, 1]),
  shape(76, 'Stripe', 4, 40, 40, [0, 0.5, 0]),
  shape(78, 'Button', 5, 300, 120, [1, 1, 0]),
  layer({ layerId: 73, name: 'Logo', index: 6, x: 325, y: 225 }),
  layer({ layerId: 74, name: 'Photo', index: 7, x: 60, y: 230 }),
  layer({ layerId: 79, name: 'Icon', index: 8, x: 180, y: 60 }),
  layer({ layerId: 80, name: 'Hero shot', index: 9, x: 200, y: 150 }),
  layer({ layerId: 71, name: 'Backdrop', index: 10 }),
];
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' +
  '<g data-layer-id="71"><polygon points="0,0 400,0 400,300 0,300" fill="#222222"/></g>' +
  '<g data-layer-id="80"><image href="/hero.jpg" x="150" y="110" width="100" height="80"/></g>' +
  '<g data-layer-id="79"><image href="/icon.png" x="170" y="50" width="20" height="20"/></g>' +
  '<g data-layer-id="74"><image href="/photo.jpg" x="20" y="200" width="80" height="60"/></g>' +
  '<g data-layer-id="73"><image href="/logo.png" x="300" y="200" width="50" height="50"/></g>' +
  '<g data-layer-id="78"><rect x="280" y="110" width="40" height="20" fill="#ffff00"/></g>' +
  '<g data-layer-id="76"><path d="M20 30 L60 30 L60 50 L20 50 Z" fill="#008000"/></g>' +
  '<g data-layer-id="72"><polygon points="200,10 260,10 260,60 200,60" fill="#0000ff"/></g>' +
  '<g data-layer-id="81"><text x="100" y="280" fill="#808080">Shop now</text></g>' +
  '<g data-layer-id="77"><text x="100" y="120" fill="#000000">Fresh daily</text></g>' +
  '<g data-layer-id="75"><text x="100" y="250" fill="#ffffff">$9</text></g>' +
  '<g data-layer-id="114"><text x="100" y="200" fill="#ff0000">MENOS</text></g></svg>';
const inventory = (): TemplateLayerInventory => ({
  compId: 63,
  comps: [{ id: 63, name: 'Hero', orderReason: null }],
  layers: LAYERS,
  warnings: [],
});
const dependency = (footageItemId: number, name: string, png: boolean, layerUid: number) => ({
  footageItemId,
  name,
  mediaCode: png ? 'png!' : 'ZPEG',
  footageFramerate: 0,
  originalFile: `media/${name.toLowerCase().replace(/ /g, '-')}.${png ? 'png' : 'jpg'}`,
  width: 320,
  height: 180,
  affectedLayers: [{ compId: 63, layerUid }],
  relinkReason: null,
});
const DEPENDENCIES = [
  dependency(781, 'Logo art', true, 73),
  dependency(782, 'Photo art', false, 74),
  dependency(783, 'Icon art', true, 79),
  dependency(784, 'Hero art', false, 80),
];
const DOCUMENT = {
  scope,
  sourceChecksum: CHECKSUM,
  sourceHeadVersionId: VERSION,
  readiness: 'ready',
  diagnostics: [],
  exposureKeys: [],
  fontChoices: [],
  compositions: [
    {
      compId: 63,
      name: 'Hero',
      width: 400,
      height: 300,
      frameRate: 30,
      durationSec: 5,
      clock: {},
      parentCompIds: [],
      orderReason: null,
      creationReason: 'No verified text creation in fixture.',
      artboardReason: 'authoring_artboard_preflight_pending',
      nodeIds: LAYERS.map((l) => `aep:63:${l.layerId}`),
    },
  ],
  nodes: LAYERS.map((item) => ({
    nodeId: `aep:${item.compId}:${item.layerId}`,
    sourceRef: { compId: item.compId, layerId: item.layerId },
    sourceNodeId: null,
    sourceCompositionId: item.compId,
    parentNodeId: null,
    name: item.name,
    textContent: item.text,
    fontRef: null,
    fillColor: item.fillColor ?? null,
    kind: item.kind,
    index: item.index,
    visible: item.visible,
    visibilityReason: null,
    textReason: null,
    font: null,
    fontSize: item.fontSize,
    position: [item.x ?? 0, item.y ?? 0],
    rotation: 0,
    scale: [100, 100],
    opacity: 100,
    transformLocks: {},
    capabilities: {
      transform: true,
      visibility: true,
      font: true,
      text: item.kind === 'text',
      order: true,
      exposure: false,
      creation: false,
      duplicate: false,
      delete: false,
      grouping: false,
      masks: false,
      artboardMutation: false,
    },
    keyframeChannels: [],
    duplicateReason: 'Not part of this fixture.',
    deleteReason: 'Not part of this fixture.',
    opaqueSourceRef: { versionId: VERSION, checksum: CHECKSUM },
  })),
  dependencies: DEPENDENCIES,
  opaqueSourceRef: { versionId: VERSION, checksum: CHECKSUM, authority: 'pinned-source-package' },
} as unknown as TemplateAuthoringDocument;

let draft: TemplateAuthoringDraft | null = null;
let failNextWrite = false;
let userSequence = 0;
const draftWrites = mock(async (_assetId: string, request: TemplateAuthoringDraftPut) => {
  if (failNextWrite) {
    failNextWrite = false;
    throw new Error('The private draft could not be written.');
  }
  draft = {
    scope,
    sourceChecksum: CHECKSUM,
    requiresReconciliation: false,
    currentSource: {
      templateSourceVersionId: VERSION,
      templateSourceChecksum: CHECKSUM,
      assetHeadVersionId: VERSION,
      assetHeadChecksum: CHECKSUM,
    },
    seed: null,
    revision: request.expectedRevision + 1,
    commands: structuredClone(request.commands) as TemplateAuthoringCommand[],
    projectedDocument: projectTemplateAuthoringCommands(DOCUMENT, request.commands),
    updatedAt: '2026-11-07T00:00:00.000Z',
  };
  return draft;
});
let hangCompose = false;
const composeRevision = mock(async (_assetId: string, request: TemplateRevisionPreviewRequest) => {
  if (hangCompose) return new Promise<never>(() => {});
  return { ...inventory(), compId: request.compId ?? 63, svg: SVG };
});
const ARTIFACT = {
  artifactId: '10000000-0000-4000-8000-000000000301',
  scope,
  draftRevision: 1,
  sourceChecksum: CHECKSUM,
  commandDigest: 'e'.repeat(64),
  packageChecksum: 'f'.repeat(64),
  filename: 'private-template.aep',
  sizeBytes: 4096,
  state: 'prepared',
  verification: {
    packageIntegrity: 'pending',
    writerReadback: 'pending',
    sourcePreservation: 'pending',
    dependencies: 'pending',
    format: 'pending',
    nativeAfterEffects: 'pending',
    status: 'pending',
  },
  createdAt: '2026-11-07T00:00:00.000Z',
  reviewedAt: null,
  commit: null,
};
const PREPARATION = {
  artifactId: ARTIFACT.artifactId,
  scope,
  userId: '10000000-0000-4000-8000-000000000302',
  draftRevision: 1,
  sourceChecksum: CHECKSUM,
  commandDigest: ARTIFACT.commandDigest,
  packageChecksum: ARTIFACT.packageChecksum,
  state: 'draft_ready',
  runId: 'forge-preparation-fixture',
  forgeState: 'draft_ready',
  progress: null,
  errorCode: null,
  updatedAt: '2026-11-07T00:00:00.000Z',
};
const revisionVariants = async () => {
  const revision = {
    templateId: '00000000-0000-4000-8000-000000000201',
    variantId: '00000000-0000-4000-8000-000000000202',
    id: '00000000-0000-4000-8000-000000000203',
    number: 1,
    parentRevisionId: null,
    sourceAssetId: 'a',
    sourceVersionId: VERSION,
    checksum: CHECKSUM,
    edits: { layers: [], slots: [], orders: [] },
    source: {},
    dependencies: null,
    publications: [],
    createdAt: '2026-11-07T00:00:00.000Z',
    createdBy: null,
    nativeCommitId: null,
  };
  return [
    {
      templateId: revision.templateId,
      variantId: revision.variantId,
      name: 'Original',
      original: true,
      parentRevisionId: null,
      draftHeadRevisionId: revision.id,
      publishedHeadRevisionId: null,
      archivedAt: null,
      tags: [],
      sourceKind: 'after_effects',
      revisions: [revision],
    },
  ] as unknown as TemplateRevisionVariant[];
};

const sources = { ...(await import('@/lib/library/templateSources')) };
mock.module('@/lib/library/templateSources', () => ({
  ...sources,
  fetchTemplateLayerInventory: async () => inventory(),
  fetchTemplateLayerScene: async (_b: string, _a: string, _v: string, compId: number | null) => ({
    compId: compId ?? 63,
    svg: SVG,
    warnings: [],
  }),
  previewTemplateLayers: async () => new Promise<never>(() => {}),
  previewTemplateRevision: composeRevision,
  saveTemplateLayerVariant: async () => {
    throw new Error('not in this eval');
  },
  fetchTemplateAuthoringUserId: async () => `feel-user-${userSequence}`,
  fetchTemplateAuthoringDocument: async () => DOCUMENT,
  fetchTemplateAuthoringDraft: async () => draft,
  fetchTemplateAuthoringWorkspacePreview: async () => new Promise<never>(() => {}),
  fetchTemplateAuthoringFontPreview: async (_a: string, _s: unknown, font: { sha256: string }) => ({
    fontSha256: font.sha256,
    bytes: new Uint8Array([1]),
    contentType: 'font/woff2',
  }),
  putTemplateAuthoringDraft: draftWrites,
  compileTemplateAuthoring: async () => ARTIFACT,
  prepareTemplateAuthoringArtifact: async () => PREPARATION,
  requestTemplateAuthoringNativeRender: async () => ({
    ...PREPARATION,
    renderId: '10000000-0000-4000-8000-000000000303',
    requestDigest: 'a'.repeat(64),
    engine: null,
    state: 'needs_input',
    errorCode: 'PRIVATE_NATIVE_RENDER_UNAVAILABLE',
    frames: [],
  }),
  fetchTemplateAuthoringArtifact: async () => ARTIFACT,
  fetchTemplateAuthoringPreparation: async () => PREPARATION,
  fetchTemplateAuthoringNativeRender: async () => ({
    ...PREPARATION,
    renderId: '10000000-0000-4000-8000-000000000303',
    requestDigest: 'a'.repeat(64),
    engine: null,
    state: 'needs_input',
    errorCode: 'PRIVATE_NATIVE_RENDER_UNAVAILABLE',
    frames: [],
  }),
  fetchTemplateAuthoringNativeRenderFrame: async () => ({
    blob: new Blob(['x']),
    sha256: 'b'.repeat(64),
    stale: false,
  }),
  reviewTemplateAuthoringArtifact: async () => ARTIFACT,
  commitTemplateAuthoringArtifact: async () => ARTIFACT,
  fetchPinnedArtworkPreview: async (
    _brandId: string,
    ref: { assetId: string; versionId: string; sha256: string },
  ) => {
    const jpeg = ref.assetId.endsWith('103');
    return {
      id: ref.versionId,
      assetId: ref.assetId,
      checksum: ref.sha256,
      mimeType: jpeg ? 'image/jpeg' : 'image/png',
      fileName: jpeg ? 'New.jpg' : 'New.png',
      width: 320,
      height: 180,
      signedUrl: jpeg ? '/fixture/new.jpg' : '/fixture/new.png',
    };
  },
  fetchTemplateLayerVariants: async () => ({
    lineage: { role: 'golden', parent: null },
    variants: [],
  }),
  fetchTemplateRevisionVariants: revisionVariants,
  fetchTemplateVariables: async () => ({ variables: [], edits: [], parseState: 'parsed' }),
  editableTemplateFonts: async () => [],
}));
mock.module('@/lib/api/hyperframesAgent.client', () => ({
  stageHyperframesRevisionForForge: async () => ({}),
}));

// The editor keeps a private recovery copy in IndexedDB, which happy-dom lacks: an in-memory one.
const stores = new Map<string, Map<IDBValidKey, unknown>>();
const idbRequest = <T,>(result: T, done?: () => void): IDBRequest<T> => {
  const request = {
    result,
    error: null,
    readyState: 'done',
    onsuccess: null,
    onerror: null,
  } as unknown as IDBRequest<T>;
  queueMicrotask(() => {
    request.onsuccess?.(new Event('success') as never);
    done?.();
  });
  return request;
};
const idbDatabase = {
  objectStoreNames: { contains: (name: string) => stores.has(name) },
  createObjectStore(name: string) {
    stores.set(name, new Map());
    return {};
  },
  transaction(name: string) {
    const transaction = {
      oncomplete: null,
      onerror: null,
      onabort: null,
      abort: () => {},
      commit: () => {},
    } as unknown as IDBTransaction;
    const complete = () => transaction.oncomplete?.(new Event('complete') as never);
    transaction.objectStore = () => {
      const store = stores.get(name)!;
      return {
        get: (key: IDBValidKey) => idbRequest(store.get(key), complete),
        getAll: () => idbRequest([...store.values()], complete),
        put(value: { id?: IDBValidKey }, key?: IDBValidKey) {
          const id = key ?? value.id;
          if (id !== undefined) store.set(id, structuredClone(value));
          return idbRequest(id, complete);
        },
        delete(key: IDBValidKey) {
          store.delete(key);
          return idbRequest(undefined, complete);
        },
      } as unknown as IDBObjectStore;
    };
    return transaction;
  },
  close() {},
};
Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: {
    open() {
      const request = {
        result: idbDatabase,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      } as unknown as IDBOpenDBRequest;
      queueMicrotask(() => {
        request.onupgradeneeded?.(new Event('upgradeneeded') as never);
        request.onsuccess?.(new Event('success') as never);
      });
      return request;
    },
  } as unknown as IDBFactory,
});
const PICKS: Record<string, Partial<MediaAsset>> = {
  'Pick PNG': {
    id: '10000000-0000-4000-8000-000000000101',
    mimeType: 'image/png',
    fileName: 'New.png',
    headVersionId: '10000000-0000-4000-8000-000000000102',
    checksum: 'd'.repeat(64),
  },
  'Pick JPEG': {
    id: '10000000-0000-4000-8000-000000000103',
    mimeType: 'image/jpeg',
    fileName: 'New.jpg',
    headVersionId: '10000000-0000-4000-8000-000000000104',
    checksum: 'e'.repeat(64),
  },
};
mock.module('@/components/library/editor/LibraryMediaPickerDialog', () => ({
  LibraryMediaPickerDialog: ({
    open,
    onOpenChange,
    onPickAssets,
    copy,
  }: {
    copy?: { title: string; description: string; confirm: string };
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    onPickAssets?: (assets: MediaAsset[]) => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="Library picker">
        <p data-picker-copy>{[copy?.title, copy?.description, copy?.confirm].join(' | ')}</p>
        {Object.entries(PICKS).map(([label, asset]) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              onPickAssets?.([
                {
                  brandId: BRAND,
                  kind: 'image',
                  title: label,
                  width: 320,
                  height: 180,
                  ...asset,
                } as MediaAsset,
              ]);
              onOpenChange?.(false);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    ) : null,
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TemplateLayerEditor } from '../TemplateLayerEditor';
import { projectTemplateAuthoringCommands } from '../templateAuthoringProjection';

const PARSE = {
  parser: 'after-effects',
  sourceFamily: 'after_effects',
  missingFootage: [],
  comps: [
    { name: 'Hero', width: 400, height: 300, durationSec: 5, frameRate: 30, isDelivery: true },
  ],
  ratios: [{ ratio: '4:3', width: 400, height: 300, comps: ['Hero'] }],
  slots: [],
} as TemplatePreview;

// happy-dom has no layout; give every layer group and the canvas a box so selection frames,
// inline text and canvas gestures have something to measure.
const realRect = Element.prototype.getBoundingClientRect;
Element.prototype.getBoundingClientRect = function (this: Element) {
  if (this.closest?.('[data-layer-id]')) return new DOMRect(100, 100, 120, 40);
  if (this.getAttribute?.('role') === 'application') return new DOMRect(0, 0, 400, 300);
  return realRect.call(this);
};
const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const ctm = () => ({ ...IDENTITY, inverse: () => ({ ...IDENTITY }) });

const mount = async () => {
  userSequence += 1;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <TemplateLayerEditor
        brandId={BRAND}
        assetId="a"
        versionId={VERSION}
        name="Hero card"
        parse={PARSE}
        active
        onSaved={async () => {}}
      />
    </QueryClientProvider>,
  );
  const canvas = await screen.findByRole('application', { name: 'Interactive template preview' });
  await waitFor(() => {
    if (!canvas.querySelector('[data-layer-id="114"]')) throw new Error('scene not painted');
  });
  const svg = canvas.querySelector('svg')!;
  Object.defineProperty(svg, 'getScreenCTM', { configurable: true, value: ctm });
  Object.assign(canvas, {
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    hasPointerCapture: () => false,
  });
  // The editor is usable once the private draft is ready: its inspector stops being disabled.
  await waitFor(
    () => {
      const x = screen.getAllByLabelText('Position X')[0] as HTMLInputElement;
      if (x.disabled) throw new Error('draft not ready');
    },
    { timeout: 5000 },
  );
  return { view, canvas };
};
type Via = 'list' | 'canvas';
// A text layer's row is labelled by its text; the header names the selected layer.
const selectLayer = async (name: string, via: Via = 'list') => {
  const row = LAYERS.find((item) => item.name === name)!;
  if (via === 'list') {
    const list = await screen.findByRole('list', { name: 'Layers' });
    const label = (row.text ?? name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    fireEvent.click(within(list).getByRole('button', { name: new RegExp(`^${label}`) }));
  } else {
    const canvas = screen.getByRole('application', { name: 'Interactive template preview' });
    const layerGroup = canvas.querySelector(`[data-layer-id="${row.layerId}"]`)!;
    const target = layerGroup.firstElementChild ?? layerGroup;
    fireEvent.pointerDown(target, { button: 0, pointerId: 9, clientX: 150, clientY: 120 });
    fireEvent.pointerUp(canvas, { pointerId: 9, clientX: 150, clientY: 120 });
  }
  await waitFor(() => {
    if (screen.queryAllByText(`Selected: ${name}`).length === 0)
      throw new Error(`${name} not selected`);
  });
};
const group = (canvas: HTMLElement, id: number) => canvas.querySelector(`[data-layer-id="${id}"]`);
const hex = (value: string | null | undefined) => {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  const m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (!m) return null;
  return `#${[m[1], m[2], m[3]].map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('')}`;
};
const showsFill = (el: Element | null, target: string) =>
  !!el &&
  [el, ...el.querySelectorAll('*')].some(
    (node) =>
      hex(node.getAttribute('fill')) === target ||
      hex((node as HTMLElement).style?.fill) === target,
  );
const within300 = async (check: () => boolean) => {
  try {
    await waitFor(
      () => {
        if (!check()) throw new Error('not yet');
      },
      { timeout: 300 },
    );
    return true;
  } catch {
    return false;
  }
};
const eventually = async (check: () => boolean, timeout = 2500) => {
  try {
    await waitFor(
      () => {
        if (!check()) throw new Error('not yet');
      },
      { timeout },
    );
    return true;
  } catch {
    return false;
  }
};
const composedWith = (match: (edit: Record<string, unknown>) => boolean) =>
  composeRevision.mock.calls.some(([, request]) =>
    (request.edits.layers as Record<string, unknown>[]).some(match),
  );
const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Undo layer change' }));
const pause = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const near = (a: unknown, b: number[]) =>
  Array.isArray(a) && a.every((v, i) => Math.abs(Number(v) - (b[i] ?? -1)) < 0.01);
const visibleText = (pattern: RegExp) =>
  [...document.body.querySelectorAll('*')].some(
    (el) =>
      el.children.length === 0 &&
      pattern.test(el.textContent ?? '') &&
      !el.closest('.sr-only, [hidden], [aria-hidden="true"]'),
  );

type Claims = Record<string, { weight: number; met: boolean }>;
type Case = { id: string; pair: string; run: () => Promise<Claims> };

const recolour =
  (id: number, name: string, label: string, from: string, to: string, via: Via): Case['run'] =>
  async () => {
    const { canvas } = await mount();
    await selectLayer(name, via);
    hangCompose = true;
    const swatch = () => screen.getAllByLabelText(label)[0] as HTMLInputElement;
    fireEvent.change(swatch(), { target: { value: to } });
    const local = await within300(() => showsFill(group(canvas, id), to));
    const field = swatch().value.toLowerCase() === to;
    hangCompose = false;
    fireEvent.blur(swatch());
    const rgb = [1, 3, 5].map((i) => Number.parseInt(to.slice(i, i + 2), 16) / 255);
    const composed = await eventually(() =>
      composedWith((edit) => edit.layerId === id && near(edit.fillColor, rgb)),
    );
    undo();
    const undone = await eventually(() => swatch().value.toLowerCase() === from, 500);
    return {
      swatch: { weight: 1, met: field },
      local: { weight: 2, met: local },
      composed: { weight: 1, met: composed },
      undo: { weight: 1, met: field && undone },
    };
  };

const textInspector =
  (id: number, name: string, next: string, via: Via): Case['run'] =>
  async () => {
    const { canvas } = await mount();
    await selectLayer(name, via);
    hangCompose = true;
    const field = screen.getAllByLabelText('Layer text')[0] as HTMLInputElement;
    fireEvent.change(field, { target: { value: next } });
    const local = await within300(() => (group(canvas, id)?.textContent ?? '').includes(next));
    hangCompose = false;
    fireEvent.blur(field);
    const composed = await eventually(() =>
      composedWith((edit) => edit.layerId === id && edit.text === next),
    );
    return { local: { weight: 2, met: local }, composed: { weight: 1, met: composed } };
  };

const textInline =
  (id: number, name: string, next: string, via: Via): Case['run'] =>
  async () => {
    const { canvas } = await mount();
    await selectLayer(name, via);
    hangCompose = true;
    fireEvent.doubleClick(canvas);
    const box = await eventually(
      () => screen.queryAllByLabelText('Edit layer text').length > 0,
      800,
    );
    if (!box)
      return {
        opens: { weight: 1, met: false },
        local: { weight: 2, met: false },
        composed: { weight: 1, met: false },
      };
    const area = screen.getByLabelText('Edit layer text') as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: next } });
    const local = await within300(() => (group(canvas, id)?.textContent ?? '').includes(next));
    hangCompose = false;
    fireEvent.blur(area);
    const composed = await eventually(() =>
      composedWith((edit) => edit.layerId === id && edit.text === next),
    );
    return {
      opens: { weight: 1, met: true },
      local: { weight: 2, met: local },
      composed: { weight: 1, met: composed },
    };
  };

const noFalseAlarm = () =>
  screen.queryAllByText('Draft not saved').length === 0 &&
  screen.queryAllByRole('button', { name: 'Retry draft save' }).length === 0;
const savedShown = () => eventually(() => screen.queryAllByText(/^Draft saved/).length > 0, 3000);
const statusEdits =
  (edits: readonly (readonly [string, string])[], name?: string): Case['run'] =>
  async () => {
    await mount();
    if (name) await selectLayer(name);
    let quiet = true;
    for (const [label, value] of edits) {
      fireEvent.change(screen.getAllByLabelText(label)[0]!, { target: { value } });
      quiet &&= noFalseAlarm();
      await pause(100);
      quiet &&= noFalseAlarm();
    }
    const saved = await savedShown();
    return { quiet: { weight: 2, met: quiet && saved }, saved: { weight: 1, met: saved } };
  };
const statusFailure =
  (label: string, value: string): Case['run'] =>
  async () => {
    await mount();
    failNextWrite = true;
    const input = screen.getAllByLabelText(label)[0]!;
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
    const told = await eventually(() => screen.queryAllByText('Draft not saved').length > 0, 3000);
    const retries = () => screen.queryAllByRole('button', { name: 'Retry draft save' }).length;
    const retry = await eventually(() => retries() > 0, 500);
    return {
      told: { weight: 1, met: told },
      retry: { weight: 1, met: retry },
      single: { weight: 1, met: retry && retries() === 1 },
    };
  };

const holdNudge =
  (
    name: string,
    key: string,
    shift: boolean,
    field: string,
    from: string,
    to: string,
    via: Via,
  ): Case['run'] =>
  async () => {
    const { canvas } = await mount();
    await selectLayer(name, via);
    canvas.focus();
    await pause(50);
    const before = draftWrites.mock.calls.length;
    for (let i = 0; i < 5; i++) fireEvent.keyDown(canvas, { key, shiftKey: shift, repeat: i > 0 });
    fireEvent.keyUp(canvas, { key, shiftKey: shift });
    const value = () => (screen.getAllByLabelText(field)[0] as HTMLInputElement).value;
    const moved = await eventually(() => value() === to, 800);
    await pause(800);
    const writes = draftWrites.mock.calls.length - before;
    undo();
    const oneUndo = await eventually(() => value() === from, 500);
    return {
      moved: { weight: 1, met: moved },
      oneUndo: { weight: 2, met: moved && oneUndo },
      writes: { weight: 1, met: writes <= 1 },
    };
  };

const replaceImage =
  (name: string, footageItemId: number, pick: string, via: Via): Case['run'] =>
  async () => {
    await mount();
    await selectLayer(name, via);
    const button = screen.queryAllByRole('button', { name: /replace image/i })[0];
    if (!button)
      return {
        visible: { weight: 1, met: false },
        opens: { weight: 1, met: false },
        plain: { weight: 1, met: false },
        queued: { weight: 1, met: false },
      };
    fireEvent.click(button);
    const opens = await eventually(
      () => screen.queryAllByRole('dialog', { name: 'Library picker' }).length > 0,
      800,
    );
    const copy = document.querySelector('[data-picker-copy]')?.textContent ?? '';
    const [title = '', , confirm = ''] = copy.split(' | ');
    const plain =
      opens && /replace/i.test(title) && /replace/i.test(confirm) && !/dependenc/i.test(copy);
    if (opens) fireEvent.click(screen.getByRole('button', { name: pick }));
    const queued =
      opens &&
      (await eventually(
        () =>
          draftWrites.mock.calls.some(([, request]) =>
            request.commands.some(
              (command) =>
                command.type === 'dependency.relink' && command.footageItemId === footageItemId,
            ),
          ),
        3000,
      ));
    return {
      visible: { weight: 1, met: true },
      opens: { weight: 1, met: opens },
      plain: { weight: 1, met: plain },
      queued: { weight: 1, met: queued },
    };
  };

const dragCost =
  (id: number, name: string, via: Via): Case['run'] =>
  async () => {
    const { canvas } = await mount();
    await selectLayer(name, via);
    const Real = globalThis.ResizeObserver;
    let created = 0;
    globalThis.ResizeObserver = class extends Real {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        created += 1;
      }
    } as typeof ResizeObserver;
    try {
      const layerGroup = group(canvas, id)!;
      const target = layerGroup.firstElementChild ?? layerGroup;
      fireEvent.pointerDown(target, { button: 0, pointerId: 7, clientX: 150, clientY: 120 });
      for (let i = 1; i <= 10; i++) {
        fireEvent.pointerMove(canvas, { pointerId: 7, clientX: 150 + i * 3, clientY: 120 + i * 2 });
        await pause(20);
      }
      const during = created;
      fireEvent.pointerUp(canvas, { pointerId: 7, clientX: 180, clientY: 140 });
      const x = () => (screen.getAllByLabelText('Position X')[0] as HTMLInputElement).value;
      const moved = await eventually(
        () => x() !== String(LAYERS.find((l) => l.layerId === id)!.x),
        800,
      );
      return { observers: { weight: 2, met: during <= 1 }, moved: { weight: 1, met: moved } };
    } finally {
      globalThis.ResizeObserver = Real;
    }
  };

const inlineCue =
  (name: string, via: Via): Case['run'] =>
  async () => {
    await mount();
    await selectLayer(name, via);
    return { cue: { weight: 1, met: visibleText(/double-click/i) } };
  };

// The drawn local pose of a layer: poseDelta writes translate(q) … scale(s) … translate(-p).
const drawnPose = (canvas: HTMLElement, id: number) => {
  const transform = group(canvas, id)?.getAttribute('transform') ?? '';
  const translates = [...transform.matchAll(/translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);
  const scale = transform.match(/scale\(([-\d.e]+)[ ,]+([-\d.e]+)\)/);
  const first = translates[0];
  const last = translates.at(-1);
  return {
    moved: first && last && translates.length > 1 ? [first[0] + last[0], first[1] + last[1]] : null,
    scale: scale ? [Number(scale[1]), Number(scale[2])] : null,
  };
};
const HANDLE_AT: Record<string, [number, number, number, number]> = {
  se: [220, 140, 40, 10],
  nw: [100, 100, -40, -10],
  ne: [220, 100, 40, -10],
  sw: [100, 140, -40, 10],
};
const constrainResize =
  (name: string, handle: keyof typeof HANDLE_AT): Case['run'] =>
  async () => {
    const { canvas } = await mount();
    await selectLayer(name, 'list');
    const id = LAYERS.find((l) => l.name === name)!.layerId;
    const control = await eventually(
      () =>
        screen.queryAllByRole('button', { name: `Resize selected layer from ${handle}` }).length >
        0,
      800,
    );
    if (!control) return { live: { weight: 2, met: false }, final: { weight: 1, met: false } };
    const [x, y, dx, dy] = HANDLE_AT[handle]!;
    fireEvent.pointerDown(
      screen.getByRole('button', { name: `Resize selected layer from ${handle}` }),
      { button: 0, pointerId: 11, clientX: x, clientY: y },
    );
    fireEvent.pointerMove(canvas, {
      pointerId: 11,
      clientX: x + dx / 2,
      clientY: y + dy / 2,
      shiftKey: true,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 11,
      clientX: x + dx,
      clientY: y + dy,
      shiftKey: true,
    });
    const live = await within300(() => {
      const scale = drawnPose(canvas, id).scale;
      return !!scale && Math.abs(scale[0] - 1) > 0.01 && Math.abs(scale[0] - scale[1]) < 0.005;
    });
    fireEvent.pointerUp(canvas, {
      pointerId: 11,
      clientX: x + dx,
      clientY: y + dy,
      shiftKey: true,
    });
    const scaleOf = (label: string) =>
      Number((screen.getAllByLabelText(label)[0] as HTMLInputElement).value);
    const final = await eventually(
      () => scaleOf('Scale X') !== 100 && Math.abs(scaleOf('Scale X') - scaleOf('Scale Y')) < 0.6,
      800,
    );
    return { live: { weight: 2, met: live }, final: { weight: 1, met: final } };
  };
const constrainMove =
  (name: string, dx: number, dy: number): Case['run'] =>
  async () => {
    const { canvas } = await mount();
    await selectLayer(name, 'list');
    const item = LAYERS.find((l) => l.name === name)!;
    const layerGroup = group(canvas, item.layerId)!;
    fireEvent.pointerDown(layerGroup.firstElementChild ?? layerGroup, {
      button: 0,
      pointerId: 12,
      clientX: 150,
      clientY: 120,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 12,
      clientX: 150 + dx / 2,
      clientY: 120 + dy / 2,
      shiftKey: true,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 12,
      clientX: 150 + dx,
      clientY: 120 + dy,
      shiftKey: true,
    });
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const live = await within300(() => {
      const moved = drawnPose(canvas, item.layerId).moved;
      return (
        !!moved &&
        Math.abs(moved[horizontal ? 0 : 1]) > 1 &&
        Math.abs(moved[horizontal ? 1 : 0]) < 0.01
      );
    });
    fireEvent.pointerUp(canvas, {
      pointerId: 12,
      clientX: 150 + dx,
      clientY: 120 + dy,
      shiftKey: true,
    });
    const value = (label: string) =>
      Number((screen.getAllByLabelText(label)[0] as HTMLInputElement).value);
    const [major, minor] = horizontal ? ['Position X', 'Position Y'] : ['Position Y', 'Position X'];
    const final = await eventually(
      () =>
        value(major) !== (horizontal ? item.x : item.y) &&
        value(minor) === (horizontal ? item.y : item.x),
      800,
    );
    return { live: { weight: 2, met: live }, final: { weight: 1, met: final } };
  };
const fieldFor = (key: string) =>
  key === 'ArrowLeft' || key === 'ArrowRight' ? 'Position X' : 'Position Y';
const nudged = (name: string, key: string, shift: boolean) => {
  const item = LAYERS.find((l) => l.layerId === LAYERS.find((x) => x.name === name)!.layerId)!;
  const step = (shift ? 10 : 1) * 5 * (key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1);
  const from = fieldFor(key) === 'Position X' ? item.x! : item.y!;
  return [String(from), String(from + step)] as const;
};
const nudge = (name: string, key: string, shift: boolean, via: Via): Case => {
  const [from, to] = nudged(name, key, shift);
  return {
    id: `nudge-${name}-${key}${shift ? '-shift' : ''}-${via}`.toLowerCase(),
    pair: 'nudge',
    run: holdNudge(name, key, shift, fieldFor(key), from, to, via),
  };
};
const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const paint = (name: string, to: string, via: Via): Case => {
  const item = LAYERS.find((l) => l.name === name)!;
  return {
    id: `recolour-${name}-${to.slice(1)}-${via}`.toLowerCase(),
    pair: 'recolour',
    run: recolour(
      item.layerId,
      name,
      item.kind === 'text' ? 'Text colour' : 'Fill',
      hexOf(item.fillColor!),
      to,
      via,
    ),
  };
};
const retype = (name: string, next: string, how: 'inspector' | 'inline'): Case => {
  const item = LAYERS.find((l) => l.name === name)!;
  return {
    id: `text-${name}-${how}-${next.length}`.toLowerCase(),
    pair: 'text',
    run:
      how === 'inspector'
        ? textInspector(item.layerId, name, next, 'list')
        : textInline(item.layerId, name, next, 'list'),
  };
};

// Rubric v2: eight instances per capability, so one root-cause fix moves enough cases to see.
const CAPABILITIES: Record<string, Case[]> = {
  recolour: [
    paint('Headline', '#00ff00', 'list'),
    paint('Price', '#ff00ff', 'list'),
    paint('Tagline', '#3366cc', 'canvas'),
    paint('Badge', '#ffaa00', 'list'),
    paint('Stripe', '#00ffff', 'canvas'),
    paint('Button', '#123456', 'list'),
    paint('Headline', '#336699', 'canvas'),
    paint('Badge', '#aa0000', 'canvas'),
  ],
  text: [
    retype('Headline', 'HOLA', 'inspector'),
    retype('Price', '$7', 'inspector'),
    retype('Tagline', 'Baked fresh', 'inspector'),
    retype('Headline', 'TWO WORDS', 'inspector'),
    retype('Headline', 'ADIOS', 'inline'),
    retype('Price', '$5.00', 'inline'),
    retype('Tagline', 'New', 'inline'),
    retype('Price', 'FREE', 'inline'),
  ],
  status: [
    { id: 'status-x', pair: 'status', run: statusEdits([['Position X', '140']]) },
    { id: 'status-y', pair: 'status', run: statusEdits([['Position Y', '220']]) },
    { id: 'status-opacity', pair: 'status', run: statusEdits([['Opacity', '55']]) },
    { id: 'status-rotation', pair: 'status', run: statusEdits([['Rotation', '8']]) },
    {
      id: 'status-burst-3',
      pair: 'status',
      run: statusEdits([
        ['Opacity', '60'],
        ['Rotation', '12'],
        ['Position Y', '210'],
      ]),
    },
    {
      id: 'status-burst-2',
      pair: 'status',
      run: statusEdits([
        ['Position X', '120'],
        ['Position Y', '190'],
      ]),
    },
    { id: 'status-text', pair: 'status', run: statusEdits([['Layer text', 'SAVE ME']]) },
    { id: 'status-badge', pair: 'status', run: statusEdits([['Position X', '250']], 'Badge') },
  ],
  nudge: [
    nudge('Headline', 'ArrowRight', false, 'list'),
    nudge('Headline', 'ArrowLeft', false, 'canvas'),
    nudge('Badge', 'ArrowDown', true, 'list'),
    nudge('Badge', 'ArrowUp', false, 'canvas'),
    nudge('Logo', 'ArrowRight', true, 'list'),
    nudge('Photo', 'ArrowDown', false, 'list'),
    nudge('Price', 'ArrowLeft', true, 'canvas'),
    nudge('Stripe', 'ArrowUp', true, 'list'),
  ],
  replace: [
    {
      id: 'replace-logo-list',
      pair: 'replace',
      run: replaceImage('Logo', 781, 'Pick PNG', 'list'),
    },
    {
      id: 'replace-photo-list',
      pair: 'replace',
      run: replaceImage('Photo', 782, 'Pick JPEG', 'list'),
    },
    {
      id: 'replace-icon-list',
      pair: 'replace',
      run: replaceImage('Icon', 783, 'Pick PNG', 'list'),
    },
    {
      id: 'replace-hero-list',
      pair: 'replace',
      run: replaceImage('Hero shot', 784, 'Pick JPEG', 'list'),
    },
    {
      id: 'replace-logo-canvas',
      pair: 'replace',
      run: replaceImage('Logo', 781, 'Pick PNG', 'canvas'),
    },
    {
      id: 'replace-photo-canvas',
      pair: 'replace',
      run: replaceImage('Photo', 782, 'Pick JPEG', 'canvas'),
    },
    {
      id: 'replace-icon-canvas',
      pair: 'replace',
      run: replaceImage('Icon', 783, 'Pick PNG', 'canvas'),
    },
    {
      id: 'replace-hero-canvas',
      pair: 'replace',
      run: replaceImage('Hero shot', 784, 'Pick JPEG', 'canvas'),
    },
  ],
  drag: ['Headline', 'Price', 'Tagline', 'Badge', 'Stripe', 'Button', 'Logo', 'Photo'].map(
    (name) => ({
      id: `drag-${name}`.toLowerCase(),
      pair: 'drag',
      run: dragCost(LAYERS.find((l) => l.name === name)!.layerId, name, 'list'),
    }),
  ),
  cue: (['Headline', 'Price', 'Tagline', 'Footer'] as const).flatMap((name) =>
    (['list', 'canvas'] as const).map((via) => ({
      id: `cue-${name}-${via}`.toLowerCase(),
      pair: 'cue',
      run: inlineCue(name, via),
    })),
  ),
  resize: (
    [
      ['Headline', 'se'],
      ['Price', 'nw'],
      ['Tagline', 'ne'],
      ['Footer', 'sw'],
      ['Badge', 'se'],
      ['Stripe', 'nw'],
      ['Button', 'ne'],
      ['Logo', 'sw'],
    ] as const
  ).map(([name, handle]) => ({
    id: `resize-shift-${name}-${handle}`.toLowerCase(),
    pair: 'resize',
    run: constrainResize(name, handle),
  })),
  // Minor components clear the 8 px snap band, so snapping alone cannot zero them.
  move: (
    [
      ['Headline', 40, 14],
      ['Price', 12, 40],
      ['Tagline', -40, 13],
      ['Footer', 14, -40],
      ['Badge', 38, -13],
      ['Stripe', -12, 42],
      ['Button', -40, -15],
      ['Logo', 13, 38],
    ] as const
  ).map(([name, dx, dy]) => ({
    id: `move-shift-${name}-${dx}-${dy}`.toLowerCase(),
    pair: 'move',
    run: constrainMove(name, dx, dy),
  })),
  guard: [
    { id: 'guard-failure-x', pair: 'guard', run: statusFailure('Position X', '150') },
    { id: 'guard-failure-opacity', pair: 'guard', run: statusFailure('Opacity', '40') },
  ],
};

// Stratified seeded split: each capability's instances are shuffled and halved, train first.
const SEED = 20261107;
const random = (() => {
  let t = SEED;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
})();
const SPLIT: Record<string, 'train' | 'test'> = {};
for (const instances of Object.values(CAPABILITIES)) {
  const order = instances.map((item) => [random(), item.id] as const).sort((a, b) => a[0] - b[0]);
  order.forEach(([, id], index) => {
    SPLIT[id] = index < Math.ceil(order.length / 2) ? 'train' : 'test';
  });
}
const ALL = Object.values(CAPABILITIES).flat();

const REPEATS = Number(process.env.FEEL_REPEATS ?? 1);
const ONLY = process.env.FEEL_ONLY?.split(',');
const scores: Record<'train' | 'test', Record<string, number[]>> = { train: {}, test: {} };
const detail: Record<string, Claims[]> = {};

afterEach(() => {
  cleanup();
  hangCompose = false;
  failNextWrite = false;
  draft = null;
  draftWrites.mockClear();
  composeRevision.mockClear();
});

for (let repeat = 0; repeat < REPEATS; repeat++)
  for (const item of ALL) {
    if (ONLY && !ONLY.includes(item.id)) continue;
    test(`${item.id} #${repeat}`, async () => {
      let claims: Claims;
      try {
        claims = await item.run();
      } catch (error) {
        claims = { ran: { weight: 1, met: false } };
        console.error(
          `[feel] ${item.id} threw:`,
          error instanceof Error ? error.message.slice(0, 300) : error,
        );
      }
      const total = Object.values(claims).reduce((sum, claim) => sum + claim.weight, 0);
      const met = Object.values(claims).reduce(
        (sum, claim) => sum + (claim.met ? claim.weight : 0),
        0,
      );
      const split = SPLIT[item.id]!;
      (scores[split][item.id] ??= []).push(Math.round((met / total) * 1000) / 1000);
      (detail[item.id] ??= []).push(claims);
      console.log(
        `[feel] ${split} ${item.id} ${met}/${total} ${Object.entries(claims)
          .map(([k, c]) => `${k}:${c.met ? 1 : 0}`)
          .join(' ')}`,
      );
    });
  }

afterAll(() => {
  const out = process.env.FEEL_OUT;
  if (!out) return;
  writeFileSync(
    out,
    `${JSON.stringify({ rubric: 'v4', ...scores, detail, split: SPLIT }, null, 2)}\n`,
  );
});
