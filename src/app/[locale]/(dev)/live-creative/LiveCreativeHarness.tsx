'use client';

// The creative card and the tab picker drawn from invented data, in a chat column the width of
// the mockups' (440px), for the side-by-side with creative-screens/c1-pestana, c4-a-ficha,
// c5-listas and c5-organico. No query fetches: the pure views take the fixtures directly.
//
//   ?state=all|picker|review|sketches|refused|expired|creating|ready|partial|scheduled|published|failed
//   (sketches: the card with option B's note, and the tiles the canvas pane would draw)
//   ?lang=es|en

import { useSearchParams } from 'next/navigation';
import type { CreativeCardViewProps } from '@/components/live/creative/LiveCreativeCard';
import { CreativeSketchTile } from '@/components/live/creative/CreativeSketchTile';
import { CreativeCardView } from '@/components/live/creative/LiveCreativeCard';
import { ProjectTabPickerView } from '@/components/live/creative/ProjectTabPicker';
import {
  CREATIVE_NOW,
  creativeFixtures as fx,
  creativePreviews,
  creativeProject,
} from '@/components/live/creative/__fixtures__/proposals';
import '@/components/live/tokens.generated.css';

const OTHER_PROJECTS = [
  { ...creativeProject, canvasId: '00000000-0000-4000-8000-00000000c0c2', name: 'Lanzamiento HIIT' },
  { ...creativeProject, canvasId: '00000000-0000-4000-8000-00000000c0c3', name: 'Testimonios' },
];

type Shot = { key: string; props: Omit<CreativeCardViewProps, 'locale' | 'canvasHref'> };

const SHOTS: Shot[] = [
  { key: 'review', props: { proposal: fx.review } },
  { key: 'sketches', props: { proposal: fx.review, previews: creativePreviews } },
  { key: 'refused', props: { proposal: fx.priceMoved, refusal: { reason: 'price_changed' } } },
  { key: 'expired', props: { proposal: fx.expired } },
  { key: 'creating', props: { proposal: fx.creating } },
  { key: 'ready', props: { proposal: fx.ready } },
  { key: 'partial', props: { proposal: fx.partial } },
  { key: 'scheduled', props: { proposal: fx.scheduled, confirmedAt: '2026-12-28T16:51:00.000Z' } },
  { key: 'published', props: { proposal: fx.published, confirmedAt: '2026-12-28T16:52:00.000Z' } },
  { key: 'failed', props: { proposal: fx.failed } },
];

const FOLD = 'flex items-start gap-[6px] text-[12px] leading-[1.5] text-[var(--live-chrome-ink-muted)]';

function Column({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <section
      className="flex min-h-[560px] w-[440px] shrink-0 flex-col justify-end gap-[10px] border-r border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[14px] pb-[16px]"
      data-shot={label}
    >
      {label ? (
        <span className="mt-[12px] mb-auto text-[10px] tracking-[0.07em] text-[var(--live-chrome-ink-faint)] uppercase">
          {label}
        </span>
      ) : null}
      {children}
    </section>
  );
}

export function LiveCreativeHarness() {
  const params = useSearchParams();
  const locale = params.get('lang') === 'en' ? 'en' : 'es';
  const state = params.get('state') ?? 'all';
  const common = {
    locale,
    canvasHref: '/organic?roomId=demo',
    timeZone: 'America/Mexico_City',
    now: CREATIVE_NOW,
    onDecide: () => {},
    onAdjust: () => {},
    onReprice: () => {},
  } as const;
  const picker = (
    <Column label={state === 'all' ? 'picker' : undefined}>
      <div className="ml-auto max-w-[85%] rounded-[14px_14px_5px_14px] bg-[var(--live-chrome-accent-soft)] px-[11px] py-[5px] text-[13px] font-medium text-[var(--live-chrome-accent-ink)]">
        Hazme 3 variaciones de mi carrusel para la promo de enero
      </div>
      <ProjectTabPickerView
        locale={locale}
        projects={OTHER_PROJECTS}
        suggestedName="Promo enero"
        onPickProject={() => {}}
        onCreate={() => {}}
      />
    </Column>
  );
  const shots = state === 'all' ? SHOTS : SHOTS.filter((shot) => shot.key === state);
  return (
    <main className="flex min-h-screen flex-wrap items-stretch gap-0 bg-[var(--live-chrome-side)] font-sans text-[var(--live-chrome-ink)]" data-testid="live-creative-harness">
      {state === 'all' || state === 'picker' ? picker : null}
      {shots.map((shot) => (
        <Column key={shot.key} label={state === 'all' ? shot.key : undefined}>
          <div className={FOLD}>
            <span aria-hidden="true">›</span>
            <span>
              <b className="font-medium text-[var(--live-chrome-ink)]">
                {locale === 'es' ? 'Pestaña:' : 'Tab:'}
              </b>{' '}
              {creativeProject.name}
            </span>
          </div>
          <CreativeCardView {...common} {...shot.props} />
        </Column>
      ))}
      {state === 'sketches' ? (
        <section className="grid flex-1 grid-cols-3 content-start gap-[28px] bg-[var(--live-chrome-app)] p-[26px]">
          {creativePreviews.items.map((sketch) => (
            <CreativeSketchTile key={sketch.ref} sketch={sketch} locale={locale} />
          ))}
        </section>
      ) : null}
    </main>
  );
}
