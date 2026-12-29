'use client';

// The login page's two halves: the horizon, and the panel that signs people in. The still paints
// first; the live horizon loads once the browser is idle, and never under reduced motion.
import { useTranslations } from 'next-intl';
import { type FocusEvent, useEffect, useRef, useState } from 'react';
import { LanguageSelector } from '@/components/i18n/LanguageSelector';
import { cn } from '@/lib/utils';
import type { HorizonStage } from './horizon/horizonStage';
import { LoginForm } from './LoginForm';

const isField = (target: EventTarget) => target instanceof HTMLInputElement;

type LoginSceneProps = { displayFont: string; logoFont: string };

export function LoginScene({ displayFont, logoFont }: LoginSceneProps) {
  const t = useTranslations('auth');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const stageRef = useRef<HorizonStage | null>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const panel = panelRef.current;
    if (!canvas || !panel || !('gpu' in navigator)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let cancelled = false;
    const start = async () => {
      try {
        const { startHorizon } = await import('./horizon/horizonStage');
        if (cancelled) return;
        const stage = await startHorizon({
          canvas,
          panel,
          quiet: [markRef.current, lineRef.current],
          onLive: () => setLive(true),
          onFailure: (error) => {
            console.warn('[login] The live horizon stopped; showing the still', error);
            setLive(false);
          },
        });
        if (cancelled) stage.dispose();
        else stageRef.current = stage;
      } catch (error) {
        console.warn('[login] The live horizon is unavailable; showing the still', error);
      }
    };
    const idle = 'requestIdleCallback' in window;
    const handle = idle
      ? window.requestIdleCallback(start, { timeout: 2000 })
      : window.setTimeout(start, 200);

    return () => {
      cancelled = true;
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      stageRef.current?.dispose();
      stageRef.current = null;
    };
  }, []);

  const calmFor = (calm: boolean) => (event: FocusEvent) => {
    if (isField(event.target)) stageRef.current?.setCalm(calm);
  };

  return (
    <main className="relative flex min-h-[100dvh] flex-col overflow-x-clip bg-[#0a0a0c] lg:flex-row lg:justify-end lg:p-3">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[42dvh] lg:fixed lg:h-[100dvh]">
        <picture>
          <source media="(min-width: 1024px)" srcSet="/assets/login/horizon-wide.avif" />
          <source media="(min-width: 640px)" srcSet="/assets/login/horizon-tablet.avif" />
          <img
            src="/assets/login/horizon-phone.avif"
            alt=""
            fetchPriority="high"
            className="absolute inset-0 size-full object-cover object-left-top lg:[clip-path:inset(0_min(32rem,40vw)_0_0)]"
          />
        </picture>
        <canvas
          ref={canvasRef}
          className={cn(
            'absolute inset-0 size-full transition-opacity duration-500',
            live ? 'opacity-100' : 'opacity-0',
          )}
        />
      </div>

      <div
        ref={markRef}
        className={cn(
          logoFont,
          'pointer-events-none absolute left-5 top-4 flex items-center gap-2.5 text-sm uppercase tracking-[0.18em] text-[#f3efe6] lg:left-8 lg:top-6 lg:gap-3 lg:text-lg',
        )}
      >
        <img
          src="/logos/continuum-mark.png"
          alt=""
          width={44}
          height={44}
          className="size-9 lg:size-11"
        />
        Continuum
      </div>
      <p
        ref={lineRef}
        className={cn(
          displayFont,
          'pointer-events-none fixed bottom-9 left-8 hidden w-[min(33rem,44vw)] text-balance text-[clamp(1.75rem,2.7vw,2.75rem)] font-light leading-[1.12] text-[#f3efe6] lg:block',
        )}
      >
        {t('horizonLine')}
      </p>

      <section
        ref={panelRef}
        onFocusCapture={calmFor(true)}
        onBlurCapture={calmFor(false)}
        className="relative mt-[34dvh] flex flex-1 flex-col justify-between gap-6 rounded-t-2xl bg-background px-5 pb-6 pt-3 text-foreground dark:bg-card lg:mt-0 lg:min-h-[calc(100dvh-1.5rem)] lg:w-[min(32rem,40vw)] lg:flex-none lg:gap-8 lg:rounded-2xl lg:px-[clamp(1.5rem,3.4vw,3rem)] lg:py-6"
      >
        <div className="flex justify-end">
          <LanguageSelector scope="browser" variant="menu" />
        </div>
        <LoginForm onPendingChange={(pending) => stageRef.current?.setPending(pending)} />
      </section>
    </main>
  );
}
