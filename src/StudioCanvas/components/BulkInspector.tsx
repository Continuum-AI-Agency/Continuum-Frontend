'use client';

// Several nodes of one type, edited as one (Weave's bulk panel). The node type's own
// section renders against the first node; a field whose value differs across the
// selection shows "Mixed", and a value chosen there is written to every node through the
// same coerced write path a single edit takes, as one undo step.

import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useMemo } from 'react';
import { useNodeConfigPatch } from '../hooks/useNodeConfigPatch';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { BULK_EDITABLE_TYPES, ConfigSection } from './inspector/ConfigSection';
import { MixedFieldsProvider } from './inspector/controls';

const sameValue = (a: unknown, b: unknown): boolean =>
  Object.is(a, b) ||
  (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

/** The data fields whose value is not the same on every node. */
export function mixedFields(datas: readonly Record<string, unknown>[]): Set<string> {
  const keys = new Set(datas.flatMap((data) => Object.keys(data)));
  const [first, ...rest] = datas;
  return new Set(
    [...keys].filter((key) => rest.some((data) => !sameValue(first?.[key], data[key]))),
  );
}

/** The one type every node in the selection shares and the bulk panel can edit, or null. */
export function bulkEditableType(nodes: readonly StudioNode[]): string | null {
  const type = nodes[0]?.type;
  if (nodes.length < 2 || !type || !BULK_EDITABLE_TYPES.has(type)) return null;
  return nodes.every((node) => node.type === type) ? type : null;
}

export function BulkInspector({ nodes }: { nodes: readonly StudioNode[] }) {
  const translateUi = useUiTranslations('studio');
  const patch = useNodeConfigPatch();
  const mixed = useMemo(
    () => mixedFields(nodes.map((node) => node.data as Record<string, unknown>)),
    [nodes],
  );

  const patchAll = useCallback(
    (next: Record<string, unknown>) => {
      useStudioStore.getState().takeSnapshot();
      for (const node of nodes) patch(node.id, node.type ?? '', next);
    },
    [nodes, patch],
  );

  const [first] = nodes;
  if (!first) return null;

  return (
    <div className="flex flex-col gap-4" data-testid="bulk-inspector">
      <p className="text-xs text-muted-foreground">
        {translateUi('editing_value0_nodes_at_once_e4a1c7d9', { value0: nodes.length })}
      </p>
      <MixedFieldsProvider value={mixed}>
        <ConfigSection bulk node={first} onPatch={patchAll} />
      </MixedFieldsProvider>
    </div>
  );
}
