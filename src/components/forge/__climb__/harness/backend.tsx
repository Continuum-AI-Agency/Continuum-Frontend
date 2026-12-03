// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// Climb harness: the fake backend every Forge editing check renders against.
//
// Copied (not moved) from TemplateLayerEditor.test.tsx lines 1–848, VariantsPanel.test.tsx and
// TemplateDetail.test.tsx, then made state-driven so one check can set up golden vs variant lineage,
// a saved draft, an artifact for a draft revision, a stage that resolves / holds / answers for an
// older revision, and the verified fixture. ONE templateSources mock serves the editor, the
// Variants panel and the template page, because Bun module mocks are process-wide.
//
// Read-only for the climb (see docs/hillclimb/forge-editing-20261104.md). Not a spec: no `.test.`.
import { afterEach, beforeEach, mock } from 'bun:test';
import type {
  MediaAsset,
  SaveTemplateLayerVariantRequest,
  TemplateAuthoringArtifact,
  TemplateAuthoringArtifactCommit,
  TemplateAuthoringCommand,
  TemplateAuthoringCompileRequest,
  TemplateAuthoringDocument,
  TemplateAuthoringDraft,
  TemplateAuthoringDraftPut,
  TemplateAuthoringNativeRenderRequest,
  TemplateAuthoringPreparation,
  TemplateAuthoringPreparationRequest,
  TemplateAuthoringWorkspacePreviewResponse,
  TemplateEditableLayer,
  TemplateLayerInventoryResponse,
  TemplateLayerPreviewRequest,
  TemplateLineage,
  TemplateOperationInput,
  TemplateRevision,
  TemplateRevisionPreviewRequest,
  TemplateRevisionVariant,
} from '@continuum/contracts';
import { cleanup, configure } from '@testing-library/react';
import type { TemplateVariablesResponse } from '@/lib/library/templateSources';
import { projectTemplateAuthoringCommands } from '../../templateAuthoringProjection';

export const BRAND = '00000000-0000-4000-8000-000000000001';
export const VERSION = '00000000-0000-4000-8000-000000000002';
export const ASSET = 'a';
export const USER = '10000000-0000-4000-8000-000000000302';

// ---------------------------------------------------------------------------------------------
// Fixtures (from TemplateLayerEditor.test.tsx)
// ---------------------------------------------------------------------------------------------
export const layer = (over: Partial<TemplateEditableLayer>): TemplateEditableLayer => ({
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
export const BASE_LAYERS = [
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
/** An image (footage) layer, added by `addImageLayer()`. */
export const IMAGE_LAYER = layer({ layerId: 80, name: 'Product photo', index: 3 });
export const IMAGE_FOOTAGE_ID = 900;
export const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' +
  '<g data-layer-id="70"><polygon points="0,0 400,0 400,300 0,300"/></g>' +
  '<g data-layer-id="71"><polygon points="10,10 20,10 20,20 10,20"/></g>' +
  '<g data-layer-id="114"><text x="100" y="200">MENOS</text></g></svg>';
export const GOLDEN: TemplateLineage = { role: 'golden', parent: null };
export const authoringScope = { brandId: BRAND, assetId: ASSET, baseVersionId: VERSION };
export const authoringChecksum = 'c'.repeat(64);
export const packageChecksum = 'f'.repeat(64);

const inventoryFor = (
  layers: TemplateEditableLayer[],
  lineage: TemplateLineage,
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
  layers,
  warnings: [],
  lineage,
  designImport: false,
});

export function documentFor(
  layers: TemplateEditableLayer[],
  textEditable: boolean,
): TemplateAuthoringDocument {
  return {
    scope: authoringScope,
    sourceChecksum: authoringChecksum,
    sourceHeadVersionId: authoringScope.baseVersionId,
    readiness: 'ready',
    diagnostics: [],
    exposureKeys: [],
    fontChoices: [],
    dependencies: [],
    compositions: [
      {
        compId: 63,
        name: 'Middle Text line',
        width: 400,
        height: 300,
        frameRate: 30,
        durationSec: 5,
        clock: {},
        parentCompIds: [],
        orderReason: null,
        creationReason: 'No verified text creation in fixture.',
        artboardReason: null,
        nodeIds: layers
          .filter((item) => item.compId === 63)
          .map((item) => `aep:${item.compId}:${item.layerId}`),
      },
      {
        compId: 412,
        name: 'Card B',
        width: 400,
        height: 300,
        frameRate: 30,
        durationSec: 5,
        clock: {},
        parentCompIds: [],
        orderReason: 'fixed',
        creationReason: 'No verified text creation in fixture.',
        nodeIds: ['aep:412:9'],
      },
    ],
    nodes: layers.map((item) => ({
      nodeId: `aep:${item.compId}:${item.layerId}`,
      sourceRef: { compId: item.compId, layerId: item.layerId },
      sourceNodeId: null,
      sourceCompositionId: item.compId,
      parentNodeId: null,
      name: item.name,
      textContent: item.text,
      fontRef: null,
      fillColor: null,
      kind: item.kind,
      index: item.index,
      visible: item.visible,
      visibilityReason: item.visibilityReason,
      textReason: item.textReason,
      font: item.font,
      fontSize: item.fontSize,
      position: [item.x ?? 100, item.y ?? 200],
      rotation: item.rotation,
      scale: item.scale,
      opacity: item.opacity,
      transformLocks: item.transformLocks,
      capabilities: {
        transform: true,
        visibility: true,
        font: true,
        text: textEditable && item.kind === 'text',
        order: item.compId === 63,
        exposure: false,
        creation: false,
        duplicate: false,
        delete: false,
        grouping: false,
        masks: false,
        artboardMutation: false,
        keyframes: false,
      },
      keyframeChannels: [],
      duplicateReason: 'Not part of this fixture.',
      deleteReason: 'Not part of this fixture.',
      opaqueSourceRef: { versionId: authoringScope.baseVersionId, checksum: authoringChecksum },
    })),
    opaqueSourceRef: {
      versionId: authoringScope.baseVersionId,
      checksum: authoringChecksum,
      authority: 'pinned-source-package',
    },
  } as unknown as TemplateAuthoringDocument;
}

export const seedWorkspacePackage = {
  kind: 'hyperframes_seed' as const,
  artifactId: '10000000-0000-4000-8000-000000000411',
  packageChecksum: '9'.repeat(64),
  sourceRevisionId: '10000000-0000-4000-8000-000000000412',
  sourceHtmlSha256: '1'.repeat(64),
  extractedSceneSha256: '2'.repeat(64),
};
export const seedDocumentOf = (document: TemplateAuthoringDocument): TemplateAuthoringDocument =>
  ({
    ...document,
    workspacePackage: seedWorkspacePackage,
    nodes: document.nodes.map((node) => ({
      ...node,
      opaqueSourceRef: {
        versionId: null,
        checksum: seedWorkspacePackage.packageChecksum,
        workspacePackage: seedWorkspacePackage,
      },
    })),
  }) as TemplateAuthoringDocument;

export const verificationPending = {
  packageIntegrity: 'pending' as const,
  writerReadback: 'pending' as const,
  sourcePreservation: 'pending' as const,
  dependencies: 'pending' as const,
  format: 'pending' as const,
  nativeAfterEffects: 'pending' as const,
  status: 'pending' as const,
};
export const verificationPassed = {
  packageIntegrity: 'passed' as const,
  writerReadback: 'passed' as const,
  sourcePreservation: 'passed' as const,
  dependencies: 'passed' as const,
  format: 'passed' as const,
  nativeAfterEffects: 'passed' as const,
  status: 'passed' as const,
};
const baseArtifact = (): TemplateAuthoringArtifact =>
  ({
    artifactId: '10000000-0000-4000-8000-000000000301',
    scope: authoringScope,
    draftRevision: 1,
    sourceChecksum: authoringChecksum,
    commandDigest: 'e'.repeat(64),
    packageChecksum,
    filename: 'private-template.aep',
    sizeBytes: 4096,
    state: 'prepared',
    verification: verificationPending,
    createdAt: '2026-10-11T00:00:00.000Z',
    reviewedAt: null,
    commit: null,
  }) as TemplateAuthoringArtifact;
const basePreparation = (): TemplateAuthoringPreparation =>
  ({
    artifactId: '10000000-0000-4000-8000-000000000301',
    scope: authoringScope,
    userId: USER,
    draftRevision: 1,
    sourceChecksum: authoringChecksum,
    commandDigest: 'e'.repeat(64),
    packageChecksum,
    state: 'draft_ready',
    runId: 'forge-preparation-fixture',
    forgeState: 'draft_ready',
    progress: null,
    errorCode: null,
    updatedAt: '2026-10-11T00:00:00.000Z',
  }) as TemplateAuthoringPreparation;

export const AUTHORING_PARSE = {
  parser: 'after-effects',
  sourceFamily: 'aep',
  missingFootage: [],
  comps: [
    {
      name: 'Middle Text line',
      width: 400,
      height: 300,
      durationSec: 5,
      frameRate: 30,
      isDelivery: true,
    },
  ],
  ratios: [{ ratio: '4:3', width: 400, height: 300, comps: ['Middle Text line'] }],
  slots: [],
};

// ---------------------------------------------------------------------------------------------
// Revision catalog builders (editor + template page)
// ---------------------------------------------------------------------------------------------
export const TEMPLATE_ID = '00000000-0000-4000-8000-000000000201';
export const ORIGINAL_VARIANT_ID = '00000000-0000-4000-8000-000000000202';
export const ORIGINAL_REVISION_ID = '00000000-0000-4000-8000-000000000203';

export function revisionOf(
  over: Partial<TemplateRevision> & { id: string; variantId: string; number: number },
): TemplateRevision {
  return {
    templateId: TEMPLATE_ID,
    parentRevisionId: null,
    sourceAssetId: ASSET,
    sourceVersionId: VERSION,
    checksum: authoringChecksum,
    edits: { layers: [], slots: [], orders: [] },
    source: {},
    dependencies: null,
    publications: [],
    createdAt: '2026-10-11T00:00:00.000Z',
    createdBy: null,
    nativeCommitId: null,
    ...over,
  } as unknown as TemplateRevision;
}
export function variantOf(
  over: Partial<TemplateRevisionVariant> & {
    variantId: string;
    name: string;
    revisions: TemplateRevision[];
  },
): TemplateRevisionVariant {
  return {
    templateId: TEMPLATE_ID,
    original: false,
    parentRevisionId: ORIGINAL_REVISION_ID,
    draftHeadRevisionId: over.revisions.at(-1)!.id,
    publishedHeadRevisionId: null,
    archivedAt: null,
    tags: [],
    sourceKind: 'after_effects',
    ...over,
  } as TemplateRevisionVariant;
}

// ---------------------------------------------------------------------------------------------
// Mutable state. Every check sets what it needs after `resetHarness()` (run before each test).
// ---------------------------------------------------------------------------------------------
type StageMode = 'resolve' | 'hold' | 'older';
type Stage = 'draftPut' | 'compile' | 'prepare' | 'native';
type PickerAsset = {
  button: string;
  asset: MediaAsset;
  width: number;
  height: number;
  mimeType: string;
};
type Deferred = { promise: Promise<void>; resolve: () => void };
const deferred = (): Deferred => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

const defaultPicker = (): PickerAsset[] => [
  {
    button: 'Pick exact Library image',
    width: 320,
    height: 180,
    mimeType: 'image/png',
    asset: {
      id: '10000000-0000-4000-8000-000000000101',
      brandId: BRAND,
      kind: 'image',
      mimeType: 'image/png',
      fileName: 'Pinned.png',
      title: 'Pinned image',
      width: 320,
      height: 180,
      headVersionId: '10000000-0000-4000-8000-000000000102',
      checksum: 'd'.repeat(64),
    } as MediaAsset,
  },
  {
    button: 'Pick exact Library JPEG',
    width: 320,
    height: 180,
    mimeType: 'image/jpeg',
    asset: {
      id: '10000000-0000-4000-8000-000000000103',
      brandId: BRAND,
      kind: 'image',
      mimeType: 'image/jpeg',
      fileName: 'Pinned.jpg',
      title: 'Pinned JPEG',
      width: 320,
      height: 180,
      headVersionId: '10000000-0000-4000-8000-000000000104',
      checksum: 'e'.repeat(64),
    } as MediaAsset,
  },
];

const freshState = () => ({
  templateName: 'Card B',
  layers: [...BASE_LAYERS],
  lineage: GOLDEN as TemplateLineage,
  textEditable: true,
  document: documentFor(BASE_LAYERS, true),
  /** The server's private draft (what draft reads return; draft puts replace it). */
  draft: null as TemplateAuthoringDraft | null,
  artifact: baseArtifact(),
  preparation: basePreparation(),
  /** The last artifact compile returned: artifact reads answer with it. */
  compiled: null as TemplateAuthoringArtifact | null,
  verified: false,
  stage: {
    draftPut: 'resolve',
    compile: 'resolve',
    prepare: 'resolve',
    native: 'resolve',
  } as Record<Stage, StageMode>,
  holds: {} as Partial<Record<Stage, Deferred>>,
  catalog: [] as TemplateRevisionVariant[],
  /** The editor's `revisionId` prop. */
  revisionId: ORIGINAL_REVISION_ID as string | undefined,
  versionId: VERSION,
  userId: 'climb-user-0',
  pickerAssets: defaultPicker(),
  variables: { variables: [], edits: [], parseState: 'parsed' } as TemplateVariablesResponse,
  fonts: [] as unknown[],
  templateVariants: [] as unknown[],
  agentRequests: [] as unknown[],
  /** Agent turns the fake has finished, and the draft commands each one started from. */
  agentTurnsDone: 0,
  preTurnCommands: [] as TemplateAuthoringCommand[],
  /** The layer fields the last agent turn changed, in order. */
  agentFields: [] as string[],
  anchorClicks: [] as Array<{ download: string; href: string }>,
  objectUrls: [] as Blob[],
  fetches: [] as Array<{ url: string; method: string; body: unknown }>,
  /** window.confirm prompts, and what the person answers. */
  confirms: [] as string[],
  confirmAnswer: false,
  nextId: 1,
});
export let state = freshState();
let userSequence = 0;

/** Make `stage` wait until `releaseStage(stage)` (a stage that hangs, or one a check releases). */
export function holdStage(stage: Stage) {
  state.stage[stage] = 'hold';
  state.holds[stage] = deferred();
}
export function releaseStage(stage: Stage) {
  state.stage[stage] = 'resolve';
  state.holds[stage]?.resolve();
}
/** Compile answers with an artifact for the PREVIOUS draft revision (never the current one). */
export function compileReturnsOlderRevision() {
  state.stage.compile = 'older';
}
const gate = async (stage: Stage) => {
  if (state.stage[stage] === 'hold') await state.holds[stage]!.promise;
};
export const newUuid = () => `30000000-0000-4000-8000-${String(state.nextId++).padStart(12, '0')}`;

export function setLayers(
  layers: TemplateEditableLayer[],
  document = documentFor(layers, state.textEditable),
) {
  state.layers = layers;
  state.document = document;
}
/** Adds a PNG image layer (default "Product photo", 320 × 180 footage) the package depends on. */
export function addImageLayer({ name = 'Product photo', width = 320, height = 180 } = {}) {
  const image = { ...IMAGE_LAYER, name };
  const layers = [...BASE_LAYERS.slice(0, 3), image, BASE_LAYERS[3]!];
  const document = documentFor(layers, state.textEditable);
  setLayers(layers, {
    ...document,
    dependencies: [
      {
        footageItemId: IMAGE_FOOTAGE_ID,
        name,
        mediaCode: 'png!',
        footageFramerate: 0,
        originalFile: `media/${name.toLowerCase().replace(/\W+/g, '-')}.png`,
        width,
        height,
        affectedLayers: [{ compId: 63, layerUid: image.layerId }],
        relinkReason: null,
      },
    ],
  } as TemplateAuthoringDocument);
}
/** Lets these layers be multi-selected through the Layers list's "Include … in group" boxes. */
export function allowGrouping(nodeIds: string[]) {
  state.document = {
    ...state.document,
    nodes: state.document.nodes.map((node) =>
      nodeIds.includes(node.nodeId)
        ? { ...node, capabilities: { ...node.capabilities, grouping: true }, groupingReason: null }
        : node,
    ),
  } as TemplateAuthoringDocument;
}

export function persistedDraft(
  revision: number,
  commands: TemplateAuthoringCommand[],
): TemplateAuthoringDraft {
  return {
    scope: { ...authoringScope, baseVersionId: state.versionId },
    sourceChecksum: authoringChecksum,
    requiresReconciliation: false,
    currentSource: {
      templateSourceVersionId: state.versionId,
      templateSourceChecksum: authoringChecksum,
      assetHeadVersionId: state.versionId,
      assetHeadChecksum: authoringChecksum,
    },
    revision,
    commands,
    projectedDocument: projectTemplateAuthoringCommands(state.document, commands),
    updatedAt: '2026-10-11T00:00:00.000Z',
  } as TemplateAuthoringDraft;
}
/** A saved server draft at `revision` holding `commands`. */
export function seedDraft(revision: number, commands: TemplateAuthoringCommand[]) {
  state.draft = persistedDraft(revision, commands);
}
/** `count` saved position edits on the text layer, as a server draft would hold them. */
export const positionCommands = (count: number): TemplateAuthoringCommand[] =>
  Array.from(
    { length: count },
    (_, index) =>
      ({
        type: 'layer.edit',
        nodeId: 'aep:63:114',
        edit: { compId: 63, layerId: 114, x: 110 + index * 5 },
      }) as TemplateAuthoringCommand,
  );

/** A HyperFrames-seeded private workspace (seed fixture from TemplateLayerEditor.test.tsx). */
export function seedHyperframesWorkspace(revision: number) {
  state.document = seedDocumentOf(state.document);
  state.draft = {
    ...persistedDraft(revision, []),
    seed: {
      artifactId: seedWorkspacePackage.artifactId,
      packageChecksum: seedWorkspacePackage.packageChecksum,
      attachedAtRevision: 1,
      sourceRevisionId: seedWorkspacePackage.sourceRevisionId,
      sourceHtmlSha256: seedWorkspacePackage.sourceHtmlSha256,
      extractedSceneSha256: seedWorkspacePackage.extractedSceneSha256,
    },
  } as TemplateAuthoringDraft;
}

/** Verified fixture: package checks, writer readback and native After Effects samples all pass. */
export function enableVerifiedFixture() {
  state.verified = true;
  state.artifact = { ...state.artifact, verification: verificationPassed };
  state.preparation = { ...state.preparation, state: 'review_ready' };
}

/** Golden lineage with an Original variant (revision 1) and one sibling variant. */
export function useGoldenTemplate() {
  state.lineage = GOLDEN;
  const original = variantOf({
    variantId: ORIGINAL_VARIANT_ID,
    name: 'Original',
    original: true,
    parentRevisionId: null,
    revisions: [
      revisionOf({ id: ORIGINAL_REVISION_ID, variantId: ORIGINAL_VARIANT_ID, number: 1 }),
    ],
  });
  const sibling = variantOf({
    variantId: '00000000-0000-4000-8000-000000000213',
    name: 'Bigger labels',
    revisions: [
      revisionOf({
        id: '00000000-0000-4000-8000-000000000214',
        variantId: '00000000-0000-4000-8000-000000000213',
        number: 1,
        parentRevisionId: ORIGINAL_REVISION_ID,
        sourceAssetId: '00000000-0000-4000-8000-000000000215',
        sourceVersionId: '00000000-0000-4000-8000-000000000216',
      }),
    ],
  });
  state.catalog = [original, sibling];
  state.revisionId = ORIGINAL_REVISION_ID;
}

/**
 * Variant lineage: the editor's asset is a variant whose lineage parent is `{ assetId, name }`.
 * The variant's head revision (the one being edited) has number `revisionNumber`.
 */
export function useVariantTemplate({
  name,
  revisionNumber,
  parent,
}: {
  name: string;
  revisionNumber: number;
  parent: { assetId: string; name: string };
}) {
  state.lineage = { role: 'variant', parent };
  const variantId = '00000000-0000-4000-8000-000000000212';
  const revisions = Array.from({ length: revisionNumber }, (_, index) =>
    revisionOf({
      id: `00000000-0000-4000-8000-0000000003${String(index + 1).padStart(2, '0')}`,
      variantId,
      number: index + 1,
      parentRevisionId: index
        ? `00000000-0000-4000-8000-0000000003${String(index).padStart(2, '0')}`
        : ORIGINAL_REVISION_ID,
      sourceVersionId:
        index + 1 === revisionNumber
          ? VERSION
          : `00000000-0000-4000-8000-0000000004${String(index + 1).padStart(2, '0')}`,
    }),
  );
  const variant = variantOf({ variantId, name, revisions });
  const original = variantOf({
    variantId: ORIGINAL_VARIANT_ID,
    name: parent.name,
    original: true,
    parentRevisionId: null,
    revisions: [
      revisionOf({
        id: ORIGINAL_REVISION_ID,
        variantId: ORIGINAL_VARIANT_ID,
        number: 1,
        sourceAssetId: parent.assetId,
        sourceVersionId: '00000000-0000-4000-8000-000000000499',
      }),
    ],
  });
  state.catalog = [variant, original];
  state.revisionId = revisions.at(-1)!.id;
}

// ---------------------------------------------------------------------------------------------
// Spies
// ---------------------------------------------------------------------------------------------
const viewOf = () => {
  const { lineage: _l, designImport: _d, ...view } = inventoryFor(state.layers, state.lineage);
  return view;
};
export const spies = {
  inventories: mock(async () => inventoryFor(state.layers, state.lineage)),
  scenes: mock(async (_b: string, _a: string, _v: string, compId: number | null) => ({
    compId: compId ?? 63,
    svg: SVG,
    warnings: [],
  })),
  previews: mock(async (_assetId: string, request: TemplateLayerPreviewRequest) => ({
    ...viewOf(),
    compId: request.compId ?? 63,
    svg: SVG,
  })),
  revisionPreviews: mock(async (_assetId: string, request: TemplateRevisionPreviewRequest) => ({
    ...viewOf(),
    compId: request.compId ?? 63,
    svg: SVG,
  })),
  saveLayerVariant: mock(async (_assetId: string, request: SaveTemplateLayerVariantRequest) => ({
    assetId: request.saveTo === 'new_variant' ? '00000000-0000-4000-8000-0000000000c1' : ASSET,
    versionId: '00000000-0000-4000-8000-000000000002',
    parseState: 'parsed',
    checksum: 'a'.repeat(64),
  })),
  documentReads: mock(async (_assetId: string, brandId: string, baseVersionId: string) => ({
    ...state.document,
    scope: { ...authoringScope, brandId, baseVersionId },
    sourceHeadVersionId: baseVersionId,
    opaqueSourceRef: state.document.opaqueSourceRef
      ? { ...state.document.opaqueSourceRef, versionId: baseVersionId }
      : state.document.opaqueSourceRef,
  })),
  draftReads: mock(async (_assetId: string, _brandId: string, baseVersionId: string) =>
    state.draft?.scope.baseVersionId === baseVersionId ? structuredClone(state.draft) : null,
  ),
  draftPuts: mock(async (_assetId: string, request: TemplateAuthoringDraftPut) => {
    await gate('draftPut');
    return storeDraft(request);
  }),
  historyWrites: mock(
    async (
      _userId: string,
      _assetId: string,
      _brandId: string,
      _events: TemplateOperationInput[],
    ) => {},
  ),
  compile: mock(async (_assetId: string, request: TemplateAuthoringCompileRequest) => {
    await gate('compile');
    const draftRevision =
      state.stage.compile === 'older' ? request.expectedRevision - 1 : request.expectedRevision;
    const artifact = {
      ...state.artifact,
      draftRevision,
      scope: {
        ...authoringScope,
        brandId: request.brandId,
        baseVersionId: request.baseVersionId,
        ...(request.workingCopyId ? { workingCopyId: request.workingCopyId } : {}),
      },
    } as TemplateAuthoringArtifact;
    state.compiled = artifact;
    return artifact;
  }),
  prepare: mock(
    async (
      _assetId: string,
      _artifactId: string,
      scope: typeof authoringScope,
      request: TemplateAuthoringPreparationRequest,
    ) => {
      await gate('prepare');
      return {
        ...state.preparation,
        scope: state.compiled?.scope ?? { ...authoringScope, ...scope },
        artifactId: request.artifactId,
        draftRevision: request.expectedDraftRevision,
        sourceChecksum: request.sourceChecksum,
        commandDigest: request.commandDigest,
        packageChecksum: request.packageChecksum,
      } as TemplateAuthoringPreparation;
    },
  ),
  nativeRenders: mock(
    async (
      _assetId: string,
      _artifactId: string,
      scope: typeof authoringScope,
      request: TemplateAuthoringNativeRenderRequest,
    ) => {
      await gate('native');
      return {
        renderId: '10000000-0000-4000-8000-000000000303',
        artifactId: state.compiled?.artifactId ?? state.artifact.artifactId,
        scope: state.compiled?.scope ?? { ...authoringScope, ...scope },
        userId: USER,
        draftRevision: request.expectedDraftRevision,
        sourceChecksum: request.sourceChecksum,
        commandDigest: request.commandDigest,
        packageChecksum: request.packageChecksum,
        requestDigest: 'a'.repeat(64),
        engine: state.verified ? 'after-effects' : null,
        state: state.verified ? ('completed' as const) : ('needs_input' as const),
        errorCode: state.verified ? null : 'PRIVATE_NATIVE_RENDER_UNAVAILABLE',
        frames: state.verified
          ? [
              {
                frameId: '10000000-0000-4000-8000-000000000306',
                compId: 63,
                frameIndex: 74,
                frameTimeSeconds: 74 / 30,
                formatId: 'Middle Text line',
                mimeType: 'image/png',
                width: 400,
                height: 300,
                frameRate: { numerator: 30, denominator: 1 },
                checksum: 'b'.repeat(64),
                stale: false,
              },
            ]
          : [],
        updatedAt: '2026-10-11T00:00:00.000Z',
      };
    },
  ),
  artifactReads: mock(async () => ({
    ...(state.compiled ?? state.artifact),
    verification: state.artifact.verification,
  })),
  packageFetches: mock(
    async (_assetId: string, artifact: TemplateAuthoringArtifact, _scope: unknown) =>
      new Blob([`climb-package:${artifact.artifactId}:${artifact.draftRevision}`], {
        type: 'application/octet-stream',
      }),
  ),
  review: mock(async () => ({
    ...(state.compiled ?? state.artifact),
    state: 'reviewed' as const,
    reviewedAt: '2026-10-11T00:00:00.000Z',
  })),
  commit: mock(
    async (
      _assetId: string,
      _artifactId: string,
      _scope: unknown,
      request: TemplateAuthoringArtifactCommit,
    ) => ({
      ...(state.compiled ?? state.artifact),
      state: 'committed' as const,
      commit: {
        assetId: '10000000-0000-4000-8000-000000000304',
        versionId: '10000000-0000-4000-8000-000000000305',
        packageChecksum,
        revisionId: '10000000-0000-4000-8000-000000000306',
        variantId: request.variantId ?? '10000000-0000-4000-8000-000000000307',
        parentRevisionId: request.parentRevisionId,
        expectedHeadRevisionId: request.expectedHeadRevisionId,
      },
    }),
  ),
  sampleFrames: mock(async () => ({
    blob: new Blob(['verified-frame']),
    sha256: 'b'.repeat(64),
    stale: false,
  })),
  fontPreviews: mock(async (_assetId: string, _scope: unknown, font: { sha256: string }) => ({
    fontSha256: font.sha256,
    bytes: new Uint8Array([1, 2, 3]),
    contentType: 'font/woff2',
  })),
  workspacePreviews: mock(
    async (
      _assetId: string,
      _scope: unknown,
      revision: number,
      compId?: number,
    ): Promise<TemplateAuthoringWorkspacePreviewResponse> =>
      ({
        ...viewOf(),
        compId: compId ?? 63,
        svg: SVG,
        artifactId: '10000000-0000-4000-8000-000000000401',
        packageChecksum: '9'.repeat(64),
        draftRevision: revision,
      }) as TemplateAuthoringWorkspacePreviewResponse,
  ),
  stageForForge: mock(async (_revisionId: string, request: { expectedDraftRevision: number }) => {
    seedHyperframesWorkspace(request.expectedDraftRevision + 1);
    return {
      artifact: { artifactId: seedWorkspacePackage.artifactId, purpose: 'workspace_seed' },
      map: {},
    };
  }),
  layerVariants: mock(async () => ({
    lineage: state.lineage,
    variants: [{ assetId: 'v1', name: 'Bigger labels' }],
  })),
  revisionVariants: mock(async (_brandId: string, _assetId: string, _includeArchived?: boolean) =>
    structuredClone(state.catalog),
  ),
  fieldReads: mock(async (): Promise<TemplateVariablesResponse> => state.variables),
  branches: mock(
    async (
      _assetId: string,
      body: { brandId: string; parentRevisionId: string; name: string },
      _userId?: string,
    ) => {
      const parent = state.catalog
        .flatMap((variant) => variant.revisions)
        .find((revision) => revision.id === body.parentRevisionId);
      if (!parent) throw new Error('Unknown parent revision');
      const variantId = newUuid();
      const revision = {
        ...parent,
        id: newUuid(),
        variantId,
        number: 1,
        parentRevisionId: parent.id,
        publications: [],
      } as TemplateRevision;
      state.catalog = [
        ...state.catalog,
        variantOf({
          variantId,
          name: body.name,
          parentRevisionId: parent.id,
          revisions: [revision],
        }),
      ];
      return { replayed: false, revision };
    },
  ),
  workingCopies: mock(
    async (
      templateId: string,
      request: {
        brandId: string;
        variantId: string;
        baseRevisionId: string;
        workingCopyId?: string;
      },
      userId: string,
    ) => {
      const revision = state.catalog
        .flatMap((variant) => variant.revisions)
        .find((item) => item.id === request.baseRevisionId);
      return {
        id: request.workingCopyId ?? '44444444-4444-4444-8444-444444444444',
        brandId: request.brandId,
        principalId: userId,
        templateId,
        variantId: request.variantId,
        baseRevisionId: request.baseRevisionId,
        sourceAssetId: revision?.sourceAssetId ?? ASSET,
        sourceVersionId: revision?.sourceVersionId ?? VERSION,
        sourceChecksum: 'a'.repeat(64),
        createdAt: '2026-10-31T00:00:00Z',
        closedAt: null,
        landedRevisionId: null,
      };
    },
  ),
  downloads: mock(
    async (_request: {
      brandId: string;
      assetId: string;
      fileName: string;
      versionId?: string;
    }) => {},
  ),
  /**
   * The template agent, as the Backend streams it (contracts streaming/forge-agent.ts): with one
   * native layer selected it makes two apply_commands calls, each a property the layer does not
   * lock (move it, or rotate it when its position is locked; then its opacity), as the real agent
   * reads locks before editing. Each saves a draft revision and reports a describeDiff-style summary.
   */
  agent: mock(
    async ({
      request,
      onFrame,
    }: {
      assetId: string;
      request: {
        baseVersionId: string;
        workingCopyId?: string;
        baseDraftRevision: number;
        selection?: { nodeIds: string[] };
      };
      onFrame: (frame: unknown) => void;
      signal?: AbortSignal;
    }) => {
      state.agentRequests.push(structuredClone(request));
      let seq = 0;
      const emit = (type: string, data: unknown) =>
        onFrame({
          eventId: `climb-agent-${state.agentTurnsDone}-${seq}`,
          seq: seq++,
          ts: '2026-11-07T00:00:00.000Z',
          type,
          data,
        });
      const base = state.draft?.revision ?? request.baseDraftRevision;
      state.preTurnCommands = structuredClone(state.draft?.commands ?? []);
      emit('turn_start', { turnId: `climb-turn-${state.agentTurnsDone}`, baseDraftRevision: base });
      const nodeId = request.selection?.nodeIds?.[0];
      const node = state.document.nodes.find((item) => item.nodeId === nodeId);
      if (nodeId?.startsWith('aep:') && node) {
        const [, compId, layerId] = nodeId.split(':').map(Number);
        const locks = (node as { transformLocks?: Record<string, unknown> }).transformLocks ?? {};
        const edits = (
          [
            ['y', 240, 'position'],
            ['rotation', 15, 'rotation'],
            ['opacity', 60, 'opacity'],
          ] as const
        )
          .filter(([, , lock]) => !locks[lock])
          .slice(0, 2);
        state.agentFields = edits.map(([field]) => field);
        for (const [index, [field, value]] of edits.entries()) {
          const toolCallId = `climb-call-${index}`;
          emit('tool_start', { toolCallId, tool: 'apply_commands' });
          storeDraft({
            baseVersionId: request.baseVersionId,
            ...(request.workingCopyId ? { workingCopyId: request.workingCopyId } : {}),
            expectedRevision: state.draft?.revision ?? 0,
            commands: [
              ...(state.draft?.commands ?? []),
              {
                type: 'layer.edit',
                nodeId,
                edit: { compId, layerId, [field]: value },
              } as TemplateAuthoringCommand,
            ],
          });
          emit('tool_result', {
            toolCallId,
            tool: 'apply_commands',
            ok: true,
            summary: `${node.name ?? nodeId} (${field})`,
          });
          emit('draft', {
            revision: state.draft!.revision,
            changedNodeIds: [nodeId],
            createdNodeIds: [],
            deletedNodeIds: [],
          });
          // A real turn spends model time between tool calls; the editor takes each draft in turn.
          await new Promise((done) => setTimeout(done, 400));
        }
      }
      emit('text_delta', { text: 'Done.' });
      emit('done', {
        turnId: `climb-turn-${state.agentTurnsDone}`,
        baseDraftRevision: base,
        finalDraftRevision: state.draft?.revision ?? base,
        steps: 3,
        inputTokens: null,
        outputTokens: null,
      });
      state.agentTurnsDone += 1;
    },
  ),
};

/** The calls a download must never make (C4). */
export const writeSpies = () => ({
  draftPut: spies.draftPuts,
  compile: spies.compile,
  prepare: spies.prepare,
  review: spies.review,
  commit: spies.commit,
  layerVariantSave: spies.saveLayerVariant,
  branch: spies.branches,
});

/** What the server does with a draft write (the person's put or the agent's apply_commands). */
function storeDraft(
  request: Pick<
    TemplateAuthoringDraftPut,
    'baseVersionId' | 'workingCopyId' | 'expectedRevision' | 'commands'
  >,
) {
  state.draft = {
    ...(state.draft?.seed ? { seed: state.draft.seed } : {}),
    scope: {
      ...authoringScope,
      baseVersionId: request.baseVersionId,
      ...(request.workingCopyId ? { workingCopyId: request.workingCopyId } : {}),
    },
    sourceChecksum: authoringChecksum,
    requiresReconciliation: false,
    currentSource: {
      templateSourceVersionId: request.baseVersionId,
      templateSourceChecksum: authoringChecksum,
      assetHeadVersionId: request.baseVersionId,
      assetHeadChecksum: authoringChecksum,
    },
    revision: request.expectedRevision + 1,
    commands: structuredClone(request.commands) as TemplateAuthoringCommand[],
    projectedDocument: projectTemplateAuthoringCommands(state.document, request.commands),
    updatedAt: '2026-10-11T00:00:00.000Z',
  } as TemplateAuthoringDraft;
  return structuredClone(state.draft);
}

// ---------------------------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------------------------
const realSources = { ...(await import('@/lib/library/templateSources')) };
mock.module('@/lib/library/templateSources', () => ({
  ...realSources,
  fetchTemplateLayerInventory: spies.inventories,
  fetchTemplateLayerScene: spies.scenes,
  previewTemplateLayers: spies.previews,
  previewTemplateRevision: spies.revisionPreviews,
  saveTemplateLayerVariant: spies.saveLayerVariant,
  fetchTemplateAuthoringUserId: async () => state.userId,
  fetchTemplateAuthoringDocument: spies.documentReads,
  fetchTemplateAuthoringDraft: spies.draftReads,
  fetchTemplateAuthoringWorkspacePreview: spies.workspacePreviews,
  fetchTemplateAuthoringFontPreview: spies.fontPreviews,
  putTemplateAuthoringDraft: spies.draftPuts,
  appendTemplateAuthoringHistory: spies.historyWrites,
  compileTemplateAuthoring: spies.compile,
  prepareTemplateAuthoringArtifact: spies.prepare,
  requestTemplateAuthoringNativeRender: spies.nativeRenders,
  fetchTemplateAuthoringArtifact: spies.artifactReads,
  fetchTemplateAuthoringArtifactPackage: spies.packageFetches,
  fetchTemplateAuthoringPreparation: async () => ({
    ...state.preparation,
    ...(state.compiled
      ? {
          scope: state.compiled.scope,
          artifactId: state.compiled.artifactId,
          draftRevision: state.compiled.draftRevision,
        }
      : {}),
  }),
  fetchTemplateAuthoringNativeRender: async () => ({
    renderId: '10000000-0000-4000-8000-000000000303',
    artifactId: (state.compiled ?? state.artifact).artifactId,
    scope: (state.compiled ?? state.artifact).scope,
    userId: USER,
    draftRevision: (state.compiled ?? state.artifact).draftRevision,
    sourceChecksum: authoringChecksum,
    commandDigest: state.artifact.commandDigest,
    packageChecksum,
    requestDigest: 'a'.repeat(64),
    engine: null,
    state: 'needs_input' as const,
    errorCode: 'PRIVATE_NATIVE_RENDER_UNAVAILABLE',
    frames: [],
    updatedAt: '2026-10-11T00:00:00.000Z',
  }),
  fetchTemplateAuthoringNativeRenderFrame: spies.sampleFrames,
  reviewTemplateAuthoringArtifact: spies.review,
  commitTemplateAuthoringArtifact: spies.commit,
  fetchPinnedArtworkPreview: async (
    _brandId: string,
    assetRef: { assetId: string; versionId: string; sha256: string },
  ) => {
    const picked = state.pickerAssets.find((item) => item.asset.id === assetRef.assetId);
    const jpeg = picked ? picked.mimeType === 'image/jpeg' : assetRef.assetId.endsWith('103');
    return {
      id: assetRef.versionId,
      assetId: assetRef.assetId,
      checksum: assetRef.sha256,
      mimeType: picked?.mimeType ?? (jpeg ? 'image/jpeg' : 'image/png'),
      fileName: picked?.asset.fileName ?? (jpeg ? 'Pinned.jpg' : 'Pinned.png'),
      width: picked?.width ?? 320,
      height: picked?.height ?? 180,
      signedUrl: jpeg ? '/fixture/pinned-image.jpg' : '/fixture/pinned-image.png',
    };
  },
  fetchTemplateLayerVariants: spies.layerVariants,
  fetchTemplateRevisionVariants: spies.revisionVariants,
  fetchTemplateVariables: spies.fieldReads,
  editableTemplateFonts: async () => state.fonts,
  branchTemplateVersion: spies.branches,
  openTemplateAuthoringWorkingCopy: spies.workingCopies,
  listTemplateAuthoringWorkingCopies: async () => [],
  fetchTemplateVersionCapabilities: async () => ({
    family: 'after_effects',
    branch: true,
    diff: true,
    merge: true,
    revert: true,
    release: true,
    pinnedRender: true,
    reasons: {},
  }),
  fetchTemplateVersionCommits: async () => ({ items: [] }),
  fetchTemplateReleases: async () => ({ items: [], heads: [] }),
  fetchTemplateVersionHistory: async () => ({ items: [], nextCursor: null }),
  fetchTemplateVariants: async () => state.templateVariants,
  fetchTemplateVariantDefaults: async () => [],
  // Template page (from TemplateDetail.test.tsx).
  fetchRenderWorkspaces: async () => [
    {
      id: '77777777-7777-4777-8777-777777777777',
      picinst: 'Continuum_app',
      environmentKey: 'prod',
      clientKey: 'starcraft_b17d81',
      isDefault: true,
    },
  ],
  fetchTemplateFonts: async () => ({
    fonts: [{ family: 'HeadingNow-36CompBold', layers: 4, held: true }],
    missing: 0,
    parseState: 'parsed',
  }),
  pushTemplateFonts: async () => ({ fired: false, families: [], files: [] }),
  saveTemplateVariables: async () => undefined,
  sendTemplateToForge: async () => undefined,
  advanceTemplateForgeRun: async () => undefined,
  previewTemplateRebind: async () => ({
    checksum: 'b'.repeat(64),
    requiresReview: false,
    slots: [],
  }),
  confirmTemplateRebind: async () => undefined,
  repairTemplateText: async () => ({
    filename: 'repaired.aep',
    checksum: 'a'.repeat(64),
    slotKeys: [],
    inlineBase64: 'YWJj',
  }),
  fetchTemplateRun: async () => null,
  fetchTemplateMappingReview: async () => ({
    state: 'ready',
    identityAvailable: true,
    slotCount: 0,
    matchedSlots: 0,
    fields: [],
    unmatchedSlots: [],
    ignoredSlots: [],
  }),
  healTemplateFonts: async () => ({ fromPackage: [], fromGoogle: [], stillMissing: [] }),
  fetchTemplateEvents: async () => [],
  uploadTemplateFontFiles: async () => ({ stored: [], refused: [] }),
}));
mock.module('@/lib/library/assetDownload', () => ({ downloadLibraryAsset: spies.downloads }));
mock.module('@/lib/api/forgeAgent.client', () => ({ streamForgeAgent: spies.agent }));
const realHyperframes = { ...(await import('@/lib/api/hyperframesAgent.client')) };
mock.module('@/lib/api/hyperframesAgent.client', () => ({
  ...realHyperframes,
  stageHyperframesRevisionForForge: spies.stageForForge,
}));
mock.module('@/components/library/editor/LibraryMediaPickerDialog', () => ({
  LibraryMediaPickerDialog: ({
    open,
    onOpenChange,
    onPickAssets,
    copy,
  }: {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    onPickAssets?: (assets: MediaAsset[]) => void;
    copy?: { title: string; description: string; confirm: string };
  }) => (
    <div data-testid="library-media-picker" data-open={String(!!open)}>
      {open ? (
        <div
          role="dialog"
          aria-label={copy?.title ?? 'Library'}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onOpenChange?.(false);
          }}
        >
          <p>{copy?.description}</p>
          <button
            type="button"
            onClick={() => {
              onOpenChange?.(false);
            }}
          >
            Cancel
          </button>
          {state.pickerAssets.map((item) => (
            <button
              key={item.button}
              type="button"
              onClick={() => {
                onPickAssets?.([item.asset]);
                onOpenChange?.(false);
              }}
            >
              {item.button}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  ),
}));
/** Adds a picker choice: a versioned Library PNG of the given size. Returns its asset id. */
export function addPickerImage(button: string, width: number, height: number) {
  const id = newUuid();
  state.pickerAssets.push({
    button,
    width,
    height,
    mimeType: 'image/png',
    asset: {
      id,
      brandId: BRAND,
      kind: 'image',
      mimeType: 'image/png',
      fileName: `${button}.png`,
      title: button,
      width,
      height,
      headVersionId: newUuid(),
      checksum: '7'.repeat(64),
    } as MediaAsset,
  });
  return id;
}

// ---------------------------------------------------------------------------------------------
// Browser stubs: IndexedDB (from TemplateLayerEditor.test.tsx), no network, download spies.
// ---------------------------------------------------------------------------------------------
const privateDraftStores = new Map<string, Map<IDBValidKey, unknown>>();
const privateDraftTestDatabase = {
  objectStoreNames: { contains: (name: string) => privateDraftStores.has(name) },
  createObjectStore(name: string) {
    privateDraftStores.set(name, new Map());
    return {};
  },
  transaction(name: string) {
    const transaction: IDBTransaction = {
      db: undefined as never,
      durability: 'default',
      error: null,
      mode: 'readonly',
      objectStoreNames: {} as DOMStringList,
      onabort: null,
      oncomplete: null,
      onerror: null,
      abort: () => {},
      commit: () => {},
      objectStore: () => {
        if (!privateDraftStores.has(name)) privateDraftStores.set(name, new Map());
        const store = privateDraftStores.get(name)!;
        const request = <T,>(result: T): IDBRequest<T> => {
          const pending = {
            result,
            error: null,
            source: null,
            transaction,
            readyState: 'done',
            onsuccess: null,
            onerror: null,
          } as unknown as IDBRequest<T>;
          queueMicrotask(() => {
            pending.onsuccess?.(new Event('success') as unknown as IDBRequestEventMap['success']);
            transaction.oncomplete?.(
              new Event('complete') as unknown as IDBTransactionEventMap['complete'],
            );
          });
          return pending;
        };
        return {
          get: (key: IDBValidKey) => request(store.get(key)),
          getAll: () => request([...store.values()]),
          put(value: { id?: IDBValidKey }, key?: IDBValidKey) {
            const id = key ?? value.id;
            if (id !== undefined) store.set(id, structuredClone(value));
            return request(id);
          },
          delete(key: IDBValidKey) {
            store.delete(key);
            return request(undefined);
          },
        } as unknown as IDBObjectStore;
      },
    };
    return transaction;
  },
  close() {},
};
const privateDraftTestIndexedDb = {
  open() {
    const request = {
      result: privateDraftTestDatabase,
      error: null,
      onupgradeneeded: null,
      onsuccess: null,
      onerror: null,
    } as unknown as IDBOpenDBRequest;
    queueMicrotask(() => {
      request.onupgradeneeded?.(new Event('upgradeneeded') as unknown as IDBVersionChangeEvent);
      request.onsuccess?.(new Event('success') as unknown as IDBRequestEventMap['success']);
    });
    return request;
  },
} as unknown as IDBFactory;

const originals = {
  indexedDB: globalThis.indexedDB,
  fetch: globalThis.fetch,
  createObjectURL: URL.createObjectURL,
  revokeObjectURL: URL.revokeObjectURL,
  confirm: globalThis.window?.confirm,
};
const anchorPrototype = (
  globalThis.window as unknown as { HTMLAnchorElement: { prototype: HTMLAnchorElement } }
).HTMLAnchorElement.prototype;
const originalAnchorClick = anchorPrototype.click;

export function resetHarness() {
  state = freshState();
  state.userId = `climb-user-${++userSequence}`;
  for (const spy of Object.values(spies)) spy.mockClear();
  privateDraftStores.clear();
  globalThis.localStorage?.clear();
  globalThis.sessionStorage?.clear();
}

/** Call once at the top level of every check file. */
export function installHarness() {
  // A failed query reports its message, not a dump of the whole editor DOM.
  configure({ getElementError: (message) => new Error(message ?? 'element not found') });
  beforeEach(() => {
    resetHarness();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: privateDraftTestIndexedDb,
    });
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      let body: unknown = init?.body;
      if (typeof body === 'string')
        try {
          body = JSON.parse(body);
        } catch {
          /* keep text */
        }
      state.fetches.push({ url, method: init?.method ?? 'GET', body });
      throw new TypeError('climb harness: network is disabled');
    }) as typeof fetch;
    URL.createObjectURL = ((blob: Blob) => {
      state.objectUrls.push(blob);
      return `blob:climb/${state.objectUrls.length}`;
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => {};
    globalThis.window.confirm = (message?: string) => {
      state.confirms.push(String(message ?? ''));
      return state.confirmAnswer;
    };
    anchorPrototype.click = function climbAnchorClick(this: HTMLAnchorElement) {
      state.anchorClicks.push({
        download: this.getAttribute('download') ?? this.download ?? '',
        href: this.getAttribute('href') ?? '',
      });
    };
  });
  afterEach(() => {
    cleanup();
    for (const stage of Object.keys(state.holds) as Stage[]) state.holds[stage]?.resolve();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: originals.indexedDB,
    });
    globalThis.fetch = originals.fetch;
    URL.createObjectURL = originals.createObjectURL;
    URL.revokeObjectURL = originals.revokeObjectURL;
    if (originals.confirm) globalThis.window.confirm = originals.confirm;
    anchorPrototype.click = originalAnchorClick;
  });
}
