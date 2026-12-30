'use client';

import {
  type OnboardingStarterRun,
  STARTER_CREATIVE_SLOTS,
  type StarterReferences,
} from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowUpRight } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { starterReferencesQueryKey } from '@/lib/onboarding/starterDirection';
import { cn } from '@/lib/utils';
import { SLOT_LABEL_KEY, type StarterCreationsView } from '../StarterKitResults';
import { STAGE_HEADING } from '../screens/UrlScreen';
import type { PostsOutcome } from './postsOutcome';

export function CreativeGuide({
  run,
  view,
  outcome,
}: {
  run: OnboardingStarterRun;
  view: StarterCreationsView;
  outcome: PostsOutcome;
}) {
  const t = useTranslations('onboarding');
  const common = useTranslations('common');
  const ids = run.direction?.kind === 'references' ? run.direction.referenceIds : [];
  // Reuse the signed previews shown during selection. Opening this panel never re-polls Instagram.
  const cached = useQueryClient().getQueryData<StarterReferences>(
    starterReferencesQueryKey(run.brandId),
  );
  const chosen = cached?.references.filter((photo) => ids.includes(photo.id)) ?? [];
  const loaded = STARTER_CREATIVE_SLOTS.filter((key) => view.posts[key]?.state === 'loaded');
  const focus = [view.favorite, view.lead, ...loaded].find(
    (key) => key && view.posts[key]?.state === 'loaded',
  );
  const heading =
    outcome === 'reviewable'
      ? 'xpAllTitle'
      : loaded.length === 1 && outcome === 'making'
        ? 'xpFirstTitle'
        : !loaded.length && outcome === 'making'
          ? 'xpMakingTitle'
          : 'xpSomeTitle';
  return (
    <section className="space-y-5" aria-labelledby="post-guide-title">
      <h1 id="post-guide-title" tabIndex={-1} className={cn(STAGE_HEADING, 'outline-none')}>
        {t(heading)}
      </h1>
      {focus ? (
        <div
          key={focus}
          className="space-y-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
        >
          <p className="text-sm font-medium">{common(SLOT_LABEL_KEY[focus])}</p>
          {run.slots[focus].caption && (
            <p className="line-clamp-4 text-base leading-relaxed break-words text-muted-foreground">
              {run.slots[focus].caption.text}
            </p>
          )}
          <Button
            size="sm"
            variant="outline"
            className="rounded-full"
            onClick={() => view.setInspecting(focus)}
          >
            {t('xpViewPost')} <ArrowUpRight className="size-3.5" aria-hidden />
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-base text-muted-foreground">
            {ids.length ? t('xpMakingFrom', { count: ids.length }) : t('xpMakingBrief')}
          </p>
          {chosen.length > 0 && (
            <ul aria-label={t('xpInputs')} className="flex gap-2">
              {chosen.map((photo) => (
                <li key={photo.id}>
                  {/* biome-ignore lint/performance/noImgElement: short-lived signed source */}
                  <img
                    className="size-14 rounded-lg object-cover"
                    alt={photo.title ?? t('xpInputs')}
                    src={photo.imageUrl}
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {outcome === 'making' && <p className="text-sm text-muted-foreground">{t('xpFrozen')}</p>}
    </section>
  );
}
