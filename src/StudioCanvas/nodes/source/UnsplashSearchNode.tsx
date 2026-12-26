'use client';

import type { NodeProps, Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Aperture } from '@/components/icons';
import { Input } from '@/components/ui/input';
import { useStudioStore } from '../../stores/useStudioStore';
import { SourceNodeFrame, SourceThumb } from './SourceNodeFrame';

const creditLink = (href: string) => (chunks: ReactNode) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer noopener"
    className="nodrag underline-offset-2 hover:underline"
  >
    {chunks}
  </a>
);

/** Fresh Unsplash photos for a query on every run. Each one carries its photographer
 *  credit, which the Unsplash API Guidelines require wherever the photo is shown. */
export function UnsplashSearchNode({
  id,
  data,
  selected,
}: NodeProps<ReactFlowNode<Record<string, unknown>>>) {
  const translateUi = useUiTranslations('studio');
  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const query = typeof data.query === 'string' ? data.query : '';

  return (
    <SourceNodeFrame
      id={id}
      data={data}
      selected={selected}
      icon={Aperture}
      label={translateUi('sourceNodeUnsplashTitle')}
      field={
        <Input
          className="nodrag h-7 text-xs"
          value={query}
          maxLength={200}
          aria-label={translateUi('search_unsplash_89223d02')}
          placeholder={translateUi('search_photos_e_g_minimal_studio_ba_4ad6116a')}
          onChange={(event) => updateNodeData(id, { query: event.target.value })}
        />
      }
      renderItem={(item) => {
        const credit = item.attribution;
        return (
          <>
            <SourceThumb
              src={item.thumbUrl}
              alt={
                credit
                  ? translateUi('photo_by_value0_05034f6b', { value0: credit.photographerName })
                  : ''
              }
            />
            {credit ? (
              <span className="truncate text-2xs leading-tight text-muted-foreground">
                {translateUi.rich('sourceNodeUnsplashCredit', {
                  name: credit.photographerName,
                  photographer: creditLink(credit.photographerUrl),
                  unsplash: creditLink(credit.sourceUrl),
                })}
              </span>
            ) : null}
          </>
        );
      }}
    />
  );
}
