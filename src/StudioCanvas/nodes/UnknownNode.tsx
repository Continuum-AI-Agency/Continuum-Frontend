'use client';

import { type NodeProps, useStore } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { memo } from 'react';
import { CircleQuestionMark } from '@/components/icons';

/**
 * What the canvas draws for a node whose type nothing registered: a saved graph from a newer
 * build, or an agent's typo. React Flow would otherwise fall back to its own unstyled box and
 * hand the component `type: 'default'`, so the real type is read from the node lookup.
 */
export const UnknownNode = memo(function UnknownNode({ id, selected }: NodeProps) {
  const translateUi = useUiTranslations('studio');
  const type = useStore((state) => state.nodeLookup.get(id)?.type) ?? '';

  return (
    <div
      data-testid="unknown-node"
      className={`flex w-60 items-start gap-2.5 rounded-lg border border-dashed bg-card px-3 py-2.5 text-card-foreground ${
        selected ? 'border-primary' : 'border-border'
      }`}
    >
      <CircleQuestionMark className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="grid min-w-0 gap-0.5">
        <p className="text-sm font-medium">{translateUi('unknownNodeTitle')}</p>
        <p className="truncate font-mono text-xs text-muted-foreground" title={type}>
          {type || '—'}
        </p>
        <p className="text-xs text-muted-foreground">{translateUi('unknownNodeBody')}</p>
      </div>
    </div>
  );
});
