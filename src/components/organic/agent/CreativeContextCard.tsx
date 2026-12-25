'use client';

import { angleEvidencePackSchema, creativeContextRoomSchema } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { memo } from 'react';
import { z } from 'zod';
import { Focus, Layers2, TrendingUp, Video } from '@/components/icons';
import { AgentReceipt } from '@/components/shared/agent-cards/agentCardKit';
import type { ToolCallEvent } from './types';

const evidence = z.object({ status: z.literal('success'), data: angleEvidencePackSchema });

export const CreativeContextCard = memo(function CreativeContextCard({
  brandId,
  toolCalls,
}: {
  brandId: string;
  toolCalls: ToolCallEvent[];
}) {
  const t = useTranslations('organic');
  const latest = (name: string) => {
    const call = toolCalls.findLast((item) => item.toolName === name);
    return call?.ok === false ? undefined : call?.result;
  };
  const roomResult = latest('readCreativeRoom');
  const evidenceResult = latest('gatherAngleEvidence');
  if (!roomResult && !evidenceResult) return null;
  const room = creativeContextRoomSchema.safeParse(roomResult).data;
  const pack = evidence.safeParse(evidenceResult).data?.data;
  const items = pack?.brandId === brandId ? pack.items : [];
  const trials = items.filter((item) => item.kind === 'trial_result');
  const rows = [
    {
      label: t('creativePost'),
      icon: Layers2,
      item: items.find(
        (item) =>
          (item.kind === 'own_post_result' || item.kind === 'top_post') &&
          !trials.some((trial) => trial.refId && trial.refId === item.refId),
      ),
    },
    {
      label: t('creativeTrend'),
      icon: TrendingUp,
      item: items.find((item) => item.kind === 'trend_lift' || item.kind === 'trend'),
    },
    { label: t('creativeTrial'), icon: Video, item: trials[0] },
  ].filter((row) => row.item?.label.trim());
  if (!room && !rows.length) return null;
  const selected = room?.nodes.filter((node) => node.selected).length;
  return (
    <AgentReceipt className="divide-y text-xs">
      {room && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <Focus aria-hidden className="size-4 text-muted-foreground" />
          <span className="font-medium">
            {t('creativeCoverage', { shown: room.nodes.length, total: room.total })}
          </span>
          {selected ? (
            <span className="text-muted-foreground">
              {t('directionSelection', { count: selected })}
            </span>
          ) : null}
        </div>
      )}
      {rows.length > 0 && (
        <dl
          aria-label={t('tool_gatherAngleEvidence')}
          className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 px-3 py-2"
        >
          {rows.map(({ label, icon: Icon, item }) => (
            <div className="col-span-2 grid grid-cols-subgrid items-baseline" key={label}>
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <Icon aria-hidden className="size-3.5" />
                {label}
              </dt>
              <dd className="wrap-anywhere">{item?.label}</dd>
            </div>
          ))}
        </dl>
      )}
    </AgentReceipt>
  );
});
