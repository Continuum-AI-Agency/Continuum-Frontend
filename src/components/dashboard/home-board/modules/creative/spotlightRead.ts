// What the Creative Spotlight read (R3) adds to H09: per ad, its format, hook rate, frequency and
// share of spend, and a verdict that includes fatigue (`fading`, the Optimizer's F1 shape read per
// ad). There is no numeric fatigue score. Where the read does not know a figure it says why, and
// that is what is printed: never a zero, never a guess.
//
// Every line is in the brand's language (the reading's), like the rest of the old Home. The cost
// label is the read's own.

import type {
  HomeBoardLanguage,
  HomeCreativeFormat,
  HomeCreativeSpotlightAd,
  HomeCreativeSpotlightData,
  HomeCreativeVerdict,
} from '@continuum/contracts';
import { formatMoney } from '@/lib/home/format';
import { goalDayLabel } from '../goals/goalModel';

const SPOTLIGHT_WORDS = {
  es: {
    format: {
      image: 'Imagen',
      video: 'Video',
      carousel: 'Carrusel',
      unknown: 'Formato desconocido',
    },
    verdict: { winner: 'Ganador', fading: 'En declive', new: 'Nuevo', steady: 'Estable' },
    verdictCount: {
      fading: ['en declive', 'en declive'],
      winner: ['ganador', 'ganadores'],
      new: ['nuevo', 'nuevos'],
      steady: ['estable', 'estables'],
    },
    hookRate: (rate: string) => `Tasa de enganche ${rate}`,
    noHookRate: 'Sin tasa de enganche: no es un video',
    hookRateUnreported: 'Tasa de enganche no reportada',
    spend: (share: number) => `${share}% de la inversión`,
    frequencyUnreported: 'Frecuencia no reportada',
    frequency: (value: string) => `Frecuencia ${value}`,
    noResult: 'Aún sin resultados',
    ad: (id: string) => `Anuncio ${id}`,
    asOf: (day: string) => `Al ${day}`,
    daysOld: (days: number) => `${days} días de antigüedad`,
  },
  en: {
    format: {
      image: 'Image',
      video: 'Video',
      carousel: 'Carousel',
      unknown: 'Format unknown',
    },
    verdict: { winner: 'Winner', fading: 'Fading', new: 'New', steady: 'Steady' },
    verdictCount: {
      fading: ['fading', 'fading'],
      winner: ['winner', 'winners'],
      new: ['new', 'new'],
      steady: ['steady', 'steady'],
    },
    hookRate: (rate: string) => `Hook rate ${rate}`,
    noHookRate: 'No hook rate: not a video',
    hookRateUnreported: 'Hook rate not reported',
    spend: (share: number) => `${share}% of spend`,
    frequencyUnreported: 'Frequency not reported',
    frequency: (value: string) => `Frequency ${value}`,
    noResult: 'No result yet',
    ad: (id: string) => `Ad ${id}`,
    asOf: (day: string) => `As of ${day}`,
    daysOld: (days: number) => `${days} days old`,
  },
} as const;

export function spotlightFormatLabel(
  format: HomeCreativeFormat,
  language: HomeBoardLanguage,
): string {
  return SPOTLIGHT_WORDS[language].format[format];
}

export function spotlightVerdictLabel(
  verdict: HomeCreativeVerdict,
  language: HomeBoardLanguage,
): string {
  return SPOTLIGHT_WORDS[language].verdict[verdict];
}

const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

export function spotlightHookLine(
  ad: Pick<HomeCreativeSpotlightAd, 'hookRate' | 'hookRateUnavailable'>,
  language: HomeBoardLanguage = 'en',
): string {
  const words = SPOTLIGHT_WORDS[language];
  if (ad.hookRate !== null) return words.hookRate(percent(ad.hookRate));
  return ad.hookRateUnavailable === 'not_video' ? words.noHookRate : words.hookRateUnreported;
}

export function spotlightSpendLine(
  ad: Pick<HomeCreativeSpotlightAd, 'spendShare'>,
  language: HomeBoardLanguage = 'en',
): string {
  return SPOTLIGHT_WORDS[language].spend(Math.round(ad.spendShare * 100));
}

export function spotlightFrequencyLine(
  ad: Pick<HomeCreativeSpotlightAd, 'frequency'>,
  language: HomeBoardLanguage,
): string {
  const words = SPOTLIGHT_WORDS[language];
  return ad.frequency === null
    ? words.frequencyUnreported
    : words.frequency(ad.frequency.toFixed(2));
}

export function spotlightCostLine(
  ad: Pick<HomeCreativeSpotlightAd, 'costPerResult'>,
  currency: string | null,
  language: HomeBoardLanguage,
): string {
  const { value, label } = ad.costPerResult;
  return value === null
    ? SPOTLIGHT_WORDS[language].noResult
    : `${formatMoney(value, currency)} ${label}`;
}

export function spotlightName(
  ad: Pick<HomeCreativeSpotlightAd, 'title' | 'adName' | 'adId'>,
  language: HomeBoardLanguage = 'en',
): string {
  return ad.title ?? ad.adName ?? SPOTLIGHT_WORDS[language].ad(ad.adId);
}

const VERDICT_ORDER: HomeCreativeVerdict[] = ['fading', 'winner', 'new', 'steady'];

/** "2 fading · 1 winner": over the ads the read returned, the ones most worth a look first. */
export function spotlightVerdictLine(
  data: Pick<HomeCreativeSpotlightData, 'ads'>,
  language: HomeBoardLanguage,
): string {
  const words = SPOTLIGHT_WORDS[language].verdictCount;
  return VERDICT_ORDER.flatMap((verdict) => {
    const count = data.ads.filter((ad) => ad.verdict === verdict).length;
    if (count === 0) return [];
    const [one, many] = words[verdict];
    return [`${count} ${count === 1 ? one : many}`];
  }).join(' · ');
}

/** The windows are as of the latest sync: "As of Oct 14 · 21 days old" once that is old. */
export function spotlightAgeLine(
  data: Pick<HomeCreativeSpotlightData, 'asOf' | 'ageDays'>,
  language: HomeBoardLanguage = 'en',
): string {
  const words = SPOTLIGHT_WORDS[language];
  const asOf = words.asOf(goalDayLabel(data.asOf.slice(0, 10), language));
  return data.ageDays >= 2 ? `${asOf} · ${words.daysOld(data.ageDays)}` : asOf;
}
