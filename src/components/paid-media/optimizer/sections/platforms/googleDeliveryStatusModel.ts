// What the Google tab says FIRST when Google shows no ad in the whole account: suspended or not
// delivering, since when, and where it is fixed (Ramiro's small-defaults decision, 2026-10-31).
//
// The fact is the engine's: G12's account card fires only when every campaign that should serve
// has shown nothing for days, and quotes Google's own reasons. Before this, that card was the
// only place the fact lived, and it rendered as a "Low" card near the bottom of the tab, under
// a headline still reading the last delivering week (PP-DT-B-suspended-account-buried-as-low-
// card). A single dark campaign is that campaign's card, never the account's status.

import type { AccountCandidate, PlatformCard } from '@continuum/contracts';
import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import type { UiLocale } from '@/i18n/config';
import { formatCurrency } from '../../format';
import {
  googleDeliveryHref,
  googleReasonInWords,
  platformCardOf,
} from '../platformCards/platformCardModel';
import { windowRangeLabel } from './googleAdsOverviewModel';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

type DeliveryCard = Extract<PlatformCard, { variant: 'google_delivery_issue' }>;

export type GoogleDeliveryStatus = {
  /** suspended: Google itself suspended serving (billing, policy, verification). */
  tone: 'suspended' | 'not_delivering';
  title: string;
  detail: string;
  /** Where a person fixes it: the policy manager when ads were refused, else the campaigns. */
  href: string;
};

const SUSPENDED = 'SERVING_STATUS_SUSPENDED';

/** The account-wide delivery card among the tab's cards, if Google shows no ad anywhere. */
export function accountDeliveryCardOf(cards: readonly AccountCandidate[]): DeliveryCard | null {
  for (const candidate of cards) {
    const card = platformCardOf(candidate);
    if (card?.variant === 'google_delivery_issue' && card.account_wide) return card;
  }
  return null;
}

function daysLabel(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** "Oct 26" — the day as the tab names every other day. */
function dayLabel(day: string, uiLocale: UiLocale = 'en'): string {
  return windowRangeLabel(day, day, uiLocale).split(' – ')[0] ?? day;
}

export function googleDeliveryStatusOf(
  cards: readonly AccountCandidate[],
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): GoogleDeliveryStatus | null {
  const card = accountDeliveryCardOf(cards);
  if (!card) return null;
  const suspended = card.reasons.includes(SUSPENDED);
  if (uiTranslate) {
    const otherReasons = suspended
      ? card.reasons.filter((reason) => reason !== SUSPENDED)
      : card.reasons;
    const tone = suspended ? 'suspended' : 'not_delivering';
    return {
      tone,
      title: uiTranslate('googleDeliveryStatusTitle', { tone }),
      detail: uiTranslate('googleDeliveryStatusDetail', {
        tone,
        hasSince: card.dark_since ? 'yes' : 'no',
        since: card.dark_since ? dayLabel(card.dark_since, uiLocale) : '',
        days: card.dark_days,
        hasBudget: card.budget_per_day != null ? 'yes' : 'no',
        budget:
          card.budget_per_day != null
            ? formatCurrency(card.budget_per_day, card.currency, uiLocale)
            : '',
        hasReasons: otherReasons.length > 0 ? 'yes' : 'no',
        reasons: otherReasons.map((code) => googleReasonInWords(code, uiTranslate)).join('; '),
      }),
      href: googleDeliveryHref(card.disapproved_ads),
    };
  }
  const when = card.dark_since
    ? `No ad shown since ${dayLabel(card.dark_since)} (${daysLabel(card.dark_days)})`
    : `No ad shown for ${daysLabel(card.dark_days)}`;
  const budget =
    card.budget_per_day != null
      ? `, with ${formatCurrency(card.budget_per_day, card.currency)}/day of budget waiting`
      : '';
  const otherReasons = card.reasons.filter((reason) => reason !== SUSPENDED);
  const said = suspended
    ? otherReasons.length > 0
      ? ` Google also reports: ${otherReasons.map((code) => googleReasonInWords(code)).join('; ')}.`
      : ''
    : ` Google says: ${card.reasons.map((code) => googleReasonInWords(code)).join('; ')}.`;
  const fix = suspended
    ? ' Nothing here can change it: check billing and the account status in Google Ads.'
    : ' Fix it in Google Ads; no budget move here changes it.';
  return {
    tone: suspended ? 'suspended' : 'not_delivering',
    title: suspended
      ? 'Google suspended this account’s campaigns'
      : 'Google is not showing this account’s ads',
    detail: `${when}${budget}.${said}${fix}`,
    href: googleDeliveryHref(card.disapproved_ads),
  };
}
