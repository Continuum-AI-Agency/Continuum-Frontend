'use client';
import { useTranslations } from 'next-intl';
import {
  ChartNoAxesColumn,
  ChevronDown,
  Clapperboard,
  MousePointer2,
  TrendingUp,
} from '@/components/icons';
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
  onAttach,
}: {
  count: number;
  disabled: boolean;
  onAttach?: () => void;
  onChoose: (brief: string) => void;
}) {
  const t = useTranslations('organic');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button
            size="sm"
            variant="outline"
            className="mb-2 h-auto max-w-full gap-1.5 whitespace-normal rounded-full py-1.5"
          />
        }
      >
        <MousePointer2 aria-hidden />
        {t('directionSelection', { count })}
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-60">
        {onAttach && (
          <DropdownMenuItem onSelect={onAttach}>
            <MousePointer2 aria-hidden />
            {t('attachSelectedNodes')}
          </DropdownMenuItem>
        )}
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
