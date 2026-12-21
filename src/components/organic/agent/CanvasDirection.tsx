'use client';
import {
  ChartNoAxesColumn,
  ChevronDown,
  Clapperboard,
  MousePointer2,
  TrendingUp,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function CanvasDirection({
  count,
  disabled,
  onChoose,
}: {
  count: number;
  disabled: boolean;
  onChoose: (brief: string) => void;
}) {
  const t = useTranslations('organic');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={<Button size="sm" variant="outline" className="mb-2 gap-1.5 rounded-full" />}
      >
        <MousePointer2 aria-hidden />
        {t('directionSelection', { count })}
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-60">
        <DropdownMenuItem onSelect={() => onChoose(t('directionAnalysisBrief'))}>
          <ChartNoAxesColumn aria-hidden />
          {t('directionAnalysis')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onChoose(t('directionTrendBrief'))}>
          <TrendingUp aria-hidden />
          {t('directionTrend')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onChoose(t('directionTrialBrief'))}>
          <Clapperboard aria-hidden />
          {t('directionTrial')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
