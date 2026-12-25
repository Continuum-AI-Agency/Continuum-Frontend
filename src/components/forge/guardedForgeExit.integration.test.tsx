import { afterEach, describe, expect, mock, test } from 'bun:test';
import type {
  SaveTemplateLayerVariantRequest,
  TemplateEditableLayer,
  TemplateLayerInventoryResponse,
} from '@continuum/contracts';

const layer: TemplateEditableLayer = {
  compId: 63,
  comp: 'Main',
  layerId: 114,
  name: 'Headline',
  kind: 'text',
  visible: true,
  visibilityReason: null,
  textReason: null,
  text: 'Hello',
  font: null,
  fontSize: 40,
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
};
const inventory: TemplateLayerInventoryResponse = {
  compId: 63,
  comps: [{ id: 63, name: 'Main', orderReason: null }],
  layers: [layer],
  warnings: [],
  lineage: { role: 'golden', parent: null },
  designImport: false,
};
const savedLayers: SaveTemplateLayerVariantRequest[] = [];
const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text data-layer-id="114">Hello</text></svg>';
const library = { ...(await import('@/lib/library/templateSources')) };
mock.module('@/lib/library/templateSources', () => ({
  ...library,
  fetchTemplateLayerInventory: async () => inventory,
  fetchTemplateLayerScene: async (
    _brand: string,
    _asset: string,
    _version: string,
    compId: number | null,
  ) => ({
    compId: compId ?? 63,
    svg,
    warnings: [],
  }),
  previewTemplateLayers: async (_asset: string, request: { compId: number | null }) => ({
    ...inventory,
    compId: request.compId ?? 63,
    svg,
  }),
  saveTemplateLayerVariant: async (_asset: string, request: SaveTemplateLayerVariantRequest) => {
    savedLayers.push(request);
    return {
      assetId: 'new-variant',
      versionId: 'new-version',
      parseState: 'parsed',
      checksum: 'a'.repeat(64),
    };
  },
  fetchTemplateLayerVariants: async () => ({ lineage: inventory.lineage, variants: [] }),
  fetchTemplateVariables: async () => ({ variables: [] }),
  editableTemplateFonts: async () => [],
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { TemplateLayerEditor } from './TemplateLayerEditor';
import { useForgeExitGuard } from './useForgeExitGuard';

const BRAND = '00000000-0000-4000-8000-000000000001';
const ASSET = '00000000-0000-4000-8000-000000000002';
const VERSION = '00000000-0000-4000-8000-000000000003';
const CLIENT = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function GuardedEditor() {
  const guard = useForgeExitGuard();
  const [active, setActive] = useState(true);
  return (
    <QueryClientProvider client={CLIENT}>
      <TemplateLayerEditor
        brandId={BRAND}
        assetId={ASSET}
        versionId={VERSION}
        name="Promo"
        active={active}
        onSaved={async () => {}}
        onOpenVariant={() => {
          document.body.dataset.openedVariant = 'yes';
        }}
        onDraftChange={guard.onDraftChange}
      />
      <button type="button" onClick={() => setActive(false)}>
        Switch inner tab
      </button>
      <button
        type="button"
        onClick={() =>
          guard.runGuarded(() => {
            document.body.dataset.exited = 'yes';
          })
        }
      >
        Leave Forge
      </button>
      {guard.dialog}
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  savedLayers.length = 0;
  delete document.body.dataset.exited;
  delete document.body.dataset.openedVariant;
});

describe('Forge editor exit guard integration', () => {
  test('saves the dirty golden source draft and leaves without opening the new variant', async () => {
    render(<GuardedEditor />);
    fireEvent.change(await screen.findByLabelText('Position X'), { target: { value: '140' } });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save as variant' })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Switch inner tab' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave Forge' }));
    expect(document.body.dataset.exited).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save as a new variant' }));
    await waitFor(() => expect(document.body.dataset.exited).toBe('yes'));
    expect(document.body.dataset.openedVariant).toBeUndefined();
    expect(savedLayers[0]?.saveTo).toBe('new_variant');
    expect(savedLayers[0]?.name).toBe('Promo variant');
  });
});
