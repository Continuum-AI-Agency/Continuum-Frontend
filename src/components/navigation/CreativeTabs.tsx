'use client';
import { useTranslations } from 'next-intl';
import { Frame, Radio } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function CreativeTabs({
  active,
  onSwitch,
}: {
  active: 'live' | 'studio';
  onSwitch?: () => void;
}) {
  const t = useTranslations('common');
  return (
    <div className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border bg-muted/60 p-0.5">
      {(['live', 'studio'] as const).map((tab) => {
        if (tab !== active && !onSwitch) return null;
        const Icon = tab === 'live' ? Radio : Frame;
        const label = tab === 'live' ? t('creativeLive') : t('m_a3f80b87a4');
        return (
          <Button
            variant="ghost"
            size="sm"
            type="button"
            key={tab}
            aria-current={active === tab ? 'page' : undefined}
            aria-label={label}
            disabled={active === tab}
            onClick={onSwitch}
            className={cn(
              'h-8 gap-1.5 rounded-md text-sm disabled:opacity-100',
              active === tab
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden />
            <span className="max-md:sr-only">{label}</span>
          </Button>
        );
      })}
    </div>
  );
}
