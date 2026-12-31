'use client';

// "Fatiga creativa" → a new creative (owner request 2026-12-15). On that panel, when one of its
// fatigue modules flags a creative (or the set it runs in), bar 2 offers "Nuevo creativo": picking
// the creative files a DRAFT in Ejecutar — Forge variations when the brand has a Forge template,
// a person's task when it does not yet — and a review task. Nothing changes on the ad account and
// nothing renders until someone approves it in Ejecutar. Mounted beside the privacy chip
// (canvases/BoardPrivacy.tsx) for every member (one Live, owner 2026-12-30): filing the draft is an
// operator's or above, so anyone else reads the flagged creatives disabled, under one line saying
// why (the Backend refuses them all the same).

import { type LiveCanvas, liveUseCaseOf } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Sparkles } from '@/components/icons';
import { useToastContext } from '@/components/ui/ToastProvider';
import { openExecute } from '../execute/events';
import {
  TopbarMenu,
  TopbarMenuContent,
  TopbarMenuItem,
  TopbarMenuTrigger,
} from '../header/TopbarMenu';
import { TOPBAR_CHIP_COUNT, topbarChip } from '../header/topbarStyles';
import { useLiveWriter } from '../liveRoles';
import { useFatigueSignals, useProposeFatigue } from './api';

export function FatigueAction({ brandId, canvas }: { brandId: string; canvas: LiveCanvas | null }) {
  const t = useTranslations('dashboard');
  const toast = useToastContext();
  const isFatigue = !!canvas && liveUseCaseOf(canvas) === 'fatigue';
  const signals = useFatigueSignals(brandId, canvas?.id ?? null, isFatigue);
  const propose = useProposeFatigue(brandId);
  const canPropose = useLiveWriter(brandId);
  const flagged = signals.data ?? [];
  if (!isFatigue || !canvas || flagged.length === 0) return null;

  const proposeFor = (moduleId: string) =>
    propose.mutate(
      { canvasId: canvas.id, moduleId },
      {
        onSuccess: ({ execution, forge }) =>
          toast?.show({
            title: t('live_usecases_fatigue_proposed'),
            description:
              forge === 'template'
                ? t('live_usecases_fatigue_proposed_forge')
                : t('live_usecases_fatigue_proposed_task'),
            action: {
              label: t('live_usecases_fatigue_view'),
              onClick: () => openExecute(execution.id),
            },
          }),
        onError: () => toast?.show({ title: t('live_usecases_fatigue_failed'), variant: 'error' }),
      },
    );

  return (
    <TopbarMenu>
      <TopbarMenuTrigger
        className={topbarChip('vio')}
        disabled={propose.isPending}
        title={canPropose ? t('live_usecases_fatigue_hint') : t('live_usecases_fatigue_role')}
        data-testid="live-fatigue-action"
        data-editable={canPropose ? 'true' : 'false'}
      >
        <Sparkles aria-hidden="true" />
        <span className="max-sm:sr-only">{t('live_usecases_fatigue_action')}</span>
        <span className={TOPBAR_CHIP_COUNT}>{flagged.length}</span>
      </TopbarMenuTrigger>
      <TopbarMenuContent align="start" className="w-[300px]" data-testid="live-fatigue-menu">
        <p
          className="px-[10px] pt-[6px] pb-[4px] text-[11.5px] leading-snug text-[var(--live-chrome-ink-muted)]"
          data-testid={canPropose ? undefined : 'live-fatigue-why'}
        >
          {canPropose ? t('live_usecases_fatigue_hint') : t('live_usecases_fatigue_role')}
        </p>
        {flagged.map((signal) => (
          <TopbarMenuItem
            key={signal.moduleId}
            icon={<Sparkles />}
            disabled={!canPropose}
            onClick={() => {
              if (canPropose) proposeFor(signal.moduleId);
            }}
            title={signal.headline}
            data-testid="live-fatigue-signal"
          >
            {signal.name}
          </TopbarMenuItem>
        ))}
      </TopbarMenuContent>
    </TopbarMenu>
  );
}
