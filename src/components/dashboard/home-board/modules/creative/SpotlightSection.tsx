'use client';

// The expanded spotlight: the brand's top ads by spend, as the read returned them. Thumbnails are
// stored Meta URLs that expire: CreativeThumb falls back to the creative report's copy, then to a
// labeled placeholder. The Home never re-resolves one from the Graph.

import type {
  HomeBoardLanguage,
  HomeCreativeSpotlightData,
  HomeCreativeVerdict,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { CreativeThumb } from './CreativeThumb';
import {
  spotlightAgeLine,
  spotlightCostLine,
  spotlightFormatLabel,
  spotlightFrequencyLine,
  spotlightHookLine,
  spotlightName,
  spotlightSpendLine,
  spotlightVerdictLabel,
} from './spotlightRead';

const VERDICT_BADGE: Record<HomeCreativeVerdict, 'success' | 'warning' | 'muted'> = {
  winner: 'success',
  fading: 'warning',
  new: 'muted',
  steady: 'muted',
};

export function SpotlightSection({
  data,
  reportThumbs,
  language,
}: {
  data: HomeCreativeSpotlightData;
  /** The brand's language (the reading's): every line the section writes. */
  language: HomeBoardLanguage;
  /** The creative report's stored thumbnail per ad, tried when the read's own has expired. */
  reportThumbs: ReadonlyMap<string, string | null>;
}) {
  const uiText = useTranslations('dashboard');
  return (
    <section className="flex min-w-0 flex-col gap-2" data-testid="creative-spotlight">
      <h4 className="font-semibold text-xs">
        {uiText('top_ads_by_spend_last_days_days_4002502', { days: data.window === '7d' ? 7 : 14 })}
      </h4>
      <p className="text-2xs text-muted-foreground" data-testid="creative-spotlight-age">
        {spotlightAgeLine(data, language)}
        {data.currency ? ` · ${uiText('in_currency_e15ed2f', { currency: data.currency })}` : ''}
      </p>
      <ul className="flex min-w-0 snap-x gap-2.5 overflow-x-auto pb-2">
        {data.ads.map((ad) => {
          const name = spotlightName(ad, language);
          return (
            <li
              className="flex w-44 shrink-0 snap-start flex-col gap-1.5 rounded-xl border bg-card p-1.5"
              data-ad={ad.adId}
              data-format={ad.format}
              data-hook-rate={ad.hookRate ?? undefined}
              data-testid="creative-spotlight-ad"
              data-verdict={ad.verdict}
              key={ad.adId}
            >
              <CreativeThumb
                alt={name}
                className="aspect-[4/5] w-full"
                fallbackUrl={reportThumbs.get(ad.adId) ?? null}
                url={ad.thumbnailUrl}
              />
              <p className="truncate px-1 font-medium text-xs" title={name}>
                {name}
              </p>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 px-1">
                <Badge variant={VERDICT_BADGE[ad.verdict]}>
                  {spotlightVerdictLabel(ad.verdict, language)}
                </Badge>
                <span className="text-2xs text-muted-foreground">
                  {spotlightFormatLabel(ad.format, language)}
                </span>
              </div>
              <ul className="space-y-0.5 px-1 text-2xs tabular-nums leading-snug">
                <li className="font-semibold">{spotlightCostLine(ad, data.currency, language)}</li>
                <li>{spotlightHookLine(ad, language)}</li>
                <li>{spotlightSpendLine(ad, language)}</li>
                <li>{spotlightFrequencyLine(ad, language)}</li>
              </ul>
              <p className="line-clamp-4 px-1 text-2xs text-muted-foreground leading-snug">
                {ad.verdictWhy}
              </p>
              {ad.permalinkUrl ? (
                <a
                  className="mt-auto px-1 pb-0.5 text-2xs text-primary hover:underline"
                  href={ad.permalinkUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  {uiText('view_post_fe9715b')}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
      {data.otherCurrencies.length > 0 ? (
        <p className="text-2xs text-muted-foreground">
          {uiText('not_ranked_with_these_list_589cc33', {
            list: data.otherCurrencies
              .map((other) =>
                other.currency
                  ? uiText('count_in_currency_78312ce', {
                      count: other.adsWithSpend,
                      currency: other.currency,
                    })
                  : uiText('count_in_an_unreported_currency_6192037', {
                      count: other.adsWithSpend,
                    }),
              )
              .join(', '),
          })}
        </p>
      ) : null}
    </section>
  );
}
