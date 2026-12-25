'use client';

import type { NodeProps, Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { AtSign } from '@/components/icons';
import { Input } from '@/components/ui/input';
import { useStudioStore } from '../../stores/useStudioStore';
import { SourceNodeFrame, SourceThumb } from './SourceNodeFrame';

/** An account's latest posts on every run. An empty handle pulls the brand's own account. */
export function InstagramPullNode({
  id,
  data,
  selected,
}: NodeProps<ReactFlowNode<Record<string, unknown>>>) {
  const translateUi = useUiTranslations('studio');
  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const handle = typeof data.handle === 'string' ? data.handle : '';

  return (
    <SourceNodeFrame
      id={id}
      data={data}
      selected={selected}
      icon={AtSign}
      label={translateUi('sourceNodeInstagramTitle')}
      field={
        <Input
          className="nodrag h-7 text-xs"
          value={handle}
          maxLength={120}
          aria-label={translateUi('sourceNodeInstagramHandle')}
          placeholder={translateUi('sourceNodeInstagramHandlePlaceholder')}
          onChange={(event) => updateNodeData(id, { handle: event.target.value })}
        />
      }
      renderItem={(item) => {
        const thumb = (
          <SourceThumb src={item.thumbUrl} alt={translateUi('sourceNodeInstagramPost')} />
        );
        return item.permalink ? (
          <a href={item.permalink} target="_blank" rel="noreferrer noopener" className="nodrag">
            {thumb}
          </a>
        ) : (
          thumb
        );
      }}
      footer={(account) =>
        account ? (
          <p className="truncate text-2xs text-muted-foreground">
            {translateUi('sourceNodeInstagramAccount', { account })}
          </p>
        ) : null
      }
    />
  );
}
