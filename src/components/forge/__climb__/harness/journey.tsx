// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// Climb harness (rubric v2): one case = one template state, judged on every surface that state
// reaches — the editor in that state, the same family's Variants panel and its template page on a
// read-only revision, an agent request with one layer selected, and an image swap. `journey()`
// registers the case's `[case] [claim]` tests from its spec; the claims themselves are claims.ts.
// Not a spec.
import { expect, test } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  ASSET,
  addImageLayer,
  addPickerImage,
  compileReturnsOlderRevision,
  enableVerifiedFixture,
  GOLDEN,
  holdStage,
  installHarness,
  positionCommands,
  releaseStage,
  revisionOf,
  seedDraft,
  seedHyperframesWorkspace,
  spies,
  state,
  TEMPLATE_ID,
  VERSION,
  variantOf,
} from './backend';
import {
  checkAgentCarriesSelection,
  checkAgentExplainsChanges,
  checkAgentNamesSelection,
  checkAgentTurnUndo,
  checkChangeList,
  checkDiscardConfirms,
  checkDownloadEdited,
  checkDownloadOriginal,
  checkDownloadsWriteNothing,
  checkEditedFileName,
  checkEditedNotStaleAfterTurn,
  checkEditedPreparing,
  checkNamesOriginal,
  checkNamesVariant,
  checkOriginalStaysUnchanged,
  checkPublishedRowsDownload,
  checkReplaceImageAnySize,
  checkStageStatus,
  checkUndoOneChange,
  runAgentTurn,
  T,
} from './claims';
import { checkEditAsNewVariant, openEditLayersTab, pageSource, renderTemplatePage } from './detail';
import {
  draftReady,
  draftSaved,
  editorMounted,
  editPositionX,
  editText,
  renderEditor,
  settle,
  stageSettledVerified,
  WAIT,
} from './editor';
import { writeDump, writeHtml } from './screen';
import { renderVariantsPanel } from './variants';

/** Template kinds the fixtures support. */
const KINDS = {
  /** An uploaded After Effects project. */
  ae: {
    family: 'after_effects',
    sourceKind: 'after_effects',
    packageFilename: 'edited-template.aep',
  },
  /** An uploaded After Effects package (ZIP with footage). */
  package: {
    family: 'after_effects_package',
    sourceKind: 'after_effects',
    packageFilename: 'edited-package.zip',
  },
  /** An After Effects template whose private workspace is a HyperFrames seed. */
  seed: {
    family: 'after_effects',
    sourceKind: 'after_effects',
    packageFilename: 'workspace-package.zip',
  },
  /** A Photoshop design import (layers read from a PSD). */
  design: { family: 'photoshop', sourceKind: 'photoshop', packageFilename: 'edited-design.psd' },
} as const;

export type Journey = {
  id: string;
  kind: keyof typeof KINDS;
  lineage: 'golden' | 'variant';
  /** fresh: no edit · ready: edited, package for that revision · none: edited, no package yet · older: edited, only an older revision's package. */
  progress: 'fresh' | 'ready' | 'none' | 'older';
  templateName: string;
  /** Variant cases: the variant being edited, its head revision number (≥ 2) and its lineage parent. */
  variant?: { name: string; revision: number; parentName: string };
  /** A saved server draft before the case's own edit (non-seed kinds). */
  saved?: { revision: number; commands: number };
  /** The case's edit through the inspector. */
  edit?: { text: string } | { x: number };
  image: { name: string; width: number; height: number };
  /** The replacement Library image; its size differs from the image layer's. */
  pick: { width: number; height: number };
  /** The one layer selected for the agent request, and its node id. */
  agent: { layer: string; nodeId: string };
  /** Ready cases: which stage C11 also watches between saving and ready-to-publish. */
  watch?: 'compile' | 'prepare' | 'prepare+native';
};

const uuid = (prefix: string, n: number) =>
  `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The template family the case's surfaces share: ids, revisions and its read-only revision. */
function familyOf(j: Journey) {
  const kind = KINDS[j.kind];
  const page = (assetId: string, versionId: string, displayName: string) =>
    pageSource({ assetId, versionId, displayName, family: kind.family });
  const originalVariantId = uuid('41000000', 1);
  const originalRevisionId = uuid('41000000', 2);
  const parentAssetId = uuid('42000000', 1);
  const siblingId = uuid('43000000', 1);
  if (j.lineage === 'golden') {
    const originalRevision = revisionOf({
      id: originalRevisionId,
      variantId: originalVariantId,
      number: 1,
      sourceAssetId: ASSET,
      sourceVersionId: VERSION,
      source: page(ASSET, VERSION, j.templateName),
    });
    const siblingRevisions = [1, 2].map((number) =>
      revisionOf({
        id: uuid('43000000', 10 + number),
        variantId: siblingId,
        number,
        parentRevisionId: number === 1 ? originalRevisionId : uuid('43000000', 11),
        sourceAssetId: uuid('43000000', 2),
        sourceVersionId: uuid('43000000', 20 + number),
        source: page(
          uuid('43000000', 2),
          uuid('43000000', 20 + number),
          `${j.templateName} · Away`,
        ),
      }),
    );
    const catalog = [
      variantOf({
        variantId: originalVariantId,
        name: 'Original',
        original: true,
        parentRevisionId: null,
        revisions: [originalRevision],
        templateId: TEMPLATE_ID,
        sourceKind: kind.sourceKind,
      }),
      variantOf({
        variantId: siblingId,
        name: `${j.templateName} · Away`,
        parentRevisionId: originalRevisionId,
        revisions: siblingRevisions,
        publishedHeadRevisionId: siblingRevisions[1].id,
        templateId: TEMPLATE_ID,
        sourceKind: kind.sourceKind,
      }),
    ];
    return {
      catalog,
      editorRevisionId: originalRevisionId,
      readOnly: originalRevision,
      published: [
        {
          variantId: siblingId,
          sourceAssetId: siblingRevisions[1].sourceAssetId,
          sourceVersionId: siblingRevisions[1].sourceVersionId,
        },
      ],
      lineage: GOLDEN,
      original: { assetId: ASSET, versionId: VERSION },
    };
  }
  const { name, revision: head, parentName } = j.variant!;
  const variantId = uuid('44000000', 1);
  const originalRevision = revisionOf({
    id: originalRevisionId,
    variantId: originalVariantId,
    number: 1,
    sourceAssetId: parentAssetId,
    sourceVersionId: uuid('42000000', 2),
    source: page(parentAssetId, uuid('42000000', 2), parentName),
  });
  const revisions = Array.from({ length: head }, (_, index) => {
    const number = index + 1;
    const versionId = number === head ? VERSION : uuid('44000000', 20 + number);
    return revisionOf({
      id: uuid('44000000', 100 + number),
      variantId,
      number,
      parentRevisionId: number === 1 ? originalRevisionId : uuid('44000000', 100 + number - 1),
      sourceAssetId: ASSET,
      sourceVersionId: versionId,
      source: page(ASSET, versionId, name),
    });
  });
  const published = revisions[head - 2];
  const catalog = [
    variantOf({
      variantId,
      name,
      parentRevisionId: originalRevisionId,
      revisions,
      publishedHeadRevisionId: published.id,
      templateId: TEMPLATE_ID,
      sourceKind: kind.sourceKind,
    }),
    variantOf({
      variantId: originalVariantId,
      name: parentName,
      original: true,
      parentRevisionId: null,
      revisions: [originalRevision],
      templateId: TEMPLATE_ID,
      sourceKind: kind.sourceKind,
    }),
  ];
  return {
    catalog,
    editorRevisionId: revisions[head - 1].id,
    readOnly: revisions[0],
    published: [
      {
        variantId,
        sourceAssetId: published.sourceAssetId,
        sourceVersionId: published.sourceVersionId,
      },
    ],
    lineage: { role: 'variant', parent: { assetId: parentAssetId, name: parentName } },
    original: { assetId: parentAssetId },
  };
}

let designImport = false;
/** Puts the fake backend into the case's template state (before the editor renders). */
function arrange(j: Journey) {
  const family = familyOf(j);
  state.templateName = j.templateName;
  state.lineage = family.lineage;
  state.catalog = family.catalog;
  state.revisionId = family.editorRevisionId;
  state.artifact = { ...state.artifact, filename: KINDS[j.kind].packageFilename };
  addImageLayer(j.image);
  if (j.kind === 'design' && !designImport) {
    // The layer inventory reports a design import; the wrapper outlives resetHarness() (mockClear).
    const inventory = spies.inventories.getMockImplementation();
    designImport = true;
    spies.inventories.mockImplementation(async (...args) => ({
      ...(await inventory(...args)),
      designImport: true,
    }));
  }
  if (j.kind === 'seed') seedHyperframesWorkspace(j.saved?.revision ?? 2);
  else if (j.saved) seedDraft(j.saved.revision, positionCommands(j.saved.commands));
  if (j.progress === 'ready') enableVerifiedFixture();
  if (j.progress === 'none') holdStage('compile');
  if (j.progress === 'older') compileReturnsOlderRevision();
  return family;
}
const savedRevision = (j: Journey) =>
  j.kind === 'seed' ? (j.saved?.revision ?? 2) : (j.saved?.revision ?? 0);

async function applyEdit(j: Journey) {
  if (!j.edit) return;
  if ('text' in j.edit) await editText(j.edit.text);
  else await editPositionX(j.edit.x);
}

/** Renders the editor and brings it to the case's state. Returns the draft revision. */
export async function arriveInEditor(j: Journey) {
  const family = arrange(j);
  renderEditor();
  await draftReady();
  await editorMounted(j.image.name);
  if (j.progress === 'fresh') {
    await settle(500);
    return { family, revision: savedRevision(j) };
  }
  await applyEdit(j);
  const revision = await draftSaved(savedRevision(j) + 1);
  if (j.progress === 'ready') await stageSettledVerified(revision);
  else {
    await waitFor(
      () =>
        expect(
          spies.compile.mock.calls.some(([, request]) => request.expectedRevision === revision),
        ).toBe(true),
      WAIT,
    );
    await settle(500);
  }
  return { family, revision };
}

const compiledFor = (revision: () => number) => () =>
  waitFor(
    () =>
      expect(
        spies.compile.mock.calls.some(([, request]) => request.expectedRevision === revision()),
      ).toBe(true),
    WAIT,
  );
const preparedFor = (revision: () => number) => () =>
  waitFor(
    () =>
      expect(
        spies.prepare.mock.calls.some(
          ([, , , request]) => request.expectedDraftRevision === revision(),
        ),
      ).toBe(true),
    WAIT,
  );
const renderedFor = (revision: () => number) => () =>
  waitFor(
    () =>
      expect(
        spies.nativeRenders.mock.calls.some(
          ([, , , request]) => request.expectedDraftRevision === revision(),
        ),
      ).toBe(true),
    WAIT,
  );

/** C11: drives the case's edit through each stage and checks the one status that names it. */
async function stageJourney(j: Journey) {
  arrange(j);
  renderEditor();
  await draftReady();
  await editorMounted(j.image.name);
  // An older case's saved draft compiles first (answered for an older revision); then the edit's stages.
  if (j.progress === 'older' && j.kind !== 'seed' && j.saved?.commands) {
    await waitFor(() => expect(spies.compile).toHaveBeenCalled(), WAIT);
    await settle();
  }
  holdStage('draftPut');
  if (j.progress !== 'ready') holdStage('compile');
  const watch = j.watch ?? 'prepare';
  if (j.progress === 'ready') {
    if (watch === 'compile') holdStage('compile');
    else holdStage('prepare');
    if (watch === 'prepare+native') holdStage('native');
  }
  await applyEdit(j);
  const revision = () => state.draft?.revision ?? 0;
  const points = [
    {
      stage: 'saving',
      enter: () => waitFor(() => expect(spies.draftPuts).toHaveBeenCalled(), WAIT),
    },
  ];
  if (j.progress !== 'ready') {
    points.push({
      stage: 'checking',
      enter: async () => {
        releaseStage('draftPut');
        await compiledFor(revision)();
        await settle();
      },
    });
  } else if (watch === 'compile') {
    points.push({
      stage: 'checking',
      enter: async () => {
        releaseStage('draftPut');
        await compiledFor(revision)();
        await settle();
      },
    });
    points.push({
      stage: 'readyToPublish',
      enter: async () => {
        releaseStage('compile');
        await waitFor(() => expect(spies.artifactReads).toHaveBeenCalled(), WAIT);
        await settle();
      },
    });
  } else {
    points.push({
      stage: 'checking',
      enter: async () => {
        releaseStage('draftPut');
        await preparedFor(revision)();
        await settle();
      },
    });
    if (watch === 'prepare+native')
      points.push({
        stage: 'waitingForAfterEffects',
        enter: async () => {
          releaseStage('prepare');
          await renderedFor(revision)();
          await settle();
        },
      });
    points.push({
      stage: 'readyToPublish',
      enter: async () => {
        releaseStage('prepare');
        releaseStage('native');
        await waitFor(() => expect(spies.artifactReads).toHaveBeenCalled(), WAIT);
        await settle();
      },
    });
  }
  await checkStageStatus(points);
}

/** Selects a layer by its row in the Layers list (editor.selectLayer expects the unedited text layer). */
export async function selectLayer(name: string) {
  const list = await screen.findByRole('list', { name: 'Layers' }, WAIT);
  let row: HTMLElement | undefined;
  await waitFor(() => {
    row = [...list.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === name,
    );
    if (!row) throw new Error(`climb harness: no layer row named ${name}`);
  }, WAIT);
  fireEvent.click(row!);
  await waitFor(() => expect(row!.getAttribute('aria-pressed')).toBe('true'), WAIT);
}

/** Registers the case's tests: sanity, dump, and every claim that applies to its state. */
export function journey(j: Journey) {
  installHarness();
  const edited = j.progress !== 'fresh';
  const name = (claim: string, what: string) => `[${j.id}] [${claim}] ${what}`;

  test(
    name(
      'sanity',
      'the editor reaches the case state; the family’s Variants panel and template page render',
    ),
    async () => {
      const { family, revision } = await arriveInEditor(j);
      if (j.kind === 'seed') expect(state.draft?.seed).toBeTruthy();
      if (j.progress === 'ready') expect(state.compiled?.draftRevision).toBe(revision);
      if (j.progress === 'none') expect(state.compiled).toBeNull();
      if (j.progress === 'older') expect(state.compiled?.draftRevision).toBe(revision - 1);
      await selectLayer(j.agent.layer);
      await selectLayer(j.image.name);
      cleanup();
      renderVariantsPanel(family.catalog, ASSET, VERSION);
      await waitFor(
        () =>
          expect(
            document.querySelector(`[data-variant="${family.published[0].variantId}"]`),
          ).toBeTruthy(),
        WAIT,
      );
      await screen.findAllByText(/^Published · Revision \d/, {}, WAIT);
      cleanup();
      renderTemplatePage({ source: family.readOnly.source, revisionId: family.readOnly.id });
      await openEditLayersTab();
      writeHtml(`${j.id}.page`);
    },
    T,
  );
  test(
    name('dump', 'editor main screen once the state settles'),
    async () => {
      await arriveInEditor(j);
      writeDump(j.id);
    },
    T,
  );
  // Rubric v3: one agent turn on the case's agent layer (backend.tsx: move, then opacity).
  const agentTurn = async () => {
    const arrived = await arriveInEditor(j);
    await selectLayer(j.agent.layer);
    await runAgentTurn();
    return arrived;
  };
  test(
    name('dump-agent', 'editor screen after one agent turn'),
    async () => {
      await agentTurn();
      writeDump(`${j.id}.agent`);
    },
    T,
  );
  test(
    name('A1', 'the agent pane says in plain words what the turn changed'),
    async () => {
      await agentTurn();
      await checkAgentExplainsChanges(j.agent.layer);
    },
    T,
  );
  test(name('A2', 'one control reverts the whole agent turn'), async () => {
    await checkAgentTurnUndo(async () => {
      await agentTurn();
    });
  }, 90_000);
  test(
    name('A3', 'the agent input names the selected layer'),
    async () => {
      await arriveInEditor(j);
      await selectLayer(j.agent.layer);
      await checkAgentNamesSelection(j.agent.layer);
    },
    T,
  );
  test(
    name('A4', 'after a turn, Download edited… never serves the pre-turn file'),
    async () => {
      await agentTurn();
      await checkEditedNotStaleAfterTurn();
    },
    T,
  );
  test(
    name('V1', 'one click lists the draft’s changes against its starting revision'),
    async () => {
      await arriveInEditor(j);
      await checkChangeList();
    },
    T,
  );

  test(
    name('C1', 'Download original… downloads the golden source'),
    async () => {
      const { family } = await arriveInEditor(j);
      await checkDownloadOriginal(family.original);
    },
    T,
  );
  test(
    name('C6', 'every published revision row in the family’s Variants panel has Download…'),
    async () => {
      const family = arrange(j);
      renderVariantsPanel(family.catalog, ASSET, VERSION);
      await checkPublishedRowsDownload(family.published);
    },
    T,
  );
  test(
    name('C8', 'the main screen names what is being edited'),
    async () => {
      await arriveInEditor(j);
      if (j.lineage === 'golden') await checkNamesOriginal();
      else await checkNamesVariant(j.variant!.name, j.variant!.revision);
    },
    T,
  );
  test(
    name('C9', 'a read-only revision of the family offers Edit as new variant, in place'),
    async () => {
      const family = arrange(j);
      renderTemplatePage({ source: family.readOnly.source, revisionId: family.readOnly.id });
      await checkEditAsNewVariant();
    },
    T,
  );
  test(
    name('C12', 'the agent request carries the one selected layer'),
    async () => {
      await arriveInEditor(j);
      await selectLayer(j.agent.layer);
      await checkAgentCarriesSelection([j.agent.nodeId]);
    },
    T,
  );
  test(
    name('C13', 'Replace image takes a differently sized Library image into the draft'),
    async () => {
      await arriveInEditor(j);
      const pick = `Pick Library image ${j.pick.width} × ${j.pick.height}`;
      const assetId = addPickerImage(pick, j.pick.width, j.pick.height);
      await selectLayer(j.image.name);
      await checkReplaceImageAnySize({ pick, assetId });
    },
    T,
  );

  if (j.lineage === 'golden')
    test(
      name('C7', 'says the original stays unchanged and publishing makes a new variant'),
      async () => {
        await arriveInEditor(j);
        await checkOriginalStaysUnchanged();
      },
      T,
    );

  if (edited) {
    test(
      name('V2', 'the change list undoes one layer’s changes and keeps the rest'),
      async () => {
        await agentTurn();
        await checkUndoOneChange(j.agent);
      },
      T,
    );
    test(name(
      'C10',
      'discard asks first, then writes an empty draft at the current revision',
    ), async () => {
      await checkDiscardConfirms(async () => {
        await arriveInEditor(j);
      });
    }, 90_000);
    test(
      name('C11', 'one status names each stage as the edit moves through them'),
      () => stageJourney(j),
      T,
    );
  }

  if (j.progress === 'ready') {
    test(
      name('C2', 'Download edited… fetches this revision’s package and starts a download'),
      async () => {
        const { revision } = await arriveInEditor(j);
        await checkDownloadEdited(revision);
      },
      T,
    );
    test(
      name('C4', 'neither download writes anything'),
      async () => {
        await arriveInEditor(j);
        await checkDownloadsWriteNothing();
      },
      T,
    );
    test(
      name('C5', 'the edited file is named for the template and r<N>, with the package extension'),
      async () => {
        const { revision } = await arriveInEditor(j);
        const download = await checkDownloadEdited(revision);
        checkEditedFileName(download, {
          templateName: j.templateName,
          revision,
          packageFilename: KINDS[j.kind].packageFilename,
        });
      },
      T,
    );
  }
  if (j.progress === 'none' || j.progress === 'older')
    test(
      name('C3', 'Download edited… is disabled, says it is preparing, and fetches nothing'),
      async () => {
        await arriveInEditor(j);
        await checkEditedPreparing();
      },
      T,
    );
}
