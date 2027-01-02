'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { TraceStep, type TraceStepStatus } from '@/components/chat/TraceStep';
import { CircleAlert, CircleCheck, CircleDot } from '@/components/icons';
import { Trace } from '@/components/ui/trace';
import { localizeOrganicAgentLabel } from '@/lib/ui/organicLifecycleLabels';
import type { PipelineStage, PipelineStageNode } from './types';

// The checkpoint words the pipeline card uses for the same steps.
const STAGE_LABEL_KEYS = {
  strategist: 'checkpointConcept',
  concept: 'checkpointConcept',
  draft: 'checkpointCopy',
  blueprint: 'checkpointPreview',
  assets: 'checkpointPreview',
  quality: 'checkpointRealized',
  merge: 'checkpointRealized',
} as const satisfies Record<PipelineStage, string>;

const TOTAL_STAGES = 7;

const STAGE_STATUS: Record<PipelineStageNode['status'], TraceStepStatus | undefined> = {
  pending: 'pending',
  active: 'running',
  done: undefined,
  failed: 'error',
};

function StageIcon({ status }: { status: PipelineStageNode['status'] }) {
  if (status === 'done') return <CircleCheck className="text-emerald-500/70" />;
  if (status === 'failed') return <CircleAlert />;
  return <CircleDot className={status === 'active' ? 'animate-pulse' : undefined} />;
}

type ActiveStagesPanelProps = {
  stages: PipelineStageNode[];
  isStreaming: boolean;
};

export function ActiveStagesPanel({ stages, isStreaming }: ActiveStagesPanelProps) {
  const uiText = useTranslations('organic');
  const commonText = useTranslations('common');
  if (!isStreaming || stages.length === 0) return null;

  const doneCount = stages.filter((s) => s.status === 'done').length;

  return (
    <AnimatePresence initial={false}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
        className="mt-0.5 space-y-1 px-3 pb-1"
      >
        <div className="flex items-center gap-2 text-xs text-muted-foreground/50">
          <span className="font-mono">{uiText('pipeline_37e1c77')}</span>
          <span className="tabular-nums">
            {doneCount}/{TOTAL_STAGES}
          </span>
        </div>
        <Trace className="gap-1">
          {stages.map((node) => (
            <TraceStep
              key={node.stage}
              status={STAGE_STATUS[node.status]}
              icon={<StageIcon status={node.status} />}
              title={`${localizeOrganicAgentLabel(node.agentName, commonText) ?? uiText(STAGE_LABEL_KEYS[node.stage])} · ${uiText(STAGE_LABEL_KEYS[node.stage])}`}
            />
          ))}
        </Trace>
      </motion.div>
    </AnimatePresence>
  );
}
