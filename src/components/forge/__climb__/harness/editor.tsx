// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// Climb harness: renders the Forge layer editor (TemplateLayerEditor) against the fake backend.
// Mirrors `editor()` from TemplateLayerEditor.test.tsx. Not a spec.
import { expect, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TemplateLayerEditor } from '../../TemplateLayerEditor';
import { ASSET, AUTHORING_PARSE, BRAND, spies, state } from './backend';

export const WAIT = { timeout: 3000 };

export function renderEditor({ hyperframesRevisionId }: { hyperframesRevisionId?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onOpenVariant = mock((_id: string) => {});
  const onSaved = mock(async () => {});
  const view = render(
    <QueryClientProvider client={client}>
      <TemplateLayerEditor
        brandId={BRAND}
        assetId={ASSET}
        versionId={state.versionId}
        revisionId={state.revisionId}
        name={state.templateName}
        parse={AUTHORING_PARSE as never}
        active
        onSaved={onSaved}
        onOpenVariant={onOpenVariant}
        hyperframesRevisionId={hyperframesRevisionId}
      />
    </QueryClientProvider>,
  );
  return { view, client, onOpenVariant, onSaved };
}

/** The editor is mounted and its layer list is on screen (sanity). */
export async function editorMounted(layerName = 'MENOS DE 2.5') {
  const list = await screen.findByRole('list', { name: 'Layers' }, WAIT);
  await waitFor(() => expect(list.textContent).toContain(layerName), WAIT);
  return list;
}

/** Waits until the private draft has loaded (the editor's controls accept input). */
export async function draftReady() {
  await editorMounted();
  await waitFor(() => expect(spies.draftReads).toHaveBeenCalled(), WAIT);
}

/** Retypes the selected text layer through the inspector's text field. */
export async function editText(value: string) {
  const field = (await screen.findByLabelText('Layer text content', {}, WAIT)) as HTMLInputElement;
  await waitFor(() => expect(field.disabled).toBe(false), WAIT);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

/** Moves the selected layer through the inspector's Position X field. */
export async function editPositionX(value: number) {
  const field = (await screen.findByLabelText('Position X', {}, WAIT)) as HTMLInputElement;
  await waitFor(() => expect(field.disabled).toBe(false), WAIT);
  fireEvent.change(field, { target: { value: String(value) } });
  fireEvent.blur(field);
}

/** Selects a layer by clicking its row in the Layers list. */
export async function selectLayer(name: string) {
  const list = await editorMounted();
  const row = [...list.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === name,
  );
  if (!row) throw new Error(`climb harness: no layer row named ${name}`);
  fireEvent.click(row);
  await waitFor(() => expect(row.getAttribute('aria-pressed')).toBe('true'), WAIT);
}

/** The server draft revision after the last put, once the put has landed with ≥1 command. */
export async function draftSaved(minRevision = 1) {
  await waitFor(() => {
    expect(spies.draftPuts).toHaveBeenCalled();
    expect(state.draft?.commands.length ?? 0).toBeGreaterThan(0);
    expect(state.draft!.revision).toBeGreaterThanOrEqual(minRevision);
  }, WAIT);
  return state.draft!.revision;
}

/** The background stage reached ready-to-publish evidence: compile (for `revision`, when given),
 *  prepare and native render ran. */
export async function stageSettledVerified(revision?: number) {
  await waitFor(() => expect(spies.compile).toHaveBeenCalled(), WAIT);
  if (revision !== undefined)
    await waitFor(() => expect(state.compiled?.draftRevision).toBe(revision), WAIT);
  await waitFor(() => expect(spies.prepare).toHaveBeenCalled(), WAIT);
  await waitFor(() => expect(spies.nativeRenders).toHaveBeenCalled(), WAIT);
  await waitFor(() => expect(spies.artifactReads).toHaveBeenCalled(), WAIT);
  await settle();
}

export const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));
