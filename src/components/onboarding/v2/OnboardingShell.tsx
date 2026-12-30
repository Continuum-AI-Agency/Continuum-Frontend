'use client';

import { useTranslations } from 'next-intl';
import { type CSSProperties, type ReactNode, useRef } from 'react';
import { HorizonBackdrop } from '@/components/horizon/HorizonBackdrop';
import { ContinuumWordmark } from '@/components/shared/ContinuumWordmark';
import { cn } from '@/lib/utils';
import { brandGround } from './live/brandGround';
import { type LiveBrand, LiveBrandPreview } from './live/LiveBrandPreview';
import { StartOverButton } from './StartOverButton';

export type OnboardingShellProps = {
  /** Changes the composition only. It is never shown as a step. */
  stage: 'intake' | 'workspace' | 'plan';
  /** True only while something is really being read or created. */
  active: boolean;
  brand: LiveBrand;
  creations?: ReactNode;
  /** What the customer is doing now, with the stage's h1. */
  children: ReactNode;
  actions?: ReactNode;
  saving: boolean;
  /** False while something of the customer's is not stored: "Saved" is then never claimed. */
  saved?: boolean;
  headerRight?: ReactNode;
  onStartOver?: () => void;
  startOverDisabled?: boolean;
};

const PANEL_WIDTH = {
  intake: 'min(35rem,45vw)',
  workspace: 'min(35rem,45vw)',
  plan: 'min(44rem,56vw)',
} as const;

const GUTTER = 'px-6 lg:px-10';

/**
 * One scene for all of onboarding: the horizon, the brand taking shape in front of it, and the
 * panel the customer works in. Nothing here is keyed on the stage, so what is on screen stays.
 */
export function OnboardingShell({
  stage,
  active,
  brand,
  creations,
  children,
  actions,
  saving,
  saved = true,
  headerRight,
  onStartOver,
  startOverDisabled,
}: OnboardingShellProps) {
  const t = useTranslations('onboarding');
  const panelRef = useRef<HTMLElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const identityRef = useRef<HTMLDivElement>(null);

  // The layers over the horizon let the pointer through to it; what they hold takes it back.
  return (
    <div
      data-theme="dark"
      data-stage={stage}
      style={
        { ...brandGround(brand.colors), '--horizon-panel': PANEL_WIDTH[stage] } as CSSProperties
      }
      className="dark relative isolate min-h-dvh bg-background text-foreground motion-safe:transition-colors motion-safe:duration-300"
    >
      <HorizonBackdrop
        panelRef={panelRef}
        markRef={markRef}
        lineRef={identityRef}
        active={active}
        className={cn(
          'motion-safe:transition-opacity motion-safe:duration-300',
          // Faint enough that the brand's own details stay readable over the brightest dots.
          stage !== 'intake' && 'opacity-25',
        )}
      />
      <div className="pointer-events-none relative flex min-h-dvh flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_var(--horizon-panel)]">
        <div className="flex min-w-0 flex-col lg:sticky lg:top-0 lg:h-dvh">
          {/* Below `lg` the controls take a second row, too wide to share one with the wordmark. */}
          <header className={cn('shrink-0 lg:h-20', headerRight ? 'h-28' : 'h-16', GUTTER)}>
            <div ref={markRef} className="flex h-16 w-fit items-center lg:h-20">
              <ContinuumWordmark onDark />
            </div>
          </header>
          <div
            className={cn(
              'min-h-0 flex-1 pt-4 pb-6 max-lg:min-h-[24dvh] lg:overflow-y-auto lg:pt-[8dvh] lg:pb-10 [&>*]:pointer-events-auto',
              GUTTER,
            )}
          >
            <LiveBrandPreview brand={brand} identityRef={identityRef}>
              <div className="-mx-6 overflow-x-auto overscroll-x-contain scroll-px-6 px-6 empty:hidden max-lg:snap-x lg:mx-0 lg:overflow-visible lg:px-0">
                {creations}
              </div>
            </LiveBrandPreview>
          </div>
        </div>
        <main
          ref={panelRef}
          className="pointer-events-auto flex min-w-0 flex-1 flex-col bg-background/90 lg:backdrop-blur-xl lg:sticky lg:top-0 lg:h-dvh motion-safe:transition-colors motion-safe:duration-300"
        >
          <div
            className={cn(
              'flex shrink-0 flex-col items-end max-lg:absolute max-lg:top-0 max-lg:right-0 max-lg:max-w-full lg:h-20 lg:flex-row lg:items-center lg:justify-end lg:gap-3',
              GUTTER,
            )}
          >
            <span className="flex h-16 shrink-0 items-center text-sm text-muted-foreground">
              {saving ? t('liveSaving') : saved ? t('liveSaved') : null}
            </span>
            {headerRight ? (
              <div className="flex h-12 max-w-full min-w-0 items-center">{headerRight}</div>
            ) : null}
          </div>
          <div
            className={cn(
              'flex-1 pt-6 pb-8 lg:min-h-0 lg:overflow-y-auto lg:pt-[6dvh] lg:scroll-py-5',
              GUTTER,
            )}
          >
            {children}
            {onStartOver ? (
              <div className="-ml-2.5 pt-8">
                <StartOverButton onConfirm={onStartOver} disabled={startOverDisabled} />
              </div>
            ) : null}
          </div>
          {actions ? (
            <div
              className={cn(
                'shrink-0 flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-background pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] motion-safe:transition-colors motion-safe:duration-300',
                GUTTER,
              )}
            >
              {actions}
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}
